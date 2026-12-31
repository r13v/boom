import type { IntlShape } from "react-intl"
import type { Report, ReportEvent, ReportTab } from "./report.ts"

/** Report tab index of an event; schema 1 reports and tab 0 carry no field. */
export const tabOf = (event: ReportEvent) => event.tab ?? 0

export function reportTabs(report: Report): ReportTab[] {
	return report.tabs ?? [{ title: report.meta.title, url: report.meta.url }]
}

/** The tab QA looked at, at time `t`: the last activated tab, or tab 0 before any switch. */
export function activeTabAt(report: Report, t: number) {
	let active = 0
	for (const event of report.events) {
		if (event.t > t) break
		if (event.kind === "tab" && event.action === "activated") active = event.tab
	}

	return active
}

/** `Tab 2 · hotel page title`, for lists that mix tabs. */
export function tabName(report: Report, tab: number, intl: IntlShape) {
	const info = reportTabs(report)[tab]
	const name = intl.formatMessage({ id: "tabs.name" }, { number: tab + 1 })

	return info?.title ? `${name} · ${info.title}` : name
}

/** `T2` before a row of a report with several tabs; nothing for a single tab. */
export function tabBadge(report: Report) {
	return (event: ReportEvent) =>
		report.tabs ? `T${tabOf(event) + 1}` : undefined
}
