import type { IntlShape } from "react-intl"
import { isFirstParty } from "./first-party.ts"
import { metricSamples, metricSeries } from "./metrics.ts"
import type {
	ActionEvent,
	LongFrameEvent,
	LongFrameScript,
	MetricsEvent,
	NetworkEvent,
	Report,
} from "./report.ts"
import { blockReasons } from "./request-issues.ts"
import { tabOf } from "./tabs.ts"

/** Thresholds of the signals; the viewer shows them next to the marks, because a signal is a fact, not a verdict. */
export const SIGNAL_THRESHOLDS = {
	rageClicks: 3,
	rageWindowMs: 1000,
	deadClickMs: 1000,
	slowRequestMs: 3000,
	heavyAnswerBytes: 1024 * 1024,
	uncompressedBytes: 100 * 1024,
	/** The main thread busy above this share for `cpuBusyMs` in a row, as in OpenReplay. */
	cpuBusyShare: 0.7,
	cpuBusyMs: 6000,
	/** The used heap grew by this factor and by `heapGrowthBytes` over its first sample in the tab. */
	heapGrowthFactor: 2,
	heapGrowthBytes: 50 * 1024 * 1024,
}

type SignalKind =
	| "rage-click"
	| "dead-click"
	| "error-in-success"
	| "slow-request"
	| "heavy-answer"
	| "blocked-by-browser"
	| "long-frame"
	| "cpu-busy"
	| "memory-growth"

export type Signal = { t: number; kind: SignalKind; label: string }

const API_TYPES = new Set(["XHR", "Fetch"])
/** A page load without the session or routing cookie gets the page of an anonymous user or another backend. */
const COOKIE_TYPES = new Set([...API_TYPES, "Document"])
/** Clicks on these roles should change something; a click on plain text may do nothing and is not a bug. */
const INTERACTIVE_ROLES = new Set([
	"button",
	"link",
	"checkbox",
	"radio",
	"combobox",
	"tab",
	"menuitem",
	"switch",
])
/** rrweb: an incremental snapshot event with the mutation source. */
const INCREMENTAL = 3
const MUTATION = 0
const MAX_PARSED_BODY_CHARS = 1024 * 1024

/**
 * Suspicious moments that leave no error: rage clicks, clicks that change nothing, an error inside a 200 answer,
 * slow and heavy first-party answers. Computed from the report only, in time order.
 */
export function signalsOf(report: Report, intl: IntlShape): Signal[] {
	const clicks = report.events.filter(
		(event): event is ActionEvent =>
			event.kind === "action" && event.type === "click",
	)
	const requests = report.events.filter(
		(event): event is NetworkEvent =>
			event.kind === "network" &&
			API_TYPES.has(event.resourceType) &&
			isFirstParty(event.url, report.meta.url),
	)
	const replayedTabs = new Set(
		report.events.flatMap((event) =>
			event.kind === "dom" ? [tabOf(event)] : [],
		),
	)
	const rage = rageClicks(clicks, intl)
	// A burst of clicks is one rage click, not several dead ones.
	const inRage = (click: ActionEvent) =>
		rage.some(
			(signal) =>
				click.t >= signal.t &&
				click.t <= signal.t + SIGNAL_THRESHOLDS.rageWindowMs,
		)
	const signals = [
		...rage,
		...clicks
			// Without a DOM replay of the tab every click would look dead.
			.filter((click) => replayedTabs.has(tabOf(click)) && !inRage(click))
			.filter((click) => isDeadClick(report, click))
			.map((click) => ({
				t: click.t,
				kind: "dead-click" as const,
				label: intl.formatMessage(
					{ id: "signal.deadClick" },
					{ label: click.label },
				),
			})),
		...requests.flatMap((request) => requestSignals(request, intl)),
		...tabsWithMetrics(report).flatMap((tab) =>
			metricSignals(metricSamples(report.events, tab), intl),
		),
		...report.events.flatMap((event) =>
			event.kind === "performance" && event.type === "long-frame"
				? [longFrameSignal(event, clicks, intl)]
				: [],
		),
		...report.events.flatMap((event) =>
			event.kind === "network" &&
			COOKIE_TYPES.has(event.resourceType) &&
			isFirstParty(event.url, report.meta.url)
				? blockedSignals(event, intl)
				: [],
		),
	]

	return signals.sort((a, b) => a.t - b.t)
}

