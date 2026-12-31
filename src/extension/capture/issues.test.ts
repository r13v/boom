import { describe, expect, it } from "vitest"
import { fromIssue } from "./issues.ts"

describe("Chrome issues", () => {
	it("links an issue to its request and keeps its own details", () => {
		const issue = fromIssue(
			{
				issue: {
					code: "CookieIssue",
					details: {
						cookieIssueDetails: {
							cookieExclusionReasons: ["ExcludeSameSiteStrict"],
							request: { requestId: "42", url: "https://api.example/" },
						},
					},
				},
			},
			"child",
			1000,
		)

		expect(issue).toMatchObject({
			kind: "issue",
			t: 1000,
			sessionId: "child",
			code: "CookieIssue",
			requestId: "42",
			requestUrl: "https://api.example/",
			details: { cookieExclusionReasons: ["ExcludeSameSiteStrict"] },
		})
	})

	it("keeps an issue without a request, such as a deprecation", () => {
		const issue = fromIssue(
			{
				issue: {
					code: "DeprecationIssue",
					details: { deprecationIssueDetails: { type: "UnloadHandler" } },
				},
			},
			undefined,
		)

		expect(issue.requestId).toBeUndefined()
		expect(issue.sessionId).toBeUndefined()
	})
})
