import { describe, expect, it } from "vitest"
import type { ReportEvent, VitalEvent } from "../../shared/report.ts"
import { pageLoads, rating, vitalsOf } from "./vitals.ts"

const PAGE = 1_000_000

const shift = (t: number, value: number, node: number): VitalEvent => ({
	kind: "performance",
	type: "layout-shift",
	page: PAGE,
	t,
	value,
	sources: [{ node }],
})

const interaction = (interactionId: number, value: number): VitalEvent => ({
	kind: "performance",
	type: "interaction",
	page: PAGE,
	t: PAGE + interactionId,
	value,
	name: "click",
	interactionId,
})

const interactionCount = (t: number, count: number): VitalEvent => ({
	kind: "performance",
	type: "interaction-count",
	page: PAGE,
	t,
	count,
})

const values = (events: VitalEvent[]) =>
	vitalsOf(events).map((vital) => [vital.name, vital.value, rating(vital)])

describe("web vitals of a page load", () => {
	it("takes CLS from the worst session window and shows its largest shift", () => {
		const [cls] = vitalsOf([
			shift(0, 0.05, 1),
			shift(500, 0.04, 2),
			// More than a second later: a new window, larger in total.
			shift(2000, 0.08, 3),
			shift(2400, 0.06, 4),
		])

		expect(cls?.value).toBeCloseTo(0.14)
		expect(cls?.event).toMatchObject({ sources: [{ node: 3 }] })
		expect(cls && rating(cls)).toBe("needs-improvement")
	})

	it("takes TTFB, a first paint that came after the load, and the last LCP candidate", () => {
		const events: VitalEvent[] = [
			{
				kind: "performance",
				type: "navigation-timing",
				page: PAGE,
				t: PAGE + 300,
				url: "https://stand.dev/",
				ttfb: 950,
				domContentLoaded: 200,
				load: 300,
			},
			{
				kind: "performance",
				type: "fcp",
				page: PAGE,
				t: PAGE + 2100,
				value: 2100,
			},
			{
				kind: "performance",
				type: "lcp",
				page: PAGE,
				t: 1,
				value: 2100,
				size: 10,
			},
			{
				kind: "performance",
				type: "lcp",
				page: PAGE,
				t: 2,
				value: 4200,
				size: 90,
			},
		]

		expect(values(events)).toEqual([
			["ttfb", 950, "needs-improvement"],
			["fcp", 2100, "needs-improvement"],
			["lcp", 4200, "poor"],
		])
	})

	it("counts INP by interaction and leaves out one outlier of every 50 interactions", () => {
		// pointerdown and click of interaction 1 are one interaction: its slowest event counts.
		expect(
			values([interaction(1, 120), interaction(1, 260), interaction(2, 90)]),
		).toEqual([["inp", 260, "needs-improvement"]])
		// 58 fast interactions after the slow ones send no entry; only the count grows.
		expect(
			values([
				interaction(1, 900),
				interactionCount(PAGE + 1, 1),
				interaction(2, 180),
				interactionCount(PAGE + 2, 2),
				interactionCount(PAGE + 9000, 60),
			]),
		).toEqual([["inp", 180, "good"]])
	})
})

describe("page loads", () => {
	it("keeps the loads of two tabs apart even when they overlap in time", () => {
		const ofTab = (tab: number, page: number, t: number): ReportEvent => ({
			kind: "performance",
			type: "lcp",
			page,
			t,
			value: t - page,
			size: 1,
			...(tab > 0 && { tab }),
		})
		const loads = pageLoads([
			ofTab(0, PAGE, PAGE + 100),
			ofTab(1, PAGE + 50, PAGE + 200),
			ofTab(0, PAGE, PAGE + 900),
		])

		expect(loads.map((load) => [load.tab, load.events.length])).toEqual([
			[0, 2],
			[1, 1],
		])
	})
})
