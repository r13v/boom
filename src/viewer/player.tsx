import "rrweb/dist/style.css"
import {
	useCallback,
	useEffect,
	useEffectEvent,
	useMemo,
	useRef,
	useState,
} from "react"
import { createPortal } from "react-dom"
import { FormattedMessage, type IntlShape, useIntl } from "react-intl"
import { Replayer } from "rrweb"
import type { DrawingShape, Report } from "../shared/report.ts"
import { reportTabs, tabName, tabOf } from "../shared/tabs.ts"
import { DrawingLayer, type DrawingTool } from "./comments/drawing-layer.tsx"
import type { MessageId } from "./i18n/messages.ts"
import {
	BackIcon,
	ChevronLeftIcon,
	ChevronRightIcon,
	ForwardIcon,
	InspectIcon,
	KeyboardIcon,
	LockIcon,
	MoreIcon,
	PauseIcon,
	PlayIcon,
	ScissorsIcon,
} from "./icons.tsx"
import { KeyOverlay } from "./key-overlay.tsx"
import { formatOffset } from "./lib/format.ts"
import { inspectHtml } from "./lib/inspect-html.ts"
import { isProblem, type Marker } from "./lib/markers.ts"
import {
	createAssetResolver,
	serveEventsOffline,
} from "./lib/offline-assets.ts"
import { reportRange } from "./lib/timeline.ts"
import { Menu, type MenuItem } from "./menu.tsx"
import { PerformanceLane } from "./performance-lane.tsx"
import { type VideoSegmentView, VideoStage } from "./video-stage.tsx"

const SPEEDS = [1, 2, 4, 8]
const SKIP_MS = 5000
const TICK_MS = 100
/** A pause without DOM changes in any tab longer than this is skipped while playing, as rrweb skipInactive does. */
const INACTIVE_MS = 5000
/** The playing tab follows the clock; a larger drift (a skip, a tab switch) restarts it at the clock time. */
const MAX_DRIFT_MS = 400
/**
 * rrweb `pause(time)` applies only the events before `time` and drops the ones at it, so the end of a tab moves one
 * millisecond past its last event: otherwise the last DOM change, the moment when QA saved, never shows.
 */
const PAST_LAST_EVENT_MS = 1
/** A paused replay this close to the player time stays: a seek back rebuilds the DOM from the last full snapshot. */
const SEEK_EPSILON_MS = 1

export type PlayerDrawing = {
	shapes: DrawingShape[]
	tool?: DrawingTool
	onAdd?: (shape: DrawingShape) => void
}

type PlayerProps = {
	report: Report
	markers: Marker[]
	/** Shapes over the replay of the shown tab: comment drawings, or the drawing in progress in the editor. */
	drawing?: PlayerDrawing | undefined
	/** Absolute time to move the player to; a new object on every request. */
	seek: { t: number } | null
	onTime: (t: number) => void
	/** The tab on the stage: the active tab at the player time unless QA picked another one. */
	tab: number
	onPickTab: (tab: number) => void
	/** Video segments by tab: the stage shows the video of a tab over its DOM replay where a segment holds the time. */
	videos: Map<number, VideoSegmentView[]>
	/** Items of the More menu of the controls, such as a link to the moment. */
	more?: MenuItem[]
	/** Shown over the stage instead of the replay, such as a screenshot. */
	overlay?: React.ReactNode
	/** Extra buttons of the controls, such as the screenshot of this moment. */
	controls?: React.ReactNode
	/** Elements to outline in the replay of a tab: rrweb node IDs of a web vital. */
	highlight?: { tab: number; nodes: number[] } | null
	/** In the editor: the part of the recording to export, absolute times. */
	trim?: {
		from: number
		to: number
		onChange: (range: { from: number; to: number }) => void
	}
}

/** The shortest part QA can keep. */
const MIN_TRIM_MS = 500

type TabReplay = { tab: number; replayer: Replayer; start: number; end: number }

/** The time of `replay` at the absolute player time `t`; past its last event, the replay shows that event. */
function localTime(replay: TabReplay, t: number) {
	return t >= replay.end
		? replay.end - replay.start + PAST_LAST_EVENT_MS
		: Math.max(t - replay.start, 0)
}

