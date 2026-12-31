import { mkdir, readFile } from "node:fs/promises"
import { join, resolve } from "node:path"
import { chromium, type Page, test } from "@playwright/test"
import {
	launchWithExtension,
	openInViewer,
	sendToBackground,
	tabIdOf,
} from "./extension.ts"

/**
 * Screenshots of every screen for a design review, light and dark: the editor, each panel of an exported report,
 * a narrow window and the popup. They go to BOOM_SHOTS_DIR (default test-results/ui-shots); nothing is asserted.
 */
const SHOTS = process.env.BOOM_SHOTS
const DIR = resolve(process.env.BOOM_SHOTS_DIR ?? "test-results/ui-shots")
const PAGE = "http://localhost:4410/redux.html"
const PANELS = [
	"Info",
	"Comments",
	"Console",
	"Network",
	"Actions",
	"State",
	"Environment",
	"Diff",
]

test.skip(!SHOTS, "Set BOOM_SHOTS=1 to take UI screenshots")
test.setTimeout(180_000)

async function shoot(page: Page, name: string) {
	for (const scheme of ["light", "dark"] as const) {
		await page.emulateMedia({ colorScheme: scheme })
		await page.waitForTimeout(150)
		await page.screenshot({ path: join(DIR, `${name}-${scheme}.png`) })
	}
}

async function panels(page: Page, prefix: string) {
	for (const name of PANELS) {
		const tab = page.locator(".tab", { hasText: name })
		if ((await tab.count()) === 0) continue
		await tab.first().click()
		if (name === "Network")
			await page
				.locator(".timed-list li", { hasText: "/api/fail" })
				.locator(".row-body")
				.first()
				.click()
		await shoot(page, `${prefix}-${name.toLowerCase()}`)
	}
}

test("ui screenshots", async () => {
	await mkdir(DIR, { recursive: true })
	const harness = await launchWithExtension()
	const page = await harness.context.newPage()
	await page.setViewportSize({ width: 1440, height: 900 })
	await page.goto(PAGE)
	const tabId = await tabIdOf(harness, PAGE)
	await sendToBackground(harness, { type: "arm", tabId, reload: true })
	await page.waitForLoadState("load")
	await page.click("#search")
	await page.waitForTimeout(1200)
	await page.fill("#promo", "SALE10")
	await page.click("#apply")
	await page.waitForTimeout(800)
	const [hotel] = await Promise.all([
		harness.context.waitForEvent("page"),
		page.evaluate(() => window.open("/hotel.html")),
	])
	await hotel.waitForLoadState("load")
	await hotel.waitForTimeout(1500)
	await hotel.click("#book")
	await hotel.waitForTimeout(800)
	await page.bringToFront()
	await page.waitForTimeout(800)

	const popup = await harness.context.newPage()
	await popup.setViewportSize({ width: 320, height: 420 })
	await popup.goto(harness.control.url())
	await shoot(popup, "popup")
	await popup.close()

	const [editor] = await Promise.all([
		harness.context.waitForEvent("page"),
		sendToBackground(harness, { type: "open-editor", tabId }),
	])
	await editor.setViewportSize({ width: 1440, height: 900 })
	await editor.locator(".player-stage iframe").first().waitFor()
	await editor.locator(".tab", { hasText: "Actions" }).click()
	await editor
		.locator(".timed-list li", { hasText: "Промокод" })
		.locator(".time")
		.click()
	await editor.getByRole("button", { name: "Start here" }).click()
	await editor.locator(".tab", { hasText: "Network" }).click()
	await editor
		.locator(".timed-list li", { hasText: "/api/fail" })
		.getByTitle("Comment on this row")
		.click()
	await editor
		.getByRole("textbox", { name: "Comment" })
		.fill("Бэкенд ответил 500 на промокод SALE10.\nВоспроизводится каждый раз.")
	await editor.locator(".file-pick input").setInputFiles([
		{
			name: "screenshot.svg",
			mimeType: "image/svg+xml",
			buffer: await readFile(resolve("e2e/fixtures/pattern.svg")),
		},
		{
			name: "network.har.zip",
			mimeType: "application/zip",
			buffer: Buffer.alloc(180_000, 1),
		},
	])
	await editor.getByRole("button", { name: "Add comment" }).click()
	await editor
		.getByRole("textbox", { name: "Comment" })
		.fill("Кнопка «Применить» не заблокировалась")
	await shoot(editor, "editor-composer")
	await editor.getByRole("button", { name: "Add comment" }).click()
	await editor.getByRole("button", { name: "Draw" }).click()
	await editor.getByRole("button", { name: "Arrow" }).click()
	const stage = await editor.locator(".player-stage").boundingBox()
	if (stage) {
		await editor.mouse.move(stage.x + 120, stage.y + 160)
		await editor.mouse.down()
		await editor.mouse.move(stage.x + 320, stage.y + 260, { steps: 4 })
		await editor.mouse.up()
	}
	await shoot(editor, "editor-drawing")
	await editor.getByRole("button", { name: "Add comment" }).click()
	await editor
		.getByRole("button", { name: /^Export \d+:\d\d – \d+:\d\d$/ })
		.hover()
	await editor.getByRole("tooltip").waitFor()
	await shoot(editor, "editor-tooltip")
	await editor.getByRole("button", { name: "More report actions" }).click()
	await shoot(editor, "editor-menu")
	await editor.keyboard.press("Escape")
	await panels(editor, "editor")
	await editor.setViewportSize({ width: 860, height: 900 })
	await shoot(editor, "editor-narrow")
	await editor.setViewportSize({ width: 1440, height: 900 })

	const [download] = await Promise.all([
		editor.waitForEvent("download"),
		editor.getByRole("button", { name: /Export/ }).click(),
	])
	const file = join(DIR, "report.boom.zip")
	await download.saveAs(file)
	await harness.close()

	const browser = await chromium.launch()
	const viewer = await browser.newPage({
		viewport: { width: 1440, height: 900 },
	})
	await openInViewer(viewer, file)
	await viewer.locator(".player-stage iframe").first().waitFor()
	await panels(viewer, "report")
	await viewer.locator(".search-box input").fill("fail")
	await shoot(viewer, "report-search")
	await viewer.keyboard.press("Escape")
	await viewer.locator(".tab", { hasText: "State" }).click()
	await viewer.getByRole("button", { name: "Changes", exact: true }).click()
	await shoot(viewer, "report-state-changes")
	await viewer.getByLabel("Report to compare with").setInputFiles(file)
	await shoot(viewer, "report-diff")
	await viewer.setViewportSize({ width: 860, height: 900 })
	await shoot(viewer, "report-narrow")
	await browser.close()
})
