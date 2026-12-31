import type { TabEvent } from "../../shared/report.ts"

/**
 * The armed tab and every tab that a tab of the group opened (a hotel card opens the hotel page in a new tab). A save
 * in any tab of the group writes one report with all of them.
 */
export type TabGroup = {
	/** Chrome tab ids in the order they joined; the armed tab first. Report tab indexes follow this order. */
	members: number[]
	openedBy: Map<number, number>
	/** Tabs that QA closed: their buffers stay until the save, their debugger is gone. */
	closed: Set<number>
	/** `tab` is a Chrome tab id here; the save turns it into a report tab index. */
	events: TabEvent[]
}

export function createTabGroup(root: number): TabGroup {
	return { members: [root], openedBy: new Map(), closed: new Set(), events: [] }
}

export function joinTabGroup(
	group: TabGroup,
	tabId: number,
	openerId: number,
	t = Date.now(),
) {
	if (group.members.includes(tabId)) return

	group.members.push(tabId)
	group.openedBy.set(tabId, openerId)
	group.events.push({ kind: "tab", t, tab: tabId, action: "opened" })
}

export function noteTabEvent(
	group: TabGroup,
	tabId: number,
	action: "activated" | "closed",
	t = Date.now(),
) {
	if (!group.members.includes(tabId)) return

	if (action === "closed") group.closed.add(tabId)
	group.events.push({ kind: "tab", t, tab: tabId, action })
}

/** A tab disarmed on purpose (QA closed the debugging bar) leaves the group with its data. */
export function leaveTabGroup(group: TabGroup, tabId: number) {
	group.members = group.members.filter((member) => member !== tabId)
	group.openedBy.delete(tabId)
	group.closed.delete(tabId)
	group.events = group.events.filter((event) => event.tab !== tabId)
}
