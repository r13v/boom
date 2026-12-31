import { sentryOrganizations } from "../plugins/registry.ts"
import type { ConsoleEvent, NetworkEvent, Report } from "./report.ts"
import { tabOf } from "./tabs.ts"

/** One Sentry event that the page sent: the envelope request carries it, the Sentry search finds it by `eventId`. */
export type SentryEvent = {
	eventId: string
	/** The first item of the envelope: `event` for an error, `transaction`, `replay_event`, … */
	type: string
	host?: string
	project?: string
	environment?: string
	release?: string
	/** `TypeError: x is not a function`, as the page threw it. */
	exception?: string
	request: NetworkEvent
}

/** A console error and the Sentry event that the SDK sent for it within this time. */
const MATCH_WINDOW_MS = 5000
/** The envelope endpoint path of a DSN: `/api/<project>/envelope/`. */
const ENVELOPE_PATH = /^\/api\/(\d+)\/envelope\/?$/

/**
 * The Sentry events that the page sent. The SDK posts an envelope to `/api/<project>/envelope/` or to the `tunnel`
 * of the app, so the body decides, not the URL: newline-separated JSON, an envelope header with `event_id`, then
 * item headers and payloads. Only a tunnel envelope names its DSN; a direct one has the Sentry host and project in
 * its URL. A compressed or binary body gives nothing.
 */
export function sentryEvents(report: Report) {
	return report.events.flatMap((event) => {
		if (event.kind !== "network" || event.method !== "POST") return []
		const body = event.requestBody
		if (!body || body.base64) return []

		const envelope = parseEnvelope(body.data, event.url)

		return envelope ? [{ ...envelope, request: event }] : []
	})
}

export function parseEnvelope(
	text: string,
	url: string,
): Omit<SentryEvent, "request"> | undefined {
	const [headerLine, itemLine, payloadLine] = text.split("\n")
	const header = parseObject(headerLine)
	const item = parseObject(itemLine)
	if (typeof header?.event_id !== "string" || typeof item?.type !== "string")
		return undefined

	const payload = parseObject(payloadLine) ?? {}
	const { host, project } = sentryOf(header.dsn, url)
	const exception = exceptionText(payload)
	const environment = stringField(payload, "environment")
	const release = stringField(payload, "release")

	return {
		eventId: header.event_id,
		type: item.type,
		...(host && { host }),
		...(project && { project }),
		...(environment && { environment }),
		...(release && { release }),
		...(exception && { exception }),
	}
}

function sentryOf(dsn: unknown, url: string) {
	if (typeof dsn === "string" && URL.canParse(dsn)) {
		const { host, pathname } = new URL(dsn)

		return { host, project: pathname.slice(1) }
	}
	const direct = URL.canParse(url) ? new URL(url) : undefined
	const project = direct && ENVELOPE_PATH.exec(direct.pathname)?.[1]

	return project
		? { host: direct.host, project }
		: { host: undefined, project: undefined }
}

/** The issue search on the Sentry of the DSN; `undefined` for a host whose organization no plugin names. */
export function sentryEventUrl(event: SentryEvent) {
	const sentry = sentryOrganizations().find((item) => item.host === event.host)

	return (
		sentry &&
		`https://${sentry.host}/organizations/${sentry.organization}/issues/?query=${event.eventId}`
	)
}

/** The Sentry of the page on the stage: the latest envelope of the tab before time `t`. */
export function sentryEventAt(events: SentryEvent[], tab: number, t: number) {
	return events
		.filter(({ request }) => tabOf(request) === tab && request.t <= t)
		.at(-1)
}

/**
 * Console errors with the Sentry error event that the SDK sent for them: the exception message is in the console
 * text, and the nearest such envelope left within `MATCH_WINDOW_MS`. The SDK listens to `error` and sends before
 * Chrome reports the exception to the console, so the envelope may come first.
 */
export function sentryEventsOfErrors(report: Report, events: SentryEvent[]) {
	const errors = events.filter((event) => event.type === "event")
	const matched = new Map<ConsoleEvent, SentryEvent>()
	for (const event of report.events) {
		if (event.kind !== "console" || event.level !== "error") continue
		const distance = (sentry: SentryEvent) =>
			Math.abs(sentry.request.t - event.t)
		const [nearest] = errors
			.filter(
				(sentry) =>
					tabOf(sentry.request) === tabOf(event) &&
					sentry.exception !== undefined &&
					event.text.includes(messageOf(sentry.exception)) &&
					distance(sentry) <= MATCH_WINDOW_MS,
			)
			.sort((a, b) => distance(a) - distance(b))
		if (nearest) matched.set(event, nearest)
	}

	return matched
}

function exceptionText(payload: Record<string, unknown>) {
	const values = (payload.exception as { values?: unknown } | undefined)?.values
	if (!Array.isArray(values)) return undefined

	const last = values.at(-1) as { type?: unknown; value?: unknown } | null
	if (typeof last?.value !== "string" || !last.value) return undefined

	return typeof last.type === "string"
		? `${last.type}: ${last.value}`
		: last.value
}

/** `TypeError: x is not a function` → `x is not a function`; the console prints the type its own way. */
function messageOf(exception: string) {
	return exception.replace(/^\w+: /, "")
}

function stringField(object: Record<string, unknown>, key: string) {
	const value = object[key]

	return typeof value === "string" ? value : undefined
}

function parseObject(line: string | undefined) {
	if (!line) return undefined
	try {
		const value: unknown = JSON.parse(line)

		return value && typeof value === "object" && !Array.isArray(value)
			? (value as Record<string, unknown>)
			: undefined
	} catch {
		return undefined
	}
}
