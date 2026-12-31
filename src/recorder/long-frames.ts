import {
	LONG_FRAME_BLOCKING_MS,
	type LongFrameEvent,
	type LongFrameScript,
} from "../shared/report.ts"

/** The longest scripts of a frame; the rest rarely explains the hang. */
const MAX_SCRIPTS = 5

type ScriptTiming = PerformanceEntry & {
	invoker: string
	invokerType: string
	sourceURL: string
	sourceFunctionName: string
	sourceCharPosition: number
	forcedStyleAndLayoutDuration: number
}
type LongAnimationFrame = PerformanceEntry & {
	blockingDuration: number
	renderStart: number
	styleAndLayoutStart: number
	firstUIEventTimestamp: number
	scripts: ScriptTiming[]
}

/**
 * Long animation frames with the scripts that caused them. CDP has no event for them, so the recorder observes them:
 * an observer, not a patch of a page API. Chrome without `long-animation-frame` (before 123) reports nothing.
 */
export function recordLongFrames(
	page: Window,
	sink: (event: LongFrameEvent) => void,
) {
	const epoch = (time: number) => page.performance.timeOrigin + time
	const observer = new PerformanceObserver((list) => {
		for (const entry of list.getEntries() as LongAnimationFrame[]) {
			if (entry.blockingDuration < LONG_FRAME_BLOCKING_MS) continue
			sink(longFrame(entry, epoch))
		}
	})
	observer.observe({ type: "long-animation-frame", buffered: true })
}

function longFrame(
	entry: LongAnimationFrame,
	epoch: (time: number) => number,
): LongFrameEvent {
	const relative = (time: number) =>
		time > 0 ? Math.round(time - entry.startTime) : undefined
	const scripts = [...entry.scripts]
		.sort((a, b) => b.duration - a.duration)
		.slice(0, MAX_SCRIPTS)
		.map(
			(script): LongFrameScript => ({
				invoker: script.invoker,
				invokerType: script.invokerType,
				sourceURL: script.sourceURL,
				sourceFunctionName: script.sourceFunctionName,
				sourceCharPosition: script.sourceCharPosition,
				duration: Math.round(script.duration),
				forcedStyleAndLayoutDuration: Math.round(
					script.forcedStyleAndLayoutDuration,
				),
			}),
		)
	const renderStart = relative(entry.renderStart)
	const styleAndLayoutStart = relative(entry.styleAndLayoutStart)

	return {
		kind: "performance",
		type: "long-frame",
		t: epoch(entry.startTime),
		duration: Math.round(entry.duration),
		blockingDuration: Math.round(entry.blockingDuration),
		...(renderStart !== undefined && { renderStart }),
		...(styleAndLayoutStart !== undefined && { styleAndLayoutStart }),
		...(entry.firstUIEventTimestamp > 0 && {
			firstInputAt: epoch(entry.firstUIEventTimestamp),
		}),
		scripts,
	}
}
