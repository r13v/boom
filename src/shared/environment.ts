import { cookieRole, plugins } from "../plugins/registry.ts"
import { identifiersOf } from "./identifiers.ts"
import type {
	EnvironmentFacts,
	Moment,
	Plugin,
	ReportReader,
} from "./plugin.ts"
import type { Report, ReportEvent, SnapshotEvent } from "./report.ts"
import { tabOf } from "./tabs.ts"

export type Cookie = {
	name: string
	value: string
	domain: string
	path: string
	httpOnly: boolean
}

/** The stand of a report as boom itself knows it; the plugins add their facts, see `environmentFacts`. */
export type Environment = {
	host: string
	routingCookies: Cookie[]
	displayCookies: Cookie[]
	popupCookies: Cookie[]
}

/**
 * Latest value of every plugin snapshot key in the report, of one tab when `tab` is set. The cookies are read once,
 * at save time in the tab where QA saved, and belong to every tab and every moment: the stand is the same.
 */
export function latestSnapshots(
	report: Report,
	until = Number.POSITIVE_INFINITY,
	tab?: number,
) {
	const snapshots = new Map<string, SnapshotEvent>()
	for (const event of report.events) {
		if (event.kind !== "snapshot") continue

		const isStand = event.plugin === "environment"
		if (!isStand && event.t > until) continue
		if (!isStand && tab !== undefined && tabOf(event) !== tab) continue
		snapshots.set(`${event.plugin}/${event.key}`, event)
	}

	return snapshots
}

export function readEnvironment(report: Report): Environment {
	const host = URL.canParse(report.meta.url)
		? new URL(report.meta.url).hostname
		: report.meta.url
	const cookies =
		(latestSnapshots(report).get("environment/cookies")?.value as
			| Cookie[]
			| undefined) ?? []
	const withRole = (role: ReturnType<typeof cookieRole>) =>
		cookies.filter((cookie) => cookieRole(cookie.name) === role)

	return {
		host,
		routingCookies: withRole("routing"),
		displayCookies: withRole("display"),
		popupCookies: withRole("popup"),
	}
}

/** The facts of a report that no plugin describes. */
export const NO_FACTS: EnvironmentFacts = {
	facts: [],
	sections: [],
	preconditions: [],
	values: {},
	links: [],
	traceLinks: [],
}

/** A plugin that does not answer in this time adds nothing: saving a report waits for the facts. */
const PLUGIN_ANSWER_MS = 5000

/** The facts of every plugin about the stand, in the plugin order. A plugin that fails adds nothing. */
export async function environmentFacts(
	report: Report,
	moment: Moment,
): Promise<EnvironmentFacts> {
	const reader = reportReader(report)
	const parts = await Promise.all(
		plugins().map((plugin) => factsOf(plugin, reader, moment)),
	)

	return parts.reduce<EnvironmentFacts>(
		(all, part) => ({
			facts: [...all.facts, ...part.facts],
			sections: [...all.sections, ...part.sections],
			preconditions: [...all.preconditions, ...part.preconditions],
			actor: all.actor ?? part.actor,
			values: { ...all.values, ...part.values },
			links: [...all.links, ...part.links],
			traceLinks: [...all.traceLinks, ...part.traceLinks],
		}),
		NO_FACTS,
	)
}

async function factsOf(
	plugin: Plugin,
	reader: ReportReader,
	moment: Moment,
): Promise<EnvironmentFacts> {
	if (!plugin.environment) return NO_FACTS

	let timer: ReturnType<typeof setTimeout> | undefined
	const late = new Promise<never>((_, reject) => {
		timer = setTimeout(() => reject(new Error("no answer")), PLUGIN_ANSWER_MS)
	})
	try {
		const answer = await Promise.race([
			plugin.environment(reader, moment),
			late,
		])

		return wholeFacts(answer)
	} catch (error) {
		console.warn(`boom: plugin ${plugin.name} failed in environment`, error)

		return NO_FACTS
	} finally {
		clearTimeout(timer)
	}
}

