import {
	type KeyboardEvent as ReactKeyboardEvent,
	useEffect,
	useMemo,
	useRef,
	useState,
} from "react"
import { FormattedMessage, type IntlShape, useIntl } from "react-intl"
import type { Report, ReportEvent } from "../shared/report.ts"
import type { MessageId } from "./i18n/messages.ts"
import { SearchIcon } from "./icons.tsx"
import { formatOffset } from "./lib/format.ts"
import {
	type SearchOptions,
	type SearchResult,
	type SearchSource,
	searchEntries,
	searchReport,
	type WordIndex,
	wordIndex,
} from "./lib/search.ts"
import { ACTION_VERBS } from "./lib/steps.ts"

type Props = {
	report: Report
	origin: number
	onOpen: (result: {
		t: number
		source: SearchSource
		event?: ReportEvent
	}) => void
}

/** One search over bodies, headers, console, actions, state, comments and the text that the page showed. `/` or ⌘K opens it. */
export function SearchBox({ report, origin, onOpen }: Props) {
	const intl = useIntl()
	const [query, setQuery] = useState("")
	const [options, setOptions] = useState<SearchOptions>({
		caseSensitive: false,
		regex: false,
	})
	const [open, setOpen] = useState(false)
	const [active, setActive] = useState(0)
	const input = useRef<HTMLInputElement>(null)
	const box = useRef<HTMLDivElement>(null)
	// Built on the first search, not on load: a report with megabytes of bodies still opens fast.
	const searching = query !== ""
	const entries = useMemo(
		() => (searching ? searchEntries(report) : []),
		[report, searching],
	)
	const [words, setWords] = useState<WordIndex>()
	useEffect(() => {
		let current = true
		setWords(undefined)
		if (entries.length > 0)
			void wordIndex(entries).then((index) => current && setWords(index))

		return () => {
			current = false
		}
	}, [entries])
	const { results, counts, total } = useMemo(
		() => searchReport({ entries, words }, query, options),
		[entries, words, query, options],
	)
	const indexing = !words && !options.caseSensitive && !options.regex
	const sources = SOURCES.filter((source) => counts[source])

	// A new query or filter starts from the best result.
	const change = (next: { query?: string; options?: SearchOptions }) => {
		if (next.query !== undefined) setQuery(next.query)
		if (next.options) setOptions(next.options)
		setActive(0)
	}

	useEffect(() => {
		const onKey = (event: KeyboardEvent) => {
			const typing =
				event.target instanceof HTMLElement &&
				event.target.closest("input,textarea,[contenteditable]")
			const shortcut =
				(event.key === "k" && (event.metaKey || event.ctrlKey)) ||
				(event.key === "/" && !typing)
			if (shortcut) {
				event.preventDefault()
				input.current?.focus()
				setOpen(true)
			}
			if (event.key === "Escape") setOpen(false)
		}
		const onPointer = (event: PointerEvent) => {
			if (!box.current?.contains(event.target as Node)) setOpen(false)
		}
		window.addEventListener("keydown", onKey)
		window.addEventListener("pointerdown", onPointer)

		return () => {
			window.removeEventListener("keydown", onKey)
			window.removeEventListener("pointerdown", onPointer)
		}
	}, [])

	const choose = (result: SearchResult) => {
		onOpen(result)
		setOpen(false)
	}
	const onInputKey = (event: ReactKeyboardEvent) => {
		const step: Record<string, number | undefined> = {
			ArrowDown: 1,
			ArrowUp: -1,
		}
		const move = step[event.key]
		const result = results[active]
		if (move && results.length > 0) {
			event.preventDefault()
			const next = (active + move + results.length) % results.length
			setOpen(true)
			setActive(next)
			box.current
				?.querySelectorAll(".search-result")
				[next]?.scrollIntoView({ block: "nearest" })
		} else if (event.key === "Enter" && result) {
			event.preventDefault()
			choose(result)
		}
	}

	return (
		<div className="search-box" ref={box}>
			<SearchIcon />
			{!query && <kbd className="search-key">/</kbd>}
			<input
				ref={input}
				type="search"
				placeholder={intl.formatMessage({ id: "search.placeholder" })}
				aria-label={intl.formatMessage({ id: "search.placeholder" })}
				value={query}
				role="combobox"
				aria-expanded={open && query !== ""}
				aria-autocomplete="list"
				onKeyDown={onInputKey}
				onFocus={() => setOpen(true)}
				onChange={(event) => {
					change({ query: event.target.value })
					setOpen(true)
				}}
			/>
			{open && query && (
				<div className="search-results" role="listbox">
					<div className="search-options">
						<button
							type="button"
							aria-pressed={options.caseSensitive}
							className={options.caseSensitive ? "chip active" : "chip"}
							onClick={() =>
								change({
									options: {
										...options,
										caseSensitive: !options.caseSensitive,
									},
								})
							}
							title={intl.formatMessage({ id: "search.matchCase" })}
						>
							Aa
						</button>
						<button
							type="button"
							aria-pressed={options.regex}
							className={options.regex ? "chip active mono" : "chip mono"}
							onClick={() =>
								change({ options: { ...options, regex: !options.regex } })
							}
							title={intl.formatMessage({ id: "search.regex" })}
						>
							.*
						</button>
						<span className="spacer" />
						{indexing && (
							<span className="muted">
								<FormattedMessage id="search.indexing" />
							</span>
						)}
						<span className="muted">
							<FormattedMessage id="search.results" values={{ count: total }} />
						</span>
					</div>
					{sources.length > 1 && (
						<div className="search-sources">
							<SourceChip
								active={!options.source}
								count={total}
								label={intl.formatMessage({ id: "search.all" })}
								onClick={() =>
									change({ options: { ...options, source: undefined } })
								}
							/>
							{sources.map((source) => (
								<SourceChip
									key={source}
									active={options.source === source}
									count={counts[source] ?? 0}
									label={intl.formatMessage({ id: SOURCE_NAMES[source] })}
									onClick={() => change({ options: { ...options, source } })}
								/>
							))}
						</div>
					)}
					{results.map((result, position) => (
						<button
							type="button"
							key={result.id}
							role="option"
							aria-selected={position === active}
							className="search-result"
							onPointerMove={() => setActive(position)}
							onClick={() => choose(result)}
						>
							<span className="muted mono">
								{formatOffset(result.t - origin)}
							</span>
							<span className="badge">
								<FormattedMessage id={SOURCE_NAMES[result.source]} />
							</span>
							{result.tab > 0 && (
								<span className="badge">T{result.tab + 1}</span>
							)}
							<span className="search-title mono">
								{resultTitle(result, intl)}
							</span>
							<span className="search-excerpt mono">
								{result.excerpt.map((part, at) =>
									part.marked ? (
										// biome-ignore lint/suspicious/noArrayIndexKey: the parts of one excerpt never move
										<mark key={at}>{part.text}</mark>
									) : (
										part.text
									),
								)}
							</span>
						</button>
					))}
				</div>
			)}
		</div>
	)
}

