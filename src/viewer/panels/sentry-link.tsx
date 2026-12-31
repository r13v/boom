import { FormattedMessage } from "react-intl"
import { type SentryEvent, sentryEventUrl } from "../../shared/sentry.ts"

/** A URL, not a request: the viewer loads nothing from Sentry. */
export function SentryLink({ event }: { event: SentryEvent }) {
	const url = sentryEventUrl(event)

	return (
		<p className="sentry-link">
			<FormattedMessage id="sentry.event" />{" "}
			<span className="mono">{event.eventId}</span>
			{event.project && (
				<span className="muted">
					{" "}
					·{" "}
					<FormattedMessage
						id="sentry.project"
						values={{ project: event.project }}
					/>
				</span>
			)}{" "}
			{url ? (
				<a href={url} target="_blank" rel="noreferrer">
					<FormattedMessage id="sentry.open" />
				</a>
			) : (
				<span className="muted">
					({event.host ?? <FormattedMessage id="sentry.unknown" />})
				</span>
			)}{" "}
			<span className="muted">
				<FormattedMessage id="sentry.maybeDropped" />
			</span>
		</p>
	)
}
