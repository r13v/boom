import { useEffect, useRef } from "react"
import { useIntl } from "react-intl"

/** A video segment of the tab on the stage: absolute start, length and a playable URL. */
export type VideoSegmentView = { t: number; duration: number; url: string }

/** The video drifts from the player clock this far before it seeks; WebM of `MediaRecorder` seeks slowly. */
const MAX_DRIFT_S = 0.4

type Props = {
	segments: VideoSegmentView[]
	/** Absolute player time. */
	t: number
	playing: boolean
	speed: number
	/** The recorded viewport in CSS pixels: the video covers the DOM replay of the same moment. */
	width: number
	height: number
}

/**
 * The video of the tab on the player clock, over the DOM replay and under the outlines and drawings. A segment is a
 * WebM file without a duration in its header, so its start and length come from the report, and the player seeks
 * inside the segment that holds the player time. Without a segment at this time, the DOM replay shows through.
 */
export function VideoStage({
	segments,
	t,
	playing,
	speed,
	width,
	height,
}: Props) {
	const intl = useIntl()
	const video = useRef<HTMLVideoElement>(null)
	const segment = segments.find(
		(item) => t >= item.t && t < item.t + item.duration,
	)

	useEffect(() => {
		const element = video.current
		if (!element || !segment) return

		if (element.src !== segment.url) element.src = segment.url
		const target = (t - segment.t) / 1000
		if (Math.abs(element.currentTime - target) > MAX_DRIFT_S)
			element.currentTime = target
		element.playbackRate = speed
		if (playing) element.play().catch(() => {})
		else element.pause()
	}, [segment, t, playing, speed])

	return (
		<video
			ref={video}
			className="video-stage"
			style={{ width, height }}
			muted
			hidden={!segment}
			aria-label={intl.formatMessage({ id: "player.video" })}
		/>
	)
}
