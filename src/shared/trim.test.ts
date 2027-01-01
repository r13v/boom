import { describe, expect, it } from "vitest"
import { REPORT_SCHEMA, type Report, type ReportEvent } from "./report.ts"
import { trimReport } from "./trim.ts"

const dom = (t: number, type: number, tab?: number): ReportEvent => ({
	kind: "dom",
	t,
	event: { type, data: {}, timestamp: t } as never,
	...(tab !== undefined && { tab }),
})
const click = (t: number, label: string, tab?: number): ReportEvent => ({
	kind: "action",
	t,
	type: "click",
	label,
	selector: "button",
	...(tab !== undefined && { tab }),
})

const report: Report = {
	schema: REPORT_SCHEMA,
	meta: {
		title: "",
		url: "https://stage.p.shop.example/",
		createdAt: 100,
		startedAt: 0,
		extensionVersion: "0",
		userAgent: "",
		viewport: { width: 1, height: 1 },
		language: "ru",
		mode: "instant-replay",
	},
	tabs: [
		{ title: "SERP", url: "https://stage.p.shop.example/" },
		{ title: "Hotel", url: "https://stage.p.shop.example/hotel/", openedBy: 0 },
	],
	events: [
		dom(0, 4),
		dom(0, 2),
		{ kind: "snapshot", t: 1, plugin: "redux", key: "state", value: 1 },
		click(5, "Old"),
		dom(10, 4),
		dom(10, 2),
		dom(12, 3),
		{ kind: "tab", t: 20, tab: 1, action: "opened" },
		{ kind: "tab", t: 20, tab: 1, action: "activated" },
		dom(21, 4, 1),
		dom(21, 2, 1),
		click(30, "Reserve", 1),
		click(60, "After", 1),
	],
	assets: [],
	plugins: {},
	comments: [
		{
			id: "a",
			createdAt: 1,
			text: "on Reserve",
			target: { kind: "event", index: 11, t: 30 },
			attachments: [],
		},
		{
			id: "b",
			createdAt: 1,
			text: "on Old",
			target: { kind: "event", index: 3, t: 5 },
			attachments: [],
		},
		{
			id: "c",
			createdAt: 1,
			text: "at 50",
			target: { kind: "time", t: 50 },
			attachments: [],
		},
	],
}

describe("trimming a report in the editor", () => {
	const trimmed = trimReport(report, 25, 40)

	it("keeps each tab renderable from its last full snapshot and the active tab [RPT-5]", () => {
		expect(trimmed.meta).toMatchObject({ startedAt: 25, endedAt: 40 })
		expect(
			trimmed.events.map((event) =>
				event.kind === "action"
					? event.label
					: `${event.kind}@${event.t}${event.tab ? `/${event.tab}` : ""}`,
			),
		).toEqual([
			"snapshot@1",
			"dom@10",
			"dom@10",
			"dom@12",
			"dom@21/1",
			"dom@21/1",
			"tab@25/1",
			"Reserve",
		])
	})

	it("moves event comments to the new event index and keeps comments outside the range on the report [RPT-7]", () => {
		expect(trimmed.comments?.map((comment) => comment.target)).toEqual([
			{ kind: "event", index: 7, t: 30 },
			{ kind: "report" },
			{ kind: "report" },
		])
	})
})

describe("video in a trimmed report", () => {
	const segment = (t: number): ReportEvent => ({
		kind: "video",
		t,
		media: { id: `v${t}`, mimeType: "video/webm", size: 1 },
		duration: 10_000,
	})

	it("keeps a segment that started before the part but runs into it, and drops one that ended before", () => {
		const trimmed = trimReport(
			{ ...report, events: [segment(0), segment(10_000), segment(20_000)] },
			15_000,
			30_000,
		)

		expect(
			trimmed.events.flatMap((event) =>
				event.kind === "video" ? [event.t] : [],
			),
		).toEqual([10_000, 20_000])
	})
})

describe("context outside the part", () => {
	const failed: ReportEvent = {
		kind: "console",
		t: 6,
		level: "error",
		text: "token expired",
		source: "console",
	}
	const withContext = { ...report, events: [...report.events, failed] }
	withContext.events.sort((a, b) => a.t - b.t)

	it("keeps actions, console and tab switches outside the part as context, and the part itself as before [RPT-6]", () => {
		const trimmed = trimReport(withContext, 25, 40, true)

		expect(
			trimmed.context?.map((event) =>
				event.kind === "action" ? event.label : `${event.kind}@${event.t}`,
			),
		).toEqual(["Old", "console@6", "tab@20", "tab@20", "After"])
		expect(trimmed.events).toEqual(trimReport(withContext, 25, 40).events)
	})

	it("drops everything outside the part when QA turns the context off [RPT-6]", () => {
		expect(trimReport(withContext, 25, 40)).not.toHaveProperty("context")
	})
})
