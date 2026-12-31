import {
	type BrowserType,
	chromium,
	expect,
	firefox,
	test,
	webkit,
} from "@playwright/test"
import {
	environmentSnippet,
	latestSnapshots,
	readEnvironment,
} from "../src/shared/environment.ts"
import type { Report } from "../src/shared/report.ts"
import { storageSnippetLines, webStorageOf } from "../src/shared/web-storage.ts"
import {
	isForeignRequest,
	launchWithExtension,
	openInViewer,
	readDownloadedReport,
	sendToBackground,
	tabIdOf,
} from "./extension.ts"

const PAGE = "http://localhost:4410/redux.html"

let saved: { file: string; report: Report }

test.beforeAll(async () => {
	const harness = await launchWithExtension()
	const page = await harness.context.newPage()
	await page.goto(PAGE)
	await page.evaluate(() => localStorage.setItem("currency", "EUR"))
	const tabId = await tabIdOf(harness, PAGE)
	await sendToBackground(harness, { type: "arm", tabId, reload: true })
	await page.waitForLoadState("load")
	await page.click("#apply")
	await page.evaluate(() => localStorage.setItem("promo", '{"code":"SALE10"}'))
	await page.waitForTimeout(500)
	await sendToBackground(harness, { type: "save-instant-replay", tabId })
	saved = await readDownloadedReport(harness)
	await harness.close()
})

for (const [name, browserType] of [
	["Firefox", firefox],
	["WebKit", webkit],
] as [string, BrowserType][]) {
	test(`the report opens in the viewer in ${name}`, async () => {
		const browser = await browserType.launch().catch((error: Error) => {
			// Playwright Firefox exits with "Could not find profile folder" on this macOS; the skip names the reason.
			test.skip(true, `${name} did not start: ${error.message.split("\n")[0]}`)
			throw error
		})
		const viewer = await browser.newPage()
		const problems: string[] = []
		viewer.on("console", (message) => {
			const text = message.text()
			// The rrweb replay iframe is sandboxed without scripts on purpose: recorded page scripts must not run.
			if (text.includes("frame is sandboxed")) return
			if (/Refused|Content.Security.Policy|blocked/i.test(text))
				problems.push(text)
		})
		viewer.on("pageerror", (error) => problems.push(error.message))
		viewer.on("request", (request) => {
			if (isForeignRequest(request.url()))
				problems.push(`request ${request.url()}`)
		})

		await openInViewer(viewer, saved.file)
		await expect(viewer.locator(".player-stage iframe")).toBeVisible()
		await viewer.locator(".tab", { hasText: "Network" }).click()
		await expect(
			viewer.locator(".timed-list .row-body", { hasText: "/api/fail" }),
		).toBeVisible()

		expect(problems).toEqual([])
		await browser.close()
	})
}

test("the environment snippet restores localStorage in a clean profile", async () => {
	const [local] = webStorageOf(latestSnapshots(saved.report)).filter(
		(stored) => stored.storage === "local",
	)
	const snippet = environmentSnippet(
		readEnvironment(saved.report),
		storageSnippetLines(local?.origin ?? "", local?.items ?? {}),
	)
	const browser = await chromium.launch()
	const context = await browser.newContext()
	const page = await context.newPage()
	await page.goto(PAGE)

	await Promise.all([page.waitForEvent("load"), page.evaluate(snippet)])
	expect(
		await page.evaluate(() => [
			localStorage.getItem("currency"),
			localStorage.getItem("promo"),
		]),
	).toEqual(["EUR", '{"code":"SALE10"}'])
	await browser.close()
})

test("State shows the localStorage key that the page wrote after a step, also in a tab armed without reload", async () => {
	const harness = await launchWithExtension()
	const page = await harness.context.newPage()
	const url = `${PAGE}?no-reload`
	await page.goto(url)
	await page.evaluate(() => localStorage.setItem("currency", "EUR"))
	const tabId = await tabIdOf(harness, url)
	await sendToBackground(harness, { type: "arm", tabId, reload: false })
	await page.waitForTimeout(500)
	await page.click("#apply")
	await page.evaluate(() => localStorage.setItem("promo", '{"code":"SALE10"}'))
	await page.waitForTimeout(500)
	await sendToBackground(harness, { type: "save-instant-replay", tabId })
	const { file } = await readDownloadedReport(harness)
	await harness.close()

	const browser = await chromium.launch()
	const viewer = await browser.newPage()
	await openInViewer(viewer, file)
	await viewer.getByRole("slider", { name: "Replay position" }).press("End")
	await viewer.keyboard.press("Shift+S")
	await viewer.getByRole("button", { name: "Changes" }).click()

	await expect(viewer.locator(".panel")).toContainText("web-storage")
	await expect(viewer.locator(".panel")).toContainText("promo")
	await browser.close()
})
