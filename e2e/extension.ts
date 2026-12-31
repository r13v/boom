import { createHash } from "node:crypto"
import { copyFile, readdir, readFile, stat } from "node:fs/promises"
import { basename, join, resolve } from "node:path"
import {
	type BrowserContext,
	chromium,
	expect,
	type Page,
} from "@playwright/test"
import type { BackgroundRequest, TabState } from "../src/extension/messages.ts"
import type { Report } from "../src/shared/report.ts"
import {
	type ReportFile,
	readReportFile,
} from "../src/shared/report-archive.ts"
import { tempDir } from "./temp.ts"

/** Extension APIs available in the control page; the e2e project has no Chrome types. */
declare const chrome: {
	tabs: { query(query: { url: string }): Promise<{ id?: number }[]> }
	runtime: {
		sendMessage(message: unknown): Promise<TabState>
		lastError?: { message?: string }
	}
	tabCapture: {
		getMediaStreamId(
			options: { targetTabId: number },
			callback: (id: string) => void,
		): void
	}
}

const EXTENSION_PATH = resolve(import.meta.dirname, "../.output/chrome-mv3")

/**
 * Chrome names an unpacked extension by its folder: the first 32 hex digits of the SHA-256 of the path, written with
 * the letters a–p.
 */
export function unpackedExtensionId(path = EXTENSION_PATH) {
	const hex = createHash("sha256").update(path).digest("hex").slice(0, 32)

	return [...hex]
		.map((digit) => String.fromCharCode(97 + Number.parseInt(digit, 16)))
		.join("")
}

export type Harness = {
	context: BrowserContext
	downloads: string
	/** An extension page that talks to the background as the popup does. */
	control: Page
	close(): Promise<void>
}

/**
 * `userAgent` replaces HeadlessChrome: some stands answer it with an nginx 500. `mobile` emulates a phone.
 * `extensionPath` loads a copy of the build, for tests that change its files.
 */
export async function launchWithExtension(
	options: {
		userAgent?: string
		mobile?: boolean
		extensionPath?: string
		/** Other unpacked extensions loaded next to boom; they have no service worker, so the first one is boom's. */
		alsoLoad?: string[]
		/** More Chrome flags, for example a fake microphone. */
		args?: string[]
		/** Files of runtime plugins to install on the plugins page before the test. */
		plugins?: string[]
	} = {},
): Promise<Harness> {
	const extension = [
		options.extensionPath ?? EXTENSION_PATH,
		...(options.alsoLoad ?? []),
	].join(",")
	const downloads = await tempDir("downloads-")
	// An empty userDataDir is a temporary profile that Playwright removes on close, on exit and on SIGINT or SIGTERM.
	const context = await chromium.launchPersistentContext("", {
		channel: "chromium",
		// Playwright saves accepted downloads here under generated names, including downloads the extension starts.
		acceptDownloads: true,
		...(options.userAgent && { userAgent: options.userAgent }),
		...(options.mobile && {
			isMobile: true,
			hasTouch: true,
			deviceScaleFactor: 3,
		}),
		downloadsPath: downloads,
		args: [
			`--disable-extensions-except=${extension}`,
			`--load-extension=${extension}`,
			...(options.args ?? []),
		],
	})
	const worker =
		context.serviceWorkers()[0] ?? (await context.waitForEvent("serviceworker"))
	const extensionId = new URL(worker.url()).host
	const control = await context.newPage()
	await control.goto(`chrome-extension://${extensionId}/popup.html`)
	if (options.plugins?.length) {
		const page = await context.newPage()
		await page.goto(`chrome-extension://${extensionId}/options.html`)
		for (const [index, file] of options.plugins.entries()) {
			await page.getByLabel("Add a plugin file").setInputFiles(file)
			await expect(page.locator(".plugins-item")).toHaveCount(index + 1)
		}
		await page.close()
	}

	return { context, downloads, control, close: () => context.close() }
}

export async function tabIdOf(harness: Harness, url: string) {
	return harness.control.evaluate(async (pattern) => {
		const [tab] = await chrome.tabs.query({ url: pattern })
		return tab?.id ?? -1
	}, url)
}

export async function sendToBackground(
	harness: Harness,
	request: BackgroundRequest,
): Promise<TabState> {
	return harness.control.evaluate(
		(message) => chrome.runtime.sendMessage(message),
		request,
	)
}

/**
 * A tab capture stream ID, as the popup gets one: `tabCapture` wants a gesture in an extension page, which a click
 * in the control page gives. The harness must run with `--allowlisted-extension-id`, because a test cannot invoke
 * boom on the tab with the toolbar button.
 */
