import { describe, expect, it } from "vitest"
import { buildReport, reportFileName } from "./build-report.ts"

const page = {
	title: "Отель",
	url: "https://www.dev.shop.test/hotel/",
	userAgent: "test",
	language: "ru",
	viewport: { width: 1440, height: 900 },
}

describe("report", () => {
	it("lists only plugins that recorded something, with their own versions [PLG-9]", () => {
		const report = buildReport({
			page,
			events: [
				{
					kind: "plugin",
					t: 1,
					plugin: "redux",
					type: "action",
					data: { type: "cart/add" },
				},
			],
			from: 0,
			assets: [],
			mode: "instant-replay",
			extensionVersion: "0.1.0",
			plugins: [
				{ name: "redux", version: "2" },
				{ name: "mobx", version: "1" },
			],
		})

		expect(report.plugins).toEqual({ redux: { version: "2" } })
	})

	it("names the file after the host and the local time", () => {
		expect(
			reportFileName(page.url, new Date(2026, 9, 17, 5, 9).getTime()),
		).toBe("boom-www.dev.shop.test-20261017-0509.boom.zip")
	})
})
