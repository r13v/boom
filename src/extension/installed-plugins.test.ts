import { describe, expect, it } from "vitest"
import type { PluginFile } from "../shared/plugin-data.ts"
import { loadPlugin, refreshedPlugins } from "./installed-plugins.ts"

const data = (name: string, version: string) => ({
	name,
	version,
	records: true,
	describes: false,
})
const linked: PluginFile = {
	url: "https://plugins.example/shop.js",
	source: "v1",
	plugins: [data("shop", "1")],
}
const describeFile = async (source: string) => {
	if (source === "broken") throw new Error("The file did not call boom.plugin")

	return [data("shop", source.slice(1))]
}

describe("refresh of linked plugins", () => {
	it("takes a newer file of a link and leaves a plugin that came as a file alone", async () => {
		const file: PluginFile = {
			source: "local",
			plugins: [data("local", "1")],
		}

		expect(
			await refreshedPlugins([linked, file], async () => "v2", describeFile),
		).toEqual([{ ...linked, source: "v2", plugins: [data("shop", "2")] }, file])
	})

	it("keeps the installed file and says why when the link fails or gives a file that is not a plugin [PLG-6]", async () => {
		const offline = await refreshedPlugins(
			[linked],
			async () => Promise.reject(new Error("offline")),
			describeFile,
		)
		expect(offline).toEqual([{ ...linked, updateError: "offline" }])

		expect(
			await refreshedPlugins(offline, async () => "broken", describeFile),
		).toEqual([{ ...linked, updateError: "The file did not call boom.plugin" }])
	})

	it("forgets the failure once the link answers again", async () => {
		expect(
			await refreshedPlugins(
				[{ ...linked, updateError: "offline" }],
				async () => "v1",
				describeFile,
			),
		).toEqual([linked])
	})

	it("refuses a link that is not https, because the file runs in every armed page [PLG-5]", async () => {
		await expect(loadPlugin("http://plugins.example/shop.js")).rejects.toThrow(
			"https://",
		)
	})
})