/** The replay keeps the recorded viewport size: it is scaled down to the stage, never up, and centered in it. */
function fitToStage(stage: HTMLElement, instance: Replayer) {
	const width = instance.iframe.offsetWidth
	const height = instance.iframe.offsetHeight
	if (!width || !height) return

	const scale = Math.min(
		stage.clientWidth / width,
		stage.clientHeight / height,
		1,
	)
	const left = Math.max((stage.clientWidth - width * scale) / 2, 0)
	const top = Math.max((stage.clientHeight - height * scale) / 2, 0)
	instance.wrapper.style.transform = `translate(${left}px, ${top}px) scale(${scale})`
	instance.wrapper.style.transformOrigin = "top left"
}

/**
 * rrweb replays a recorded focus with `focus()` inside the replay iframe, and the viewer then loses the keyboard:
 * key events stay in the iframe. The player gives the focus back to the viewer page.
 */
function releaseReplayFocus(root: HTMLElement) {
	const focused = document.activeElement
	if (focused instanceof HTMLIFrameElement && root.contains(focused))
		focused.blur()
}

/** Gaps without DOM events in any tab: [from, to] in absolute time. */
function inactiveGaps(report: Report) {
	const times = report.events
		.filter((event) => event.kind === "dom")
		.map((event) => event.t)
	const gaps: [number, number][] = []
	for (let index = 1; index < times.length; index++) {
		const previous = times[index - 1] ?? 0
		const next = times[index] ?? 0
		if (next - previous > INACTIVE_MS) gaps.push([previous, next])
	}

	return gaps
}

/**
 * One rrweb Replayer per tab of the report on one clock. The stage shows the tab that was active at the player time;
 * the others wait paused, so a switch shows the other tab at the same moment.
 */
