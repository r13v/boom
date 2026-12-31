import type { IntlShape } from "react-intl"
import type { MessageId } from "../viewer/i18n/messages.ts"
import { ACTION_VERBS } from "../viewer/lib/steps.ts"
import { latestSnapshots, readEnvironment } from "./environment.ts"
import { isFirstParty } from "./first-party.ts"
import { type Change, diffJson } from "./json-diff.ts"
import {
	type ActionEvent,
	type ConsoleEvent,
	isFailedRequest,
	type NetworkEvent,
	type Report,
} from "./report.ts"

/** Query parameters that change on every request and say nothing about the bug. */
const VOLATILE_PARAMS = new Set([
	"_",
	"t",
	"ts",
	"timestamp",
	"rnd",
	"random",
	"nocache",
	"cb",
	"v",
])
/** Response keys that differ between any two runs: times, generated ids, tokens. */
const VOLATILE_KEYS =
	/^(time|timestamp|ts|date|created_at|updated_at|expires|expires_at|request_id|req_id|reqid|search_uuid|uuid|nonce|csrf|csrftoken|session_id|trace_id|token)$/i
const API_TYPES = new Set(["XHR", "Fetch", "Document"])
const ENVIRONMENT_KEYS = new Set(["environment/cookies"])
/** Bodies above this size are compared by text only: a structural diff of megabytes blocks the viewer. */
const MAX_DIFF_BODY_CHARS = 512 * 1024

/** One field of a request pair that differs: a stable query parameter by `name`, the status, the failure or the server. */
type RequestDifference = {
	field: "query" | "status" | "failure" | "server"
	name?: string
	from: string
	to: string
}

type RequestPair = {
	key: string
	a: NetworkEvent
	b: NetworkEvent
	differences: RequestDifference[]
	body: Change[]
}

export type StepRow = { a?: ActionEvent; b?: ActionEvent }

export type ReportDiff = {
	/** Most likely causes first: environment, the first different step, failures in one run only, responses, state. */
	summary: string[]
	environment: Change[]
	steps: StepRow[]
	/** Index in `steps` of the first step that exists in one report only. */
	divergence?: number
	requests: RequestPair[]
	onlyA: NetworkEvent[]
	onlyB: NetworkEvent[]
	consoleOnlyA: string[]
	consoleOnlyB: string[]
	state: { key: string; changes: Change[] }[]
}

/**
 * "Works here, fails there": what differs between report A (the open one) and report B. A pure function of two
 * decoded reports, so an agent can call it without the viewer.
 */
