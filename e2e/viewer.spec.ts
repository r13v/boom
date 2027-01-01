import { readFile } from "node:fs/promises"
import { join } from "node:path"
import { chromium, expect, type Page, test } from "@playwright/test"
import {
	type Harness,
	launchWithExtension,
	openInViewer,
	openReport,
	readDownloadedReport,
	sendToBackground,
	tabIdOf,
	VIEWER_URL,
} from "./extension.ts"

let harness: Harness

test.beforeAll(async () => {
	harness = await launchWithExtension()
})

test.afterAll(async () => {
	await harness.close()
})

async function replayImageWidth(viewer: Page) {
	const frame = viewer
		.frames()
		.find((candidate) => candidate !== viewer.mainFrame())
	if (!frame) return 0

	return frame.evaluate(() => document.querySelector("img")?.naturalWidth ?? 0)
}

test("a report opens in the viewer without loads beyond the viewer, CSP refusals or broken images [RPT-1]", async () => {
	const page = await harness.context.newPage()
	const url = "http://localhost:4410/redux.html"
	await page.goto(url)
	const tabId = await tabIdOf(harness, url)
	await sendToBackground(harness, { type: "arm", tabId, reload: true })
	await page.waitForLoadState("load")
	await page.fill("#promo", "SALE10")
	await page.click("#apply")
	await page.waitForTimeout(500)
	await sendToBackground(harness, { type: "save-instant-replay", tabId })
	await sendToBackground(harness, { type: "disarm", tabId })
	const { file } = await readDownloadedReport(harness)

	const { viewer, networkRequests, refused, close } = await openReport(file)
	await expect(
		viewer.locator(".tab", { hasText: "Console" }).locator(".count.error"),
	).toBeVisible()
	await viewer.locator(".tab", { hasText: "Network" }).click()
	await viewer.getByText("Errors only").click()
	await viewer
		.locator(".timed-list .row-body", { hasText: "/api/fail" })
		.click()
	await expect(viewer.locator(".details")).toContainText("/api/fail")
	await viewer.locator(".chip", { hasText: "Response" }).click()
	await expect(viewer.locator(".details .body")).toContainText("promo_expired")
	const harDownload = viewer.waitForEvent("download")
	await viewer.locator(".chip", { hasText: "Download HAR" }).click()
	const harPath = await (await harDownload).path()
	const har = JSON.parse(await readFile(harPath, "utf8"))
	expect(
		har.log.entries.find((entry: { request: { url: string } }) =>
			entry.request.url.endsWith("/api/fail"),
		),
	).toMatchObject({
		response: { status: 500, content: { text: '{"error":"promo_expired"}' } },
	})
	await viewer.getByRole("button", { name: "Play", exact: true }).click()
	await viewer.waitForTimeout(1500)
	await viewer.screenshot({ path: join(test.info().outputDir, "viewer.png") })

	expect(await replayImageWidth(viewer)).toBeGreaterThan(0)
	expect(networkRequests).toEqual([])
	expect(refused).toEqual([])
	await close()
})

test("the end of the replay shows the last DOM change, the moment when QA saved", async () => {
	const page = await harness.context.newPage()
	// Its own URL: tabIdOf would find the redux.html tab of the first test in the shared browser.
	const url = "http://localhost:4410/redux.html?last-change"
	await page.goto(url)
	const tabId = await tabIdOf(harness, url)
	await sendToBackground(harness, { type: "arm", tabId, reload: true })
	await page.waitForLoadState("load")
	await page.waitForTimeout(500)
	// No mouse: a later mousemove would become the last event and hide the loss of the change.
	await page.evaluate(() => {
		const count = document.getElementById("count")
		if (count) count.textContent = "error shown"
	})
	await page.waitForTimeout(500)
	await sendToBackground(harness, { type: "save-instant-replay", tabId })
	await sendToBackground(harness, { type: "disarm", tabId })
	const { file } = await readDownloadedReport(harness)

	const { viewer, close } = await openReport(file)
	await viewer.getByRole("slider", { name: "Replay position" }).press("End")
	const replay = viewer.frameLocator(".player-stage iframe").first()
	await expect(replay.locator("#count")).toHaveText("error shown")
	await close()
})

