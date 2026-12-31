import type { SnapshotEvent } from "./report.ts"

/** Snapshots of Web Storage are plugin snapshots of this name, so State and its Changes mode show them as they are. */
export const STORAGE_PLUGIN = "web-storage"

/**
 * One key per storage and origin: a tab that moves between origins (the stand, the sign-in page, another port) keeps
 * their storages apart, and Changes compares one origin with itself.
 */
export const storageKey = (storage: "local" | "session", origin: string) =>
	`${storage}-storage ${origin}`

/**
 * A longer value is cut: a cached answer in localStorage can take megabytes, and the snapshot lives in the buffer, in
 * State and in the Diff of two reports.
 */
export const MAX_STORAGE_VALUE_CHARS = 64 * 1024

/** A value above `MAX_STORAGE_VALUE_CHARS`: its start and its full length in UTF-16 characters. */
type CutStorageValue = { truncated: true; length: number; start: string }

export type StorageItems = Record<string, string | CutStorageValue>

export type StorageSnapshot = {
	storage: "local" | "session"
	origin: string
	items: StorageItems
}

/** The Web Storage snapshots among the latest snapshots of a tab, the latest first. */
export function webStorageOf(snapshots: Map<string, SnapshotEvent>) {
	return [...snapshots.values()]
		.filter((snapshot) => snapshot.plugin === STORAGE_PLUGIN)
		.sort((a, b) => b.t - a.t)
		.flatMap((snapshot): StorageSnapshot[] => {
			const [name, origin] = snapshot.key.split(" ")
			const storage = name === "local-storage" ? "local" : "session"

			return origin
				? [{ storage, origin, items: snapshot.value as StorageItems }]
				: []
		})
}

/**
 * Lines of the environment snippet that restore localStorage of `origin`. They run only on that origin: on another
 * one the values would go to the storage of another site. A cut value cannot be restored and is named only. Keys and
 * values are page data, so every one goes through `JSON.stringify`: a key with a line break must not become code.
 */
export function storageSnippetLines(origin: string, items: StorageItems) {
	const entries = Object.entries(items)
	const settable = entries.filter(
		(entry): entry is [string, string] => typeof entry[1] === "string",
	)
	const cut = entries
		.filter(([, value]) => typeof value !== "string")
		.map(([key]) => JSON.stringify(key))

	return [
		`if (location.origin !== ${JSON.stringify(origin)}) throw new Error(${JSON.stringify(`Run this snippet on ${origin}: the localStorage of the report belongs there`)})`,
		...settable.map(
			([key, value]) =>
				`localStorage.setItem(${JSON.stringify(key)}, ${JSON.stringify(value)})`,
		),
		...(cut.length
			? [`// Cut in the report, set by hand: ${cut.join(", ")}`]
			: []),
	]
}
