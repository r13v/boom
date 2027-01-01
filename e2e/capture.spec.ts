import { readdir } from "node:fs/promises"
import { chromium, expect, test } from "@playwright/test"
import {
	launchWithExtension,
	openInViewer,
	readDownloadedReport,
	sendToBackground,
	tabIdOf,
	tabStreamId,
	unpackedExtensionId,
} from "./extension.ts"

const PAGE = "http://localhost:4410/redux.html"

test("a saved report matches what the browser did", async () => {
	const harness = await launchWithExtension()
	const page = await harness.context.newPage()
	await page.goto(PAGE)
	const tabId = await tabIdOf(harness, PAGE)

	const armed = await sendToBackground(harness, {
		type: "arm",
		tabId,
		reload: true,
	})
	expect(armed).toMatchObject({ armed: true })
	await page.waitForLoadState("load")

	const seenRequests: string[] = []
	const seenConsole: string[] = []
	page.on("request", (request) =>
		seenRequests.push(`${request.method()} ${request.url()}`),
	)
	page.on("console", (message) => seenConsole.push(message.text()))

	await page.fill("#promo", "SALE10")
	await page.click("#search")
	await page.click("#apply")
	await expect(page.locator("#count")).toHaveText("1")
	await page.waitForTimeout(500)

	const saved = await sendToBackground(harness, {
		type: "save-instant-replay",
		tabId,
	})
	expect(saved.error).toBeUndefined()
	const { report } = await readDownloadedReport(harness)
	const recorded = new Set(
		report.events.flatMap((event) =>
			event.kind === "network" ? [`${event.method} ${event.url}`] : [],
		),
	)
	const recordedConsole = report.events.flatMap((event) =>
		event.kind === "console" ? [event.text] : [],
	)

	for (const request of seenRequests.filter((request) =>
		request.includes("/api/"),
	))
		expect(recorded).toContain(request)
	for (const message of seenConsole)
		expect(recordedConsole.join("\n")).toContain(message)
	expect(
		report.events.filter(
			(event) => event.kind === "plugin" && event.plugin === "redux",
		),
	).toMatchObject([{ data: { type: "cart/add" } }])
	expect(report.events.some((event) => event.kind === "dom")).toBe(true)
	expect(
		report.events.find(
			(event) => event.kind === "network" && event.url.endsWith("/api/fail"),
		),
	).toMatchObject({
		status: 500,
		responseBody: { data: '{"error":"promo_expired"}' },
		requestBody: { data: '{"promo":"SALE10"}' },
	})
	// The payment-like iframe on another origin runs in its own process; its request comes from a child CDP session.
	expect(
		report.events.find(
			(event) => event.kind === "network" && event.url.endsWith("/api/frame"),
		),
	).toMatchObject({ status: 402, sessionId: expect.any(String) })
	expect(
		report.events
			.filter((event) => event.kind === "action")
			.map((event) => event.kind === "action" && event.label),
	).toEqual(expect.arrayContaining(["Промокод", "Найти", "Применить"]))
	expect(saved.lastReport?.bugDraft).toContain("POST /api/fail → 500")

	await harness.close()
})

test("two saves at once produce two complete reports [REC-15]", async () => {
	const harness = await launchWithExtension()
	const page = await harness.context.newPage()
	await page.goto(PAGE)
	const tabId = await tabIdOf(harness, PAGE)
	await sendToBackground(harness, { type: "arm", tabId, reload: true })
	await page.waitForLoadState("load")
	await page.click("#search")
	await page.waitForTimeout(300)

	const saves = await Promise.all([
		sendToBackground(harness, { type: "save-instant-replay", tabId }),
		sendToBackground(harness, { type: "save-instant-replay", tabId }),
	])

	expect(saves.map((save) => save.error)).toEqual([undefined, undefined])
	await expect
		.poll(async () => (await readdir(harness.downloads)).length)
		.toBe(2)
	await harness.close()
})

