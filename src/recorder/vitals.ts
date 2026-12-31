import type { PerformanceEvent, VitalElement } from "../shared/report.ts"
import { selectorOf } from "./actions.ts"

/** `durationThreshold` of the event observer: faster interactions cannot make INP worse than "good". */
const INTERACTION_THRESHOLD_MS = 40
/** The save waits for the last batch of the recorder, so a count at most this old reaches the report. */
const INTERACTION_COUNT_EVERY_MS = 1000

type LargestContentfulPaint = PerformanceEntry & {
	size: number
	element: Element | null
}
type LayoutShift = PerformanceEntry & {
	value: number
	hadRecentInput: boolean
	sources: { node: Node | null }[]
}
type EventTiming = PerformanceEntry & {
	interactionId: number
	target: Node | null
}

/**
 * Web vitals of the page load. CDP gives LCP and layout shifts only through the experimental `PerformanceTimeline`
 * and has no INP, FCP or navigation timing events, so the recorder observes all of them in the page: observers, not
 * patches. `nodeId` names the rrweb node of an element, so the viewer can show it in the replay. A failure of one
 * observer goes to `onFailure` and leaves the others running.
 */
export function recordVitals(
	page: Window,
	sink: (event: PerformanceEvent) => void,
	nodeId: (node: Node) => number,
	onFailure: (observer: string, error: unknown) => void,
) {
	const { performance } = page
	const navigationStart = Math.round(performance.timeOrigin)
	const epoch = (time: number) => performance.timeOrigin + time
	const elementOf = (node: Node | null): VitalElement => {
		if (!node) return {}

		const id = nodeId(node)

		return {
			...(id > 0 && { node: id }),
			...(node instanceof Element && { selector: selectorOf(node) }),
		}
	}
	const observe = (
		type: string,
		onEntry: (entry: PerformanceEntry) => void,
		options: PerformanceObserverInit = {},
	) => {
		try {
			new PerformanceObserver((list) => {
				for (const entry of list.getEntries()) onEntry(entry)
			}).observe({ type, buffered: true, ...options })
		} catch (error) {
			onFailure(type, error)
		}
	}

	observe("paint", (entry) => {
		if (entry.name !== "first-contentful-paint") return

		sink({
			kind: "performance",
			type: "fcp",
			page: navigationStart,
			t: epoch(entry.startTime),
			value: Math.round(entry.startTime),
		})
	})
	observe("largest-contentful-paint", (entry) => {
		const { startTime, size, element } = entry as LargestContentfulPaint
		sink({
			kind: "performance",
			type: "lcp",
			page: navigationStart,
			t: epoch(startTime),
			value: Math.round(startTime),
			size,
			...elementOf(element),
		})
	})
	observe("layout-shift", (entry) => {
		const shift = entry as LayoutShift
		// A shift right after an input is the answer to it, not a jump; CLS leaves it out too.
		if (shift.hadRecentInput) return

		sink({
			kind: "performance",
			type: "layout-shift",
			page: navigationStart,
			t: epoch(shift.startTime),
			value: shift.value,
			sources: shift.sources.map((source) => elementOf(source.node)),
		})
	})
	observe(
		"event",
		(entry) => {
			const timing = entry as EventTiming
			if (!timing.interactionId) return

			sink({
				kind: "performance",
				type: "interaction",
				page: navigationStart,
				t: epoch(timing.startTime),
				value: Math.round(timing.duration),
				name: timing.name,
				interactionId: timing.interactionId,
				...elementOf(timing.target),
			})
		},
		{ durationThreshold: INTERACTION_THRESHOLD_MS } as PerformanceObserverInit,
	)

	// INP leaves out an outlier per 50 interactions of any speed; the observer sees only the slow ones.
	let interactions = 0
	page.setInterval(() => {
		const count =
			(performance as { interactionCount?: number }).interactionCount ?? 0
		if (count === interactions) return

		interactions = count
		sink({
			kind: "performance",
			type: "interaction-count",
			page: navigationStart,
			t: Date.now(),
			count,
		})
	}, INTERACTION_COUNT_EVERY_MS)

	const sendTiming = () => sink(navigationTiming(page, navigationStart))
	if (page.document.readyState === "complete") sendTiming()
	// The load event ends inside its own handler; loadEventEnd is set right after it.
	else page.addEventListener("load", () => page.setTimeout(sendTiming))
}

function navigationTiming(
	page: Window,
	navigationStart: number,
): PerformanceEvent {
	const [navigation] = page.performance.getEntriesByType(
		"navigation",
	) as PerformanceNavigationTiming[]
	const load = Math.round(navigation?.loadEventEnd ?? 0)

	return {
		kind: "performance",
		type: "navigation-timing",
		page: navigationStart,
		t: navigationStart + load,
		url: page.location.href,
		ttfb: Math.round(navigation?.responseStart ?? 0),
		domContentLoaded: Math.round(navigation?.domContentLoadedEventEnd ?? 0),
		load,
	}
}
