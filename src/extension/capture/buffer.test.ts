import type { eventWithTime } from "@rrweb/types"
import { describe, expect, it } from "vitest"
import type { ReportEvent, ScreenshotEvent } from "../../shared/report.ts"
import {
	eventsSince,
	evictionStart,
	insertSorted,
	screenshotsOverBudget,
} from "./buffer.ts"

function dom(t: number, type: number): ReportEvent {
	return {
		kind: "dom",
		t,
		event: { type, data: {}, timestamp: t } as eventWithTime,
	}
}

function log(t: number): ReportEvent {
	return {
		kind: "console",
		t,
		level: "log",
		source: "console",
		text: String(t),
	}
}

// Two checkouts: Meta(4)+FullSnapshot(2) at 0 and at 30, incremental events (3) between them.
const timeline = [
	dom(0, 4),
	dom(0, 2),
	log(5),
	dom(10, 3),
	dom(30, 4),
	dom(30, 2),
	log(35),
	dom(40, 3),
	log(50),
]

describe("instant replay window", () => {
	it("starts the replay at the last full snapshot before the window start [REC-6]", () => {
		const kept = eventsSince(timeline, 33)

		expect(kept[0]).toEqual(dom(30, 4))
		expect(
			kept.filter((event) => event.kind === "console").map((event) => event.t),
		).toEqual([35, 50])
	})

	it("keeps a request that started before the replay start but inside the window", () => {
		// The document request precedes the first rrweb snapshot of the page it loads.
		const kept = eventsSince([log(28), ...timeline.slice(4)], 20)

		expect(kept.map((event) => event.t)).toContain(28)
	})

	it("falls back to the first snapshot when the window is older than the buffer [REC-6]", () => {
		expect(eventsSince(timeline, -100)[0]).toEqual(dom(0, 4))
	})

	it("orders late events by time", () => {
		const events = [log(1), log(3)]
		insertSorted(events, log(2))

		expect(events.map((event) => event.t)).toEqual([1, 2, 3])
	})

	it("carries the latest snapshot of each plugin key from before the window [PLG-12]", () => {
		const live = (t: number, value: number): ReportEvent => ({
			kind: "snapshot",
			t,
			plugin: "shop",
			key: "live-settings",
			value,
		})
		const kept = eventsSince([live(1, 1), live(2, 2), ...timeline.slice(4)], 33)

		expect(kept.filter((event) => event.kind === "snapshot")).toEqual([
			live(2, 2),
		])
	})
})

describe("buffer memory limit", () => {
	const dom = (t: number, type: number): ReportEvent => ({
		kind: "dom",
		t,
		event: { type, data: {}, timestamp: t } as unknown as eventWithTime,
	})
	// Full snapshots (Meta and FullSnapshot) at 0 and 100, mutations between them.
	const events = [
		dom(0, 4),
		dom(0, 2),
		dom(10, 3),
		dom(30, 3),
		dom(100, 4),
		dom(100, 2),
		dom(110, 3),
	]

	it("moves the buffer to a later full snapshot that the replay can still render, and frees the older one [REC-7]", () => {
		const ten = { chars: 10 }
		const batchOf = () => ({ ...ten })
		// From 25 the buffer still keeps the snapshot at 0 and everything after it: seven batches.
		expect(evictionStart(events, 25, batchOf, 70)).toBeUndefined()
		const cutoff = evictionStart(events, 25, batchOf, 50)

		expect(cutoff).toBe(100)
		const kept = eventsSince(events, cutoff ?? 0)
		expect(kept.map((event) => event.t)).toEqual([100, 100, 110])
	})

	it("counts a whole batch while any event of it stays: a huge snapshot does not hide among small mutations [REC-7]", () => {
		// The mutation at 30 came in one batch with the huge snapshot at 0: an even share would count 1/3 of it.
		const huge = { chars: 900 }
		const small = { chars: 10 }
		const batchOf = (event: ReportEvent) =>
			event.t === 0 || event.t === 30 ? huge : small

		expect(evictionStart(events, 25, batchOf, 500)).toBe(100)
		expect(evictionStart(events, 25, batchOf, 2000)).toBeUndefined()
	})

	it("starts at the newest snapshot when even it does not fit: the replay needs one [REC-7]", () => {
		expect(evictionStart(events, 25, () => ({ chars: 10 }), 5)).toBe(100)
		expect(
			evictionStart(events.slice(0, 4), 5, () => ({ chars: 10 }), 5),
		).toBeUndefined()
	})
})

describe("screenshot budget", () => {
	const shot = (
		t: number,
		trigger: ScreenshotEvent["trigger"],
		size: number,
	): ScreenshotEvent => ({
		kind: "screenshot",
		t,
		media: { id: `s${t}`, mimeType: "image/webp", size },
		width: 1,
		height: 1,
		viewport: { width: 1, height: 1 },
		trigger,
	})

	it("drops automatic screenshots first, the oldest first, until the rest fit [REC-13]", () => {
		const manual = shot(1, "manual", 40)
		const oldError = shot(2, "error", 40)
		const newError = shot(3, "error", 40)
		const save = shot(4, "save", 40)

		expect(
			screenshotsOverBudget([manual, oldError, newError, save], 100),
		).toEqual([oldError, newError])
		expect(screenshotsOverBudget([manual, save], 100)).toEqual([])
		expect(screenshotsOverBudget([manual, save], 50)).toEqual([manual])
	})
})
