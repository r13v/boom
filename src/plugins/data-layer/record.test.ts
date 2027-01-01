import { describe, expect, it } from "vitest"
import { installPlugins } from "../../recorder/plugin-host.ts"
import type { ReportEvent } from "../../shared/report.ts"
import { dataLayerPlugin } from "./record.ts"

type LayerWindow = Window & { dataLayer: unknown[] }

function recordInto(events: ReportEvent[]) {
	const page = {} as LayerWindow
	installPlugins([dataLayerPlugin], page, (event) => events.push(event))

	return page
}

function pushes(events: ReportEvent[]) {
	return events.flatMap((event) =>
		event.kind === "plugin" && event.type === "push" ? [event.data] : [],
	)
}

/** What gtm.js does when it loads: it keeps the push it read and puts its own function on the array. */
function loadGtm(layer: unknown[], processed: unknown[]) {
	const previousPush = layer.push
	layer.push = function gtmPush(...items: unknown[]) {
		const length = previousPush.apply(layer, items)
		processed.push(...items)

		return length
	}
}

describe("data-layer plugin", () => {
	it("records pushes before and after GTM replaces push, each once, and GTM still gets them", () => {
		const events: ReportEvent[] = []
		const page = recordInto(events)
		const processed: unknown[] = []

		page.dataLayer = page.dataLayer || [{ event: "gtm.js" }]
		page.dataLayer.push({ event: "shop.page" })
		loadGtm(page.dataLayer, processed)
		page.dataLayer.push({ event: "shop.click", "shop.click.target": "book" })

		expect(pushes(events)).toEqual([
			{ event: "gtm.js" },
			{ event: "shop.page" },
			{ event: "shop.click", "shop.click.target": "book" },
		])
		expect(processed).toEqual([
			{ event: "shop.click", "shop.click.target": "book" },
		])
		expect(page.dataLayer).toHaveLength(3)
	})

	it("passes the push to the page when an item cannot be recorded [PLG-1]", () => {
		const events: ReportEvent[] = []
		const page = recordInto(events)
		const unserializable = {
			toJSON() {
				throw new Error("cyclic")
			},
		}
		page.dataLayer = []

		expect(page.dataLayer.push(unserializable)).toBe(1)
		expect(page.dataLayer).toEqual([unserializable])
	})
})
