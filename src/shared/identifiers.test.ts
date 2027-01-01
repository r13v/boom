import { describe, expect, it } from "vitest"
import { identifiersOf, traceIdOf, traceLinks } from "./identifiers.ts"
import { type NetworkEvent, REPORT_SCHEMA, type Report } from "./report.ts"

function request(
	t: number,
	url: string,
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
		...extra,
	}
}

function reportOf(events: Report["events"]): Report {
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

describe("identifiers", () => {
	it("finds each value of a plugin pattern once, with its first time, in first-party requests only [RPT-16]", () => {
		const ticket = {
			kind: "ticket_id",
			label: "Ticket",
			pattern: /ticket_id=(\w+)/g,
		}
		const found = identifiersOf(
			reportOf([
				request(1, "https://shop.dev.stand.test/api?ticket_id=T1"),
				request(2, "https://ads.example.com/pixel?ticket_id=T2"),
				request(3, "https://shop.dev.stand.test/api?ticket_id=T1"),
			]),
			[ticket],
		)

		expect(found).toEqual([
			{ kind: "ticket_id", label: "Ticket", value: "T1", t: 1 },
		])
	})
})

describe("trace IDs", () => {
	it("reads the ID from each header format", () => {
		const cases: [string, string, string][] = [
			[
				"traceparent",
				"00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01",
				"4bf92f3577b34da6a3ce929d0e0e4736",
			],
			["X-Request-ID", "req-42", "req-42"],
			[
				"sentry-trace",
				"771a43a4192642f0b136d5159a501700-b5f6",
				"771a43a4192642f0b136d5159a501700",
			],
			[
				"b3",
				"80f198ee56343ba864fe8b2a57d3eff7-e457b5a2e4d86bd1-1",
				"80f198ee56343ba864fe8b2a57d3eff7",
			],
			["uber-trace-id", "abcdef0123456789:1:0:1", "abcdef0123456789"],
			[
				"X-Amzn-Trace-Id",
				"Self=1-a;Root=1-5759e988-bd862e3fe1be46a994272793",
				"1-5759e988-bd862e3fe1be46a994272793",
			],
		]

		for (const [name, value, id] of cases)
			expect(
				traceIdOf(
					request(1, "https://x/", { requestHeaders: [{ name, value }] }),
				)?.id,
			).toBe(id)
	})

	it("prefers the ID that the server answered with over the one the page sent", () => {
		const trace = traceIdOf(
			request(1, "https://x/", {
				requestHeaders: [{ name: "x-request-id", value: "from-page" }],
				responseHeaders: [{ name: "X-Request-Id", value: "from-server" }],
			}),
		)

		expect(trace).toEqual({ header: "x-request-id", id: "from-server" })
	})

	it("puts the trace ID into the link templates of the plugins, URL-encoded", () => {
		const links = traceLinks({ header: "x-request-id", id: "req 42" }, [
			{ label: "Logs", url: "https://logs.example.com/?q={id}" },
		])

		expect(links).toEqual([
			{ label: "Logs", url: "https://logs.example.com/?q=req%2042" },
		])
	})
})
