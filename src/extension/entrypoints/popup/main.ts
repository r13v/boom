import { browser } from "wxt/browser"
import { DEBUG_LOG_KEY, type DebugLogFile } from "../../../shared/debug-log.ts"
import { type MockSet, mockSet } from "../../../shared/mock-answers.ts"
import { readReportFile } from "../../../shared/report-archive.ts"
import {
	intlFor,
	LOCALES,
	type Locale,
	type MessageId,
	storedLocale,
	storeLocale,
} from "../../../viewer/i18n/messages.ts"
import { openErrorText } from "../../../viewer/lib/format.ts"
import {
	type BackgroundRequest,
	FULL_RECORDING_HOSTS_KEY,
	LOCALE_KEY,
	type TabState,
} from "../../messages.ts"

type Action = {
	label: string
	request: BackgroundRequest["type"]
	primary?: boolean
	reload?: boolean
	shortcut?: string
	/** What the action does, under its label. */
	hint?: string
	/** A small action in the grid under the main one. */
	secondary?: boolean
	/** A quiet text button at the end, such as Disarm. */
	link?: boolean
	/** Arms the tab in mock mode with the answers of the loaded report. */
	mock?: MockSet
}

const DETACH_REASONS: Record<string, MessageId> = {
	canceled_by_user: "popup.detach.canceled",
	target_closed: "popup.detach.closed",
}

let intl = intlFor(storedLocale())
const say = (id: MessageId, values?: Record<string, string | number>) =>
	intl.formatMessage({ id }, values)

/** How many minutes the dashcam keeps; read when a tab is armed. */
const MINUTES_KEY = "replayMinutes"
const DEFAULT_MINUTES = 5
const MAX_MINUTES = 60

const status = document.querySelector<HTMLElement>("#status")
const stateBadge = document.querySelector<HTMLElement>("#state")
const actions = document.querySelector<HTMLElement>("#actions")
const minutesInput = document.querySelector<HTMLInputElement>("#minutes")
const updateBox = document.querySelector<HTMLElement>("#update")
const about = document.querySelector<HTMLElement>("#about")
const mockFile = document.querySelector<HTMLInputElement>("#mock-file")
const mockSummary = document.querySelector<HTMLElement>("#mock-summary")
const mockName = document.querySelector<HTMLElement>("#mock-name")
const debugToggle = document.querySelector<HTMLInputElement>("#debug-log")
const exportDebug = document.querySelector<HTMLButtonElement>("#export-debug")
const loadBox = document.querySelector<HTMLElement>("#load")
const loadText = document.querySelector<HTMLElement>("#load-text")
const loadFull = document.querySelector<HTMLInputElement>("#load-full")
const loadFullText = document.querySelector<HTMLElement>("#load-full-text")
const incognitoBox = document.querySelector<HTMLElement>("#incognito")
/** Answers of the report that the developer loaded for mock mode. */
let loadedMock: MockSet | undefined
let minutes = DEFAULT_MINUTES
let lastState: TabState = { armed: false, recording: false }
/** The line under the mock file, rebuilt when QA switches the language. */
let mockText: (() => string) | undefined

// Chrome shows the popup at its load event, which does not wait for the awaits below: the texts that need no data go
// in first, with the hidden layout of an idle tab, so the popup opens at its final size and only the state fills in.
if (about) {
	const version = document.createElement("span")
	version.textContent = `boom ${browser.runtime.getManifest().version}`
	about.append(version)
	if (__BOOM_UPDATES_URL__) {
		const link = document.createElement("a")
		link.href = __BOOM_UPDATES_URL__
		link.target = "_blank"
		link.dataset.i18n = "popup.openReport"
		about.append(link)
	}
	about.append(renderLocaleSwitch())
}
translatePage()
render(lastState)

const [[tab], stored] = await Promise.all([
	browser.tabs.query({ active: true, currentWindow: true }),
	browser.storage.local.get([MINUTES_KEY, DEBUG_LOG_KEY]),
])
minutes = Number(stored[MINUTES_KEY]) || DEFAULT_MINUTES

/** The texts of `index.html`: `data-i18n` is the text of an element, `data-i18n-label` its accessible name. */
function translatePage() {
	document.documentElement.lang = intl.locale
	for (const element of document.querySelectorAll<HTMLElement>("[data-i18n]"))
		element.textContent = say(element.dataset.i18n as MessageId)
	for (const element of document.querySelectorAll<HTMLElement>(
		"[data-i18n-label]",
	))
		element.setAttribute(
			"aria-label",
			say(element.dataset.i18nLabel as MessageId),
		)
	if (mockSummary && mockText) mockSummary.textContent = mockText()
}

