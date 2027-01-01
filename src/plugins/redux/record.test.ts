import { compose, createStore, type StoreEnhancer } from "redux"
import { describe, expect, it, vi } from "vitest"
import { installPlugins } from "../../recorder/plugin-host.ts"
import type { ReportEvent } from "../../shared/report.ts"
import { reduxPlugin } from "./record.ts"

type HookWindow = Window & {
	__REDUX_DEVTOOLS_EXTENSION__?: () => StoreEnhancer
}

function counter(state = 0, action: { type: string }) {
	return action.type === "increment" ? state + 1 : state
}

function recordInto(events: ReportEvent[]) {
	const page = {} as HookWindow
	installPlugins([reduxPlugin], page, (event) => events.push(event))

	return page
}

describe("redux plugin", () => {
	it("records actions of a store that gets the hook result through compose", () => {
		const events: ReportEvent[] = []
		const page = recordInto(events)

		// Some apps pass the hook result straight to compose.
		const enhancers = [page.__REDUX_DEVTOOLS_EXTENSION__?.()].filter(
			(enhancer): enhancer is StoreEnhancer => enhancer !== undefined,
		)
		const store = createStore(counter, compose(...enhancers) as StoreEnhancer)
		store.dispatch({ type: "increment" })

		const actions = events.filter((event) => event.kind === "plugin")

		expect(actions).toMatchObject([
			{ plugin: "redux", type: "action", data: { type: "increment" } },
		])
		expect(events.find((event) => event.kind === "snapshot")).toMatchObject({
			key: "state",
			value: 0,
		})
		expect(store.getState()).toBe(1)
	})

	it("keeps a real Redux DevTools extension working when it loads after the recorder [PLG-11]", () => {
		const events: ReportEvent[] = []
		const page = recordInto(events)
		const seenByDevtools: string[] = []
		const realDevtools = ((next: typeof createStore) =>
			(...args: Parameters<typeof createStore>) => {
				const store = next(...args)
				const dispatch = store.dispatch
				store.dispatch = ((action: { type: string }) => {
					seenByDevtools.push(action.type)
					return dispatch(action)
				}) as typeof store.dispatch
				return store
			}) as unknown as StoreEnhancer
		page.__REDUX_DEVTOOLS_EXTENSION__ = () => realDevtools

		const store = createStore(counter, page.__REDUX_DEVTOOLS_EXTENSION__?.())
		store.dispatch({ type: "increment" })

		expect(seenByDevtools).toEqual(["increment"])
		expect(events.some((event) => event.kind === "plugin")).toBe(true)
	})

	it("records actions of a Redux Toolkit store", async () => {
		const events: ReportEvent[] = []
		const page = recordInto(events)
		// Redux Toolkit reads the compose hook from window when its module loads, as it does in the page.
		Object.assign(globalThis, { window: page })
		vi.resetModules()
		const { configureStore, createSlice } = await import("@reduxjs/toolkit")
		const slice = createSlice({
			name: "cart",
			initialState: { items: 0 },
			reducers: { add: (state) => ({ items: state.items + 1 }) },
		})

		const store = configureStore({ reducer: slice.reducer })
		store.dispatch(slice.actions.add())
		Reflect.deleteProperty(globalThis, "window")

		expect(events.filter((event) => event.kind === "plugin")).toMatchObject([
			{ data: { type: "cart/add" } },
		])
	})
})
