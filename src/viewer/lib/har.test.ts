import { describe, expect, it } from "vitest"
import { REPORT_SCHEMA, type Report } from "../../shared/report.ts"
import { toHar } from "./har.ts"

const T = 1_760_000_000_000

const report: Report = {
	schema: REPORT_SCHEMA,
	meta: {
		title: "Отель",
		url: "https://www.dev.shop.test/",
		createdAt: T,
		startedAt: T,
		extensionVersion: "0.1.0",
		userAgent: "",
		viewport: { width: 1, height: 1 },
		language: "ru",
		mode: "recording",
	},
	events: [
		{
			kind: "network",
			t: T,
			requestId: "1",
			redirectHop: 0,
			redirectUrl: "https://www.dev.shop.test/",
			url: "https://www.dev.shop.test/accounts/login?next=%2F",
			method: "POST",
			resourceType: "Document",
			requestHeaders: [
				{ name: "Content-Type", value: "application/x-www-form-urlencoded" },
			],
			requestBody: {
				data: "login=qa",
				base64: false,
				size: 8,
				truncated: false,
			},
			status: 302,
			statusText: "Found",
			protocol: "h2",
			remoteAddress: "10.0.0.7:443",
			timing: {
				startedAt: T + 5,
				dnsStart: 1,
				dnsEnd: 3,
				connectStart: 3,
				connectEnd: 10,
				sslStart: 5,
				sslEnd: 10,
				sendStart: 11,
				sendEnd: 12,
				receiveHeadersEnd: 40,
			},
			finishedAt: T + 60,
		},
	],
	assets: [],
	plugins: {},
}

describe("HAR export", () => {
	it("maps a redirect hop with CDP timings to a HAR 1.2 entry", () => {
		const [entry] = toHar(report).log.entries

		expect(toHar(report).log.version).toBe("1.2")
		expect(entry?.request).toMatchObject({
			method: "POST",
			httpVersion: "h2",
			queryString: [{ name: "next", value: "/" }],
			postData: { text: "login=qa" },
		})
		expect(entry?.response).toMatchObject({
			status: 302,
			redirectURL: "https://www.dev.shop.test/",
		})
		expect(entry?.serverIPAddress).toBe("10.0.0.7")
		// 5 ms queued before requestTime + 1 ms before DNS; ssl is part of connect and not added to the total.
		expect(entry?.timings).toEqual({
			blocked: 6,
			dns: 2,
			connect: 7,
			ssl: 5,
			send: 1,
			wait: 28,
			receive: 15,
		})
		expect(entry?.time).toBe(59)
	})
})
