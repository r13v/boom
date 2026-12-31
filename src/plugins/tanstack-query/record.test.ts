import { QueryClient, QueryObserver } from "@tanstack/query-core"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { installPlugins } from "../../recorder/plugin-host.ts"
import type { ReportEvent } from "../../shared/report.ts"
import { tanstackQueryPlugin } from "./record.ts"

type Fiber = {
	return: Fiber | null
	child?: Fiber
	memoizedProps: { value?: unknown } | null
}

/** A DOM node that React inserted: its fiber under `__reactFiber$<random>`, with `return` up to the root. */
function insertedNode(...ancestorProps: Fiber["memoizedProps"][]) {
	const hostFiber = ancestorProps.reduce<Fiber | null>(
		(parent, props) => ({ return: parent, memoizedProps: props }),
		null,
	)

	return { __reactFiber$x1: hostFiber }
}

function loaderNode() {
	return insertedNode(null, { value: "loading" }, null)
}

/** `QueryClientProvider` renders `QueryClientContext.Provider` with the client as `value`, under the app's own providers. */
function appNode(client: QueryClient) {
	return insertedNode(
		null,
		{ value: { locale: "ru" } },
		{ value: client },
		{ value: "" },
	)
}

/** A wrapper element that React inserts with the provider in one commit: the provider is below the inserted node. */
function wrapperNode(client: QueryClient) {
	const provider: Fiber = { return: null, memoizedProps: { value: client } }
	const wrapper: Fiber = {
		return: null,
		memoizedProps: null,
		child: { return: null, memoizedProps: null, child: provider },
	}

	return { __reactFiber$x1: wrapper }
}

function recordPage() {
	const events: ReportEvent[] = []
	let notify: (records: { addedNodes: unknown[] }[]) => void = () => {}
	const page = {
		document: {},
		MutationObserver: class {
			constructor(callback: typeof notify) {
				notify = callback
			}
			observe() {}
			disconnect() {
				notify = () => {}
			}
		},
	} as unknown as Window
	installPlugins([tanstackQueryPlugin], page, (event) => events.push(event))

	return { events, insert: (node: unknown) => notify([{ addedNodes: [node] }]) }
}

function pluginEvents(events: ReportEvent[], type: string) {
	return events.flatMap((event) =>
		event.kind === "plugin" && event.type === type
			? [event.data as Record<string, unknown>]
			: [],
	)
}

function lastQueries(events: ReportEvent[]) {
	const snapshot = events.findLast(
		(event) => event.kind === "snapshot" && event.key === "queries",
	)

	return snapshot?.kind === "snapshot"
		? (snapshot.value as Record<string, unknown>[])
		: undefined
}

describe("tanstack-query plugin", () => {
	let client: QueryClient

	beforeEach(() => {
		vi.useFakeTimers()
		client = new QueryClient({ defaultOptions: { queries: { retryDelay: 0 } } })
	})

	afterEach(() => {
		client.clear()
		vi.useRealTimers()
	})

	it("finds the client when React inserts a node under the provider, not at install", async () => {
		const { events, insert } = recordPage()
		await client.fetchQuery({ queryKey: ["before"], queryFn: () => 1 })

		expect(events).toEqual([])

		insert(appNode(client))
		await client.fetchQuery({
			queryKey: ["booking", 7],
			queryFn: () => ({ id: 7 }),
		})

		const queries = pluginEvents(events, "query")

		expect(queries.map((query) => query.action)).toEqual(["fetch", "success"])
		expect(queries[1]).toMatchObject({
			queryKey: ["booking", 7],
			status: "success",
		})
		// Fetched data is in the network response; the plugin does not copy it.
		expect(queries[1]).not.toHaveProperty("data")
	})

	it("finds a provider that renders inside a wrapper element inserted in the same commit", async () => {
		const { events, insert } = recordPage()
		insert(wrapperNode(client))
		await client.fetchQuery({ queryKey: ["wrapped"], queryFn: () => 1 })

		expect(pluginEvents(events, "query").map((query) => query.action)).toEqual([
			"fetch",
			"success",
		])
	})

	it("records setQueryData with its data, since the screen then differs from the server answer", () => {
		const { events, insert } = recordPage()
		insert(appNode(client))

		client.setQueryData(["booking", 7], { id: 7, status: "cancelled" })

		expect(pluginEvents(events, "query").at(-1)).toMatchObject({
			action: "success",
			manual: true,
			data: { id: 7, status: "cancelled" },
		})
	})

	it("records the error of the current retry, not the error of an earlier failed refetch", async () => {
		const { events, insert } = recordPage()
		insert(appNode(client))
		client.setQueryData(["bookings"], [])
		await client
			.fetchQuery({
				queryKey: ["bookings"],
				queryFn: () => Promise.reject(new Error("500 earlier")),
				retry: 0,
			})
			.catch(() => {})
		const queryFn = vi
			.fn()
			.mockRejectedValueOnce(new Error("502 now"))
			.mockResolvedValueOnce([])

		const fetched = client.fetchQuery({
			queryKey: ["bookings"],
			queryFn,
			retry: 1,
		})
		await vi.advanceTimersByTimeAsync(0)
		await fetched

		expect(
			pluginEvents(events, "query").findLast(
				(query) => query.action === "failed",
			),
		).toMatchObject({ error: "502 now", failureCount: 1 })
	})

	it("shows a disabled query and a cache hit in the snapshot, though neither fetches", async () => {
		const { events, insert } = recordPage()
		insert(appNode(client))
		await client.fetchQuery({
			queryKey: ["user"],
			queryFn: () => ({ id: 1 }),
			staleTime: 60_000,
		})
		const fetchesBefore = pluginEvents(events, "query").length

		new QueryObserver(client, {
			queryKey: ["draft"],
			enabled: false,
		}).subscribe(() => {})
		new QueryObserver(client, {
			queryKey: ["user"],
			staleTime: 60_000,
		}).subscribe(() => {})
		await vi.advanceTimersByTimeAsync(1000)

		expect(pluginEvents(events, "query")).toHaveLength(fetchesBefore)
		expect(lastQueries(events)).toEqual(
			expect.arrayContaining([
				expect.objectContaining({
					queryKey: ["draft"],
					disabled: true,
					observers: 1,
				}),
				expect.objectContaining({
					queryKey: ["user"],
					stale: false,
					observers: 1,
				}),
			]),
		)
	})

	it("records mutations without their variables", async () => {
		const { events, insert } = recordPage()
		insert(appNode(client))

		await client
			.getMutationCache()
			.build(client, {
				mutationKey: ["save-rates"],
				mutationFn: async () => "ok",
			})
			.execute({ password: "secret" })

		const mutations = pluginEvents(events, "mutation")

		expect(mutations.map((mutation) => mutation.action)).toEqual([
			"pending",
			"success",
		])
		expect(JSON.stringify(mutations)).not.toContain("secret")
	})

	it("stays silent on a React page without a query client", async () => {
		const { events, insert } = recordPage()
		insert(loaderNode())
		insert({})
		await vi.advanceTimersByTimeAsync(1000)

		expect(events).toEqual([])
	})
})
