import type { ReportEvent, ReportTab } from "../../shared/report.ts"
import type { TabGroup } from "../capture/tab-group.ts"

export type TabWindow = {
	tabId: number
	events: ReportEvent[]
	title: string
	url: string
}

/**
 * One report from the windows of every tab of the group. Events get the report index of their tab (tab 0, the armed
 * tab, keeps no field, as in schema 1); a single tab without tab events gives a report without `tabs`.
 */
export function mergeTabs(
	group: TabGroup,
	windows: TabWindow[],
	from: number,
	savedTabId: number,
) {
	const members = group.members.filter((tabId) =>
		windows.some((window) => window.tabId === tabId),
	)
	const indexOf = (tabId: number) => members.indexOf(tabId)
	const tabEvents = group.events.filter(
		(event) => event.t >= from && indexOf(event.tab) >= 0,
	)
	if (members.length <= 1 && tabEvents.length === 0)
		return { events: windows[0]?.events ?? [] }

	const tagged = windows.flatMap(({ tabId, events }) => {
		const tab = indexOf(tabId)

		return tab > 0 ? events.map((event) => ({ ...event, tab })) : events
	})
	const tabs: ReportTab[] = members.map((tabId) => {
		const window = windows.find((candidate) => candidate.tabId === tabId)
		const opener = group.openedBy.get(tabId)

		return {
			title: window?.title ?? "",
			url: window?.url ?? "",
			...(opener !== undefined &&
				indexOf(opener) >= 0 && { openedBy: indexOf(opener) }),
			...(group.closed.has(tabId) && { closed: true }),
		}
	})
	const events = [
		...tagged,
		...tabEvents.map((event) => ({ ...event, tab: indexOf(event.tab) })),
	].sort((a, b) => a.t - b.t)

	return { events, tabs, savedTab: indexOf(savedTabId) }
}
