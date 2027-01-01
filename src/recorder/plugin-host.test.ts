import { describe, expect, it } from "vitest"
import type { Plugin } from "../shared/plugin.ts"
import type { ReportEvent } from "../shared/report.ts"
import {
	installPlugins,
	PLUGIN_SCRIPTS,
	type PluginScript,
	runtimePluginScript,
} from "./plugin-host.ts"

type Line = { source: string; message: string; data?: unknown }

function install(plugins: Plugin[]) {
	const events: ReportEvent[] = []
	const lines: Line[] = []
	const page = {} as Window & { fire?: (value: unknown) => void }
	installPlugins(
		plugins,
		page,
		(event) => events.push(event),
		(source, message, data) => lines.push({ source, message, data }),
	)

	return { events, lines, page }
}

const trapPlugin: Plugin = {
	name: "trap",
	version: "1",
	record(context, page) {
		Object.assign(page, {
			fire: (value: unknown) => {
				context.emit("action", value)
				context.snapshot("state", value)
			},
		})
	},
}

describe("plugin host debug log", () => {
	it("tells an installed plugin whose trap never fired from one that fired", () => {
		const { lines, page } = install([trapPlugin])

		expect(lines).toEqual([
			{ source: "trap", message: "installed", data: { version: "1" } },
		])

		page.fire?.({ secret: "token-123" })
		page.fire?.({ secret: "token-456" })

		expect(lines.map((line) => line.message)).toEqual([
			"installed",
			"first plugin action",
			"first snapshot state",
		])
	})

	it("keeps page data out of the log while the report still gets it [REC-11]", () => {
		const { events, lines, page } = install([trapPlugin])

		page.fire?.({ secret: "token-123" })

		expect(JSON.stringify(lines)).not.toContain("token-123")
		expect(JSON.stringify(events)).toContain("token-123")
	})

	it("logs a failed install with its reason", () => {
		const { lines } = install([
			{
				name: "broken",
				version: "1",
				record() {
					throw new Error("no store")
				},
			},
		])

		expect(lines).toEqual([
			{
				source: "broken",
				message: "failed in install",
				data: { error: "no store" },
			},
		])
	})
})

describe("runtime plugin script", () => {
	/** Runs the script of a file as the page runs it, `times` times, then starts the host as the recorder does. */
	function run(source: string, times = 1) {
		const events: ReportEvent[] = []
		const page = {} as Window & {
			fire?: (value: unknown) => void
			[key: symbol]: PluginScript[] | undefined
		}
		for (let time = 0; time < times; time++)
			new Function("window", runtimePluginScript("shop", source))(page)
		installPlugins(
			[],
			page,
			(event) => events.push(event),
			undefined,
			page[Symbol.for(PLUGIN_SCRIPTS)],
		)

		return { events, page }
	}

	it("installs the plugins of the file with the same context as a plugin of the build", () => {
		const { events, page } = run(
			`boom.plugin({ name: "shop", version: "1", record(context, page) {
				page.fire = (value) => context.emit("action", value)
			} })
			boom.plugin({ name: "cart", version: "1", record(context) { context.snapshot("items", 2) } })`,
		)
		page.fire?.({ id: 7 })

		expect(events).toMatchObject([
			{ kind: "snapshot", plugin: "cart", key: "items", value: 2 },
			{ kind: "plugin", plugin: "shop", type: "action", data: { id: 7 } },
		])
	})

	it("records a file that throws as a failure of its plugins and leaves the page running [PLG-1]", () => {
		const { events } = run("missingFunction()")

		expect(events).toMatchObject([
			{ kind: "plugin-error", plugin: "shop", phase: "install" },
		])
	})

	it("installs a plugin once when a document runs its script twice", () => {
		const { events } = run(
			`boom.plugin({ name: "shop", version: "1", record(context) { context.emit("installed", 1) } })`,
			2,
		)

		expect(events).toHaveLength(1)
	})
})
