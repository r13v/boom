import type {
	FrameCall,
	FrameCallResult,
	FrameMessage,
	FrameReply,
	FrameStart,
} from "../plugin-frame/protocol.ts"
import { buildPlugins } from "../plugins/registry.ts"
import type { Moment, Plugin, ReportReader } from "./plugin.ts"
import { type PluginData, pluginOf } from "./plugin-data.ts"

/** A file of runtime plugins whose code runs in a frame. */
export type PluginFrame = {
	source: string
	plugins: FramePlugin[]
	close(): void
}

/** One plugin of the file; `plugin` is what the rest of boom reads. */
type FramePlugin = {
	data: PluginData
	/** The data fields of the plugin, and `environment` when it has one: a call into the frame. */
	plugin: Plugin
	/** Draws the tab of the plugin in the frame at a moment of a report. */
	render(report: ReportReader, moment: Moment): Promise<void>
}

/** Opens a frame for every file; a file that fails is left out and is in `failures` with its error. */
export async function openPluginFrames(
	sources: string[],
	frameUrl: string,
	parent: HTMLElement,
) {
	const opened = await Promise.all(
		sources.map((source) =>
			openPluginFrame(source, frameUrl, parent).then(
				(frame) => ({ frame }),
				(error: unknown) => ({ source, error: messageOf(error) }),
			),
		),
	)

	return {
		frames: opened.flatMap((result) =>
			"frame" in result ? [result.frame] : [],
		),
		failures: opened.flatMap((result) => ("frame" in result ? [] : [result])),
	}
}

const messageOf = (error: unknown) =>
	error instanceof Error ? error.message : String(error)

/** The frame did not load its script in this time: its page is missing from the site or the extension. */
const FRAME_LOAD_MS = 10_000
/** A frame whose page loaded without its script, as offline, does not answer; a file of a plugin runs in milliseconds. */
const DESCRIBE_MS = 2000

/**
 * Runs a file of runtime plugins in a new frame inside `parent`. The frame has no origin, no network and none of
 * the APIs of the host; it gets the file as text and reads a report through `ReportReader` calls over a port.
 * Rejects when the file fails or declares no valid plugin; the frame is removed then.
 */
export async function openPluginFrame(
	source: string,
	frameUrl: string,
	parent: HTMLElement,
): Promise<PluginFrame> {
	const element = parent.ownerDocument.createElement("iframe")
	// The extension page of the frame is sandboxed by the manifest; on the site this attribute does it.
	element.setAttribute("sandbox", "allow-scripts")
	element.className = "plugin-frame"
	element.src = frameUrl

	const { port1: port, port2: framePort } = new MessageChannel()
	let nextId = 1
	const waiting = new Map<number, (reply: FrameReply) => void>()
	const readers = new Map<number, ReportReader>()

	port.onmessage = (event: MessageEvent<FrameMessage>) => {
		const message = event.data
		if ("reply" in message) {
			waiting.get(message.reply)?.(message)
			waiting.delete(message.reply)
			return
		}
		if (!("read" in message)) return

		const reader = readers.get(message.of)
		const read = reader?.[message.read] as
			| ((...args: unknown[]) => Promise<unknown>)
			| undefined
		Promise.resolve()
			.then(() => {
				if (!read) throw new Error("The report of this call is closed")
				return read(...message.args)
			})
			.then(
				(value) => port.postMessage({ reply: message.id, value }),
				(error: unknown) =>
					port.postMessage({ reply: message.id, error: String(error) }),
			)
	}

	const call = <Call extends FrameCall>(request: Call, reader?: ReportReader) =>
		new Promise<FrameCallResult[Call["call"]]>((resolve, reject) => {
			const id = nextId++
			if (reader) readers.set(id, reader)
			waiting.set(id, (reply) => {
				readers.delete(id)
				if (reply.error === undefined)
					resolve(reply.value as FrameCallResult[Call["call"]])
				else reject(new Error(reply.error))
			})
			port.postMessage({ id, ...request })
		})
	const close = () => {
		for (const [id, settle] of waiting)
			settle({ reply: id, error: "The plugin frame is closed" })
		waiting.clear()
		port.close()
		element.remove()
	}

	try {
		await new Promise<void>((resolve, reject) => {
			const timer = setTimeout(
				() => reject(new Error("The plugin frame did not load")),
				FRAME_LOAD_MS,
			)
			element.addEventListener(
				"load",
				() => {
					clearTimeout(timer)
					resolve()
				},
				{ once: true },
			)
			parent.append(element)
		})
		// The frame has no origin to name, and the file of the plugin is no secret for the page in it.
		element.contentWindow?.postMessage(
			{ boom: "plugin", source } satisfies FrameStart,
			"*",
			[framePort],
		)
		let timer: ReturnType<typeof setTimeout> | undefined
		const described = await Promise.race([
			call({ call: "describe" }),
			new Promise<never>((_, reject) => {
				timer = setTimeout(
					() =>
						reject(
							new Error(
								"The plugin frame did not answer: its page did not load",
							),
						),
					DESCRIBE_MS,
				)
			}),
		]).finally(() => clearTimeout(timer))
		// The page installs a plugin name once, and the plugins of the build come first.
		const taken = described.find(({ name }) =>
			buildPlugins.some((plugin) => plugin.name === name),
		)
		if (taken) throw new Error(`boom has a plugin with the name ${taken.name}`)

		return {
			source,
			plugins: described.map((data) => ({
				data,
				plugin: {
					...pluginOf(data),
					...(data.describes && {
						environment: (report: ReportReader, moment: Moment) =>
							call(
								{
									call: "environment",
									plugin: data.name,
									meta: report.meta,
									moment,
								},
								report,
							),
					}),
				},
				render: (report, moment) =>
					call(
						{ call: "render", plugin: data.name, meta: report.meta, moment },
						report,
					),
			})),
			close,
		}
	} catch (error) {
		close()
		throw error
	}
}
