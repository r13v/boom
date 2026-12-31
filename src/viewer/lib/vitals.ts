import type { ReportEvent, VitalEvent } from "../../shared/report.ts"
import { tabOf } from "../../shared/tabs.ts"

type VitalName = "ttfb" | "fcp" | "lcp" | "cls" | "inp"

/** Thresholds of web.dev: good up to the first value, poor above the second. */
const VITAL_THRESHOLDS: Record<VitalName, [number, number]> = {
	ttfb: [800, 1800],
	fcp: [1800, 3000],
	lcp: [2500, 4000],
	cls: [0.1, 0.25],
	inp: [200, 500],
}

/** Layout shifts closer than this form one session window of CLS, which lasts at most `CLS_WINDOW_MS`. */
const CLS_GAP_MS = 1000
const CLS_WINDOW_MS = 5000
/** INP leaves out the slowest interaction of every this many, so one outlier of a long session does not decide it. */
const INP_OUTLIER_EVERY = 50

type Of<Type> = Extract<VitalEvent, { type: Type }>

/** A value and the event to show for it: the LCP candidate, the largest shift of the worst window, the INP interaction. */
export type Vital = {
	name: VitalName
	value: number
	event: VitalEvent
}

/** One document load of a tab: its web vitals events share the navigation start. */
export type PageLoad = { tab: number; page: number; events: VitalEvent[] }

export function pageLoads(events: ReportEvent[]): PageLoad[] {
	const loads = new Map<string, PageLoad>()
	for (const event of events) {
		if (event.kind !== "performance" || !("page" in event)) continue

		const key = `${tabOf(event)}:${event.page}`
		const load = loads.get(key) ?? {
			tab: tabOf(event),
			page: event.page,
			events: [],
		}
		load.events.push(event)
		loads.set(key, load)
	}

	return [...loads.values()].sort((a, b) => a.page - b.page)
}

/** The web vitals of one page load, in the order of the page load. */
export function vitalsOf(events: VitalEvent[]): Vital[] {
	const last = <Type extends VitalEvent["type"]>(type: Type) =>
		events.findLast((event): event is Of<Type> => event.type === type)
	const timing = last("navigation-timing")
	const fcp = last("fcp")
	const lcp = last("lcp")
	const vitals: (Vital | undefined)[] = [
		timing && { name: "ttfb", value: timing.ttfb, event: timing },
		fcp && { name: "fcp", value: fcp.value, event: fcp },
		lcp && { name: "lcp", value: lcp.value, event: lcp },
		worstShiftWindow(
			events.filter(
				(event): event is Of<"layout-shift"> => event.type === "layout-shift",
			),
		),
		interactionToNextPaint(
			events.filter(
				(event): event is Of<"interaction"> => event.type === "interaction",
			),
			last("interaction-count")?.count ?? 0,
		),
	]

	return vitals.filter((vital): vital is Vital => vital !== undefined)
}

export function rating(vital: Vital) {
	const [good, poor] = VITAL_THRESHOLDS[vital.name]
	if (vital.value <= good) return "good"

	return vital.value <= poor ? "needs-improvement" : "poor"
}

/**
 * CLS is the largest sum of shifts in a session window: shifts less than `CLS_GAP_MS` apart, at most `CLS_WINDOW_MS`
 * long. The event to show is the largest shift of that window.
 */
function worstShiftWindow(shifts: Of<"layout-shift">[]): Vital | undefined {
	let worst: Vital | undefined
	let window: Of<"layout-shift">[] = []
	for (const shift of shifts) {
		const first = window[0]
		const latest = window.at(-1)
		const continues =
			first &&
			latest &&
			shift.t - latest.t < CLS_GAP_MS &&
			shift.t - first.t < CLS_WINDOW_MS
		window = continues ? [...window, shift] : [shift]
		const value = window.reduce((sum, item) => sum + item.value, 0)
		if (worst && value <= worst.value) continue

		const largest = window.reduce((a, b) => (b.value > a.value ? b : a))
		worst = { name: "cls", value, event: largest }
	}

	return worst
}

/**
 * INP as web.dev defines it: the slowest interaction, leaving out one per `INP_OUTLIER_EVERY` interactions of the page,
 * fast ones included (`interactionCount`). An interaction is the slowest of its events. The observer reports only
 * interactions from 40 ms, so when it has only left-out ones, INP is below that and the report gives none.
 */
function interactionToNextPaint(
	events: Of<"interaction">[],
	interactionCount: number,
): Vital | undefined {
	const slowest = new Map<number, Of<"interaction">>()
	for (const event of events) {
		const known = slowest.get(event.interactionId)
		if (!known || event.value > known.value)
			slowest.set(event.interactionId, event)
	}
	const ranked = [...slowest.values()].sort((a, b) => b.value - a.value)
	const count = Math.max(ranked.length, interactionCount)
	const chosen = ranked[Math.floor(count / INP_OUTLIER_EVERY)]

	return chosen && { name: "inp", value: chosen.value, event: chosen }
}
