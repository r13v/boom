import { Fragment, type ReactNode, useMemo } from "react"
import { FormattedMessage, type IntlShape, useIntl } from "react-intl"
import {
	type MetricName,
	metricSamples,
	metricSeries,
} from "../../shared/metrics.ts"
import {
	type BufferEvictionEvent,
	LONG_FRAME_BLOCKING_MS,
	type LongFrameEvent,
	type NavigationEvent,
	type PluginErrorEvent,
	type RecorderLoadEvent,
	type Report,
	type ScreenshotEvent,
} from "../../shared/report.ts"
import { SIGNAL_THRESHOLDS, signalsOf } from "../../shared/signals.ts"
import { reportTabs, tabBadge } from "../../shared/tabs.ts"
import type { MessageId } from "../i18n/messages.ts"
import { type Chapter, chaptersOf } from "../lib/chapters.ts"
import { formatOffset } from "../lib/format.ts"
import { type PageLoad, pageLoads, vitalsOf } from "../lib/vitals.ts"
import { formatMetric, METRICS } from "../performance-lane.tsx"
import { LongFrames } from "./long-frames.tsx"
import type { PanelProps } from "./panel-props.ts"
import { TimedList } from "./timed-list.tsx"
import { VitalsLine } from "./vitals-line.tsx"

