import { FormattedMessage, useIntl } from "react-intl"
import type { LongFrameEvent, Report } from "../../shared/report.ts"
import { scriptName } from "../../shared/signals.ts"
import { tabBadge } from "../../shared/tabs.ts"
import type { PanelProps } from "./panel-props.ts"
import { TimedList } from "./timed-list.tsx"

type Props = Pick<PanelProps, "currentTime" | "onSeek" | "origin"> & {
	report: Report
	frames: LongFrameEvent[]
}

/** Frames where the main thread did not paint: what share went to scripts and to style and layout, and which scripts. */
export function LongFrames({
	report,
	frames,
	currentTime,
	onSeek,
	origin,
}: Props) {
	return (
		<TimedList
			items={frames}
			timeOf={(frame) => frame.t}
			keyOf={(frame, index) => `${frame.t}-${index}`}
			startedAt={origin}
			badge={tabBadge(report)}
			currentTime={currentTime}
			onSeek={onSeek}
			render={(frame) => <LongFrame frame={frame} />}
		/>
	)
}

function LongFrame({ frame }: { frame: LongFrameEvent }) {
	const intl = useIntl()
	const { duration, blockingDuration, styleAndLayoutStart, scripts } = frame
	const scriptMs = Math.min(
		scripts.reduce((sum, script) => sum + script.duration, 0),
		duration,
	)
	const layoutMs =
		styleAndLayoutStart === undefined ? 0 : duration - styleAndLayoutStart
	const share = (ms: number) => `${(ms / Math.max(duration, 1)) * 100}%`

	return (
		<details>
			<summary>
				<FormattedMessage
					id="frames.summary"
					values={{ duration, blocking: blockingDuration }}
				/>
				<span
					className="frame-bar"
					title={intl.formatMessage(
						{ id: "frames.bar" },
						{ scripts: scriptMs, layout: layoutMs },
					)}
				>
					<i className="frame-scripts" style={{ width: share(scriptMs) }} />
					<i className="frame-layout" style={{ width: share(layoutMs) }} />
				</span>
			</summary>
			<ul className="plain">
				{scripts.map((script) => (
					<li
						key={`${script.sourceURL}-${script.sourceCharPosition}-${script.invoker}`}
						className="mono"
					>
						<FormattedMessage
							id="unit.ms"
							values={{ value: script.duration }}
						/>{" "}
						· {scriptName(script, intl)}
						{script.sourceCharPosition >= 0 &&
							` @ ${script.sourceCharPosition}`}{" "}
						<span className="muted">
							{script.invokerType} {script.invoker}
							{script.forcedStyleAndLayoutDuration > 0 &&
								` · ${intl.formatMessage(
									{ id: "frames.forcedLayout" },
									{ ms: script.forcedStyleAndLayoutDuration },
								)}`}
						</span>
					</li>
				))}
			</ul>
		</details>
	)
}
