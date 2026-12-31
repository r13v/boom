import type { MetricsEvent, ReportEvent } from "./report.ts"
import { tabOf } from "./tabs.ts"

export type MetricName = "heap" | "nodes" | "cpu"

/** `segment` counts runs of consecutive samples: a gap between two runs was not measured. */
export type MetricPoint = { t: number; value: number; segment: number }

/** Two samples farther apart than this are not consecutive: the tab was in the background or the capture paused. */
export const MAX_SAMPLE_GAP_MS = 5000

export function metricSamples(events: ReportEvent[], tab: number) {
	return events.filter(
		(event): event is MetricsEvent =>
			event.kind === "performance" &&
			event.type === "metrics" &&
			tabOf(event) === tab,
	)
}

/**
 * A metric over time: the used JS heap in bytes, the DOM nodes, or the share of time the main thread was busy, which
 * is the growth of `taskDuration` between two consecutive samples. A gap starts a new segment; the busy share of a
 * gap is unknown.
 */
export function metricSeries(
	samples: MetricsEvent[],
	name: MetricName,
): MetricPoint[] {
	let segment = 0

	return samples.flatMap((sample, index) => {
		const previous = samples[index - 1]
		const elapsed = previous ? sample.t - previous.t : 0
		const consecutive = previous && elapsed > 0 && elapsed <= MAX_SAMPLE_GAP_MS
		if (previous && !consecutive) segment++
		if (name === "heap")
			return [{ t: sample.t, value: sample.heapUsed, segment }]
		if (name === "nodes") return [{ t: sample.t, value: sample.nodes, segment }]
		if (!previous || !consecutive) return []

		const busy =
			((sample.taskDuration - previous.taskDuration) * 1000) / elapsed

		return [{ t: sample.t, value: Math.min(Math.max(busy, 0), 1), segment }]
	})
}
