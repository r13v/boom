import type { Header, NetworkEvent, Report } from "../../shared/report.ts"

/** HAR 1.2 (http://www.softwareishard.com/blog/har-12-spec/), the format that Chrome DevTools imports. */
export function toHar(report: Report) {
	const requests = report.events.filter(
		(event): event is NetworkEvent => event.kind === "network",
	)

	return {
		log: {
			version: "1.2",
			creator: { name: "boom", version: report.meta.extensionVersion },
			pages: [
				{
					startedDateTime: new Date(report.meta.startedAt).toISOString(),
					id: "page",
					title: report.meta.title,
					pageTimings: {},
				},
			],
			entries: requests.map(toEntry),
		},
	}
}

function toEntry(request: NetworkEvent) {
	const timings = harTimings(request)
	const { responseBody, requestBody } = request
	const totalTime = Object.entries(timings).reduce(
		(sum, [phase, value]) => (phase === "ssl" || value < 0 ? sum : sum + value),
		0,
	)

	return {
		pageref: "page",
		startedDateTime: new Date(request.t).toISOString(),
		time: totalTime,
		request: {
			method: request.method,
			url: request.url,
			httpVersion: request.protocol ?? "",
			headers: request.requestHeaders,
			queryString: queryOf(request.url),
			cookies: [],
			headersSize: -1,
			bodySize: requestBody?.size ?? 0,
			...(requestBody &&
				!requestBody.base64 && {
					postData: {
						mimeType: headerValue(request.requestHeaders, "content-type") ?? "",
						text: requestBody.data,
					},
				}),
		},
		response: {
			status: request.status ?? 0,
			statusText: request.statusText ?? request.failed?.errorText ?? "",
			httpVersion: request.protocol ?? "",
			headers: request.responseHeaders ?? [],
			cookies: [],
			content: {
				size: responseBody?.size ?? 0,
				mimeType: request.mimeType ?? "",
				...(responseBody && {
					text: responseBody.data,
					...(responseBody.base64 && { encoding: "base64" }),
				}),
				...(responseBody?.truncated && {
					comment: `Cut by boom: ${responseBody.data.length} of ${responseBody.size} bytes`,
				}),
			},
			redirectURL: request.redirectUrl ?? "",
			headersSize: -1,
			bodySize: request.encodedDataLength ?? -1,
			...(request.failed && { _error: request.failed.errorText }),
		},
		cache: {},
		timings,
		...(request.remoteAddress && {
			serverIPAddress: request.remoteAddress
				.replace(/:\d+$/, "")
				.replace(/^\[(.*)\]$/, "$1"),
		}),
	}
}

/** Phases as Chrome DevTools exports them: CDP offsets from `timing.startedAt`, plus the queue time before it. */
function harTimings(request: NetworkEvent) {
	const { timing, finishedAt } = request
	const total = finishedAt === undefined ? -1 : finishedAt - request.t
	if (!timing)
		return {
			blocked: -1,
			dns: -1,
			connect: -1,
			ssl: -1,
			send: 0,
			wait: Math.max(total, 0),
			receive: 0,
		}

	const queued = Math.max(timing.startedAt - request.t, 0)
	const phase = (start: number, end: number) =>
		start >= 0 && end >= 0 ? end - start : -1
	const firstPhase =
		[timing.dnsStart, timing.connectStart, timing.sendStart].find(
			(value) => value >= 0,
		) ?? 0
	const receive =
		finishedAt === undefined
			? 0
			: Math.max(finishedAt - (timing.startedAt + timing.receiveHeadersEnd), 0)

	return {
		blocked: queued + firstPhase,
		dns: phase(timing.dnsStart, timing.dnsEnd),
		connect: phase(timing.connectStart, timing.connectEnd),
		ssl: phase(timing.sslStart, timing.sslEnd),
		send: phase(timing.sendStart, timing.sendEnd),
		wait: phase(timing.sendEnd, timing.receiveHeadersEnd),
		receive,
	}
}

function queryOf(url: string) {
	if (!URL.canParse(url)) return []

	return [...new URL(url).searchParams].map(([name, value]) => ({
		name,
		value,
	}))
}

function headerValue(headers: Header[], name: string) {
	return headers.find((header) => header.name.toLowerCase() === name)?.value
}
