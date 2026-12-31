import type { eventWithTime } from "@rrweb/types"
import { describe, expect, it } from "vitest"
import type { ReplayAsset, ReportEvent } from "../../shared/report.ts"
import { selectAssets } from "./select-assets.ts"

const PAGE = "https://www.dev.shop.test/hotel/"

function asset(url: string, mimeType: string, data: string): ReplayAsset {
	return {
		url,
		mimeType,
		body: { data, base64: false, size: data.length, truncated: false },
	}
}

function dom(event: object): ReportEvent {
	return { kind: "dom", t: 100, event: event as eventWithTime }
}

const assets = [
	asset("https://www.dev.shop.test/img/photo.jpg", "image/jpeg", "jpg"),
	asset(
		"https://cdn.example.com/app.css",
		"text/css",
		"@font-face{src:url(fonts/roboto.woff2)}",
	),
	asset("https://cdn.example.com/fonts/roboto.woff2", "font/woff2", "woff"),
	asset(
		"https://www.dev.shop.test/img/old-search-result.jpg",
		"image/jpeg",
		"old",
	),
]

describe("report assets", () => {
	it("keeps assets that the replay references even when their requests are older than the window", () => {
		// The window has no network events: the page loaded minutes before QA pressed Instant Replay.
		const events = [
			dom({
				type: 4,
				timestamp: 100,
				data: { href: PAGE, width: 1, height: 1 },
			}),
			dom({
				type: 2,
				timestamp: 100,
				data: {
					node: {
						type: 0,
						childNodes: [
							{
								type: 2,
								tagName: "link",
								attributes: {
									rel: "stylesheet",
									href: "https://cdn.example.com/app.css",
								},
							},
							{
								type: 2,
								tagName: "img",
								attributes: { src: "/img/photo.jpg" },
							},
						],
					},
				},
			}),
		]

		const urls = selectAssets(events, assets, PAGE).map(
			(selected) => selected.url,
		)

		expect(urls).toEqual([
			"https://www.dev.shop.test/img/photo.jpg",
			"https://cdn.example.com/app.css",
			"https://cdn.example.com/fonts/roboto.woff2",
		])
	})
})
