import type { IntlShape } from "react-intl"
import type { IssueEvent, NetworkEvent, ReportEvent } from "./report.ts"
import { tabOf } from "./tabs.ts"

/**
 * Why the browser blocked a request or its cookies, in words: the facts that Chrome attached to the request itself.
 * An empty list means Chrome reported nothing.
 */
export function blockReasons(request: NetworkEvent, intl: IntlShape) {
	const { blockedCookies = [], rejectedCookies = [], failed } = request
	const cors = failed?.corsError

	return [
		...(cors
			? [`CORS ${cors.error}${cors.parameter ? ` (${cors.parameter})` : ""}`]
			: []),
		...blockedCookies.map((cookie) =>
			intl.formatMessage(
				{ id: "issues.cookieNotSent" },
				{ name: cookie.name, reasons: cookie.reasons.join(", ") },
			),
		),
		...rejectedCookies.map((cookie) =>
			intl.formatMessage(
				{ id: "issues.cookieRejected" },
				{ name: cookie.name, reasons: cookie.reasons.join(", ") },
			),
		),
	]
}

/** CDP request IDs repeat in other tabs and other sessions, and every redirect hop shares one. */
const requestKey = (event: NetworkEvent | IssueEvent, requestId: string) =>
	`${tabOf(event)}:${event.sessionId ?? ""}:${requestId}`

/** Issues of the Chrome Issues tab by the request they are about; an issue without a request is not in the map. */
export function issuesByRequest(events: ReportEvent[]) {
	const byRequest = new Map<string, IssueEvent[]>()
	for (const event of events) {
		if (event.kind !== "issue" || !event.requestId) continue
		const key = requestKey(event, event.requestId)
		byRequest.set(key, [...(byRequest.get(key) ?? []), event])
	}

	return byRequest
}

/** The issues of one hop: an issue that names a URL belongs to the hop with that URL. */
export function issuesOf(
	byRequest: Map<string, IssueEvent[]>,
	request: NetworkEvent,
) {
	const issues = byRequest.get(requestKey(request, request.requestId)) ?? []

	return issues.filter(
		(issue) => !issue.requestUrl || issue.requestUrl === request.url,
	)
}

/** Issues that name no request of the report: CSP of inline scripts, deprecations. The Console lists them. */
export function looseIssues(events: ReportEvent[]) {
	const byRequest = issuesByRequest(events)
	const placed = new Set(
		events.flatMap((event) =>
			event.kind === "network" ? issuesOf(byRequest, event) : [],
		),
	)

	return events.filter(
		(event): event is IssueEvent =>
			event.kind === "issue" && !placed.has(event),
	)
}
