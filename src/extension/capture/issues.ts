import type { IssueEvent } from "../../shared/report.ts"

type IssueAdded = {
	issue: { code: string; details: Record<string, unknown> }
}

/**
 * CDP `InspectorIssue`: `details` holds one `<code>Details` object, and most of them name the affected request in
 * `request`: its `requestId`, which redirect hops share, and its URL. The issue has no timestamp, so it gets the time it arrived.
 */
export function fromIssue(
	params: IssueAdded,
	sessionId: string | undefined,
	t = Date.now(),
): IssueEvent {
	const { code, details } = params.issue
	const own = Object.values(details)[0] ?? details
	const { request } = own as {
		request?: { requestId?: unknown; url?: unknown }
	}
	const requestId =
		typeof request?.requestId === "string" ? request.requestId : undefined
	const requestUrl = typeof request?.url === "string" ? request.url : undefined

	return {
		kind: "issue",
		t,
		...(sessionId && { sessionId }),
		code,
		details: own,
		...(requestId && { requestId }),
		...(requestId && requestUrl && { requestUrl }),
	}
}
