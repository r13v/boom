import type { eventWithTime } from "@rrweb/types"
import { describe, expect, it } from "vitest"
import type { ReplayAsset } from "../../shared/report.ts"
import { createAssetResolver, serveEventsOffline } from "./offline-assets.ts"

const PAGE = "https://www.dev.shop.test/hotel/"
const assets: ReplayAsset[] = [
	{
		url: "https://www.dev.shop.test/img/logo.svg",
		mimeType: "image/svg+xml",
		body: { data: "<svg/>", base64: false, size: 6, truncated: false },
	},
	{
		url: "https://cdn.example.com/css/app.css",
		mimeType: "text/css",
		body: {
			data: "body{background:url(../font/bg.png)}",
			base64: false,
			size: 36,
			truncated: false,
		},
	},
	{
		url: "https://cdn.example.com/font/bg.png",
		mimeType: "image/png",
		body: { data: "iVBORw0K", base64: true, size: 6, truncated: false },
	},
]

const meta = {
	type: 4,
	timestamp: 1,
	data: { href: PAGE, width: 1440, height: 900 },
}
const snapshot = {
	type: 2,
	timestamp: 1,
	data: {
		node: {
			type: 0,
			childNodes: [
				{
					type: 2,
					tagName: "img",
					attributes: { src: "/img/logo.svg" },
					childNodes: [],
				},
				{
					type: 2,
					tagName: "img",
					attributes: { src: "https://ads.example.com/pixel.gif" },
					childNodes: [],
				},
				{
					type: 2,
					tagName: "link",
					attributes: {
						rel: "stylesheet",
						href: "https://cdn.example.com/css/app.css",
					},
					childNodes: [],
				},
				{
					type: 2,
					tagName: "link",
					attributes: {
						rel: "preload",
						as: "script",
						href: "https://cdn.example.com/js/app.js",
					},
					childNodes: [],
				},
				{
					type: 2,
					tagName: "a",
					attributes: { href: "/orders/" },
					childNodes: [],
				},
			],
		},
	},
}

function nodes(events: eventWithTime[]) {
	const data = events[1]?.data as unknown as
		| { node: { childNodes: { attributes: Record<string, string> }[] } }
		| undefined

	return data?.node.childNodes.map((node) => node.attributes) ?? []
}

describe("offline replay", () => {
	it("serves stored assets as local URLs and empties every other resource URL [RPT-1]", async () => {
		const [logo, pixel, stylesheet, , link] = nodes(
			serveEventsOffline(
				[meta, snapshot] as eventWithTime[],
				createAssetResolver(assets),
				PAGE,
			),
		)

		// An image is a blob: URL, so a rebuilt DOM reuses the decoded file instead of parsing a long data: URL.
		expect(logo?.src?.startsWith("blob:")).toBe(true)
		const svg = await fetch(logo?.src ?? "").then((response) => response.text())
		expect(svg).toBe("<svg/>")
		expect(pixel?.src).toBe("")
		expect(stylesheet?.href?.startsWith("data:text/css;base64,")).toBe(true)
		expect(link?.href).toBe("/orders/")
	})

	it("resolves url() inside a stored stylesheet against the stylesheet URL", () => {
		const resolver = createAssetResolver(assets)
		const css = atob(
			resolver
				.resolve("https://cdn.example.com/css/app.css", PAGE)
				.replace("data:text/css;base64,", ""),
		)

		// The image of the stylesheet is the stored image, not the network URL relative to the page.
		const image = resolver.resolve("https://cdn.example.com/font/bg.png", PAGE)
		expect(image.startsWith("blob:")).toBe(true)
		expect(css).toBe(`body{background:url("${image}")}`)
	})

	it("leaves no resource hint with an empty href, so the browser does not warn about it", () => {
		const [, , stylesheet, preload] = nodes(
			serveEventsOffline(
				[meta, snapshot] as eventWithTime[],
				createAssetResolver(assets),
				PAGE,
			),
		)

		expect(preload).toEqual({ as: "script", href: "" })
		expect(stylesheet?.rel).toBe("stylesheet")
	})
})
