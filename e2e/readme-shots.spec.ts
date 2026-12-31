import { resolve } from "node:path"
import { chromium, test } from "@playwright/test"
import { openInViewer } from "./extension.ts"

/**
 * The screenshots of README.md: the demo report of the site (`demo-report.spec.ts`), opened in the viewer. They go
 * to docs/readme-*.png in the light scheme; nothing is asserted.
 */
test.skip(
	!process.env.BOOM_README_SHOTS,
	"Set BOOM_README_SHOTS=1 to retake the README screenshots",
)

const DOCS = resolve("docs")
const DEMO_REPORT = resolve("src/viewer/public/demo.boom.zip")

test("readme screenshots", async () => {
	const browser = await chromium.launch()
	const viewer = await browser.newPage({
		viewport: { width: 1440, height: 900 },
		colorScheme: "light",
	})
	await openInViewer(viewer, DEMO_REPORT)
	await viewer.locator(".player-stage iframe").first().waitFor()
	await viewer.getByRole("slider", { name: "Replay position" }).press("End")
	await viewer.waitForTimeout(1500)

	await viewer.locator(".tab", { hasText: "Info" }).click()
	await viewer.waitForTimeout(500)
	await viewer.screenshot({ path: `${DOCS}/readme-report.png` })

	await viewer.locator(".tab", { hasText: "Network" }).click()
	await viewer
		.getByRole("searchbox", {
			name: "Filter by URL, GraphQL operation or trace ID",
		})
		.fill("/api/promo")
	await viewer.locator(".timed-list .row-body").first().click()
	await viewer.locator(".chip", { hasText: "Response" }).click()
	await viewer.waitForTimeout(500)
	await viewer.screenshot({ path: `${DOCS}/readme-network.png` })
	await browser.close()
})
