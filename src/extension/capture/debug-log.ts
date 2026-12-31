import type { DebugEntry } from "../../shared/debug-log.ts"

/** The oldest lines go first; a long session with debug on must not grow the extension storage without bound. */
const MAX_DEBUG_ENTRIES = 20_000
/** Lines go to IndexedDB in batches: one transaction per CDP event would cost more than the event itself. */
const FLUSH_DELAY_MS = 1000

let enabled = false
let pending: DebugEntry[] = []
let flushTimer: ReturnType<typeof setTimeout> | undefined
/** Writes run one after another, so an export reads every line written before it. */
let writes: Promise<unknown> = Promise.resolve()

/** Collection follows the popup setting; lines in IndexedDB outlive a restart of the service worker. */
export function setDebugLog(on: boolean) {
	enabled = on
}

export function isDebugLogOn() {
	return enabled
}

export function debug(entry: Omit<DebugEntry, "t"> & { t?: number }) {
	if (!enabled) return

	pending.push({ ...entry, t: entry.t ?? Date.now() })
	flushTimer ??= setTimeout(flush, FLUSH_DELAY_MS)
}

function flush() {
	clearTimeout(flushTimer)
	flushTimer = undefined
	const batch = pending
	pending = []
	if (batch.length > 0)
		writes = writes
			.then(() => appendDebugEntries(batch, MAX_DEBUG_ENTRIES))
			.catch(() => {})

	return writes
}

export async function debugEntries() {
	await flush()

	return getDebugEntries()
}

/** A new debug session starts empty, so the export holds only the problem that QA reproduces now. */
export function clearDebugLog() {
	pending = []
	writes = writes.then(clearDebugEntries).catch(() => {})

	return writes
}

/**
 * The lines sit in IndexedDB: appending a line and dropping the oldest is one transaction there, while an OPFS file
 * is copied whole on each write.
 */
const DATABASE = "boom-debug-log"
const STORE = "entries"

function open() {
	return new Promise<IDBDatabase>((resolve, reject) => {
		const request = indexedDB.open(DATABASE, 1)
		request.onupgradeneeded = () =>
			request.result.createObjectStore(STORE, { autoIncrement: true })
		request.onsuccess = () => resolve(request.result)
		request.onerror = () => reject(request.error)
	})
}

async function run<Result>(
	mode: IDBTransactionMode,
	action: (store: IDBObjectStore) => IDBRequest<Result> | undefined,
) {
	const database = await open()

	return new Promise<Result | undefined>((resolve, reject) => {
		const transaction = database.transaction(STORE, mode)
		const request = action(transaction.objectStore(STORE))
		transaction.oncomplete = () => resolve(request?.result)
		transaction.onerror = () => reject(transaction.error)
	}).finally(() => database.close())
}

/** Adds the lines in one transaction and drops the oldest beyond `keep`; keys grow by one per line. */
const appendDebugEntries = (entries: DebugEntry[], keep: number) =>
	run("readwrite", (store) => {
		const last = entries.map((entry) => store.add(entry)).at(-1)
		if (last)
			last.onsuccess = () => {
				const oldestKept = Number(last.result) - keep
				if (oldestKept > 0) store.delete(IDBKeyRange.upperBound(oldestKept))
			}
		return undefined
	})
const getDebugEntries = async () =>
	(await run<DebugEntry[]>("readonly", (store) => store.getAll())) ?? []
const clearDebugEntries = () => run("readwrite", (store) => store.clear())

export function errorText(error: unknown) {
	return error instanceof Error ? error.message : String(error)
}
