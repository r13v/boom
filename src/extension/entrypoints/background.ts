import { browser } from "wxt/browser"
import { defineBackground } from "wxt/utils/define-background"
import { plugins, setRuntimePlugins } from "../../plugins/registry.ts"
import { runtimePluginScript } from "../../recorder/plugin-host.ts"
import { DEBUG_PRELUDE, fullRecordingPrelude } from "../../recorder/recorder.ts"
import {
	DEBUG_LOG_KEY,
	type DebugEntry,
	type DebugLogFile,
} from "../../shared/debug-log.ts"
import type { MockSet } from "../../shared/mock-answers.ts"
import { labelOf, type PluginData, pluginOf } from "../../shared/plugin-data.ts"
import { INSTANT_REPLAY_MS } from "../capture/buffer.ts"
import {
	clearDebugLog,
	debug,
	debugEntries,
	errorText,
	isDebugLogOn,
	setDebugLog,
} from "../capture/debug-log.ts"
import {
	createTabCapture,
	isBlockedByForeignFrame,
	type TabCapture,
} from "../capture/tab-capture.ts"
import {
	createTabGroup,
	joinTabGroup,
	leaveTabGroup,
	noteTabEvent,
	type TabGroup,
} from "../capture/tab-group.ts"
import {
	loadPlugin,
	readInstalledPlugins,
	refreshedPlugins,
	withoutDoubles,
	writeInstalledPlugins,
} from "../installed-plugins.ts"
import {
	type BackgroundRequest,
	type DebugLogRequest,
	FULL_RECORDING_HOSTS_KEY,
	type OffscreenRequest,
	type PluginsRequest,
	type TabState,
} from "../messages.ts"
import { holdOffscreen, releaseOffscreen } from "../offscreen-document.ts"
import {
	deleteStaleFiles,
	deleteVideoSegments,
} from "../report/report-store.ts"
import { openEditor, saveReport } from "../report/save-report.ts"
import { pendingUpdate } from "../update.ts"

const RECORDER_PATH = "/recorder.js"
const UPDATE_ALARM = "check-update"
/** A paused tab tries to attach again soon after the pause, then every few seconds. */
const FIRST_RESUME_MS = 500
const RESUME_EVERY_MS = 2000
const UPDATE_CHECK_MINUTES = 15
const PLUGINS_ALARM = "refresh-plugins"
/** How often boom reads the linked plugins again, besides the start of the browser. */
const PLUGINS_REFRESH_MINUTES = 180
/** An extension API call resets the service worker idle timer; a quiet armed page would otherwise lose its buffer. */
const KEEP_ALIVE_MS = 20_000
const BROWSER_PAGE = /^(chrome|chrome-extension|devtools|edge):/

