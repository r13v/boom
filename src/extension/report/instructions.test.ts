import { afterEach, describe, expect, it, vi } from "vitest"
import { rewrite } from "./instructions.ts"

vi.mock("wxt/browser", () => ({ browser: {} }))

const WRITTEN = [
	"# Search fails",
	"",
	"## Steps",
	"1. Open the page",
	"- Click Search",
].join("\n")

/** The model answers with `WRITTEN`; the translator marks each text it gets. */
function stubChrome() {
	vi.stubGlobal("LanguageModel", {
		create: async () => ({ prompt: async () => WRITTEN, destroy: () => {} }),
	})
	vi.stubGlobal("Translator", {
		create: async () => ({
			translate: async (text: string) => `ru(${text})`,
			destroy: () => {},
		}),
	})
}

afterEach(() => {
	vi.unstubAllGlobals()
})

describe("rewrite", () => {
	it("keeps the English headings of a case: the test generators parse them [RPT-13]", async () => {
		stubChrome()

		const text = await rewrite("short", "testCase", "", "ru", () => {})

		expect(text.split("\n")).toEqual([
			"# Search fails",
			"",
			"## Steps",
			"1. ru(Open the page)",
			"- ru(Click Search)",
		])
	})

	it("translates the headings of the bug draft, which people read", async () => {
		stubChrome()

		const text = await rewrite("short", "bugDraft", "", "ru", () => {})

		expect(text.split("\n").slice(0, 3)).toEqual([
			"# ru(Search fails)",
			"",
			"## ru(Steps)",
		])
	})

	it("returns the English text when the editor is in English", async () => {
		stubChrome()

		expect(await rewrite("short", "testCase", "", "en", () => {})).toBe(WRITTEN)
	})
})
