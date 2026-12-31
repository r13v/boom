import { RRWEB } from "../../shared/replay-resources.ts"
import { replayStartIndex } from "../../shared/replay-window.ts"
import type { ReportEvent, ScreenshotEvent } from "../../shared/report.ts"

/** Instant Replay length when QA has not set one in the popup: a dashcam keeps the last 5 minutes. */
export const INSTANT_REPLAY_MS = 5 * 60_000

/**
 * Recorder batches above this many characters in the buffer push out the oldest events before the window does: a
 * heavy page would otherwise fill the memory of the service worker, and its restart loses the whole buffer.
 */
const MAX_BUFFER_CHARS = 150 * 1024 * 1024

/**
 * Screenshot files of the buffer above this many bytes push out older screenshots: they come from CDP, not from the
 * recorder, so `MAX_BUFFER_CHARS` does not count them.
 */
const MAX_MEDIA_BYTES = 50 * 1024 * 1024

/**
 * The screenshots to drop so that the rest fit into `maxBytes`: automatic ones first, then those QA took, oldest
 * first in each group. A shot of a page error repeats; a shot QA asked for was a decision.
 */
export function screenshotsOverBudget(
	shots: ScreenshotEvent[],
	maxBytes = MAX_MEDIA_BYTES,
) {
	let total = shots.reduce((sum, shot) => sum + shot.media.size, 0)
	const candidates = [
		...shots.filter((shot) => shot.trigger === "error"),
		...shots.filter((shot) => shot.trigger !== "error"),
	]
	const dropped: ScreenshotEvent[] = []
	for (const shot of candidates) {
		if (total <= maxBytes) break
		dropped.push(shot)
		total -= shot.media.size
	}

	return dropped
}

/** A recorder batch as it arrived: the size of its payload. */
export type Batch = { chars: number }

/**
 * Where the buffer has to start so that the recorder batches it keeps fit into `maxChars`: the earliest full snapshot
 * from which they fit, because the replay renders only from a full snapshot. A batch counts whole while the buffer
 * keeps any event of it: one batch may hold small mutations and a huge full snapshot, and an even share would hide
 * the snapshot. `undefined` when the buffer fits or no later snapshot exists. When even the newest snapshot onward is
 * larger, the buffer starts there anyway: a soft limit, the replay needs one snapshot.
 */
export function evictionStart(
	events: ReportEvent[],
	windowStart: number,
	batchOf: (event: ReportEvent) => Batch | undefined,
	maxChars = MAX_BUFFER_CHARS,
) {
	const keptSize = (from: number) => {
		const batches = new Set(
			eventsSince(events, from).flatMap((event) => batchOf(event) ?? []),
		)

		return [...batches].reduce((sum, batch) => sum + batch.chars, 0)
	}
	if (keptSize(windowStart) <= maxChars) return undefined

	const snapshots = events.flatMap((event) =>
		event.kind === "dom" &&
		event.event.type === RRWEB.meta &&
		event.t > windowStart
			? [event.t]
			: [],
	)

	return snapshots.find((t) => keptSize(t) <= maxChars) ?? snapshots.at(-1)
}

/**
 * Events of a window that starts at `from`: DOM events from a renderable point, other events from `from`, and the
 * latest older snapshot of every plugin key. A page reports live settings and experiments once when it loads, and
 * Instant Replay minutes later still needs them.
 */
export function eventsSince(events: ReportEvent[], from: number) {
	const start = replayStartIndex(events, from)
	const latestOlderSnapshot = new Map<string, ReportEvent>()
	for (const event of events) {
		if (event.kind === "snapshot" && event.t < from)
			latestOlderSnapshot.set(`${event.plugin}/${event.key}`, event)
	}
	const carried = new Set(latestOlderSnapshot.values())

	return events.filter((event, index) => {
		if (event.kind === "dom") return index >= start

		return event.t >= from || carried.has(event)
	})
}

/** Keeps events sorted by time; CDP and page events arrive out of order by up to a flush interval. */
export function insertSorted(events: ReportEvent[], event: ReportEvent) {
	let index = events.length
	while (index > 0 && (events[index - 1]?.t ?? 0) > event.t) index--
	events.splice(index, 0, event)
}
