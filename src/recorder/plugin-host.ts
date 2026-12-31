import type { Plugin, PluginContext, RecorderBridge } from "../shared/plugin.ts"
import type { PluginErrorEvent, ReportEvent } from "../shared/report.ts"

/** Plugin data above this size is replaced with a marker; Redux state of a large page reaches megabytes. */
const MAX_PLUGIN_DATA_CHARS = 256 * 1024

type Sink = (event: ReportEvent) => void
/** Writes a debug log line; present only when the debug log was on when the tab was armed. */
export type DebugWriter = (
	source: string,
	message: string,
	data?: Record<string, unknown>,
) => void

/** The global symbol of the queue of `PluginScript` in a document that the background arms. */
export const PLUGIN_SCRIPTS = "boom.plugins"

/** A file of runtime plugins as the page holds it until the recorder starts: `run` is the file. */
export type PluginScript = {
	/** The names of the plugins of the file, for the failure of a file that throws. */
	name: string
	run(boom: { plugin(plugin: Plugin): void }): void
}

/**
 * The script of one file of runtime plugins, which the background adds before the recorder bundle: the recorder
 * installs the plugins of the queue before it records the page, so their first snapshots are not later than the
 * first moment of the replay. The file is part of the script, not a string to evaluate: the CSP of a page may
 * forbid `eval`.
 */
export const runtimePluginScript = (name: string, source: string) =>
	`(() => {
	const key = Symbol.for(${JSON.stringify(PLUGIN_SCRIPTS)})
	;(window[key] ??= []).push({
		name: ${JSON.stringify(name)},
		run(boom) {
${source}
		},
	})
})()`

export function installPlugins(
	plugins: Plugin[],
	page: Window,
	sink: Sink,
	debug?: DebugWriter,
	/** The files of runtime plugins; they install after the plugins of the build. */
	scripts: PluginScript[] = [],
): RecorderBridge {
	const traced = debug && traceFirstEvents(sink, debug)
	const out = traced ?? sink
	const errorEvent = (
		plugin: string,
		phase: PluginErrorEvent["phase"],
		error: unknown,
	): PluginErrorEvent => ({
		kind: "plugin-error",
		t: Date.now(),
		plugin,
		phase,
		message: error instanceof Error ? error.message : String(error),
	})

	// A plugin name installs once: a runtime plugin does not replace a plugin of the build.
	const installed = new Set<string>()
	const install = (plugin: Plugin) => {
		if (!plugin.record || installed.has(plugin.name)) return
		installed.add(plugin.name)

		const context = createContext(plugin.name, out, errorEvent)
		try {
			plugin.record(context, page)
			debug?.(plugin.name, "installed", { version: plugin.version })
		} catch (error) {
			out(errorEvent(plugin.name, "install", error))
		}
	}
	for (const plugin of plugins) install(plugin)
	for (const script of scripts) {
		try {
			script.run({ plugin: install })
		} catch (error) {
			out(errorEvent(script.name, "install", error))
		}
	}

	return {
		emit: (plugin, type, data) =>
			out({ kind: "plugin", t: Date.now(), plugin, type, data: limit(data) }),
		snapshot: (plugin, key, value) =>
			out({
				kind: "snapshot",
				t: Date.now(),
				plugin,
				key,
				value: limit(value),
			}),
	}
}

function createContext(
	plugin: string,
	sink: Sink,
	errorEvent: (
		plugin: string,
		phase: PluginErrorEvent["phase"],
		error: unknown,
	) => PluginErrorEvent,
): PluginContext {
	return {
		emit(type, data) {
			try {
				sink({ kind: "plugin", t: Date.now(), plugin, type, data: limit(data) })
			} catch (error) {
				sink(errorEvent(plugin, "emit", error))
			}
		},
		snapshot(key, value) {
			try {
				sink({
					kind: "snapshot",
					t: Date.now(),
					plugin,
					key,
					value: limit(value),
				})
			} catch (error) {
				sink(errorEvent(plugin, "snapshot", error))
			}
		},
		guard(callback, fallback) {
			return (...args) => {
				try {
					return callback(...args)
				} catch (error) {
					sink(errorEvent(plugin, "emit", error))

					return fallback(...args)
				}
			}
		},
	}
}

/**
 * Logs the first event of each plugin type, snapshot key and every plugin error: enough to tell a trap that never
 * fired from one that did, without page data in the log. Repeats of a type or key are not logged.
 */
function traceFirstEvents(sink: Sink, debug: DebugWriter): Sink {
	const seen = new Set<string>()

	return (event) => {
		sink(event)
		if (event.kind === "plugin-error") {
			debug(event.plugin, `failed in ${event.phase}`, { error: event.message })
			return
		}
		if (event.kind !== "plugin" && event.kind !== "snapshot") return

		const name = event.kind === "plugin" ? event.type : event.key
		const id = `${event.plugin} ${event.kind} ${name}`
		if (seen.has(id)) return
		seen.add(id)
		debug(event.plugin, `first ${event.kind} ${name}`)
	}
}

/** Returns a JSON-safe copy of `value`, cut to a marker when it is too large or not serializable. */
function limit(value: unknown): unknown {
	let json: string | undefined
	try {
		json = JSON.stringify(value)
	} catch (error) {
		return {
			unserializable: error instanceof Error ? error.message : String(error),
		}
	}
	if (json === undefined) return null
	if (json.length > MAX_PLUGIN_DATA_CHARS)
		return { truncated: true, size: json.length, preview: json.slice(0, 2048) }

	return JSON.parse(json)
}
