import { mkdir } from "node:fs/promises"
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

test.setTimeout(120_000)

test("QA draws an arrow and records a voice note on a moment; the exported report shows the arrow there and keeps the audio", async () => {
	const harness = await launchWithExtension({
		args: [
			"--use-fake-device-for-media-stream",
			"--use-fake-ui-for-media-stream",
		],
	})
	const page = await harness.context.newPage()
	await page.goto(PAGE)
	const tabId = await tabIdOf(harness, PAGE)
	await sendToBackground(harness, { type: "arm", tabId, reload: true })
	await page.waitForLoadState("load")
	await page.click("#search")
	await page.waitForTimeout(1500)

	const [editor] = await Promise.all([
		harness.context.waitForEvent("page"),
		sendToBackground(harness, { type: "open-editor", tabId }),
	])
	await expect(editor.locator(".player-stage iframe")).toBeVisible()
	await editor.locator(".tab", { hasText: "Comments" }).click()
	await editor.getByRole("button", { name: "Draw" }).click()
	await editor.getByRole("button", { name: "Arrow" }).click()
	const box = await editor.locator(".player-stage").boundingBox()
	if (!box) throw new Error("No stage")
	await editor.mouse.move(box.x + 60, box.y + 60)
	await editor.mouse.down()
	await editor.mouse.move(box.x + 200, box.y + 140, { steps: 5 })
	await editor.mouse.up()
	await expect(editor.locator(".drawing-layer line")).toHaveCount(1)

	await editor.getByRole("button", { name: "Record voice" }).click()
	await editor.waitForTimeout(1000)
	await editor.getByRole("button", { name: "Stop voice" }).click()
	await expect(editor.locator(".picked-file")).toContainText("voice-")
	await editor.getByRole("textbox", { name: "Comment" }).fill("Кнопка уезжает")
	await editor.getByRole("button", { name: "Add comment" }).click()
	await expect(editor.locator(".comment")).toHaveCount(1)

	const [download] = await Promise.all([
		editor.waitForEvent("download"),
		editor.getByRole("button", { name: "Export report" }).click(),
	])
	await mkdir(test.info().outputDir, { recursive: true })
	const file = join(test.info().outputDir, download.suggestedFilename())
	await download.saveAs(file)
	await harness.close()
	const { report } = await readReportAt(file)
	const [comment] = report.comments ?? []

	expect(comment?.target.kind).toBe("time")
	expect(comment?.drawing).toEqual([expect.objectContaining({ tool: "arrow" })])
	expect(comment?.attachments[0]?.mimeType).toMatch(/^audio\/webm/)

	const browser = await chromium.launch()
	const viewer = await browser.newPage({
		viewport: { width: 1440, height: 900 },
	})
	const requests: string[] = []
	viewer.on("request", (request) => {
		if (isForeignRequest(request.url())) requests.push(request.url())
	})
	await openInViewer(viewer, file)
	await viewer.locator(".comment .time").click()
	await expect(viewer.locator(".drawing-layer line")).toHaveCount(1)
	await expect(viewer.locator(".attachment audio")).toHaveCount(1)
	expect(requests).toEqual([])
	await browser.close()
})
