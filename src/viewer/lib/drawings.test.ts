import { describe, expect, it } from "vitest"
import type { ReportComment } from "../../shared/report.ts"
import { shapesAt } from "./drawings.ts"

const arrow = { tool: "arrow" as const, x1: 400, y1: 10, x2: 420, y2: 30 }
const comment = (t: number): ReportComment => ({
	id: String(t),
	createdAt: 0,
	text: "",
	target: { kind: "time", t },
	attachments: [],
	drawing: [arrow],
})

describe("drawings over a screenshot", () => {
	it("takes the shapes of the moment of the shot, whatever the player time is", () => {
		const comments = [comment(10_000), comment(50_000)]

		expect(shapesAt(comments, 10_500)).toEqual([arrow])
		expect(shapesAt(comments, 30_000)).toEqual([])
	})
})