test("past the last DOM change of a tab the playing replay keeps its DOM, so images do not blink", async () => {
	const page = await harness.context.newPage()
	// A URL of its own: `tabIdOf` must not find the redux.html tab of an earlier test.
	const url = "http://localhost:4410/redux.html?idle-end"
	await page.goto(url)
	const tabId = await tabIdOf(harness, url)
	await sendToBackground(harness, { type: "arm", tabId, reload: true })
	await page.waitForLoadState("load")
	await page.waitForTimeout(500)
	await page.evaluate(() => {
		const count = document.getElementById("count")
		if (count) count.textContent = "error shown"
	})
	// No DOM events until the save: the timeline goes on past the end of the tab replay.
	await page.waitForTimeout(3000)
	await sendToBackground(harness, { type: "save-instant-replay", tabId })
	await sendToBackground(harness, { type: "disarm", tabId })
	const { file } = await readDownloadedReport(harness)

	const { viewer, close } = await openReport(file)
	await viewer.getByRole("button", { name: "Play", exact: true }).click()
	const replay = viewer.frameLocator(".player-stage iframe").first()
	await expect(replay.locator("#count")).toHaveText("error shown")
	// A rebuild of the replay DOM replaces the element and drops the mark.
	await replay
		.locator("#count")
		.evaluate((element) => element.setAttribute("data-mark", ""))
	await viewer.waitForTimeout(1000)

	await expect(replay.locator("#count[data-mark]")).toBeVisible()
	await close()
})

test("Instant Replay of a page loaded before the window keeps its state snapshot and images [PLG-12]", async () => {
	const page = await harness.context.newPage()
	const url = "http://localhost:4410/redux.html?instant-replay"
	await page.goto(url)
	const tabId = await tabIdOf(harness, url)
	await sendToBackground(harness, {
		type: "arm",
		tabId,
		reload: true,
		replayMs: 2000,
	})
	await page.waitForLoadState("load")
	// The trim runs every 10 s; waiting past it proves the buffer keeps the old snapshot and asset.
	await page.waitForTimeout(12_000)
	// A click that changes no state: the only state snapshot is the one of the page load, older than the window.
	await page.click("#apply")
	await page.waitForTimeout(500)
	await sendToBackground(harness, { type: "save-instant-replay", tabId })
	await sendToBackground(harness, { type: "disarm", tabId })
	const { file, report } = await readDownloadedReport(harness)

	expect(
		report.events.find(
			(event) => event.kind === "snapshot" && event.plugin === "redux",
		),
	).toMatchObject({ value: { items: 0 } })
	expect(
		report.events.some(
			(event) => event.kind === "network" && event.url.endsWith("/pattern.svg"),
		),
	).toBe(false)
	// rrweb inlines the same-origin stylesheet into the snapshot, so the image it references is the asset to keep.
	expect(report.assets.map((asset) => asset.url)).toEqual([
		"http://localhost:4410/pattern.svg",
	])

	const { viewer, refused, close } = await openReport(file)
	expect(await replayImageWidth(viewer)).toBeGreaterThan(0)
	expect(refused).toEqual([])
	await close()
})

test("the report search finds a response body value and opens the request; State shows what each action changed", async () => {
	const page = await harness.context.newPage()
	// A URL of its own: `tabIdOf` must not find the redux.html tab of an earlier test.
	const url = "http://localhost:4410/redux.html?search"
	await page.goto(url)
	const tabId = await tabIdOf(harness, url)
	await sendToBackground(harness, { type: "arm", tabId, reload: true })
	await page.waitForLoadState("load")
	await page.fill("#promo", "SALE10")
	await page.click("#apply")
	for (let click = 0; click < 3; click++) {
		await page.click("#search")
		// Snapshots are throttled to one per second; wait for the trailing one.
		await page.waitForTimeout(1100)
	}
	await sendToBackground(harness, { type: "save-instant-replay", tabId })
	await sendToBackground(harness, { type: "disarm", tabId })
	await page.close()
	const { file } = await readDownloadedReport(harness)

	const { viewer, close } = await openReport(file)
	await viewer.keyboard.press("/")
	await viewer.keyboard.type("promo_expired")
	await viewer.locator(".search-result", { hasText: "Network" }).first().click()
	await expect(viewer.locator(".details")).toContainText("/api/fail")
	await viewer.locator(".search-box input").fill("Корзина")
	await expect(
		viewer.locator(".search-result", { hasText: "Page text" }).first(),
	).toBeVisible()
	await viewer.keyboard.press("Escape")

	await viewer.locator(".tab", { hasText: "State" }).click()
	await viewer.getByRole("button", { name: "Changes", exact: true }).click()
	await viewer.getByLabel("Watch a path").fill("items")
	await expect(viewer.locator(".state-change")).toHaveCount(3)
	await expect(viewer.locator(".state-change").last()).toContainText(
		"items: 2 → 3",
	)
	await close()
})

