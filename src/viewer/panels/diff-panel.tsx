import { useMemo } from "react"
import { FormattedMessage, type IntlShape, useIntl } from "react-intl"
import type { Change } from "../../shared/json-diff.ts"
import type {
	ActionEvent,
	NetworkEvent,
	ReportMeta,
} from "../../shared/report.ts"
import {
	compareReports,
	describeChange,
	differenceText,
	requestKey,
} from "../../shared/report-diff.ts"
import type { MessageId } from "../i18n/messages.ts"
import { CloseIcon } from "../icons.tsx"
import { ACTION_VERBS } from "../lib/steps.ts"
import { useEnvironmentFacts } from "../lib/use-environment-facts.ts"
import type { PanelProps } from "./panel-props.ts"

const MAX_SHOWN = 50

/** What differs between this report (A) and the report that QA chose with "Compare with…" (B). */
export function DiffPanel({
	report,
	compare,
	onSeek,
	onCloseCompare,
}: PanelProps) {
	const intl = useIntl()
	const { values: standA } = useEnvironmentFacts(report)
	const { values: standB } = useEnvironmentFacts(compare)
	const diff = useMemo(
		() =>
			compare
				? compareReports(report, compare, intl, { a: standA, b: standB })
				: undefined,
		[report, compare, intl, standA, standB],
	)
	if (!compare || !diff)
		return (
			<p className="empty">
				<FormattedMessage id="diff.empty" />
			</p>
		)

	const differentSteps = diff.steps.some((row) => !row.a || !row.b)
	const sections = [
		diff.environment.length > 0,
		differentSteps,
		diff.requests.length + diff.onlyA.length + diff.onlyB.length > 0,
		diff.consoleOnlyA.length + diff.consoleOnlyB.length > 0,
		diff.state.length > 0,
	]

	return (
		<div className="panel diff">
			<div className="diff-head card">
				<span className="diff-side">
					<b className="badge">A</b> {nameOf(report.meta, intl)}
				</span>
				<span className="diff-side">
					<b className="badge">B</b> {nameOf(compare.meta, intl)}
				</span>
				<button type="button" className="btn ghost" onClick={onCloseCompare}>
					<CloseIcon />
					<FormattedMessage id="diff.stop" />
				</button>
			</div>
			{diff.summary.length === 0 ? (
				<p className="empty">
					<FormattedMessage id="diff.match" />
				</p>
			) : (
				<>
					<Heading id="diff.causes" />
					<ol className="diff-summary card">
						{diff.summary.slice(0, 30).map((line) => (
							<li key={line} className="mono">
								{line}
							</li>
						))}
					</ol>
				</>
			)}
			{sections[0] && (
				<>
					<Heading id="tab.environment" />
					<Changes changes={diff.environment} />
				</>
			)}
			{sections[1] && (
				<>
					<Heading id="diff.steps" />
					<p className="muted section-note">
						<FormattedMessage id="diff.stepsNote" />
					</p>
					<div className="diff-steps card">
						{diff.steps.map((row, index) => (
							<button
								type="button"
								key={`${row.a?.t ?? "-"}/${row.b?.t ?? "-"}/${row.a?.label ?? row.b?.label}`}
								className={[
									"diff-step",
									!row.a || !row.b ? "unmatched" : "",
									index === diff.divergence ? "divergence" : "",
								].join(" ")}
								onClick={() => row.a && onSeek(row.a.t)}
								disabled={!row.a}
							>
								<span>{stepText(row.a, intl)}</span>
								<span>{stepText(row.b, intl)}</span>
							</button>
						))}
					</div>
				</>
			)}
			{sections[2] && (
				<>
					<Heading id="diff.requests" />
					{diff.requests.map((pair) => (
						<div key={`${pair.key}-${pair.a.t}`} className="card diff-request">
							<button
								type="button"
								className="link-btn mono"
								onClick={() => onSeek(pair.a.t)}
							>
								{pair.key}
							</button>
							{pair.differences.map((difference) => {
								const line = differenceText(difference, intl)

								return (
									<div key={line} className="mono diff-line">
										{line}
									</div>
								)
							})}
							<Changes changes={pair.body} />
						</div>
					))}
					<OnlyIn title="diff.inA" requests={diff.onlyA} />
					<OnlyIn title="diff.inB" requests={diff.onlyB} />
				</>
			)}
			{sections[3] && (
				<>
					<Heading id="diff.console" />
					<ul className="plain card">
						{diff.consoleOnlyA.map((text) => (
							<li key={`a-${text}`} className="mono">
								<b className="badge">A</b> {text}
							</li>
						))}
						{diff.consoleOnlyB.map((text) => (
							<li key={`b-${text}`} className="mono">
								<b className="badge">B</b> {text}
							</li>
						))}
					</ul>
				</>
			)}
			{sections[4] && (
				<>
					<Heading id="diff.state" />
					{diff.state.map(({ key, changes }) => (
						<div key={key} className="card diff-request">
							<b className="mono">{key}</b>
							<Changes changes={changes} />
						</div>
					))}
				</>
			)}
		</div>
	)
}

function Heading({ id }: { id: MessageId }) {
	return (
		<h3>
			<FormattedMessage id={id} />
		</h3>
	)
}

function nameOf(meta: ReportMeta, intl: IntlShape) {
	const host = URL.canParse(meta.url) ? new URL(meta.url).host : meta.url
	const date = intl.formatDate(meta.createdAt, {
		dateStyle: "medium",
		timeStyle: "medium",
	})

	return `${host}, ${intl.formatMessage({ id: "app.saved" }, { date })}`
}

function stepText(action: ActionEvent | undefined, intl: IntlShape) {
	if (!action) return "—"

	return intl.formatMessage(
		{ id: "step.withLabel" },
		{
			verb: intl.formatMessage({ id: ACTION_VERBS[action.type] }),
			label: action.label,
		},
	)
}

function Changes({ changes }: { changes: Change[] }) {
	const intl = useIntl()
	if (changes.length === 0) return null

	return (
		<ul className="plain diff-changes">
			{changes.slice(0, MAX_SHOWN).map((change) => (
				<li
					key={change.path}
					className={`mono diff-line diff-${change.kind}-row`}
				>
					{describeChange(change, intl)}
				</li>
			))}
			{changes.length > MAX_SHOWN && (
				<li className="muted">
					<FormattedMessage
						id="diff.more"
						values={{ count: changes.length - MAX_SHOWN }}
					/>
				</li>
			)}
		</ul>
	)
}

function OnlyIn({
	title,
	requests,
}: {
	title: MessageId
	requests: NetworkEvent[]
}) {
	if (requests.length === 0) return null

	return (
		<>
			<h4 className="diff-subhead">
				<FormattedMessage id={title} />
			</h4>
			<ul className="plain card">
				{requests.map((request) => (
					<li
						key={`${request.requestId}-${request.redirectHop}`}
						className="mono"
					>
						{requestKey(request)} →{" "}
						{request.status ?? request.failed?.errorText ?? "…"}
					</li>
				))}
			</ul>
		</>
	)
}
