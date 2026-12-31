import { browser } from "wxt/browser"
import { buildBugDraft } from "../../shared/bug-draft.ts"
import type { EnvironmentFacts, Plugin } from "../../shared/plugin.ts"
import { labelOf, type PluginFile } from "../../shared/plugin-data.ts"
import type { ReportMeta, VideoEvent } from "../../shared/report.ts"
import { writeReportArchive } from "../../shared/report-archive.ts"
import { intlFor, isLocale } from "../../viewer/i18n/messages.ts"
import { debug } from "../capture/debug-log.ts"
import type { TabCapture } from "../capture/tab-capture.ts"
import type { TabGroup } from "../capture/tab-group.ts"
import { LOCALE_KEY, type OffscreenRequest } from "../messages.ts"
import { holdOffscreen, releaseOffscreen } from "../offscreen-document.ts"
import { buildReport, reportFileName } from "./build-report.ts"
import { mergeTabs, type TabWindow } from "./merge-tabs.ts"
import {
	deleteDownload,
	editorKey,
	getVideoSegments,
	putDownload,
	putEditorFile,
	putEditorReport,
	VIDEO_MIME_TYPE,
} from "./report-store.ts"

type GroupInput = {
	group: TabGroup
	captureOf: (tabId: number) => TabCapture | undefined
	savedTabId: number
	mode: ReportMeta["mode"]
	plugins: Pick<Plugin, "name" | "version">[]
	/** Their files go into the archive, so the viewer of a developer can run them. */
	runtimePlugins: PluginFile[]
}

/** Downloads the report of the group as one archive; returns the file name and the bug draft. */
export async function saveReport(input: GroupInput) {
	const { report, fileName, media } = await buildGroupReport(input)
	const archive = await writeReportArchive(
		report,
		[],
		media,
		pluginFiles(input.runtimePlugins),
	)
	debug({
		tabId: input.savedTabId,
		source: "save",
		message: "downloading",
		data: { fileName, bytes: archive.size },
	})

	const stored = await browser.storage.local.get(LOCALE_KEY)
	const locale = stored[LOCALE_KEY]
	const intl = intlFor(isLocale(locale) ? locale : "en")
	const facts = await download(fileName, archive, intl.locale)

	return { fileName, bugDraft: buildBugDraft(report, fileName, intl, facts) }
}

const pluginFiles = (files: PluginFile[]) =>
	new Map(files.map((file) => [labelOf(file), file.source]))

/**
 * Hands the report of the group to the editor page (trim, comments, export) through OPFS and opens it in a new tab
 * next to the tab where QA saved.
 */
export async function openEditor(input: GroupInput) {
	const { report, media } = await buildGroupReport(input)
	const key = editorKey()
	for (const [id, blob] of media) await putEditorFile(key, "media", id, blob)
	await putEditorReport(key, JSON.stringify(report))
	const savedTab = await browser.tabs.get(input.savedTabId)
	await browser.tabs.create({
		url: browser.runtime.getURL(`/editor.html#${key}`),
		index: savedTab.index + 1,
		windowId: savedTab.windowId,
	})
}

/**
 * One report of the window of every tab in the group. The window starts at the same time in every tab: the start of
 * the recording or of Instant Replay of the tab where QA saved.
 */
async function buildGroupReport({
	group,
	captureOf,
	savedTabId,
	mode,
	plugins,
}: GroupInput) {
	const saved = captureOf(savedTabId)
	if (!saved) throw new Error("The tab is not armed")
	// The tab as QA saw it when saving; a refused shot leaves the report without it.
	await saved.screenshot("save").catch((error: unknown) =>
		debug({
			tabId: savedTabId,
			source: "save",
			message: "the screenshot at save failed",
			data: { error: String(error) },
		}),
	)
	const requested =
		mode === "recording" && saved.recordingStartedAt
			? saved.recordingStartedAt
			: Date.now() - saved.replayMs
	// A tab that evicted old events has nothing before its cutoff; one start keeps the tabs of the report on one clock.
	const from = Math.max(
		requested,
		...group.members.map((tabId) => captureOf(tabId)?.availableFrom ?? 0),
	)
	await Promise.all(group.members.map(flushVideo))
	const videos = await Promise.all(
		group.members.map((tabId) => videoWindow(tabId, from)),
	)
	const videoEvents = new Map(
		videos.map(({ tabId, events }) => [tabId, events]),
	)
	const windows = await Promise.all(
		group.members.flatMap((tabId) => {
			const capture = captureOf(tabId)

			return capture
				? [
						tabWindow(
							capture,
							group.closed.has(tabId),
							from,
							videoEvents.get(tabId) ?? [],
						),
					]
				: []
		}),
	)
	const page = await saved.pageInfo()
	const merged = mergeTabs(group, windows, from, savedTabId)
	const assets = new Map(
		group.members
			.flatMap((tabId) => captureOf(tabId)?.assets() ?? [])
			.map((asset) => [asset.url, asset]),
	)
	const report = buildReport({
		page,
		events: merged.events,
		from,
		assets: [...assets.values()],
		mode,
		extensionVersion: browser.runtime.getManifest().version,
		plugins,
		tabs: merged.tabs,
		savedTab: merged.savedTab,
	})
	if (saved.mock) report.meta.mockedFrom = saved.mock.source
	debug({
		tabId: savedTabId,
		source: "save",
		message: "report built",
		data: {
			mode,
			from,
			tabs: merged.tabs?.length ?? 1,
			events: report.events.length,
			assets: report.assets.length,
		},
	})

	const media = new Map([
		...group.members.flatMap((tabId) => [...(captureOf(tabId)?.media ?? [])]),
		...videos.flatMap((video) => [...video.media]),
	])

	return {
		report,
		fileName: reportFileName(page.url, report.meta.createdAt),
		media,
	}
}

