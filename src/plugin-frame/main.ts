import type { Plugin, ReportReader } from "../shared/plugin.ts"
import { dataOf } from "../shared/plugin-data.ts"
import type { ReportMeta } from "../shared/report.ts"
import type {
	FrameCall,
	FrameMessage,
	FrameReply,
	FrameStart,
} from "./protocol.ts"

/**
 * The document of one file of runtime plugins, in a frame without an origin and without the network. It runs the
 * file, tells the host what its plugins are, and runs `environment` and the tab of a plugin on request. A plugin
 * reads the report of the host through the port.
 */
export function startPluginFrame(frame: Window) {
	frame.addEventListener("message", function start(event: MessageEvent) {
		const message = event.data as FrameStart | undefined
		const [port] = event.ports
		if (message?.boom !== "plugin" || !port) return

		frame.removeEventListener("message", start)
		serve(frame, port, message.source)
	})
}

function serve(frame: Window, port: MessagePort, source: string) {
	const plugins = new Map<string, Plugin>()
	let nextId = 1
	const waiting = new Map<number, (reply: FrameReply) => void>()

	const reader = (of: number, meta: ReportMeta): ReportReader => {
		const read =
			(method: Exclude<keyof ReportReader, "meta">) =>
			(...args: unknown[]) =>
				new Promise<never>((resolve, reject) => {
					const id = nextId++
					waiting.set(id, (reply) =>
						reply.error === undefined
							? resolve(reply.value as never)
							: reject(new Error(reply.error)),
					)
					port.postMessage({ id, read: method, of, args })
				})

		return {
			meta,
			snapshots: read("snapshots"),
			events: read("events"),
			matches: read("matches"),
			identifiers: read("identifiers"),
		}
	}

	const run = async (request: { id: number } & FrameCall) => {
		if (request.call === "describe") {
			const declared: Plugin[] = []
			new Function("boom", source)({
				plugin: (value: Plugin) => declared.push(value),
			})
			if (declared.length === 0)
				throw new Error("The file did not call boom.plugin")
			const data = declared.map(dataOf)
			for (const value of declared) {
				if (plugins.has(value.name))
					throw new Error(
						`The file has two plugins with the name ${value.name}`,
					)
				plugins.set(value.name, value)
			}

			return data
		}
		const plugin = plugins.get(request.plugin)
		if (!plugin) throw new Error(`The file has no plugin ${request.plugin}`)

		const report = reader(request.id, request.meta)
		if (request.call === "environment")
			return plugin.environment?.(report, request.moment) ?? {}

		await plugin.tab?.render(frame.document.body, report, request.moment)

		return undefined
	}

	port.onmessage = (event: MessageEvent<FrameMessage>) => {
		const message = event.data
		if ("reply" in message) {
			waiting.get(message.reply)?.(message)
			waiting.delete(message.reply)
			return
		}
		if (!("call" in message)) return

		// A value that the port cannot copy, such as a function, is a failure of the call too.
		run(message)
			.then((value) => port.postMessage({ reply: message.id, value }))
			.catch((error: unknown) =>
				port.postMessage({
					reply: message.id,
					error: error instanceof Error ? error.message : String(error),
				}),
			)
	}
}
