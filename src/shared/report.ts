import type { eventWithTime } from "@rrweb/types"

/** 2 added tab groups: `tabs` and the `tab` field of every event. The viewer reads schema 1 as one tab. */
export const REPORT_SCHEMA = 2
export const READABLE_SCHEMAS = [1, 2]

/** Text bodies above this size are cut; `Body.truncated` marks them. */
export const MAX_BODY_BYTES = 1024 * 1024

/** Images and fonts that the replay shows offline; larger assets stay out of the report. */
export const MAX_ASSET_BYTES = 2 * 1024 * 1024

export type Body = {
	/** UTF-8 text, or base64 when `base64` is true. */
	data: string
	base64: boolean
	/** Size of the original body in bytes, before truncation. */
	size: number
	truncated: boolean
}

export type Header = { name: string; value: string }

/** A cookie that Chrome did not send or did not store, with the CDP `CookieBlockedReason` or `SetCookieBlockedReason` names. */
type BlockedCookie = { name: string; reasons: string[] }

type NetworkTiming = {
	/** Wall clock time of CDP `ResourceTiming.requestTime`, epoch milliseconds; the phases below count from it. It follows the queueing time after `t`. */
	startedAt: number
	/** Milliseconds from `startedAt`, as in CDP `ResourceTiming`; -1 when the phase did not happen. */
	dnsStart: number
	dnsEnd: number
	connectStart: number
	connectEnd: number
	sslStart: number
	sslEnd: number
	sendStart: number
	sendEnd: number
	receiveHeadersStart?: number
	receiveHeadersEnd: number
}

type EventBase = {
	/** Wall clock time, epoch milliseconds. */
	t: number
	/** Index in `Report.tabs`; absent for tab 0 and in schema 1 reports. */
	tab?: number
	/** CDP session of the frame target; absent for the top page target. */
	sessionId?: string
	frameId?: string
}

type DomEvent = EventBase & { kind: "dom"; event: eventWithTime }

export type ConsoleLevel = "debug" | "info" | "log" | "warn" | "error"

export type ConsoleEvent = EventBase & {
	kind: "console"
	level: ConsoleLevel
	/** `console` for console API calls, `exception` for uncaught errors and rejections, `browser` for CDP Log entries such as CSP or CORS. */
	source: "console" | "exception" | "browser"
	text: string
	stack?: string
	url?: string
}

export type NetworkEvent = EventBase & {
	kind: "network"
	/** CDP repeats the requestId for every redirect hop; `requestId` with `redirectHop` identifies one hop. */
	requestId: string
	/** 0 for the first request, 1 for the request after the first redirect, and so on. */
	redirectHop: number
	/** Location of a 3xx hop, for HAR `response.redirectURL`. */
	redirectUrl?: string
	url: string
	method: string
	resourceType: string
	requestHeaders: Header[]
	requestBody?: Body
	status?: number
	statusText?: string
	responseHeaders?: Header[]
	mimeType?: string
	responseBody?: Body
	/** Why the report has no response body although it wanted one: the CDP error of `Network.getResponseBody`. */
	responseBodyError?: string
	/** `page` when the body comes from what the page read through fetch or XHR because CDP had none. */
	responseBodySource?: "page"
	/** Milliseconds from the end of the response to the body request of the worker; a long delay explains a lost body. */
	responseBodyDelay?: number
	/** Bytes on the wire, from CDP `encodedDataLength`. */
	encodedDataLength?: number
	timing?: NetworkTiming
	/** HTTP protocol as CDP reports it, for example `h2` or `http/1.1`. */
	protocol?: string
	/** The server that answered: on a test stand it shows which backend the routing cookies chose. */
	remoteAddress?: string
	/** The response did not come from the server; QA often sees a stale answer from a cache or a service worker. */
	servedFrom?: "disk-cache" | "service-worker" | "prefetch-cache"
	/** Mock mode answered the request from a loaded report; the backend never saw it. */
	mocked?: true
	/** Wall clock time of the response end; absent for a request that did not finish. */
	finishedAt?: number
	failed?: {
		errorText: string
		canceled: boolean
		blockedReason?: string
		/** CDP `CorsErrorStatus`: the CORS check that failed and the header or value it was about. */
		corsError?: { error: string; parameter: string }
	}
	/** Cookies of the URL that Chrome did not send, for example because of `SameSite`; the backend saw no such cookie. */
	blockedCookies?: BlockedCookie[]
	/** `Set-Cookie` lines of the response that Chrome rejected. */
	rejectedCookies?: BlockedCookie[]
}