async function tabWindow(
	capture: TabCapture,
	closed: boolean,
	from: number,
	video: VideoEvent[],
): Promise<TabWindow> {
	const events = [...(await capture.captureWindow(from)), ...video].sort(
		(a, b) => a.t - b.t,
	)
	const info = closed ? undefined : await capture.pageInfo()

	return {
		tabId: capture.tabId,
		events,
		title: info?.title ?? "",
		url: info?.url || capture.lastUrl,
	}
}

/** The last seconds of a video are in its current segment: the offscreen document stores it first. */
async function flushVideo(tabId: number) {
	if (!(await browser.offscreen.hasDocument())) return

	// A failed flush costs the last seconds of the video, not the save: the debug log keeps the reason.
	const result: unknown = await browser.runtime
		.sendMessage({
			target: "offscreen",
			type: "flush-video",
			tabId,
		} satisfies OffscreenRequest)
		.catch((error: unknown) => ({ error: String(error) }))
	if (isVideoError(result))
		debug({
			tabId,
			source: "save",
			message: "the last video segment is not stored",
			data: { error: result.error },
		})
}

const isVideoError = (result: unknown): result is { error: string } =>
	typeof result === "object" && result !== null && "error" in result

/** Video segments of a tab that end inside the window: a segment that starts earlier still shows its last seconds. */
async function videoWindow(tabId: number, from: number) {
	const stored = await getVideoSegments(tabId).catch((error: unknown) => {
		debug({
			tabId,
			source: "save",
			message:
				"the video segments are not readable: the report goes without video",
			data: { error: String(error) },
		})
		return []
	})
	const segments = stored.filter((segment) => segment.end > from)
	const media = new Map<string, Blob>()
	const events = segments.map((segment): VideoEvent => {
		const id = `video-${tabId}-${segment.start}`
		media.set(id, segment.blob)

		return {
			kind: "video",
			t: segment.start,
			media: { id, mimeType: VIDEO_MIME_TYPE, size: segment.blob.size },
			duration: segment.end - segment.start,
		}
	})

	return { tabId, events, media }
}

/** Saves run one at a time: they share one offscreen document, and closing it revokes every blob URL in it. */
let downloadQueue: Promise<unknown> = Promise.resolve()

function download(fileName: string, file: Blob, locale: string) {
	const next = downloadQueue.then(() => downloadNow(fileName, file, locale))
	downloadQueue = next.catch(() => {})

	return next
}

/**
 * The offscreen document first asks the plugins of the stored archive for the facts of the bug draft: runtime plugins
 * run in frames, which need a document. Then it creates the blob URL and must live until Chrome finishes reading it,
 * so the download releases it only after `downloads.onChanged` reports `complete` or `interrupted`.
 */
async function downloadNow(fileName: string, file: Blob, locale: string) {
	const key = crypto.randomUUID()
	await putDownload(key, file)
	let url: string | undefined
	try {
		await holdOffscreen(`download:${key}`)
		const answer: { facts?: EnvironmentFacts; error?: string } =
			await browser.runtime.sendMessage({
				target: "offscreen",
				type: "environment-facts",
				key,
				locale,
			} satisfies OffscreenRequest)
		if (!answer?.facts)
			throw new Error(answer?.error ?? "The offscreen document gave no facts")
		url = await browser.runtime.sendMessage({
			target: "offscreen",
			type: "create-url",
			key,
		} satisfies OffscreenRequest)
		if (!url)
			throw new Error("The offscreen document did not create the download URL")
		await downloadOnce({ url, filename: fileName })

		return answer.facts
	} finally {
		if (url)
			await browser.runtime
				.sendMessage({
					target: "offscreen",
					type: "revoke-url",
					url,
				} satisfies OffscreenRequest)
				.catch(() => {})
		await deleteDownload(key).catch(() => {})
		await releaseOffscreen(`download:${key}`)
	}
}

/** A small file finishes before `download()` resolves, so the listener starts first and the current state is checked too. */
function downloadOnce(options: { url: string; filename: string }) {
	return new Promise<void>((resolve, reject) => {
		let downloadId: number | undefined
		const finished = new Set<number>()
		const finish = (id: number) => {
			finished.add(id)
			if (id !== downloadId) return

			browser.downloads.onChanged.removeListener(listener)
			resolve()
		}
		const listener = (delta: { id: number; state?: { current?: string } }) => {
			const state = delta.state?.current
			if (state === "complete" || state === "interrupted") {
				debug({ source: "save", message: `download ${state}` })
				finish(delta.id)
			}
		}
		browser.downloads.onChanged.addListener(listener)

		browser.downloads
			.download(options)
			.then(async (id) => {
				downloadId = id
				const [item] = await browser.downloads.search({ id })
				if (
					finished.has(id) ||
					item?.state === "complete" ||
					item?.state === "interrupted"
				)
					finish(id)
			})
			.catch((error: unknown) => {
				browser.downloads.onChanged.removeListener(listener)
				reject(error)
			})
	})
}
