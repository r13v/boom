import { FormattedMessage, type IntlShape, useIntl } from "react-intl"
import { environmentFacts } from "../../shared/environment.ts"
import { playwrightTest } from "../../shared/playwright-test.ts"
import type {
	ActionEvent,
	NavigationEvent,
	Report,
	ReportEvent,
	TabEvent,
} from "../../shared/report.ts"
import { tabBadge, tabName } from "../../shared/tabs.ts"
import {
	businessCase,
	cssLocator,
	qaseMarkdown,
} from "../../shared/test-case.ts"
import { useComments } from "../comments/comments-context.tsx"
import { DownloadIcon, SparklesIcon } from "../icons.tsx"
import { englishIntl, useRewrite } from "../instructions.tsx"
import { saveFile } from "../lib/format.ts"
import { toHar } from "../lib/har.ts"
import { ACTION_VERBS, TAB_VERBS } from "../lib/steps.ts"
import { Menu } from "../menu.tsx"
import type { PanelProps } from "./panel-props.ts"
import { TimedList } from "./timed-list.tsx"

type Row = ActionEvent | NavigationEvent | TabEvent

/** Steps in words: the element text or label and its React component; the selector follows, muted. */
export function ActionsPanel({
	report,
	currentTime,
	onSeek,
	origin,
}: PanelProps) {
	const isRow = (event: ReportEvent): event is Row =>
		event.kind === "action" ||
		event.kind === "navigation" ||
		event.kind === "tab"
	const rows = report.events.filter(isRow)

	return (
		<div className="panel">
			<ExportBar report={report} />
			<TimedList
				items={rows}
				context={report.context?.filter(isRow)}
				timeOf={(row) => row.t}
				keyOf={(row, index) => `${row.t}-${index}`}
				startedAt={origin}
				badge={tabBadge(report)}
				currentTime={currentTime}
				onSeek={onSeek}
				rowClass={(row) => (row.kind === "action" ? "" : "navigation")}
				render={(row) => <RowText report={report} row={row} />}
			/>
		</div>
	)
}

function RowText({ report, row }: { report: PanelProps["report"]; row: Row }) {
	const intl = useIntl()
	if (row.kind === "tab")
		return (
			<span>
				<FormattedMessage
					id={TAB_VERBS[row.action]}
					values={{ tab: tabName(report, row.tab, intl) }}
				/>
			</span>
		)
	if (row.kind === "navigation")
		return (
			<span>
				<FormattedMessage id="step.navigated" />{" "}
				<span className="mono">{row.url}</span>
			</span>
		)

	return (
		<span>
			<FormattedMessage id={ACTION_VERBS[row.type]} />{" "}
			{row.role && <span className="muted">{row.role}</span>} «{row.label}»
			{row.value !== undefined && (
				<>
					{" "}
					→ <span className="mono">«{row.value}»</span>
				</>
			)}
			{row.component && <span className="badge">{row.component}</span>}
			<span className="muted mono selector">{cssLocator(row)}</span>
		</span>
	)
}

/** Exports of the steps: a test case for the team test generators and a runnable Playwright test. */
function ExportBar({ report }: { report: Report }) {
	const intl = useIntl()
	const base = fileBase(report)
	const instructions = useComments()?.editor?.instructions
	const rewriter = useRewrite(instructions)
	const saved = instructions?.saved ?? {}

	const factsIn = (language: IntlShape) =>
		environmentFacts(report, { locale: language.locale })

	const download = async (build: typeof qaseMarkdown, fileName: string) => {
		saveFile(
			fileName,
			build(report, intl, await factsIn(intl)),
			"text/markdown",
		)
	}

	const downloadInstructed = async (
		document: "testCase" | "businessCase",
		build: typeof qaseMarkdown,
		fileName: string,
	) => {
		const english = build(report, englishIntl, await factsIn(englishIntl))
		const text = await rewriter.run(document, english)
		if (text !== undefined) saveFile(fileName, text, "text/markdown")
	}

	const downloadTest = (replayAnswers: boolean) => {
		saveFile(
			`${base}.spec.ts`,
			playwrightTest(report, intl, { replayAnswers }),
			"text/plain",
		)
		if (replayAnswers)
			saveFile(
				"boom.har",
				JSON.stringify(toHar(report), null, 2),
				"application/json",
			)
	}

	return (
		<div className="toolbar">
			<Menu
				label={intl.formatMessage({ id: "export.label" })}
				icon={<DownloadIcon />}
				align="left"
				className="btn"
				items={[
					{
						label: intl.formatMessage({ id: "export.testCase" }),
						hint: intl.formatMessage({ id: "export.testCaseHint" }),
						onSelect: () => void download(qaseMarkdown, `${base}-case.md`),
					},
					{
						label: intl.formatMessage({ id: "export.businessCase" }),
						hint: intl.formatMessage({ id: "export.businessCaseHint" }),
						onSelect: () =>
							void download(businessCase, `${base}-business-case.md`),
					},
					...(saved.testCase
						? [
								{
									label: intl.formatMessage({
										id: "export.testCaseInstructed",
									}),
									hint: intl.formatMessage({ id: "export.instructedHint" }),
									icon: <SparklesIcon />,
									onSelect: () =>
										void downloadInstructed(
											"testCase",
											qaseMarkdown,
											`${base}-case.md`,
										),
								},
							]
						: []),
					...(saved.businessCase
						? [
								{
									label: intl.formatMessage({
										id: "export.businessCaseInstructed",
									}),
									hint: intl.formatMessage({ id: "export.instructedHint" }),
									icon: <SparklesIcon />,
									onSelect: () =>
										void downloadInstructed(
											"businessCase",
											businessCase,
											`${base}-business-case.md`,
										),
								},
							]
						: []),
					{
						label: intl.formatMessage({ id: "export.playwright" }),
						hint: intl.formatMessage({ id: "export.playwrightHint" }),
						onSelect: () => downloadTest(false),
					},
					{
						label: intl.formatMessage({ id: "export.playwrightHar" }),
						hint: intl.formatMessage({ id: "export.playwrightHarHint" }),
						onSelect: () => downloadTest(true),
					},
				]}
			/>
			{rewriter.status && (
				<p className="toast" role="status">
					{rewriter.status}
				</p>
			)}
		</div>
	)
}

function fileBase(report: Report) {
	const { url, createdAt } = report.meta
	const host = URL.canParse(url) ? new URL(url).hostname : "page"

	return `boom-${host}-${createdAt}`
}
