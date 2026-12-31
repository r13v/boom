import { type Change, diffJson, isRecord } from "../../shared/json-diff.ts"
import type { Report, SnapshotEvent } from "../../shared/report.ts"
import { tabOf } from "../../shared/tabs.ts"

export type StateChange = {
	t: number
	plugin: string
	key: string
	changes: Change[]
	/** Plugin events between the previous snapshot and this one: snapshots are throttled, so one diff can cover several actions. */
	actions: string[]
}

/** Diffs of consecutive snapshots of every plugin key of one tab, in time order. */
export function stateChanges(report: Report, tab: number, skip: Set<string>) {
	const previous = new Map<string, SnapshotEvent>()
	const result: StateChange[] = []
	for (const event of report.events) {
		if (event.kind !== "snapshot" || tabOf(event) !== tab) continue

		const id = `${event.plugin}/${event.key}`
		const before = previous.get(id)
		previous.set(id, event)
		if (!before || skip.has(id)) continue

		const changes = diffJson(before.value, event.value)
		if (changes.length === 0) continue

		result.push({
			t: event.t,
			plugin: event.plugin,
			key: event.key,
			changes,
			actions: actionsBetween(report, event.plugin, tab, before.t, event.t),
		})
	}

	return result
}

function actionsBetween(
	report: Report,
	plugin: string,
	tab: number,
	from: number,
	to: number,
) {
	return report.events.flatMap((event) => {
		if (
			event.kind !== "plugin" ||
			event.plugin !== plugin ||
			tabOf(event) !== tab
		)
			return []
		if (event.t <= from || event.t > to) return []

		const type = isRecord(event.data) ? event.data.type : undefined

		return [typeof type === "string" ? type : event.type]
	})
}
