import { describe, expect, it } from "vitest"
import type { ReportEvent } from "../../shared/report.ts"
import {
	createTabGroup,
	joinTabGroup,
	noteTabEvent,
} from "../capture/tab-group.ts"
import { mergeTabs } from "./merge-tabs.ts"

const click = (t: number, label: string): ReportEvent => ({
	kind: "action",
	t,
	type: "click",
	label,
	selector: "a",
})

describe("one report of a tab group", () => {
	it("keeps a single tab as a schema 1 report", () => {
		const group = createTabGroup(10)
		const events = [click(5, "Find")]

		expect(
			mergeTabs(group, [{ tabId: 10, events, title: "", url: "" }], 0, 10),
		).toEqual({ events })
	})

	it("tags events with the report index of their tab and orders them in time [REC-8]", () => {
		const group = createTabGroup(10)
		joinTabGroup(group, 20, 10, 3)
		noteTabEvent(group, 20, "activated", 3)
		noteTabEvent(group, 20, "closed", 9)
		noteTabEvent(group, 99, "activated", 4)
		const merged = mergeTabs(
			group,
			[
				{ tabId: 10, events: [click(2, "Card")], title: "SERP", url: "/serp" },
				{
					tabId: 20,
					events: [click(5, "Reserve")],
					title: "Hotel",
					url: "/hotel",
				},
			],
			0,
			20,
		)

		expect(merged.tabs).toEqual([
			{ title: "SERP", url: "/serp" },
			{ title: "Hotel", url: "/hotel", openedBy: 0, closed: true },
		])
		expect(merged.savedTab).toBe(1)
		expect(
			merged.events.map((event) =>
				event.kind === "action"
					? `${event.tab ?? 0}:${event.label}`
					: `${event.tab}:${event.kind === "tab" && event.action}`,
			),
		).toEqual(["0:Card", "1:opened", "1:activated", "1:Reserve", "1:closed"])
	})

	it("drops tab events before the window [REC-8]", () => {
		const group = createTabGroup(10)
		joinTabGroup(group, 20, 10, 1)
		const merged = mergeTabs(
			group,
			[
				{ tabId: 10, events: [], title: "", url: "" },
				{ tabId: 20, events: [], title: "", url: "" },
			],
			2,
			10,
		)

		expect(merged.events).toEqual([])
	})
})
