import { cp, readFile, writeFile } from "node:fs/promises"
import { join, resolve } from "node:path"
import { expect, test } from "@playwright/test"
import { launchWithExtension, sendToBackground } from "./extension.ts"
import { tempDir } from "./temp.ts"

/** The updater replaces the files of a running unpacked boom; boom sees the new version and restarts on it. */
test("boom restarts on a newer build that the updater put into its folder", async () => {
	const folder = await tempDir("unpacked-")
	await cp(resolve(import.meta.dirname, "../.output/chrome-mv3"), folder, {
		recursive: true,
	})
	const harness = await launchWithExtension({ extensionPath: folder })
	// Every QA who loaded boom unpacked has Developer mode on; without it Chrome disables an unpacked extension that
	// reloads (unsupportedDeveloperExtension).
	const extensions = await harness.context.newPage()
	await extensions.goto("chrome://extensions")
	await extensions.evaluate(() => {
		const toolbar = document
			.querySelector("extensions-manager")
			?.shadowRoot?.querySelector("extensions-toolbar")
		const toggle = toolbar?.shadowRoot?.querySelector<HTMLElement>("#devMode")
		toggle?.click()
	})
	const before = await sendToBackground(harness, {
		type: "check-update",
		tabId: -1,
	})
	expect(before.updateReady).toBeUndefined()

	const manifestPath = join(folder, "manifest.json")
	const manifest = JSON.parse(await readFile(manifestPath, "utf8"))
	await writeFile(
		manifestPath,
		JSON.stringify({ ...manifest, version: "99.0.0" }),
	)
	const after = await sendToBackground(harness, {
		type: "check-update",
		tabId: -1,
	})
	expect(after.updateReady).toBe("99.0.0")

	const restarted = harness.context.waitForEvent("serviceworker")
	await harness.control
		.evaluate(() =>
			(
				globalThis as unknown as {
					chrome: {
						runtime: { sendMessage(message: unknown): Promise<unknown> }
					}
				}
			).chrome.runtime.sendMessage({ type: "apply-update", tabId: -1 }),
		)
		.catch(() => {})
	const worker = await restarted
	const version = await worker.evaluate(
		() =>
			(
				globalThis as unknown as {
					chrome: { runtime: { getManifest(): { version: string } } }
				}
			).chrome.runtime.getManifest().version,
	)
	expect(version).toBe("99.0.0")
	await harness.close()
})
