const OPEN_DEPTH = 1

/** Collapsible JSON: objects below the first level start closed, as in DevTools. */
export function JsonTree({
	value,
	depth = 0,
	name,
}: {
	value: unknown
	depth?: number
	name?: string
}) {
	const label =
		name === undefined ? null : <span className="json-key">{name}: </span>
	if (value === null || typeof value !== "object") {
		return (
			<div className="json-leaf">
				{label}
				<span className={`json-${value === null ? "null" : typeof value}`}>
					{JSON.stringify(value)}
				</span>
			</div>
		)
	}

	const entries = Object.entries(value)
	const summary = Array.isArray(value)
		? `Array(${entries.length})`
		: `{${entries.length}}`

	return (
		<details className="json-node" open={depth < OPEN_DEPTH}>
			<summary>
				{label}
				<span className="muted">{summary}</span>
			</summary>
			{entries.map(([key, child]) => (
				<JsonTree key={key} name={key} value={child} depth={depth + 1} />
			))}
		</details>
	)
}
