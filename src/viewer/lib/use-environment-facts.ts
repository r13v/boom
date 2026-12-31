import { useEffect, useState } from "react"
import { useIntl } from "react-intl"
import { environmentFacts, NO_FACTS } from "../../shared/environment.ts"
import type { Report } from "../../shared/report.ts"

/** What the plugins know about the stand at a moment of the report; empty without a report and until they answer. */
export function useEnvironmentFacts(
	report: Report | null | undefined,
	until?: number,
	tab?: number,
) {
	const { locale } = useIntl()
	const [facts, setFacts] = useState(NO_FACTS)

	useEffect(() => {
		if (!report) {
			setFacts(NO_FACTS)
			return
		}

		let current = true
		environmentFacts(report, { until, tab, locale })
			.then((answer) => {
				// The player time moves on while the plugins answer: only the latest moment is shown.
				if (current) setFacts(answer)
			})
			.catch(() => {})

		return () => {
			current = false
		}
	}, [report, until, tab, locale])

	return facts
}
