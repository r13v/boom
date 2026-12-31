import type { ReportEvent, ReportMeta } from "./report.ts"

export type PluginContext = {
	/** Adds a timed plugin event, for example a Redux action. */
	emit(type: string, data: unknown): void
	/** Records the current value of `key`; the viewer shows the latest snapshot before the selected moment. */
	snapshot(key: string, value: unknown): void
	/** Wraps a callback that the page calls later, so that a plugin error becomes a report event and never breaks the page. */
	guard<Args extends unknown[], Result>(
		callback: (...args: Args) => Result,
		fallback: (...args: Args) => Result,
	): (...args: Args) => Result
}

export type Identifier = {
	kind: string
	label: string
	value: string
	/** Time of the first event that carries the identifier. */
	t: number
}

/** A value that the product names and that people look up in logs and admin pages, such as an order token. */
export type IdentifierPattern = {
	/** The name of the value in the API; the bug draft prints it. */
	kind: string
	/** The name of the value in the viewer. */
	label: string
	/** Global, with one capture group: the value. */
	pattern: RegExp
}

/** Which cookies of the stand a developer needs to see the same page; the names of each role match one pattern without the `g` flag. */
export type CookieRoles = {
	/** Choose the backend, a branch, an experiment group or forced options. */
	routing?: RegExp
	/** Change what the page shows without changing the backend. */
	display?: RegExp
	/** Hide a popup or a banner. */
	popup?: RegExp
}

export type Link = { label: string; url: string }

export type EnvironmentSection = {
	title: string
	note?: string
	/** Shown when the section has no rows. */
	empty?: string
	rows?: { name: string; value: string; badge?: string; hint?: string }[]
	/** Values shown as JSON trees. */
	trees?: { name?: string; value: unknown }[]
	warning?: string
}

/** What a plugin knows about the stand of a report at one moment. Every text is in the language of the moment. */
export type EnvironmentFacts = {
	/** Rows of the stand card, such as the build. */
	facts: { label: string; value: string; badge?: string }[]
	sections: EnvironmentSection[]
	/** Lines of the preconditions in the bug draft and the test cases. */
	preconditions: string[]
	/** Who acts in the report, for the business case. */
	actor?: string
	/** Values that the comparison of two reports diffs. */
	values: Record<string, unknown>
	links: Link[]
	/** Links of one request; `{id}` in the URL stands for its trace ID. */
	traceLinks: Link[]
}

export type Moment = {
	/** Epoch milliseconds; the whole report when absent. */
	until?: number
	/** Report index of a tab; every tab when absent. */
	tab?: number
	locale: string
}

/** How a plugin reads a report: it asks for the parts that it needs instead of holding the whole report. */
export type ReportReader = {
	meta: ReportMeta
	/** The latest value of every snapshot key as `plugin/key`. */
	snapshots(
		moment?: Pick<Moment, "until" | "tab">,
	): Promise<Record<string, unknown>>
	events<Kind extends ReportEvent["kind"]>(
		kind: Kind,
	): Promise<Extract<ReportEvent, { kind: Kind }>[]>
	/** Distinct matches of `pattern`, which has the `g` flag, in the URLs and text bodies of the requests, the first `limit`. */
	matches(pattern: RegExp, limit: number): Promise<string[]>
	/** The identifiers that the plugins name, see `IdentifierPattern`. */
	identifiers(): Promise<Identifier[]>
}

/** A tab of the inspector that a plugin draws itself, in its own document. */
export type PluginTab = {
	title: string
	/** Called at every moment that the viewer shows; `root` keeps what the earlier call put there. */
	render(
		root: HTMLElement,
		report: ReportReader,
		moment: Moment,
	): void | Promise<void>
}

/**
 * Data fields are read wherever the plugin list is, the background included. `record` runs in the page before any
 * page script and sets traps for globals that the page creates later; a plugin that never emits or snapshots counts
 * as not detected.
 */
export type Plugin = {
	name: string
	version: string
	/** Sites of the product besides the site of the page: its API, CDN and widgets. */
	firstParty?: string[]
	identifiers?: IdentifierPattern[]
	cookies?: CookieRoles
	/** Sentry hosts of the product with their organization slug, which an issue URL needs. */
	sentry?: { host: string; organization: string }[]
	record?(context: PluginContext, page: Window): void
	/** Runs in the viewer, and in the background when a report is saved. */
	environment?(
		report: ReportReader,
		moment: Moment,
	): Partial<EnvironmentFacts> | Promise<Partial<EnvironmentFacts>>
	tab?: PluginTab
}

/** Page API for applications without a hook that a plugin can use, for example MobX in a production build. */
export type RecorderBridge = {
	emit(plugin: string, type: string, data: unknown): void
	snapshot(plugin: string, key: string, value: unknown): void
}

export const BRIDGE_GLOBAL = "__QA_REC__"