function rageClicks(clicks: ActionEvent[], intl: IntlShape): Signal[] {
	const { rageClicks: count, rageWindowMs } = SIGNAL_THRESHOLDS
	const signals: Signal[] = []
	let lastSignalEnd = Number.NEGATIVE_INFINITY
	clicks.forEach((click, index) => {
		if (click.t < lastSignalEnd) return

		const burst = clicks
			.slice(index, index + count)
			.filter(
				(other) =>
					other.selector === click.selector &&
					tabOf(other) === tabOf(click) &&
					other.t - click.t <= rageWindowMs,
			)
		if (burst.length < count) return

		lastSignalEnd = click.t + rageWindowMs
		signals.push({
			t: click.t,
			kind: "rage-click",
			label: intl.formatMessage(
				{ id: "signal.rageClick" },
				{ count, label: click.label, seconds: rageWindowMs / 1000 },
			),
		})
	})

	return signals
}

/**
 * No DOM change, request or navigation in the tab within `deadClickMs` after a click on an interactive element. A
 * tab that opens or becomes active in that time counts as a result: a hotel card on the SERP opens the hotel page
 * in a new tab and leaves its own tab unchanged.
 */
function isDeadClick(report: Report, click: ActionEvent) {
	if (!INTERACTIVE_ROLES.has(click.role ?? "")) return false

	const until = click.t + SIGNAL_THRESHOLDS.deadClickMs
	if (report.meta.endedAt !== undefined && until > report.meta.endedAt)
		return false

	return !report.events.some((event) => {
		if (event.t < click.t || event.t > until) return false
		if (event.kind === "tab") return event.action !== "closed"
		if (tabOf(event) !== tabOf(click)) return false
		if (event.kind === "network" || event.kind === "navigation") return true

		return (
			event.kind === "dom" &&
			event.event.type === INCREMENTAL &&
			(event.event.data as { source?: number }).source === MUTATION
		)
	})
}

function tabsWithMetrics(report: Report) {
	return [
		...new Set(
			report.events.flatMap((event) =>
				event.kind === "performance" && event.type === "metrics"
					? [tabOf(event)]
					: [],
			),
		),
	]
}

/** The first run of a busy main thread and the first sample where the heap had grown: the moments a leak or a loop began. */
function metricSignals(samples: MetricsEvent[], intl: IntlShape): Signal[] {
	const { cpuBusyShare, cpuBusyMs, heapGrowthFactor, heapGrowthBytes } =
		SIGNAL_THRESHOLDS
	const signals: Signal[] = []
	let busySince: number | undefined
	let segment = 0
	for (const point of metricSeries(samples, "cpu")) {
		// A busy run does not span a gap that nobody measured.
		if (point.segment !== segment) busySince = undefined
		segment = point.segment
		if (point.value < cpuBusyShare) {
			busySince = undefined
			continue
		}
		busySince ??= point.t
		if (point.t - busySince < cpuBusyMs) continue

		signals.push({
			t: busySince,
			kind: "cpu-busy",
			label: intl.formatMessage(
				{ id: "signal.cpuBusy" },
				{ share: cpuBusyShare * 100, seconds: cpuBusyMs / 1000 },
			),
		})
		break
	}
	const [first] = samples
	if (!first) return signals

	const grown = samples.find(
		(sample) =>
			sample.heapUsed >= first.heapUsed * heapGrowthFactor &&
			sample.heapUsed - first.heapUsed >= heapGrowthBytes,
	)
	if (grown)
		signals.push({
			t: grown.t,
			kind: "memory-growth",
			label: intl.formatMessage(
				{ id: "signal.memoryGrowth" },
				{
					from: megabytes(first.heapUsed, intl),
					to: megabytes(grown.heapUsed, intl),
				},
			),
		})

	return signals
}

const megabytes = (bytes: number, intl: IntlShape) =>
	intl.formatMessage(
		{ id: "unit.megabytes" },
		{ value: Math.round(bytes / 1024 / 1024) },
	)

/** The action that the frame handled: the browser gives the time of its first input, the recorder the time of the step. */
const INPUT_MATCH_MS = 500

/** A hang: the main thread did not paint for a long time; the label names the step and the longest script. */
function longFrameSignal(
	frame: LongFrameEvent,
	actions: ActionEvent[],
	intl: IntlShape,
): Signal {
	const { firstInputAt } = frame
	// The nearest step to the input that the browser names; two clicks within the window must not swap.
	const distance = (candidate: ActionEvent) =>
		Math.abs(candidate.t - (firstInputAt ?? Number.NaN))
	const [action] = actions
		.filter(
			(candidate) =>
				tabOf(candidate) === tabOf(frame) &&
				distance(candidate) <= INPUT_MATCH_MS,
		)
		.sort((a, b) => distance(a) - distance(b))
	const [script] = frame.scripts
	const seconds = intl.formatNumber(frame.duration / 1000, {
		minimumFractionDigits: 1,
		maximumFractionDigits: 1,
	})
	const froze = action
		? intl.formatMessage(
				{ id: "signal.longFrameAfter" },
				{
					seconds,
					action: intl.formatMessage({ id: ACTION_NAMES[action.type] }),
					label: action.label,
				},
			)
		: intl.formatMessage({ id: "signal.longFrame" }, { seconds })
	const label = script ? `${froze}: ${scriptName(script, intl)}` : froze

	return { t: frame.t, kind: "long-frame", label }
}

