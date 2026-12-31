import { useMemo, useState } from "react"
import { FormattedMessage, useIntl } from "react-intl"
import type {
	ConsoleEvent,
	ConsoleLevel,
	IssueEvent,
	NavigationEvent,
	ReportEvent,
} from "../../shared/report.ts"
import { looseIssues } from "../../shared/request-issues.ts"
import {
	type SentryEvent,
	sentryEvents,
	sentryEventsOfErrors,
} from "../../shared/sentry.ts"
import { tabBadge } from "../../shared/tabs.ts"
import type { MessageId } from "../i18n/messages.ts"
import { Menu } from "../menu.tsx"
import type { PanelProps } from "./panel-props.ts"
import { SentryLink } from "./sentry-link.tsx"
import { TimedList } from "./timed-list.tsx"

/** Browser CSP messages list every allowed host in one line; the row shows the start, the details show all. */
const PREVIEW_CHARS = 240

const LEVELS: (ConsoleLevel | "all")[] = [
	"all",
	"error",
	"warn",
	"info",
	"log",
	"debug",
]

const LEVEL_NAMES: Record<ConsoleLevel | "all", MessageId> = {
	all: "console.level.all",
	error: "console.level.error",
	warn: "console.level.warn",
	info: "console.level.info",
	log: "console.level.log",
	debug: "console.level.debug",
}

type Row = ConsoleEvent | NavigationEvent | IssueEvent

export function ConsolePanel({
	report,
	currentTime,
	onSeek,
	origin,
}: PanelProps) {
	const intl = useIntl()
	const [level, setLevel] = useState<ConsoleLevel | "all">("all")
	const [query, setQuery] = useState("")
	const [showNavigations, setShowNavigations] = useState(true)
	const [showIssues, setShowIssues] = useState(true)
	// An issue about a request shows on that request in Network.
	const issues = useMemo(
		() => new Set(looseIssues([...(report.context ?? []), ...report.events])),
		[report],
	)
	const sentry = useMemo(
		() => sentryEventsOfErrors(report, sentryEvents(report)),
		[report],
	)
	const matches = (event: ReportEvent): event is Row => {
		if (event.kind === "navigation") return showNavigations
		if (event.kind === "issue")
			return (
				showIssues &&
				issues.has(event) &&
				event.code.toLowerCase().includes(query.toLowerCase())
			)
		if (event.kind !== "console") return false

		return (
			(level === "all" || event.level === level) &&
			event.text.toLowerCase().includes(query.toLowerCase())
		)
	}
	const rows = report.events.filter(matches)
	const context = report.context?.filter(matches)

	return (
		<div className="panel">
			<div className="toolbar">
				<input
					type="search"
					placeholder={intl.formatMessage({ id: "console.filter" })}
					aria-label={intl.formatMessage({ id: "console.filter" })}
					value={query}
					onChange={(event) => setQuery(event.target.value)}
				/>
				<select
					value={level}
					onChange={(event) =>
						setLevel(event.target.value as ConsoleLevel | "all")
					}
					aria-label={intl.formatMessage({ id: "console.level" })}
				>
					{LEVELS.map((option) => (
						<option key={option} value={option}>
							{intl.formatMessage({ id: LEVEL_NAMES[option] })}
						</option>
					))}
				</select>
				<Menu
					label={intl.formatMessage({ id: "console.show" })}
					align="right"
					items={[
						{
							label: intl.formatMessage({ id: "console.navigations" }),
							hint: intl.formatMessage({ id: "console.navigationsHint" }),
							checked: showNavigations,
							onToggle: () => setShowNavigations(!showNavigations),
						},
						{
							label: intl.formatMessage({ id: "console.issues" }),
							hint: intl.formatMessage({ id: "console.issuesHint" }),
							checked: showIssues,
							onToggle: () => setShowIssues(!showIssues),
						},
					]}
				/>
			</div>
			<TimedList
				items={rows}
				context={context}
				isError={(row) => row.kind === "console" && row.level === "error"}
				timeOf={(row) => row.t}
				keyOf={(row, index) => `${row.t}-${index}`}
				startedAt={origin}
				badge={tabBadge(report)}
				currentTime={currentTime}
				onSeek={onSeek}
				rowClass={(row) => {
					if (row.kind === "console") return `level-${row.level}`

					return row.kind === "issue" ? "level-warn" : "navigation"
				}}
				render={(row) => (
					<ConsoleRow
						row={row}
						sentry={row.kind === "console" ? sentry.get(row) : undefined}
					/>
				)}
			/>
		</div>
	)
}

function ConsoleRow({
	row,
	sentry,
}: {
	row: Row
	/** The Sentry event that the page sent for this error. */
	sentry: SentryEvent | undefined
}) {
	const intl = useIntl()
	if (row.kind === "issue")
		return (
			<details>
				<summary className="mono">
					<span className="badge">
						<FormattedMessage id="console.issueBadge" />
					</span>{" "}
					{row.code}
				</summary>
				<pre>{JSON.stringify(row.details, null, 2)}</pre>
			</details>
		)
	if (row.kind === "navigation")
		return (
			<span>
				<FormattedMessage id="step.navigated" />{" "}
				<span className="mono">{row.url}</span>
				{row.cause !== "load" && (
					<span className="muted">
						{" "}
						<FormattedMessage
							id="console.inPage"
							values={{ cause: row.cause }}
						/>
					</span>
				)}
			</span>
		)

	return (
		<details>
			<summary className="mono">
				{row.source !== "console" && (
					<span className="badge">{row.source}</span>
				)}{" "}
				{sentry && (
					<span
						className="badge"
						title={intl.formatMessage({ id: "console.sentHint" })}
					>
						sentry
					</span>
				)}{" "}
				{preview(row.text)}
			</summary>
			<pre>{[row.text, row.stack, row.url].filter(Boolean).join("\n")}</pre>
			{sentry && <SentryLink event={sentry} />}
		</details>
	)
}

function preview(text: string) {
	const firstLine = text.split("\n")[0] ?? ""

	return firstLine.length > PREVIEW_CHARS
		? `${firstLine.slice(0, PREVIEW_CHARS)}…`
		: firstLine
}
