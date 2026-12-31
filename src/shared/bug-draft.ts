import type { IntlShape } from "react-intl"
import type { MessageId } from "../viewer/i18n/messages.ts"
import { NO_FACTS, readEnvironment } from "./environment.ts"
import { isFirstParty } from "./first-party.ts"
import { identifiersOf, traceIdOf } from "./identifiers.ts"
import type { EnvironmentFacts } from "./plugin.ts"
import {
	type ActionEvent,
	type ConsoleEvent,
	isFailedRequest,
	type NetworkEvent,
	type Report,
	type TabEvent,
} from "./report.ts"
import { blockReasons } from "./request-issues.ts"
import { signalsOf } from "./signals.ts"
import { reportTabs, tabOf } from "./tabs.ts"

const MAX_STEPS = 15
const MAX_FAILURES = 5

/**
 * Text for a bug description in the language of the viewer. It states only facts from the report and marks the rest
 * for QA to fill in («Уточнить», "TBD").
 */
export function buildBugDraft(
	report: Report,
	fileName: string,
	intl: IntlShape,
	facts: EnvironmentFacts = NO_FACTS,
) {
	const say = (id: MessageId, values?: Values) =>
		intl.formatMessage({ id }, values)
	const { facts: failures, noise, scriptNoise } = failuresOf(report, intl)
	const steps = stepsOf(report).slice(-MAX_STEPS)
	const title = titleOf(report, failures, intl)
	const preconditions = preconditionsOf(report, intl, facts)
	const questions = [
		say("draft.tbdExpected"),
		...(failures.length ? [] : [say("draft.tbdActual")]),
	]

	return [
		title,
		"",
		say("draft.summary"),
		say("draft.tbd"),
		"",
		say("draft.steps"),
		`1. ${say("draft.preconditions", { list: preconditions.join("; ") })}`,
		`2. ${say("draft.open", { url: startUrl(report, steps[0]) })}`,
		...steps.map(
			(step, index) => `${index + 3}. ${describeStep(report, step, intl)}`,
		),
		"",
		say("draft.expected"),
		say("draft.tbdExpected"),
		"",
		say("draft.actual"),
		...(failures.length
			? failures.map((failure) => `- ${failure}`)
			: [say("draft.tbdActual"), ...signalHints(report, intl)]),
		...(noise > 0 ? [`- ${say("draft.requestNoise", { count: noise })}`] : []),
		...(scriptNoise > 0
			? [`- ${say("draft.scriptNoise", { count: scriptNoise })}`]
			: []),
		...identifierLines(report, intl),
		...commentLines(report, intl),
		"",
		say("draft.artifacts"),
		`- ${say("draft.reportFile", { file: fileName, tabs: report.tabs?.length ?? 0 })}`,
		"",
		...questions,
	].join("\n")
}

type Values = Record<string, string | number>

/** The stand, what the plugins know about it (`environmentFacts`) and the device of the report. */
export function preconditionsOf(
	report: Report,
	intl: IntlShape,
	facts: EnvironmentFacts = NO_FACTS,
) {
	const stand = intl.formatMessage(
		{ id: "draft.stand" },
		{ stand: readEnvironment(report).host },
	)
	const device = deviceOf(report, intl)

	return [stand, ...facts.preconditions, ...(device ? [device] : [])]
}

const SOFT_FAILURES = new Set([
	"dead-click",
	"error-in-success",
	"blocked-by-browser",
	"long-frame",
])

export type Step = ActionEvent | TabEvent

/** Title by the QA template: `[screen] + wrong result`, the first failure when the report has one. */
export function bugTitle(report: Report, intl: IntlShape) {
	return titleOf(report, failuresOf(report, intl).facts, intl)
}

/**
 * Without a failed request or a page error, boom signals only point where to look: they are hypotheses, so they
 * stay out of the title and are marked for QA to confirm (the QA bug template keeps hypotheses apart from facts).
 */
function signalHints(report: Report, intl: IntlShape) {
	return signalsOf(report, intl)
		.filter((signal) => SOFT_FAILURES.has(signal.kind))
		.slice(0, MAX_FAILURES)
		.map(
			(signal) =>
				`- ${intl.formatMessage({ id: "draft.checkSignal" }, { label: signal.label })}`,
		)
}

