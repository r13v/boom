import type { KnipConfig } from "knip"

export default {
	// The Knip WXT plugin looks only at ./entrypoints and ignores srcDir/entrypointsDir.
	wxt: false,
	entry: [
		"src/extension/entrypoints/**/*.{ts,tsx,html}",
		"src/viewer/index.html",
		// The plugin contract: plugins outside the core use its exports.
		"src/shared/plugin.ts",
		// `e2e/fixtures/server.ts` bundles it by path.
		"e2e/fixtures/tanstack-query/app.ts",
	],
	project: ["src/**/*.{ts,tsx}", "boom.plugins.ts"],
} satisfies KnipConfig
