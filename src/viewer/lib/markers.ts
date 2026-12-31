import type { IntlShape } from "react-intl"
import { isFirstParty } from "../../shared/first-party.ts"
import { isFailedRequest, type Report } from "../../shared/report.ts"
import { signalsOf } from "../../shared/signals.ts"
import { tabName } from "../../shared/tabs.ts"
import { ACTION_VERBS, TAB_VERBS } from "./steps.ts"

export type Marker = {
	t: number
	kind:
		| "error"
		| "signal"
		| "action"
		| "navigation"
		| "tab"
		| "comment"
		| "screenshot"
	label: string
}

/** Timeline marks: page errors and failed first-party requests, user actions and page loads; third-party noise stays in the tabs. */
export function markersOf(report: Report, intl: IntlShape): Marker[] {
	const signals = signalsOf(report, intl).map(
		(signal): Marker => ({ t: signal.t, kind: "signal", label: signal.label }),
	)
	const marks = report.events.flatMap((event): Marker[] => {
		if (
			event.kind === "console" &&
			event.level === "error" &&
			event.source !== "browser"
		)
			return [
				{ t: event.t, kind: "error", label: event.text.split("\n")[0] ?? "" },
			]
		if (
			event.kind === "network" &&
			isFailedRequest(event) &&
			isFirstParty(event.url, report.meta.url)
		)
			return [
				{
					t: event.t,
					kind: "error",
					label: `${event.method} ${event.url} → ${event.status ?? event.failed?.errorText}`,
				},
			]
		if (event.kind === "action")
			return [
				{
					t: event.t,
					kind: "action",
					label: intl.formatMessage(
						{ id: "step.withLabel" },
						{
							verb: intl.formatMessage({ id: ACTION_VERBS[event.type] }),
							label: event.label,
						},
					),
				},
			]
		if (event.kind === "screenshot")
			return [
				{
					t: event.t,
					kind: "screenshot",
					label: intl.formatMessage(
						{ id: "marker.screenshotOf" },
						{ trigger: event.trigger },
					),
				},
			]
		if (event.kind === "navigation" && event.cause === "load")
			return [{ t: event.t, kind: "navigation", label: event.url }]
		if (event.kind === "tab" && event.action !== "closed")
			return [
				{
					t: event.t,
					kind: "tab",
					label: intl.formatMessage(
						{ id: TAB_VERBS[event.action] },
						{ tab: tabName(report, event.tab, intl) },
					),
				},
			]

		return []
	})

	return [...marks, ...signals]
}

/** Errors and signals: the moments that "Next problem" visits. */
export function isProblem(marker: Marker) {
	return marker.kind === "error" || marker.kind === "signal"
}
