import { describe, expect, it } from "vitest"
import { bytesToBase64 } from "../../shared/base64.ts"
import { toBody } from "../../shared/body.ts"
import { REPORT_SCHEMA, type Report } from "../../shared/report.ts"
import { searchEntries, searchReport, wordIndex } from "./search.ts"

const report: Report = {
	schema: REPORT_SCHEMA,
	meta: {
		title: "",
		url: "https://shop.dev.stand.test/",
		createdAt: 0,
		startedAt: 0,
		extensionVersion: "0",
		userAgent: "",
		viewport: { width: 1, height: 1 },
		language: "en",
		mode: "recording",
	},
	events: [
		{
			kind: "dom",
			t: 1,
			event: {
				type: 2,
				timestamp: 1,
				data: {
					node: {
						type: 0,
						childNodes: [
							{
								type: 2,
								tagName: "style",
								childNodes: [{ type: 3, textContent: ".price{}" }],
							},
							{
								type: 2,
								tagName: "p",
								childNodes: [{ type: 3, textContent: "Hotel Roma" }],
							},
						],
					},
					initialOffset: { top: 0, left: 0 },
				},
			} as never,
		},
		{
			kind: "dom",
			t: 5,
			event: {
				type: 3,
				timestamp: 5,
				data: {
					source: 0,
					adds: [],
					removes: [],
					attributes: [],
					texts: [{ id: 1, value: "No rooms" }],
				},
			} as never,
		},
		{
			kind: "console",
			t: 2,
			level: "log",
			source: "console",
			text: "master build, request id 5",
		},
		{
			kind: "navigation",
			t: 2,
			url: "https://shop.dev.stand.test/hotel/?dates=29.10.2026",
			cause: "load",
		},
		{
			kind: "network",
			t: 3,
			requestId: "1",
			redirectHop: 0,
			url: "https://shop.dev.stand.test/api/rates?branch=master",
			method: "GET",
			resourceType: "XHR",
			requestHeaders: [],
			mimeType: "application/json",
			responseBody: toBody(
				bytesToBase64(
					new TextEncoder().encode(
						'{"price":12340,"supplierName":"Partner RU","master_id":7}',
					),
				),
				true,
			),
		},
	],
	comments: [
		{
			id: "c",
			createdAt: 0,
			text: "price jumps",
			target: { kind: "time", t: 4 },
			attachments: [
				{ id: "a", name: "rates.png", mimeType: "image/png", size: 1 },
			],
		},
	],
	assets: [],
	plugins: {},
}

const entries = searchEntries(report)
const index = { entries, words: await wordIndex(entries) }
const words = { caseSensitive: false, regex: false }

const sourcesOf = (query: string, options = words) =>
	searchReport(index, query, options).results.map((result) => result.source)
const marked = (query: string, options = words) =>
	searchReport(index, query, options)
		.results[0]?.excerpt.filter((part) => part.marked)
		.map((part) => part.text)

describe("report search by words", () => {
	it("finds the start of a word and a part of a camelCase key in a base64 JSON body", () => {
		expect(sourcesOf("suppl")).toEqual(["Network"])
		expect(sourcesOf("name partner")).toEqual(["Network"])
		expect(marked("supplierName")).toEqual(["supplierName"])
	})

	it("keeps a snake_case word of the query whole, marks it and not an earlier part, and finds a part of one", () => {
		expect(sourcesOf("master_id")).toEqual(["Network"])
		expect(marked("master_id")).toEqual(["master_id"])
		expect(sourcesOf("master id")).toEqual(
			expect.arrayContaining(["Network", "Console"]),
		)
	})

	it("forgives a typo in a word but not in a number, and only when the words as typed find nothing", () => {
		expect(searchReport(index, "hotal roma", words).results[0]).toMatchObject({
			source: "Page text",
			t: 1,
		})
		expect(sourcesOf("12341")).toEqual([])
		expect(sourcesOf("rates")).not.toContain("Actions")
	})

	it("wants every word in one place and skips style text", () => {
		expect(sourcesOf("roma rooms")).toEqual([])
		expect(sourcesOf("price")).not.toContain("Page text")
	})

	it("ranks a match in the request URL above a match in a comment", () => {
		expect(sourcesOf("rates")).toEqual(["Network", "Comments"])
	})

	it("counts every source and keeps the results of the chosen one", () => {
		const { results, counts, total } = searchReport(index, "price", {
			...words,
			source: "Comments",
		})

		expect(counts).toEqual({ Network: 1, Comments: 1 })
		expect(total).toBe(2)
		expect(results.map((result) => result.text)).toEqual([
			"price jumps rates.png",
		])
	})
})

describe("exact report search", () => {
	it("honours case and regular expressions, in time order", () => {
		expect(
			sourcesOf("No rooms", { caseSensitive: true, regex: false }),
		).toEqual(["Page text"])
		expect(
			sourcesOf("hotel roma", { caseSensitive: true, regex: false }),
		).toEqual([])
		expect(
			marked("price.:\\d{5}", { caseSensitive: false, regex: true }),
		).toEqual(['price":12340'])
		expect(sourcesOf("(", { caseSensitive: false, regex: true })).toEqual([])
		expect(
			sourcesOf("price|rooms", { caseSensitive: false, regex: true }),
		).toEqual(["Network", "Comments", "Page text"])
	})
})