const HTTP_ERROR = 400

/** The bug draft and the viewer agree on a failed request: a network error other than a cancel, or an HTTP error. */
export function isFailedRequest(event: NetworkEvent) {
	return (
		Boolean(event.failed && !event.failed.canceled) ||
		(event.status ?? 0) >= HTTP_ERROR
	)
}

export type WebSocketEvent = EventBase & {
	kind: "websocket"
	requestId: string
	url: string
	direction: "open" | "sent" | "received" | "close" | "error"
	data?: Body
}

export type ActionEvent = EventBase & {
	kind: "action"
	type: "click" | "input" | "submit" | "keydown"
	/** Human-readable target: button text, aria-label, label or placeholder. */
	label: string
	role?: string
	selector: string
	component?: string
	/** Nearest test attribute of the target or its ancestor, for locators: `{ attribute: "data-test-id", value: "save" }`. */
	testId?: { attribute: string; value: string }
	/** Input value for `input` actions; test stands carry test data only. */
	value?: string
}

/** A modifier held with a key, in the order the player shows them. */
export const KEY_MODIFIERS = ["ctrl", "alt", "shift", "meta"] as const

/**
 * A key that QA pressed in the top document, for the key overlay of the player: the replay shows what a key changed,
 * not the key, and Escape or an arrow often changes nothing visible.
 */
export type KeyEvent = EventBase & {
	kind: "key"
	/** `KeyboardEvent.key`; `•` for a printable key in a password field, as the replay masks the field. */
	key: string
	modifiers?: (typeof KEY_MODIFIERS)[number][]
	/** The key is held down and the system repeats it. */
	repeat?: true
}

export type NavigationEvent = EventBase & {
	kind: "navigation"
	url: string
	cause: "load" | "history" | "hash"
}

/** A tab of the group was opened by another tab, became the active tab of its window, or was closed. */
export type TabEvent = EventBase & {
	kind: "tab"
	tab: number
	action: "opened" | "activated" | "closed"
}

export type PluginEvent = EventBase & {
	kind: "plugin"
	plugin: string
	type: string
	data: unknown
}

/** The latest value of `key` until the next snapshot of the same plugin and key. */
export type SnapshotEvent = EventBase & {
	kind: "snapshot"
	plugin: string
	key: string
	value: unknown
}

/**
 * A CDP `Audits.issueAdded` issue, as the Issues tab of DevTools shows it. `code` and `details` come as CDP sends
 * them: the domain is experimental, and the viewer shows an unknown code as JSON.
 */
export type IssueEvent = EventBase & {
	kind: "issue"
	code: string
	details: unknown
	/** The request that the issue is about; with the tab, `sessionId` and the URL it finds the `network` hop. */
	requestId?: string
	requestUrl?: string
}

/** A frame that blocked input this long is a hang that QA notices; shorter ones are noise of a busy page. */
export const LONG_FRAME_BLOCKING_MS = 200

/** A script of a long animation frame, as `PerformanceScriptTiming` gives it; times in milliseconds. */
export type LongFrameScript = {
	invoker: string
	invokerType: string
	sourceURL: string
	sourceFunctionName: string
	sourceCharPosition: number
	duration: number
	forcedStyleAndLayoutDuration: number
}

/**
 * A `long-animation-frame` entry above `LONG_FRAME_BLOCKING_MS` of blocking: the main thread did not paint for
 * `duration`. `renderStart` and `styleAndLayoutStart` count from `t`; `firstInputAt` is the epoch time of the first
 * user input that the frame handled.
 */
