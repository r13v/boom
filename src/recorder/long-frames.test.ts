import { afterEach, describe, expect, it, vi } from "vitest"
import type { LongFrameEvent } from "../shared/report.ts"
import { recordLongFrames } from "./long-frames.ts"

afterEach(() => {
	vi.unstubAllGlobals()
})

function frame(blockingDuration: number) {
	return {
		startTime: 1000,
		duration: blockingDuration + 50,
		blockingDuration,
		renderStart: 1200,
		styleAndLayoutStart: 1210,
		firstUIEventTimestamp: 990,
		scripts: [
			{
				invoker: "BUTTON#search.onclick",
				invokerType: "event-listener",
				sourceURL: "https://stand.dev/search.js?v=3",
				sourceFunctionName: "renderList",
				sourceCharPosition: 120,
				duration: blockingDuration,
				forcedStyleAndLayoutDuration: 0,
			},
		],
	}
}

describe("long animation frames", () => {
	it("keeps only frames that blocked input past the threshold, on the wall clock", () => {
		let deliver: (entries: unknown[]) => void = () => {}
		vi.stubGlobal(
			"PerformanceObserver",
			class {
				constructor(callback: (list: { getEntries(): unknown[] }) => void) {
					deliver = (entries) => callback({ getEntries: () => entries })
				}
				observe() {}
			},
		)
		const events: LongFrameEvent[] = []
		const page = { performance: { timeOrigin: 1_700_000_000_000 } } as Window

		recordLongFrames(page, (event) => events.push(event))
		deliver([frame(80), frame(900)])

		expect(events).toHaveLength(1)
		expect(events[0]).toMatchObject({
			t: 1_700_000_001_000,
			blockingDuration: 900,
			renderStart: 200,
			firstInputAt: 1_700_000_000_990,
			scripts: [{ sourceFunctionName: "renderList" }],
		})
	})
})
