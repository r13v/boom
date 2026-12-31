import type { MockSet } from "../shared/mock-answers.ts"
import type { RecordingLoad } from "../shared/report.ts"

/** Hosts where QA keeps the full recording although the page is heavy; `storage.local`, read when a tab is armed. */
export const FULL_RECORDING_HOSTS_KEY = "fullRecordingHosts"
/** The language that QA chose in the editor; `storage.local`, read for the bug draft of a saved report. */
export const LOCALE_KEY = "locale"
/** The instructions of QA by document; `storage.local`, read and written by the editor. */
export const INSTRUCTIONS_KEY = "instructions"

/** Messages between the popup, the offscreen document and the background service worker. */
export type TabState = {
	armed: boolean
	/** Arming finished, including the reload of a tab opened from an armed page. */
	ready?: boolean
	/** A newer boom waits in the extension folder; it starts once nothing records or when QA restarts boom. */
	updateReady?: string
	/**
	 * Chrome detached the debugger from an open tab: another extension put its frame into the page (a password
	 * manager menu), which Chrome does not let boom debug. The buffer stays; boom attaches again when it can.
	 * `extensionIds` are the other extensions with a frame anywhere in the browser: Chrome does not tell the tab of one.
	 */
	paused?: { extensionIds: string[] }
	recording: boolean
	/** The source of the answers when the tab is armed in mock mode. */
	mockedFrom?: string
	/** Why Chrome detached the debugger, for example `canceled_by_user` when QA closed the yellow bar. */
	detachReason?: string
	lastReport?: { fileName: string; bugDraft: string }
	/** The video of the tab goes into its Instant Replay. */
	video?: boolean
	/**
	 * The recording costs this page: the latest full snapshot, the level the recorder chose, and whether the buffer
	 * dropped old events before the window. `full` is true on a host where QA keeps the full recording.
	 */
	load?: {
		level: RecordingLoad
		snapshotMs: number
		evicted: boolean
		host: string
		full: boolean
	}
	error?: string
}

export type BackgroundRequest =
	| { type: "state"; tabId: number }
	/** Reads the extension folder for a newer build; the popup asks after `state`, which does not wait for the read. */
	| { type: "check-update"; tabId: number }
	/** `replayMs` sets the Instant Replay length; the default is `INSTANT_REPLAY_MS`. */
	| {
			type: "arm"
			tabId: number
			reload: boolean
			replayMs?: number
			/** Mock mode: answer the matching API requests of the tab from a loaded report. */
			mock?: MockSet
			/** The video of the tab starts with the arming; see `start-video`. */
			streamId?: string
	  }
	| { type: "disarm"; tabId: number }
	| { type: "save-instant-replay"; tabId: number }
	/** Opens the buffer in the editor page instead of downloading it. */
	| { type: "open-editor"; tabId: number }
	/** Restarts boom on the newer files in its folder; armed tabs stop recording. */
	| { type: "apply-update"; tabId: number }
	/**
	 * Records the video of the armed tab into its Instant Replay. The popup gets `streamId` from
	 * `tabCapture.getMediaStreamId`, which needs the gesture of QA.
	 */
	| { type: "start-video"; tabId: number; streamId: string }
	/**
	 * The offscreen document: the video of the tab ended (Stop sharing, the tab closed, or OPFS refused a segment,
	 * named by `error`); the segments stored before stay.
	 */
	| { type: "video-ended"; tabId: number; error?: string }
	/** A screenshot of the visible part of the armed tab now; it goes into the buffer like any event. */
	| { type: "screenshot"; tabId: number }
	| { type: "start-recording"; tabId: number }
	| { type: "stop-recording"; tabId: number }

/** Reads the linked runtime plugins again and stores the newer files; the plugins page asks, and the background does it on its own schedule. */
export type PluginsRequest = { type: "refresh-plugins" }

/** Returns the debug log as a `DebugLogFile`; the popup saves it. */
export type DebugLogRequest = { type: "debug-log" }

export type OffscreenRequest =
	| { target: "offscreen"; type: "create-url"; key: string }
	/**
	 * The facts of the plugins about the stored archive `key`, as `EnvironmentFacts`. The service worker cannot
	 * host the frames where runtime plugins run.
	 */
	| {
			target: "offscreen"
			type: "environment-facts"
			key: string
			locale: string
	  }
	/** Runs a file of runtime plugins in a frame once and answers `{ plugins }`, the `PluginData` of each plugin of the file, or `{ error }`. */
	| { target: "offscreen"; type: "describe-plugin"; source: string }
	| { target: "offscreen"; type: "revoke-url"; url: string }
	/** `keepMs`: segments that ended longer ago than this go away, as the buffer drops old events. */
	| {
			target: "offscreen"
			type: "start-video"
			tabId: number
			streamId: string
			keepMs: number
			/** The tab in CSS pixels, from `tabs.Tab`; the video keeps at most `MAX_VIDEO_DPR` pixels per CSS pixel. */
			width?: number
			height?: number
	  }
	/** Ends the current segment now and starts the next one, so a save gets the last seconds too. */
	| { target: "offscreen"; type: "flush-video"; tabId: number }
	| { target: "offscreen"; type: "stop-video"; tabId: number }
