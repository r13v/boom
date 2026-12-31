import { resolve } from "node:path"
import react from "@vitejs/plugin-react"
import { defineConfig } from "wxt"

export default defineConfig({
	srcDir: "src",
	entrypointsDir: "extension/entrypoints",
	// The files that WXT copies into the extension live next to the sources.
	publicDir: "src/public",
	// Explicit imports keep Biome, Knip and tsc independent of generated globals.
	imports: false,
	// The editor page renders the report viewer components; the URL of the viewer site comes from the environment of the build.
	vite: () => ({
		plugins: [react()],
		define: {
			__BOOM_UPDATES_URL__: JSON.stringify(process.env.BOOM_UPDATES_URL ?? ""),
		},
	}),
	hooks: {
		// The page of the plugin frame is one file for the extension and for the site (`vite.frame.config.ts`).
		"build:publicAssets": (_, assets) => {
			assets.push({
				absoluteSrc: resolve("src/plugin-frame/plugin-frame.html"),
				relativeDest: "plugin-frame.html",
			})
		},
	},
	manifest: {
		// The title of the Chrome Web Store listing; Chrome shows the short name where space is tight.
		name: "boom: bug reports with replay",
		short_name: "boom",
		// The file of a runtime plugin runs only in this page: no extension API, no origin, no network.
		sandbox: { pages: ["plugin-frame.html"] },
		content_security_policy: {
			sandbox:
				"sandbox allow-scripts; default-src 'none'; script-src 'self' 'unsafe-eval'; style-src 'unsafe-inline'; img-src data:",
		},
		// CI gives every build a higher version, so the updater and the extension can tell builds apart.
		...(process.env.BOOM_VERSION && { version: process.env.BOOM_VERSION }),
		description:
			"Bug reports for QA: replay, console, network and app state in one report file.",
		// A linked runtime plugin may live on any host, a private one included.
		host_permissions: ["<all_urls>"],
		permissions: [
			"alarms",
			"debugger",
			"downloads",
			"offscreen",
			"storage",
			"tabCapture",
			"tabs",
			"unlimitedStorage",
		],
		commands: {
			_execute_action: { suggested_key: { default: "Alt+Shift+B" } },
			"save-instant-replay": {
				suggested_key: { default: "Alt+Shift+X" },
				description:
					"Open the last minutes of the armed tab to trim, comment and export",
			},
			"take-screenshot": {
				suggested_key: { default: "Alt+Shift+S" },
				description: "Take a screenshot of the armed tab into the report",
			},
		},
	},
})
