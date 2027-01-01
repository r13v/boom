import { describe, expect, it } from "vitest"
import { isFirstParty } from "./first-party.ts"

const PAGE = "https://shop.stage.example.com/cart"
const DOMAINS = ["examplecdn.net"]

describe("first-party requests", () => {
	it("treats the site of the page and the sites that a plugin names as first party, and the rest as third party [RPT-15]", () => {
		expect(isFirstParty("https://api.example.com/v1/cart", PAGE, DOMAINS)).toBe(
			true,
		)
		expect(
			isFirstParty("https://static.examplecdn.net/app.js", PAGE, DOMAINS),
		).toBe(true)
		expect(
			isFirstParty(
				"https://googleads.g.doubleclick.net/pagead/x",
				PAGE,
				DOMAINS,
			),
		).toBe(false)
		expect(isFirstParty("https://example.com.evil.net/x", PAGE, DOMAINS)).toBe(
			false,
		)
		expect(isFirstParty("https://static.examplecdn.net/app.js", PAGE, [])).toBe(
			false,
		)
	})
})
