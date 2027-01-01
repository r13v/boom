import { describe, expect, it } from "vitest"
import { intlFor } from "../viewer/i18n/messages.ts"
import { toBody } from "./body.ts"
import {
	type ActionEvent,
	type NetworkEvent,
	REPORT_SCHEMA,
	type Report,
	type ReportEvent,
} from "./report.ts"
import { signalsOf } from "./signals.ts"

const en = intlFor("en")

function click(t: number, label = "Reserve", role = "button"): ActionEvent {
	return {
		kind: "action",
		t,
		type: "click",
		label,
		role,
		selector: "button.reserve",
	}
}

function mutation(t: number): ReportEvent {
	return {
		kind: "dom",
		t,
		event: {
			type: 3,
			timestamp: t,
			data: { source: 0, adds: [], removes: [], texts: [], attributes: [] },
		} as never,
	}
}

function request(t: number, extra: Partial<NetworkEvent>): NetworkEvent {
	return {
		kind: "network",
		t,
		finishedAt: t + 100,
		requestId: String(t),
		redirectHop: 0,
		url: "https://shop.dev.stand.test/railway/graphql",
		method: "POST",
		resourceType: "Fetch",
		requestHeaders: [],
		status: 200,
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
			endedAt: 100_000,
		},
		events: [mutation(0), ...events],
		assets: [],
		plugins: {},
	}
}

const kinds = (report: Report) =>
	signalsOf(report, en).map((signal) => signal.kind)

describe("signals", () => {
	it("marks a click on a button after which nothing happened, but not a click that sent a request or changed the page [RPT-8]", () => {
		expect(kinds(reportOf([click(1000)]))).toEqual(["dead-click"])
		expect(kinds(reportOf([click(1000), request(1500, {})]))).toEqual([])
		expect(kinds(reportOf([click(1000), mutation(1800)]))).toEqual([])
		expect(kinds(reportOf([click(1000, "Hotel name", "")]))).toEqual([])
	})

	it("does not mark a click that opened a tab, as a hotel card on the SERP does [RPT-8]", () => {
		const card = click(1000, "Hotel Roma", "link")

		expect(
			kinds(
				reportOf([card, { kind: "tab", t: 1200, tab: 1, action: "opened" }]),
			),
		).toEqual([])
	})

	it("marks three clicks on one element within a second once", () => {
		const events = [
			click(1000),
			mutation(1001),
			click(1200),
			mutation(1201),
			click(1400),
			mutation(1401),
			click(1500),
		]

		expect(kinds(reportOf(events))).toEqual(["rage-click"])
	})

	it("finds an error inside a 200 answer: GraphQL errors and a status field, not a null error", () => {
		const body = (json: unknown) => toBody(JSON.stringify(json), false)
		const signals = signalsOf(
			reportOf([
				request(1, {
					responseBody: body({
						data: null,
						errors: [{ message: "Train not found" }],
					}),
				}),
				request(2, { responseBody: body({ status: "error", code: 7 }) }),
				request(3, { responseBody: body({ data: {}, error: null }) }),
			]),
			en,
		)

		expect(signals.map((signal) => signal.label)).toEqual([
			"POST /railway/graphql → 200 with errors: Train not found",
			'POST /railway/graphql → 200 with status "error"',
		])
	})

	it("marks slow and uncompressed heavy first-party answers only [RPT-9]", () => {
		expect(
			kinds(
				reportOf([
					request(1, { finishedAt: 5000 }),
					request(2, { encodedDataLength: 300 * 1024 }),
					request(3, {
						encodedDataLength: 300 * 1024,
						responseHeaders: [{ name: "Content-Encoding", value: "br" }],
					}),
					request(4, { url: "https://ads.example.com/x", finishedAt: 9000 }),
				]),
			),
		).toEqual(["slow-request", "heavy-answer"])
	})

	it("marks a first-party request whose cookie Chrome did not send or whose answer CORS hid", () => {
		const signals = signalsOf(
			reportOf([
				request(1, {
					blockedCookies: [{ name: "sid", reasons: ["SameSiteStrict"] }],
				}),
				request(2, {
					failed: {
						errorText: "net::ERR_FAILED",
						canceled: false,
						corsError: { error: "MissingAllowOriginHeader", parameter: "" },
					},
				}),
				request(3, {
					url: "https://ads.example.com/pixel",
					blockedCookies: [{ name: "ad", reasons: ["ThirdPartyPhaseout"] }],
				}),
			]),
			en,
		).filter((signal) => signal.kind === "blocked-by-browser")

		expect(signals.map((signal) => signal.label)).toEqual([
			"POST /railway/graphql: cookie sid not sent: SameSiteStrict",
			"POST /railway/graphql: CORS MissingAllowOriginHeader",
		])
	})

	it("names the step and the script of a frozen page", () => {
		const signals = signalsOf(
			reportOf([
				click(650, "Filter"),
				click(1000, "Find"),
				mutation(700),
				mutation(1100),
				{
					kind: "performance",
					type: "long-frame",
					t: 1010,
					duration: 1800,
					blockingDuration: 1700,
					firstInputAt: 995,
					scripts: [
						{
							invoker: "BUTTON.onclick",
							invokerType: "event-listener",
							sourceURL: "https://stand.dev/assets/search.js?v=1",
							sourceFunctionName: "renderList",
							sourceCharPosition: 40,
							duration: 1500,
							forcedStyleAndLayoutDuration: 0,
						},
					],
				},
			]),
			en,
		).filter((signal) => signal.kind === "long-frame")

		expect(signals.map((signal) => signal.label)).toEqual([
			"Page froze for 1.8 s after click «Find»: renderList in search.js",
		])
	})
})