export function Player({
	report,
	markers,
	drawing,
	seek,
	onTime,
	tab,
	onPickTab,
	highlight,
	videos,
	more = [],
	overlay,
	controls,
	trim,
}: PlayerProps) {
	const intl = useIntl()
	const timeline = useRef<HTMLDivElement>(null)
	const container = useRef<HTMLDivElement>(null)
	const replays = useRef<TabReplay[]>([])
	const [playing, setPlaying] = useState(false)
	const [speed, setSpeed] = useState(1)
	const [offset, setOffset] = useState(0)
	const [range, setRange] = useState({ start: 0, total: 0 })
	const [outlines, setOutlines] = useState<DOMRect[]>([])
	const [showPerformance, setShowPerformance] = useState(false)
	const [showKeys, setShowKeys] = useState(true)
	const shownTab = useRef(-1)
	const wasPlaying = useRef(false)
	/** The `blob:` URLs of the replay resources: Inspect HTML gives its copy URLs of its own. */
	const replayBlobs = useRef<ReadonlyMap<string, Blob>>(new Map())
	const tabs = useMemo(() => reportTabs(report), [report])
	const gaps = useMemo(() => inactiveGaps(report), [report])
	const tabVideo = videos.get(tab) ?? []
	const hasVideo = tabVideo.length > 0

	useEffect(() => {
		const root = container.current
		if (!root) return

		const resolver = createAssetResolver(report.assets)
		replayBlobs.current = resolver.blobs
		// During playback rrweb moves the focus between events; the window blur comes before the parent updates
		// `activeElement`.
		const releaseFocus = () => setTimeout(() => releaseReplayFocus(root))
		window.addEventListener("blur", releaseFocus)
		const created: TabReplay[] = []
		const observers: ResizeObserver[] = []
		tabs.forEach((info, index) => {
			const recorded = report.events.flatMap((event) =>
				event.kind === "dom" && tabOf(event) === index ? [event.event] : [],
			)
			const events = serveEventsOffline(recorded, resolver, info.url)
			if (events.length < 2) return

			const stage = document.createElement("div")
			stage.className = "player-tab-stage"
			stage.dataset.tab = String(index)
			root.append(stage)
			const replayer = new Replayer(events, {
				root: stage,
				mouseTail: false,
				showWarning: false,
			})
			replayer.pause(0)
			const { startTime, totalTime } = replayer.getMetaData()
			created.push({
				tab: index,
				replayer,
				start: startTime,
				end: startTime + totalTime,
			})
			const resize = new ResizeObserver(() => fitToStage(stage, replayer))
			resize.observe(stage)
			replayer.on("resize", () => fitToStage(stage, replayer))
			observers.push(resize)
		})
		replays.current = created
		shownTab.current = -1
		const { from: start, to: end } = reportRange(report)
		setRange(
			created.length ? { start, total: end - start } : { start: 0, total: 0 },
		)
		setOffset(0)
		setSpeed(1)

		return () => {
			window.removeEventListener("blur", releaseFocus)
			for (const observer of observers) observer.disconnect()
			for (const replay of created) replay.replayer.destroy()
			resolver.revoke()
			root.replaceChildren()
			replays.current = []
		}
	}, [report, tabs])

	/** Shows `tab` at `target` (offset from the range start), playing or paused. */
	const render = useEffectEvent(
		(target: number, play: boolean, tab: number) => {
			const t = range.start + target
			for (const replay of replays.current) {
				const shown = replay.tab === tab
				const stage = replay.replayer.wrapper.parentElement
				if (stage) stage.hidden = !shown
				const local = localTime(replay, t)
				if (!shown) {
					replay.replayer.pause()
					continue
				}
				const drift = Math.abs(replay.replayer.getCurrentTime() - local)
				const switched = shownTab.current !== tab
				const started = play && !wasPlaying.current
				const stopped = !play && wasPlaying.current
				const inside = t >= replay.start && t < replay.end
				// Past its last event the replay has nothing to play; rrweb `play` rebuilds the DOM from the last full
				// snapshot, so a play on every tick there makes the images blink.
				const ended = t >= replay.end
				// The replay runs ahead of the player clock between ticks: a pause at the clock time would seek back,
				// so the replay stops where it is and the clock takes its time.
				if (stopped && inside && !switched) {
					replay.replayer.pause()
					const stoppedAt =
						replay.start + replay.replayer.getCurrentTime() - range.start
					setOffset(Math.min(Math.max(stoppedAt, 0), range.total))
				} else if (!play || ended) {
					if (switched || drift > SEEK_EPSILON_MS) replay.replayer.pause(local)
				} else if (started || switched || drift > MAX_DRIFT_MS)
					replay.replayer.play(local)
				shownTab.current = tab
			}
			wasPlaying.current = play
			if (container.current) releaseReplayFocus(container.current)
		},
	)

	/**
	 * The replay on the stage is the clock while it plays: rrweb holds its own clock while a snapshot loads its
	 * styles and images, and a resync would seek it, which replays the mouse moves of the next batch again (rrweb
	 * records them in batches of about 500 ms). Outside the replay of the tab the player counts the time itself.
	 */
	const playedTo = useCallback(
		(current: number) => {
			const replay = replays.current.find(
				(item) => item.tab === shownTab.current,
			)
			const t = range.start + current
			if (!replay || t < replay.start || t >= replay.end) return undefined

			return replay.start + replay.replayer.getCurrentTime() - range.start
		},
		[range.start],
	)

	useEffect(() => {
		if (!playing) return

		let last = performance.now()
		const timer = setInterval(() => {
			const now = performance.now()
			setOffset((current) => {
				let next = playedTo(current) ?? current + (now - last) * speed
				const t = range.start + next
				// The video changes where the DOM does not (a map, a canvas): it plays every second.
				const gap = hasVideo
					? undefined
					: gaps.find(([from, to]) => t > from && t < to - 1000)
				if (gap) next = gap[1] - 1000 - range.start
				if (next >= range.total) {
					setPlaying(false)
					return range.total
				}
				return next
			})
			last = now
		}, TICK_MS)

		return () => clearInterval(timer)
	}, [playing, speed, range, gaps, hasVideo, playedTo])

	useEffect(() => {
		render(offset, playing, tab)
		onTime(range.start + offset)
	}, [offset, playing, tab, range.start, onTime])

	// biome-ignore lint/correctness/useExhaustiveDependencies: the elements exist in the replay only at the player time, so the outlines follow every move.
	useEffect(() => {
		const replay = replays.current.find((item) => item.tab === highlight?.tab)
		if (!highlight || !replay || replay.tab !== tab) {
			setOutlines([])
			return
		}

		const mirror = replay.replayer.getMirror()
		const rects = highlight.nodes.flatMap((id) => {
			const node = mirror.getNode(id)

			// The node belongs to the replay iframe, another realm: `instanceof Element` of this window is false.
			return node?.nodeType === Node.ELEMENT_NODE
				? [(node as Element).getBoundingClientRect()]
				: []
		})
		setOutlines(rects)
	}, [highlight, offset, tab])

	const moveToSeek = useEffectEvent((t: number) => moveTo(t - range.start))

	useEffect(() => {
		if (seek) moveToSeek(seek.t)
	}, [seek])

	function moveTo(target: number) {
		setOffset(Math.min(Math.max(target, 0), range.total))
	}

	const problems = markers
		.filter(isProblem)
		.map((marker) => marker.t)
		.sort((a, b) => a - b)

	/** The next or the previous error or signal after the player time; a mark at the current time is skipped. */
	function moveToProblem(direction: 1 | -1) {
		const now = range.start + offset
		const target =
			direction === 1
				? problems.find((t) => t > now + 1)
				: problems.findLast((t) => t < now - 1)
		if (target !== undefined) moveTo(target - range.start)
	}

	/** The previous or the next step of QA; Shift+arrows walk through the steps as N walks through the problems. */
	function moveToAction(direction: 1 | -1) {
		const now = range.start + offset
		const actions = markers
			.filter((marker) => marker.kind === "action")
			.map((marker) => marker.t)
			.sort((a, b) => a - b)
		const target =
			direction === 1
				? actions.find((t) => t > now + 1)
				: actions.findLast((t) => t < now - 1)
		if (target !== undefined) moveTo(target - range.start)
	}

	const onKey = useEffectEvent((event: KeyboardEvent) => {
		const target = event.target instanceof HTMLElement ? event.target : null
		const typing = target?.closest("input,textarea,select,[contenteditable]")
		if (typing || event.metaKey || event.ctrlKey || event.altKey) return

		const action = playerKeyAction(event)
		if (!action) return
		// Space on a focused button or link presses it; the player must not toggle a second time.
		if (action === "toggle" && target?.closest("button,a,summary")) return

		event.preventDefault()
		if (action === "toggle") toggle()
		if (action === "back") moveTo(offset - SKIP_MS)
		if (action === "forward") moveTo(offset + SKIP_MS)
		if (action === "previous-step") moveToAction(-1)
		if (action === "next-step") moveToAction(1)
		if (action === "previous-problem") moveToProblem(-1)
		if (action === "next-problem") moveToProblem(1)
		if (action === "slower") setSpeedAt(SPEEDS.indexOf(speed) - 1)
		if (action === "faster") setSpeedAt(SPEEDS.indexOf(speed) + 1)
	})

	useEffect(() => {
		window.addEventListener("keydown", onKey)

		return () => window.removeEventListener("keydown", onKey)
	}, [])

	function toggle() {
		if (!playing && offset >= range.total) setOffset(0)
		setPlaying(!playing)
	}

	function setSpeedAt(index: number) {
		const next = SPEEDS[Math.min(Math.max(index, 0), SPEEDS.length - 1)] ?? 1
		for (const replay of replays.current)
			replay.replayer.setConfig({ speed: next })
		setSpeed(next)
	}

	function changeSpeed() {
		setSpeedAt((SPEEDS.indexOf(speed) + 1) % SPEEDS.length)
	}

	const position = (t: number) =>
		`${Math.min(Math.max((t - range.start) / Math.max(range.total, 1), 0), 1) * 100}%`
	const shown = replays.current.find((replay) => replay.tab === tab)
	const hasMetrics = useMemo(
		() =>
			report.events.some(
				(event) => event.kind === "performance" && event.type === "metrics",
			),
		[report],
	)
	const t = range.start + offset
	const inspect = () => {
		const document = shown?.replayer.iframe.contentDocument
		if (!shown || !document) return

		// The replay runs on its own clock and may drift from the player time: the copy is of the time in the title.
		setPlaying(false)
		shown.replayer.pause(localTime(shown, t))
		inspectHtml(
			document,
			intl.formatMessage(
				{ id: "player.inspectTitle" },
				{ time: formatOffset(offset), url: urlAt(report, tab, t) },
			),
			replayBlobs.current,
		)
	}
	const moreItems: MenuItem[] = [
		...more,
		{
			label: intl.formatMessage({ id: "player.inspect" }),
			hint: intl.formatMessage({ id: "player.inspectHint" }),
			icon: <InspectIcon />,
			onSelect: inspect,
			disabled: !shown,
		},
		...(hasMetrics
			? [
					{
						label: intl.formatMessage({ id: "player.performance" }),
						hint: intl.formatMessage({ id: "player.performanceHint" }),
						checked: showPerformance,
						onToggle: () => setShowPerformance(!showPerformance),
					},
				]
			: []),
	]
	const notOpenYet = shown && t < shown.start

	if (
		range.total === 0 &&
		report.events.every((event) => event.kind !== "dom")
	) {
		return (
			<div className="player-empty">
				<FormattedMessage id="player.noReplay" />
			</div>
		)
	}

	return (
		<div className="player">
			<div className="browser">
				<div className="browser-chrome">
					{tabs.length > 1 && (
						<div
							className="player-tabs"
							role="tablist"
							aria-label={intl.formatMessage({ id: "player.browserTabs" })}
						>
							{tabs
								.map((info, id) => ({ ...info, id }))
								.map((info) => (
									<button
										type="button"
										role="tab"
										aria-selected={info.id === tab}
										aria-label={tabName(report, info.id, intl)}
										key={info.id}
										className={[
											"player-tab",
											info.id === tab && "active",
											info.closed && "closed",
										]
											.filter(Boolean)
											.join(" ")}
										title={
											info.closed
												? intl.formatMessage(
														{ id: "player.closedTab" },
														{ url: info.url },
													)
												: info.url
										}
										onClick={() => onPickTab(info.id)}
									>
										<i className="tab-index">{info.id + 1}</i>
										<span>{info.title || info.url}</span>
									</button>
								))}
						</div>
					)}
					<div
						className="address-bar"
						title={intl.formatMessage({ id: "player.address" })}
					>
						<LockIcon />
						<span className="mono">{urlAt(report, tab, t)}</span>
					</div>
				</div>
				<div className="player-stage">
					<div className="player-replays" ref={container} />
					{shown &&
						hasVideo &&
						createPortal(
							<VideoStage
								segments={tabVideo}
								t={t}
								playing={playing}
								speed={speed}
								width={shown.replayer.iframe.offsetWidth}
								height={shown.replayer.iframe.offsetHeight}
							/>,
							shown.replayer.wrapper,
						)}
					{shown &&
						drawing &&
						createPortal(
							<DrawingLayer
								width={shown.replayer.iframe.offsetWidth}
								height={shown.replayer.iframe.offsetHeight}
								shapes={drawing.shapes}
								{...(drawing.tool && { tool: drawing.tool })}
								{...(drawing.onAdd && { onAdd: drawing.onAdd })}
							/>,
							shown.replayer.wrapper,
						)}
					{shown &&
						outlines.length > 0 &&
						createPortal(
							outlines.map((rect) => (
								<div
									key={`${rect.x}-${rect.y}-${rect.width}-${rect.height}`}
									className="replay-outline"
									style={{
										left: rect.x,
										top: rect.y,
										width: rect.width,
										height: rect.height,
									}}
								/>
							)),
							shown.replayer.wrapper,
						)}
					{showKeys && shown && !notOpenYet && (
						<KeyOverlay report={report} tab={tab} t={t} />
					)}
					{overlay}
					{(!shown || notOpenYet) && (
						<div className="player-overlay">
							{shown ? (
								<FormattedMessage
									id="player.tabOpensAt"
									values={{ time: formatOffset(shown.start - range.start) }}
								/>
							) : (
								<FormattedMessage id="player.tabNoReplay" />
							)}
						</div>
					)}
				</div>
			</div>
			<div className="timeline">
				<div className="player-timeline" ref={timeline}>
					<div className="marker-lane">
						{markers.map((marker) => (
							<button
								type="button"
								key={`${marker.kind}-${marker.t}-${marker.label}`}
								className={`marker marker-${marker.kind}`}
								style={{ left: position(marker.t) }}
								title={`${formatOffset(marker.t - range.start)} · ${marker.label}`}
								aria-label={intl.formatMessage(
									{ id: "player.markerLabel" },
									{
										kind: intl.formatMessage({ id: MARKER_NAMES[marker.kind] }),
										time: formatOffset(marker.t - range.start),
										label: marker.label,
									},
								)}
								onClick={() => moveTo(marker.t - range.start)}
							/>
						))}
					</div>
					<div className="track">
						<div className="track-progress" style={{ width: position(t) }} />
					</div>
					{trim && (
						<TrimHandles
							trim={trim}
							range={range}
							position={position}
							timeline={timeline}
						/>
					)}
					<input
						type="range"
						min={0}
						max={range.total}
						value={offset}
						onChange={(event) => moveTo(Number(event.target.value))}
						aria-label={intl.formatMessage({ id: "player.position" })}
					/>
				</div>
				{showPerformance && (
					<PerformanceLane report={report} tab={tab} range={range} t={t} />
				)}
				<div className="timeline-foot">
					<span>0:00</span>
					<Legend markers={markers} />
					<span>{formatOffset(range.total)}</span>
				</div>
			</div>
			<div className="player-controls">
				<button
					type="button"
					className="btn play-btn"
					onClick={toggle}
					aria-label={intl.formatMessage({
						id: playing ? "player.pause" : "player.play",
					})}
					title={withKey(
						intl,
						playing ? "player.pause" : "player.play",
						intl.formatMessage({ id: "keys.space" }),
					)}
				>
					{playing ? <PauseIcon /> : <PlayIcon />}
				</button>
				<button
					type="button"
					className="icon-btn"
					onClick={() => moveTo(offset - SKIP_MS)}
					aria-label={intl.formatMessage(
						{ id: "player.back" },
						{ seconds: SKIP_MS / 1000 },
					)}
					title={withKey(intl, "player.back", "←")}
				>
					<BackIcon />
				</button>
				<button
					type="button"
					className="icon-btn"
					onClick={() => moveTo(offset + SKIP_MS)}
					aria-label={intl.formatMessage(
						{ id: "player.forward" },
						{ seconds: SKIP_MS / 1000 },
					)}
					title={withKey(intl, "player.forward", "→")}
				>
					<ForwardIcon />
				</button>
				<span className="player-time">
					{formatOffset(offset)}{" "}
					<span className="muted">/ {formatOffset(range.total)}</span>
				</span>
				<span className="spacer" />
				{controls}
				{problems.length > 0 && (
					<span className="segmented problem-nav">
						<button
							type="button"
							className="btn icon-only"
							onClick={() => moveToProblem(-1)}
							aria-label={intl.formatMessage({ id: "player.previousProblem" })}
							title={withKey(intl, "player.previousProblemHint", "Shift+N")}
						>
							<ChevronLeftIcon />
						</button>
						<span
							className="btn problem-count"
							title={intl.formatMessage({ id: "player.problemCountHint" })}
						>
							<FormattedMessage
								id="player.problemCount"
								values={{
									passed: problems.filter((at) => at <= t + 1).length,
									count: problems.length,
								}}
							/>
						</span>
						<button
							type="button"
							className="btn icon-only"
							onClick={() => moveToProblem(1)}
							aria-label={intl.formatMessage({ id: "player.nextProblem" })}
							title={withKey(intl, "player.nextProblemHint", "N")}
						>
							<ChevronRightIcon />
						</button>
					</span>
				)}
				<button
					type="button"
					className={showKeys ? "icon-btn active" : "icon-btn"}
					onClick={() => setShowKeys(!showKeys)}
					aria-label={intl.formatMessage({ id: "player.showKeys" })}
					aria-pressed={showKeys}
					title={intl.formatMessage({
						id: showKeys ? "player.hideKeys" : "player.showKeys",
					})}
				>
					<KeyboardIcon />
				</button>
				<button
					type="button"
					className="btn"
					onClick={changeSpeed}
					aria-label={intl.formatMessage({ id: "player.speed" })}
					title={withKey(intl, "player.speed", "< >")}
				>
					{speed}×
				</button>
				{moreItems.length > 0 && (
					<Menu
						label={intl.formatMessage({ id: "menu.more" })}
						name={intl.formatMessage({ id: "player.moreOptions" })}
						icon={<MoreIcon />}
						up
						items={moreItems}
					/>
				)}
			</div>
			{trim && (
				<div className="trim-bar">
					<span className="trim-label">
						<ScissorsIcon /> <FormattedMessage id="player.trim" />
					</span>
					<span className="trim-summary">
						{formatOffset(trim.from - range.start)} –{" "}
						{formatOffset(trim.to - range.start)} ·{" "}
						{formatOffset(trim.to - trim.from)}
					</span>
					<span className="trim-note">
						<FormattedMessage
							id={
								trim.from > range.start || trim.to < range.start + range.total
									? "player.trimPartNote"
									: "player.trimAllNote"
							}
						/>
					</span>
					<span className="spacer" />
					<span className="segmented">
						<button
							type="button"
							className="btn"
							title={intl.formatMessage({ id: "player.startHereHint" })}
							onClick={() =>
								trim.onChange({
									from: Math.min(t, trim.to - MIN_TRIM_MS),
									to: trim.to,
								})
							}
						>
							<FormattedMessage id="player.startHere" />
						</button>
						<button
							type="button"
							className="btn"
							title={intl.formatMessage({ id: "player.endHereHint" })}
							onClick={() =>
								trim.onChange({
									from: trim.from,
									to: Math.max(t, trim.from + MIN_TRIM_MS),
								})
							}
						>
							<FormattedMessage id="player.endHere" />
						</button>
					</span>
					<button
						type="button"
						className="btn ghost"
						onClick={() =>
							trim.onChange({
								from: range.start,
								to: range.start + range.total,
							})
						}
					>
						<FormattedMessage id="player.keepAll" />
					</button>
				</div>
			)}
		</div>
	)
}

