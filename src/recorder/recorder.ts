import { record } from "rrweb"
import type { DebugMessage } from "../shared/debug-log.ts"
import type { PageBodyMessage } from "../shared/page-body.ts"
import { BRIDGE_GLOBAL, type Plugin } from "../shared/plugin.ts"
import type { ReportEvent } from "../shared/report.ts"
import { recordActions } from "./actions.ts"
import { recordKeys } from "./keys.ts"
import { recordLongFrames } from "./long-frames.ts"
import { recordPageBodies } from "./page-bodies.ts"
import {
	type DebugWriter,
	installPlugins,
	PLUGIN_SCRIPTS,
	type PluginScript,
} from "./plugin-host.ts"
import { recordReplay } from "./replay-guard.ts"
import { recordVitals } from "./vitals.ts"

/** CDP binding that the background adds before the recorder runs; see `capture-pipeline.md`. */
export const BINDING_NAME = "__boomSend"

export { CHECKOUT_EVERY_MS } from "./replay-guard.ts"

const FLUSH_INTERVAL_MS = 250
const FLUSH_SIZE = 200
const STARTED = Symbol.for("boom.recorder")
const DEBUG = Symbol.for("boom.debug")
const FULL = Symbol.for("boom.full")
const SCRIPTS = Symbol.for(PLUGIN_SCRIPTS)
/** The background puts this before the recorder bundle when the debug log is on at arming. */
export const DEBUG_PRELUDE = `window[Symbol.for("boom.debug")] = true;\n`

/**
 * The background puts this before the recorder bundle with the hosts where QA keeps the full recording. The bundle
 * runs in every document of the tab, so the recorder checks the host of its own document.
 */
export const fullRecordingPrelude = (hosts: string[]) =>
	`window[Symbol.for("boom.full")] = ${JSON.stringify(hosts)};\n`

/**
 * The background evaluates this in the top document after a pause: the batches that the recorder sent while the
 * debugger was away went nowhere, the full snapshot of a page loaded meanwhile too.
 */
export const TAKE_SNAPSHOT_EXPRESSION = `(() => {
	const takeSnapshot = window[Symbol.for("boom.recorder")]
	if (typeof takeSnapshot === "function") takeSnapshot()
})()`

type Send = (payload: string) => void
type RecorderWindow = Window & {
	[STARTED]?: true | (() => void)
	[BINDING_NAME]?: Send
	[DEBUG]?: true
	[FULL]?: string[]
	[SCRIPTS]?: PluginScript[]
}

export function startRecorder(page: Window, plugins: Plugin[]) {
	const recorderWindow = page as RecorderWindow
	// Every document of the tab gets the queue; only the recorder of a top document that records takes it.
	const scripts = recorderWindow[SCRIPTS]
	Reflect.deleteProperty(page, SCRIPTS)
	// addScriptToEvaluateOnNewDocument with runImmediately and bfcache can run the bundle twice in one document.
	if (recorderWindow[STARTED]) return
	recorderWindow[STARTED] = true

	const send = recorderWindow[BINDING_NAME]
	const debugOn = recorderWindow[DEBUG] === true
	// A tab armed on one host may navigate to another: the setting of the host of this document applies.
	const full = recorderWindow[FULL]?.includes(page.location.host) ?? false
	Reflect.deleteProperty(page, BINDING_NAME)
	Reflect.deleteProperty(page, DEBUG)
	Reflect.deleteProperty(page, FULL)

	if (page !== page.top) {
		recordFrame(page)
		return
	}
	if (!send) return

	const queue: (ReportEvent | PageBodyMessage | DebugMessage)[] = []
	let guard: { noteFlush(ms: number): void } | undefined
	const flush = () => {
		if (queue.length === 0) return
		const started = page.performance.now()
		const payload = JSON.stringify(queue.splice(0))
		guard?.noteFlush(page.performance.now() - started)
		send(payload)
	}
	const sink = (event: ReportEvent | PageBodyMessage | DebugMessage) => {
		queue.push(event)
		if (queue.length >= FLUSH_SIZE) flush()
	}
	const debug: DebugWriter | undefined = debugOn
		? (source, message, data) =>
				sink({ kind: "debug", t: Date.now(), source, message, data })
		: undefined
	debug?.("recorder", "started", {
		url: page.location.href,
		readyState: page.document.readyState,
	})

	const bridge = installPlugins(plugins, page, sink, debug, scripts)
	Object.defineProperty(page, BRIDGE_GLOBAL, {
		value: bridge,
		configurable: true,
	})

	guard = recordReplay(
		page,
		(event) => sink({ kind: "dom", t: event.timestamp, event }),
		sink,
		full,
	)
	recorderWindow[STARTED] = () => record.takeFullSnapshot()
	recordActions(page, sink)
	recordKeys(page, sink)
	recordPageBodies(page, sink)
	// Like a plugin, a failure of an observer leaves the recording and the other observers running.
	const observe = (name: string, start: () => void) => {
		try {
			start()
		} catch (error) {
			debug?.("recorder", `${name} not observed`, { error: String(error) })
		}
	}
	observe("long animation frames", () => recordLongFrames(page, sink))
	observe("web vitals", () =>
		recordVitals(
			page,
			sink,
			(node) => record.mirror.getId(node),
			(observer, error) =>
				debug?.("recorder", `${observer} not observed`, {
					error: String(error),
				}),
		),
	)

	page.setInterval(flush, FLUSH_INTERVAL_MS)
	page.addEventListener("pagehide", () => {
		debug?.("recorder", "pagehide", { queued: queue.length })
		flush()
	})
}

/**
 * The top document records same-origin frames itself. A cross-origin frame runs rrweb only to pass its
 * events to the top recorder, which merges them into one replay stream.
 */
function recordFrame(page: Window) {
	if (isSameOriginWithTop(page)) return

	record({
		emit: () => {},
		recordCrossOriginIframes: true,
		inlineStylesheet: true,
		maskInputOptions: { password: true },
	})
}

function isSameOriginWithTop(page: Window) {
	try {
		return Boolean(page.top?.document)
	} catch {
		return false
	}
}
