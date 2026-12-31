import { describe, expect, it } from "vitest"
import { REPORT_SCHEMA, type Report } from "../../shared/report.ts"
import { stateChanges } from "./state-changes.ts"

describe("state changes", () => {
	it("groups the actions between two throttled snapshots with their diff", () => {
		const report = {
			schema: REPORT_SCHEMA,
			meta: { startedAt: 0 },
			events: [
				{
					kind: "snapshot",
					t: 1,
					plugin: "redux",
					key: "state",
					value: { items: 0 },
				},
				{
					kind: "plugin",
					t: 2,
					plugin: "redux",
					type: "action",
					data: { type: "cart/add" },
				},
				{
					kind: "plugin",
					t: 3,
					plugin: "redux",
					type: "action",
					data: { type: "cart/add" },
				},
				{
					kind: "snapshot",
					t: 4,
					plugin: "redux",
					key: "state",
					value: { items: 2 },
				},
				{
					kind: "snapshot",
					t: 5,
					plugin: "redux",
					key: "state",
					value: { items: 2 },
				},
			],
		} as unknown as Report

		expect(stateChanges(report, 0, new Set())).toEqual([
			{
				t: 4,
				plugin: "redux",
				key: "state",
				actions: ["cart/add", "cart/add"],
				changes: [{ path: "items", kind: "changed", before: 0, after: 2 }],
			},
		])
	})
})
