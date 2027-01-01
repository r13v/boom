import { expect, test } from "@playwright/test"
import type { DebugLogFile } from "../src/shared/debug-log.ts"
import {
	type Harness,
	launchWithExtension,
	sendToBackground,
	tabIdOf,
} from "./extension.ts"

/** Extension APIs available in the control page; the e2e project has no Chrome types. */
declare const chrome: {
	storage: { local: { set(items: object): Promise<void> } }
	runtime: { sendMessage(message: unknown): Promise<DebugLogFile> }
}

const URL = "http://localhost:4410/redux.html"
const PROMO = "promo-secret-42"

let harness: Harness

test.beforeAll(async () => {
	harness = await launchWithExtension()
})

test.afterAll(async () => {
	await harness.close()
})

const exportLog = () =>
	harness.control.evaluate(() =>
		chrome.runtime.sendMessage({ type: "debug-log" }),
	)

test("the debug log holds boom, recorder and plugin lines, survives a service worker restart and keeps page data out [REC-11]", async () => {
	await harness.control.evaluate(() =>
		chrome.storage.local.set({ debugLog: true }),
	)
	const page = await harness.context.newPage()
	await page.goto(URL)
	const tabId = await tabIdOf(harness, URL)
	await sendToBackground(harness, { type: "arm", tabId, reload: true })
	await page.waitForLoadState("load")
	await page.fill("#promo", PROMO)
	await page.click("#search")
	await expect(page.locator("#count")).toHaveText("1")
	await page.waitForTimeout(500)
	await sendToBackground(harness, { type: "disarm", tabId })
	await page.close()
	// Lines reach IndexedDB in batches; the restart below drops the ones still in memory.
	await harness.control.waitForTimeout(1500)

	// Chrome stops an idle extension service worker on its own; the log must still be there.
	const cdp = await harness.context.newCDPSession(harness.control)
	await cdp.send("ServiceWorker.enable")
	await cdp.send("ServiceWorker.stopAllWorkers")
	await harness.control.reload()

	const file = await exportLog()
	const lines = file.entries.map((entry) => `${entry.source}: ${entry.message}`)

	expect(lines).toEqual(
		expect.arrayContaining([
			"background: debug log on",
			"background: arm",
			"capture: arming",
			"capture: session setup",
			"capture: armed",
			"recorder: started",
			"redux: installed",
			"redux: first plugin action",
			"redux: first snapshot state",
			"background: disarm",
			"background: service worker started",
		]),
	)
	expect(file.entries.find((entry) => entry.source === "redux")?.tabId).toBe(
		tabId,
	)
	expect(JSON.stringify(file)).not.toContain(PROMO)
})

test("with the debug log off boom writes nothing", async () => {
	await harness.control.evaluate(() =>
		chrome.storage.local.set({ debugLog: false }),
	)
	await harness.control.evaluate(() =>
		chrome.storage.local.set({ debugLog: true }),
	)
	await harness.control.waitForTimeout(200)
	await harness.control.evaluate(() =>
		chrome.storage.local.set({ debugLog: false }),
	)
	const page = await harness.context.newPage()
	await page.goto(URL)
	const tabId = await tabIdOf(harness, URL)
	await sendToBackground(harness, { type: "arm", tabId, reload: true })
	await page.waitForLoadState("load")
	await page.waitForTimeout(500)
	await sendToBackground(harness, { type: "disarm", tabId })
	await page.close()

	const file = await exportLog()

	expect(file.entries.map((entry) => entry.message)).toEqual([
		"debug log on",
		"debug log off",
	])
})
