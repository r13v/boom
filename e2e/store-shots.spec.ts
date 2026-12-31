import { readFile } from "node:fs/promises"
import { resolve } from "node:path"
import { chromium, type Page, test } from "@playwright/test"
import { openInViewer, VIEWER_URL } from "./extension.ts"

/**
 * The pictures of the Chrome Web Store listing (`store-listing.md`): the demo report of the site in the viewer, the
 * start page and the small promo tile. They go to docs/store in the sizes that the store asks for; nothing is asserted.
 */
test.skip(
	!process.env.BOOM_STORE_SHOTS,
	"Set BOOM_STORE_SHOTS=1 to retake the pictures of the store listing",
)

const STORE = resolve("docs/store")
const DEMO_REPORT = resolve("src/viewer/public/demo.boom.zip")
const SCREENSHOT = { width: 1280, height: 800 }
const TILE = { width: 440, height: 280 }

async function shootTab(viewer: Page, tab: string, file: string) {
	await viewer.locator(".tab", { hasText: tab }).click()
	await viewer.waitForTimeout(500)
	await viewer.screenshot({ path: `${STORE}/${file}.png` })
}

test("store pictures", async () => {
	const browser = await chromium.launch()
	const viewer = await browser.newPage({
		viewport: SCREENSHOT,
		colorScheme: "light",
	})
	await openInViewer(viewer, DEMO_REPORT)
	await viewer.locator(".player-stage iframe").first().waitFor()
	await viewer.getByRole("slider", { name: "Replay position" }).press("End")
	await viewer.waitForTimeout(1500)
	await shootTab(viewer, "Info", "1-report")

	await viewer.locator(".tab", { hasText: "Network" }).click()
	await viewer
		.getByRole("searchbox", {
			name: "Filter by URL, GraphQL operation or trace ID",
		})
		.fill("/api/promo")
	await viewer.locator(".timed-list .row-body").first().click()
	await viewer.locator(".chip", { hasText: "Response" }).click()
	await shootTab(viewer, "Network", "2-network")
	await shootTab(viewer, "Console", "3-console")
	await shootTab(viewer, "Actions", "4-actions")

	const start = await browser.newPage({ viewport: SCREENSHOT })
	await start.goto(VIEWER_URL)
	await start.waitForTimeout(1500)
	await start.screenshot({ path: `${STORE}/5-start-page.png` })

	const [icon, font] = await Promise.all([
		readFile(resolve("src/public/icon.svg"), "utf8"),
		readFile(resolve("src/viewer/fonts/league-spartan-700-latin.woff2")),
	])
	const tile = await browser.newPage({ viewport: TILE })
	await tile.setContent(`<style>
		@font-face { font-family: w; src: url(data:font/woff2;base64,${font.toString("base64")}); }
		body { margin: 0; height: 100vh; display: grid; place-content: center; justify-items: center; gap: 14px;
			background: radial-gradient(circle at 50% 0, #2a1114, #09090b 70%); color: #fafafa; font-family: system-ui; }
		div { display: flex; align-items: center; gap: 14px; font: 700 64px / 1 w; }
		svg { width: 72px; height: 72px; margin-top: -10px; }
		p { margin: 0; font-size: 17px; color: #a1a1aa; }
	</style><div>${icon}boom</div><p>The bug is already recorded</p>`)
	await tile.evaluate(() => document.fonts.ready)
	await tile.screenshot({ path: `${STORE}/promo-tile.png` })
	await browser.close()
})