export default defineBackground(() => {
	const captures = new Map<number, TabCapture>()
	/** Captures of group tabs that QA closed: no debugger, but their events go into the next save of the group. */
	const closedCaptures = new Map<number, TabCapture>()
	const groups = new Map<number, TabGroup>()
	const states = new Map<number, TabState>()
	let recorderSource: Promise<string> | undefined
	let keepAlive: ReturnType<typeof setInterval> | undefined

	const captureOf = (tabId: number) =>
		captures.get(tabId) ?? closedCaptures.get(tabId)
	const log = (message: string, tabId?: number, data?: DebugEntry["data"]) =>
		debug({ source: "background", message, tabId, data })

	/**
	 * The runtime plugins as they are installed now. The background never runs their code: it reads their data
	 * fields, and their files go into the page and into the report.
	 */
	const runtimePlugins = async () => {
		const installed = await readInstalledPlugins()
		setRuntimePlugins(installed.flatMap(({ plugins }) => plugins.map(pluginOf)))

		return installed
	}

	let fullRecordingHosts = new Set<string>()
	browser.storage.local
		.get(FULL_RECORDING_HOSTS_KEY)
		.then((stored) => {
			fullRecordingHosts = new Set(
				(stored[FULL_RECORDING_HOSTS_KEY] as string[] | undefined) ?? [],
			)
		})
		.catch(() => {})
	browser.storage.onChanged.addListener((changes, area) => {
		const change = changes[FULL_RECORDING_HOSTS_KEY]
		if (area === "local" && change)
			fullRecordingHosts = new Set(
				(change.newValue as string[] | undefined) ?? [],
			)
	})

	browser.storage.local
		.get(DEBUG_LOG_KEY)
		.then((stored) => {
			setDebugLog(stored[DEBUG_LOG_KEY] === true)
			log("service worker started", undefined, {
				version: browser.runtime.getManifest().version,
			})
		})
		.catch(() => {})
	browser.storage.onChanged.addListener((changes, area) => {
		const change = changes[DEBUG_LOG_KEY]
		if (area !== "local" || !change) return

		const on = change.newValue === true
		if (!on) log("debug log off")
		setDebugLog(on)
		if (on)
			clearDebugLog().then(() =>
				log("debug log on", undefined, { armedTabs: [...captures.keys()] }),
			)
	})

	async function debugLogFile(): Promise<DebugLogFile> {
		return {
			exportedAt: Date.now(),
			extensionVersion: browser.runtime.getManifest().version,
			userAgent: navigator.userAgent,
			tabs: [...captures.values()].map((capture) => ({
				tabId: capture.tabId,
				paused: capture.paused,
				recording: capture.recording,
				url: capture.lastUrl,
			})),
			entries: await debugEntries(),
		}
	}

	let updateReady: string | undefined
	const resumeTimers = new Map<
		number,
		ReturnType<typeof setInterval> | ReturnType<typeof setTimeout>
	>()

	/**
	 * Other extensions with a frame or page anywhere in the browser, by ID: one of them blocks the tab. Chrome tells
	 * neither the tab of an extension frame nor a name: the title of a frame target is its URL.
	 */
	async function foreignExtensions() {
		const own = browser.runtime.id
		const targets = await browser.debugger.getTargets()
		const ids = targets.flatMap((target) => {
			const id = /^chrome-extension:\/\/([a-p]{32})\//.exec(target.url)?.[1]
			return id && id !== own && target.type !== "worker" ? [id] : []
		})

		return [...new Set(ids)]
	}

	/** The tab stays armed with its buffer; boom attaches again every few seconds until the blocking frame is gone. */
	async function pause(tabId: number) {
		const capture = captures.get(tabId)
		if (!capture || capture.paused) return

		const extensionIds = await foreignExtensions().catch(() => [])
		log("pausing: another extension blocks the debugger", tabId, {
			extensionIds,
		})
		capture.pause()
		const named = new Set<string>()
		// The viewer opens from file://, where chrome:// links do not open: the address is text to copy.
		const name = (ids: string[]) => {
			for (const id of ids) {
				if (named.has(id)) continue
				named.add(id)
				capture.note(
					"warn",
					`boom: an extension with a frame in the browser may block this tab: ${id}, chrome://extensions/?id=${id}`,
				)
			}
		}
		name(extensionIds)
		update(tabId, { paused: { extensionIds } })
		stopResuming(tabId)
		const attempt = () =>
			capture
				.resume()
				.then(() => {
					stopResuming(tabId)
					update(tabId, { paused: undefined })
				})
				// At the moment of the detach the frame has not loaded yet: the blocking extension shows up later.
				.catch(async (error: unknown) => {
					log("resume failed", tabId, { error: errorText(error) })
					const ids = await foreignExtensions().catch(() => [])
					if (!ids.length || !resumeTimers.has(tabId)) return
					name(ids)
					update(tabId, { paused: { extensionIds: ids } })
				})
		// The first attempt comes soon, because a short-lived frame (an inline menu) may be gone already; every attempt fails while a loaded one stays.
		resumeTimers.set(
			tabId,
			setTimeout(() => {
				attempt()
				if (resumeTimers.has(tabId))
					resumeTimers.set(tabId, setInterval(attempt, RESUME_EVERY_MS))
			}, FIRST_RESUME_MS),
		)
	}

	function stopResuming(tabId: number) {
		clearTimeout(resumeTimers.get(tabId))
		clearInterval(resumeTimers.get(tabId))
		resumeTimers.delete(tabId)
	}

	const stateOf = (tabId: number): TabState => {
		const capture = captures.get(tabId)
		const load = capture?.load
		const host = hostOf(capture?.lastUrl ?? "")
		const costly = load && (load.level !== "normal" || load.evicted)

		return {
			...states.get(tabId),
			armed: Boolean(capture),
			recording: capture?.recording ?? false,
			...(videoTabs.has(tabId) && { video: true }),
			...(capture?.mock && { mockedFrom: capture.mock.source }),
			...(updateReady && { updateReady }),
			...(costly && {
				load: {
					level: load.level,
					snapshotMs: load.snapshotMs,
					evicted: load.evicted,
					host,
					full: fullRecordingHosts.has(host),
				},
			}),
		}
	}

	/**
	 * An updater outside boom may put a new build into the folder of an unpacked extension; boom restarts on it only while nothing
	 * records, because a restart drops the dashcam buffer. Otherwise the popup offers the restart.
	 */
	async function checkUpdate(restartWhenIdle: boolean) {
		updateReady = await pendingUpdate()
		const idle = captures.size === 0 && closedCaptures.size === 0
		if (updateReady && idle && restartWhenIdle) browser.runtime.reload()
	}
	const update = (tabId: number, patch: Partial<TabState>) =>
		states.set(tabId, { ...stateOf(tabId), ...patch })

	function syncKeepAlive() {
		if (captures.size > 0 && !keepAlive)
			keepAlive = setInterval(
				() => browser.runtime.getPlatformInfo(),
				KEEP_ALIVE_MS,
			)
		if (captures.size === 0 && keepAlive) {
			clearInterval(keepAlive)
			keepAlive = undefined
		}
	}

	async function arm(
		tabId: number,
		reload: boolean | "if-started",
		replayMs?: number,
		mock?: MockSet,
	) {
		if (captures.has(tabId)) return

		recorderSource ??= fetch(browser.runtime.getURL(RECORDER_PATH)).then(
			(response) => response.text(),
		)
		// The recorder reads the flags once per document, so a tab armed earlier keeps its settings.
		const prelude =
			(isDebugLogOn() ? DEBUG_PRELUDE : "") +
			fullRecordingPrelude([...fullRecordingHosts])
		const installed = await runtimePlugins()
		const capture = createTabCapture(
			tabId,
			[
				...installed
					.filter(({ plugins }) => plugins.some((data) => data.records))
					.map((file) => runtimePluginScript(labelOf(file), file.source)),
				prelude + (await recorderSource),
			],
			replayMs,
			mock,
		)
		captures.set(tabId, capture)
		syncKeepAlive()
		try {
			await capture.arm(reload)
			update(tabId, {
				detachReason: undefined,
				error: undefined,
				ready: true,
			})

			return capture
		} catch (error) {
			// A frame of another extension blocks the page from the start: the tab waits armed until it can record.
			if (isBlockedByForeignFrame(error)) {
				await pause(tabId)
				update(tabId, {
					detachReason: undefined,
					error: undefined,
					ready: true,
				})
				return capture
			}
			log("arming failed", tabId, { error: errorText(error) })
			captures.delete(tabId)
			syncKeepAlive()
			update(tabId, {
				error: errorText(error),
			})

			return undefined
		}
	}

	/** Arming from the popup starts a new group; the tab leaves the group it was in. */
	async function armGroup(
		tabId: number,
		reload: boolean,
		replayMs?: number,
		mock?: MockSet,
		streamId?: string,
	) {
		if (captures.has(tabId)) return

		dropFromGroup(tabId)
		groups.set(tabId, createTabGroup(tabId))
		// Chrome drops a stream ID when the tab reloads before it is used, and a started video goes on through the
		// reload: the video starts before the arming. The tab records without its video rather than not at all.
		const videoError =
			streamId &&
			(await startVideo(tabId, streamId, replayMs ?? INSTANT_REPLAY_MS).then(
				() => undefined,
				(error: unknown) => errorText(error),
			))
		if (!(await arm(tabId, reload, replayMs, mock))) {
			groups.delete(tabId)
			await stopVideo(tabId)
			return
		}
		if (videoError) {
			log("video did not start", tabId, { error: videoError })
			update(tabId, { error: videoError })
		}
	}

	function dropFromGroup(tabId: number) {
		const group = groups.get(tabId)
		if (!group) return

		leaveTabGroup(group, tabId)
		groups.delete(tabId)
		closedCaptures.delete(tabId)
		// The last live tab gone: the closed tabs of the group have nobody to save them.
		if (group.members.every((member) => !captures.has(member)))
			for (const member of group.members) {
				if (closedCaptures.delete(member))
					deleteVideoSegments(member).catch(() => {})
				groups.delete(member)
			}
	}

	async function disarm(tabId: number, reason?: string) {
		log("disarm", tabId, { reason })
		stopResuming(tabId)
		await stopVideo(tabId)
		await captures.get(tabId)?.disarm()
		captures.delete(tabId)
		dropFromGroup(tabId)
		syncKeepAlive()
		update(tabId, { detachReason: reason, ready: false })
	}

	/** A closed tab of a group with other live tabs keeps its buffer for the next save of the group. */
	async function close(tabId: number) {
		const capture = captures.get(tabId)
		const group = groups.get(tabId)
		const othersLive = group?.members.some(
			(member) => member !== tabId && captures.has(member),
		)
		if (!capture || !group || !othersLive) {
			await disarm(tabId)
			states.delete(tabId)
			return
		}

		log("closed: the buffer stays for the group", tabId)
		stopResuming(tabId)
		await capture.disarm()
		captures.delete(tabId)
		closedCaptures.set(tabId, capture)
		noteTabEvent(group, tabId, "closed")
		syncKeepAlive()
		states.delete(tabId)
	}

	/**
	 * Chrome reports a blocked page late: the first refused command can come from the save. The blocked tabs pause,
	 * and the save runs again on their buffers.
	 */
	async function withPauseOnBlock<Result>(
		group: TabGroup,
		run: () => Promise<Result>,
	) {
		try {
			return await run()
		} catch (error) {
			if (!isBlockedByForeignFrame(error)) throw error
			log("a save met a blocked tab: pausing and saving again", undefined, {
				members: group.members,
			})
			for (const member of group.members)
				if (await captures.get(member)?.isBlocked()) await pause(member)
			return run()
		}
	}

	async function save(tabId: number, mode: "instant-replay" | "recording") {
		const group = groups.get(tabId)
		if (!captures.has(tabId) || !group) return

		try {
			const installed = await runtimePlugins()
			const lastReport = await withPauseOnBlock(group, () =>
				saveReport({
					group,
					captureOf,
					savedTabId: tabId,
					mode,
					plugins: plugins(),
					runtimePlugins: installed,
				}),
			)
			for (const member of group.members) captureOf(member)?.stopRecording()
			update(tabId, { lastReport, error: undefined })
		} catch (error) {
			log("save failed", tabId, { mode, error: errorText(error) })
			update(tabId, {
				error: errorText(error),
			})
		}
	}

	/** The dashcam button: the buffer of the group opens in the editor, where QA trims, comments and exports it. */
	async function edit(tabId: number) {
		const group = groups.get(tabId)
		if (!captures.has(tabId) || !group) return

		try {
			const installed = await runtimePlugins()
			await withPauseOnBlock(group, () =>
				openEditor({
					group,
					captureOf,
					savedTabId: tabId,
					mode: "instant-replay",
					plugins: plugins(),
					runtimePlugins: installed,
				}),
			)
			update(tabId, { error: undefined })
		} catch (error) {
			log("opening the editor failed", tabId, { error: errorText(error) })
			update(tabId, {
				error: errorText(error),
			})
		}
	}

	function startRecording(tabId: number) {
		const group = groups.get(tabId)
		const at = Date.now()
		for (const member of group?.members ?? [tabId])
			captureOf(member)?.startRecording(at)
	}

	/** Tabs whose video goes into their Instant Replay; the offscreen document records them. */
	const videoTabs = new Set<number>()

	async function startVideo(tabId: number, streamId: string, keepMs: number) {
		// Before the hold: a tab closed meanwhile fails here, and a failure after the hold would keep the document.
		const { width, height } = await browser.tabs.get(tabId)
		await holdOffscreen(`video:${tabId}`)
		const result = await browser.runtime.sendMessage({
			target: "offscreen",
			type: "start-video",
			tabId,
			streamId,
			keepMs,
			width,
			height,
		} satisfies OffscreenRequest)
		if (result?.error) {
			await releaseOffscreen(`video:${tabId}`)
			throw new Error(`The video did not start: ${result.error}`)
		}
		videoTabs.add(tabId)
		log("video started", tabId)
	}

	/** The video goes with the buffer: a disarmed tab keeps no segments. */
	async function stopVideo(tabId: number) {
		if (videoTabs.has(tabId)) {
			await browser.runtime
				.sendMessage({
					target: "offscreen",
					type: "stop-video",
					tabId,
				} satisfies OffscreenRequest)
				.catch(() => {})
			await videoEnded(tabId)
		}
		await deleteVideoSegments(tabId).catch(() => {})
	}

	/** The recording ended on its own or by `stopVideo`; the segments stay for a save of the group. */
	async function videoEnded(tabId: number, error?: string) {
		if (!videoTabs.delete(tabId)) return

		log("video ended", tabId, error === undefined ? undefined : { error })
		await releaseOffscreen(`video:${tabId}`)
	}

	async function screenshot(tabId: number) {
		const capture = captures.get(tabId)
		if (!capture) throw new Error("Arm the tab to take a screenshot")

		await capture.screenshot("manual")
		update(tabId, { error: undefined })
	}

	async function handle(request: BackgroundRequest) {
		const { tabId } = request
		if (request.type !== "state" && request.type !== "check-update")
			log(request.type, tabId)
		if (request.type === "apply-update") {
			browser.runtime.reload()
			return stateOf(tabId)
		}
		if (request.type === "check-update") await checkUpdate(false)
		if (request.type === "arm")
			await armGroup(
				tabId,
				request.reload,
				request.replayMs,
				request.mock,
				request.streamId,
			)
		if (request.type === "disarm") await disarm(tabId)
		if (request.type === "save-instant-replay")
			await save(tabId, "instant-replay")
		if (request.type === "open-editor") await edit(tabId)
		if (request.type === "start-recording") startRecording(tabId)
		if (request.type === "screenshot") await screenshot(tabId)
		if (request.type === "start-video") {
			const capture = captures.get(tabId)
			if (!capture) throw new Error("Arm the tab to record its video")
			await startVideo(tabId, request.streamId, capture.replayMs)
		}
		if (request.type === "video-ended") await videoEnded(tabId, request.error)
		if (request.type === "stop-recording") await save(tabId, "recording")

		return stateOf(tabId)
	}

	browser.runtime.onMessage.addListener(
		(
			request: (BackgroundRequest | DebugLogRequest | PluginsRequest) & {
				target?: string
			},
			_sender,
			sendResponse,
		) => {
			if (request.target === "offscreen") return undefined
			if (request.type === "refresh-plugins") {
				refreshPlugins().then(
					() => sendResponse({}),
					(error: unknown) => sendResponse({ error: errorText(error) }),
				)
				return true
			}
			if (request.type === "debug-log") {
				debugLogFile()
					.then(sendResponse)
					.catch((error: unknown) => sendResponse({ error: errorText(error) }))
				return true
			}

			handle(request)
				.then(sendResponse)
				.catch((error: unknown) =>
					sendResponse({ ...stateOf(request.tabId), error: String(error) }),
				)

			return true
		},
	)

	browser.debugger.onEvent.addListener((source, method, params) => {
		if (source.tabId === undefined) return
		captures
			.get(source.tabId)
			?.onEvent(source, method, (params ?? {}) as Record<string, unknown>)
	})

	/**
	 * QA closed the yellow debugging bar: boom stops. `target_closed` comes when the tab closes (tabs.onRemoved keeps
	 * its buffer for the group) and when Chrome takes the debugger away from an open tab, such as a frame of another
	 * extension in the page: then boom pauses and attaches again when it can.
	 */
	browser.debugger.onDetach.addListener((source, reason) => {
		const tabId = source.tabId
		if (tabId === undefined || !captures.has(tabId)) return
		log("debugger detached", tabId, { reason })
		if (reason !== "target_closed") {
			disarm(tabId, reason).catch(() => {})
			return
		}
		browser.tabs
			.get(tabId)
			.then(() => pause(tabId))
			.catch(() => {})
	})

	/**
	 * A tab that a tab of a group opens (a link with target=_blank, window.open) joins the group and is armed before
	 * its first request where the race allows, so the SERP → hotel page path stays in one report.
	 */
	browser.tabs.onCreated.addListener((tab) => {
		const openerId = tab.openerTabId
		const opener = openerId === undefined ? undefined : captures.get(openerId)
		const group = openerId === undefined ? undefined : groups.get(openerId)
		if (!opener || !group || openerId === undefined || tab.id === undefined)
			return

		const tabId = tab.id
		log("a group tab opened a tab: arming it", tabId, { openerId })
		joinTabGroup(group, tabId, openerId)
		groups.set(tabId, group)
		arm(tabId, "if-started", opener.replayMs, opener.mock)
			.then((capture) => {
				if (!capture) leaveTabGroup(group, tabId)
				else if (opener.recordingStartedAt)
					capture.startRecording(opener.recordingStartedAt)
			})
			.catch(() => {})
	})

	// A browser or extension page is not a page under test: it leaves the group. Chrome may give a new tab the active
	// tab as opener, so a settings page or the editor could look opened from the stand.
	browser.tabs.onUpdated.addListener((tabId, change) => {
		if (change.url && BROWSER_PAGE.test(change.url) && groups.has(tabId)) {
			log("left for a browser page", tabId, { url: change.url })
			disarm(tabId).catch(() => {})
		}
	})

	browser.tabs.onActivated.addListener(({ tabId }) => {
		const group = groups.get(tabId)
		if (group) noteTabEvent(group, tabId, "activated")
	})

	browser.tabs.onRemoved.addListener((tabId) => {
		close(tabId).catch(() => {})
	})

	// The IndexedDB database of the storage before OPFS.
	browser.runtime.onInstalled.addListener(() =>
		indexedDB.deleteDatabase("boom"),
	)
	deleteStaleFiles().catch((error: unknown) =>
		log("stale files are not deleted", undefined, { error: errorText(error) }),
	)

	/** On the schedule nobody waits for the answer; a failed link is in `updateError` of its plugin. */
	const refreshPluginsQuietly = () =>
		void refreshPlugins().catch((error: unknown) =>
			log("the plugins are not refreshed", undefined, {
				error: errorText(error),
			}),
		)
	browser.alarms.create(UPDATE_ALARM, { periodInMinutes: UPDATE_CHECK_MINUTES })
	// `create` starts the period again, and the worker starts more often than the period ends.
	void browser.alarms.get(PLUGINS_ALARM).then((alarm) => {
		if (!alarm)
			void browser.alarms.create(PLUGINS_ALARM, {
				periodInMinutes: PLUGINS_REFRESH_MINUTES,
			})
	})
	browser.alarms.onAlarm.addListener((alarm) => {
		if (alarm.name === UPDATE_ALARM) checkUpdate(true).catch(() => {})
		if (alarm.name === PLUGINS_ALARM) refreshPluginsQuietly()
	})
	browser.runtime.onStartup.addListener(refreshPluginsQuietly)

	browser.commands.onCommand.addListener((command, tab) => {
		if (tab?.id === undefined) return
		if (command === "save-instant-replay") edit(tab.id).catch(() => {})
		if (command === "take-screenshot") screenshot(tab.id).catch(() => {})
	})
})

