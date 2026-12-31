import { mkdir, readFile } from "node:fs/promises"
import { join } from "node:path"
import { chromium, expect, test } from "@playwright/test"
import {
	isForeignRequest,
	launchWithExtension,
	openInViewer,
	readReportAt,
	sendToBackground,
	tabIdOf,
} from "./extension.ts"

const PAGE = "http://localhost:4410/redux.html"
/** A large comment file: it travels whole inside the report archive and comes back byte for byte. */
const ARCHIVE_BYTES = 30 * 1024 * 1024
const PNG = Buffer.from(
	"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
	"base64",
)

test.setTimeout(120_000)

test("the dashcam editor trims the buffer, keeps comments with files and exports one offline report", async () => {
	const harness = await launchWithExtension()
	const page = await harness.context.newPage()
	await page.goto(PAGE)
	const tabId = await tabIdOf(harness, PAGE)
	await sendToBackground(harness, { type: "arm", tabId, reload: true })
	await page.waitForLoadState("load")
	await page.click("#search")
	await page.waitForTimeout(1500)
	await page.fill("#promo", "SALE10")
	await page.click("#apply")
	await page.waitForTimeout(1000)

	// The dashcam button opens the buffer in the editor instead of downloading it.
	const [editor] = await Promise.all([
		harness.context.waitForEvent("page"),
		sendToBackground(harness, { type: "open-editor", tabId }),
	])
	await expect(editor).toHaveURL(/\/editor\.html#editor-\d+-/)
	await expect(editor.locator(".player-stage iframe")).toBeVisible()

	// Keep the part from the promo input on: the search click falls out.
	await editor.locator(".tab", { hasText: "Actions" }).click()
	await editor
		.locator(".timed-list li", { hasText: "Промокод" })
		.locator(".time")
		.click()
	await editor.getByRole("button", { name: "Start here" }).click()

	// A comment at a moment of the replay, with a screenshot and a large archive.
	await editor.locator(".tab", { hasText: "Comments" }).click()
	await editor
		.getByRole("textbox", { name: "Comment" })
		.fill("Промокод не применился")
	await editor.locator(".file-pick input").setInputFiles([
		{ name: "screen.png", mimeType: "image/png", buffer: PNG },
		{
			name: "logs.zip",
			mimeType: "application/zip",
			buffer: Buffer.alloc(ARCHIVE_BYTES, 7),
		},
	])
	await editor.getByRole("button", { name: "Add comment" }).click()

	// A comment on the failed request, started from its row in the Network tab.
	await editor.locator(".tab", { hasText: "Network" }).click()
	await editor
		.locator(".timed-list li", { hasText: "/api/fail" })
		.getByTitle("Comment on this row")
		.click()
	await expect(editor.locator(".comment-anchor")).toContainText("/api/fail")
	await editor
		.getByRole("textbox", { name: "Comment" })
		.fill("Бэкенд ответил 500")
	await editor.getByRole("button", { name: "Add comment" }).click()
	await expect(editor.locator(".comment")).toHaveCount(2)

	// The draft survives a reload of the editor tab, the kept part and files included.
	await editor.waitForTimeout(800)
	await editor.reload()
	await editor.locator(".tab", { hasText: "Comments" }).click()
	await expect(editor.locator(".comment")).toHaveCount(2)
	await expect(editor.locator(".attachment img")).toHaveJSProperty(
		"complete",
		true,
	)

	const [download] = await Promise.all([
		editor.waitForEvent("download"),
		editor
			.getByRole("button", { name: /^Export \d+:\d\d – \d+:\d\d$/ })
			.click(),
	])
	await mkdir(test.info().outputDir, { recursive: true })
	const file = join(test.info().outputDir, download.suggestedFilename())
	await download.saveAs(file)
	await harness.close()
	const { report } = await readReportAt(file)
	const promoAt =
		report.events.find(
			(event) => event.kind === "action" && event.label === "Промокод",
		)?.t ?? 0

	expect(download.suggestedFilename()).toMatch(
		/^boom-localhost-\d{8}-\d{4}\.boom\.zip$/,
	)
	expect(report.meta.startedAt).toBeLessThanOrEqual(promoAt)
	expect(
		report.events.some(
			(event) => event.kind === "action" && event.label === "Найти",
		),
	).toBe(false)
	// The step that QA cut away stays as context, without the replay.
	expect(report.context).toContainEqual(
		expect.objectContaining({ kind: "action", label: "Найти" }),
	)
	expect(report.comments?.map((comment) => comment.text)).toEqual([
		"Промокод не применился",
		"Бэкенд ответил 500",
	])
	const onRequest = report.comments?.[1]?.target
	expect(
		onRequest?.kind === "event" && report.events[onRequest.index],
	).toMatchObject({ kind: "network", url: "http://localhost:4410/api/fail" })

	// The exported file opens in the viewer with the comment files inside it.
	const browser = await chromium.launch()
	const viewer = await browser.newPage({
		viewport: { width: 1440, height: 900 },
	})
	const requests: string[] = []
	const refused: string[] = []
	viewer.on("request", (request) => {
		if (isForeignRequest(request.url())) requests.push(request.url())
	})
	viewer.on("console", (message) => {
		if (message.text().includes("Refused to")) refused.push(message.text())
	})
	await openInViewer(viewer, file)
	await expect(viewer.locator(".tab.active")).toContainText("Comments")
	await expect(viewer.locator(".comment")).toHaveCount(2)
	await expect(viewer.locator(".attachment img")).toHaveJSProperty(
		"naturalWidth",
		1,
	)
	// QA gets the archive back as it was: a click on its link downloads the bytes from the report file.
	const [archive] = await Promise.all([
		viewer.waitForEvent("download"),
		viewer.locator(".attachment a", { hasText: "logs.zip" }).click(),
	])
	const archiveFile = join(test.info().outputDir, "logs.zip")
	await archive.saveAs(archiveFile)
	const bytes = await readFile(archiveFile)
	expect(archive.suggestedFilename()).toBe("logs.zip")
	expect(bytes.length).toBe(ARCHIVE_BYTES)
	expect(bytes.every((byte) => byte === 7)).toBe(true)
	await viewer.locator(".tab", { hasText: "Actions" }).click()
	await viewer.getByRole("button", { name: /rows? before the part/ }).click()
	await expect(
		viewer.locator(".timed-list li.context", { hasText: "Найти" }),
	).toBeVisible()
	await viewer.locator(".tab", { hasText: "Network" }).click()
	await expect(
		viewer
			.locator(".timed-list li", { hasText: "/api/fail" })
			.locator(".comment-count"),
	).toContainText("1")
	expect(requests).toEqual([])
	expect(refused).toEqual([])
	await browser.close()
})