test("Compare with… lists the changed response field", async () => {
	const record = async (group: string, promo: string) => {
		// A URL of its own: `tabIdOf` must not find a tab that an earlier test left open.
		const url = `http://localhost:4410/redux.html?compare=${group}`
		const page = await harness.context.newPage()
		await page.goto(url)
		const tabId = await tabIdOf(harness, url)
		await sendToBackground(harness, { type: "arm", tabId, reload: true })
		await page.waitForLoadState("load")
		await page.fill("#promo", promo)
		await page.click("#search")
		await page.waitForTimeout(500)
		await sendToBackground(harness, { type: "save-instant-replay", tabId })
		await sendToBackground(harness, { type: "disarm", tabId })
		await page.close()

		return (await readDownloadedReport(harness)).file
	}
	const fileA = await record("control", "SALE10")
	const fileB = await record("test", "SALE20")

	const { viewer, networkRequests, close } = await openReport(fileA)
	await viewer.getByLabel("Report to compare with").setInputFiles(fileB)
	await expect(viewer.locator(".tab.active")).toHaveText("Diff")
	await expect(viewer.locator(".diff-summary")).toContainText(
		'query: "SALE10" → "SALE20"',
	)
	expect(networkRequests).toEqual([])
	await close()
})

test("the timeline marks a dead click, a slow answer and an error inside a 200 answer, and Next problem visits them in order", async () => {
	const page = await harness.context.newPage()
	const url = "http://localhost:4410/signals.html"
	await page.goto(url)
	const tabId = await tabIdOf(harness, url)
	await sendToBackground(harness, { type: "arm", tabId, reload: true })
	await page.waitForLoadState("load")
	await page.click("#dead")
	await page.waitForTimeout(1500)
	await page.click("#slow")
	await page.getByText("slow done").waitFor()
	await page.click("#graphql")
	await page.getByText("searched").waitFor()
	await page.waitForTimeout(500)
	await sendToBackground(harness, { type: "save-instant-replay", tabId })
	await sendToBackground(harness, { type: "disarm", tabId })
	await page.close()
	const { file, report } = await readDownloadedReport(harness)

	const { viewer, close } = await openReport(file)
	const signals = viewer.locator(".marker-signal")
	await expect(signals).toHaveCount(3)
	const labels = await signals.evaluateAll((marks) =>
		marks.map((mark) => mark.getAttribute("title") ?? ""),
	)
	expect(labels[0]).toContain("Nothing changed after click «Does nothing»")
	expect(labels[1]).toContain("/api/slow took")
	expect(labels[2]).toContain("with errors: Train not found")

	const time = viewer.locator(".player-time")
	const visited: string[] = []
	for (let step = 0; step < 3; step++) {
		await viewer.getByRole("button", { name: "Next problem" }).click()
		visited.push((await time.textContent()) ?? "")
	}
	const signalTimes = report.events
		.filter((event) => event.kind === "action")
		.map((event) => event.t)
	expect(signalTimes).toHaveLength(3)
	expect(new Set(visited).size).toBe(3)
	await close()
})

test("the viewer opens a report offline after one online visit of its site [RPT-14]", async () => {
	const page = await harness.context.newPage()
	const url = "http://localhost:4410/redux.html?offline-viewer"
	await page.goto(url)
	const tabId = await tabIdOf(harness, url)
	await sendToBackground(harness, { type: "arm", tabId, reload: true })
	await page.waitForLoadState("load")
	await page.click("#apply")
	await page.waitForTimeout(500)
	await sendToBackground(harness, { type: "save-instant-replay", tabId })
	await sendToBackground(harness, { type: "disarm", tabId })
	await page.close()
	const { file } = await readDownloadedReport(harness)

	const browser = await chromium.launch()
	const context = await browser.newContext()
	const viewer = await context.newPage()
	await viewer.goto(VIEWER_URL)
	await viewer.evaluate(() => navigator.serviceWorker.ready)
	await context.setOffline(true)
	// The HTTP cache of the browser must not stand in for the service worker: every file comes from it. The replay
	// images are blob: URLs of the page, not files of the site.
	const fromWorker: boolean[] = []
	viewer.on("response", (response) => {
		if (response.url().startsWith("http"))
			fromWorker.push(response.fromServiceWorker())
	})
	await openInViewer(viewer, file)
	await expect(viewer.locator(".player-stage iframe")).toBeVisible()
	await viewer.locator(".tab", { hasText: "Network" }).click()
	await expect(
		viewer.locator(".timed-list .row-body", { hasText: "/api/fail" }),
	).toBeVisible()
	expect(fromWorker.length).toBeGreaterThanOrEqual(3)
	expect(fromWorker.every(Boolean)).toBe(true)
	await browser.close()
})

