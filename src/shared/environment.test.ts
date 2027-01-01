import { describe, expect, it, vi } from "vitest"
import { environmentFacts } from "./environment.ts"
import { REPORT_SCHEMA, type Report } from "./report.ts"

// The plugins of the build under test: three that fail in different ways, then one that answers.
vi.mock("../../boom.plugins.ts", () => ({
	plugins: [
		{
			name: "throws",
			version: "1",
			environment: () => {
				throw new Error("no stand")
			},
		},
		{ name: "silent", version: "1", environment: () => new Promise(() => {}) },
		{
			name: "malformed",
			version: "1",
			environment: () => ({
				facts: {},
				sections: [null, { title: "Flags" }],
				preconditions: ["kept", 7],
			}),
		},
		{
			name: "good",
			version: "1",
			environment: () => ({ preconditions: ["build 7"], actor: "Guest" }),
		},
	],
}))

const report: Report = {
	schema: REPORT_SCHEMA,
	meta: {
		title: "",
		url: "https://shop.example.com/",
		createdAt: 0,
		startedAt: 0,
		extensionVersion: "0",
		userAgent: "",
		viewport: { width: 1, height: 1 },
		language: "en",
		mode: "recording",
	},
	events: [],
	assets: [],
	plugins: {},
}

describe("environment facts", () => {
	it("keeps the facts of the other plugins when one throws, one never answers and one answers with fields and items of a wrong shape [PLG-10]", async () => {
		vi.useFakeTimers()
		vi.spyOn(console, "warn").mockImplementation(() => {})
		const answer = environmentFacts(report, { locale: "en" })
		await vi.runAllTimersAsync()
		const facts = await answer
		vi.useRealTimers()

		expect(facts.facts).toEqual([])
		expect(facts.sections).toEqual([{ title: "Flags" }])
		expect(facts.preconditions).toEqual(["kept", "build 7"])
		expect(facts.actor).toBe("Guest")
	})
})