/** `renderList in search.js`: the function, else what called the script, and the file. */
export function scriptName(script: LongFrameScript, intl: IntlShape) {
	const name = script.sourceFunctionName || script.invoker
	const file = script.sourceURL.split("/").at(-1)?.split("?")[0]

	return file
		? intl.formatMessage({ id: "signal.scriptIn" }, { name, file })
		: name
}

/** The noun of an action in a signal label: «after a click on …». */
const ACTION_NAMES = {
	click: "signal.action.click",
	input: "signal.action.input",
	submit: "signal.action.submit",
	keydown: "signal.action.keydown",
} as const

/** A first-party request whose cookies Chrome did not send or store, or whose answer CORS hid from the page. */
function blockedSignals(request: NetworkEvent, intl: IntlShape): Signal[] {
	const [reason] = blockReasons(request, intl)
	if (!reason) return []

	return [
		{
			t: request.t,
			kind: "blocked-by-browser",
			label: `${request.method} ${pathOf(request.url)}: ${reason}`,
		},
	]
}

const pathOf = (url: string) =>
	URL.canParse(url) ? new URL(url).pathname : url

function requestSignals(request: NetworkEvent, intl: IntlShape): Signal[] {
	const path = pathOf(request.url)
	const duration =
		request.finishedAt === undefined
			? undefined
			: request.finishedAt - request.t
	const size = request.encodedDataLength ?? 0
	const compressed = (request.responseHeaders ?? []).some(
		(header) => header.name.toLowerCase() === "content-encoding",
	)
	const errorText = errorInSuccess(request)
	const signals: Signal[] = []
	if (errorText)
		signals.push({
			t: request.t,
			kind: "error-in-success",
			label: intl.formatMessage(
				{ id: "signal.errorInSuccess" },
				{
					request: `${request.method} ${path}`,
					status: request.status,
					error: errorText,
				},
			),
		})
	if (duration !== undefined && duration > SIGNAL_THRESHOLDS.slowRequestMs)
		signals.push({
			t: request.t,
			kind: "slow-request",
			label: intl.formatMessage(
				{ id: "signal.slowRequest" },
				{
					request: `${request.method} ${path}`,
					seconds: intl.formatNumber(duration / 1000, {
						minimumFractionDigits: 1,
						maximumFractionDigits: 1,
					}),
				},
			),
		})
	if (
		size > SIGNAL_THRESHOLDS.heavyAnswerBytes ||
		(!compressed && size > SIGNAL_THRESHOLDS.uncompressedBytes)
	)
		signals.push({
			t: request.t,
			kind: "heavy-answer",
			label: intl.formatMessage(
				{ id: compressed ? "signal.heavyAnswer" : "signal.heavyUncompressed" },
				{
					request: `${request.method} ${path}`,
					size: Math.round(size / 1024),
				},
			),
		})

	return signals
}

const SUCCESS = { min: 200, max: 299 }
const ERROR_STATUSES = new Set(["error", "fail", "failed"])

/**
 * A 2xx JSON answer that reports an error: GraphQL `errors`, `status: "error"`, or a non-empty `error` field.
 * Returns what it found, for the label.
 */
function errorInSuccess(request: NetworkEvent) {
	const status = request.status ?? 0
	const body = request.responseBody
	if (status < SUCCESS.min || status > SUCCESS.max) return undefined
	if (!body || body.base64 || body.data.length > MAX_PARSED_BODY_CHARS)
		return undefined

	const json = parseObject(body.data)
	if (!json) return undefined
	if (Array.isArray(json.errors) && json.errors.length > 0) {
		const first = json.errors[0] as { message?: unknown }

		return `errors: ${typeof first?.message === "string" ? first.message : "…"}`
	}
	if (typeof json.status === "string" && ERROR_STATUSES.has(json.status))
		return `status "${json.status}"`
	if (json.error && json.error !== "")
		return `error ${JSON.stringify(json.error).slice(0, 80)}`

	return undefined
}

function parseObject(text: string) {
	try {
		const value: unknown = JSON.parse(text)

		return value && typeof value === "object" && !Array.isArray(value)
			? (value as Record<string, unknown>)
			: undefined
	} catch {
		return undefined
	}
}