/** EN | RU, as in the editor; the choice is shared with the editor and with the bug draft of the background. */
function renderLocaleSwitch() {
	const fieldset = document.createElement("fieldset")
	fieldset.className = "locale-switch"
	fieldset.setAttribute("data-i18n-label", "locale.label")
	const buttons = LOCALES.map((locale) => {
		const button = document.createElement("button")
		button.type = "button"
		button.lang = locale
		button.textContent = locale.toUpperCase()
		button.setAttribute("aria-pressed", String(intl.locale === locale))
		button.addEventListener("click", () => chooseLocale(locale))
		return button
	})
	fieldset.append(...buttons)

	return fieldset
}

function chooseLocale(locale: Locale) {
	intl = intlFor(locale)
	storeLocale(locale)
	browser.storage.local.set({ [LOCALE_KEY]: locale }).catch(() => {})
	for (const button of document.querySelectorAll<HTMLButtonElement>(
		".locale-switch button",
	))
		button.setAttribute("aria-pressed", String(button.lang === locale))
	translatePage()
	render(lastState)
}

function setMinutes(value: number) {
	minutes = Math.min(Math.max(Math.round(value) || 1, 1), MAX_MINUTES)
	if (minutesInput) minutesInput.value = String(minutes)
	browser.storage.local.set({ [MINUTES_KEY]: minutes }).catch(() => {})
	render(lastState)
}

if (minutesInput) {
	minutesInput.value = String(minutes)
	minutesInput.addEventListener("change", () =>
		setMinutes(Number(minutesInput.value)),
	)
}
document
	.querySelector("#less")
	?.addEventListener("click", () => setMinutes(minutes - 1))
document
	.querySelector("#more")
	?.addEventListener("click", () => setMinutes(minutes + 1))

// Only QA can allow incognito, on the card of boom; without it the popup does not open in an incognito window.
browser.extension
	.isAllowedIncognitoAccess()
	.then((allowed) => {
		if (incognitoBox) incognitoBox.hidden = allowed
	})
	.catch(() => {})
document
	.querySelector("#open-plugins")
	?.addEventListener("click", () => void browser.runtime.openOptionsPage())
document
	.querySelector("#allow-incognito")
	?.addEventListener("click", () => openExtensionCard(browser.runtime.id))

function showDebug(on: boolean) {
	if (debugToggle) debugToggle.checked = on
	if (exportDebug) exportDebug.hidden = !on
}

showDebug(stored[DEBUG_LOG_KEY] === true)
debugToggle?.addEventListener("change", () => {
	showDebug(debugToggle.checked)
	browser.storage.local
		.set({ [DEBUG_LOG_KEY]: debugToggle.checked })
		.catch(() => {})
})
exportDebug?.addEventListener("click", () => {
	browser.runtime
		.sendMessage({ type: "debug-log" })
		.then((file: DebugLogFile) => saveDebugLog(file))
		.catch((error: unknown) => render({ ...lastState, error: String(error) }))
})

/** The popup has URL.createObjectURL, unlike the service worker; a small JSON file needs no offscreen document. */
function saveDebugLog(file: DebugLogFile) {
	const blob = new Blob([JSON.stringify(file, null, 2)], {
		type: "application/json",
	})
	const link = document.createElement("a")
	link.href = URL.createObjectURL(blob)
	link.download = `boom-debug-${new Date(file.exportedAt).toISOString().replace(/[:.]/g, "-")}.json`
	link.click()
	if (exportDebug)
		exportDebug.textContent = say("popup.debugExported", {
			count: file.entries.length,
		})
}

mockFile?.addEventListener("change", () => {
	const file = mockFile.files?.[0]
	if (!file || !mockSummary) return

	readReportFile(file)
		.then(({ report }) => {
			const loaded = mockSet(report)
			loadedMock = loaded
			if (mockName) {
				mockName.textContent = file.name
				delete mockName.dataset.i18n
			}
			mockSummary.className = ""
			mockText = () =>
				say("popup.mockLoaded", {
					answers: loaded.answers.length,
					hosts: loaded.hosts.join(", ") || say("popup.noHost"),
					skipped: loaded.skipped,
				})
			mockSummary.textContent = mockText()
			render(lastState)
		})
		.catch((error: unknown) => {
			loadedMock = undefined
			if (mockName) {
				mockName.dataset.i18n = "popup.chooseReport"
				mockName.textContent = say("popup.chooseReport")
			}
			mockSummary.className = "error"
			mockText = () => openErrorText(error, intl)
			mockSummary.textContent = mockText()
			render(lastState)
		})
})

