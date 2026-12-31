import type { Report } from "../../shared/report.ts"

/**
 * The part of the report the player shows, absolute times. The buffer keeps DOM events from a full snapshot before
 * the window, so it starts at the window start; tab switches and requests after the last DOM change stay reachable;
 * an exported report ends where QA cut it.
 */
export function reportRange(report: Report) {
	const domTimes = report.events.flatMap((event) =>
		event.kind === "dom" ? [event.t] : [],
	)
	const first = domTimes.length ? Math.min(...domTimes) : report.meta.startedAt
	const last = Math.max(...domTimes, report.events.at(-1)?.t ?? 0)

	return {
		from: Math.max(first, report.meta.startedAt),
		to: Math.min(last, report.meta.endedAt ?? Number.POSITIVE_INFINITY),
	}
}
