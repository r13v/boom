import { type IntlShape, useIntl } from "react-intl"
import type { NetworkEvent, Report, VitalEvent } from "../../shared/report.ts"
import { tabOf } from "../../shared/tabs.ts"
import { rating, type Vital, vitalsOf } from "../lib/vitals.ts"
import type { PanelProps } from "./panel-props.ts"

const NAMES: Record<Vital["name"], string> = {
	ttfb: "TTFB",
	fcp: "FCP",
	lcp: "LCP",
	cls: "CLS",
	inp: "INP",
}

type Props = Pick<PanelProps, "onSeek" | "onHighlight" | "onOpenEvent"> & {
	report: Report
	events: VitalEvent[]
}

/**
 * Web vitals of a page load, colored by the thresholds of web.dev. A click moves the player to the moment and
 * outlines the element; TTFB opens the document request.
 */
export function VitalsLine({
	report,
	events,
	onSeek,
	onHighlight,
	onOpenEvent,
}: Props) {
	const intl = useIntl()
	const vitals = vitalsOf(events)
	if (vitals.length === 0) return null

	const open = (vital: Vital) => {
		const { event } = vital
		if (event.type === "navigation-timing") {
			const document = documentRequest(report, event)
			if (document) onOpenEvent?.(document)
			onSeek(event.page + vital.value)
			return
		}

		onSeek(event.t)
		const nodes = nodesOf(event)
		if (nodes.length) onHighlight?.({ tab: tabOf(event), nodes })
	}

	return (
		<span className="vitals">
			{vitals.map((vital) => (
				<button
					type="button"
					key={vital.name}
					className={`vital vital-${rating(vital)}`}
					title={`${NAMES[vital.name]}: ${intl.formatMessage({ id: RATINGS[rating(vital)] })}`}
					onClick={(click) => {
						click.stopPropagation()
						open(vital)
					}}
				>
					{NAMES[vital.name]} {formatVital(vital, intl)}
				</button>
			))}
		</span>
	)
}

const RATINGS = {
	good: "vitals.good",
	"needs-improvement": "vitals.needsImprovement",
	poor: "vitals.poor",
} as const

function formatVital({ name, value }: Vital, intl: IntlShape) {
	if (name === "cls") return value.toFixed(2)

	return value < 1000
		? intl.formatMessage({ id: "unit.ms" }, { value })
		: intl.formatMessage(
				{ id: "unit.seconds" },
				{
					value: intl.formatNumber(value / 1000, {
						minimumFractionDigits: 1,
						maximumFractionDigits: 1,
					}),
				},
			)
}

function nodesOf(event: VitalEvent) {
	if (event.type === "layout-shift")
		return event.sources.flatMap((source) => source.node ?? [])
	if (event.type === "lcp" || event.type === "interaction")
		return event.node === undefined ? [] : [event.node]

	return []
}

/** The document request of the page load: the last one of the tab before the load ended. */
function documentRequest(report: Report, timing: VitalEvent) {
	return report.events.findLast(
		(event): event is NetworkEvent =>
			event.kind === "network" &&
			event.resourceType === "Document" &&
			tabOf(event) === tabOf(timing) &&
			event.t <= timing.t,
	)
}
