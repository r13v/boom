import { describe, expect, it } from "vitest"
import { diffJson } from "./json-diff.ts"

describe("JSON diff", () => {
	it("lists only changed leaves of objects", () => {
		expect(
			diffJson(
				{ cart: { items: 1, promo: "A" }, user: "u" },
				{ cart: { items: 2, total: 9 }, user: "u" },
			),
		).toEqual([
			{ path: "cart.items", kind: "changed", before: 1, after: 2 },
			{ path: "cart.promo", kind: "removed", before: "A" },
			{ path: "cart.total", kind: "added", after: 9 },
		])
	})

	it("matches array items by id, so one changed rate does not change the whole list", () => {
		expect(
			diffJson(
				{
					rates: [
						{ id: 1, price: 10 },
						{ id: 2, price: 20 },
					],
				},
				{
					rates: [
						{ id: 2, price: 25 },
						{ id: 1, price: 10 },
					],
				},
			),
		).toEqual([
			{ path: "rates[id=2].price", kind: "changed", before: 20, after: 25 },
		])
		expect(diffJson([1, 2], [1, 3])).toEqual([
			{ path: "[1]", kind: "changed", before: 2, after: 3 },
		])
	})

	it("compares a truncated value as a whole", () => {
		const truncated = { truncated: true, size: 900000, preview: "{" }

		expect(diffJson({ state: truncated }, { state: { a: 1 } })).toEqual([
			{ path: "state", kind: "changed", before: truncated, after: { a: 1 } },
		])
	})
})
