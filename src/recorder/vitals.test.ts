import { afterEach, describe, expect, it, vi } from "vitest"
import type { PerformanceEvent } from "../shared/report.ts"
import { recordVitals } from "./vitals.ts"

afterEach(() => {
	vi.unstubAllGlobals()
})

describe("web vitals in the page", () => {
	it("reports a first paint that comes after the load, and one failed observer stops no other", () => {
		const callbacks = new Map<string, (entries: unknown[]) => void>()
		vi.stubGlobal(
			"PerformanceObserver",
			class {
				callback: (list: { getEntries(): unknown[] }) => void
				constructor(callback: (list: { getEntries(): unknown[] }) => void) {
					this.callback = callback
				}
				observe({ type }: { type: string }) {
					if (type === "layout-shift") throw new TypeError("unsupported")
					callbacks.set(type, (entries) =>
						this.callback({ getEntries: () => entries }),
					)
				}
			},
		)
		const page = {
			performance: {
				timeOrigin: 5000,
				getEntriesByType: () => [{ responseStart: 40, loadEventEnd: 120 }],
			},
			document: { readyState: "complete" },
			setInterval: () => 0,
			location: { href: "https://stand.dev/app" },
		} as unknown as Window
		const events: PerformanceEvent[] = []
		const failures: string[] = []

		recordVitals(
			page,
			(event) => events.push(event),
			() => 0,
			(observer) => failures.push(observer),
		)
		// An empty app shell loads first; its text paints when the data arrives.
		callbacks.get("paint")?.([
			{ name: "first-contentful-paint", startTime: 900 },
		])

		expect(failures).toEqual(["layout-shift"])
		expect(events.map((event) => event.type)).toEqual([
			"navigation-timing",
			"fcp",
		])
		expect(events[1]).toMatchObject({ page: 5000, t: 5900, value: 900 })
	})

	it("sends the interaction count when it changes, also for interactions too fast for an entry", () => {
		vi.stubGlobal(
			"PerformanceObserver",
			class {
				observe() {}
			},
		)
		let tick: () => void = () => {}
		const performance = {
			timeOrigin: 5000,
			interactionCount: 2,
			getEntriesByType: () => [],
		}
		const page = {
			performance,
			document: { readyState: "loading" },
			addEventListener: () => {},
			setInterval: (callback: () => void) => {
				tick = callback
				return 0
			},
		} as unknown as Window
		const counts: number[] = []

		recordVitals(
			page,
			(event) => {
				if (event.type === "interaction-count") counts.push(event.count)
			},
			() => 0,
			() => {},
		)
		tick()
		tick()
		performance.interactionCount = 60
		tick()

		expect(counts).toEqual([2, 60])
	})
})
