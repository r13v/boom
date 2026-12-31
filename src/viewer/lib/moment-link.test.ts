import { describe, expect, it } from "vitest"
import { momentHash, parseMomentHash, splitTimes } from "./moment-link.ts"

describe("moment hash", () => {
	it("reads the time and the event of a copied link", () => {
		expect(parseMomentHash(momentHash(83_400))).toEqual({ t: 83.4 })
		expect(parseMomentHash(momentHash(10_000, 12))).toEqual({
			t: 10,
			event: 12,
		})
	})

	it("ignores a hash that names no moment", () => {
		expect(parseMomentHash("")).toBeUndefined()
		expect(parseMomentHash("#t=abc")).toBeUndefined()
		expect(parseMomentHash("#t=-3")).toBeUndefined()
		expect(parseMomentHash("#t=3&event=x")).toEqual({ t: 3 })
	})
})

describe("times in a comment", () => {
	it("turns minutes and hours into player times", () => {
		expect(splitTimes("see 1:23, then 0:05 and 1:02:03")).toEqual([
			"see ",
			{ text: "1:23", ms: 83_000 },
			", then ",
			{ text: "0:05", ms: 5000 },
			" and ",
			{ text: "1:02:03", ms: 3_723_000 },
		])
	})

	it("leaves numbers that are not a time as text", () => {
		expect(splitTimes("ratio 3:75 at 12:30:45:10")).toEqual([
			"ratio 3:75 at 12:30:45:10",
		])
	})
})
