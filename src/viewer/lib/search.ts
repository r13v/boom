import MiniSearch from "minisearch"
import { base64ToBytes } from "../../shared/base64.ts"
import { RRWEB } from "../../shared/replay-resources.ts"
import type { Body, Report, ReportEvent } from "../../shared/report.ts"
import { tabOf } from "../../shared/tabs.ts"

/** The inspector tab that shows a result. */
export type SearchSource =
	| "Network"
	| "Console"
	| "Actions"
	| "State"
	| "Comments"
	| "Page text"

type Entry = {
	/** The position in the entries of the report: one entry per id, also when the texts are the same. */
	id: number
	source: SearchSource
	t: number
	tab: number
	/** What the result line says before the excerpt: the request path, the action, the snapshot key. */
	title: string
	text: string
	event?: ReportEvent
}

/** The excerpt around the first match; `marked` parts are matches. */
export type SearchResult = Entry & {
	excerpt: { text: string; marked: boolean }[]
}

/** Without case or regex, the search goes by words; with one of them, by the exact text. */
export type SearchOptions = {
	caseSensitive: boolean
	regex: boolean
	source?: SearchSource
}

export type WordIndex = MiniSearch<{ id: number; title: string; text: string }>

/** `words` is missing while `wordIndex` builds it; the search is exact until then. */
export type SearchIndex = { entries: Entry[]; words?: WordIndex }

const MAX_RESULTS = 200
const EXCERPT_CHARS = 40
const TEXTUAL_MIME = /json|text|xml|javascript|html|csv/
/** Punctuation and symbols separate words: `=` and `&` of a query string, `<` of markup. `_` does not: `master_id` is one word. */
const WORD_SEPARATORS = /(?:(?!_)[\n\r\p{Z}\p{P}\p{S}])+/u
const WORD_PART_BOUNDARY = /_+|(?<=\p{Ll})(?=\p{Lu})/u
/** Typos are allowed in words of letters only: a typo in a number or an ID finds another one. */
const TYPO_TOLERANT_WORD = /^\p{L}{4,}$/u
const TYPO_DISTANCE = 0.2
/** One frame of indexing between tasks, so that typing in the search box stays smooth. */
const INDEX_SLICE_MS = 16
/** A request URL, an action or a state key in the title says more than a word deep in a body. */
const TITLE_BOOST = 2

/** Every searchable text of the report with its time; built once, on the first search. */
export function searchEntries(report: Report): Entry[] {
	const entries: Entry[] = []
	const add = (entry: Omit<Entry, "id" | "tab">, event?: ReportEvent) =>
		entries.push({
			...entry,
			id: entries.length,
			tab: event ? tabOf(event) : 0,
		})

	for (const event of report.events) {
		const { t } = event
		if (event.kind === "network") {
			const title = `${event.method} ${event.url}`
			const headers = [
				...event.requestHeaders,
				...(event.responseHeaders ?? []),
			]
				.map((header) => `${header.name}: ${header.value}`)
				.join("\n")
			const bodies = [event.requestBody, event.responseBody]
				.map((body) => bodyText(body, event.mimeType))
				.join("\n")
			add(
				{
					source: "Network",
					t,
					title,
					text: [event.url, headers, bodies].join("\n"),
					event,
				},
				event,
			)
		}
		if (event.kind === "console")
			add(
				{
					source: "Console",
					t,
					title: event.level,
					text: `${event.text}\n${event.stack ?? ""}`,
					event,
				},
				event,
			)
		if (event.kind === "issue")
			add(
				{
					source: "Console",
					t,
					title: "issue",
					text: `${event.code}\n${JSON.stringify(event.details)}`,
					event,
				},
				event,
			)
		if (event.kind === "action")
			add(
				{
					source: "Actions",
					t,
					title: event.type,
					text: `${event.label} ${event.value ?? ""}`,
					event,
				},
				event,
			)
		if (event.kind === "navigation")
			add(
				{ source: "Actions", t, title: "navigation", text: event.url, event },
				event,
			)
		if (event.kind === "plugin")
			add(
				{
					source: "State",
					t,
					title: `${event.plugin} ${event.type}`,
					text: JSON.stringify(event.data) ?? "",
					event,
				},
				event,
			)
		if (event.kind === "snapshot")
			add(
				{
					source: "State",
					t,
					title: `${event.plugin}/${event.key}`,
					text: JSON.stringify(event.value) ?? "",
					event,
				},
				event,
			)
		if (event.kind === "dom")
			for (const text of domTexts(event.event))
				add({ source: "Page text", t, title: "page", text }, event)
	}
	for (const comment of report.comments ?? []) {
		const t =
			comment.target.kind === "report"
				? report.meta.startedAt
				: comment.target.t
		const files = comment.attachments.map((file) => file.name).join(" ")
		add({
			source: "Comments",
			t,
			title: "comment",
			text: `${comment.text} ${files}`,
		})
	}

	return entries
}

/**
 * In slices of time between tasks: a report with megabytes of bodies takes about a second.
 * Not `addAllAsync`: its chunks have a fixed number of entries, and one chunk with large bodies blocks the page for a long time.
 */
export async function wordIndex(entries: Entry[]): Promise<WordIndex> {
	const words: WordIndex = new MiniSearch({
		fields: ["title", "text"],
		tokenize: (text) => text.split(WORD_SEPARATORS),
		processTerm: wordsOf,
	})
	let sliceStart = performance.now()
	for (const { id, title, text } of entries) {
		words.add({ id, title, text })
		if (performance.now() - sliceStart < INDEX_SLICE_MS) continue

		await new Promise((resolve) => setTimeout(resolve))
		sliceStart = performance.now()
	}

	return words
}