function titleOf(report: Report, failures: string[], intl: IntlShape) {
	const path = URL.canParse(report.meta.url)
		? new URL(report.meta.url).pathname
		: report.meta.url

	return `[${path}] ${failures[0] ?? intl.formatMessage({ id: "draft.tbdTitle" })}`
}

/**
 * User actions of every tab in time order, with the tab switches between them: a page opened a tab, QA went to
 * another tab. The activation that Chrome sends right after opening a tab repeats the opening and is left out.
 */
export function stepsOf(report: Report): Step[] {
	const steps: Step[] = []
	for (const event of report.events) {
		if (event.kind === "action") steps.push(event)
		if (event.kind !== "tab" || event.action === "closed") continue

		const previous = steps.at(-1)
		const repeatsOpening =
			event.action === "activated" &&
			previous?.kind === "tab" &&
			previous.tab === event.tab
		const sameTab =
			event.action === "activated" &&
			previous?.kind === "action" &&
			tabOf(previous) === event.tab
		if (
			!repeatsOpening &&
			!sameTab &&
			(steps.length > 0 || event.action === "opened")
		)
			steps.push(event)
	}

	return steps
}

export function describeStep(report: Report, step: Step, intl: IntlShape) {
	if (step.kind === "tab") {
		const url = reportTabs(report)[step.tab]?.url ?? ""

		return intl.formatMessage(
			{ id: step.action === "opened" ? "draft.tabOpens" : "draft.goToTab" },
			{ url },
		)
	}

	return describeAction(step, intl)
}

function describeAction(action: ActionEvent, intl: IntlShape) {
	const { label } = action
	if (action.type === "input")
		return intl.formatMessage(
			{ id: "draft.type" },
			{ value: action.value ?? "", label },
		)
	if (action.type === "submit")
		return intl.formatMessage({ id: "draft.submit" }, { label })

	return intl.formatMessage({ id: "draft.click" }, { label })
}

/**
 * Failed first-party requests, then uncaught errors and console errors of the page. Third-party failures and
 * browser messages (CSP blocks of ads and analytics) only add a count: on a stand they are always there.
 */
export function failuresOf(report: Report, intl: IntlShape) {
	const pageUrl = report.meta.url
	const failedRequests = report.events.filter(
		(event): event is NetworkEvent =>
			event.kind === "network" && isFailedRequest(event),
	)
	const firstParty = failedRequests
		.filter((event) => isFirstParty(event.url, pageUrl) && !isNoise(event))
		.map((event) => describeRequest(event, intl))
	const consoleErrors = report.events.filter(
		(event): event is ConsoleEvent =>
			event.kind === "console" &&
			event.level === "error" &&
			event.source !== "browser",
	)
	const pageErrors = consoleErrors
		.filter((event) => !fromThirdPartyScript(event, pageUrl))
		.map((event) => event.text.split("\n")[0] ?? "")
	const noise = failedRequests.length - firstParty.length
	const facts = [...new Set([...firstParty, ...pageErrors])].slice(
		0,
		MAX_FAILURES,
	)

	return {
		facts,
		noise,
		scriptNoise: consoleErrors.length - pageErrors.length,
	}
}

/** Images, fonts and media that the browser blocked or dropped (ORB, aborted on navigation) rarely are the bug. */
const NOISE_TYPES = new Set(["Image", "Font", "Media", "Stylesheet", "Ping"])
const NOISE_ERRORS = /ERR_BLOCKED_BY_ORB|ERR_ABORTED/

/**
 * `Other` is a dropped or blocked load when it fails in the network, but some pages also send API requests
 * that Chrome types `Other` (`GET /hotel/search/v2/site/serp?body=…`): their HTTP error is the bug.
 */
function isNoise(event: NetworkEvent) {
	return (
		NOISE_TYPES.has(event.resourceType) ||
		(event.resourceType === "Other" && Boolean(event.failed)) ||
		NOISE_ERRORS.test(event.failed?.errorText ?? "")
	)
}

const STACK_URL = /\bhttps?:\/\/[^\s):]+/g

/**
 * Some pages wrap `console.error`, so the call site of a widget error (a chat widget: "Firebase initialization
 * error") is the page bundle; the widget shows up only further down the stack.
 */
