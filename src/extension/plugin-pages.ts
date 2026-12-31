import { browser } from "wxt/browser"
import type { PluginStore } from "../viewer/plugins/runtime-plugins.tsx"
import {
	loadPlugin,
	readInstalledPlugins,
	writeInstalledPlugins,
} from "./installed-plugins.ts"
import type { PluginsRequest } from "./messages.ts"

/** The page of the plugin frame in the extension, where the file of a runtime plugin runs. */
export const PLUGIN_FRAME_URL = browser.runtime.getURL(
	// WXT types only the pages of its entrypoints; a hook in `wxt.config.ts` adds this one.
	"/plugin-frame.html" as Parameters<typeof browser.runtime.getURL>[0],
)

/** The store of the extension pages: `storage.local`, which the background reads when it arms a tab. */
export const extensionPluginStore: PluginStore = {
	read: readInstalledPlugins,
	write: writeInstalledPlugins,
	links: {
		load: loadPlugin,
		refresh: async () => {
			const answer: { error?: string } | undefined =
				await browser.runtime.sendMessage({
					type: "refresh-plugins",
				} satisfies PluginsRequest)
			if (answer?.error) throw new Error(answer.error)
		},
	},
}
