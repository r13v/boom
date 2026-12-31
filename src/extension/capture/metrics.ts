import type { MetricsEvent } from "../../shared/report.ts"

/** One sample a second shows when a leak or a busy loop started and costs little on the CDP channel. */
export const METRICS_INTERVAL_MS = 1000

const NAMES = {
	JSHeapUsedSize: "heapUsed",
	JSHeapTotalSize: "heapTotal",
	Nodes: "nodes",
	JSEventListeners: "listeners",
	Documents: "documents",
	Frames: "frames",
	LayoutCount: "layoutCount",
	RecalcStyleCount: "recalcStyleCount",
	TaskDuration: "taskDuration",
	ScriptDuration: "scriptDuration",
	LayoutDuration: "layoutDuration",
} as const

/** A sample of CDP `Performance.getMetrics`; a metric that Chrome did not report is 0. */
export function metricsEvent(
	metrics: { name: string; value: number }[],
	t: number,
): MetricsEvent {
	const event: MetricsEvent = {
		kind: "performance",
		type: "metrics",
		t,
		heapUsed: 0,
		heapTotal: 0,
		nodes: 0,
		listeners: 0,
		documents: 0,
		frames: 0,
		layoutCount: 0,
		recalcStyleCount: 0,
		taskDuration: 0,
		scriptDuration: 0,
		layoutDuration: 0,
	}
	for (const { name, value } of metrics) {
		const field = NAMES[name as keyof typeof NAMES]
		if (field) event[field] = value
	}

	return event
}
