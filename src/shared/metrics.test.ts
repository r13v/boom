import { describe, expect, it } from "vitest"
import { intlFor } from "../viewer/i18n/messages.ts"
import { metricSeries } from "./metrics.ts"
import {
	type MetricsEvent,
	REPORT_SCHEMA,
	type Report,
	type ReportEvent,
} from "./report.ts"
import { signalsOf } from "./signals.ts"

const en = intlFor("en")

const MB = 1024 * 1024

/** Samples one second apart; `busy` is the share of each second the main thread worked. */
function samples(
	busy: number[],
	heap: (index: number) => number = () => 10 * MB,
) {
	let task = 0

	return busy.map((share, index) => {
		task += share
		return sample(index * 1000, task, heap(index))
	})
}

function sample(
	t: number,
	taskDuration: number,
	heapUsed: number,
): MetricsEvent {
	return {
		kind: "performance",
		type: "metrics",
		t,
		heapUsed,
		heapTotal: heapUsed,
		nodes: 500,
		listeners: 0,
		documents: 1,
		frames: 1,
		layoutCount: 0,
		recalcStyleCount: 0,
		taskDuration,
		scriptDuration: 0,
		layoutDuration: 0,
	}
}

function reportOf(events: ReportEvent[]): Report {
	return {
		schema: REPORT_SCHEMA,
		meta: {
			title: "",
			url: "https://stand.dev/",
			createdAt: 0,
			startedAt: 0,
			extensionVersion: "0",
			userAgent: "",
			viewport: { width: 1, height: 1 },
			language: "en",
			mode: "recording",
		},
		events,
		assets: [],
		plugins: {},
	}
}

const kinds = (events: ReportEvent[]) =>
	signalsOf(reportOf(events), en).map((signal) => signal.kind)

describe("performance metrics", () => {
	it("derives the busy share of the main thread and skips a gap between samples", () => {
		const [a, b] = samples([0, 0.5])
		const late = { ...samples([0, 0, 0.9])[2], t: 20_000 } as typeof a

		expect(
			metricSeries(
				[a, b, late].filter((sample) => sample !== undefined),
				"cpu",
			),
		).toEqual([{ t: 1000, value: 0.5, segment: 0 }])
	})

	it("does not join two short busy runs across a gap into one long run", () => {
		const before = samples([0, 0.95, 0.95, 0.95])
		const after = samples([0, 0.95, 0.95, 0.95]).map((sample) => ({
			...sample,
			t: sample.t + 20_000,
			taskDuration: sample.taskDuration + 10,
		}))

		expect(kinds([...before, ...after])).toEqual([])
	})

	it("signals a long busy run and a heap that doubled, but not a steady load", () => {
		expect(kinds(samples(Array(20).fill(0.5)))).toEqual([])
		expect(kinds(samples([0.1, ...Array(8).fill(0.95), 0.1]))).toEqual([
			"cpu-busy",
		])
		expect(
			kinds(samples(Array(5).fill(0), (index) => (20 + index * 30) * MB)),
		).toEqual(["memory-growth"])
	})
})
