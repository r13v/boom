import { resolve } from "node:path"
import { chromium, expect, type Page, test } from "@playwright/test"
import {
	type Harness,
	isForeignRequest,
	launchWithExtension,
	openInViewer,
	readDownloadedReport,
	sendToBackground,
	tabIdOf,
	VIEWER_URL,
} from "./extension.ts"
import { DEMO_HOST } from "./fixtures/demo/api.ts"

const SHOP_PLUGIN = resolve("e2e/fixtures/plugins/shop.boom.js")
const BROKEN_PLUGIN = resolve("e2e/fixtures/plugins/broken.boom.js")
const PROBE_PLUGIN = resolve("e2e/fixtures/plugins/probe.boom.js")
const SHOP = `http://${DEMO_HOST}/`

let harness: Harness
let saved: { file: string; bugDraft: string }

async function buyWithPromo(page: Page) {
	await page.getByRole("button", { name: "Add to cart" }).first().click()
	await page.getByLabel("Promo code").fill("TEA10")
	await page.getByRole("button", { name: "Apply" }).click()
	await page.waitForTimeout(1000)
}

test.beforeAll(async () => {
	harness = await launchWithExtension({
		args: [`--host-resolver-rules=MAP ${DEMO_HOST} localhost:4410`],
		plugins: [SHOP_PLUGIN],
	})

	const page = await harness.context.newPage()
	await page.goto(SHOP)
	const tabId = await tabIdOf(harness, `${SHOP}*`)
	await sendToBackground(harness, { type: "arm", tabId, reload: true })
	await page.waitForLoadState("load")
	await buyWithPromo(page)
	const state = await sendToBackground(harness, {
		type: "save-instant-replay",
		tabId,
	})
	expect(state.error).toBeUndefined()
	await sendToBackground(harness, { type: "disarm", tabId })
	await page.close()
	const { file } = await readDownloadedReport(harness)
	saved = { file, bugDraft: state.lastReport?.bugDraft ?? "" }
})

test.afterAll(async () => {
	await harness.close()
})

test("a plugin file installed in the extension records in the page, and its file goes into the report [PLG-13]", async () => {
	const { report, plugins } = await readDownloadedReport(harness)

	expect(
		report.events.find(
			(event) => event.kind === "plugin" && event.plugin === "shop",
		),
	).toMatchObject({ type: "promo", data: { code: "TEA10" } })
	expect(
		report.events.findLast(
			(event) =>
				event.kind === "snapshot" &&
				event.plugin === "shop" &&
				event.key === "cart",
		),
	).toMatchObject({ value: { sencha: 1 } })
	// The plugin is in the page before the replay starts: its first snapshot is not later than the first DOM event.
	const first = (kind: string) =>
		report.events.find((event) => event.kind === kind)?.t ?? Number.NaN
	expect(first("snapshot")).toBeLessThanOrEqual(first("dom"))
	expect(report.plugins).toHaveProperty("shop", { version: "1" })
	expect([...plugins.keys()]).toEqual(["shop"])
	// The background has no document for the frame of the plugin: the offscreen document asked the plugin.
	expect(saved.bugDraft).toContain("cart: sencha")
})

test("the viewer runs the plugin of a report only when the user lets it, then shows its facts, its link and its tab [PLG-4]", async () => {
	const browser = await chromium.launch()
	const viewer = await browser.newPage({
		viewport: { width: 1440, height: 900 },
	})
	const foreign: string[] = []
	viewer.on("request", (request) => {
		if (isForeignRequest(request.url())) foreign.push(request.url())
	})
	await openInViewer(viewer, saved.file)
	await viewer.locator(".tab", { hasText: "Environment" }).click()
	await expect(viewer.locator(".report-plugins")).toContainText("shop")
	await expect(viewer.locator(".panel")).not.toContainText("Cart")
	await expect(viewer.locator(".tab", { hasText: "Shop" })).toHaveCount(0)

	await viewer.getByRole("button", { name: "Run for now" }).click()
	await expect(viewer.locator(".report-plugins")).toHaveCount(0)
	await viewer.locator(".tab", { hasText: "Environment" }).click()
	await viewer.getByRole("slider", { name: "Replay position" }).press("End")
	await expect(viewer.locator(".panel")).toContainText("sencha")
	await expect(
		viewer.getByRole("link", { name: "Logs of the request" }),
	).toHaveAttribute("href", "https://logs.shop.example/?request=req_7f3a91c2")

	await viewer.locator(".tab", { hasText: "Shop" }).click()
	const tab = viewer.frameLocator(".plugin-tab iframe")
	await expect(tab.locator("li")).toHaveText("TEA10")
	// The second read of one call: the report stays open until an asynchronous `render` ends.
	await expect(tab.locator("h3")).toContainText("sencha")
	expect(foreign).toEqual([])
	await browser.close()
})

