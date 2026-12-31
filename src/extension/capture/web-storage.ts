import type { SnapshotEvent } from "../../shared/report.ts"
import {
	MAX_STORAGE_VALUE_CHARS,
	STORAGE_PLUGIN,
	type StorageItems,
	storageKey,
} from "../../shared/web-storage.ts"

/**
 * Reads both storages of the top document. A storage that the page may not use (sandboxed document, blocked
 * storage) gives its error instead of items.
 */
export const STORAGE_EXPRESSION = `(() => {
	const read = (name) => {
		try {
			const storage = window[name]
			const items = {}
			for (let index = 0; index < storage.length; index++) {
				const key = storage.key(index)
				const value = storage.getItem(key) ?? ""
				items[key] = value.length > ${MAX_STORAGE_VALUE_CHARS}
					? { truncated: true, length: value.length, start: value.slice(0, ${MAX_STORAGE_VALUE_CHARS}) }
					: value
			}
			return { items }
		} catch (error) {
			return { error: String(error) }
		}
	}
	return { origin: location.origin, local: read("localStorage"), session: read("sessionStorage") }
})()`

type StorageResult = { items: StorageItems } | { error: string }

export type StorageRead = {
	origin: string
	local: StorageResult
	session: StorageResult
}

/** Snapshots of the storages that the page could read, and the errors of the others for the debug log. */
export function storageSnapshots(read: StorageRead, t: number) {
	const snapshots: SnapshotEvent[] = []
	const errors: string[] = []
	for (const storage of ["local", "session"] as const) {
		const result = read[storage]
		if ("error" in result) {
			errors.push(`${storage}Storage: ${result.error}`)
			continue
		}
		snapshots.push({
			kind: "snapshot",
			t,
			plugin: STORAGE_PLUGIN,
			key: storageKey(storage, read.origin),
			value: result.items,
		})
	}

	return { snapshots, errors }
}
