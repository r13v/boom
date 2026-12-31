import { browser } from "wxt/browser"
import type { BackgroundRequest, OffscreenRequest } from "../messages.ts"
import { deleteVideoSegments, putVideoSegment } from "../report/report-store.ts"

/**
 * WebM can be cut only at a key frame, so the recorder restarts `MediaRecorder` this often and every segment is a
 * file of its own. Shorter segments cost a key frame each; longer ones keep more seconds before the window.
 */
const SEGMENT_MS = 10_000
/** The first codec that Chrome records: VP9 is smaller, VP8 is everywhere. */
const CODECS = ["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"]
/**
 * The target bitrate of the encoder, about 7.5 MB per minute of the window: the video is always on, and the report
 * carries the whole window. A target, not a limit: the encoder may exceed it on busy frames.
 */
const VIDEO_BITS_PER_SECOND = 1_000_000
/**
 * Tab capture sends the device pixels of the tab: on a Retina display a 60 fps page costs the extension about three
 * cores. Two pixels per CSS pixel keep text readable, and 30 fps keep motion.
 */
const MAX_VIDEO_DPR = 2
const MAX_FRAME_RATE = 30

/**
 * One `MediaRecorder` and the chunks it gave: a segment never mixes the chunks of another recorder. `stopped` settles
 * on its stop event, which also comes when the stream ends on its own: the recorder then goes inactive first and
 * gives its last chunk after (MediaStream Recording, "all recorded tracks become ended").
 */
type Segment = {
	recorder: MediaRecorder
	start: number
	chunks: Blob[]
	stopped: Promise<unknown>
}

type Recording = {
	stream: MediaStream
	keepMs: number
	segment?: Segment
	timer?: ReturnType<typeof setTimeout>
	/** The operations of a tab run one after another: a timer flush and a save flush must not interleave. */
	queue: Promise<void>
	stopped: boolean
}

const recordings = new Map<number, Recording>()

function enqueue(recording: Recording, operation: () => Promise<void>) {
	const next = recording.queue.then(operation)
	recording.queue = next.catch(() => {})

	return next
}

/** Runs in the offscreen document: the service worker has no `getUserMedia`. */
export async function startVideo({
	tabId,
	streamId,
	keepMs,
	width,
	height,
}: Extract<OffscreenRequest, { type: "start-video" }>) {
	if (recordings.has(tabId)) return

	// The legacy constraints of tab capture: `max*` scales the picture down and keeps its aspect ratio.
	const stream = await navigator.mediaDevices.getUserMedia({
		audio: false,
		video: {
			mandatory: {
				chromeMediaSource: "tab",
				chromeMediaSourceId: streamId,
				maxFrameRate: MAX_FRAME_RATE,
				...(width &&
					height && {
						maxWidth: width * MAX_VIDEO_DPR,
						maxHeight: height * MAX_VIDEO_DPR,
					}),
			},
		},
	} as MediaStreamConstraints)
	const recording: Recording = {
		stream,
		keepMs,
		queue: Promise.resolve(),
		stopped: false,
	}
	recordings.set(tabId, recording)
	// QA pressed "Stop sharing" or closed the tab: the last segment stays, and the background learns it.
	for (const track of stream.getVideoTracks())
		track.addEventListener("ended", () => {
			stopVideo(tabId)
				.then(
					() => reportEnded(tabId),
					(error: unknown) => reportEnded(tabId, error),
				)
				.catch(() => {})
		})
	begin(tabId, recording)
}

/** The background releases the offscreen document, the popup offers the video again, and the debug log gets the error. */
function reportEnded(tabId: number, error?: unknown) {
	return browser.runtime.sendMessage({
		type: "video-ended",
		tabId,
		...(error !== undefined && { error: String(error) }),
	} satisfies BackgroundRequest)
}

/** Stores the current segment and starts the next one; a save calls it to get the last seconds. */
export function flushVideo(tabId: number) {
	const recording = recordings.get(tabId)
	if (!recording) return Promise.resolve()

	return enqueue(recording, async () => {
		try {
			await finish(tabId, recording)
		} catch (error) {
			// A segment that OPFS refused cannot be kept, and the next one would fail the same way: the video ends
			// visibly, with the segments stored before.
			recordings.delete(tabId)
			recording.stopped = true
			stopTracks(recording)
			await reportEnded(tabId, error)
			return
		}
		if (!recording.stopped) begin(tabId, recording)
	})
}

export function stopVideo(tabId: number) {
	const recording = recordings.get(tabId)
	if (!recording) return Promise.resolve()

	recordings.delete(tabId)
	recording.stopped = true

	return enqueue(recording, async () => {
		try {
			await finish(tabId, recording)
		} finally {
			stopTracks(recording)
		}
	})
}

const stopTracks = (recording: Recording) => {
	for (const track of recording.stream.getTracks()) track.stop()
}

function begin(tabId: number, recording: Recording) {
	const mimeType = CODECS.find((codec) => MediaRecorder.isTypeSupported(codec))
	const recorder = new MediaRecorder(recording.stream, {
		mimeType,
		videoBitsPerSecond: VIDEO_BITS_PER_SECOND,
	})
	const segment: Segment = {
		recorder,
		start: Date.now(),
		chunks: [],
		stopped: new Promise((resolve) =>
			recorder.addEventListener("stop", resolve, { once: true }),
		),
	}
	recorder.addEventListener("dataavailable", (event) =>
		segment.chunks.push(event.data),
	)
	recorder.start()
	recording.segment = segment
	recording.timer = setTimeout(() => {
		flushVideo(tabId).catch(() => {})
	}, SEGMENT_MS)
}

/** Stops the current segment and stores it; segments older than the window go away. */
async function finish(tabId: number, recording: Recording) {
	clearTimeout(recording.timer)
	const { segment } = recording
	recording.segment = undefined
	if (!segment) return

	if (segment.recorder.state !== "inactive") segment.recorder.stop()
	await segment.stopped
	const end = Date.now()
	const blob = new Blob(segment.chunks, { type: segment.recorder.mimeType })
	if (blob.size > 0) await putVideoSegment(tabId, segment.start, end, blob)
	await deleteVideoSegments(tabId, end - recording.keepMs - SEGMENT_MS)
}
