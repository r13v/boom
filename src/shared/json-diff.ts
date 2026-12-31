export type Change = {
	/** `rates[id=7].price`: an array item matched by its key shows the key instead of the index. */
	path: string
	kind: "added" | "removed" | "changed"
	before?: unknown
	after?: unknown
}

/** Keys that identify an array item in typical stores; the first key that every item has wins. */
const ITEM_KEYS = ["id", "hash", "uid", "slug", "key"]
const MAX_CHANGES = 500

/** Structural diff of two JSON values, as Redux DevTools shows it: only the changed leaves. */
export function diffJson(before: unknown, after: unknown, path = ""): Change[] {
	const changes: Change[] = []
	collect(before, after, path, changes)

	return changes.slice(0, MAX_CHANGES)
}

function collect(
	before: unknown,
	after: unknown,
	path: string,
	changes: Change[],
) {
	if (changes.length >= MAX_CHANGES || Object.is(before, after)) return
	if (
		isTruncated(before) ||
		isTruncated(after) ||
		!bothContainers(before, after)
	) {
		if (JSON.stringify(before) !== JSON.stringify(after))
			changes.push({ path: path || "(root)", kind: "changed", before, after })
		return
	}
	if (Array.isArray(before) && Array.isArray(after)) {
		const key = itemKey(before, after)
		if (key) return collectKeyed(before, after, key, path, changes)
	}

	const a = before as Record<string, unknown>
	const b = after as Record<string, unknown>
	for (const name of new Set([...Object.keys(a), ...Object.keys(b)])) {
		const child = joinPath(path, name, Array.isArray(before))
		if (!(name in b))
			changes.push({ path: child, kind: "removed", before: a[name] })
		else if (!(name in a))
			changes.push({ path: child, kind: "added", after: b[name] })
		else collect(a[name], b[name], child, changes)
	}
}

function collectKeyed(
	before: Record<string, unknown>[],
	after: Record<string, unknown>[],
	key: string,
	path: string,
	changes: Change[],
) {
	const byKey = (items: Record<string, unknown>[]) =>
		new Map(items.map((item) => [String(item[key]), item]))
	const a = byKey(before)
	const b = byKey(after)
	for (const id of new Set([...a.keys(), ...b.keys()])) {
		const child = `${path}[${key}=${id}]`
		if (!b.has(id))
			changes.push({ path: child, kind: "removed", before: a.get(id) })
		else if (!a.has(id))
			changes.push({ path: child, kind: "added", after: b.get(id) })
		else collect(a.get(id), b.get(id), child, changes)
	}
}

function itemKey(before: unknown[], after: unknown[]) {
	const items = [...before, ...after]
	if (items.length === 0) return undefined

	return ITEM_KEYS.find((key) =>
		items.every(
			(item) =>
				isRecord(item) &&
				(typeof item[key] === "string" || typeof item[key] === "number"),
		),
	)
}

function joinPath(path: string, name: string, inArray: boolean) {
	if (inArray) return `${path}[${name}]`

	return path ? `${path}.${name}` : name
}

function bothContainers(before: unknown, after: unknown) {
	return (
		isRecord(before) &&
		isRecord(after) &&
		Array.isArray(before) === Array.isArray(after)
	)
}

export function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null
}

/** The plugin host stores a value above `MAX_PLUGIN_DATA_CHARS` as `{ truncated, size, preview }`: it cannot be diffed. */
function isTruncated(value: unknown) {
	return isRecord(value) && value.truncated === true && "preview" in value
}
