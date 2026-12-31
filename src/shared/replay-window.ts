import { RRWEB } from "./replay-resources.ts"
import type { ReportEvent } from "./report.ts"

/**
 * Index of the first event to keep so that the kept events cover `from` and the replay can render:
 * the last Meta + FullSnapshot pair at or before `from`, or the first pair when none is that old.
 * `events` holds the events of one tab.
 */
export function replayStartIndex(events: ReportEvent[], from: number) {
	let start = -1
	for (let index = 0; index < events.length - 1; index++) {
		if (!isReplayStart(events, index)) continue
		if (start >= 0 && (events[index]?.t ?? 0) > from) break
		start = index
	}

	return Math.max(start, 0)
}

function isReplayStart(events: ReportEvent[], index: number) {
	const meta = events[index]
	if (meta?.kind !== "dom" || meta.event.type !== RRWEB.meta) return false

	for (let next = index + 1; next < events.length; next++) {
		const event = events[next]
		if (event?.kind === "dom") return event.event.type === RRWEB.fullSnapshot
	}

	return false
}