export function compareReports(
	a: Report,
	b: Report,
	intl: IntlShape,
	/** What the plugins know about the stand of each report: `values` of `environmentFacts`. */
	stands: { a: Record<string, unknown>; b: Record<string, unknown> } = {
		a: {},
		b: {},
	},
): ReportDiff {
	const say = (id: MessageId, values: Record<string, string | number>) =>
		intl.formatMessage({ id }, values)
	const environment = diffJson(
		environmentOf(a, stands.a),
		environmentOf(b, stands.b),
	)
	const steps = alignSteps(actionsOf(a), actionsOf(b))
	const divergence = steps.findIndex((row) => !row.a || !row.b)
	const { pairs, onlyA, onlyB } = matchRequests(a, b)
	const requests = pairs
		.map(([one, two]) => comparePair(one, two, intl))
		.filter((pair) => pair.differences.length > 0 || pair.body.length > 0)
	const errorsA = consoleErrors(a)
	const errorsB = consoleErrors(b)
	const consoleOnlyA = [...errorsA].filter((text) => !errorsB.has(text))
	const consoleOnlyB = [...errorsB].filter((text) => !errorsA.has(text))
	const state = stateDiff(a, b)
	const failedOnly = (events: NetworkEvent[], pairsSide: NetworkEvent[]) => [
		...events.filter(isFailedRequest),
		...pairsSide.filter(isFailedRequest),
	]
	const failedA = failedOnly(
		onlyA,
		requests.filter((pair) => !isFailedRequest(pair.b)).map((pair) => pair.a),
	)
	const failedB = failedOnly(
		onlyB,
		requests.filter((pair) => !isFailedRequest(pair.a)).map((pair) => pair.b),
	)
	const firstStep = divergence >= 0 ? steps[divergence] : undefined
	const change = (id: MessageId, subject: string, item: Change) =>
		say(id, { subject, change: describeChange(item, intl) })
	const summary = [
		...environment.map((item) => change("diff.sum.environment", "", item)),
		...(firstStep
			? [
					say("diff.sum.steps", {
						step: divergence + 1,
						a: stepText(firstStep.a, intl) ?? "—",
						b: stepText(firstStep.b, intl) ?? "—",
					}),
				]
			: []),
		...failedA.map((request) =>
			say("diff.sum.failedA", { request: requestText(request) }),
		),
		...failedB.map((request) =>
			say("diff.sum.failedB", { request: requestText(request) }),
		),
		...consoleOnlyA.map((text) => say("diff.sum.consoleA", { text })),
		...consoleOnlyB.map((text) => say("diff.sum.consoleB", { text })),
		...requests.flatMap((pair) =>
			// Status and failure are already in the failures of one run above.
			pair.differences
				.filter(({ field }) => field === "query" || field === "server")
				.map((difference) =>
					say("diff.sum.request", {
						subject: pair.key,
						difference: differenceText(difference, intl),
					}),
				),
		),
		...requests.flatMap((pair) =>
			pair.body
				.slice(0, 3)
				.map((item) => change("diff.sum.response", pair.key, item)),
		),
		...state.flatMap(({ key, changes }) =>
			changes.slice(0, 3).map((item) => change("diff.sum.state", key, item)),
		),
	]

	return {
		summary,
		environment,
		steps,
		...(divergence >= 0 && { divergence }),
		requests,
		onlyA,
		onlyB,
		consoleOnlyA,
		consoleOnlyB,
		state,
	}
}

export function describeChange(change: Change, intl: IntlShape) {
	const text = (value: unknown) => JSON.stringify(value) ?? "undefined"
	const { path } = change
	if (change.kind === "added")
		return intl.formatMessage(
			{ id: "diff.onlyInB" },
			{ path, value: text(change.after) },
		)
	if (change.kind === "removed")
		return intl.formatMessage(
			{ id: "diff.onlyInA" },
			{ path, value: text(change.before) },
		)

	return `${path}: ${text(change.before)} → ${text(change.after)}`
}

/** `status 200 → 500`: one difference of a request pair in words. */
export function differenceText(
	{ field, name, from, to }: RequestDifference,
	intl: IntlShape,
) {
	const label =
		field === "query"
			? `query ${name}:`
			: intl.formatMessage({ id: FIELDS[field] })

	return `${label} ${from} → ${to}`
}

const FIELDS = {
	status: "diff.field.status",
	failure: "diff.field.failure",
	server: "diff.field.server",
} as const

function environmentOf(report: Report, stand: Record<string, unknown>) {
	const environment = readEnvironment(report)
	const cookies = (list: { name: string; value: string }[]) =>
		Object.fromEntries(list.map((cookie) => [cookie.name, cookie.value]))
	const { userAgent, viewport, language } = report.meta

	return {
		host: environment.host,
		...stand,
		cookies: cookies([
			...environment.routingCookies,
			...environment.displayCookies,
		]),
		userAgent,
		viewport,
		language,
	}
}

function actionsOf(report: Report) {
	return report.events.filter(
		(event): event is ActionEvent => event.kind === "action",
	)
}

function stepKey(action: ActionEvent) {
	return `${action.type}|${action.label}`
}

