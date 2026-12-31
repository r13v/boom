import { browser } from "wxt/browser"
import {
	BINDING_NAME,
	CHECKOUT_EVERY_MS,
	TAKE_SNAPSHOT_EXPRESSION,
} from "../../recorder/recorder.ts"
import type { DebugMessage } from "../../shared/debug-log.ts"
import { isFirstParty } from "../../shared/first-party.ts"
import { createMockMatcher, type MockSet } from "../../shared/mock-answers.ts"
import {
	mergePageBodies,
	type PageBodyMessage,
} from "../../shared/page-body.ts"
import type {
	ConsoleEvent,
	NetworkEvent,
	RecorderLoadEvent,
	ReportEvent,
	ScreenshotEvent,
	SnapshotEvent,
} from "../../shared/report.ts"
import { PAGE_INFO_EXPRESSION, type PageInfo } from "../report/build-report.ts"
import { selectAssets } from "../report/select-assets.ts"
import {
	type Batch,
	eventsSince,
	evictionStart,
	INSTANT_REPLAY_MS,
	insertSorted,
	screenshotsOverBudget,
} from "./buffer.ts"
import { createNetworkClock } from "./clock.ts"
import { fromConsoleApi, fromException, fromLogEntry } from "./console.ts"
import { debug, errorText } from "./debug-log.ts"
import { fromIssue } from "./issues.ts"
import { METRICS_INTERVAL_MS, metricsEvent } from "./metrics.ts"
import { createNetworkCollector, type SendCommand } from "./network.ts"
import {
	AUTO_SCREENSHOT_GAP_MS,
	captureScreenshot,
	MAX_SCREENSHOT_BYTES,
} from "./screenshots.ts"
import {
	STORAGE_EXPRESSION,
	type StorageRead,
	storageSnapshots,
} from "./web-storage.ts"

const PROTOCOL_VERSION = "1.3"
const FOREIGN_FRAME = /chrome-extension:\/\/ URL of different extension/
/** Child targets that the debugger of an extension must not touch: other extensions and browser pages. */
const BROWSER_TARGET = /^(chrome-extension|chrome|devtools|chrome-untrusted):/

/** Chrome refuses the debugger on a page with a frame of another extension, such as a password manager menu. */
export function isBlockedByForeignFrame(error: unknown) {
	return FOREIGN_FRAME.test(errorText(error))
}
/** Chrome keeps response bodies in this buffer until we read them on `loadingFinished`. */
const NETWORK_BUFFERS = {
	maxTotalBufferSize: 200 * 1024 * 1024,
	maxResourceBufferSize: 20 * 1024 * 1024,
}
/** Requests that mock mode answers: the API of the page, not its document, scripts or images. */
const MOCKED_TYPES = ["XHR", "Fetch"]
/** The recorder flushes its queue every 250 ms; a save waits for the last batch. */
const RECORDER_FLUSH_WAIT_MS = 400
const TRIM_INTERVAL_MS = 10_000
const ASSET_PRUNE_EVERY_TRIMS = 6
/** The longest wait for the reload of a tab opened from an armed page. */
const RELOAD_WAIT_MS = 15_000

const isSameMessage = (a: ConsoleEvent, b: ConsoleEvent) =>
	a.t === b.t &&
	a.sessionId === b.sessionId &&
	a.source === b.source &&
	a.level === b.level &&
	a.text === b.text

type Debuggee = { tabId?: number; sessionId?: string }
type TargetInfo = { type: string; url: string }