export async function tabStreamId(harness: Harness, tabId: number) {
	await harness.control.evaluate((target) => {
		const button = document.createElement("button")
		button.id = "capture"
		button.textContent = "capture"
		button.onclick = () => {
			;(window as unknown as { stream: Promise<string> }).stream = new Promise(
				(resolve) =>
					chrome.tabCapture.getMediaStreamId({ targetTabId: target }, (id) =>
						resolve(id || `error: ${chrome.runtime.lastError?.message}`),
					),
			)
		}
		document.body.append(button)
	}, tabId)
	await harness.control.bringToFront()
	await harness.control.click("#capture")

	return harness.control.evaluate(
		() => (window as unknown as { stream: Promise<string> }).stream,
	)
}

/** The viewer that the fixture server serves from `dist/viewer`. */
export const VIEWER_URL = "http://localhost:4410/viewer/"

/**
 * The report file that the extension downloaded last; Playwright names downloaded files by GUID and deletes them
 * with the browser, so `file` is a copy that outlives it.
 */
export async function readDownloadedReport(
	harness: Harness,
): Promise<ReportFile & { file: string }> {
	for (let attempt = 0; attempt < 50; attempt++) {
		const files = await readdir(harness.downloads)
		if (files.length > 0) {
			const downloaded = await newestFile(harness.downloads, files)
			const read = await readReportAt(downloaded).catch(() => undefined)
			if (read) {
				const copy = await tempDir("report-")
				const file = join(copy, "report.boom.zip")
				await copyFile(downloaded, file)

				return { ...read, file }
			}
		}
		await new Promise((done) => setTimeout(done, 100))
	}

	throw new Error("No report was downloaded")
}

export async function readReportAt(file: string) {
	return readReportFile(new File([await readFile(file)], basename(file)))
}

/** Opens a report file in the viewer as QA does: the file input of the start page. */
export async function openInViewer(viewer: Page, file: string) {
	await viewer.goto(VIEWER_URL)
	await viewer.getByLabel("Report file").setInputFiles(file)
}

/** A request of the viewer page that is not the code of the viewer: the replay or the viewer reached out. */
export const isForeignRequest = (url: string) =>
	/^https?:/.test(url) && !url.startsWith(VIEWER_URL)

async function newestFile(directory: string, files: string[]) {
	const stats = await Promise.all(
		files.map(async (file) => ({
			file,
			mtime: (await stat(join(directory, file))).mtimeMs,
		})),
	)
	const newest = stats.sort((a, b) => b.mtime - a.mtime)[0]?.file ?? ""

	return join(directory, newest)
}

/** Arms the tab of `url` with a reload, runs `act`, saves Instant Replay and returns the downloaded report. */
export async function recordPage(
	harness: Harness,
	url: string,
	act?: (page: Page) => Promise<void>,
) {
	const page = await harness.context.newPage()
	await page.goto(url)
	const tabId = await tabIdOf(harness, url)
	await sendToBackground(harness, { type: "arm", tabId, reload: true })
	await page.waitForLoadState("load")
	await act?.(page)
	await page.waitForTimeout(500)
	const saved = await sendToBackground(harness, {
		type: "save-instant-replay",
		tabId,
	})
	expect(saved.error).toBeUndefined()
	await sendToBackground(harness, { type: "disarm", tabId })
	await page.close()

	return readDownloadedReport(harness)
}

/** The latest snapshot that `plugin` saved under `key`. */
export function snapshotOf(report: Report, plugin: string, key: string) {
	return report.events.findLast(
		(event) =>
			event.kind === "snapshot" && event.plugin === plugin && event.key === key,
	)
}

/** Opens a saved report in the viewer in a separate browser and records every load beyond the viewer and CSP refusal. */
export async function openReport(
	file: string,
	/** Lets the plugins that came in the report run, as a reader who trusts the file does. */
	options: { runPlugins?: boolean } = {},
) {
	const browser = await chromium.launch()
	const viewer = await browser.newPage({
		viewport: { width: 1440, height: 900 },
	})
	const networkRequests: string[] = []
	// Chromium refuses CSP-blocked loads before the network layer, so they show only as console errors.
	const refused: string[] = []
	viewer.on("request", (request) => {
		if (isForeignRequest(request.url())) networkRequests.push(request.url())
	})
	viewer.on("console", (message) => {
		if (message.text().includes("Refused to")) refused.push(message.text())
	})
	await openInViewer(viewer, file)
	await expect(viewer.locator(".player-stage iframe")).toBeVisible()
	if (options.runPlugins) {
		await viewer.getByRole("button", { name: "Run for now" }).click()
		await expect(viewer.locator(".report-plugins")).toHaveCount(0)
	}

	return { viewer, networkRequests, refused, close: () => browser.close() }
}
