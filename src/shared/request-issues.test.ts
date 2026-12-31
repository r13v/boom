import { describe, expect, it } from "vitest"
import type { IssueEvent, NetworkEvent, ReportEvent } from "./report.ts"
import { issuesByRequest, issuesOf, looseIssues } from "./request-issues.ts"

function hop(url: string, redirectHop: number, tab?: number): NetworkEvent {
	return {
		kind: "network",
		t: redirectHop,
		...(tab !== undefined && { tab }),
		requestId: "1",
		redirectHop,
		url,
		method: "GET",
		resourceType: "Fetch",
		requestHeaders: [],
	}
}

function issue(extra: Partial<IssueEvent>): IssueEvent {
	return { kind: "issue", t: 5, code: "CorsIssue", details: {}, ...extra }
}

const placed = (events: ReportEvent[], request: NetworkEvent) =>
	issuesOf(issuesByRequest(events), request)

describe("issues of a request", () => {
	it("puts an issue on the redirect hop with its URL, not on every hop of the request ID", () => {
		const redirect = hop("https://a.dev/redirect", 0)
		const api = hop("https://a.dev/api", 1)
		const cors = issue({ requestId: "1", requestUrl: "https://a.dev/api" })
		const events = [redirect, api, cors]

		expect(placed(events, redirect)).toEqual([])
		expect(placed(events, api)).toEqual([cors])
	})

	it("keeps the request IDs of two tabs apart and lists an issue without its request in the Console", () => {
		const first = hop("https://a.dev/api", 0)
		const second = hop("https://a.dev/api", 0, 1)
		const ofSecond = issue({ tab: 1, requestId: "1" })
		const unknown = issue({ requestId: "9" })
		const events = [first, second, ofSecond, unknown]

		expect(placed(events, first)).toEqual([])
		expect(placed(events, second)).toEqual([ofSecond])
		expect(looseIssues(events)).toEqual([unknown])
	})
})