test("an explicit recording keeps only what happened after Start", async () => {
	const harness = await launchWithExtension()
	const page = await harness.context.newPage()
	await page.goto(PAGE)
	const tabId = await tabIdOf(harness, PAGE)
	await sendToBackground(harness, { type: "arm", tabId, reload: true })
	await page.waitForLoadState("load")
	await page.click("#search")
	await page.waitForTimeout(300)

	const started = await sendToBackground(harness, {
		type: "start-recording",
		tabId,
	})
	expect(started.recording).toBe(true)
	await page.click("#apply")
	await page.waitForTimeout(500)
	const stopped = await sendToBackground(harness, {
		type: "stop-recording",
		tabId,
	})
	const { report } = await readDownloadedReport(harness)

	expect(stopped.recording).toBe(false)
	expect(report.meta.mode).toBe("recording")
	const urls = report.events.flatMap((event) =>
		event.kind === "network" ? [event.url] : [],
	)
	expect(urls.some((url) => url.endsWith("/api/fail"))).toBe(true)
	expect(urls.some((url) => url.includes("/api/echo"))).toBe(false)
	await harness.close()
})

test("the body of a request that a navigation follows stays in the report", async () => {
	const harness = await launchWithExtension()
	const page = await harness.context.newPage()
	const url = "http://localhost:4410/finish.html"
	await page.goto(url)
	const tabId = await tabIdOf(harness, url)
	await sendToBackground(harness, { type: "arm", tabId, reload: true })
	await page.waitForLoadState("load")
	await page.fill('input[name="phone"]', "+79000000000")
	await page.fill('input[name="promo"]', "BOOM")
	await page.click('[data-testid="hotel-card-gallery-link"] img')
	await page.click("#finish")
	await page.waitForURL("**/redux.html")
	await page.waitForTimeout(800)
	await sendToBackground(harness, { type: "save-instant-replay", tabId })
	const { report } = await readDownloadedReport(harness)
	await harness.close()
	const inputs = report.events.flatMap((event) =>
		event.kind === "action" && event.type === "input"
			? [`${event.label}=${event.value}`]
			: [],
	)

	// A visible label names the field, not an aria-label or a title that repeats the placeholder.
	expect(inputs).toEqual(["Tel.=+79000000000", "Promo code=BOOM"])
	// A gallery without text is named by its photo, the hotel name, not by its tag.
	expect(
		report.events.find(
			(event) => event.kind === "action" && event.selector.includes("Gallery"),
		),
	).toMatchObject({ label: "Grejs Gorizont Hotel" })
	expect(
		report.events.find(
			(event) => event.kind === "network" && event.url.endsWith("q=finish"),
		),
	).toMatchObject({
		requestBody: { data: '{"charge_amount":1000}' },
		responseBody: { data: '{"ok":true,"query":"finish"}' },
	})
})

