import type { ReportComment } from "../../shared/report.ts"

/**
 * Files of the extension origin in OPFS, shared by the service worker, the offscreen document and the editor page,
 * so data of any size avoids the 64 MiB limit of `runtime.sendMessage`:
 *
 * - `video/<tabId>/<start>-<end>.webm`: segments of the video of a tab;
 * - `downloads/<uuid>.zip`: a finished archive on its way to `chrome.downloads`;
 * - `editor/<key>/`: the report of the editor in the layout of the archive, `report.json`, `draft.json`,
 *   `attachments/<id>` and `media/<id>`.
 *
 * `createWritable` publishes the content of a file only on `close`, so a reader sees a file empty or whole. A file
 * from OPFS has no MIME type: it comes from the report.
 */
/** Editor reports and drafts older than this go away. */
const EDITOR_KEEP_MS = 7 * 24 * 60 * 60 * 1000
/** A download archive is older than this only when the service worker stopped during its download. */
const DOWNLOAD_KEEP_MS = 60 * 60 * 1000

async function directory(path: string[], create = false) {
	let handle = await navigator.storage.getDirectory()
	for (const name of path)
		handle = await handle.getDirectoryHandle(name, { create })

	return handle
}

async function writeFile(path: string[], name: string, data: Blob | string) {
	const file = await (await directory(path, true)).getFileHandle(name, {
		create: true,
	})
	const writable = await file.createWritable()
	try {
		await writable.write(data)
		await writable.close()
	} catch (error) {
		await writable.abort().catch(() => {})
		throw error
	}
}

const readFile = async (path: string[], name: string) =>
	(await directory(path)).getFileHandle(name).then((handle) => handle.getFile())

/** A missing entry is already what the caller wants. */
async function remove(path: string[], name: string) {
	try {
		await (await directory(path)).removeEntry(name, { recursive: true })
	} catch (error) {
		if (!isNotFound(error)) throw error
	}
}

const isNotFound = (error: unknown) =>
	error instanceof DOMException && error.name === "NotFoundError"

/** For a read: a missing file or directory is `undefined`, any other error stays. */
function missing(error: unknown): undefined {
	if (isNotFound(error)) return undefined
	throw error
}

const names = async (path: string[]) =>
	(await directory(path)
		.then((handle) => Array.fromAsync(handle.keys()))
		.catch(missing)) ?? []

export const putDownload = (key: string, file: Blob) =>
	writeFile(["downloads"], `${key}.zip`, file)
export const getDownload = (key: string) =>
	readFile(["downloads"], `${key}.zip`)
export const deleteDownload = (key: string) =>
	remove(["downloads"], `${key}.zip`)

/** Key of an editor report: the time prefix lets an old one go away without reading it. */
export const editorKey = () => `editor-${Date.now()}-${crypto.randomUUID()}`

/** What QA did in the editor; the files of the comments sit in files of their own, written once. */
export type EditorDraft = {
	range?: { from: number; to: number }
	comments: ReportComment[]
}

export type EditorFolder = "attachments" | "media"

/** Written last by the service worker: an editor directory without it is not complete. */
export const putEditorReport = (key: string, json: string) =>
	writeFile(["editor", key], "report.json", json)
/** `undefined` when the report went away or was never complete. */
export const getEditorReport = (key: string) =>
	readFile(["editor", key], "report.json")
		.then((file) => file.text())
		.catch(missing)

/** Drafts are written one after another: of two open writables of one file, the one that closes last wins. */
let draftWrites: Promise<unknown> = Promise.resolve()

export function putEditorDraft(key: string, draft: EditorDraft) {
	const json = JSON.stringify(draft)
	const write = draftWrites.then(() =>
		writeFile(["editor", key], "draft.json", json),
	)
	draftWrites = write.catch(() => {})

	return write
}

/** `undefined` also for an empty file: the first save of the draft did not finish. */
export async function getEditorDraft(
	key: string,
): Promise<EditorDraft | undefined> {
	const json = await readFile(["editor", key], "draft.json")
		.then((file) => file.text())
		.catch(missing)

	return json ? JSON.parse(json) : undefined
}

export const putEditorFile = (
	key: string,
	folder: EditorFolder,
	id: string,
	file: Blob,
) => writeFile(["editor", key, folder], id, file)
/** The file with the MIME type of its attachment or media reference; `undefined` when it is not stored. */
export const getEditorFile = (
	key: string,
	folder: EditorFolder,
	id: string,
	mimeType: string,
) =>
	readFile(["editor", key, folder], id)
		.then((file) => file.slice(0, file.size, mimeType))
		.catch(missing)

/**
 * Drops editor directories older than `EDITOR_KEEP_MS`, complete or not, and download archives older than
 * `DOWNLOAD_KEEP_MS`: the service worker stopped before it deleted them.
 */
export async function deleteStaleFiles(now = Date.now()) {
	for (const key of await names(["editor"])) {
		const created = Number(/^editor-(\d+)-/.exec(key)?.[1])
		if (!created || now - created > EDITOR_KEEP_MS)
			await remove(["editor"], key)
	}
	const downloads = await directory(["downloads"], true)
	for await (const handle of downloads.values()) {
		if (handle.kind !== "file") continue
		const file = await handle.getFile()
		if (now - file.lastModified > DOWNLOAD_KEEP_MS)
			await remove(["downloads"], handle.name)
	}
}

/**
 * A segment of the video of a tab, a WebM file of its own: the offscreen document records it and the service worker
 * reads it at a save. OPFS and not the memory of either: minutes of video do not fit there.
 */
type VideoSegment = {
	start: number
	end: number
	blob: Blob
}

/** Every segment is WebM; the codec is inside the file. */
export const VIDEO_MIME_TYPE = "video/webm"
const SEGMENT_NAME = /^(\d+)-(\d+)\.webm$/

export const putVideoSegment = (
	tabId: number,
	start: number,
	end: number,
	blob: Blob,
) => writeFile(["video", String(tabId)], `${start}-${end}.webm`, blob)

/** The stored segments of a tab by start time; a file still empty is a segment that is being written. */
export async function getVideoSegments(tabId: number) {
	const segments: VideoSegment[] = []
	for (const name of await names(["video", String(tabId)])) {
		const match = SEGMENT_NAME.exec(name)
		if (!match) continue
		// A segment older than the window can go away between the listing and the read.
		const file = await readFile(["video", String(tabId)], name).catch(missing)
		if (!file?.size) continue
		segments.push({
			start: Number(match[1]),
			end: Number(match[2]),
			blob: file.slice(0, file.size, VIDEO_MIME_TYPE),
		})
	}

	return segments.sort((a, b) => a.start - b.start)
}

/** Drops the segments of a tab that started before `before`, or all of them. */
export async function deleteVideoSegments(tabId: number, before?: number) {
	if (before === undefined) return remove(["video"], String(tabId))

	for (const name of await names(["video", String(tabId)])) {
		const start = Number(SEGMENT_NAME.exec(name)?.[1])
		if (start < before) await remove(["video", String(tabId)], name)
	}
}