type PlayerKeyAction =
	| "toggle"
	| "back"
	| "forward"
	| "previous-step"
	| "next-step"
	| "previous-problem"
	| "next-problem"
	| "slower"
	| "faster"

/** The player keys; `PLAYER_KEYS` lists them in the help of the viewer. */
function playerKeyAction(event: KeyboardEvent): PlayerKeyAction | undefined {
	const { key, shiftKey } = event
	if (key === " ") return "toggle"
	if (key === "ArrowLeft") return shiftKey ? "previous-step" : "back"
	if (key === "ArrowRight") return shiftKey ? "next-step" : "forward"
	if (key.toLowerCase() === "n")
		return shiftKey ? "previous-problem" : "next-problem"
	if (key === "<") return "slower"
	if (key === ">") return "faster"

	return undefined
}

/** The player keys and what they do, for the help of the viewer. */
export function playerKeys(intl: IntlShape): [string, string][] {
	return [
		[
			intl.formatMessage({ id: "keys.space" }),
			intl.formatMessage({ id: "keys.toggle" }),
		],
		[
			"← →",
			intl.formatMessage({ id: "keys.skip" }, { seconds: SKIP_MS / 1000 }),
		],
		["Shift+← Shift+→", intl.formatMessage({ id: "keys.steps" })],
		["N Shift+N", intl.formatMessage({ id: "keys.problems" })],
		["< >", intl.formatMessage({ id: "keys.speed" })],
	]
}