/**
 * Reads the linked runtime plugins again. The service worker has no document for a plugin frame, so the offscreen
 * document says what a newer file is.
 */
function refreshPlugins() {
	refreshing ??= refreshPluginsNow().finally(() => {
		refreshing = undefined
	})

	return refreshing
}

/** One refresh at a time: two would close the offscreen document of each other and write over each other. */
let refreshing: Promise<void> | undefined

async function refreshPluginsNow() {
	const installed = await readInstalledPlugins()
	if (!installed.some((plugin) => plugin.url)) return

	await holdOffscreen("plugins")
	try {
		const refreshed = await refreshedPlugins(
			installed,
			loadPlugin,
			async (source) => {
				const answer: { plugins?: PluginData[]; error?: string } =
					await browser.runtime.sendMessage({
						target: "offscreen",
						type: "describe-plugin",
						source,
					} satisfies OffscreenRequest)
				if (!answer?.plugins)
					throw new Error(
						answer?.error ?? "The offscreen document gave no plugin",
					)

				return answer.plugins
			},
		)
		// QA may have added or removed a file meanwhile: only the files that are still installed change.
		const now = await readInstalledPlugins()
		await writeInstalledPlugins(
			withoutDoubles(
				now.map((file) => {
					const index = installed.findIndex(
						(old) => old.url === file.url && old.source === file.source,
					)

					return refreshed[index] ?? file
				}),
			),
		)
	} finally {
		await releaseOffscreen("plugins")
	}
}

const hostOf = (url: string) => (URL.canParse(url) ? new URL(url).host : "")
