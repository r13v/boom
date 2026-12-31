import { describe, expect, it, vi } from "vitest"
import { intlFor } from "../viewer/i18n/messages.ts"
import { toBody } from "./body.ts"
import { environmentFacts } from "./environment.ts"
import type { ReportReader } from "./plugin.ts"
import {
	type ActionEvent,
	type NetworkEvent,
	REPORT_SCHEMA,
	type Report,
	type ReportEvent,
} from "./report.ts"
import {
	alignSteps,
	compareReports,
	normalizeMessage,
	requestKey,
} from "./report-diff.ts"

// The plugins of the build under test: one that reads the experiment group from a routing cookie.
vi.mock("../../boom.plugins.ts", () => ({
	plugins: [
		{
			name: "stand",
			version: "1",
			cookies: { routing: /^abExperiment/ },
			environment: async (report: ReportReader) => {
				const snapshots = await report.snapshots()
				const [cookie] = snapshots["environment/cookies"] as {
					value: string
				}[]

				return { values: { experiments: { "202604_serp": cookie?.value } } }
			},
		},
	],
}))

function step(label: string): ActionEvent {
	return { kind: "action", t: 1, type: "click", label, selector: "button" }
}

function request(
	url: string,
	json: unknown,
	extra: Partial<NetworkEvent> = {},
): NetworkEvent {
	return {
		kind: "network",
		t: 2,
		requestId: url,
		redirectHop: 0,
		url,
		method: "GET",
		resourceType: "XHR",
		requestHeaders: [],
		status: 200,
		responseBody: toBody(JSON.stringify(json), false),
		...extra,
	}
}

function reportOf(events: ReportEvent[], experiment: string): Report {
	return {
		schema: REPORT_SCHEMA,
		meta: {
			title: "",
			url: "https://shop.dev.stand.test/hotel/",
			createdAt: 0,
			startedAt: 0,
			extensionVersion: "0",
			userAgent: "UA",
			viewport: { width: 1, height: 1 },
			language: "en",
			mode: "recording",
		},
		events: [
			{
				kind: "snapshot",
				t: 0,
				plugin: "environment",
				key: "cookies",
				value: [
					{
						name: "abExperiment202604_serp",
						value: experiment,
						domain: ".dev.stand.test",
						path: "/",
						httpOnly: false,
					},
				],
			},
			...events,
		],
		assets: [],
		plugins: {},
	}
}

describe("report diff", () => {
	it("puts the experiment first, then the failure in one run and the changed response field", async () => {
		const a = reportOf(
			[
				step("Search"),
				request("https://shop.dev.stand.test/api/serp?ts=1", {
					rates: [{ id: 1, price: 100 }],
					request_id: "a",
				}),
				request("https://shop.dev.stand.test/api/promo", {}, { status: 500 }),
			],
			"control",
		)
		const b = reportOf(
			[
				step("Search"),
				request("https://shop.dev.stand.test/api/serp?ts=2", {
					rates: [{ id: 1, price: 120 }],
					request_id: "b",
				}),
				request("https://shop.dev.stand.test/api/promo", {}),
			],
			"test",
		)

		const stands = {
			a: (await environmentFacts(a, { locale: "en" })).values,
			b: (await environmentFacts(b, { locale: "en" })).values,
		}

		expect(compareReports(a, b, intlFor("en"), stands).summary).toEqual([
			'Environment: experiments.202604_serp: "control" → "test"',
			'Environment: cookies.abExperiment202604_serp: "control" → "test"',
			"Failed in A only: GET /api/promo → 500",
			"Response GET /api/serp: rates[id=1].price: 100 → 120",
		])
	})

	it("aligns steps with an inserted and a removed step and finds where the runs diverge", () => {
		const rows = alignSteps(
			[step("Open"), step("Filter"), step("Book")],
			[step("Open"), step("Map"), step("Book")],
		)

		expect(rows.map((row) => [row.a?.label, row.b?.label])).toEqual([
			["Open", "Open"],
			[undefined, "Map"],
			["Filter", undefined],
			["Book", "Book"],
		])
	})

	it("matches requests without volatile parameters and with the GraphQL operation", () => {
		expect(requestKey(request("https://x.ru/api?b=2&_=123&a=1", {}))).toBe(
			"GET /api?a&b",
		)
		expect(
			requestKey(
				request(
					"https://x.ru/graphql",
					{},
					{
						method: "POST",
						requestBody: toBody(
							'{"operationName":"SearchQuery","query":"…"}',
							false,
						),
					},
				),
			),
		).toBe("POST /graphql SearchQuery")
	})

	it("normalizes numbers, ids and URLs in console messages", () => {
		expect(
			normalizeMessage(
				"Failed 500 at https://x.ru/a?id=7 for 6f9619ff-8b86-d011-b42d-00c04fc964ff",
			),
		).toBe("Failed <n> at <url> for <id>")
	})
})