test("a tab that an armed page opens joins one report with tab switches [REC-8]", async () => {
	const harness = await launchWithExtension()
	const serp = await harness.context.newPage()
	const serpUrl = "http://localhost:4410/serp.html"
	const hotelUrl = "http://localhost:4410/hotel.html"
	await serp.goto(serpUrl)
	const serpTab = await tabIdOf(harness, serpUrl)
	await sendToBackground(harness, { type: "arm", tabId: serpTab, reload: true })
	await serp.waitForLoadState("load")
	const [hotel] = await Promise.all([
		harness.context.waitForEvent("page"),
		serp.click("#card"),
	])
	await hotel.waitForLoadState("load")
	const hotelTab = await tabIdOf(harness, hotelUrl)
	// A tab opened before its arming finished reloads once; QA acts on the page that stays.
	await expect
		.poll(
			async () =>
				(await sendToBackground(harness, { type: "state", tabId: hotelTab }))
					.ready,
		)
		.toBe(true)
	await hotel.waitForLoadState("load")
	await hotel.click("#book")
	await hotel.waitForTimeout(500)
	// QA goes back to the SERP tab, then saves in the hotel tab.
	await serp.bringToFront()
	await serp.waitForTimeout(500)

	const saved = await sendToBackground(harness, {
		type: "save-instant-replay",
		tabId: hotelTab,
	})
	const { file, report } = await readDownloadedReport(harness)
	await harness.close()
	const bodies = (tab: number) =>
		report.events.flatMap((event) =>
			event.kind === "network" && (event.tab ?? 0) === tab
				? [event.responseBody?.data]
				: [],
		)

	expect(report.schema).toBe(2)
	expect(report.tabs).toMatchObject([
		{ url: serpUrl, title: "SERP fixture" },
		{ url: hotelUrl, title: "Hotel page fixture", openedBy: 0 },
	])
	expect(report.meta).toMatchObject({ url: hotelUrl, savedTab: 1 })
	// The rates request runs in the head of the first document: arming has to beat it or reload the tab.
	expect(bodies(1)).toEqual(
		expect.arrayContaining([
			'{"ok":true,"query":"rates-early"}',
			'{"ok":true,"query":"prebook"}',
		]),
	)
	expect(bodies(0)).not.toContain('{"ok":true,"query":"prebook"}')
	expect(
		report.events.flatMap((event) =>
			event.kind === "tab" ? [`${event.action} ${event.tab}`] : [],
		),
	).toEqual(expect.arrayContaining(["opened 1", "activated 1", "activated 0"]))
	expect(
		report.events.find((event) => event.kind === "action" && event.tab === 1),
	).toMatchObject({ label: "Reserve" })
	expect(saved.lastReport?.bugDraft).toContain(
		`The page opens a new tab ${hotelUrl}`,
	)

	// The viewer shows both tabs and follows the switches of the recording.
	const browser = await chromium.launch()
	const viewer = await browser.newPage({
		viewport: { width: 1440, height: 900 },
	})
	await openInViewer(viewer, file)
	await expect(viewer.locator(".player-tab")).toHaveCount(2)
	// Markers of a two-second recording overlap; the Actions rows move the player the same way.
	await viewer.locator(".tab", { hasText: "Actions" }).click()
	const row = (text: string) =>
		viewer.locator(".timed-list li", { hasText: text }).locator(".time")
	await row("Switched to Tab 2").click()
	await expect(viewer.locator(".player-tab.active")).toHaveAttribute(
		"aria-label",
		/^Tab 2/,
	)
	await expect(viewer.locator('.player-tab-stage[data-tab="1"]')).toBeVisible()
	await expect(viewer.locator('.player-tab-stage[data-tab="0"]')).toBeHidden()
	await row("Switched to Tab 1").click()
	await expect(viewer.locator(".player-tab.active")).toHaveAttribute(
		"aria-label",
		/^Tab 1/,
	)
	await viewer.getByRole("tab", { name: /^Tab 2/ }).click()
	await expect(viewer.locator('.player-tab-stage[data-tab="1"]')).toBeVisible()
	await expect(viewer.locator(".timed-list")).toContainText("Opened Tab 2")
	await browser.close()
})