test("a new build whose bundles did not arrive does not replace the build that works offline [RPT-14]", async () => {
	const browser = await chromium.launch()
	const context = await browser.newContext()
	const viewer = await context.newPage()
	await viewer.goto(VIEWER_URL)
	await viewer.evaluate(() => navigator.serviceWorker.ready)

	// A deploy: the new page names a bundle, and the network drops before the bundle comes.
	await context.route(VIEWER_URL, async (route) => {
		const page = await route.fetch()
		const body = (await page.text()).replace(
			/\.\/assets\/index-[^"]+\.js/,
			"./assets/index-new.js",
		)
		await route.fulfill({ response: page, body })
	})
	await context.route("**/assets/index-new.js", (route) => route.abort())
	await viewer.goto(VIEWER_URL)
	await context.unrouteAll()
	await context.setOffline(true)

	await viewer.goto(VIEWER_URL)
	await expect(
		viewer.getByRole("heading", { name: "The bug is already recorded" }),
	).toBeVisible()
	await browser.close()
})

test("opening another file of the site does not replace the viewer that works offline [RPT-14]", async () => {
	const browser = await chromium.launch()
	const context = await browser.newContext()
	const viewer = await context.newPage()
	await viewer.goto(VIEWER_URL)
	await viewer.evaluate(() => navigator.serviceWorker.ready)
	// The service worker script stands in for a file of the site that is not the viewer.
	await viewer.goto(`${VIEWER_URL}sw.js`)
	await context.setOffline(true)

	await viewer.goto(VIEWER_URL)
	await expect(
		viewer.getByRole("heading", { name: "The bug is already recorded" }),
	).toBeVisible()
	await browser.close()
})

test("the start page opens the file picker from the keyboard", async () => {
	const browser = await chromium.launch()
	const viewer = await browser.newPage()
	await viewer.goto(VIEWER_URL)
	await viewer.keyboard.press("Tab")

	await expect(viewer.getByLabel("Report file")).toBeFocused()
	const [chooser] = await Promise.all([
		viewer.waitForEvent("filechooser"),
		viewer.keyboard.press("Space"),
	])
	expect(chooser.isMultiple()).toBe(false)
	await browser.close()
})

test("the demo report of the site opens from the start page, and a site without one says so", async () => {
	const browser = await chromium.launch()
	// Requests that the service worker of the viewer makes do not reach page.route.
	const viewer = await browser.newPage({ serviceWorkers: "block" })
	const refused: string[] = []
	viewer.on("console", (message) => {
		if (message.text().includes("Refused to")) refused.push(message.text())
	})
	await viewer.goto(VIEWER_URL)
	await viewer.route("**/demo.boom.zip", (route) =>
		route.fulfill({ status: 404 }),
	)
	await viewer.getByRole("button", { name: "Open the demo report" }).click()
	await expect(viewer.getByRole("alert")).toHaveText(
		"Error: The demo report is not on this site.",
	)

	await viewer.unrouteAll()
	await viewer.getByRole("button", { name: "Open the demo report" }).click()

	await expect(viewer.locator(".player-stage iframe").first()).toBeVisible()
	expect(refused).toEqual([])
	await browser.close()
})

test("the showcase of the start page stays visible when another part of the report is chosen", async () => {
	const browser = await chromium.launch()
	const viewer = await browser.newPage({
		viewport: { width: 1440, height: 900 },
	})
	await viewer.goto(VIEWER_URL)
	const showcase = viewer.locator(".showcase")
	await showcase.scrollIntoViewIfNeeded()
	await showcase.getByRole("button", { name: "Network" }).click()

	const picture = showcase.getByRole("img", { name: /The Network/ })
	await expect(showcase.locator(".showcase-stage")).toHaveCSS("opacity", "1")
	await expect(picture).toHaveCSS("opacity", "1")
	await browser.close()
})

test("a dropped file that is not a report shows an error over the report that stays open [RPT-4]", async () => {
	const page = await harness.context.newPage()
	const url = "http://localhost:4410/redux.html?broken-drop"
	await page.goto(url)
	const tabId = await tabIdOf(harness, url)
	await sendToBackground(harness, { type: "arm", tabId, reload: true })
	await page.waitForLoadState("load")
	await page.waitForTimeout(500)
	await sendToBackground(harness, { type: "save-instant-replay", tabId })
	await sendToBackground(harness, { type: "disarm", tabId })
	await page.close()
	const { file } = await readDownloadedReport(harness)

	const { viewer, close } = await openReport(file)
	const dropped = await viewer.evaluateHandle(() => {
		const transfer = new DataTransfer()
		transfer.items.add(new File(["not a zip"], "broken.boom.zip"))
		return transfer
	})
	await viewer.dispatchEvent("body", "drop", { dataTransfer: dropped })

	await expect(viewer.locator(".editor-error")).toContainText(
		"broken.boom.zip is not a boom report",
	)
	await expect(viewer.locator(".player-stage iframe")).toBeVisible()
	await close()
})

test("a moment link waits for the report file, and the keys drive the player and the inspector", async () => {
	const page = await harness.context.newPage()
	const url = "http://localhost:4410/signals.html?keys"
	await page.goto(url)
	const tabId = await tabIdOf(harness, url)
	await sendToBackground(harness, { type: "arm", tabId, reload: true })
	await page.waitForLoadState("load")
	await page.click("#dead")
	await page.waitForTimeout(2500)
	await page.click("#slow")
	await page.getByText("slow done").waitFor()
	await sendToBackground(harness, { type: "save-instant-replay", tabId })
	await sendToBackground(harness, { type: "disarm", tabId })
	await page.close()
	const { file, report } = await readDownloadedReport(harness)
	const slow = report.events.findIndex(
		(event) => event.kind === "network" && event.url.endsWith("/api/slow"),
	)

	const browser = await chromium.launch()
	const viewer = await browser.newPage()
	await viewer.goto(`${VIEWER_URL}#t=2`)
	await viewer.getByLabel("Report file").setInputFiles(file)
	const time = viewer.locator(".player-time")
	await expect(time).toContainText("0:02 /")

	await viewer.keyboard.press("ArrowLeft")
	await expect(time).toContainText("0:00 /")
	// The first click comes right after the load, still at 0:00; the second one 2.5 s later.
	await viewer.keyboard.press("Shift+ArrowRight")
	await viewer.keyboard.press("Shift+ArrowRight")
	await expect(time).toContainText("0:02 /")
	await viewer.keyboard.press("Space")
	await expect(viewer.getByRole("button", { name: "Pause" })).toBeVisible()
	// The replayed click on «Slow» focuses the replay frame for one task, so a real key press at once goes there.
	await viewer.evaluate(() =>
		window.dispatchEvent(new KeyboardEvent("keydown", { key: " " })),
	)
	await expect(
		viewer.getByRole("button", { name: "Play", exact: true }),
	).toBeVisible()
	await viewer.keyboard.press("f")
	await expect(viewer.locator(".devtools")).toBeHidden()
	// A key of a tab opens that tab, so the expanded player shows the inspector again.
	await viewer.keyboard.press("Shift+W")
	await expect(viewer.locator(".tab.active")).toHaveText(/^Network/)
	await viewer.evaluate(() => {
		location.hash = "#t=1"
	})
	await expect(time).toContainText("0:01 /")
	await viewer.keyboard.press("Shift+C")
	await viewer.evaluate((index) => {
		location.hash = `#t=0&event=${index}`
	}, slow)
	await expect(viewer.locator(".tab.active")).toHaveText(/^Network/)
	await expect(viewer.locator(".details")).toContainText("/api/slow")
	await viewer.keyboard.press("?")
	await expect(
		viewer.getByRole("dialog", { name: "Keyboard shortcuts" }),
	).toBeVisible()
	await browser.close()
})

test("a cookie that Chrome did not send and an answer that CORS hid show their reason on the request and as signals", async () => {
	const page = await harness.context.newPage()
	await page.goto("http://a.localhost:4410/set-strict-cookie")
	const url = "http://localhost:4410/issues.html"
	await page.goto(url)
	const tabId = await tabIdOf(harness, url)
	await sendToBackground(harness, { type: "arm", tabId, reload: true })
	await page.waitForLoadState("load")
	await page.click("#load")
	await page.getByText("loaded").waitFor()
	await page.waitForTimeout(500)
	await sendToBackground(harness, { type: "save-instant-replay", tabId })
	await sendToBackground(harness, { type: "disarm", tabId })
	await page.close()
	const { file, report } = await readDownloadedReport(harness)

	expect(report.events.some((event) => event.kind === "issue")).toBe(true)
	const { viewer, close } = await openReport(file)
	const signals = viewer.locator(".marker-signal")
	await expect(signals).toHaveCount(2)
	const labels = await signals.evaluateAll((marks) =>
		marks.map((mark) => mark.getAttribute("title") ?? ""),
	)
	expect(labels[0]).toMatch(/cookie sid not sent: \w*SameSiteStrict/)
	expect(labels[1]).toContain("CORS MissingAllowOriginHeader")

	await viewer.keyboard.press("Shift+W")
	await expect(viewer.locator(".badge.blocked")).toHaveCount(2)
	await viewer
		.locator(".timed-list .row-body", { hasText: "/api/no-cors" })
		.click()
	await expect(viewer.locator(".details")).toContainText(
		"CORS MissingAllowOriginHeader",
	)
	await close()
})

test("a console error carries the Sentry event that the page sent for it", async () => {
	const page = await harness.context.newPage()
	const url = "http://localhost:4410/sentry.html"
	await page.goto(url)
	const tabId = await tabIdOf(harness, url)
	await sendToBackground(harness, { type: "arm", tabId, reload: true })
	await page.waitForLoadState("load")
	const tunnel = page.waitForResponse("**/sentry-tunnel")
	await page.click("#book")
	await tunnel
	await page.waitForTimeout(500)
	await sendToBackground(harness, { type: "save-instant-replay", tabId })
	await sendToBackground(harness, { type: "disarm", tabId })
	await page.close()
	const { file } = await readDownloadedReport(harness)

	const { viewer, close } = await openReport(file)
	await viewer.keyboard.press("Shift+C")
	const error = viewer.locator(".timed-list details", {
		hasText: "rates is undefined",
	})
	await expect(error.locator(".badge", { hasText: "sentry" })).toBeVisible()
	await close()
})

test("a click that freezes the page becomes a signal with the step and the function", async () => {
	const page = await harness.context.newPage()
	const url = "http://localhost:4410/freeze.html"
	await page.goto(url)
	const tabId = await tabIdOf(harness, url)
	await sendToBackground(harness, { type: "arm", tabId, reload: true })
	await page.waitForLoadState("load")
	await page.click("#find")
	await page.getByText("done").waitFor()
	await page.waitForTimeout(500)
	await sendToBackground(harness, { type: "save-instant-replay", tabId })
	await sendToBackground(harness, { type: "disarm", tabId })
	await page.close()
	const { file } = await readDownloadedReport(harness)

	const { viewer, close } = await openReport(file)
	const frozen = viewer.locator('.marker-signal[title*="Page froze"]')
	await expect(frozen).toHaveCount(1)
	expect(await frozen.getAttribute("title")).toMatch(
		/Page froze for 1\.\d s after click «Find»: renderList in freeze\.html/,
	)
	await viewer.keyboard.press("Shift+I")
	await expect(viewer.locator(".panel")).toContainText("Long frames")
	await close()
})

test("a page load shows LCP with its image and CLS with the shifted block, and a click outlines them in the replay", async () => {
	const page = await harness.context.newPage()
	const url = "http://localhost:4410/vitals.html"
	await page.goto(url)
	const tabId = await tabIdOf(harness, url)
	await sendToBackground(harness, { type: "arm", tabId, reload: true })
	await page.waitForLoadState("load")
	await page.waitForTimeout(1500)
	await sendToBackground(harness, { type: "save-instant-replay", tabId })
	await sendToBackground(harness, { type: "disarm", tabId })
	await page.close()
	const { file, report } = await readDownloadedReport(harness)

	// The last candidate is the LCP: the text paints first, the late image is larger.
	expect(
		report.events.findLast(
			(event) => event.kind === "performance" && event.type === "lcp",
		),
	).toMatchObject({ selector: expect.stringContaining("hero") })
	const { viewer, close } = await openReport(file)
	await viewer.keyboard.press("Shift+I")
	const lcp = viewer.locator(".vital", { hasText: "LCP" })
	await expect(lcp).toBeVisible()
	await expect(viewer.locator(".vital", { hasText: "CLS" })).toBeVisible()
	await lcp.click()
	await expect(
		viewer.locator(".player-stage .replayer-wrapper .replay-outline"),
	).toHaveCount(1)
	await close()
})

test("the performance lane shows the DOM nodes growing after a click", async () => {
	const page = await harness.context.newPage()
	const url = "http://localhost:4410/grow.html"
	await page.goto(url)
	await page.bringToFront()
	const tabId = await tabIdOf(harness, url)
	await sendToBackground(harness, { type: "arm", tabId, reload: true })
	await page.waitForLoadState("load")
	await page.waitForTimeout(2500)
	await page.click("#grow")
	await page.waitForTimeout(2500)
	await sendToBackground(harness, { type: "save-instant-replay", tabId })
	await sendToBackground(harness, { type: "disarm", tabId })
	await page.close()
	const { file, report } = await readDownloadedReport(harness)

	const nodes = report.events.flatMap((event) =>
		event.kind === "performance" && event.type === "metrics"
			? [event.nodes]
			: [],
	)
	expect(Math.max(...nodes) - Math.min(...nodes)).toBeGreaterThan(9000)
	const { viewer, close } = await openReport(file)
	await viewer.getByRole("button", { name: "More player options" }).click()
	await viewer
		.getByRole("menuitemcheckbox", { name: /Show performance/ })
		.click()
	await viewer.getByRole("button", { name: "DOM nodes" }).click()
	await viewer.getByRole("slider", { name: "Replay position" }).press("End")
	await expect(viewer.locator(".perf-lane-foot")).toContainText(
		/1\d,\d{3} nodes/,
	)
	await viewer.keyboard.press("Shift+I")
	await expect(viewer.locator(".panel")).toContainText("DOM nodes")
	await close()
})

test("screenshots: one on request, one of a server error within the pause, one at save, all of the visible part and shown offline", async () => {
	const page = await harness.context.newPage()
	const url = "http://localhost:4410/screenshots.html"
	await page.goto(url)
	await page.bringToFront()
	const tabId = await tabIdOf(harness, url)
	await sendToBackground(harness, { type: "arm", tabId, reload: true })
	await page.waitForLoadState("load")
	await sendToBackground(harness, { type: "screenshot", tabId })
	await page.click("#pay")
	await page.getByText("failed").waitFor()
	await page.waitForTimeout(1000)
	await sendToBackground(harness, { type: "save-instant-replay", tabId })
	await sendToBackground(harness, { type: "disarm", tabId })
	await page.close()
	const { file, report, media } = await readDownloadedReport(harness)

	const shots = report.events.flatMap((event) =>
		event.kind === "screenshot" ? [event] : [],
	)
	expect(shots.map((shot) => shot.trigger)).toEqual(["manual", "error", "save"])
	// The visible part only: the page is 3000 px high, the window is not.
	for (const shot of shots) expect(shot.height).toBeLessThan(3000)
	for (const shot of shots)
		expect(media.get(shot.media.id)?.size).toBe(shot.media.size)

	const { viewer, networkRequests, close } = await openReport(file)
	await viewer.keyboard.press("Shift+I")
	await viewer.locator(".screenshot-thumb").first().click()
	const image = viewer
		.getByRole("dialog", { name: "Screenshot" })
		.locator("img")
	await expect(image).toBeVisible()
	expect(
		await image.evaluate((img: HTMLImageElement) => img.naturalHeight),
	).toBeGreaterThan(0)
	expect(networkRequests).toEqual([])
	await close()
})

test("menus work from the keyboard, and a tooltip of the last button stays inside the window", async () => {
	const page = await harness.context.newPage()
	const url = "http://localhost:4410/redux.html?menus"
	await page.goto(url)
	const tabId = await tabIdOf(harness, url)
	await sendToBackground(harness, { type: "arm", tabId, reload: true })
	await page.waitForLoadState("load")
	await page.click("#apply")
	await page.waitForTimeout(500)
	await sendToBackground(harness, { type: "save-instant-replay", tabId })
	await sendToBackground(harness, { type: "disarm", tabId })
	await page.close()
	const { file } = await readDownloadedReport(harness)

	const { viewer, close } = await openReport(file)
	const more = viewer.getByRole("button", { name: "More report actions" })
	await more.focus()
	await viewer.keyboard.press("Enter")
	await expect(viewer.getByRole("menuitem").first()).toBeFocused()
	await viewer.keyboard.press("ArrowDown")
	await expect(
		viewer.getByRole("menuitem", { name: /Keyboard shortcuts/ }),
	).toBeFocused()
	await viewer.keyboard.press("Escape")
	await expect(viewer.getByRole("menu")).toHaveCount(0)
	await expect(more).toBeFocused()
	// Tab leaves the menu: it closes, and the keys go to where the focus went.
	await viewer.keyboard.press("Enter")
	await viewer.keyboard.press("End")
	await viewer.keyboard.press("Tab")
	await expect(viewer.getByRole("menu")).toHaveCount(0)

	await viewer.getByRole("button", { name: "Copy bug draft" }).hover()
	const tooltip = viewer.getByRole("tooltip")
	await expect(tooltip).toBeVisible()
	const box = await tooltip.boundingBox()
	const width = viewer.viewportSize()?.width ?? 0
	expect(box && box.x >= 0 && box.x + box.width <= width).toBe(true)
	await close()
})

test("Inspect HTML opens the page of the moment in a new tab with its form state, CSSOM, shadow root, frame and scroll", async () => {
	const page = await harness.context.newPage()
	const url = "http://localhost:4410/inspect.html"
	await page.goto(url)
	const tabId = await tabIdOf(harness, url)
	await sendToBackground(harness, { type: "arm", tabId, reload: true })
	await page.waitForLoadState("load")
	await page.fill("#name", "Ivan")
	await page.check("#agree")
	await page.selectOption("#meal", "breakfast")
	await page.locator("#list").evaluate((list) => {
		list.scrollTop = 300
	})
	await page.waitForTimeout(500)
	await sendToBackground(harness, { type: "save-instant-replay", tabId })
	await sendToBackground(harness, { type: "disarm", tabId })
	const { file } = await readDownloadedReport(harness)

	const { viewer, close } = await openReport(file)
	await viewer.getByRole("slider", { name: "Replay position" }).press("End")
	await viewer.getByRole("button", { name: "More player options" }).click()
	const [copy] = await Promise.all([
		viewer.waitForEvent("popup"),
		viewer.getByRole("menuitem", { name: /Inspect HTML/ }).click(),
	])
	await expect(copy.locator("#name")).toHaveValue("Ivan")
	await expect(copy.locator("#agree")).toBeChecked()
	await expect(copy.locator("#meal")).toHaveValue("breakfast")
	await expect(copy.locator("#styled")).toHaveCSS("color", "rgb(255, 0, 0)")
	await expect(copy.locator("#adopted")).toHaveCSS("color", "rgb(0, 128, 0)")
	await expect(copy.locator("#host #inner")).toHaveText("inside shadow")
	await expect(copy.frameLocator("#frame").locator("#pay")).toHaveText("Pay")
	expect(await copy.locator("#list").evaluate((list) => list.scrollTop)).toBe(
		300,
	)
	// Another report revokes the blob: URLs of the replay; the copy loads an image it has not shown yet from its own.
	const replaySrc = await viewer
		.frameLocator(".player-stage iframe")
		.first()
		.locator("#pattern")
		.evaluate((image: HTMLImageElement) => image.src)
	const src = await copy
		.locator("#pattern")
		.evaluate((image: HTMLImageElement) => image.src)
	expect(src.startsWith("blob:")).toBe(true)
	await viewer.evaluate((url) => URL.revokeObjectURL(url), replaySrc)
	const loaded = await copy.evaluate(async (url) => {
		const image = new Image()
		image.src = url
		return image.decode().then(
			() => true,
			() => false,
		)
	}, src)
	expect(loaded).toBe(true)
	await close()
})

test("the replay shows what QA typed, also into a field that the page formats and into the field that has the focus at the save", async () => {
	const page = await harness.context.newPage()
	const url = "http://localhost:4410/typing.html"
	await page.goto(url)
	const tabId = await tabIdOf(harness, url)
	await sendToBackground(harness, { type: "arm", tabId, reload: true })
	await page.waitForLoadState("load")
	await page.locator("#email").pressSequentially("Ivan@Mail.ru")
	await page.click("#other")
	await page.locator("#name").pressSequentially("Ivan")
	await page.waitForTimeout(500)
	await sendToBackground(harness, { type: "save-instant-replay", tabId })
	await sendToBackground(harness, { type: "disarm", tabId })
	const { file } = await readDownloadedReport(harness)

	const { viewer, close } = await openReport(file)
	await viewer.getByRole("slider", { name: "Replay position" }).press("End")
	const replay = viewer.frameLocator(".player-stage iframe").first()
	await expect(replay.locator("#email")).toHaveValue("ivan@mail.ru")
	await expect(replay.locator("#name")).toHaveValue("Ivan")
	await close()
})

test("the player shows the keys that QA pressed with a password masked, and a button hides them [REC-12]", async () => {
	const page = await harness.context.newPage()
	const url = "http://localhost:4410/typing.html?keys"
	await page.goto(url)
	const tabId = await tabIdOf(harness, url)
	await sendToBackground(harness, { type: "arm", tabId, reload: true })
	await page.waitForLoadState("load")
	await page.locator("#name").press("Escape")
	for (let press = 0; press < 3; press++) await page.keyboard.press("ArrowDown")
	await page.locator("#password").pressSequentially("ab")
	await page.waitForTimeout(500)
	await sendToBackground(harness, { type: "save-instant-replay", tabId })
	await sendToBackground(harness, { type: "disarm", tabId })
	const { file, report } = await readDownloadedReport(harness)
	expect(
		report.events.flatMap((event) => (event.kind === "key" ? [event.key] : [])),
	).toEqual(["Escape", "ArrowDown", "ArrowDown", "ArrowDown", "•", "•"])

	const { viewer, close } = await openReport(file)
	await viewer.getByRole("slider", { name: "Replay position" }).press("End")
	const keys = viewer.locator(".key-overlay kbd")
	await expect(keys).toHaveText(["Esc", "↓×3", "••"])
	await viewer.getByRole("button", { name: "Show pressed keys" }).click()
	await expect(keys).toHaveCount(0)
	await close()
})