function SourceChip(props: {
	active: boolean
	count: number
	label: string
	onClick: () => void
}) {
	return (
		<button
			type="button"
			aria-pressed={props.active}
			className={props.active ? "chip active" : "chip"}
			onClick={props.onClick}
		>
			{props.label} <span className="muted">{props.count}</span>
		</button>
	)
}

const SOURCE_NAMES: Record<SearchSource, MessageId> = {
	Network: "tab.network",
	Console: "tab.console",
	Actions: "tab.actions",
	State: "tab.state",
	Comments: "tab.comments",
	"Page text": "search.pageText",
}

const SOURCES = Object.keys(SOURCE_NAMES) as SearchSource[]

/** The title of a result in the viewer language; request paths, console levels and state keys stay as recorded. */
function resultTitle({ title, source, event }: SearchResult, intl: IntlShape) {
	if (event?.kind === "action")
		return intl.formatMessage({ id: ACTION_VERBS[event.type] })
	if (event?.kind === "navigation")
		return intl.formatMessage({ id: "search.navigation" })
	if (event?.kind === "issue")
		return intl.formatMessage({ id: "console.issueBadge" })
	if (source === "Page text") return intl.formatMessage({ id: "search.page" })
	if (source === "Comments") return intl.formatMessage({ id: "marker.comment" })

	return title
}
