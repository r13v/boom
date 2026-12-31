import { identifierPatterns } from "../plugins/registry.ts"
import { isFirstParty } from "./first-party.ts"
import type { Identifier, Link } from "./plugin.ts"
import type { NetworkEvent, Report } from "./report.ts"

/** Identifiers that the plugins name, in time order, each once with its first time. */
export function identifiersOf(report: Report, patterns = identifierPatterns()) {
	const found = new Map<string, Identifier>()
	for (const { t, text } of searchableTexts(report)) {
		for (const { kind, label, pattern } of patterns) {
			for (const match of text.matchAll(pattern)) {
				const value = match[1]
				const key = `${kind}:${value}`
				if (value && !found.has(key)) found.set(key, { kind, label, value, t })
			}
		}
	}

	return [...found.values()].sort((a, b) => a.t - b.t)
}

/** URLs of navigations, URLs and bodies of first-party requests, and analytics pushes. */
function searchableTexts(report: Report) {
	const texts: { t: number; text: string }[] = []
	for (const event of report.events) {
		if (event.kind === "navigation") texts.push({ t: event.t, text: event.url })
		if (event.kind === "plugin" && event.plugin === "data-layer")
			texts.push({ t: event.t, text: JSON.stringify(event.data) ?? "" })
		if (event.kind !== "network" || !isFirstParty(event.url, report.meta.url))
			continue

		const bodies = [event.requestBody, event.responseBody]
			.filter((body) => body && !body.base64)
			.map((body) => body?.data ?? "")
		texts.push({ t: event.t, text: [event.url, ...bodies].join("\n") })
	}

	return texts
}

/**
 * Headers that carry a trace or request ID, with the part that holds the ID: W3C `traceparent` keeps it in the
 * second field, `sentry-trace`, B3 and Jaeger in the first, AWS after `Root=`.
 */
const TRACE_HEADERS: {
	name: string
	id: (value: string) => string | undefined
}[] = [
	{ name: "traceparent", id: (value) => value.split("-")[1] },
	{ name: "x-request-id", id: (value) => value },
	{ name: "x-trace-id", id: (value) => value },
	{ name: "x-correlation-id", id: (value) => value },
	{ name: "sentry-trace", id: (value) => value.split("-")[0] },
	{ name: "x-b3-traceid", id: (value) => value },
	{ name: "b3", id: (value) => value.split("-")[0] },
	{ name: "uber-trace-id", id: (value) => value.split(":")[0] },
	{ name: "x-amzn-trace-id", id: (value) => /Root=([^;]+)/.exec(value)?.[1] },
]

export type TraceId = { header: string; id: string }

/** The trace ID of a request. A response header wins: the server sets the ID that it logged. */
export function traceIdOf(request: NetworkEvent): TraceId | undefined {
	for (const headers of [
		request.responseHeaders ?? [],
		request.requestHeaders,
	]) {
		for (const { name, id } of TRACE_HEADERS) {
			const value = headers.find(
				(header) => header.name.toLowerCase() === name,
			)?.value
			const traceId = value && id(value.trim())
			if (traceId) return { header: name, id: traceId }
		}
	}

	return undefined
}

/** The links of a request: the `{id}` of each template becomes the trace ID. */
export function traceLinks(trace: TraceId, templates: Link[]) {
	return templates.map(({ label, url }) => ({
		label,
		url: url.replace("{id}", encodeURIComponent(trace.id)),
	}))
}
