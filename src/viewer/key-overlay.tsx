import { useMemo } from "react"
import type { Report } from "../shared/report.ts"
import { KEY_SHOWN_MS, keyEventsOf, keyPressesAt } from "./lib/key-presses.ts"

/** The last part of `KEY_SHOWN_MS` in which a key fades out. */
const FADE_MS = 500

/** The keys that QA pressed just before the player time, over the replay, as a key viewer of a screencast shows them. */
export function KeyOverlay({
	report,
	tab,
	t,
}: {
	report: Report
	tab: number
	t: number
}) {
	const mac = report.meta.userAgent.includes("Macintosh")
	const tabKeys = useMemo(() => keyEventsOf(report.events, tab), [report, tab])
	const presses = keyPressesAt(tabKeys, t, mac)
	if (presses.length === 0) return null

	return (
		<div className="key-overlay" aria-hidden="true">
			{presses.map((press) => (
				<kbd
					key={`${press.t}-${press.label}`}
					style={{
						opacity: Math.min((KEY_SHOWN_MS - (t - press.t)) / FADE_MS, 1),
					}}
				>
					{press.label}
					{press.count > 1 && <small>×{press.count}</small>}
				</kbd>
			))}
		</div>
	)
}
