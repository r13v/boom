import { describe, expect, it } from "vitest"
import {
	MAX_BODY_BYTES,
	type NetworkEvent,
	type WebSocketEvent,
} from "../../shared/report.ts"
import { createNetworkClock } from "./clock.ts"
import { fromConsoleApi } from "./console.ts"
import { createNetworkCollector, type SendCommand } from "./network.ts"

const WALL_TIME = 1_760_000_000.5
const MONOTONIC = 4321.25

function collect(responseBody: string) {
	const events: (NetworkEvent | WebSocketEvent)[] = []
	const collector = createNetworkCollector(createNetworkClock(), (event) =>
		events.push(event),
	)
	const send = (async (method: string) => {
		if (method === "Network.getResponseBody")
			return { body: responseBody, base64Encoded: false }
		throw new Error(method)
	}) as SendCommand

	return { events, collector, send }
}

function request(requestId: string, timestamp: number) {
	return {
		requestId,
		type: "XHR",
		timestamp,
		wallTime: WALL_TIME + (timestamp - MONOTONIC),
		request: {
			url: "https://www.shop.example/api/search",
			method: "POST",
			headers: {},
			postData: '{"q":1}',
		},
	}
}

describe("network collector", () => {
	it("puts network and console events on one wall-clock scale", async () => {
		const { events, collector, send } = collect("{}")

		collector.onRequestWillBeSent("", request("1", MONOTONIC), send)
		await collector.onLoadingFinished(
			"",
			{ requestId: "1", timestamp: MONOTONIC + 0.3, encodedDataLength: 2 },
			send,
		)
		const consoleEvent = fromConsoleApi({
			type: "error",
			args: [],
			timestamp: WALL_TIME * 1000 + 200,
		})

		const [network] = events

		expect(network?.t).toBe(WALL_TIME * 1000)
		expect(network?.kind === "network" && network.finishedAt).toBeCloseTo(
			WALL_TIME * 1000 + 300,
		)
		expect(consoleEvent.t).toBeGreaterThan(
			network?.t ?? Number.POSITIVE_INFINITY,
		)
	})

	it("reads the response body when the request finishes and cuts a large one", async () => {
		const { events, collector, send } = collect("x".repeat(MAX_BODY_BYTES + 10))

		collector.onRequestWillBeSent("", request("1", MONOTONIC), send)
		await collector.onLoadingFinished(
			"",
			{ requestId: "1", timestamp: MONOTONIC + 1, encodedDataLength: 9 },
			send,
		)

		const [network] = events

		expect(network?.kind === "network" && network.responseBody).toMatchObject({
			truncated: true,
			size: MAX_BODY_BYTES + 10,
		})
		expect(network?.kind === "network" && network.requestBody?.data).toBe(
			'{"q":1}',
		)
	})

	it("keeps each redirect hop as its own request [REC-5]", async () => {
		const { events, collector, send } = collect("ok")

		collector.onRequestWillBeSent("", request("1", MONOTONIC), send)
		collector.onRequestWillBeSent(
			"",
			{
				...request("1", MONOTONIC + 0.1),
				redirectResponse: {
					url: "https://www.shop.example/api/search",
					status: 302,
					statusText: "Found",
					headers: {},
					mimeType: "",
				},
			},
			send,
		)
		await collector.onLoadingFinished(
			"",
			{ requestId: "1", timestamp: MONOTONIC + 0.2, encodedDataLength: 2 },
			send,
		)

		expect(
			events.map(
				(event) =>
					event.kind === "network" && [
						event.status,
						event.redirectHop,
						event.redirectUrl,
					],
			),
		).toEqual([
			[302, 0, "https://www.shop.example/api/search"],
			[undefined, 1, undefined],
		])
	})

	it("lists a request without a response as unfinished", () => {
		const { collector, send } = collect("")

		collector.onRequestWillBeSent(
			"child-session",
			request("7", MONOTONIC),
			send,
		)

		expect(collector.unfinished()).toMatchObject([
			{ requestId: "7", sessionId: "child-session" },
		])
	})

	it("keeps wire headers from ExtraInfo that arrives before the main events", async () => {
		const { events, collector, send } = collect("{}")

		collector.onRequestExtraInfo("", {
			requestId: "1",
			headers: { Cookie: "backend_api=f-1" },
		})
		collector.onRequestWillBeSent("", request("1", MONOTONIC), send)
		collector.onResponseExtraInfo("", {
			requestId: "1",
			headers: { "Set-Cookie": "uid=1" },
		})
		collector.onResponseReceived("", {
			requestId: "1",
			response: {
				url: "https://www.shop.example/api/search",
				status: 200,
				statusText: "OK",
				headers: { "content-type": "application/json" },
				mimeType: "application/json",
			},
		})
		await collector.onLoadingFinished(
			"",
			{ requestId: "1", timestamp: MONOTONIC + 0.1, encodedDataLength: 2 },
			send,
		)

		const [network] = events

		expect(network?.kind === "network" && network.requestHeaders).toEqual([
			{ name: "Cookie", value: "backend_api=f-1" },
		])
		expect(network?.kind === "network" && network.responseHeaders).toEqual([
			{ name: "Set-Cookie", value: "uid=1" },
		])
		expect(network?.kind === "network" && network.status).toBe(200)
	})

	it("keeps the cookies that Chrome did not send or store, but not a cookie of another path even if SameSite also blocks it", async () => {
		const { events, collector, send } = collect("{}")

		collector.onRequestWillBeSent("", request("1", MONOTONIC), send)
		collector.onRequestExtraInfo("", {
			requestId: "1",
			headers: {},
			associatedCookies: [
				{ cookie: { name: "sid" }, blockedReasons: ["SameSiteLax"] },
				{
					cookie: { name: "admin" },
					blockedReasons: ["NotOnPath", "SameSiteStrict"],
				},
				{ cookie: { name: "uid" }, blockedReasons: [] },
			],
		})
		collector.onResponseExtraInfo("", {
			requestId: "1",
			headers: {},
			blockedCookies: [
				{ cookieLine: "lang=ru; Secure", blockedReasons: ["SecureOnly"] },
			],
		})
		await collector.onLoadingFinished(
			"",
			{ requestId: "1", timestamp: MONOTONIC + 0.1, encodedDataLength: 2 },
			send,
		)

		const [network] = events

		expect(network?.kind === "network" && network.blockedCookies).toEqual([
			{ name: "sid", reasons: ["SameSiteLax"] },
		])
		expect(network?.kind === "network" && network.rejectedCookies).toEqual([
			{ name: "lang", reasons: ["SecureOnly"] },
		])
	})

	it("keeps the CORS check that hid a failed answer from the page", () => {
		const { events, collector, send } = collect("{}")

		collector.onRequestWillBeSent("", request("1", MONOTONIC), send)
		collector.onLoadingFailed("", {
			requestId: "1",
			timestamp: MONOTONIC + 0.1,
			errorText: "net::ERR_FAILED",
			corsErrorStatus: {
				corsError: "MissingAllowOriginHeader",
				failedParameter: "",
			},
		})

		const [network] = events

		expect(network?.kind === "network" && network.failed?.corsError).toEqual({
			error: "MissingAllowOriginHeader",
			parameter: "",
		})
	})

	it("gives each redirect hop its own ExtraInfo even when it arrives after the next hop starts [REC-5]", async () => {
		const { events, collector, send } = collect("ok")

		collector.onRequestWillBeSent("", request("1", MONOTONIC), send)
		collector.onRequestWillBeSent(
			"",
			{
				...request("1", MONOTONIC + 0.1),
				redirectResponse: {
					url: "https://www.shop.example/api/search",
					status: 302,
					statusText: "Found",
					headers: {},
					mimeType: "",
				},
			},
			send,
		)
		collector.onRequestExtraInfo("", {
			requestId: "1",
			headers: { Cookie: "hop=1" },
		})
		collector.onResponseExtraInfo("", {
			requestId: "1",
			headers: { Location: "/next" },
		})
		collector.onRequestExtraInfo("", {
			requestId: "1",
			headers: { Cookie: "hop=2" },
		})
		await collector.onLoadingFinished(
			"",
			{ requestId: "1", timestamp: MONOTONIC + 0.2, encodedDataLength: 2 },
			send,
		)

		const [redirect, final] = events

		expect(redirect?.kind === "network" && redirect.requestHeaders).toEqual([
			{ name: "Cookie", value: "hop=1" },
		])
		expect(redirect?.kind === "network" && redirect.responseHeaders).toEqual([
			{ name: "Location", value: "/next" },
		])
		expect(final?.kind === "network" && final.requestHeaders).toEqual([
			{ name: "Cookie", value: "hop=2" },
		])
	})

	it("counts response timing from CDP requestTime on the wall clock", () => {
		const { collector, send } = collect("")

		collector.onRequestWillBeSent("", request("1", MONOTONIC), send)
		collector.onResponseReceived("", {
			requestId: "1",
			response: {
				url: "https://www.shop.example/api/search",
				status: 200,
				statusText: "OK",
				headers: {},
				mimeType: "application/json",
				protocol: "h2",
				remoteIPAddress: "10.0.0.7",
				remotePort: 443,
				fromServiceWorker: true,
				timing: {
					requestTime: MONOTONIC + 0.05,
					dnsStart: -1,
					dnsEnd: -1,
					connectStart: -1,
					connectEnd: -1,
					sslStart: -1,
					sslEnd: -1,
					sendStart: 1,
					sendEnd: 2,
					receiveHeadersEnd: 30,
				},
			},
		})

		const [pending] = collector.unfinished()

		expect(pending?.timing?.startedAt).toBeCloseTo(WALL_TIME * 1000 + 50)
		expect(pending).toMatchObject({
			protocol: "h2",
			remoteAddress: "10.0.0.7:443",
			servedFrom: "service-worker",
		})
	})

	it("brackets an IPv6 remote address so that the port stays separable", () => {
		const { collector, send } = collect("")

		collector.onRequestWillBeSent("", request("1", MONOTONIC), send)
		collector.onResponseReceived("", {
			requestId: "1",
			response: {
				url: "http://localhost/",
				status: 200,
				statusText: "OK",
				headers: {},
				mimeType: "",
				remoteIPAddress: "::1",
				remotePort: 4410,
			},
		})

		expect(collector.unfinished()[0]?.remoteAddress).toBe("[::1]:4410")
	})

	it("recovers stylesheets whose responses arrived while the debugger was away", async () => {
		const css = "https://cdn.example/app.css"
		const frameCss = "https://cdn.example/frame.css"
		const { collector, send: readBody } = collect(".kept{}")
		const stylesheet = { ...request("1", MONOTONIC), type: "Stylesheet" }
		stylesheet.request = { ...stylesheet.request, url: css }
		collector.onRequestWillBeSent("", stylesheet, readBody)
		await collector.onLoadingFinished(
			"",
			{ requestId: "1", timestamp: MONOTONIC + 0.1, encodedDataLength: 7 },
			readBody,
		)
		const read: string[] = []
		const send = (async (method: string, params?: { url: string }) => {
			if (method === "Page.getResourceTree")
				return {
					frameTree: {
						frame: { id: "main" },
						resources: [
							{ url: css, type: "Stylesheet", mimeType: "text/css" },
							{
								url: "https://cdn.example/lost.css",
								type: "Stylesheet",
								mimeType: "text/css",
								failed: true,
							},
							{
								url: "https://cdn.example/app.js",
								type: "Script",
								mimeType: "text/javascript",
							},
						],
						childFrames: [
							{
								frame: { id: "child" },
								resources: [
									{ url: frameCss, type: "Stylesheet", mimeType: "text/css" },
								],
							},
						],
					},
				}
			if (method === "Page.getResourceContent" && params) {
				read.push(params.url)
				return { content: ".recovered{}", base64Encoded: false }
			}
			throw new Error(method)
		}) as SendCommand

		await collector.recoverAssets(send)

		expect(read).toEqual([frameCss])
		expect(collector.assets()).toEqual([
			{
				url: css,
				mimeType: "application/octet-stream",
				body: expect.objectContaining({ data: ".kept{}" }),
			},
			{
				url: frameCss,
				mimeType: "text/css",
				body: expect.objectContaining({ data: ".recovered{}" }),
			},
		])
	})
})
