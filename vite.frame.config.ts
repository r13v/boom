import { copyFile } from "node:fs/promises"
import { defineConfig } from "vite"

/**
 * Builds the plugin frame of the viewer site: the page and one classic script. A frame without an origin cannot
 * load a module script of the site without CORS headers, which a static host may not send.
 */
export default defineConfig({
	publicDir: false,
	build: {
		outDir: "dist/viewer",
		emptyOutDir: false,
		lib: {
			entry: "src/plugin-frame/site.ts",
			formats: ["iife"],
			name: "boomPluginFrame",
			fileName: () => "plugin-frame.js",
		},
	},
	plugins: [
		{
			name: "plugin-frame-page",
			closeBundle: () =>
				copyFile(
					"src/plugin-frame/plugin-frame.html",
					"dist/viewer/plugin-frame.html",
				),
		},
	],
})