/** `Play (Space)`: the action of a control and its key. */
function withKey(intl: IntlShape, action: MessageId, key: string) {
	return intl.formatMessage(
		{ id: "app.withKey" },
		{
			action: intl.formatMessage({ id: action }, { seconds: SKIP_MS / 1000 }),
			key,
		},
	)
}

const MARKER_NAMES: Record<Marker["kind"], MessageId> = {
	error: "marker.error",
	signal: "marker.signal",
	action: "marker.action",
	navigation: "marker.navigation",
	tab: "marker.tab",
	comment: "marker.commentKind",
	screenshot: "marker.screenshot",
}

/** The kinds of marks this timeline has, so QA can read the colors. */
function Legend({ markers }: { markers: Marker[] }) {
	const kinds = new Set(markers.map((marker) => marker.kind))
	const shown = (
		["error", "signal", "action", "tab", "comment", "screenshot"] as const
	).filter((kind) => kinds.has(kind))

	return (
		<span className="legend">
			{shown.map((kind) => (
				<span key={kind}>
					<i className={`l-${kind}`} />{" "}
					<FormattedMessage id={MARKER_NAMES[kind]} />
				</span>
			))}
		</span>
	)
}

/** The page address of the tab at time `t`: its last navigation by then, else its first navigation, else its URL at save time. */
function urlAt(report: Report, tab: number, t: number) {
	let url = reportTabs(report)[tab]?.url ?? report.meta.url
	let found = false
	for (const event of report.events) {
		if (event.t > t) break
		if (event.kind === "navigation" && tabOf(event) === tab) {
			url = event.url
			found = true
		}
	}
	if (found) return url

	const first = report.events.find(
		(event) => event.kind === "navigation" && tabOf(event) === tab,
	)

	return first?.kind === "navigation" ? first.url : url
}

