import { describe, expect, it } from "vitest"
import { storageSnippetLines } from "./web-storage.ts"

describe("localStorage in the environment snippet", () => {
	it("restores every whole value on its own origin and names the values that the report cut", () => {
		const lines = storageSnippetLines("https://www.shop.example", {
			currency: "EUR",
			filters: '{"stars":[4,5],"name":"O\'Hara"}',
			cache: { truncated: true, length: 900_000, start: "[" },
		})

		expect(lines.slice(1)).toEqual([
			'localStorage.setItem("currency", "EUR")',
			'localStorage.setItem("filters", "{\\"stars\\":[4,5],\\"name\\":\\"O\'Hara\\"}")',
			'// Cut in the report, set by hand: "cache"',
		])
	})

	it("refuses to write on another origin [RPT-12]", () => {
		const [guard = ""] = storageSnippetLines("https://www.shop.example", {})
		const run = (origin: string) => new Function("location", guard)({ origin })

		expect(() => run("https://www.shop.example")).not.toThrow()
		expect(() => run("https://auth.shop.example")).toThrow(
			"Run this snippet on https://www.shop.example",
		)
	})

	it("keeps a key of the page with a line break inside the comment", () => {
		const lines = storageSnippetLines("https://a.dev", {
			"cache\nlocalStorage.clear()\n//": {
				truncated: true,
				length: 900_000,
				start: "",
			},
		})

		expect(lines.join("\n").split("\n")).toHaveLength(2)
	})
})