/** Longest common subsequence on (type, label): matched steps side by side, the others in one column. */
export function alignSteps(a: ActionEvent[], b: ActionEvent[]): StepRow[] {
	// lcs(i, j): length of the common subsequence of a[i..] and b[j..], in one flat table.
	const width = b.length + 1
	const table = new Uint32Array((a.length + 1) * width)
	const lcs = (i: number, j: number) => table[i * width + j] ?? 0
	for (let i = a.length - 1; i >= 0; i--)
		for (let j = b.length - 1; j >= 0; j--)
			table[i * width + j] =
				stepKey(a[i] as ActionEvent) === stepKey(b[j] as ActionEvent)
					? lcs(i + 1, j + 1) + 1
					: Math.max(lcs(i + 1, j), lcs(i, j + 1))

	const rows: StepRow[] = []
	let i = 0
	let j = 0
	while (i < a.length || j < b.length) {
		const one = a[i]
		const two = b[j]
		if (one && two && stepKey(one) === stepKey(two)) {
			rows.push({ a: one, b: two })
			i++
			j++
		} else if (two && (!one || lcs(i, j + 1) >= lcs(i + 1, j))) {
			rows.push({ b: two })
			j++
		} else {
			rows.push({ a: one })
			i++
		}
	}

	return rows
}

/** Requests of A and B with the same method, path, stable query and GraphQL operation, matched in order. */
function matchRequests(a: Report, b: Report) {
	const keyed = (report: Report) => {
		const groups = new Map<string, NetworkEvent[]>()
		for (const event of report.events) {
			if (event.kind !== "network" || !API_TYPES.has(event.resourceType))
				continue
			if (!isFirstParty(event.url, report.meta.url)) continue

			const key = requestKey(event)
			groups.set(key, [...(groups.get(key) ?? []), event])
		}

		return groups
	}
	const groupsA = keyed(a)
	const groupsB = keyed(b)
	const pairs: [NetworkEvent, NetworkEvent][] = []
	const onlyA: NetworkEvent[] = []
	const onlyB: NetworkEvent[] = []
	for (const key of new Set([...groupsA.keys(), ...groupsB.keys()])) {
		const listA = groupsA.get(key) ?? []
		const listB = groupsB.get(key) ?? []
		const common = Math.min(listA.length, listB.length)
		for (let index = 0; index < common; index++)
			pairs.push([listA[index] as NetworkEvent, listB[index] as NetworkEvent])
		onlyA.push(...listA.slice(common))
		onlyB.push(...listB.slice(common))
	}

	return { pairs, onlyA, onlyB }
}

/**
 * Method, path, the names of the stable query parameters and the GraphQL operation: the same request of two runs
 * with other parameter values is one pair, and the values become a difference of the pair.
 */
export function requestKey(event: NetworkEvent) {
	if (!URL.canParse(event.url)) return `${event.method} ${event.url}`

	const url = new URL(event.url)
	const names = [...new Set(stableParams(url).map(([name]) => name))].sort()
	const operation = /"operationName"\s*:\s*"([^"]+)"/.exec(
		event.requestBody?.data ?? "",
	)?.[1]

	return `${event.method} ${url.pathname}${names.length ? `?${names.join("&")}` : ""}${operation ? ` ${operation}` : ""}`
}

function stableParams(url: URL) {
	return [...url.searchParams.entries()].filter(
		([name]) => !VOLATILE_PARAMS.has(name),
	)
}

function queryDifferences(a: string, b: string) {
	if (!URL.canParse(a) || !URL.canParse(b)) return []

	const paramsA = new URL(a).searchParams
	const paramsB = new URL(b).searchParams
	const names = new Set(stableParams(new URL(a)).map(([name]) => name))

	return [...names]
		.filter((name) => paramsA.get(name) !== paramsB.get(name))
		.map(
			(name): RequestDifference => ({
				field: "query",
				name,
				from: String(paramsA.get(name)),
				to: String(paramsB.get(name)),
			}),
		)
}