/** Start and end handles of the kept part, dragged along the timeline; the parts outside are shaded. */
function TrimHandles({
	trim,
	range,
	position,
	timeline,
}: {
	trim: NonNullable<PlayerProps["trim"]>
	range: { start: number; total: number }
	position: (t: number) => string
	timeline: React.RefObject<HTMLDivElement | null>
}) {
	const intl = useIntl()
	const timeAt = (clientX: number) => {
		const box = timeline.current?.getBoundingClientRect()
		if (!box) return range.start
		const fraction = Math.min(Math.max((clientX - box.left) / box.width, 0), 1)

		return range.start + fraction * range.total
	}
	const drag = (side: "from" | "to") => (down: React.PointerEvent) => {
		down.preventDefault()
		const handle = down.currentTarget as HTMLElement
		handle.setPointerCapture(down.pointerId)
		const move = (event: PointerEvent) => {
			const t = timeAt(event.clientX)
			trim.onChange(
				side === "from"
					? { from: Math.min(t, trim.to - MIN_TRIM_MS), to: trim.to }
					: { from: trim.from, to: Math.max(t, trim.from + MIN_TRIM_MS) },
			)
		}
		const up = () => {
			handle.removeEventListener("pointermove", move)
			handle.removeEventListener("pointerup", up)
		}
		handle.addEventListener("pointermove", move)
		handle.addEventListener("pointerup", up)
	}

	return (
		<>
			<div
				className="trim-shade"
				style={{ left: 0, width: position(trim.from) }}
			/>
			<div
				className="trim-shade"
				style={{ left: position(trim.to), right: 0 }}
			/>
			<div
				className="trim-range"
				style={{
					left: position(trim.from),
					right: `calc(100% - ${position(trim.to)})`,
				}}
			/>
			<button
				type="button"
				className="trim-handle trim-start"
				style={{ left: position(trim.from) }}
				aria-label={intl.formatMessage({ id: "player.trimStart" })}
				title={intl.formatMessage({ id: "player.trimStartHint" })}
				onPointerDown={drag("from")}
			/>
			<button
				type="button"
				className="trim-handle trim-end"
				style={{ left: position(trim.to) }}
				aria-label={intl.formatMessage({ id: "player.trimEnd" })}
				title={intl.formatMessage({ id: "player.trimEndHint" })}
				onPointerDown={drag("to")}
			/>
		</>
	)
}