export function InfoPanel({
	report,
	tab,
	currentTime,
	onSeek,
	origin,
	onHighlight,
	onOpenEvent,
	mediaUrl,
	onOpenScreenshot,
}: PanelProps) {
	const intl = useIntl()
	const { meta } = report
	const signals = useMemo(() => signalsOf(report, intl), [report, intl])
	const chapters = useMemo(
		() => chaptersOf(report, signals, intl),
		[report, signals, intl],
	)
	const visits = report.events.filter(
		(event): event is NavigationEvent => event.kind === "navigation",
	)
	// A load whose vitals the recording missed (armed after it, no paint since) has nothing to show.
	const loads = useMemo(
		() =>
			pageLoads(report.events).filter(
				(load) => vitalsOf(load.events).length > 0,
			),
		[report],
	)
	const screenshots = report.events.filter(
		(event): event is ScreenshotEvent => event.kind === "screenshot",
	)
	const longFrames = report.events.filter(
		(event): event is LongFrameEvent =>
			event.kind === "performance" && event.type === "long-frame",
	)
	const pluginErrors = report.events.filter(
		(event): event is PluginErrorEvent => event.kind === "plugin-error",
	)
	const activePlugins = new Set(
		report.events.flatMap((event) =>
			event.kind === "plugin" || event.kind === "snapshot"
				? [event.plugin]
				: [],
		),
	)

	return (
		<div className="panel">
			{chapters.length > 0 && (
				<Section title="info.chapters" hint="info.chaptersHint">
					<TimedList
						items={chapters}
						timeOf={(chapter) => chapter.start}
						keyOf={(chapter, index) => `${chapter.start}-${index}`}
						startedAt={origin}
						currentTime={currentTime}
						onSeek={onSeek}
						render={(chapter) => (
							<span>
								{chapter.title}{" "}
								<span className="muted">{chapterCounts(chapter, intl)}</span>
							</span>
						)}
					/>
				</Section>
			)}
			{signals.length > 0 && (
				<Section
					title="info.signals"
					hint="info.signalsHint"
					hintValues={{
						clicks: SIGNAL_THRESHOLDS.rageClicks,
						window: SIGNAL_THRESHOLDS.rageWindowMs,
						dead: SIGNAL_THRESHOLDS.deadClickMs,
						slow: SIGNAL_THRESHOLDS.slowRequestMs,
						heavy: SIGNAL_THRESHOLDS.heavyAnswerBytes / 1024,
						blocking: LONG_FRAME_BLOCKING_MS,
					}}
				>
					<TimedList
						items={signals}
						timeOf={(signal) => signal.t}
						keyOf={(signal, index) => `${signal.t}-${signal.kind}-${index}`}
						startedAt={origin}
						currentTime={currentTime}
						onSeek={onSeek}
						render={(signal) => <span>{signal.label}</span>}
					/>
				</Section>
			)}
			{screenshots.length > 0 && (
				<Section title="info.screenshots" hint="info.screenshotsHint">
					<div className="screenshot-strip">
						{screenshots.map((screenshot) => (
							<button
								type="button"
								key={screenshot.media.id}
								className="screenshot-thumb"
								onClick={() => onOpenScreenshot?.(screenshot)}
							>
								<img
									src={mediaUrl?.(screenshot.media)}
									alt={intl.formatMessage(
										{ id: "screenshot.at" },
										{ time: formatOffset(screenshot.t - origin) },
									)}
								/>
								{tabBadge(report)(screenshot)}{" "}
								{formatOffset(screenshot.t - origin)} · {screenshot.trigger}
							</button>
						))}
					</div>
				</Section>
			)}
			{loads.length > 0 && (
				<Section title="info.pageLoads" hint="info.pageLoadsHint">
					<TimedList
						items={loads}
						timeOf={(load) => load.page}
						keyOf={(load) => `${load.tab}-${load.page}`}
						startedAt={origin}
						badge={({ events: [first] }) => first && tabBadge(report)(first)}
						currentTime={currentTime}
						onSeek={onSeek}
						render={(load) => (
							<span>
								<span className="mono">{loadTitle(load, report)}</span>
								<VitalsLine
									report={report}
									events={load.events}
									onSeek={onSeek}
									onHighlight={onHighlight}
									onOpenEvent={onOpenEvent}
								/>
							</span>
						)}
					/>
				</Section>
			)}
			{longFrames.length > 0 && (
				<Section
					title="info.longFrames"
					hint="info.longFramesHint"
					hintValues={{ blocking: LONG_FRAME_BLOCKING_MS }}
				>
					<LongFrames
						report={report}
						frames={longFrames}
						currentTime={currentTime}
						onSeek={onSeek}
						origin={origin}
					/>
				</Section>
			)}
			{pluginErrors.length > 0 && (
				<Section title="info.pluginErrors">
					<ul className="plain">
						{pluginErrors.map((error) => (
							<li
								key={`${error.plugin}-${error.t}-${error.message}`}
								className="mono"
							>
								{error.plugin} ({error.phase}): {error.message}
							</li>
						))}
					</ul>
				</Section>
			)}
			<Section title="info.details" closed>
				<dl className="facts card">
					<dt>
						<FormattedMessage id="info.saved" />
					</dt>
					<dd>
						{intl.formatDate(meta.createdAt, {
							dateStyle: "medium",
							timeStyle: "medium",
						})}
					</dd>
					<dt>
						<FormattedMessage id="info.mode" />
					</dt>
					<dd>
						<FormattedMessage
							id={
								meta.mode === "instant-replay"
									? "app.mode.instantReplay"
									: "app.mode.recording"
							}
						/>
					</dd>
					<dt>URL</dt>
					<dd className="mono">{meta.url}</dd>
					<dt>
						<FormattedMessage id="info.browser" />
					</dt>
					<dd className="mono">{meta.userAgent}</dd>
					<dt>
						<FormattedMessage id="info.window" />
					</dt>
					<dd>
						{meta.viewport.width}×{meta.viewport.height}
					</dd>
					<dt>
						<FormattedMessage id="info.language" />
					</dt>
					<dd>{meta.language}</dd>
					<dt>
						<FormattedMessage id="info.plugins" />
					</dt>
					<dd>
						{[...activePlugins].join(", ") ||
							intl.formatMessage({ id: "info.none" })}
					</dd>
					<dt>boom</dt>
					<dd>{meta.extensionVersion}</dd>
				</dl>
				{report.tabs && (
					<ul className="plain card">
						{report.tabs
							.map((info, id) => ({ ...info, id }))
							.map((info) => (
								<li key={info.id}>
									<i className="tab-index">{info.id + 1}</i>
									<strong>
										{info.title || intl.formatMessage({ id: "info.untitled" })}
									</strong>
									<span className="mono muted">{info.url}</span>
									{info.openedBy !== undefined && (
										<span className="muted">
											{" "}
											·{" "}
											<FormattedMessage
												id="info.openedFrom"
												values={{ tab: info.openedBy + 1 }}
											/>
										</span>
									)}
									{info.closed && (
										<span className="muted">
											{" "}
											· <FormattedMessage id="info.closed" />
										</span>
									)}
									{info.id === meta.savedTab && (
										<span className="muted">
											{" "}
											· <FormattedMessage id="info.savedHere" />
										</span>
									)}
								</li>
							))}
					</ul>
				)}
			</Section>
			<MetricsSummary report={report} tab={tab} />
			<RecordingState report={report} origin={origin} />
			<Section title="info.visited" closed>
				<TimedList
					items={visits}
					timeOf={(visit) => visit.t}
					keyOf={(visit, index) => `${visit.t}-${index}`}
					startedAt={origin}
					currentTime={currentTime}
					onSeek={onSeek}
					badge={tabBadge(report)}
					render={(visit) => <span className="mono">{visit.url}</span>}
				/>
			</Section>
		</div>
	)
}

/** A titled part of the panel; the details that only some readers need start closed. */
function Section({
	title,
	hint,
	hintValues,
	closed = false,
	children,
}: {
	title: MessageId
	/** What the section shows and how to use it, in the tooltip of its title. */
	hint?: MessageId
	hintValues?: Record<string, number>
	closed?: boolean
	children: ReactNode
}) {
	const intl = useIntl()

	return (
		<details className="section" open={!closed}>
			<summary className="section-title">
				<h3 title={hint && intl.formatMessage({ id: hint }, hintValues)}>
					<FormattedMessage id={title} />
				</h3>
			</summary>
			{children}
		</details>
	)
}

const SUMMARY: MetricName[] = ["heap", "nodes", "cpu"]