type LongFrame = {
	type: "long-frame"
	duration: number
	blockingDuration: number
	renderStart?: number
	styleAndLayoutStart?: number
	firstInputAt?: number
	/** The longest scripts of the frame. */
	scripts: LongFrameScript[]
}

/** The element of a web vital: its rrweb node ID, for the replay, and a short selector. */
export type VitalElement = { node?: number; selector?: string }

/**
 * Web vitals of a page load, from the observers of the recorder. `page` is the navigation start of the document,
 * epoch milliseconds: it tells the loads of a tab apart. `value` counts from the navigation start.
 */
type Vital = { page: number } & (
	| ({ type: "lcp"; value: number; size: number } & VitalElement)
	| { type: "fcp"; value: number }
	/** A layout shift without recent input; `value` is its shift score. */
	| { type: "layout-shift"; value: number; sources: VitalElement[] }
	/**
	 * One event of an interaction that took `value` ms from input to the next paint; the events of one interaction
	 * (pointerdown, pointerup, click) share `interactionId`.
	 */
	| ({
			type: "interaction"
			value: number
			name: string
			interactionId: number
	  } & VitalElement)
	/** `performance.interactionCount` when it changed: fast interactions count for INP too, but send no entry. */
	| { type: "interaction-count"; count: number }
	/** The navigation entry at the load end: milliseconds from the navigation start. */
	| {
			type: "navigation-timing"
			url: string
			ttfb: number
			domContentLoaded: number
			load: number
	  }
)

/**
 * CDP `Performance.getMetrics` of the renderer of the tab, one sample per `METRICS_INTERVAL_MS` while the tab is
 * active. Sizes in bytes; durations are cumulative seconds, so the load of the main thread is the growth of
 * `taskDuration` between two samples.
 */
type Metrics = {
	type: "metrics"
	heapUsed: number
	heapTotal: number
	nodes: number
	listeners: number
	documents: number
	frames: number
	layoutCount: number
	recalcStyleCount: number
	taskDuration: number
	scriptDuration: number
	layoutDuration: number
}

/** How hard the recording itself works in the page, so a developer knows which data to trust. */
export type RecordingLoad = "normal" | "heavy" | "degraded"

/**
 * The recorder after each full snapshot: what the snapshot and the heaviest batch serialization of the last interval
 * cost, and the level it chose (`replay-guard.ts`). `full` marks a host where QA keeps the full recording.
 * `cores` and `memory` are `navigator.hardwareConcurrency` and `navigator.deviceMemory`: the thresholds depend on
 * the machine.
 */
type RecorderLoad = {
	type: "recorder-load"
	snapshotMs: number
	flushMs: number
	level: RecordingLoad
	full?: true
	cores?: number
	memory?: number
}

/** The buffer outgrew its memory limit and dropped events older than `keptFrom`, before the window would. */
type BufferEviction = { type: "buffer-evicted"; keptFrom: number }

/** Page performance; `t` is epoch milliseconds. */
export type PerformanceEvent = EventBase & { kind: "performance" } & (
		| LongFrame
		| Vital
		| Metrics
		| RecorderLoad
		| BufferEviction
	)

export type LongFrameEvent = Extract<PerformanceEvent, { type: "long-frame" }>
export type MetricsEvent = Extract<PerformanceEvent, { type: "metrics" }>
export type VitalEvent = Extract<PerformanceEvent, { page: number }>
export type RecorderLoadEvent = Extract<
	PerformanceEvent,
	{ type: "recorder-load" }
>
export type BufferEvictionEvent = Extract<
	PerformanceEvent,
	{ type: "buffer-evicted" }
>

/**
 * A binary file of the recording, such as a screenshot: its bytes are the archive entry `media/<id>`, without base64.
 * The event that names it carries this, so trimming the events drops their files too.
 */
export type MediaRef = { id: string; mimeType: string; size: number }