/**
 * Results of the first `MAX_RESULTS` matches of `options.source`, and the number of matches of each source.
 * A word search wants every word of the query, as a word or the start of one, and ranks by relevance; an exact search goes in time order.
 */
export function searchReport(
	index: SearchIndex,
	query: string,
	options: SearchOptions,
) {
	const { entries, words } = index
	const exact = options.caseSensitive || options.regex || !words
	const found = exact
		? exactMatches(entries, query, options)
		: wordMatches(entries, words, query)
	const counts: Partial<Record<SearchSource, number>> = {}
	for (const { entry } of found)
		counts[entry.source] = (counts[entry.source] ?? 0) + 1

	const results = found
		.filter(({ entry }) => !options.source || entry.source === options.source)
		.slice(0, MAX_RESULTS)
		.map(({ entry, pattern }) => ({
			...entry,
			excerpt: excerptOf(entry.text, pattern),
		}))

	return { results, counts, total: found.length }
}

type Match = { entry: Entry; pattern: RegExp }

function exactMatches(entries: Entry[], query: string, options: SearchOptions) {
	const pattern = exactPattern(query, options)
	if (!pattern) return []

	return entries
		.filter((entry) => pattern.exec(entry.text)?.[0])
		.map((entry): Match => ({ entry, pattern }))
		.sort((a, b) => a.entry.t - b.entry.t)
}

function exactPattern(query: string, { caseSensitive, regex }: SearchOptions) {
	if (!query) return undefined

	const source = regex ? query : escapeRegExp(query)
	try {
		return new RegExp(source, caseSensitive ? "" : "i")
	} catch {
		return undefined
	}
}

function wordMatches(entries: Entry[], words: WordIndex, query: string) {
	const options = {
		combineWith: "AND",
		prefix: true,
		boost: { title: TITLE_BOOST },
	} as const
	// Typos only when the words as typed find nothing: otherwise `rates` would also find every `dates`.
	const asTyped = words.search(query, options)
	const found =
		asTyped.length > 0
			? asTyped
			: words.search(query, {
					...options,
					fuzzy: (term) => TYPO_TOLERANT_WORD.test(term) && TYPO_DISTANCE,
				})

	return found.map(({ id, terms }): Match => {
		// A part of another found word is shown in that word: `master_id`, not the first `master` before it.
		const whole = terms.filter(
			(term) => !terms.some((other) => other !== term && other.includes(term)),
		)
		const pattern = new RegExp(whole.map(escapeRegExp).join("|"), "i")

		return { entry: entries[id] as Entry, pattern }
	})
}

/** A word in lower case; a camelCase or snake_case word also gives its parts, so `name` finds `supplierName` and `master_id`. */
function wordsOf(term: string) {
	if (!term) return null

	const parts = term.split(WORD_PART_BOUNDARY).filter(Boolean)
	const words = parts.length > 1 ? [term, ...parts] : [term]

	return words.map((word) => word.toLowerCase())
}

/** The text around the first match, with every match in it marked. */
function excerptOf(text: string, pattern: RegExp) {
	const first = pattern.exec(text)
	const start = first?.index ?? 0
	const end = start + (first?.[0].length ?? 0)
	const around = oneLine(
		text.slice(Math.max(start - EXCERPT_CHARS, 0), end + EXCERPT_CHARS),
	)
	const every = new RegExp(pattern.source, `${pattern.flags}g`)
	const excerpt: SearchResult["excerpt"] = []
	let last = 0
	for (const match of around.matchAll(every)) {
		if (!match[0]) continue

		excerpt.push({ text: around.slice(last, match.index), marked: false })
		excerpt.push({ text: match[0], marked: true })
		last = match.index + match[0].length
	}
	excerpt.push({ text: around.slice(last), marked: false })

	return excerpt.filter((part) => part.text)
}

function escapeRegExp(text: string) {
	return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
}

function bodyText(body: Body | undefined, mimeType: string | undefined) {
	if (!body) return ""
	if (!body.base64) return body.data
	if (!TEXTUAL_MIME.test(mimeType ?? "")) return ""

	return new TextDecoder().decode(base64ToBytes(body.data))
}

type SnapshotNode = {
	type?: number
	tagName?: string
	textContent?: string
	childNodes?: SnapshotNode[]
}
/** Their text nodes hold code and CSS, not what the page showed. */
const HIDDEN_TAGS = new Set(["script", "style", "noscript", "template"])

/** Text nodes of an rrweb full snapshot, and text that a mutation adds or changes. */
function domTexts(event: { type: number; data: unknown }): string[] {
	const data = event.data as {
		node?: SnapshotNode
		source?: number
		adds?: { node: SnapshotNode }[]
		texts?: { value: string | null }[]
	}
	if (event.type === RRWEB.fullSnapshot && data.node)
		return [textOf(data.node)].filter(Boolean)
	if (
		event.type !== RRWEB.incrementalSnapshot ||
		data.source !== RRWEB.mutation
	)
		return []

	const added = (data.adds ?? []).map((add) => textOf(add.node))
	const changed = (data.texts ?? []).map((text) => text.value ?? "")

	return [...added, ...changed].filter((text) => text.trim())
}

function textOf(node: SnapshotNode): string {
	if (node.type === RRWEB.textNode) return node.textContent ?? ""
	if (HIDDEN_TAGS.has(node.tagName ?? "")) return ""

	return (node.childNodes ?? []).map(textOf).filter(Boolean).join(" ")
}

function oneLine(text: string) {
	return text.replace(/\s+/g, " ")
}
