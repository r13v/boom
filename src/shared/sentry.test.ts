import { describe, expect, it, vi } from "vitest"
import { toBody } from "./body.ts"
import {
	type ConsoleEvent,
	type NetworkEvent,
	REPORT_SCHEMA,
	type Report,
} from "./report.ts"
import {
	parseEnvelope,
	sentryEventAt,
	sentryEvents,
	sentryEventsOfErrors,
	sentryEventUrl,
} from "./sentry.ts"

// The plugins of the build under test: one that names the organization of the Sentry host.
vi.mock("../../boom.plugins.ts", () => ({
	plugins: [
		{
			name: "stand",
			version: "1",
			sentry: [{ host: "sentry.dev.shop.test", organization: "shop" }],
		},
	],
}))

/** The body that @sentry/browser 8 posts for `throw new TypeError("rates is undefined")`. */
const ENVELOPE = [
	JSON.stringify({
		event_id: "9f2c1d7a0b4e4a5f8c3d2e1f0a9b8c7d",
		sent_at: "2026-10-18T10:00:01.000Z",
		dsn: "https://public@sentry.dev.shop.test/42",
		sdk: { name: "sentry.javascript.react", version: "8.30.0" },
	}),
	JSON.stringify({ type: "event" }),
	JSON.stringify({
		exception: {
			values: [{ type: "TypeError", value: "rates is undefined" }],
		},
		environment: "stand",
		release: "shop-frontend@1.2.3",
	}),
].join("\n")

function envelopeRequest(t: number, data = ENVELOPE): NetworkEvent {
	return {
		kind: "network",
		t,
		requestId: String(t),
		redirectHop: 0,
		url: "https://www.shop.example/sentry-tunnel",
		method: "POST",
		resourceType: "Fetch",
		requestHeaders: [],
		requestBody: toBody(data, false),
		status: 200,
	}
}

function consoleError(t: number, text: string): ConsoleEvent {
	return { kind: "console", t, level: "error", source: "exception", text }
}

function reportOf(events: Report["events"]): Report {
	return {
		schema: REPORT_SCHEMA,
		meta: {
			title: "",
			url: "https://www.shop.example/",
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

describe("Sentry events", () => {
	it("reads the event ID, project and exception of an envelope sent through a tunnel", () => {
		expect(
			parseEnvelope(ENVELOPE, "https://www.shop.example/sentry-tunnel"),
		).toEqual({
			eventId: "9f2c1d7a0b4e4a5f8c3d2e1f0a9b8c7d",
			type: "event",
			host: "sentry.dev.shop.test",
			project: "42",
			environment: "stand",
			release: "shop-frontend@1.2.3",
			exception: "TypeError: rates is undefined",
		})
		expect(parseEnvelope('{"query":"{ hotels }"}', "")).toBeUndefined()
	})

	it("takes the Sentry of a direct envelope from its URL: the SDK names the DSN only for a tunnel", () => {
		const direct = ENVELOPE.replace(/"dsn":"[^"]+",?/, "")

		expect(
			parseEnvelope(
				direct,
				"https://sentry.dev.stand.test/api/7/envelope/?sentry_key=public",
			),
		).toMatchObject({ host: "sentry.dev.stand.test", project: "7" })
		expect(
			parseEnvelope(direct, "https://www.shop.example/sentry-tunnel"),
		).not.toHaveProperty("host")
	})

	it("skips an envelope whose exception is not a list instead of failing", () => {
		const broken =
			'{"event_id":"x"}\n{"type":"event"}\n{"exception":{"values":{}}}'

		expect(parseEnvelope(broken, "")).toEqual({ eventId: "x", type: "event" })
	})

	it("links a console error to the event sent around it, not to a later or another error", () => {
		// The SDK sends from its `error` listener, before Chrome reports the exception to the console.
		const error = consoleError(1300, "Uncaught TypeError: rates is undefined")
		const other = consoleError(1100, "Uncaught Error: no rooms")
		const late = consoleError(20_000, "Uncaught TypeError: rates is undefined")
		const report = reportOf([error, other, envelopeRequest(1200), late])

		const matched = sentryEventsOfErrors(report, sentryEvents(report))

		expect([...matched.keys()]).toEqual([error])
		const otherTab = {
			...consoleError(1250, "Uncaught TypeError: rates is undefined"),
			tab: 1,
		}
		const twoTabs = reportOf([otherTab, envelopeRequest(1200)])
		expect(sentryEventsOfErrors(twoTabs, sentryEvents(twoTabs)).size).toBe(0)
		expect(sentryEventUrl(matched.get(error) ?? ({} as never))).toBe(
			"https://sentry.dev.shop.test/organizations/shop/issues/?query=9f2c1d7a0b4e4a5f8c3d2e1f0a9b8c7d",
		)
	})

	it("names the Sentry of the tab on the stage as of the player time", () => {
		const first = envelopeRequest(1000)
		const later = envelopeRequest(5000)
		const ofTab2 = { ...envelopeRequest(2000), tab: 1 }
		const events = sentryEvents(reportOf([first, ofTab2, later]))

		expect(sentryEventAt(events, 0, 3000)?.request).toBe(first)
		expect(sentryEventAt(events, 0, 9000)?.request).toBe(later)
		expect(sentryEventAt(events, 1, 9000)?.request).toBe(ofTab2)
		expect(sentryEventAt(events, 0, 500)).toBeUndefined()
	})
})