async function send(
	type: BackgroundRequest["type"],
	reload = false,
	mock?: MockSet,
) {
	if (tab?.id === undefined) return

	// The stream ID needs the gesture of QA in this page: the service worker cannot ask for it.
	const stream: TabStream = type === "arm" ? await streamForArming(tab.id) : {}
	if (type === "start-video")
		stream.streamId = await browser.tabCapture.getMediaStreamId({
			targetTabId: tab.id,
		})
	const request = {
		type,
		tabId: tab.id,
		reload,
		replayMs: minutes * 60_000,
		...(mock && { mock }),
		...(stream.streamId && { streamId: stream.streamId }),
	} as BackgroundRequest
	const state: TabState = await browser.runtime.sendMessage(request)
	render(
		stream.error
			? {
					...state,
					error: say("popup.videoFailed", { reason: stream.error }),
				}
			: state,
	)
	// The editor opens in a tab of its own; the popup has nothing more to show.
	if (type === "open-editor") window.close()
}

type TabStream = { streamId?: string; error?: string }

/** Arming goes on without the video when Chrome refuses the stream, such as for a tab that another capture holds. */
async function streamForArming(tabId: number): Promise<TabStream> {
	try {
		return {
			streamId: await browser.tabCapture.getMediaStreamId({
				targetTabId: tabId,
			}),
		}
	} catch (error) {
		return { error: String(error) }
	}
}

function actionsFor(state: TabState): Action[] {
	if (!state.armed) {
		const mockAction: Action[] = loadedMock
			? [
					{
						label: say("popup.armMock"),
						request: "arm",
						reload: true,
						primary: true,
						mock: loadedMock,
					},
				]
			: []

		// With a report loaded, arming with its answers is what the developer came for.
		return [
			...mockAction,
			{
				label: say("popup.armReload"),
				hint: say("popup.armReloadHint"),
				request: "arm",
				reload: true,
				primary: !loadedMock,
			},
			{
				label: say("popup.armNow"),
				hint: say("popup.armNowHint"),
				request: "arm",
			},
		]
	}
	if (state.recording)
		return [
			{
				label: say("popup.stop"),
				hint: say("popup.stopHint"),
				request: "stop-recording",
				primary: true,
			},
			{
				label: say("app.screenshot"),
				request: "screenshot",
				secondary: true,
			},
		]

	return [
		{
			label: say("popup.openLast", { minutes }),
			hint: say("popup.openLastHint"),
			request: "open-editor",
			primary: true,
			shortcut: "⌥⇧X",
		},
		{
			label: say("popup.quickSave"),
			request: "save-instant-replay",
			secondary: true,
		},
		{ label: say("app.screenshot"), request: "screenshot", secondary: true },
		{
			label: say("popup.startRecording"),
			request: "start-recording",
			secondary: true,
		},
		...(state.video
			? []
			: [
					{
						label: say("popup.addVideo"),
						request: "start-video",
						secondary: true,
					} as const,
				]),
		{ label: say("popup.disarm"), request: "disarm", link: true },
	]
}

function statusText(state: TabState) {
	if (state.error) return state.error
	if (state.paused) return say("popup.status.paused")
	if (state.mockedFrom)
		return say("popup.status.mock", { report: state.mockedFrom })
	if (state.recording) return say("popup.status.recording")
	if (state.armed)
		return say(state.video ? "popup.status.armedVideo" : "popup.status.armed", {
			minutes,
		})
	if (state.detachReason) {
		const reason = DETACH_REASONS[state.detachReason]

		return reason
			? say(reason)
			: say("popup.detach.other", { reason: state.detachReason })
	}

	return say("popup.status.idle")
}

function stateLabel(state: TabState) {
	if (state.paused) return [say("popup.state.paused"), ""] as const
	if (state.recording)
		return [say("popup.state.recording"), "recording"] as const
	if (state.armed) return [say("popup.state.armed"), "armed"] as const

	return [say("popup.state.idle"), ""] as const
}

