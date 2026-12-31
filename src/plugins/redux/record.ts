import type { Plugin, PluginContext } from "../../shared/plugin.ts"
import { throttle } from "../lib/throttle.ts"

/** State snapshots are throttled: a snapshot per action would repeat the whole state thousands of times. */
const STATE_THROTTLE_MS = 1000

type Reducer = (state: unknown, action: unknown) => unknown
type Store = { dispatch(action: unknown): unknown; getState(): unknown }
type StoreCreator = (
	reducer: Reducer,
	preloadedState?: unknown,
	enhancer?: unknown,
) => Store
type Enhancer = (next: StoreCreator) => StoreCreator

type DevtoolsWindow = Window & {
	__REDUX_DEVTOOLS_EXTENSION__?: (options?: unknown) => Enhancer
	__REDUX_DEVTOOLS_EXTENSION_COMPOSE__?: (...args: unknown[]) => unknown
}

/**
 * Redux stores that the page creates with the Redux DevTools hook, Redux Toolkit included.
 * A real Redux DevTools extension keeps working: its hook is composed after ours.
 */
export const reduxPlugin: Plugin = {
	name: "redux",
	version: "1",
	record(context, page) {
		const devtoolsPage = page as DevtoolsWindow
		let realHook = devtoolsPage.__REDUX_DEVTOOLS_EXTENSION__
		let realCompose = devtoolsPage.__REDUX_DEVTOOLS_EXTENSION_COMPOSE__
		const ourEnhancer = createEnhancer(context)

		const hook = (options?: unknown) => {
			const realEnhancer = realHook?.(options)

			return realEnhancer ? compose(ourEnhancer, realEnhancer) : ourEnhancer
		}
		const composeHook = (...args: unknown[]) => {
			const [first] = args
			if (first && typeof first === "object") {
				return (...enhancers: Enhancer[]) => compose(ourEnhancer, ...enhancers)
			}

			return realCompose
				? compose(ourEnhancer, realCompose(...args) as Enhancer)
				: compose(ourEnhancer, ...(args as Enhancer[]))
		}

		Object.defineProperty(page, "__REDUX_DEVTOOLS_EXTENSION__", {
			configurable: true,
			get: () => hook,
			set: (value) => {
				realHook = value
			},
		})
		Object.defineProperty(page, "__REDUX_DEVTOOLS_EXTENSION_COMPOSE__", {
			configurable: true,
			get: () => composeHook,
			set: (value) => {
				realCompose = value
			},
		})
	},
}

function createEnhancer(context: PluginContext): Enhancer {
	return (next) => (reducer, preloadedState, enhancer) => {
		const store = next(reducer, preloadedState, enhancer)
		const snapshotState = throttle(
			() => context.snapshot("state", store.getState()),
			STATE_THROTTLE_MS,
		)
		const dispatch = store.dispatch.bind(store)
		snapshotState()

		const recordAction = context.guard(
			(action: unknown) => {
				if (isAction(action)) context.emit("action", action)
				snapshotState()
			},
			() => {},
		)

		store.dispatch = (action) => {
			const result = dispatch(action)
			recordAction(action)

			return result
		}

		return store
	}
}

function isAction(action: unknown): action is { type: string } {
	return (
		typeof action === "object" &&
		action !== null &&
		typeof (action as { type?: unknown }).type === "string"
	)
}

function compose(...enhancers: Enhancer[]): Enhancer {
	return (next) =>
		enhancers.reduceRight((creator, enhancer) => enhancer(creator), next)
}
