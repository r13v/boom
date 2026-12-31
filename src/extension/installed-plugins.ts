import { browser } from "wxt/browser"
import {
	type PluginData,
	type PluginFile,
	withFile,
} from "../shared/plugin-data.ts"

/** The files of runtime plugins that the user installed; `storage.local`, written by the plugins page. */
const PLUGINS_KEY = "plugin-files"

export async function readInstalledPlugins(): Promise<PluginFile[]> {
	const stored = await browser.storage.local.get(PLUGINS_KEY)
	const list = stored[PLUGINS_KEY]

	return Array.isArray(list) ? list : []
}

export const writeInstalledPlugins = (list: PluginFile[]) =>
	browser.storage.local.set({ [PLUGINS_KEY]: list })

/** A newer file may bring a plugin name that another installed file has: the later file of the list stays. */
export const withoutDoubles = (files: PluginFile[]) =>
	files.reduce<PluginFile[]>(withFile, [])

/**
 * The file of a plugin by its link, with the cookies of the user: a link may point into a private repository.
 * The file runs in every armed page, so the link is https; localhost is for the author of a plugin.
 */
export async function loadPlugin(url: string) {
	const { protocol, hostname } = new URL(url)
	if (protocol !== "https:" && hostname !== "localhost")
		throw new Error("The link of a plugin starts with https://")

	const response = await fetch(url, {
		credentials: "include",
		cache: "no-store",
	})
	if (!response.ok) throw new Error(`${url} answered ${response.status}`)

	return response.text()
}

/**
 * Reads every linked file again. A newer file replaces the installed one; a link that fails, or a file that is not
 * a file of plugins, keeps the installed file and says why in `updateError`.
 */
export const refreshedPlugins = (
	installed: PluginFile[],
	load: (url: string) => Promise<string>,
	describe: (source: string) => Promise<PluginData[]>,
) =>
	Promise.all(
		installed.map(
			async ({ updateError: _, ...plugin }): Promise<PluginFile> => {
				if (!plugin.url) return plugin

				try {
					const source = await load(plugin.url)
					if (source === plugin.source) return plugin

					return { ...plugin, source, plugins: await describe(source) }
				} catch (error) {
					return {
						...plugin,
						updateError: error instanceof Error ? error.message : String(error),
					}
				}
			},
		),
	)
