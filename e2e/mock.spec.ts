import { expect, test } from "@playwright/test"
import { mockSet } from "../src/shared/mock-answers.ts"
import {
	launchWithExtension,
	readDownloadedReport,
	sendToBackground,
	tabIdOf,
} from "./extension.ts"

test("mock mode answers the recorded API requests from a report and lets the others through [REC-4]", async () => {
	const harness = await launchWithExtension()
	const url = "http://localhost:4410/counter.html"
	const page = await harness.context.newPage()
	await page.goto(url)
	const tabId = await tabIdOf(harness, url)
	await sendToBackground(harness, { type: "arm", tabId, reload: true })
	await page.waitForLoadState("load")
	await expect(page.locator("#counter")).toHaveText(/counter \d+/)
	const recordedText = await page.locator("#counter").textContent()
	await sendToBackground(harness, { type: "save-instant-replay", tabId })
	await sendToBackground(harness, { type: "disarm", tabId })
	const { report: source } = await readDownloadedReport(harness)

	// The live server would now answer a higher number.
	const mock = mockSet(source)
	await sendToBackground(harness, { type: "arm", tabId, reload: true, mock })
	await page.waitForLoadState("load")
	await expect(page.locator("#counter")).toHaveText(recordedText ?? "")
	await page.click("#live")
	await expect(page.locator("#live-answer")).toHaveText("live true")
	await page.waitForTimeout(300)
	await sendToBackground(harness, { type: "save-instant-replay", tabId })
	const { report } = await readDownloadedReport(harness)
	await harness.close()

	const requests = report.events.flatMap((event) =>
		event.kind === "network" && event.url.includes("/api/") ? [event] : [],
	)
	expect(report.meta.mockedFrom).toContain("counter.html")
	expect(
		requests.find((event) => event.url.endsWith("/api/counter"))?.mocked,
	).toBe(true)
	expect(
		requests.find((event) => event.url.includes("/api/echo"))?.mocked,
	).toBeUndefined()
})
