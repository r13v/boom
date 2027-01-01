import { describe, expect, it } from "vitest"
import type { Plugin } from "./plugin.ts"
import { dataOf, type PluginFile, pluginOf, withFile } from "./plugin-data.ts"

describe("plugin data", () => {
	const plugin: Plugin = {
		name: "shop",
		version: "2",
		firstParty: ["shopcdn.test"],
		identifiers: [{ kind: "order", label: "Order", pattern: /order_(\w+)/gi }],
		cookies: { routing: /^backend_/ },
		sentry: [{ host: "sentry.shop.test", organization: "shop" }],
		record: () => {},
		tab: { title: "Shop", render: () => {} },
	}

	it("survives JSON, so a context that never runs the file reads the same patterns [PLG-2]", () => {
		const read = pluginOf(JSON.parse(JSON.stringify(dataOf(plugin))))

		expect(read.identifiers?.[0]?.pattern).toEqual(/order_(\w+)/gi)
		expect(read.cookies?.routing?.test("backend_api")).toBe(true)
		expect(read.cookies?.display).toBeUndefined()
		expect(read).toMatchObject({
			name: "shop",
			version: "2",
			firstParty: ["shopcdn.test"],
			sentry: [{ host: "sentry.shop.test", organization: "shop" }],
		})
	})

	it("says which parts of the plugin are code", () => {
		expect(dataOf(plugin)).toMatchObject({
			records: true,
			describes: false,
			tab: "Shop",
		})
	})

	it("refuses a file that declares no name or a pattern that is not a RegExp [PLG-7]", () => {
		expect(() => dataOf({ version: "1" } as Plugin)).toThrow("no name")
		expect(() =>
			dataOf({
				name: "shop",
				version: "1",
				identifiers: [{ kind: "order", label: "Order", pattern: "order" }],
			} as unknown as Plugin),
		).toThrow()
	})

	it("keeps one file per link and one plugin per name when a file is installed [PLG-8]", () => {
		const file = (
			source: string,
			names: string[],
			url?: string,
		): PluginFile => ({
			source,
			plugins: names.map((name) => ({
				name,
				version: "1",
				records: false,
				describes: false,
			})),
			...(url && { url }),
		})
		const other = file("other", ["mobx-tools"])
		const linked = file("v1", ["shop"], "https://plugins.example/shop.js")
		const newer = file(
			"v2",
			["shop", "cart"],
			"https://plugins.example/shop.js",
		)

		expect(withFile([other, linked, file("cart", ["cart"])], newer)).toEqual([
			other,
			newer,
		])
	})
})
