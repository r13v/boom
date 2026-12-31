import { chromium, type Page, type Response } from "@playwright/test"
import { RRWEB } from "../src/shared/replay-resources.ts"
import type { Report } from "../src/shared/report.ts"
import {
	type Harness,
	isForeignRequest,
	launchWithExtension,
	openInViewer,
	readDownloadedReport,
	sendToBackground,
	tabIdOf,
} from "./extension.ts"

/** The page of a test stand that the stand tests record. */
export const STAND = process.env.BOOM_STAND_URL

/** Stands answer the HeadlessChrome user agent with an nginx 500. */
export const USER_AGENT =
	"Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/156.0.0.0 Safari/537.36"
const MOBILE_USER_AGENT =
	"Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/156.0.0.0 Mobile Safari/537.36"
const DESKTOP = { width: 1440, height: 900 }
/** iPhone 13–15 CSS width, the one QA names in mobile bugs. */
const PHONE = { width: 390, height: 844 }
const LOAD_ATTEMPTS = 6

/** Stands behind a balancer answer 500 from a broken instance now and then; the test needs a page that loaded. */
export async function loadUntilOk(load: () => Promise<Response | null>) {
	for (let attempt = 0; attempt < LOAD_ATTEMPTS; attempt++) {
		const response = await load()
		if (response?.ok()) return
	}
	throw new Error(`The stand answered with an error ${LOAD_ATTEMPTS} times`)
}

/**
 * Opens `url` in an armed tab, runs `steps`, saves Instant Replay and returns the downloaded report.
 * Arming injects the recorder into new documents, so the page is reloaded once after arming. When `steps` returns
 * another page (a tab that the armed page opened, armed too), the report of that tab is saved instead.
 */
export async function recordOnStand(
	url: string,
	steps: (page: Page) => Promise<unknown>,
	options: { mobile?: boolean; args?: string[]; plugins?: string[] } = {},
): Promise<{ file: string; report: Report; harness: Harness }> {
	const harness = await launchWithExtension({
		userAgent: options.mobile ? MOBILE_USER_AGENT : USER_AGENT,
		mobile: options.mobile,
		args: options.args,
		plugins: options.plugins,
	})
	const page = await harness.context.newPage()
	await page.setViewportSize(options.mobile ? PHONE : DESKTOP)
	await loadUntilOk(() =>
		page.goto(url, { waitUntil: "load", timeout: 60_000 }),
	)
	const tabId = await tabIdOf(harness, `${new URL(page.url()).origin}/*`)
	await sendToBackground(harness, { type: "arm", tabId, reload: false })
	await loadUntilOk(() => page.reload({ waitUntil: "load", timeout: 60_000 }))

	const returned = await steps(page)
	const savedPage =
		returned && typeof (returned as Page).url === "function"
			? (returned as Page)
			: page
	const saved = await sendToBackground(harness, {
		type: "save-instant-replay",
		tabId:
			savedPage === page
				? tabId
				: await tabIdOf(harness, `${savedPage.url().split("?")[0] ?? ""}*`),
	})
	if (saved.error) throw new Error(`Saving the report failed: ${saved.error}`)
	const { file, report } = await readDownloadedReport(harness)

	return { file, report, harness }
}

/** Opens the saved report in the viewer and plays it: image load results in the replay and CSP refusals. */
export async function replayOffline(file: string) {
	const browser = await chromium.launch()
	const viewer = await browser.newPage({
		viewport: { width: 1440, height: 900 },
	})
	const refused: string[] = []
	const requests: string[] = []
	viewer.on("console", (message) => {
		if (message.text().includes("Refused to")) refused.push(message.text())
	})
	viewer.on("request", (request) => {
		if (isForeignRequest(request.url())) requests.push(request.url())
	})
	await openInViewer(viewer, file)
	await viewer.locator(".player-stage iframe").first().waitFor()
	await viewer.getByRole("button", { name: "Play", exact: true }).click()
	await viewer.waitForTimeout(3000)
	const frame = viewer
		.frames()
		.find((candidate) => candidate !== viewer.mainFrame())
	// An image the page never requested (a lazy gallery slide) has no asset; the replay gives it an empty src.
	const images =
		(await frame?.evaluate(() =>
			[...document.querySelectorAll("img")].map((image) => ({
				src: (image.getAttribute("src") ?? "").slice(0, 120),
				loaded: image.naturalWidth > 0,
			})),
		)) ?? []
	await browser.close()

	return { images, refused, requests, file }
}

type DomNode = {
	tagName?: string
	attributes?: Record<string, unknown>
	childNodes?: DomNode[]
}

/** `src` and `srcset` URLs of every `<img>` and `<source>` in full snapshots and added nodes of the recording. */
export function imageUrlsInDom(report: Report) {
	const urls = new Set<string>()
	const walk = (node: DomNode) => {
		if (node.tagName === "img" || node.tagName === "source") {
			const { src, srcset } = node.attributes ?? {}
			if (typeof src === "string") urls.add(src)
			if (typeof srcset === "string")
				for (const candidate of srcset.split(","))
					urls.add(candidate.trim().split(/\s+/)[0] ?? "")
		}
		for (const child of node.childNodes ?? []) walk(child)
	}
	for (const event of report.events) {
		if (event.kind !== "dom") continue
		const { type, data } = event.event as {
			type: number
			data: { source?: number; node?: DomNode; adds?: { node: DomNode }[] }
		}
		if (type === RRWEB.fullSnapshot && data.node) walk(data.node)
		if (type === RRWEB.incrementalSnapshot && data.source === RRWEB.mutation)
			for (const add of data.adds ?? []) walk(add.node)
	}

	return urls
}
