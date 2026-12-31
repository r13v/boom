import { describe, expect, it } from "vitest"
import { metricsEvent } from "./metrics.ts"

describe("CDP metrics", () => {
	it("keeps the named metrics and leaves a missing one at zero", () => {
		const event = metricsEvent(
			[
				{ name: "JSHeapUsedSize", value: 12_000_000 },
				{ name: "Nodes", value: 840 },
				{ name: "Timestamp", value: 99 },
			],
			5,
		)

		expect(event).toMatchObject({ t: 5, heapUsed: 12_000_000, nodes: 840 })
		expect(event.taskDuration).toBe(0)
		expect(event).not.toHaveProperty("Timestamp")
	})
})