test("a plugin installed in the viewer stays after a reload and runs without a question; a broken file is not installed [PLG-7]", async () => {
	const browser = await chromium.launch()
	const viewer = await browser.newPage({
		viewport: { width: 1440, height: 900 },
	})
	await openInViewer(viewer, saved.file)
	await viewer.getByRole("button", { name: "More report actions" }).click()
	await viewer.getByRole("menuitem", { name: /Plugins/ }).click()
	await viewer.getByLabel("Add a plugin file").setInputFiles(BROKEN_PLUGIN)
	await expect(viewer.locator(".plugins-manager .warning")).toContainText(
		"missingFunction",
	)
	await viewer.getByLabel("Add a plugin file").setInputFiles(SHOP_PLUGIN)
	await expect(viewer.locator(".plugins-item")).toContainText(
		"shop 1 records the page, describes the stand, has a tab",
	)

	await viewer.reload()
	await openInViewer(viewer, saved.file)
	await expect(viewer.locator(".player-stage iframe").first()).toBeVisible()
	await expect(viewer.locator(".report-plugins")).toHaveCount(0)
	await expect(viewer.locator(".tab", { hasText: "Shop" })).toBeVisible()
	await browser.close()
})

test("the frame of a plugin cannot send a request [PLG-3]", async () => {
	const browser = await chromium.launch()
	const viewer = await browser.newPage()
	const leaks: string[] = []
	viewer.on("request", (request) => {
		if (request.url().includes("/leak")) leaks.push(request.url())
	})
	await openInViewer(viewer, saved.file)
	await viewer.getByRole("button", { name: "More report actions" }).click()
	await viewer.getByRole("menuitem", { name: /Plugins/ }).click()
	await viewer.getByLabel("Add a plugin file").setInputFiles(PROBE_PLUGIN)
	await viewer.getByRole("button", { name: "Close" }).click()
	await viewer.locator(".tab", { hasText: "Probe" }).click()
	await expect(
		viewer.frameLocator(".plugin-tab iframe").locator("body"),
	).toHaveText("blocked")
	expect(leaks).toEqual([])
	// The other plugin of the same file draws its own tab.
	await viewer.locator(".tab", { hasText: "Notes" }).click()
	await expect(
		viewer.frameLocator(".plugin-tab iframe").locator("body"),
	).toHaveText("the second plugin of the file")
	await browser.close()
})

test("offline the viewer opens the report and says that its plugin did not start", async () => {
	const browser = await chromium.launch()
	const context = await browser.newContext()
	const viewer = await context.newPage()
	await viewer.goto(VIEWER_URL)
	await viewer.evaluate(() => navigator.serviceWorker.ready)
	await context.setOffline(true)
	await openInViewer(viewer, saved.file)
	await viewer.getByRole("button", { name: "Run for now" }).click()
	// The service worker of the site does not serve a sandboxed frame, so a plugin needs the network.
	await expect(viewer.locator(".plugin-failure")).toContainText(
		"The plugins did not start (shop)",
		{ timeout: 20_000 },
	)
	await expect(viewer.locator(".player-stage iframe")).toBeVisible()
	await browser.close()
})

test("a file of two plugins added by its link gets the newer file of the link", async () => {
	const page = await harness.context.newPage()
	await page.goto(new URL("/options.html", harness.control.url()).href)
	await page
		.getByLabel("Link to a plugin file")
		.fill("http://localhost:4410/plugins/linked.boom.js")
	await page.getByRole("button", { name: "Add by link" }).click()
	const linked = page.locator(".plugins-item", { hasText: "linked" })
	await expect(linked).toContainText("linked 1")
	await expect(linked).toContainText("linked-tools 1")

	// The background reads the link, and the offscreen document says what the new file is.
	await page.getByRole("button", { name: "Check for updates" }).click()
	await expect(linked).toContainText("linked 2")
	await linked.getByRole("button", { name: "Remove" }).click()
	await page.close()
})

test("the editor of the extension runs the installed plugin in a plugin frame [PLG-2]", async () => {
	const page = await harness.context.newPage()
	await page.goto(`${SHOP}?editor`)
	const tabId = await tabIdOf(harness, `${SHOP}?editor*`)
	await sendToBackground(harness, { type: "arm", tabId, reload: true })
	await page.waitForLoadState("load")
	await buyWithPromo(page)
	const [editor] = await Promise.all([
		harness.context.waitForEvent("page"),
		sendToBackground(harness, { type: "open-editor", tabId }),
	])
	await sendToBackground(harness, { type: "disarm", tabId })

	await editor.locator(".tab", { hasText: "Environment" }).click()
	await editor.getByRole("slider", { name: "Replay position" }).press("End")
	await expect(editor.locator(".panel")).toContainText("sencha")
	await editor.locator(".tab", { hasText: "Shop" }).click()
	await expect(
		editor.frameLocator(".plugin-tab iframe").locator("li"),
	).toHaveText("TEA10")
})
