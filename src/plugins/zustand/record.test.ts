import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { devtools } from "zustand/middleware"
import { createStore } from "zustand/vanilla"
import { installPlugins } from "../../recorder/plugin-host.ts"
import type { ReportEvent } from "../../shared/report.ts"
import { zustandPlugin } from "./record.ts"

type Counter = { count: number; increment: () => void }

const EXTENSION_GLOBAL = "__REDUX_DEVTOOLS_EXTENSION__"

function createCounter(name?: string) {
	return createStore<Counter>()(
		devtools(
			(set) => ({
				count: 0,
				increment: () =>
					set((state) => ({ count: state.count + 1 }), false, "increment"),
			}),
			{ name },
		),
	)
}

function setup(prepare?: (page: Window & Record<string, unknown>) => void) {
	const page = {} as Window & Record<string, unknown>
	prepare?.(page)
	// zustand reads the global `window`, the recorder gets the page explicitly.
	vi.stubGlobal("window", page)
	const events: ReportEvent[] = []
	installPlugins([zustandPlugin], page, (event) => events.push(event))

	return { page, events }
}

beforeEach(() => {
	vi.useFakeTimers()
})

afterEach(() => {
	vi.useRealTimers()
	vi.unstubAllGlobals()
})

describe("zustandPlugin", () => {
	it("records actions and state of a devtools store", () => {
		const { events } = setup()
		const store = createCounter("counter")

		store.getState().increment()
		store.getState().increment()
		vi.advanceTimersByTime(1000)

		expect(store.getState().count).toBe(2)
		expect(events).toContainEqual(
			expect.objectContaining({
				kind: "plugin",
				plugin: "zustand",
				type: "init",
				data: { store: "counter", state: { count: 0 } },
			}),
		)
		const actions = events.filter(
			(event) => event.kind === "plugin" && event.type === "action",
		)
		expect(actions).toHaveLength(2)
		expect(actions[0]).toMatchObject({
			data: { store: "counter", action: { type: "increment" } },
		})
		expect(events.at(-1)).toMatchObject({
			kind: "snapshot",
			plugin: "zustand",
			key: "counter",
			value: { count: 2 },
		})
		expect(events.some((event) => event.kind === "plugin-error")).toBe(false)
	})

	it("keeps the page store working without an extension", () => {
		const { page } = setup()
		const store = createCounter()
		const listener = vi.fn()
		store.subscribe(listener)

		store.getState().increment()
		const enhancer = (page[EXTENSION_GLOBAL] as () => (x: unknown) => unknown)()

		expect(store.getState().count).toBe(1)
		expect(listener).toHaveBeenCalledOnce()
		expect(enhancer("next")).toBe("next")
	})

	it("forwards to a real extension that the page sets later [PLG-11]", () => {
		const { page, events } = setup()
		const real = { init: vi.fn(), send: vi.fn(), subscribe: vi.fn() }
		page[EXTENSION_GLOBAL] = Object.assign(() => "enhancer", {
			connect: () => real,
		})
		const store = createCounter("counter")

		store.getState().increment()

		expect(real.init).toHaveBeenCalledWith({
			count: 0,
			increment: expect.any(Function),
		})
		expect(real.send).toHaveBeenCalledWith(
			{ type: "increment" },
			expect.objectContaining({ count: 1 }),
		)
		expect(real.subscribe).toHaveBeenCalledOnce()
		expect((page[EXTENSION_GLOBAL] as () => unknown)()).toBe("enhancer")
		expect(events.some((event) => event.kind === "plugin")).toBe(true)
	})

	it("coexists with an accessor that another plugin defined [PLG-11]", () => {
		let stored: unknown
		const redux = () => "boom-redux-enhancer"
		const { page, events } = setup((page) => {
			Object.defineProperty(page, EXTENSION_GLOBAL, {
				configurable: true,
				get: () => redux,
				set: (value) => {
					stored = value
				},
			})
		})
		const store = createCounter("counter")

		store.getState().increment()
		page[EXTENSION_GLOBAL] = "real extension"

		expect((page[EXTENSION_GLOBAL] as () => unknown)()).toBe(
			"boom-redux-enhancer",
		)
		expect(stored).toBe("real extension")
		expect(store.getState().count).toBe(1)
		expect(
			events.filter(
				(event) => event.kind === "plugin" && event.type === "action",
			),
		).toHaveLength(1)
	})

	it("reports a non-configurable global instead of breaking the page [PLG-1]", () => {
		const { events } = setup((page) => {
			Object.defineProperty(page, EXTENSION_GLOBAL, { value: undefined })
		})
		const store = createCounter()

		store.getState().increment()

		expect(store.getState().count).toBe(1)
		expect(events).toContainEqual(
			expect.objectContaining({ kind: "plugin-error", plugin: "zustand" }),
		)
	})
})