test("a heavy page makes the recording degrade and say so, while network and console stay complete [REC-9]", async () => {
	const harness = await launchWithExtension()
	const page = await harness.context.newPage()
	const url = "http://localhost:4410/heavy.html"
	await page.goto(url)
	const tabId = await tabIdOf(harness, url)
	// Without a reload the first full snapshot already walks the whole page.
	await sendToBackground(harness, { type: "arm", tabId, reload: false })
	await page.waitForTimeout(1500)
	await page.click("#ping")
	// A snapshot of 400 000 nodes and the coarse restart take seconds on a slow machine.
	const load = async () => {
		const state = await sendToBackground(harness, { type: "state", tabId })

		return state.load
	}
	await expect
		.poll(load, { timeout: 20_000 })
		.toMatchObject({ level: "degraded", host: "localhost:4410" })
	await sendToBackground(harness, { type: "save-instant-replay", tabId })
	const { report } = await readDownloadedReport(harness)
	await harness.close()

	expect(
		report.events.some(
			(event) =>
				event.kind === "performance" &&
				event.type === "recorder-load" &&
				event.level === "degraded",
		),
	).toBe(true)
	expect(
		report.events.some(
			(event) => event.kind === "network" && event.url.endsWith("q=ping"),
		),
	).toBe(true)
	expect(
		report.events.some(
			(event) => event.kind === "console" && event.text === "ping failed",
		),
	).toBe(true)
})

test("the first full snapshot of a reloaded heavy page is measured although rrweb takes it after the document is parsed", async () => {
	const harness = await launchWithExtension()
	const page = await harness.context.newPage()
	const url = "http://localhost:4410/heavy.html?reload"
	await page.goto(url)
	const tabId = await tabIdOf(harness, url)
	await sendToBackground(harness, { type: "arm", tabId, reload: true })
	await page.waitForLoadState("load")

	// Loading 400 000 nodes, their snapshot, the coarse restart with its own snapshot: seconds on a slow machine.
	const level = async () => {
		const state = await sendToBackground(harness, { type: "state", tabId })

		return (state as { load?: { level: string } }).load?.level
	}
	await expect.poll(level, { timeout: 20_000 }).toBe("degraded")
	await harness.close()
})

test("the video of a tab goes into the report as segments on the replay clock", async () => {
	// QA invokes boom on the tab with the toolbar button, which a test cannot click; this flag lifts that check.
	const harness = await launchWithExtension({
		args: [`--allowlisted-extension-id=${unpackedExtensionId()}`],
	})
	const page = await harness.context.newPage()
	const url = "http://localhost:4410/video.html"
	await page.goto(url)
	const tabId = await tabIdOf(harness, url)
	// The popup asks for the stream with the arming: the video starts with the tab.
	const streamId = await tabStreamId(harness, tabId)
	await sendToBackground(harness, {
		type: "arm",
		tabId,
		reload: true,
		streamId,
	})
	await page.waitForLoadState("load")
	await page.bringToFront()
	// More than one segment: a full one and the current one, which the save stores first.
	await page.waitForTimeout(13_000)
	await sendToBackground(harness, { type: "save-instant-replay", tabId })
	const { file, report, media } = await readDownloadedReport(harness)

	const segments = report.events.flatMap((event) =>
		event.kind === "video" ? [event] : [],
	)
	expect(segments.length).toBeGreaterThanOrEqual(2)
	for (const segment of segments) {
		expect(segment.duration).toBeGreaterThan(0)
		expect(Number.isFinite(segment.duration)).toBe(true)
		expect(media.get(segment.media.id)?.size).toBe(segment.media.size)
	}
	// A quick save does not stop the video: the offscreen document stays for it.
	const state = await sendToBackground(harness, { type: "state", tabId })
	expect(state.video).toBe(true)
	await sendToBackground(harness, { type: "disarm", tabId })
	await harness.close()

	const browser = await chromium.launch()
	const viewer = await browser.newPage()
	await openInViewer(viewer, file)
	await viewer.getByRole("slider", { name: "Replay position" }).fill("9000")
	const video = viewer.getByLabel("Video of the tab")
	await expect(video).toBeVisible()
	await expect
		.poll(() =>
			video.evaluate((element: HTMLVideoElement) => element.readyState),
		)
		.toBeGreaterThan(0)
	// The player seeks inside the segment that holds its time, not to the start of the file.
	const offset = await video.evaluate(
		(element: HTMLVideoElement) => element.currentTime,
	)
	expect(offset).toBeGreaterThan(0)
	await browser.close()
})
