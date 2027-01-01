import type { eventWithTime } from "@rrweb/types"
import { afterEach, describe, expect, it, vi } from "vitest"
import type { PerformanceEvent } from "../shared/report.ts"

let now = 0
/** Each `record()` call: its options and its emit, which the test drives as rrweb would. */
const starts: {
	inlineStylesheet?: boolean
	emit: (event: eventWithTime) => void
}[] = []
let checkouts = 0

vi.mock("rrweb", () => {
	const record = Object.assign(
		(options: (typeof starts)[number]) => {
			starts.push(options)
			return () => {}
		},
		{
			takeFullSnapshot: () => {
				checkouts++
			},
		},
	)

	return { record }
})

const { recordReplay } = await import("./replay-guard.ts")

afterEach(() => {
	now = 0
	checkouts = 0
	starts.length = 0
})

/** rrweb takes a full snapshot: Meta, `cost` ms of serialization, FullSnapshot. */
function snapshot(cost: number) {
	const emit = starts.at(-1)?.emit
	emit?.({ type: 4, data: {}, timestamp: now } as eventWithTime)
	now += cost
	emit?.({ type: 2, data: {}, timestamp: now } as eventWithTime)
}

function fakePage() {
	const tasks: (() => void)[] = []
	const intervals: (() => void)[] = []
	const page = {
		performance: { now: () => now },
		navigator: { hardwareConcurrency: 4 },
		document: { readyState: "complete" },
		setTimeout: (task: () => void) => tasks.push(task),
		setInterval: (task: () => void) => intervals.push(task),
		clearInterval: () => {},
	} as unknown as Window
	const runTasks = () => {
		for (const task of tasks.splice(0)) task()
	}

	return { page, runTasks, intervals }
}

describe("recording load", () => {
	it("times the first snapshot when rrweb takes it late, and checks out only after it", () => {
		const events: PerformanceEvent[] = []
		const { page, runTasks, intervals } = fakePage()

		recordReplay(
			page,
			() => {},
			(event) => events.push(event),
			false,
		)
		// The document is still loading: rrweb has not snapshotted, so no checkout may run yet.
		expect(intervals).toHaveLength(0)
		snapshot(200)
		runTasks()

		expect(events[0]).toMatchObject({ snapshotMs: 200, level: "heavy" })
		expect(intervals).toHaveLength(1)
		intervals[0]?.()
		expect(checkouts).toBe(1)
	})

	it("degrades once on a very slow snapshot and keeps the level [REC-9]", () => {
		const events: PerformanceEvent[] = []
		const { page, runTasks } = fakePage()

		recordReplay(
			page,
			() => {},
			(event) => events.push(event),
			false,
		)
		snapshot(900)
		runTasks()
		// The restart with coarse options takes its own snapshot, still slow: no second restart.
		snapshot(800)
		runTasks()
		snapshot(30)
		runTasks()

		expect(
			events.map((event) =>
				event.type === "recorder-load" ? [event.snapshotMs, event.level] : [],
			),
		).toEqual([
			[900, "degraded"],
			[800, "degraded"],
			[30, "degraded"],
		])
		expect(starts.map((options) => options.inlineStylesheet)).toEqual([
			true,
			false,
		])
	})

	it("only warns on a host where QA keeps the full recording [REC-10]", () => {
		const events: PerformanceEvent[] = []
		const { page, runTasks } = fakePage()

		recordReplay(
			page,
			() => {},
			(event) => events.push(event),
			true,
		)
		snapshot(900)
		runTasks()

		expect(events[0]).toMatchObject({ level: "heavy", full: true, cores: 4 })
		expect(starts).toHaveLength(1)
	})
})
