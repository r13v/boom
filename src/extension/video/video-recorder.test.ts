import { afterEach, describe, expect, it, vi } from "vitest"

const stored: { start: number; size: number }[] = []
/** OPFS writes finish when the test lets them: a slow write is when the races happen. */
let releasePut: (() => void)[] = []
/** The next write fails, as OPFS does when the disk is full. */
let failNextPut = false

const sent: unknown[] = []

vi.mock("wxt/browser", () => ({
	browser: {
		runtime: {
			sendMessage: async (message: unknown) => {
				sent.push({ message, storedBefore: stored.length })
				return true
			},
		},
	},
}))
vi.mock("../report/report-store.ts", () => ({
	putVideoSegment: (_tabId: number, start: number, _end: number, blob: Blob) =>
		new Promise<void>((resolve, reject) => {
			const fail = failNextPut
			failNextPut = false
			releasePut.push(() => {
				if (fail) return reject(new DOMException("quota", "QuotaExceededError"))
				stored.push({ start, size: blob.size })
				resolve()
			})
		}),
	deleteVideoSegments: async () => {},
}))

let recorders: FakeRecorder[] = []

class FakeRecorder extends EventTarget {
	state: "inactive" | "recording" = "inactive"
	mimeType = "video/webm"
	static isTypeSupported = () => true
	constructor() {
		super()
		recorders.push(this)
	}
	start() {
		this.state = "recording"
	}
	/** Chrome gives the last chunk, then the stop event, a moment after `stop()`. */
	stop() {
		this.state = "inactive"
		this.finishLater()
	}
	/** The stream ended: the recorder goes inactive on its own and gives its last chunk after. */
	end() {
		this.state = "inactive"
		this.finishLater()
	}
	finishLater() {
		setTimeout(() => {
			const data = new Blob([new Uint8Array(5)])
			this.dispatchEvent(Object.assign(new Event("dataavailable"), { data }))
			this.dispatchEvent(new Event("stop"))
		})
	}
}

vi.stubGlobal("MediaRecorder", FakeRecorder)
/** The video track of the last stream: the test ends it as "Stop sharing" does. */
let track = new EventTarget()

vi.stubGlobal("navigator", {
	mediaDevices: {
		getUserMedia: async () => {
			track = new EventTarget()
			return {
				getVideoTracks: () => [track],
				getTracks: () => [{ stop() {} }],
			}
		},
	},
})

const { flushVideo, startVideo, stopVideo } = await import(
	"./video-recorder.ts"
)

afterEach(() => {
	sent.length = 0
	stored.length = 0
	recorders = []
	releasePut = []
})

/** Lets the stores of the queued segments finish, one by one, as they come. */
async function settle() {
	for (let round = 0; round < 10; round++) {
		await new Promise((resolve) => setTimeout(resolve))
		for (const release of releasePut.splice(0)) release()
	}
}

describe("video segments", () => {
	it("keeps every segment whole when a timer flush and a save flush meet [REC-16]", async () => {
		await startVideo({
			target: "offscreen",
			type: "start-video",
			tabId: 1,
			streamId: "stream",
			keepMs: 60_000,
		})
		const timer = flushVideo(1)
		const save = flushVideo(1)
		await settle()
		await Promise.all([timer, save])

		// Two segments stored with their bytes, and one recorder running: no two recorders on one stream.
		expect(stored.map((segment) => segment.size)).toEqual([5, 5])
		expect(
			recorders.filter((recorder) => recorder.state === "recording"),
		).toHaveLength(1)
		const stop = stopVideo(1)
		await settle()
		await stop
	})

	it("starts no recorder after a stop that came during a flush", async () => {
		await startVideo({
			target: "offscreen",
			type: "start-video",
			tabId: 2,
			streamId: "stream",
			keepMs: 60_000,
		})
		const flush = flushVideo(2)
		const stop = stopVideo(2)
		await settle()
		await Promise.all([flush, stop])

		expect(recorders.every((recorder) => recorder.state === "inactive")).toBe(
			true,
		)
		expect(stored).toHaveLength(1)
	})

	it("keeps the last segment when the stream ends on its own, and tells the background after storing it", async () => {
		await startVideo({
			target: "offscreen",
			type: "start-video",
			tabId: 3,
			streamId: "stream",
			keepMs: 60_000,
		})
		recorders.at(-1)?.end()
		track.dispatchEvent(new Event("ended"))
		await settle()

		expect(stored).toHaveLength(1)
		expect(sent).toEqual([
			{ message: { type: "video-ended", tabId: 3 }, storedBefore: 1 },
		])
	})

	it("ends the video visibly when OPFS refuses a segment, instead of recording nothing", async () => {
		await startVideo({
			target: "offscreen",
			type: "start-video",
			tabId: 4,
			streamId: "stream",
			keepMs: 60_000,
		})
		failNextPut = true
		const flush = flushVideo(4)
		await settle()
		await flush

		expect(recorders.every((recorder) => recorder.state === "inactive")).toBe(
			true,
		)
		expect(sent).toEqual([
			{
				message: {
					type: "video-ended",
					tabId: 4,
					error: "QuotaExceededError: quota",
				},
				storedBefore: 0,
			},
		])
	})
})
