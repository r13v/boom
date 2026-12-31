import { replayStartIndex } from "./replay-window.ts"
import type { Report, ReportComment, ReportEvent, TabEvent } from "./report.ts"
import { activeTabAt, reportTabs, tabOf } from "./tabs.ts"

/**
 * Event kinds that a trimmed report keeps outside the part as context: they are small, and the lists of the viewer
 * show them. DOM, video, screenshots and metrics make the size of a report and stay inside the part.
 */
const CONTEXT_KINDS = new Set<ReportEvent["kind"]>([
	"network",
	"websocket",
	"console",
	"issue",
	"navigation",
	"action",
	"tab",
])

/**
 * The part of the report between `from` and `to` that QA kept in the editor. Every tab keeps its DOM events from the
 * last full snapshot before `from`, so the replay renders at `from`; the latest older snapshot of every plugin key
 * stays, as in the capture buffer; the tab that was active at `from` stays active. A comment on a moment or an event
 * outside the range becomes a comment on the whole report, so nothing QA wrote is lost. With `keepContext`, the
 * events of `CONTEXT_KINDS` outside the part go to `context`: a cut often hides the cause of a bug.
 */
export function trimReport(
	report: Report,
	from: number,
	to: number,
	keepContext = false,
): Report {
	const tabCount = reportTabs(report).length
	const kept = new Set<ReportEvent>()
	for (let tab = 0; tab < tabCount; tab++) {
		const events = report.events.filter((event) => tabOf(event) === tab)
		const domStart = replayStartIndex(events, from)
		const olderSnapshots = new Map<string, ReportEvent>()
		events.forEach((event, index) => {
			if (event.t > to) return
			if (event.kind === "dom") {
				if (index >= domStart) kept.add(event)
				return
			}
			// A video segment that started before the part still covers its start; the player starts it midway.
			if (
				event.t >= from ||
				(event.kind === "video" && event.t + event.duration > from)
			)
				kept.add(event)
			else if (event.kind === "snapshot")
				olderSnapshots.set(`${event.plugin}/${event.key}`, event)
		})
		for (const snapshot of olderSnapshots.values()) kept.add(snapshot)
	}

	const active = activeTabAt(report, from)
	const activation: TabEvent[] =
		report.tabs && active > 0
			? [{ kind: "tab", t: from, tab: active, action: "activated" }]
			: []
	const events = [
		...report.events.filter((event) => kept.has(event)),
		...activation,
	].sort((a, b) => a.t - b.t)
	const oldIndex = new Map(report.events.map((event, index) => [event, index]))
	const newIndex = new Map(
		events.map((event, index) => [oldIndex.get(event) ?? -1, index]),
	)
	const context = keepContext
		? report.events.filter(
				(event) =>
					!kept.has(event) &&
					CONTEXT_KINDS.has(event.kind) &&
					(event.t < from || event.t > to),
			)
		: []

	return {
		...report,
		meta: { ...report.meta, startedAt: from, endedAt: to },
		events,
		...(context.length > 0 && { context }),
		...(report.comments && {
			comments: report.comments.flatMap((comment) =>
				keepComment(comment, from, to, newIndex),
			),
		}),
	}
}

function keepComment(
	comment: ReportComment,
	from: number,
	to: number,
	newIndex: Map<number, number>,
): ReportComment[] {
	const { target } = comment
	if (target.kind === "report") return [comment]
	if (target.kind === "time")
		return target.t >= from && target.t <= to
			? [comment]
			: [{ ...comment, target: { kind: "report" } }]

	const index = newIndex.get(target.index)
	if (index === undefined || target.t < from || target.t > to)
		return [{ ...comment, target: { kind: "report" } }]

	return [{ ...comment, target: { ...target, index } }]
}
