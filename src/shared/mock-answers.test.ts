import { describe, expect, it } from "vitest"
import { base64ToBytes } from "./base64.ts"
import { toBody } from "./body.ts"
import { createMockMatcher, mockKey, mockSet } from "./mock-answers.ts"
import {
	type NetworkEvent,
	REPORT_SCHEMA,
	type Report,
	type ReportEvent,
} from "./report.ts"

function request(
	t: number,
	url: string,
	body: string,
	extra: Partial<NetworkEvent> = {},
): NetworkEvent {
	return {
		kind: "network",
		t,
		requestId: String(t),
		redirectHop: 0,
		url,
		method: "GET",
		resourceType: "XHR",
		requestHeaders: [],
		status: 200,
		responseHeaders: [
			{ name: "Content-Type", value: "application/json" },
			{ name: "Set-Cookie", value: "backend_api=f-other" },
			{ name: "Content-Encoding", value: "gzip" },
		],
		responseBody: toBody(body, false),
		...extra,
	}
}

function reportOf(events: ReportEvent[]): Report {
	return {
		schema: REPORT_SCHEMA,
		meta: {
			title: "",
			url: "https://shop.dev.stand.test/",
			createdAt: 0,
			startedAt: 0,
			extensionVersion: "0",
			userAgent: "",
			viewport: { width: 1, height: 1 },
			language: "en",
			mode: "recording",
		},
		events,
		assets: [],
		plugins: {},
	}
}

const text = (base64: string) => new TextDecoder().decode(base64ToBytes(base64))

describe("mock answers", () => {
	const set = mockSet(
		reportOf([
			request(1, "https://shop.dev.stand.test/api/poll?_=1", '{"n":1}'),
			request(2, "https://shop.dev.stand.test/api/poll?_=2", '{"n":2}'),
			request(3, "https://shop.dev.stand.test/graphql", '{"data":"search"}', {
				method: "POST",
				requestBody: toBody(
					'{"operationName":"SearchQuery","variables":{"from":"MOW"}}',
					false,
				),
			}),
			request(4, "https://shop.dev.stand.test/api/big", "{", {
				responseBody: {
					data: "{",
					base64: false,
					size: 9_000_000,
					truncated: true,
				},
			}),
			request(5, "https://ads.example.com/pixel", "{}"),
		]),
	)

	it("keeps full first-party answers without cookies and encodings, and counts the rest [REC-4]", () => {
		expect(set.answers).toHaveLength(3)
		expect(set.skipped).toBe(1)
		expect(set.hosts).toEqual(["shop.dev.stand.test"])
		expect(set.answers[0]?.headers).toEqual([
			{ name: "Content-Type", value: "application/json" },
		])
	})

	it("answers repeated requests in recorded order, ignores cache busters, then repeats the last answer [REC-4]", () => {
		const answer = createMockMatcher(set.answers)
		const poll = () =>
			text(
				answer("GET", "https://shop.dev.stand.test/api/poll?_=99")?.body ?? "",
			)

		expect([poll(), poll(), poll()]).toEqual(['{"n":1}', '{"n":2}', '{"n":2}'])
	})

	it("answers a GraphQL request only with the same operation and variables", () => {
		const answer = createMockMatcher(set.answers)
		const url = "https://shop.dev.stand.test/graphql"

		expect(
			answer(
				"POST",
				url,
				'{"operationName":"SearchQuery","variables":{"from":"LED"}}',
			),
		).toBeUndefined()
		expect(
			text(
				answer(
					"POST",
					url,
					'{"operationName":"SearchQuery","variables":{"from":"MOW"}}',
				)?.body ?? "",
			),
		).toBe('{"data":"search"}')
	})

	it("answers a redirect hop with its status and Location", () => {
		const hop = mockSet(
			reportOf([
				request(1, "https://shop.dev.stand.test/api/old", "", {
					status: 302,
					redirectUrl: "https://shop.dev.stand.test/api/new",
					responseBody: undefined,
				}),
			]),
		).answers[0]

		expect(hop).toMatchObject({ status: 302, body: "" })
		expect(hop?.headers).toContainEqual({
			name: "Location",
			value: "https://shop.dev.stand.test/api/new",
		})
		expect(mockKey("GET", "https://x.ru/a?b=2&a=1&ts=5")).toBe(
			mockKey("GET", "https://x.ru/a?a=1&b=2"),
		)
	})
})
