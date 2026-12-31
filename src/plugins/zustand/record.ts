import type { Plugin, PluginContext } from "../../shared/plugin.ts"

const EXTENSION_GLOBAL = "__REDUX_DEVTOOLS_EXTENSION__"

/** Zustand sets state on every keystroke or animation frame; the last state is always recorded. */
const SNAPSHOT_INTERVAL_MS = 1000

type Listener = (message: unknown) => void

/** The part of the Redux DevTools connection that the zustand `devtools` middleware calls. */
type Connection = {
	init(state: unknown): void
	send(action: unknown, state: unknown): void
	subscribe(listener: Listener): (() => void) | undefined
	unsubscribe?(): void
	error?(message: string): void
}

type ConnectOptions = { name?: string } & Record<string, unknown>

type Extension = ((...args: unknown[]) => unknown) & {
	connect?(options: ConnectOptions): Connection
}

type Page = Window & Record<string, unknown>

const noopConnection: Connection = {
	init() {},
	send() {},
	subscribe: () => undefined,
}

export const zustandPlugin: Plugin = {
	name: "zustand",
	version: "1",
	record(context, window) {
		const page = window as Page
		const previous = Object.getOwnPropertyDescriptor(page, EXTENSION_GLOBAL)
		if (previous && !previous.configurable)
			throw new Error(`${EXTENSION_GLOBAL} is not configurable`)

		let assigned = previous?.value as Extension | undefined
		const readExtension = () =>
			(previous?.get ? previous.get.call(page) : assigned) as
				| Extension
				| undefined
		const writeExtension = (value: Extension) => {
			if (previous?.set) previous.set.call(page, value)
			else assigned = value
		}

		const connect = createConnect(context, readExtension)
		const extension = createExtension(readExtension, connect)

		Object.defineProperty(page, EXTENSION_GLOBAL, {
			configurable: true,
			enumerable: previous?.enumerable ?? true,
			get: () => extension,
			set: writeExtension,
		})
	},
}

/** Keeps the page's call `__REDUX_DEVTOOLS_EXTENSION__()` working for Redux stores: the real extension or an identity enhancer. */
function createExtension(
	readExtension: () => Extension | undefined,
	connect: Extension["connect"],
) {
	const extension: Extension = (...args) => {
		const real = readExtension()
		if (typeof real === "function") return real(...args)

		return (next: unknown) => next
	}
	extension.connect = connect

	return extension
}

function createConnect(
	context: PluginContext,
	readExtension: () => Extension | undefined,
) {
	let unnamedStores = 0

	const realConnect = (options: ConnectOptions) => {
		const real = readExtension()?.connect

		return real ? real.call(readExtension(), options) : noopConnection
	}

	const connect = (options: ConnectOptions = {}) => {
		const real = realConnect(options)
		unnamedStores += options.name ? 0 : 1
		const store = options.name ?? `store-${unnamedStores}`

		return createConnection(context, store, real)
	}

	return context.guard(connect, realConnect)
}

function createConnection(
	context: PluginContext,
	store: string,
	real: Connection,
): Connection {
	const snapshot = throttledSnapshot(context, store)

	const init = (state: unknown) => {
		context.emit("init", { store, state })
		snapshot(state)
	}
	const send = (action: unknown, state: unknown) => {
		context.emit("action", { store, action })
		snapshot(state)
	}

	return {
		init(state) {
			context.guard(init, () => {})(state)
			real.init(state)
		},
		send(action, state) {
			context.guard(send, () => {})(action, state)
			real.send(action, state)
		},
		// Time travel from a real extension reaches the store through these listeners.
		subscribe: (listener) => real.subscribe(listener),
		unsubscribe: () => real.unsubscribe?.(),
		error: (message) => real.error?.(message),
	}
}

/** Snapshots `store` at most once per interval; a trailing snapshot keeps the last state. */
function throttledSnapshot(context: PluginContext, store: string) {
	let lastAt = 0
	let pending: { state: unknown } | undefined
	let timer: ReturnType<typeof setTimeout> | undefined

	const flush = () => {
		timer = undefined
		if (!pending) return

		lastAt = Date.now()
		context.snapshot(store, pending.state)
		pending = undefined
	}

	return (state: unknown) => {
		pending = { state }
		if (timer) return

		const wait = lastAt + SNAPSHOT_INTERVAL_MS - Date.now()
		if (wait <= 0) flush()
		else timer = setTimeout(flush, wait)
	}
}