/**
 * The answer of a plugin with every field in its shape: a field of another shape and a list item that is not an
 * object are left out, because the viewer reads their properties.
 */
function wholeFacts(answer: Partial<EnvironmentFacts>): EnvironmentFacts {
	const objects = <Item>(value: Item[] | undefined) =>
		Array.isArray(value) ? value.filter(isObject) : []
	const { actor, values, preconditions } = answer ?? {}

	return {
		facts: objects(answer?.facts),
		sections: objects(answer?.sections),
		preconditions: Array.isArray(preconditions)
			? preconditions.filter((line) => typeof line === "string")
			: [],
		actor: typeof actor === "string" ? actor : undefined,
		values: isObject(values) && !Array.isArray(values) ? values : {},
		links: objects(answer?.links),
		traceLinks: objects(answer?.traceLinks),
	}
}

function isObject(value: unknown) {
	return typeof value === "object" && value !== null
}

export function reportReader(report: Report): ReportReader {
	// Every pattern of every plugin searches one text of the requests.
	let requestText: string | undefined

	return {
		meta: report.meta,
		snapshots: async ({ until, tab } = {}) =>
			Object.fromEntries(
				[...latestSnapshots(report, until, tab)].map(([key, event]) => [
					key,
					event.value,
				]),
			),
		events: async <Kind extends ReportEvent["kind"]>(kind: Kind) =>
			report.events.filter(
				(event): event is Extract<ReportEvent, { kind: Kind }> =>
					event.kind === kind,
			),
		matches: async (pattern, limit) => {
			requestText ??= report.events
				.flatMap((event) =>
					event.kind === "network"
						? [
								event.url,
								event.requestBody?.data ?? "",
								event.responseBody?.data ?? "",
							]
						: [],
				)
				.join("\n")

			return [...new Set(requestText.match(pattern) ?? [])].slice(0, limit)
		},
		identifiers: async () => identifiersOf(report),
	}
}

/**
 * Console snippet that sets the routing cookies of the report on the stand, then reloads. A host-only cookie (CDP
 * domain without a leading dot) gets no `domain` attribute, so the snippet works only on that host. `extraLines`
 * run before the reload, such as the localStorage items of the report.
 */
export function environmentSnippet(
	environment: Environment,
	extraLines: string[] = [],
) {
	const stand = [...environment.routingCookies, ...environment.displayCookies]
	const settable = stand.filter((cookie) => !cookie.httpOnly)
	const popups = environment.popupCookies.filter((cookie) => !cookie.httpOnly)
	const hosts = [
		...new Set(
			[...settable, ...popups]
				.filter((cookie) => !cookie.domain.startsWith("."))
				.map((cookie) => cookie.domain),
		),
	]
	const httpOnly = stand
		.filter((cookie) => cookie.httpOnly)
		.map((cookie) => cookie.name)
	const notes = [
		...(hosts.length
			? [
					`// Run on ${hosts.join(", ")}: host-only cookies apply to that host only.`,
				]
			: []),
		...(httpOnly.length
			? [
					`// HttpOnly, set them in DevTools → Application → Cookies: ${httpOnly.join(", ")}`,
				]
			: []),
	]
	// Commented out: a developer usually wants to see the popups that QA had hidden.
	const popupLines = popups.length
		? [
				"// Popups and banners that QA had hidden; uncomment to hide them too:",
				...popups.map((cookie) => `// ${cookieLine(cookie)}`),
			]
		: []

	return [
		...notes,
		...settable.map(cookieLine),
		...popupLines,
		...extraLines,
		"location.reload()",
	].join("\n")
}

function cookieLine(cookie: Cookie) {
	const domain = cookie.domain.startsWith(".")
		? `; domain=${cookie.domain}`
		: ""

	return `document.cookie = ${JSON.stringify(`${cookie.name}=${cookie.value}${domain}; path=${cookie.path}`)}`
}
