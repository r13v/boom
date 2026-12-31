import react from "@vitejs/plugin-react"
import { defineConfig } from "vite"

// Builds the report viewer as a static site, which the Pages workflow publishes.
export default defineConfig({
	root: "src/viewer",
	// Relative URLs: the Pages site and e2e serve the viewer from different paths.
	base: "./",
	plugins: [react()],
	define: {
		__BOOM_REPO_URL__: JSON.stringify(process.env.BOOM_REPO_URL ?? ""),
		__BOOM_INSTALL_SCRIPTS__: JSON.stringify(
			Boolean(process.env.BOOM_INSTALL_SCRIPTS),
		),
	},
	build: {
		outDir: "../../dist/viewer",
		emptyOutDir: true,
	},
})