/** One armed tab: a CDP session with child sessions for out-of-process frames and workers. */
export function createTabCapture(
	tabId: number,
	/** The recorder bundle, then the script of every runtime plugin that records: each runs in every new document. */
	pageScripts: string[],
	replayMs = INSTANT_REPLAY_MS,
	mock?: MockSet,
) {
	const answer = mock && createMockMatcher(mock.answers)
	/** CDP request IDs that mock mode answered from the loaded report; they equal `NetworkEvent.requestId`. */
	const mocked = new Set<string>()
	let events: ReportEvent[] = []
	let pageBodies: PageBodyMessage[] = []
	let recordingStartedAt: number | undefined
	let mainFrameId: string | undefined
	let lastUrl = "about:blank"
	let resumedAt = 0
	let onLoad: (() => void) | undefined
	const clock = createNetworkClock()
	const add = (event: ReportEvent) => insertSorted(events, event)
	const log = (message: string, data?: Record<string, unknown>) =>
		debug({ tabId, source: "capture", message, data })
	/** A swallowed failure: the recording goes on, the debug log keeps the reason. */
	const logFailure =
		(message: string, data?: Record<string, unknown>) => (error: unknown) =>
			log(message, { ...data, error: errorText(error) })

	/** After a resume, Runtime.enable and Log.enable repeat every console message of the document with its original timestamp. */
	function addConsole(event: ConsoleEvent) {
		if (event.t < resumedAt && hasConsoleMessage(event)) return
		add(event)
	}

	function hasConsoleMessage(message: ConsoleEvent) {
		for (let index = events.length - 1; index >= 0; index--) {
			const event = events[index]
			if (!event || event.t < message.t) return false
			if (event.kind === "console" && isSameMessage(event, message)) return true
		}

		return false
	}

	const network = createNetworkCollector(clock, (event) => {
		add(event)
		if (event.kind === "network" && isServerError(event, lastUrl))
			autoScreenshot()
	})

	const sendTo =
		(sessionId?: string): SendCommand =>
		(method, params) =>
			browser.debugger.sendCommand(
				{ tabId, ...(sessionId && { sessionId }) },
				method,
				params as Record<string, unknown> | undefined,
			) as never

	/**
	 * Each command may fail on a target type without that domain (worklets) or on a target that closed meanwhile;
	 * one failure must not skip the others, and a child target must always resume.
	 */
	async function setupSession(sessionId: string | undefined, type: string) {
		const send = sendTo(sessionId)
		const attempt = (method: string, params?: object) =>
			send(method, params).catch(
				logFailure(`${method} failed`, { sessionId, type }),
			)
		const hasPage = type === "page" || type === "iframe"
		log("session setup", { sessionId, type })
		try {
			await attempt("Network.enable", NETWORK_BUFFERS)
			await attempt("Runtime.enable")
			await attempt("Log.enable")
			// Mock mode: the API requests of every session stop before they leave, and boom answers or continues them.
			if (answer)
				await attempt("Fetch.enable", {
					patterns: MOCKED_TYPES.map((resourceType) => ({
						resourceType,
						requestStage: "Request",
					})),
				})
			// The metrics belong to the renderer of the tab, so the top session alone samples them.
			if (!sessionId) await attempt("Performance.enable")
			if (hasPage) {
				await attempt("Page.enable")
				await attempt("Audits.enable")
				await attempt("Runtime.addBinding", { name: BINDING_NAME })
				for (const source of pageScripts)
					await attempt("Page.addScriptToEvaluateOnNewDocument", {
						source,
						runImmediately: true,
					})
				await attempt("Target.setAutoAttach", {
					autoAttach: true,
					waitForDebuggerOnStart: true,
					flatten: true,
				})
			}
		} finally {
			// A target attached with waitForDebuggerOnStart stays paused until this call: a 3DS frame would stay blank.
			if (sessionId) await attempt("Runtime.runIfWaitingForDebugger")
		}
	}

	function onEvent(
		source: Debuggee,
		method: string,
		params: Record<string, unknown>,
	) {
		const sessionKey = source.sessionId ?? ""
		const send = sendTo(source.sessionId)
		const sessionId = source.sessionId

		switch (method) {
			case "Target.attachedToTarget": {
				const { sessionId: childSession, targetInfo } = params as {
					sessionId: string
					targetInfo: TargetInfo
				}
				// A command to a frame of another extension makes Chrome detach the debugger from the whole tab.
				if (BROWSER_TARGET.test(targetInfo.url)) {
					log("skipped a browser target", {
						type: targetInfo.type,
						url: targetInfo.url,
					})
					send("Target.detachFromTarget", { sessionId: childSession }).catch(
						logFailure("Target.detachFromTarget failed"),
					)
					return
				}
				log("attached to a target", {
					sessionId: childSession,
					type: targetInfo.type,
					url: targetInfo.url,
				})
				setupSession(childSession, targetInfo.type).catch(
					logFailure("session setup failed", { sessionId: childSession }),
				)
				return
			}
			case "Fetch.requestPaused": {
				const { requestId, networkId, request } = params as {
					requestId: string
					networkId?: string
					request: { url: string; method: string; postData?: string }
				}
				const recorded = answer?.(request.method, request.url, request.postData)
				if (!recorded) {
					send("Fetch.continueRequest", { requestId }).catch(
						logFailure("Fetch.continueRequest failed", { url: request.url }),
					)
					return
				}
				if (networkId) mocked.add(networkId)
				log("mocked a request", { method: request.method, url: request.url })
				send("Fetch.fulfillRequest", {
					requestId,
					responseCode: recorded.status,
					responseHeaders: recorded.headers,
					body: recorded.body,
				}).catch(
					logFailure("Fetch.fulfillRequest failed", { url: request.url }),
				)
				return
			}
			case "Runtime.bindingCalled": {
				const { name, payload } = params as { name: string; payload: string }
				if (name !== BINDING_NAME) return
				const messages = JSON.parse(payload) as (
					| ReportEvent
					| PageBodyMessage
					| DebugMessage
				)[]
				const batch = { chars: payload.length }
				for (const message of messages) {
					if (message.kind === "page-body") pageBodies.push(message)
					else if (message.kind === "debug") {
						const { kind: _, ...entry } = message
						debug({ ...entry, tabId })
					} else {
						batches.set(message, batch)
						add(message)
					}
				}
				return
			}
			case "Runtime.consoleAPICalled": {
				const message = fromConsoleApi(params as never, sessionId)
				addConsole(message)
				if (message.level === "error") autoScreenshot()
				return
			}
			case "Runtime.exceptionThrown":
				addConsole(fromException(params as never, sessionId))
				autoScreenshot()
				return
			case "Log.entryAdded": {
				const event = fromLogEntry(params as never, sessionId)
				if (event) addConsole(event)
				return
			}
			case "Audits.issueAdded":
				add(fromIssue(params as never, sessionId))
				return
			case "Page.loadEventFired":
				if (sessionId) return
				onLoad?.()
				refreshPageInfo()
				snapshotStorage()
				return
			case "Page.frameNavigated": {
				const { frame } = params as {
					frame: { id: string; parentId?: string; url: string }
				}
				if (frame.parentId || sessionId) return
				mainFrameId = frame.id
				lastUrl = frame.url
				add({
					kind: "navigation",
					t: Date.now(),
					url: frame.url,
					cause: "load",
				})
				return
			}
			case "Page.navigatedWithinDocument": {
				const { frameId, url } = params as { frameId: string; url: string }
				if (frameId !== mainFrameId) return
				lastUrl = url
				add({
					kind: "navigation",
					t: Date.now(),
					url,
					cause: url.includes("#") ? "hash" : "history",
				})
				return
			}
			case "Network.requestWillBeSent":
				network.onRequestWillBeSent(sessionKey, params as never, send)
				return
			case "Network.requestWillBeSentExtraInfo":
				network.onRequestExtraInfo(sessionKey, params as never)
				return
			case "Network.responseReceived":
				network.onResponseReceived(sessionKey, params as never)
				return
			case "Network.responseReceivedExtraInfo":
				network.onResponseExtraInfo(sessionKey, params as never)
				return
			case "Network.loadingFinished":
				network
					.onLoadingFinished(sessionKey, params as never, send)
					.catch(logFailure("reading a response failed", { sessionId }))
				return
			case "Network.loadingFailed":
				network.onLoadingFailed(sessionKey, params as never)
				return
		}
		if (method.startsWith("Network.webSocket"))
			network.onWebSocket(sessionKey, method, params as never)
	}

	/** Screenshot files of the buffer by media ID; they go with their events. */
	const media = new Map<string, Blob>()
	let lastAutoScreenshot = 0

	async function screenshot(trigger: ScreenshotEvent["trigger"]) {
		if (detached) throw new Error("The tab is paused")

		const shot = await captureScreenshot(sendTo())
		if (shot.blob.size > MAX_SCREENSHOT_BYTES) {
			log("screenshot too large: left out", { trigger, bytes: shot.blob.size })
			throw new Error("The screenshot is too large to keep")
		}
		const id = crypto.randomUUID()
		media.set(id, shot.blob)
		add({
			kind: "screenshot",
			t: Date.now(),
			media: { id, mimeType: shot.blob.type, size: shot.blob.size },
			width: shot.width,
			height: shot.height,
			viewport: shot.viewport,
			trigger,
		})
		log("screenshot taken", { trigger, bytes: shot.blob.size })
		keepMediaBudget()
	}

	/** The visible part at a page error or a failed first-party answer, and only in the tab that QA looks at. */
	function autoScreenshot() {
		const now = Date.now()
		if (detached || now - lastAutoScreenshot < AUTO_SCREENSHOT_GAP_MS) return

		lastAutoScreenshot = now
		browser.tabs
			.get(tabId)
			.then((tab) => (tab.active ? screenshot("error") : undefined))
			.catch(logFailure("an automatic screenshot failed"))
	}

	/** Older screenshots go when the files of the buffer pass `MAX_MEDIA_BYTES`, also during an explicit recording. */
	function keepMediaBudget() {
		const shots = events.filter(
			(event): event is ScreenshotEvent => event.kind === "screenshot",
		)
		const dropped = new Set(screenshotsOverBudget(shots))
		if (dropped.size === 0) return

		events = events.filter((event) => !dropped.has(event as ScreenshotEvent))
		pruneMedia()
		log("screenshots dropped over the media budget", {
			dropped: dropped.size,
			triggers: [...dropped].map((shot) => shot.trigger),
		})
	}

	function pruneMedia() {
		const kept = new Set(
			events.flatMap((event) =>
				event.kind === "screenshot" ? [event.media.id] : [],
			),
		)
		for (const id of media.keys()) if (!kept.has(id)) media.delete(id)
	}

	let metricsFailed = false
	const metricsTimer = setInterval(sampleMetrics, METRICS_INTERVAL_MS)

	/** Only the tab that QA looks at: a background tab is throttled, and its samples would cost CDP for nothing. */
	async function sampleMetrics() {
		if (detached) return
		const tab = await browser.tabs.get(tabId).catch(() => undefined)
		if (!tab?.active) return

		try {
			const { metrics } = await sendTo()<{
				metrics: { name: string; value: number }[]
			}>("Performance.getMetrics")
			add(metricsEvent(metrics, Date.now()))
			metricsFailed = false
		} catch (error) {
			// One line per run of failures: the timer would fill the debug log.
			if (!metricsFailed) logFailure("Performance.getMetrics failed")(error)
			metricsFailed = true
		}
	}

	/** The recorder batch of each message in the buffer: the DOM part, which a heavy page fills. */
	const batches = new WeakMap<ReportEvent, Batch>()
	/** The buffer starts no earlier than this after an eviction; it only moves forward. */
	let evictedBefore = 0

	/**
	 * Drops the oldest snapshots of the window when the kept recorder messages pass `MAX_BUFFER_CHARS`: the worker
	 * would run out of memory first and lose everything. The report gets a mark of the eviction.
	 */
	function evict(from: number) {
		const cutoff = evictionStart(events, from, (event) => batches.get(event))
		if (cutoff === undefined) return

		evictedBefore = cutoff
		add({
			kind: "performance",
			type: "buffer-evicted",
			t: Date.now(),
			keptFrom: cutoff,
		})
		log("buffer evicted", { keptFrom: cutoff })
	}

	let trims = 0
	const trimTimer = setInterval(() => {
		const windowStart =
			recordingStartedAt ?? Date.now() - replayMs - CHECKOUT_EVERY_MS
		evict(Math.max(windowStart, evictedBefore))
		const keepFrom = Math.max(windowStart, evictedBefore)
		events = eventsSince(events, keepFrom)
		pruneMedia()
		pageBodies = pageBodies.filter((body) => body.t >= keepFrom)
		trims += 1
		// Walking every full snapshot of a large page costs CPU in the worker, so the asset cache is pruned less often.
		if (trims % ASSET_PRUNE_EVERY_TRIMS !== 0) return

		network.retainAssets(
			selectAssets(events, network.assets(), "about:blank"),
			Date.now() - TRIM_INTERVAL_MS * ASSET_PRUNE_EVERY_TRIMS,
		)
		log("buffer trimmed", {
			events: events.length,
			pageBodies: pageBodies.length,
			assets: network.assets().length,
		})
	}, TRIM_INTERVAL_MS)

	/**
	 * `if-started` arms a tab that an armed page has just opened. The extension debugger of the opener cannot hold the
	 * new tab before its first request (auto-attach does not reach other tabs), so the attach races the navigation.
	 * If the document has committed by now, its first requests were missed and the tab reloads once.
	 */
	async function arm(reload: boolean | "if-started") {
		log("arming", { reload, replayMs, mock: mock?.source })
		await browser.debugger.attach({ tabId }, PROTOCOL_VERSION)
		await probe()
		await setupSession(undefined, "page")
		const started =
			reload === "if-started" &&
			(await sendTo()<{ result: { value: string } }>("Runtime.evaluate", {
				expression: "location.href",
				returnByValue: true,
			})
				.then(({ result }) => result.value !== "about:blank")
				.catch((error: unknown) => {
					logFailure("reading the address failed")(error)
					return false
				}))
		refreshPageInfo()
		snapshotStorage()
		if (reload === true) await sendTo()("Page.reload", { ignoreCache: false })
		if (started) {
			log("the opened tab committed before the attach: reloading")
			// The opened tab is ready only after the reload: an action before it would land in the dropped document.
			const loaded = new Promise<void>((resolve) => {
				onLoad = resolve
				setTimeout(resolve, RELOAD_WAIT_MS)
			})
			await sendTo()("Page.reload", { ignoreCache: false })
			await loaded
			onLoad = undefined
		}
		log("armed")
	}

	let detached = false
	let pageInfo: PageInfo | undefined

	async function disarm() {
		clearInterval(trimTimer)
		clearInterval(metricsTimer)
		detached = true
		log("disarming")
		await browser.debugger
			.detach({ tabId })
			.catch(logFailure("debugger.detach failed"))
	}

	/** A line of boom in the Console of the report: a pause, its cause, a resume. */
	function note(level: "warn" | "info", text: string) {
		add({ kind: "console", t: Date.now(), level, source: "browser", text })
	}

	/** Chrome detached the debugger from a tab that is still open: the buffer stays, the events stop. */
	function pause() {
		detached = true
		log("paused")
		note(
			"warn",
			"boom paused recording: Chrome took the debugger away, usually because another extension put its frame into the page",
		)
	}

	/**
	 * Chrome lets the debugger attach to a page with a frame of another extension, then refuses every command. One
	 * command tells a working session from a blocked one.
	 */
	async function probe() {
		try {
			// Runtime commands still pass on a blocked page; Page.enable does not.
			await sendTo()("Page.enable")
		} catch (error) {
			log("probe refused", { error: errorText(error) })
			await browser.debugger.detach({ tabId }).catch(() => {})
			throw error
		}
	}

	/** Attaches again after a pause; fails while the page still has what made Chrome detach. */
	async function resume() {
		resumedAt = Date.now()
		await browser.debugger.detach({ tabId }).catch(() => {})
		await browser.debugger.attach({ tabId }, PROTOCOL_VERSION)
		await probe()
		await setupSession(undefined, "page")
		detached = false
		note("info", "boom resumed recording")
		log("resumed")
		evaluate(TAKE_SNAPSHOT_EXPRESSION).catch(
			logFailure("taking a full snapshot failed"),
		)
		network
			.recoverAssets(sendTo())
			.then((missing) => log("recovered assets", { missing }))
			.catch(logFailure("recovering assets failed"))
		refreshPageInfo()
		snapshotStorage()
	}

	const evaluate = <Result>(expression: string) =>
		sendTo()<{ result: { value: Result } }>("Runtime.evaluate", {
			expression,
			returnByValue: true,
		}).then(({ result }) => result.value)

	function refreshPageInfo() {
		evaluate<PageInfo>(PAGE_INFO_EXPRESSION)
			.then((info) => {
				pageInfo = info
				// A tab armed without a reload has no navigation event yet.
				if (lastUrl === "about:blank") lastUrl = info.url
			})
			.catch(logFailure("reading the page info failed"))
	}

	/** Title, URL and window of the page; the last known ones while the debugger is away. */
	async function readPageInfo(): Promise<PageInfo> {
		if (!detached) {
			const info = await evaluate<PageInfo>(PAGE_INFO_EXPRESSION).catch(
				() => undefined,
			)
			if (info) pageInfo = info
		}

		return (
			pageInfo ?? {
				title: "",
				url: lastUrl,
				userAgent: navigator.userAgent,
				language: navigator.language,
				viewport: { width: 0, height: 0 },
			}
		)
	}

	/**
	 * Events of the saved window plus the environment that CDP reads at save time. A tab of the group that QA closed
	 * keeps its buffer but has no debugger: it gives its events only.
	 */
	async function captureWindow(from: number) {
		if (!detached)
			await new Promise((resolve) =>
				setTimeout(resolve, RECORDER_FLUSH_WAIT_MS),
			)
		const cookies = detached ? [] : [await readCookies()]
		const storage = detached
			? []
			: await readStorage().catch((error: unknown) => {
					logFailure("reading Web Storage failed")(error)
					return []
				})
		const windowEvents = [
			...eventsSince(events, from),
			...network.unfinished(),
			...cookies,
			...storage,
		]
		const requests = windowEvents.filter(
			(event): event is NetworkEvent => event.kind === "network",
		)
		mergePageBodies(requests, pageBodies)
		for (const request of requests)
			if (mocked.has(request.requestId)) request.mocked = true
		log("window captured", {
			from,
			detached,
			events: windowEvents.length,
			requests: requests.length,
		})

		return windowEvents.sort((a, b) => a.t - b.t)
	}

	async function readStorage() {
		const read = await evaluate<StorageRead>(STORAGE_EXPRESSION)
		const { snapshots, errors } = storageSnapshots(read, Date.now())
		if (errors.length)
			log("Web Storage unreadable", { origin: read.origin, errors })

		return snapshots
	}

	/**
	 * Storage when the tab is armed or resumed and at every page load: State then has the values before the steps of
	 * QA, and Changes a diff against the save.
	 */
	function snapshotStorage() {
		readStorage()
			.then((snapshots) => {
				for (const snapshot of snapshots) add(snapshot)
			})
			.catch(logFailure("reading Web Storage failed"))
	}

	async function readCookies(): Promise<SnapshotEvent> {
		const { cookies } = await sendTo()<{
			cookies: {
				name: string
				value: string
				domain: string
				path: string
				httpOnly: boolean
			}[]
		}>("Network.getCookies")
		const value = cookies.map(({ name, value, domain, path, httpOnly }) => ({
			name,
			value,
			domain,
			path,
			httpOnly,
		}))

		return {
			kind: "snapshot",
			t: Date.now(),
			plugin: "environment",
			key: "cookies",
			value,
		}
	}

	return {
		tabId,
		replayMs,
		/** The report whose answers this tab replays; tabs that it opens replay them too. */
		mock,
		get lastUrl() {
			return lastUrl
		},
		arm,
		disarm,
		pause,
		resume,
		note,
		/** True when Chrome refuses the debugger on this page now; the debugger is then detached. */
		isBlocked: () =>
			detached
				? Promise.resolve(false)
				: probe().then(
						() => false,
						(error: unknown) => isBlockedByForeignFrame(error),
					),
		get paused() {
			return detached
		},
		onEvent,
		captureWindow,
		assets: network.assets,
		pageInfo: readPageInfo,
		/** Tabs of one group share the start, so a tab opened during the recording keeps the same window. */
		startRecording(at: number) {
			recordingStartedAt = at
		},
		get recordingStartedAt() {
			return recordingStartedAt
		},
		stopRecording() {
			recordingStartedAt = undefined
		},
		get recording() {
			return recordingStartedAt !== undefined
		},
		/** A screenshot of the visible part of the tab now. */
		screenshot,
		media,
		/** The buffer has nothing before this time: it dropped older events to stay within its memory. */
		get availableFrom() {
			return evictedBefore
		},
		/** The latest cost of the recording in the page, and whether the buffer had to drop events early. */
		get load() {
			const latest = events.findLast(
				(event): event is RecorderLoadEvent =>
					event.kind === "performance" && event.type === "recorder-load",
			)
			if (!latest) return undefined

			return {
				level: latest.level,
				snapshotMs: latest.snapshotMs,
				evicted: evictedBefore > 0,
			}
		},
	}
}

export type TabCapture = ReturnType<typeof createTabCapture>

const SERVER_ERROR = 500

/** A 5xx answer of the stand: the page shows its failure, worth a picture. */
function isServerError(event: NetworkEvent, pageUrl: string) {
	return (event.status ?? 0) >= SERVER_ERROR && isFirstParty(event.url, pageUrl)
}
