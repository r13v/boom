import type { Plugin, PluginContext } from "../../shared/plugin.ts"
import { throttle } from "../lib/throttle.ts"

/** Every fetch and every mounted component changes the cache; one snapshot per second keeps the report small. */
const SNAPSHOT_THROTTLE_MS = 1000
/** React keeps the fiber on each DOM node it creates under this key with a random suffix (React 17+). */
const FIBER_KEY_PREFIX = "__reactFiber$"

type Fiber = {
	return: Fiber | null
	child: Fiber | null
	sibling: Fiber | null
	memoizedProps?: { value?: unknown } | null
}
/** `failed` and `error` actions carry the error of their attempt; the state can still hold an older one. */
type CacheAction = { type: string; manual?: boolean; error?: unknown }

type QueryState = {
	status: string
	fetchStatus: string
	data: unknown
	dataUpdatedAt: number
	fetchFailureCount: number
	isInvalidated: boolean
}
type Query = {
	queryHash: string
	queryKey: unknown
	state: QueryState
	isStale(): boolean
	isDisabled(): boolean
	getObserversCount(): number
}
type QueryCacheEvent = {
	type: string
	query: Query
	action?: CacheAction
}
type Mutation = {
	mutationId: number
	options: { mutationKey?: unknown }
	state: { status: string; failureCount: number }
}
type MutationCacheEvent = {
	type: string
	mutation?: Mutation
	action?: CacheAction
}
type Cache<Event, Item> = {
	subscribe(listener: (event: Event) => void): () => void
	getAll(): Item[]
}
type QueryClient = {
	getQueryCache(): Cache<QueryCacheEvent, Query>
	getMutationCache(): Cache<MutationCacheEvent, Mutation>
}

/**
 * TanStack Query v5. The app keeps its `QueryClient` in a local variable and passes it to
 * `QueryClientProvider`, so the plugin reads it from the `value` prop of the provider fiber in the React tree.
 * It does not define `__REACT_DEVTOOLS_GLOBAL_HOOK__`: React DevTools does not install its own hook when the global exists.
 */
export const tanstackQueryPlugin: Plugin = {
	name: "tanstack-query",
	version: "1",
	record(context, page) {
		// React inserts a new subtree as one node, so the provider is above it (rendered into an existing element) or inside
		// it (rendered with its own wrapper). The first fetch starts in an effect, after a non-urgent commit's observer
		// callback; after an urgent one (a click) React runs effects first and the first `fetch` event is missed.
		const { MutationObserver } = page as Window & typeof globalThis
		const observer = new MutationObserver(
			context.guard(
				(records: MutationRecord[]) => {
					for (const { addedNodes } of records) {
						for (const node of addedNodes) {
							const client = clientNear(node)
							if (!client) continue

							observer.disconnect()
							recordClient(context, client)
							return
						}
					}
				},
				() => {},
			),
		)
		observer.observe(page.document, { childList: true, subtree: true })
	},
}

function clientNear(node: Node) {
	const key = Object.keys(node).find((name) =>
		name.startsWith(FIBER_KEY_PREFIX),
	)
	if (!key) return undefined

	const fiber = (node as unknown as Record<string, Fiber | null>)[key]
	if (!fiber) return undefined

	return clientAbove(fiber) ?? clientWithin(fiber)
}

function clientAbove(start: Fiber) {
	for (let fiber: Fiber | null = start; fiber; fiber = fiber.return) {
		const value = fiber.memoizedProps?.value
		if (isQueryClient(value)) return value
	}

	return undefined
}

/** Walks only the inserted subtree: its size is the work React has just done for the commit. */
function clientWithin(top: Fiber) {
	const stack = top.child ? [top.child] : []
	for (let fiber = stack.pop(); fiber; fiber = stack.pop()) {
		const value = fiber.memoizedProps?.value
		if (isQueryClient(value)) return value
		if (fiber.sibling) stack.push(fiber.sibling)
		if (fiber.child) stack.push(fiber.child)
	}

	return undefined
}

/** Component names are minified in production builds, so the client is recognized by its methods. */
function isQueryClient(value: unknown): value is QueryClient {
	if (typeof value !== "object" || value === null) return false

	const client = value as Partial<Record<keyof QueryClient, unknown>>

	return (
		typeof client.getQueryCache === "function" &&
		typeof client.getMutationCache === "function"
	)
}

function recordClient(context: PluginContext, client: QueryClient) {
	const queryCache = client.getQueryCache()
	const snapshotQueries = throttle(
		context.guard(
			() => context.snapshot("queries", queryCache.getAll().map(querySummary)),
			() => {},
		),
		SNAPSHOT_THROTTLE_MS,
	)

	// Observer events change `observers`, `stale` and `disabled` without an `updated` event: a cache hit or a disabled query.
	queryCache.subscribe(
		context.guard(
			(event: QueryCacheEvent) => {
				const { type, query, action } = event
				if (type === "updated" && action) {
					context.emit("query", queryEvent(query, action))
				}
				if (type === "removed") {
					context.emit("query", { ...queryIdentity(query), action: "removed" })
				}
				snapshotQueries()
			},
			() => {},
		),
	)
	client.getMutationCache().subscribe(
		context.guard(
			({ type, mutation, action }: MutationCacheEvent) => {
				if (type !== "updated" || !mutation || !action) return

				context.emit("mutation", mutationEvent(mutation, action))
			},
			() => {},
		),
	)
	snapshotQueries()
}

function queryIdentity(query: Query) {
	return { hash: query.queryHash, queryKey: query.queryKey }
}

/** `data` only for `setQueryData` (a manual success): fetched data is already in the network response. */
function queryEvent(query: Query, action: CacheAction) {
	const { status, fetchStatus, fetchFailureCount, data } = query.state
	const { error } = action
	const manual = action.type === "success" && action.manual === true

	return {
		...queryIdentity(query),
		action: action.type,
		status,
		fetchStatus,
		failureCount: fetchFailureCount,
		...(error != null && { error: errorMessage(error) }),
		...(manual && { manual, data }),
	}
}

function querySummary(query: Query) {
	const { status, fetchStatus, isInvalidated, dataUpdatedAt } = query.state

	return {
		...queryIdentity(query),
		status,
		fetchStatus,
		stale: query.isStale(),
		invalidated: isInvalidated,
		disabled: query.isDisabled(),
		observers: query.getObserversCount(),
		dataUpdatedAt,
	}
}

function mutationEvent(mutation: Mutation, action: CacheAction) {
	const { status, failureCount } = mutation.state
	const { error } = action

	return {
		mutationId: mutation.mutationId,
		mutationKey: mutation.options.mutationKey,
		action: action.type,
		status,
		failureCount,
		...(error != null && { error: errorMessage(error) }),
	}
}

/** API errors of the app can be plain objects; the host copies them through JSON. */
function errorMessage(error: unknown) {
	return error instanceof Error ? error.message : error
}