function render(state: TabState) {
	lastState = state
	if (!status || !actions || !stateBadge) return

	status.textContent = statusText(state)
	status.className = state.error ? "error" : ""
	if (!state.error && state.paused) status.className = "paused"
	const [label, kind] = stateLabel(state)
	stateBadge.textContent = label
	stateBadge.className = `state ${kind}`
	const buttons = actionsFor(state).map((action) => {
		const button = document.createElement("button")
		const text = document.createElement("span")
		text.className = "label"
		text.textContent = action.label
		if (action.hint) {
			const hint = document.createElement("span")
			hint.className = "hint"
			hint.textContent = action.hint
			text.append(hint)
			button.classList.add("with-hint")
		}
		button.append(text)
		if (action.shortcut) {
			const key = document.createElement("kbd")
			key.textContent = action.shortcut
			button.append(key)
		}
		if (action.primary) button.classList.add("primary")
		if (action.link) button.classList.add("link")
		button.dataset.secondary = String(Boolean(action.secondary))
		button.addEventListener("click", () => {
			button.disabled = true
			send(action.request, action.reload, action.mock).catch((error: unknown) =>
				render({ ...state, error: String(error) }),
			)
		})
		return button
	})
	for (const id of state.paused?.extensionIds ?? [])
		buttons.push(extensionButton(id))
	if (state.lastReport) buttons.push(copyDraftButton(state.lastReport))
	// Small actions sit in a grid after the main ones; a quiet link closes the list.
	const secondary = document.createElement("div")
	secondary.className = "secondary"
	secondary.append(
		...buttons.filter((button) => button.dataset.secondary === "true"),
	)
	const main = buttons.filter(
		(button) =>
			button.dataset.secondary !== "true" && !button.classList.contains("link"),
	)
	const links = buttons.filter((button) => button.classList.contains("link"))
	actions.replaceChildren(
		...main,
		...(secondary.childElementCount ? [secondary] : []),
		...links,
	)
	// Mock mode arms a tab: an armed tab has nothing to load.
	const moreOptions = document.querySelector<HTMLElement>(".more-options")
	if (moreOptions) moreOptions.hidden = state.armed
	renderLoad(state)
	renderUpdate(state)
}

const LOAD_TEXTS = {
	normal: "popup.load.large",
	heavy: "popup.load.heavy",
	degraded: "popup.load.degraded",
} as const

/** The recording costs this page: QA sees why, instead of guessing whether the stand is slow. */
function renderLoad(state: TabState) {
	if (!loadBox || !loadText || !loadFull || !loadFullText) return

	const { load } = state
	loadBox.hidden = !load
	if (!load) return
	const cost = say(LOAD_TEXTS[load.level], { ms: load.snapshotMs })
	const evicted = load.evicted ? ` ${say("popup.load.evicted")}` : ""
	loadText.textContent = `${cost}${evicted}`
	loadFull.checked = load.full
	loadFullText.textContent = say("popup.load.full", { host: load.host })
	loadFull.onchange = () => {
		void setFullRecording(load.host, loadFull.checked)
	}
}

async function setFullRecording(host: string, on: boolean) {
	const stored = await browser.storage.local.get(FULL_RECORDING_HOSTS_KEY)
	const hosts = new Set(
		(stored[FULL_RECORDING_HOSTS_KEY] as string[] | undefined) ?? [],
	)
	if (on) hosts.add(host)
	else hosts.delete(host)
	await browser.storage.local.set({ [FULL_RECORDING_HOSTS_KEY]: [...hosts] })
}

/** A newer build waits in the extension folder: boom starts it on its own once nothing records, or now on a click. */
function renderUpdate(state: TabState) {
	if (!updateBox) return

	updateBox.hidden = !state.updateReady
	if (!state.updateReady) return
	const text = document.createElement("p")
	text.textContent = say(
		state.armed ? "popup.updateReadyArmed" : "popup.updateReady",
		{ version: state.updateReady },
	)
	const button = document.createElement("button")
	button.className = "primary"
	button.textContent = say("popup.restart")
	button.addEventListener("click", () => {
		browser.runtime
			.sendMessage({ type: "apply-update", tabId: tab?.id ?? -1 })
			.catch(() => {})
		window.close()
	})
	updateBox.replaceChildren(text, button)
}

/** chrome://extensions with the card of the extension, where QA changes its site and incognito access. */
function openExtensionCard(id: string) {
	browser.tabs.create({ url: `chrome://extensions/?id=${id}` }).catch(() => {})
}

/** The card of an extension that has a frame in the browser. */
function extensionButton(id: string) {
	const button = document.createElement("button")
	button.textContent = say("popup.openExtension", { id: id.slice(0, 8) })
	button.title = id
	button.addEventListener("click", () => openExtensionCard(id))

	return button
}

function copyDraftButton(report: NonNullable<TabState["lastReport"]>) {
	const button = document.createElement("button")
	button.textContent = say("popup.copyDraft")
	button.addEventListener("click", () => {
		navigator.clipboard
			.writeText(report.bugDraft)
			.then(() => {
				const text = document.createElement("span")
				text.className = "label"
				const hint = document.createElement("span")
				hint.className = "hint"
				hint.textContent = say("popup.draftCopiedHint")
				text.append(say("popup.draftCopied"), hint)
				button.replaceChildren(text)
				button.classList.add("with-hint")
			})
			.catch(() => {})
	})

	return button
}

// The state does not wait for the read of the extension folder: a sleeping service worker already delays it.
const updateCheck: Promise<TabState> = browser.runtime.sendMessage({
	type: "check-update",
	tabId: tab?.id ?? -1,
})
await send("state")
document.body.classList.remove("pending")
const { updateReady } = await updateCheck
lastState = { ...lastState, updateReady }
renderUpdate(lastState)
