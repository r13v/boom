import { type ReactNode, useEffect, useRef, useState } from "react"
import { FormattedMessage, useIntl } from "react-intl"
import type { ReportEvent } from "../../shared/report.ts"
import { useComments } from "../comments/comments-context.tsx"
import { CommentIcon } from "../icons.tsx"
import { formatOffset } from "../lib/format.ts"

type TimedListProps<Item> = {
	items: Item[]
	timeOf: (item: Item) => number
	keyOf: (item: Item, index: number) => string
	startedAt: number
	currentTime: number
	onSeek: (t: number) => void
	render: (item: Item) => ReactNode
	rowClass?: (item: Item) => string
	onSelect?: (item: Item) => void
	selected?: Item | null
	/** The tab of the row in a report with several tabs, such as `T2`. */
	badge?: (item: Item) => string | undefined
	/** Rows outside the part that QA exported (`Report.context`), already filtered as `items`; hidden until asked. */
	context?: Item[]
	/** A failed request or an error: the button of hidden context rows counts them. */
	isError?: (item: Item) => boolean
}

/** Rows with a replay time; ▶ marks the last row at or before the player time, a click moves the player there. */
export function TimedList<Item>({
	items,
	timeOf,
	keyOf,
	startedAt,
	currentTime,
	onSeek,
	render,
	rowClass,
	onSelect,
	selected,
	badge,
	context = [],
	isError,
}: TimedListProps<Item>) {
	const intl = useIntl()
	const [shown, setShown] = useState({ earlier: false, later: false })
	const earlier = context.filter((item) => timeOf(item) < startedAt)
	const later = context.filter((item) => timeOf(item) >= startedAt)
	const currentIndex = items.findLastIndex(
		(item) => timeOf(item) <= currentTime,
	)
	const currentRow = useRef<HTMLLIElement>(null)

	// biome-ignore lint/correctness/useExhaustiveDependencies: the current row changes with the index, the ref object does not.
	useEffect(() => {
		currentRow.current?.scrollIntoView({ block: "nearest" })
	}, [currentIndex])

	if (items.length === 0 && context.length === 0)
		return (
			<p className="empty">
				<FormattedMessage id="list.empty" />
			</p>
		)

	const row = (item: Item, key: string, outside: boolean, current = false) => (
		<li
			key={key}
			ref={current ? currentRow : undefined}
			className={[
				rowClass?.(item),
				outside && "context",
				current && "current",
				item === selected && "selected",
			]
				.filter(Boolean)
				.join(" ")}
		>
			{outside ? (
				<span
					className="time"
					title={intl.formatMessage({ id: "list.outsideReplay" })}
				>
					{timeOf(item) < startedAt
						? `−${formatOffset(startedAt - timeOf(item))}`
						: formatOffset(timeOf(item) - startedAt)}
				</span>
			) : (
				<button
					type="button"
					className="time"
					onClick={() => onSeek(timeOf(item))}
					title={intl.formatMessage({ id: "comments.seekHere" })}
				>
					{current ? "▶" : ""} {formatOffset(timeOf(item) - startedAt)}
				</button>
			)}
			{badge?.(item) && <span className="badge tab-badge">{badge(item)}</span>}
			{onSelect ? (
				<button
					type="button"
					className="row-body"
					onClick={() => onSelect(item)}
				>
					{render(item)}
				</button>
			) : (
				<div className="row-body">{render(item)}</div>
			)}
			<span className="row-trail">
				<CommentButton item={item} />
			</span>
		</li>
	)

	const toggle = (side: "earlier" | "later", rows: Item[]) => {
		if (rows.length === 0) return null

		const errors = isError ? rows.filter(isError).length : 0

		return (
			<li className="context-toggle">
				<button
					type="button"
					aria-expanded={shown[side]}
					onClick={() =>
						setShown((current) => ({ ...current, [side]: !current[side] }))
					}
				>
					<FormattedMessage
						id={TOGGLE_LABELS[side][shown[side] ? "hide" : "show"]}
						values={{ count: rows.length }}
					/>
					{errors > 0 && (
						<span className="count error">
							<FormattedMessage
								id="list.contextErrors"
								values={{ count: errors }}
							/>
						</span>
					)}
				</button>
			</li>
		)
	}

	return (
		<ul className="timed-list">
			{toggle("earlier", earlier)}
			{shown.earlier &&
				earlier.map((item, index) =>
					row(item, `before-${keyOf(item, index)}`, true),
				)}
			{items.length === 0 && (
				<li className="empty">
					<FormattedMessage id="list.emptyPart" />
				</li>
			)}
			{items.map((item, index) =>
				row(item, keyOf(item, index), false, index === currentIndex),
			)}
			{shown.later &&
				later.map((item, index) =>
					row(item, `after-${keyOf(item, index)}`, true),
				)}
			{toggle("later", later)}
		</ul>
	)
}

const TOGGLE_LABELS = {
	earlier: { show: "list.showEarlier", hide: "list.hideEarlier" },
	later: { show: "list.showLater", hide: "list.hideLater" },
} as const

/** The comment mark of a row: its count in a report; in the editor, also the button that comments on the row. */
function CommentButton({ item }: { item: unknown }) {
	const intl = useIntl()
	const context = useComments()
	const count = context?.countFor(item) ?? 0
	const className = count > 0 ? "comment-count has" : "comment-count"
	if (!context?.startComment)
		return count > 0 ? (
			<span
				className={className}
				title={intl.formatMessage({ id: "list.commentCount" }, { count })}
			>
				<CommentIcon size={12} /> {count}
			</span>
		) : null

	return (
		<button
			type="button"
			className={className}
			title={intl.formatMessage({ id: "list.commentRow" })}
			onClick={() => context.startComment?.(item as ReportEvent)}
		>
			<CommentIcon size={12} />
			{count > 0 && ` ${count}`}
		</button>
	)
}
