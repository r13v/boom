import { compose, createStore, type StoreEnhancer } from "redux"
import { describe, expect, it, vi } from "vitest"
import { installPlugins } from "../recorder/plugin-host.ts"
import type { ReportEvent } from "../shared/report.ts"
import { buildPlugins } from "./registry.ts"

type HookWindow = Window & {
	__REDUX_DEVTOOLS_EXTENSION__?: () => StoreEnhancer
}

describe("plugin registry", () => {
	it("records a Redux store and a zustand store on one page through the shared devtools global [PLG-11]", async () => {
		const events: ReportEvent[] = []
		const page = globalThis as unknown as HookWindow
		// The registry order of the two plugins that share the Redux DevTools global; the others need a DOM.
		const sharing = buildPlugins.filter(
			(plugin) => plugin.name === "redux" || plugin.name === "zustand",
		)
		installPlugins(sharing, page, (event) => events.push(event))
		// zustand reads `window.__REDUX_DEVTOOLS_EXTENSION__`; in the page `window` is the global scope.
		Object.assign(globalThis, { window: globalThis })
		vi.resetModules()
		const { createStore: createZustand } = await import("zustand/vanilla")
		const { devtools } = await import("zustand/middleware")

		const enhancers = [page.__REDUX_DEVTOOLS_EXTENSION__?.()].filter(
			(enhancer): enhancer is StoreEnhancer => enhancer !== undefined,
		)
		const reduxStore = createStore(
			(state: number | undefined = 0, action: { type: string }) =>
				action.type === "add" ? state + 1 : state,
			compose(...enhancers) as StoreEnhancer,
		)
		reduxStore.dispatch({ type: "add" })
		const filters = createZustand(
			devtools<{ stars: number }>(() => ({ stars: 0 }), { name: "filters" }),
		)
		filters.setState({ stars: 4 }, false, "setStars")
		Reflect.deleteProperty(globalThis, "__REDUX_DEVTOOLS_EXTENSION__")
		Reflect.deleteProperty(globalThis, "__REDUX_DEVTOOLS_EXTENSION_COMPOSE__")
		Reflect.deleteProperty(globalThis, "window")

		const recorded = events.flatMap((event) =>
			event.kind === "plugin" ? [`${event.plugin}:${event.type}`] : [],
		)

		expect(recorded).toEqual(
			expect.arrayContaining(["redux:action", "zustand:action"]),
		)
		expect(events.filter((event) => event.kind === "plugin-error")).toEqual([])
		expect(reduxStore.getState()).toBe(1)
		expect(filters.getState().stars).toBe(4)
	})
})
