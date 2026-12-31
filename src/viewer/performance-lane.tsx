import { useMemo, useState } from "react"
import { FormattedMessage, type IntlShape, useIntl } from "react-intl"
import {
	MAX_SAMPLE_GAP_MS,
	type MetricName,
	type MetricPoint,
	metricSamples,
	metricSeries,
} from "../shared/metrics.ts"
import type { Report } from "../shared/report.ts"
import type { MessageId } from "./i18n/messages.ts"
import { formatBytes } from "./lib/format.ts"

export const METRICS: Record<MetricName, MessageId> = {
	cpu: "metric.cpu",
	heap: "metric.heap",
	nodes: "metric.nodes",
}

/** The viewBox width: the lane maps the range of the player onto it, as the timeline does. */
const WIDTH = 1000
const HEIGHT = 32

type Props = {
	report: Report
	/** The tab on the stage: metrics belong to the renderer of one tab. */
	tab: number
	range: { start: number; total: number }
	/** Absolute player time. */
	t: number
}

/** CDP metrics under the timeline: when a leak, a growing DOM or a busy loop started, and the value at the player time. */
export function PerformanceLane({ report, tab, range, t }: Props) {
	const intl = useIntl()
	const [metric, setMetric] = useState<MetricName>("cpu")
	const samples = useMemo(
		() => metricSamples(report.events, tab),
		[report, tab],
	)
	const points = useMemo(() => metricSeries(samples, metric), [samples, metric])
	if (points.length < 2) return null

	const max =
		metric === "cpu" ? 1 : Math.max(...points.map((point) => point.value), 1)
	const x = (time: number) =>
		((time - range.start) / Math.max(range.total, 1)) * WIDTH
	const y = (value: number) => HEIGHT - (value / max) * HEIGHT
	// One line per run of consecutive samples: nothing was measured in a gap.
	const segments = Object.values(
		Object.groupBy(points, (point) => point.segment),
	).map((segment = []) =>
		segment
			.map((point) => `${x(point.t).toFixed(1)},${y(point.value).toFixed(1)}`)
			.join(" "),
	)
	const now = measuredAt(points, t)

	return (
		<div className="perf-lane">
			<svg
				viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
				preserveAspectRatio="none"
				role="img"
				aria-label={intl.formatMessage(
					{ id: "metric.overTime" },
					{ metric: intl.formatMessage({ id: METRICS[metric] }) },
				)}
			>
				{segments.map((line) => (
					<polyline key={line} points={line} />
				))}
			</svg>
			<div className="perf-lane-foot">
				<fieldset
					className="segmented"
					aria-label={intl.formatMessage({ id: "metric.label" })}
				>
					{(Object.keys(METRICS) as MetricName[]).map((name) => (
						<button
							type="button"
							key={name}
							aria-pressed={metric === name}
							className={metric === name ? "btn active" : "btn"}
							onClick={() => setMetric(name)}
						>
							<FormattedMessage id={METRICS[name]} />
						</button>
					))}
				</fieldset>
				<span className="muted">
					{now ? (
						formatMetric(metric, now.value, intl)
					) : (
						<FormattedMessage id="metric.noSample" />
					)}
				</span>
			</div>
		</div>
	)
}

/** The sample at the player time; in a gap between runs there is none. */
function measuredAt(points: MetricPoint[], t: number) {
	const last = points.findLast((point) => point.t <= t)

	return last && t - last.t <= MAX_SAMPLE_GAP_MS ? last : undefined
}

export function formatMetric(
	metric: MetricName,
	value: number,
	intl: IntlShape,
) {
	if (metric === "cpu")
		return intl.formatMessage(
			{ id: "metric.busy" },
			{ percent: Math.round(value * 100) },
		)
	if (metric === "heap") return formatBytes(value, intl)

	return intl.formatMessage({ id: "metric.nodeCount" }, { count: value })
}