function fromThirdPartyScript(event: ConsoleEvent, pageUrl: string) {
	const urls = [event.url, ...(event.stack?.match(STACK_URL) ?? [])].filter(
		(url): url is string => Boolean(url),
	)

	return urls.some((url) => !isFirstParty(url, pageUrl))
}

/** Window size and browser: mobile bugs depend on them, and QA re-checks them on a real device. */
function deviceOf(report: Report, intl: IntlShape) {
	const { viewport, userAgent, language } = report.meta
	const mobile = /Mobile|Android|iPhone|iPad/.test(userAgent)
	// Android UAs also say Linux and iPhone UAs say Mac OS X, so the more specific name goes first.
	const platform = [
		"iPhone",
		"iPad",
		"Android",
		"Windows",
		"Mac OS X",
		"Linux",
	].find((name) => userAgent.includes(name))
	const browser = /(Firefox|Chrome|CriOS)\/(\d+)/.exec(userAgent)
	const safari = /Version\/(\d+).*Safari/.exec(userAgent)
	const name = browser
		? browser[1]?.replace("CriOS", "Chrome")
		: safari && "Safari"
	const version = browser?.[2] ?? safari?.[1]

	const say = (id: MessageId, values?: Values) =>
		intl.formatMessage({ id }, values)
	const browserName = [
		name ?? say("draft.browser"),
		version,
		platform && `(${platform})`,
	]
		.filter(Boolean)
		.join(" ")

	return [
		say("draft.window", {
			size: `${viewport.width}×${viewport.height}`,
		}),
		say(mobile ? "draft.mobile" : "draft.desktop", { browser: browserName }),
		language && say("draft.language", { language }),
	]
		.filter(Boolean)
		.join(", ")
}

function describeRequest(event: NetworkEvent, intl: IntlShape) {
	const path = URL.canParse(event.url) ? new URL(event.url).pathname : event.url
	const result = event.failed ? event.failed.errorText : `${event.status}`
	const trace = traceIdOf(event)

	const [reason] = blockReasons(event, intl)

	return `${event.method} ${path} → ${result}${reason ? `, ${reason}` : ""}${trace ? ` (trace ${trace.id})` : ""}`
}

/** Identifiers that support and backend developers look up first; without them a ticket comes back as "not enough data". */
const MAX_IDENTIFIERS = 6

function identifierLines(report: Report, intl: IntlShape) {
	const identifiers = identifiersOf(report).slice(-MAX_IDENTIFIERS)
	if (identifiers.length === 0) return []

	const list = identifiers.map(({ kind, value }) => `${kind} ${value}`)

	return [
		"",
		intl.formatMessage({ id: "draft.identifiers" }),
		`- ${list.join("; ")}`,
	]
}

/**
 * The page the steps start on: the last page load before the first step. Instant Replay keeps minutes of earlier
 * browsing, so the first navigation of the window is often another page.
 */
export function startUrl(report: Report, firstStep?: Step) {
	const firstStepAt = firstStep?.t ?? Number.POSITIVE_INFINITY
	const tab = firstStep?.kind === "action" ? tabOf(firstStep) : 0
	const loads = report.events.filter(
		(event) =>
			event.kind === "navigation" &&
			event.cause === "load" &&
			tabOf(event) === tab &&
			event.t <= firstStepAt,
	)
	const lastLoad = loads.at(-1)

	return lastLoad?.kind === "navigation"
		? lastLoad.url
		: (reportTabs(report)[tab]?.url ?? report.meta.url)
}

/** QA comments from the editor: time from the start of the kept part, text and file names. */
function commentLines(report: Report, intl: IntlShape) {
	const comments = report.comments ?? []
	if (comments.length === 0) return []

	const lines = comments.map((comment) => {
		const { target } = comment
		const at =
			target.kind === "report"
				? ""
				: `[${formatClock(target.t - report.meta.startedAt)}] `
		const files = comment.attachments.map((file) => file.name)
		const attached = files.length
			? ` ${intl.formatMessage({ id: "draft.files" }, { list: files.join(", ") })}`
			: ""

		return `- ${at}${comment.text}${attached}`
	})

	return ["", intl.formatMessage({ id: "draft.comments" }), ...lines]
}

function formatClock(ms: number) {
	const seconds = Math.max(Math.round(ms / 1000), 0)

	return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`
}
