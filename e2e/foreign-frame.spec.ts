import { resolve } from "node:path"
import { expect, type Page, test } from "@playwright/test"
import { EventType } from "rrweb"
import {
	launchWithExtension,
	readDownloadedReport,
	sendToBackground,
	tabIdOf,
} from "./extension.ts"

/**
 * Another extension puts its frame into the page, as a password manager menu does. Chrome detaches the debugger when
 * such a frame appears and refuses to attach while it stays. boom pauses with its buffer, names the extension, and
 * attaches again when the frame is gone.
 */
const FOREIGN = resolve(import.meta.dirname, "fixtures/foreign-frame-extension")
const PAGE = "http://localhost:4410/redux.html"
/** Another origin, as the CDN of a stand: rrweb cannot read the rules of such a stylesheet. */
const LATE_STYLESHEET = "http://127.0.0.1:4411/style.css?late"

const removeFrame = (page: Page) =>
	page.evaluate(() => document.getElementById("foreign-frame")?.remove())

/** The frame that the fixture extension adds: its page is web accessible, so the stand page can show it again. */
const addFrame = (page: Page, src: string) =>
	page.evaluate((url) => {
		const frame = document.createElement("iframe")
		frame.id = "foreign-frame"
		frame.src = url
		document.body.append(frame)
	}, src)

test("a frame of another extension pauses the recording; the buffer saves and the recording resumes [REC-14]", async () => {
	const harness = await launchWithExtension({ alsoLoad: [FOREIGN] })
	const page = await harness.context.newPage()
	await page.goto(PAGE)
	const frame = page.locator("#foreign-frame")
	await frame.waitFor({ state: "attached" })
	const frameUrl = (await frame.getAttribute("src")) ?? ""
	await removeFrame(page)
	const tabId = await tabIdOf(harness, PAGE)
	const state = () => sendToBackground(harness, { type: "state", tabId })

	await sendToBackground(harness, { type: "arm", tabId, reload: false })
	await page.fill("#promo", "SALE10")
	await page.click("#apply")
	await page.evaluate(() => console.warn("logged before the pause"))
	// The recorder sends its events in batches; this one reaches boom before the pause.
	await page.waitForTimeout(600)

	// The menu opens: Chrome takes the debugger away.
	await addFrame(page, frameUrl)
	await expect
		.poll(async () => (await state()).paused)
		.toMatchObject({ extensionIds: [expect.stringMatching(/^[a-p]{32}$/)] })
	const [blockingId = ""] = (await state()).paused?.extensionIds ?? []
	expect((await state()).armed).toBe(true)
	// The page changes while the debugger is away; the recorder sends that change nowhere. It also loads a
	// cross-origin stylesheet, as Next.js loads the CSS of a lazy chunk: boom sees no response, rrweb cannot inline it.
	await page.evaluate(
		(href) =>
			new Promise((loaded) => {
				document.body.dataset.changedWhilePaused = "yes"
				const link = document.createElement("link")
				link.rel = "stylesheet"
				link.href = href
				link.onload = loaded
				document.head.append(link)
			}),
		LATE_STYLESHEET,
	)

	// The minutes before the pause save, and the editor opens on them.
	const whilePaused = await sendToBackground(harness, {
		type: "save-instant-replay",
		tabId,
	})
	expect(whilePaused.error).toBeUndefined()
	const { report: first } = await readDownloadedReport(harness)
	expect(first.events).toContainEqual(
		expect.objectContaining({ kind: "action", label: "Применить" }),
	)
	// The pause and its cause are in the Console of the report.
	const notes = first.events.flatMap((event) =>
		event.kind === "console" && event.text.startsWith("boom")
			? [event.text]
			: [],
	)
	expect(notes).toEqual([
		expect.stringMatching(/^boom paused recording/),
		`boom: an extension with a frame in the browser may block this tab: ${blockingId}, chrome://extensions/?id=${blockingId}`,
	])
	const [editor] = await Promise.all([
		harness.context.waitForEvent("page"),
		sendToBackground(harness, { type: "open-editor", tabId }),
	])
	await expect(editor.locator(".player-stage iframe").first()).toBeVisible()
	await editor.close()

	// The menu closes: boom attaches again and records what follows.
	await removeFrame(page)
	await expect
		.poll(async () => (await state()).paused, { timeout: 10_000 })
		.toBeUndefined()
	await page.click("#search")
	await page.waitForTimeout(600)
	await sendToBackground(harness, { type: "save-instant-replay", tabId })
	const { report: second } = await readDownloadedReport(harness)
	await harness.close()

	expect(second.events).toContainEqual(
		expect.objectContaining({
			kind: "console",
			text: "boom resumed recording",
		}),
	)
	expect(second.events).toContainEqual(
		expect.objectContaining({ kind: "action", label: "Найти" }),
	)
	// Chrome repeats the console messages of the document when boom attaches again; the report keeps each once.
	const beforePause = second.events.filter(
		(event) =>
			event.kind === "console" && event.text === "logged before the pause",
	)
	expect(beforePause).toHaveLength(1)
	// A new full snapshot after the resume shows the page as it is, so the replay does not stay on the old page.
	const resumedAt =
		second.events.find(
			(event) =>
				event.kind === "console" && event.text === "boom resumed recording",
		)?.t ?? Number.POSITIVE_INFINITY
	const snapshotsAfterResume = second.events.filter(
		(event) =>
			event.kind === "dom" &&
			event.event.type === EventType.FullSnapshot &&
			event.t >= resumedAt,
	)
	expect(JSON.stringify(snapshotsAfterResume)).toContain(
		"data-changed-while-paused",
	)
	// The stylesheet loaded during the pause still reaches the offline replay.
	expect(second.assets.map((asset) => asset.url)).toContain(LATE_STYLESHEET)
})

test("a page that has the frame from the start pauses at once and names the extension [REC-14]", async () => {
	const harness = await launchWithExtension({ alsoLoad: [FOREIGN] })
	const page = await harness.context.newPage()
	await page.goto(PAGE)
	await page.locator("#foreign-frame").waitFor({ state: "attached" })
	// The frame has loaded: from now on Chrome refuses the debugger on this tab.
	await page.waitForTimeout(1500)
	const tabId = await tabIdOf(harness, PAGE)

	const armed = await sendToBackground(harness, {
		type: "arm",
		tabId,
		reload: true,
	})
	const saved = await sendToBackground(harness, {
		type: "save-instant-replay",
		tabId,
	})
	await harness.close()

	expect(armed).toMatchObject({
		armed: true,
		paused: { extensionIds: [expect.stringMatching(/^[a-p]{32}$/)] },
	})
	expect(armed.error).toBeUndefined()
	expect(saved.error).toBeUndefined()
})
