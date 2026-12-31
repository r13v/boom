/** One line of the debug log: what boom itself did, never page data such as bodies, cookies or plugin values. */
export type DebugEntry = {
	t: number
	/** The part of boom that wrote the line: `background`, `capture`, `save`, `recorder` or a plugin name. */
	source: string
	message: string
	tabId?: number
	data?: Record<string, unknown>
}

/** A debug log line that the recorder sends through the binding next to report events. */
export type DebugMessage = Omit<DebugEntry, "tabId"> & { kind: "debug" }

/** The file that QA exports from the popup to debug boom. */
export type DebugLogFile = {
	exportedAt: number
	extensionVersion: string
	userAgent: string
	tabs: {
		tabId: number
		paused: boolean
		recording: boolean
		url: string
	}[]
	entries: DebugEntry[]
}

/** `storage.local` key of the popup setting; the recorder of a tab follows it when the tab is armed. */
export const DEBUG_LOG_KEY = "debugLog"
