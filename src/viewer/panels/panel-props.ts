import type {
	MediaRef,
	Report,
	ReportEvent,
	ScreenshotEvent,
} from "../../shared/report.ts"

export type PanelProps = {
	report: Report
	/** Report index of the tab on the stage; its state and environment are shown. */
	tab: number
	/** Absolute player time, epoch milliseconds. */
	currentTime: number
	onSeek: (t: number) => void
	/** Time 0:00 of the player: the first DOM event, or the window start when the replay starts earlier; row times match the player clock. */
	origin: number
	/** An event that a search result opened: the panel that lists it selects it. */
	focus?: ReportEvent | null
	/** Outlines elements of the replay of a tab at the player time: rrweb node IDs. */
	onHighlight?: (target: { tab: number; nodes: number[] }) => void
	/** Opens an event in the tab that lists it, such as a request in Network. */
	onOpenEvent?: (event: ReportEvent) => void
	mediaUrl?: (media: MediaRef) => string | undefined
	/** Shows a screenshot over the replay. */
	onOpenScreenshot?: (screenshot: ScreenshotEvent) => void
	/** The second report of "Compare with…", for the Diff tab. */
	compare?: Report | null
	onCloseCompare?: () => void
}