/** `3 steps · 1 error`: what happened in a chapter, without the zero counts. */
function chapterCounts(chapter: Chapter, intl: IntlShape) {
	const counts: [number, MessageId][] = [
		[chapter.actions, "info.steps"],
		[chapter.failures, "info.failedRequests"],
		[chapter.errors, "info.errors"],
		[chapter.signals, "info.signalCount"],
	]

	return counts
		.filter(([count]) => count > 0)
		.map(([count, id]) => intl.formatMessage({ id }, { count }))
		.join(" · ")
}

/** Minimum, maximum and growth over the window of the tab on the stage: the numbers of one report, not a benchmark. */
function MetricsSummary({ report, tab }: Pick<PanelProps, "report" | "tab">) {
	const intl = useIntl()
	const samples = metricSamples(report.events, tab)
	if (samples.length < 2) return null

	return (
		<Section title="info.performance" hint="info.performanceHint" closed>
			<dl className="facts card">
				{SUMMARY.map((metric) => {
					const values = metricSeries(samples, metric).map(
						(point) => point.value,
					)
					const first = values[0] ?? 0
					const last = values.at(-1) ?? 0
					const growth =
						metric === "cpu" ? "" : `, ${signed(metric, last - first, intl)}`

					return (
						<Fragment key={metric}>
							<dt>
								<FormattedMessage id={METRICS[metric]} />
							</dt>
							<dd>
								{formatMetric(metric, Math.min(...values), intl)} –{" "}
								{formatMetric(metric, Math.max(...values), intl)}
								{growth}
							</dd>
						</Fragment>
					)
				})}
			</dl>
		</Section>
	)
}

function signed(metric: MetricName, change: number, intl: IntlShape) {
	return intl.formatMessage(
		{ id: "info.overWindow" },
		{
			change: `${change >= 0 ? "+" : "−"}${formatMetric(metric, Math.abs(change), intl)}`,
		},
	)
}

/** The path of the loaded page; a load without its navigation timing yet is named by its tab. */
function loadTitle(load: PageLoad, report: Report) {
	const timing = load.events.find((event) => event.type === "navigation-timing")
	const url =
		timing?.type === "navigation-timing"
			? timing.url
			: (reportTabs(report)[load.tab]?.url ?? "")

	return URL.canParse(url) ? new URL(url).pathname : url
}

/**
 * What the recording cost the page and what boom gave up: a degraded replay is coarser from its moment, an evicted
 * buffer starts later than the window. A developer knows which data to trust.
 */
function RecordingState({
	report,
	origin,
}: Pick<PanelProps, "report" | "origin">) {
	const costs = report.events.filter(
		(event): event is RecorderLoadEvent =>
			event.kind === "performance" && event.type === "recorder-load",
	)
	const evictions = report.events.filter(
		(event): event is BufferEvictionEvent =>
			event.kind === "performance" && event.type === "buffer-evicted",
	)
	const intl = useIntl()
	if (costs.length === 0 && evictions.length === 0) return null

	const degraded = costs.find((event) => event.level === "degraded")
	const heavy = costs.some((event) => event.level !== "normal")
	const machine = costs.findLast((event) => event.cores || event.memory)
	const lastEviction = evictions.at(-1)

	return (
		<Section title="info.recording" hint="info.recordingHint" closed>
			<dl className="facts card">
				<dt>
					<FormattedMessage id="info.fullSnapshot" />
				</dt>
				<dd>
					<FormattedMessage
						id="info.upTo"
						values={{
							ms: Math.max(0, ...costs.map((event) => event.snapshotMs)),
						}}
					/>
					{heavy && (
						<span className="badge">
							<FormattedMessage id="info.heavy" />
						</span>
					)}
				</dd>
				<dt>
					<FormattedMessage id="info.batch" />
				</dt>
				<dd>
					<FormattedMessage
						id="info.upTo"
						values={{ ms: Math.max(0, ...costs.map((event) => event.flushMs)) }}
					/>
				</dd>
				{degraded && (
					<>
						<dt>
							<FormattedMessage id="info.degraded" />
						</dt>
						<dd className="warning">
							<FormattedMessage
								id="info.degradedFrom"
								values={{ time: formatOffset(degraded.t - origin) }}
							/>
						</dd>
					</>
				)}
				{lastEviction && (
					<>
						<dt>
							<FormattedMessage id="info.buffer" />
						</dt>
						<dd className="warning">
							<FormattedMessage
								id="info.bufferFull"
								values={{ time: formatOffset(lastEviction.keptFrom - origin) }}
							/>
						</dd>
					</>
				)}
				{machine && (
					<>
						<dt>
							<FormattedMessage id="info.machine" />
						</dt>
						<dd>
							{[
								machine.cores &&
									intl.formatMessage(
										{ id: "info.cores" },
										{ count: machine.cores },
									),
								machine.memory &&
									intl.formatMessage(
										{ id: "info.memory" },
										{ value: machine.memory },
									),
							]
								.filter(Boolean)
								.join(", ")}
						</dd>
					</>
				)}
			</dl>
		</Section>
	)
}
