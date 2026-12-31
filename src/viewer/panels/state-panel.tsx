import { useMemo, useState } from "react"
import { FormattedMessage, useIntl } from "react-intl"
import { latestSnapshots } from "../../shared/environment.ts"
import type { Change } from "../../shared/json-diff.ts"
import type { PluginEvent } from "../../shared/report.ts"
import { tabBadge } from "../../shared/tabs.ts"
import { type StateChange, stateChanges } from "../lib/state-changes.ts"
import { JsonTree } from "./json-tree.tsx"
import type { PanelProps } from "./panel-props.ts"
import { TimedList } from "./timed-list.tsx"

/** Snapshots that only feed the Environment tab. */
const ENVIRONMENT_KEYS = new Set(["environment/cookies"])

/** Application state at the player time: the latest snapshot of every plugin key, then plugin events such as Redux actions. */
export function StatePanel({
	report,
	tab,
	currentTime,
	onSeek,
	origin,
}: PanelProps) {
	const intl = useIntl()
	const [mode, setMode] = useState<"now" | "changes">("now")
	const snapshots = [
		...latestSnapshots(report, currentTime, tab).entries(),
	].filter(([key]) => !ENVIRONMENT_KEYS.has(key))
	const pluginEvents = report.events.filter(
		(event): event is PluginEvent => event.kind === "plugin",
	)

	const modes = (
		<fieldset
			className="segmented panel-modes"
			aria-label={intl.formatMessage({ id: "state.view" })}
		>
			<button
				type="button"
				aria-pressed={mode === "now"}
				className={mode === "now" ? "btn active" : "btn"}
				onClick={() => setMode("now")}
			>
				<FormattedMessage id="state.now" />
			</button>
			<button
				type="button"
				aria-pressed={mode === "changes"}
				className={mode === "changes" ? "btn active" : "btn"}
				onClick={() => setMode("changes")}
			>
				<FormattedMessage id="state.changes" />
			</button>
		</fieldset>
	)
	if (mode === "changes")
		return (
			<div className="panel">
				{modes}
				<ChangesView
					report={report}
					tab={tab}
					currentTime={currentTime}
					onSeek={onSeek}
					origin={origin}
				/>
			</div>
		)

	return (
		<div className="panel">
			{modes}
			<h3>
				<FormattedMessage id="state.title" />
			</h3>
			{snapshots.length === 0 && (
				<p className="empty">
					<FormattedMessage id="state.noSnapshot" />
				</p>
			)}
			{snapshots.map(([key, snapshot]) => (
				<JsonTree key={key} name={key} value={snapshot.value} />
			))}
			{pluginEvents.length > 0 && (
				<>
					<h3>
						<FormattedMessage id="state.pluginEvents" />
					</h3>
					<TimedList
						items={pluginEvents}
						timeOf={(event) => event.t}
						keyOf={(event, index) => `${event.t}-${index}`}
						startedAt={origin}
						badge={tabBadge(report)}
						currentTime={currentTime}
						onSeek={onSeek}
						render={(event) => (
							<JsonTree
								name={`${event.plugin} ${event.type}`}
								value={event.data}
								depth={1}
							/>
						)}
					/>
				</>
			)}
		</div>
	)
}

/** Every state change as changed paths with old and new values, and the actions that led to it. */
function ChangesView({ report, tab, currentTime, onSeek, origin }: PanelProps) {
	const intl = useIntl()
	const [watch, setWatch] = useState("")
	const all = useMemo(
		() => stateChanges(report, tab, ENVIRONMENT_KEYS),
		[report, tab],
	)
	const changes = watch
		? all
				.map((change) => ({
					...change,
					changes: change.changes.filter((item) => item.path.includes(watch)),
				}))
				.filter((change) => change.changes.length > 0)
		: all

	if (all.length === 0)
		return (
			<p className="empty">
				<FormattedMessage id="state.noChanges" />
			</p>
		)

	return (
		<>
			<div className="toolbar">
				<input
					type="search"
					placeholder={intl.formatMessage({ id: "state.watchPlaceholder" })}
					aria-label={intl.formatMessage({ id: "state.watch" })}
					value={watch}
					onChange={(event) => setWatch(event.target.value)}
				/>
			</div>
			{changes.length === 0 ? (
				<p className="empty">
					<FormattedMessage id="state.neverChanged" />
				</p>
			) : (
				<TimedList
					items={changes}
					timeOf={(change) => change.t}
					keyOf={(change, index) =>
						`${change.plugin}-${change.key}-${change.t}-${index}`
					}
					startedAt={origin}
					currentTime={currentTime}
					onSeek={onSeek}
					render={(change) => <ChangeRow change={change} />}
				/>
			)}
		</>
	)
}

function ChangeRow({ change }: { change: StateChange }) {
	const { actions } = change

	return (
		<span className="state-change">
			<span>
				<b className="mono">
					{change.plugin}/{change.key}
				</b>{" "}
				{actions.length > 0 && (
					<span className="muted">
						{actions.length === 1 ? (
							actions[0]
						) : (
							<FormattedMessage
								id="state.actions"
								values={{ count: actions.length, list: actions.join(", ") }}
							/>
						)}
					</span>
				)}
			</span>
			{change.changes.map((item) => (
				<span key={item.path} className="mono diff-line">
					<span className={`diff-${item.kind}`}>{SIGNS[item.kind]}</span>{" "}
					{item.path}: {describe(item)}
				</span>
			))}
		</span>
	)
}

const SIGNS: Record<Change["kind"], string> = {
	added: "+",
	removed: "−",
	changed: "~",
}

const MAX_VALUE_CHARS = 120

function describe(item: Change) {
	const text = (value: unknown) => {
		const json = JSON.stringify(value) ?? "undefined"

		return json.length > MAX_VALUE_CHARS
			? `${json.slice(0, MAX_VALUE_CHARS)}…`
			: json
	}
	if (item.kind === "added") return text(item.after)
	if (item.kind === "removed") return text(item.before)

	return `${text(item.before)} → ${text(item.after)}`
}