/** Real pixels of the browser of QA at `t`: the visible part of the tab. */
export type ScreenshotEvent = EventBase & {
	kind: "screenshot"
	media: MediaRef
	/** Pixels of the image. */
	width: number
	height: number
	/** CSS pixels of the viewport when the shot was taken: comment drawings scale from them to the image. */
	viewport: { width: number; height: number }
	/** QA asked for it, the save took it, or a page error or a failed first-party answer did. */
	trigger: "manual" | "save" | "error"
}

/**
 * A segment of the video of a tab from `t` for `duration` ms: a WebM file of its own in `media/<id>`, because WebM
 * starts only at a key frame. `MediaRecorder` writes no duration into the file, so the event holds it.
 */
export type VideoEvent = EventBase & {
	kind: "video"
	media: MediaRef
	duration: number
}

export type PluginErrorEvent = EventBase & {
	kind: "plugin-error"
	plugin: string
	phase: "install" | "emit" | "snapshot"
	message: string
}

export type ReportEvent =
	| DomEvent
	| ConsoleEvent
	| NetworkEvent
	| WebSocketEvent
	| ActionEvent
	| KeyEvent
	| NavigationEvent
	| PluginEvent
	| SnapshotEvent
	| PluginErrorEvent
	| TabEvent
	| IssueEvent
	| PerformanceEvent
	| ScreenshotEvent
	| VideoEvent

export type ReplayAsset = { url: string; mimeType: string; body: Body }

export type ReportMeta = {
	title: string
	url: string
	createdAt: number
	startedAt: number
	extensionVersion: string
	userAgent: string
	viewport: { width: number; height: number }
	language: string
	mode: "instant-replay" | "recording"
	/** Index in `tabs` of the tab where QA saved the report; `title`, `url` and `viewport` describe it. */
	savedTab?: number
	/** End of the part that QA kept in the editor; `startedAt` is its start. */
	endedAt?: number
	/** Mock mode: the report whose recorded answers replaced the backend; `NetworkEvent.mocked` marks each one. */
	mockedFrom?: string
}

/** A file attached to a comment. Its bytes sit in the report archive, see `report-archive.ts`. */
export type Attachment = {
	id: string
	name: string
	mimeType: string
	size: number
}

/**
 * What a comment is about: the whole report, a moment of the replay, or one event (a request, a console line, a
 * step). `index` points into `Report.events`.
 */
export type CommentTarget =
	| { kind: "report" }
	| { kind: "time"; t: number }
	| { kind: "event"; index: number; t: number }

/**
 * A shape that QA drew over the replay, in the coordinates of the recorded viewport of the tab, so it scales with
 * the player. `text` holds the words of a text note.
 */
export type DrawingShape = {
	tool: "arrow" | "rect" | "highlight" | "text"
	x1: number
	y1: number
	x2: number
	y2: number
	text?: string
}

export type ReportComment = {
	id: string
	createdAt: number
	text: string
	target: CommentTarget
	attachments: Attachment[]
	/** Shapes over the replay at the comment moment. */
	drawing?: DrawingShape[]
}

/** A tab of the group: the armed tab and every tab opened from a tab of the group (a hotel card → hotel page). */
export type ReportTab = {
	title: string
	/** URL at save time, or the last URL of a tab closed before the save. */
	url: string
	/** Index of the tab that opened this one. */
	openedBy?: number
	closed?: boolean
}

export type Report = {
	schema: 1 | typeof REPORT_SCHEMA
	meta: ReportMeta
	/** Absent in schema 1 and for a single tab. */
	tabs?: ReportTab[]
	/** QA comments from the editor; absent in a report saved without editing. */
	comments?: ReportComment[]
	events: ReportEvent[]
	/**
	 * Requests, console, actions and tab switches outside the part that QA kept in the editor, sorted by `t`. They have
	 * no replay; the lists show them on request. Absent in a report exported without them.
	 */
	context?: ReportEvent[]
	assets: ReplayAsset[]
	plugins: Record<string, { version: string }>
}