function comparePair(
	a: NetworkEvent,
	b: NetworkEvent,
	intl: IntlShape,
): RequestPair {
	const none = intl.formatMessage({ id: "diff.none" })
	const differences = [
		...queryDifferences(a.url, b.url),
		a.status !== b.status && {
			field: "status" as const,
			from: String(a.status ?? "—"),
			to: String(b.status ?? "—"),
		},
		a.failed?.errorText !== b.failed?.errorText && {
			field: "failure" as const,
			from: a.failed?.errorText ?? none,
			to: b.failed?.errorText ?? none,
		},
		a.remoteAddress !== b.remoteAddress &&
			a.remoteAddress &&
			b.remoteAddress && {
				field: "server" as const,
				from: a.remoteAddress,
				to: b.remoteAddress,
			},
	].filter((difference): difference is RequestDifference => Boolean(difference))

	return { key: requestKey(a), a, b, differences, body: bodyDiff(a, b, intl) }
}

function bodyDiff(a: NetworkEvent, b: NetworkEvent, intl: IntlShape) {
	const textA =
		a.responseBody && !a.responseBody.base64 ? a.responseBody.data : undefined
	const textB =
		b.responseBody && !b.responseBody.base64 ? b.responseBody.data : undefined
	if (textA === undefined || textB === undefined || textA === textB) return []
	if (textA.length > MAX_DIFF_BODY_CHARS || textB.length > MAX_DIFF_BODY_CHARS)
		return [
			{
				path: intl.formatMessage({ id: "diff.body" }),
				kind: "changed" as const,
				before: intl.formatMessage(
					{ id: "diff.chars" },
					{ count: textA.length },
				),
				after: intl.formatMessage(
					{ id: "diff.chars" },
					{ count: textB.length },
				),
			},
		]

	const jsonA = parseJson(textA)
	const jsonB = parseJson(textB)
	if (jsonA === undefined || jsonB === undefined) return []

	return diffJson(jsonA, jsonB).filter(
		(change) => !VOLATILE_KEYS.test(lastKey(change.path)),
	)
}

function lastKey(path: string) {
	return path.split(/[.[]/).at(-1)?.replace(/\]$/, "") ?? path
}

/** Numbers, ids and URLs replaced by placeholders, so the same error of two runs compares equal. */
export function normalizeMessage(text: string) {
	return (text.split("\n")[0] ?? "")
		.replace(/https?:\/\/\S+/g, "<url>")
		.replace(
			/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi,
			"<id>",
		)
		.replace(/\d+/g, "<n>")
}

function consoleErrors(report: Report) {
	const errors = report.events.filter(
		(event): event is ConsoleEvent =>
			event.kind === "console" &&
			(event.level === "error" || event.level === "warn"),
	)

	return new Set(errors.map((event) => normalizeMessage(event.text)))
}

function stateDiff(a: Report, b: Report) {
	const latestA = latestSnapshots(a)
	const latestB = latestSnapshots(b)
	const keys = new Set([...latestA.keys(), ...latestB.keys()])

	return [...keys]
		.filter((key) => !ENVIRONMENT_KEYS.has(key))
		.map((key) => ({
			key,
			changes: diffJson(latestA.get(key)?.value, latestB.get(key)?.value),
		}))
		.filter(({ changes }) => changes.length > 0)
}

function stepText(action: ActionEvent | undefined, intl: IntlShape) {
	if (!action) return undefined

	const verb = intl.formatMessage({ id: ACTION_VERBS[action.type] })

	return intl.formatMessage(
		{ id: "step.withLabel" },
		{ verb, label: action.label },
	)
}

function requestText(request: NetworkEvent) {
	return `${requestKey(request)} → ${request.status ?? request.failed?.errorText}`
}

function parseJson(text: string): unknown {
	try {
		return JSON.parse(text)
	} catch {
		return undefined
	}
}
