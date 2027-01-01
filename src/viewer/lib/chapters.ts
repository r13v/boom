import type { IntlShape } from "react-intl"
import { isFirstParty } from "../../shared/first-party.ts"
import { isFailedRequest, type Report } from "../../shared/report.ts"
import type { Signal } from "../../shared/signals.ts"
import { tabName } from "../../shared/tabs.ts"
import { ACTION_VERBS } from "./steps.ts"

/** A pause without actions longer than this starts a new chapter. */
const IDLE_GAP_MS = 8000

export type Chapter = {
	start: number
	title: string
	actions: number
	failures: number
	errors: number
	signals: number
}

/**
 * The chapters of a report: a chapter starts at a page load, a tab switch or after an idle gap. Its title is the page
 * path or the first action, and it counts what happened in it.
 */
export function chaptersOf(
	report: Report,
	signals: Signal[],
	intl: IntlShape,
): Chapter[] {
	const chapters: Chapter[] = []
	let lastAction = Number.NEGATIVE_INFINITY
	const open = (start: number, title: string) =>
		chapters.push({
			start,
			title,
			actions: 0,
			failures: 0,
			errors: 0,
			signals: 0,
		})

	for (const event of report.events) {
		const current = chapters.at(-1)
		if (event.kind === "navigation" && event.cause === "load")
			open(event.t, pathTitle(event.url))
		if (event.kind === "tab" && event.action === "activated")
			open(event.t, tabName(report, event.tab, intl))
		if (event.kind === "action") {
			if (!current || event.t - lastAction > IDLE_GAP_MS)
				open(
					event.t,
					intl.formatMessage(
						{ id: "step.withLabel" },
						{
							verb: intl.formatMessage({ id: ACTION_VERBS[event.type] }),
							label: event.label,
						},
					),
				)
			lastAction = event.t
			count(chapters, "actions")
		}
		if (
			event.kind === "network" &&
			isFailedRequest(event) &&
			isFirstParty(event.url, report.meta.url)
		)
			count(chapters, "failures")
		if (
			event.kind === "console" &&
			event.level === "error" &&
			event.source !== "browser"
		)
			count(chapters, "errors")
	}
	for (const signal of signals) {
		const chapter = chapters.findLast((item) => item.start <= signal.t)
		if (chapter) chapter.signals++
	}

	// A page load or a tab switch with nothing in it before the next one is not a scene.
	return chapters.filter(
		(chapter) =>
			chapter.actions + chapter.failures + chapter.errors + chapter.signals > 0,
	)
}

function count(chapters: Chapter[], field: "actions" | "failures" | "errors") {
	const chapter = chapters.at(-1)
	if (chapter) chapter[field]++
}

function pathTitle(url: string) {
	return URL.canParse(url) ? new URL(url).pathname : url
}
