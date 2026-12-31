import {
	Fragment,
	useCallback,
	useEffect,
	useEffectEvent,
	useMemo,
	useRef,
	useState,
} from "react"
import { FormattedMessage, type IntlShape, useIntl } from "react-intl"
import { buildBugDraft } from "../shared/bug-draft.ts"
import { environmentFacts } from "../shared/environment.ts"
import {
	type Attachment,
	type DrawingShape,
	isFailedRequest,
	type MediaRef,
	type Report,
	type ReportComment,
	type ReportEvent,
	type ScreenshotEvent,
} from "../shared/report.ts"
import { readReportFile } from "../shared/report-archive.ts"
import { activeTabAt, tabOf } from "../shared/tabs.ts"
import {
	CommentsContext,
	commentCounts,
	commentTime,
	type EditorControls,
} from "./comments/comments-context.tsx"
import { CommentsPanel } from "./comments/comments-panel.tsx"
import { LocaleSwitch } from "./i18n/locale.tsx"
import type { MessageId } from "./i18n/messages.ts"
import {
	BoomMark,
	CollapseIcon,
	CompareIcon,
	CopyIcon,
	ExpandIcon,
	ExportIcon,
	KeyboardIcon,
	LinkIcon,
	MoreIcon,
	ScreenshotIcon,
	SparklesIcon,
} from "./icons.tsx"
import { englishIntl, InstructionsDialog, useRewrite } from "./instructions.tsx"
import { shapesAt } from "./lib/drawings.ts"
import { copyText, formatOffset, openErrorText } from "./lib/format.ts"
import { type Marker, markersOf } from "./lib/markers.ts"
import { type Moment, momentUrl } from "./lib/moment-link.ts"
import { reportRange } from "./lib/timeline.ts"
import { Menu } from "./menu.tsx"
import { ActionsPanel } from "./panels/actions-panel.tsx"
import { ConsolePanel } from "./panels/console-panel.tsx"
import { DiffPanel } from "./panels/diff-panel.tsx"
import { EnvironmentPanel } from "./panels/environment-panel.tsx"
import { InfoPanel } from "./panels/info-panel.tsx"
import { NetworkPanel } from "./panels/network-panel.tsx"
import type { PanelProps } from "./panels/panel-props.ts"
import { StatePanel } from "./panels/state-panel.tsx"
import { Player, type PlayerDrawing, playerKeys } from "./player.tsx"
import { PluginTabPanel } from "./plugins/plugin-tab.tsx"
import { useRuntimePlugins } from "./plugins/runtime-plugins.tsx"
import { ScreenshotOverlay } from "./screenshot-overlay.tsx"
import { SearchBox } from "./search-box.tsx"
import { TooltipLayer } from "./tooltip-layer.tsx"
import type { VideoSegmentView } from "./video-stage.tsx"

const TABS = {
	Info: InfoPanel,
	Comments: CommentsPanel,
	Console: ConsolePanel,
	Network: NetworkPanel,
	Actions: ActionsPanel,
	State: StatePanel,
	Environment: EnvironmentPanel,
	Diff: DiffPanel,
} satisfies Record<string, (props: PanelProps) => React.ReactNode>

type TabName = keyof typeof TABS
/** The tab of a runtime plugin, by the plugin name. */
type PluginTabName = `plugin:${string}`

/** Shift+letter opens an inspector tab. */
const PANEL_KEYS: Partial<Record<string, TabName>> = {
	C: "Console",
	W: "Network",
	A: "Actions",
	S: "State",
	E: "Environment",
	I: "Info",
}

type AppProps = {
	report: Report
	/** The editor passes its comments; the viewer reads them from the report. */
	comments?: ReportComment[]
	attachmentUrl: (attachment: Attachment) => string | undefined
	mediaUrl: (media: MediaRef) => string | undefined
	/** The name of the opened report file, for the bug draft. */
	fileName?: string
	/** The moment of the viewer URL; a new object on every change of the hash. */
	moment?: Moment | undefined
	editor?: EditorControls
}

export function App({
	report,
	comments,
	attachmentUrl,
	mediaUrl,
	fileName,
	moment,
	editor,
}: AppProps) {
	const intl = useIntl()
	const allComments = comments ?? report.comments ?? []
	const runtimePlugins = useRuntimePlugins()
	const pluginTabs = runtimePlugins.frames.flatMap(({ source, plugins }) =>
		plugins.flatMap(({ data }) => (data.tab ? [{ source, data }] : [])),
	)
	const [panel, choosePanel] = useState<TabName | PluginTabName>(
		allComments.length > 0 && !editor ? "Comments" : "Console",
	)
	// The expanded player takes the width of the inspector; the hidden inspector keeps its state.
	const [expanded, setExpanded] = useState(false)
	// Every way to open a tab shows the inspector again.
	const setPanel = (name: TabName | PluginTabName) => {
		choosePanel(name)
		setExpanded(false)
	}
	const [currentTime, setCurrentTime] = useState(report.meta.startedAt)
	const [seek, setSeek] = useState<{ t: number } | null>(null)
	const [commentEvent, setCommentEvent] = useState<ReportEvent | null>(null)
	// A tab that QA picked in the tab strip stays on the stage until the recording switches tabs.
	const [picked, setPicked] = useState<{ tab: number; over: number } | null>(
		null,
	)
	const activeTab = activeTabAt(report, currentTime)
	const tab = picked?.over === activeTab ? picked.tab : activeTab
	const [draftCopied, setDraftCopied] = useState(false)
	// The event that a search result opened; the panel of its tab selects it.
	const [focus, setFocus] = useState<ReportEvent | null>(null)
	const [compare, setCompare] = useState<Report | null>(null)
	const [drawTool, setDrawTool] = useState<DrawingShape["tool"]>()
	const [drawShapes, setDrawShapes] = useState<DrawingShape[]>([])
	const drawing = playerDrawing(
		allComments,
		currentTime,
		editor && (drawTool || drawShapes.length > 0)
			? {
					shapes: drawShapes,
					tool: drawTool,
					onAdd: (shape) => setDrawShapes((current) => [...current, shape]),
				}
			: undefined,
	)
	const [compareError, setCompareError] = useState<string>()
	const [openShot, setOpenShot] = useState<ScreenshotEvent | null>(null)
	const videos = useMemo(
		() => videoSegments(report, mediaUrl),
		[report, mediaUrl],
	)
	const nearShot = screenshotNear(report, tab, currentTime)
	const openShotUrl = openShot ? mediaUrl(openShot.media) : undefined
	// A short confirmation of an action whose button closed with its menu.
	const [notice, setNotice] = useState<string>()

	useEffect(() => {
		if (!notice) return

		const timer = setTimeout(() => setNotice(undefined), NOTICE_MS)

		return () => clearTimeout(timer)
	}, [notice])
	const [keysShown, setKeysShown] = useState(false)
	const instructions = editor?.instructions
	const [instructionsShown, setInstructionsShown] = useState(false)
	const rewriter = useRewrite(instructions)
	const [highlight, setHighlight] = useState<{
		tab: number
		nodes: number[]
	} | null>(null)

	useEffect(() => {
		if (!highlight) return

		const timer = setTimeout(() => setHighlight(null), HIGHLIGHT_MS)

		return () => clearTimeout(timer)
	}, [highlight])
	const compareInput = useRef<HTMLInputElement>(null)
	const markers = useMemo(
		() => [...markersOf(report, intl), ...commentMarkers(allComments, intl)],
		[report, allComments, intl],
	)
	const onSeek = useCallback((t: number) => setSeek({ t }), [])
	const errorTabs = useMemo(() => tabsWithErrors(report), [report])
	const full = useMemo(() => reportRange(report), [report])
	const origin = full.from
	// The export cuts the report to the editor range; the button names that part so QA sees what goes into the file.
	const exportedPart =
		editor && (editor.range.from > full.from || editor.range.to < full.to)
			? {
					from: formatOffset(editor.range.from - origin),
					to: formatOffset(editor.range.to - origin),
				}
			: undefined
	const counts = useMemo(
		() => commentCounts(report, allComments),
		[report, allComments],
	)
	const pluginTab = pluginTabs.find(
		(frame) => panel === `plugin:${frame.data.name}`,
	)
	// The tab of a plugin that stopped running has no panel.
	const Panel = pluginTab ? undefined : TABS[panel as TabName]
	const panels = (Object.keys(TABS) as TabName[]).filter(
		(name) =>
			(name !== "Comments" || editor || allComments.length > 0) &&
			(name !== "Diff" || compare),
	)

	const openMoment = useEffectEvent((link: Moment) => {
		onSeek(origin + link.t * 1000)
		const event =
			link.event === undefined ? undefined : report.events[link.event]
		// Only the Network tab selects a row by an event; links to other events keep the time.
		if (event) openEvent(event)
	})

	const openEvent = (event: ReportEvent) => {
		if (event.kind !== "network") return

		setFocus(event)
		setPanel("Network")
	}

	useEffect(() => {
		if (moment) openMoment(moment)
	}, [moment])

	const onKey = useEffectEvent((event: KeyboardEvent) => {
		const typing =
			event.target instanceof HTMLElement &&
			event.target.closest("input,textarea,select,[contenteditable]")
		if (typing || event.metaKey || event.ctrlKey || event.altKey) return

		if (event.key === "?") setKeysShown(true)
		if (event.key === "f") setExpanded((current) => !current)
		const keyPanel = event.shiftKey ? PANEL_KEYS[event.key] : undefined
		if (keyPanel) setPanel(keyPanel)
	})

	useEffect(() => {
		window.addEventListener("keydown", onKey)

		return () => window.removeEventListener("keydown", onKey)
	}, [])

	/** A link to the viewer on the Pages site at the player time; the reader opens the same report file there. */
	const copyMomentLink = () => {
		const offset = currentTime - origin
		const text = intl.formatMessage(
			{ id: "app.momentLinkText" },
			{
				time: formatOffset(offset),
				file: fileName ?? intl.formatMessage({ id: "app.theReport" }),
				url: momentUrl(offset),
			},
		)
		copyText(text)
			.then(() => setNotice(intl.formatMessage({ id: "app.momentLinkCopied" })))
			.catch(() => {})
	}

	const chooseCompare = (file: File | undefined) => {
		if (!file) return

		readReportFile(file).then(
			({ report: other }) => {
				setCompare(other)
				setCompareError(undefined)
				setPanel("Diff")
			},
			(reason: unknown) => setCompareError(openErrorText(reason, intl)),
		)
	}

	const bugDraft = async (language: IntlShape) =>
		buildBugDraft(
			{ ...report, comments: allComments },
			fileName ?? intl.formatMessage({ id: "app.unnamedReport" }),
			language,
			await environmentFacts(report, { locale: language.locale }),
		)

	const copyDraft = () => {
		bugDraft(intl)
			.then(copyText)
			.then(() => setDraftCopied(true))
			.catch(() => {})
	}

	const copyInstructedDraft = async () => {
		const text = await rewriter.run("bugDraft", await bugDraft(englishIntl))
		if (text === undefined) return

		await copyText(text)
		setNotice(intl.formatMessage({ id: "instructions.draftCopied" }))
	}

	return (
		<CommentsContext.Provider
			value={{
				report,
				comments: allComments,
				attachmentUrl,
				countFor: (item) => counts.get(item as ReportEvent) ?? 0,
				commentEvent,
				clearCommentEvent: () => setCommentEvent(null),
				...(editor && {
					editor,
					drawing: {
						tool: drawTool,
						shapes: drawShapes,
						setTool: setDrawTool,
						clear: () => {
							setDrawShapes([])
							setDrawTool(undefined)
						},
					},
					startComment: (event: ReportEvent) => {
						setCommentEvent(event)
						setPanel("Comments")
					},
				}),
			}}
		>
			<div className="app">
				<header className="header">
					<span className="brand">
						<BoomMark />
					</span>
					<div className="title">
						<strong>{report.meta.title || report.meta.url}</strong>
						<span className="title-meta">
							{metaLine(report, Boolean(editor), intl).map((part, index) => (
								<Fragment key={part}>
									{index > 0 && <span className="sep">·</span>}
									<span>{part}</span>
								</Fragment>
							))}
						</span>
					</div>
					{editor && (
						<span
							className="mode-pill"
							title={intl.formatMessage({ id: "app.editorHint" })}
						>
							<FormattedMessage id="app.editor" />
						</span>
					)}
					<SearchBox
						report={report}
						origin={origin}
						onOpen={({ t, source, event }) => {
							onSeek(t)
							setFocus(event ?? null)
							if (source !== "Page text") setPanel(source)
						}}
					/>
					<div className="header-actions">
						<input
							ref={compareInput}
							type="file"
							accept=".zip"
							hidden
							aria-label={intl.formatMessage({ id: "app.compareInput" })}
							onChange={(event) => {
								chooseCompare(event.target.files?.[0])
								event.target.value = ""
							}}
						/>
						<Menu
							label={intl.formatMessage({ id: "menu.more" })}
							name={intl.formatMessage({ id: "app.moreActions" })}
							icon={<MoreIcon />}
							items={[
								{
									label: intl.formatMessage({
										id: compare ? "app.compareAnother" : "app.compare",
									}),
									hint: intl.formatMessage({ id: "app.compareHint" }),
									icon: <CompareIcon />,
									onSelect: () => compareInput.current?.click(),
								},
								{
									label: intl.formatMessage({ id: "keys.title" }),
									hint: intl.formatMessage({ id: "app.keysHint" }),
									icon: <KeyboardIcon />,
									onSelect: () => setKeysShown(true),
								},
								{
									label: intl.formatMessage({ id: "plugins.title" }),
									hint: intl.formatMessage({ id: "plugins.menuHint" }),
									icon: <SparklesIcon />,
									onSelect: runtimePlugins.showManager,
								},
								...(instructions?.saved.bugDraft
									? [
											{
												label: intl.formatMessage({
													id: "instructions.copyDraft",
												}),
												hint: intl.formatMessage({
													id: "instructions.copyDraftHint",
												}),
												icon: <SparklesIcon />,
												onSelect: () => void copyInstructedDraft(),
											},
										]
									: []),
								...(instructions
									? [
											{
												label: intl.formatMessage({ id: "instructions.title" }),
												hint: intl.formatMessage({
													id: "instructions.menuHint",
												}),
												icon: <SparklesIcon />,
												onSelect: () => setInstructionsShown(true),
											},
										]
									: []),
							]}
						/>
						<button
							type="button"
							className={editor ? "btn" : "btn primary"}
							onClick={copyDraft}
							title={intl.formatMessage({ id: "app.copyDraftHint" })}
						>
							<CopyIcon />
							<span className="btn-label">
								<FormattedMessage
									id={draftCopied ? "app.draftCopied" : "app.copyDraft"}
								/>
							</span>
						</button>
						{editor && exportedPart && (
							<label
								className="keep-context"
								title={intl.formatMessage({ id: "app.keepContextHint" })}
							>
								<input
									type="checkbox"
									checked={editor.keepContext}
									onChange={(event) =>
										editor.onKeepContext(event.target.checked)
									}
								/>{" "}
								<FormattedMessage id="app.keepContext" />
							</label>
						)}
						{editor && (
							<button
								type="button"
								className="btn primary"
								onClick={editor.onExport}
								disabled={editor.exporting}
								title={intl.formatMessage({ id: "app.exportHint" })}
							>
								<ExportIcon />
								<FormattedMessage
									id={exportLabel(editor.exporting, exportedPart)}
									values={exportedPart}
								/>
							</button>
						)}
						<LocaleSwitch />
					</div>
				</header>
				{compareError && (
					<p className="warning editor-error" role="alert">
						<FormattedMessage
							id="app.compareFailed"
							values={{ reason: compareError }}
						/>
					</p>
				)}
				<TooltipLayer />
				{keysShown && <KeyboardHelp onClose={() => setKeysShown(false)} />}
				{instructions && instructionsShown && (
					<InstructionsDialog
						controls={instructions}
						onClose={() => setInstructionsShown(false)}
					/>
				)}
				{(rewriter.status ?? notice) && (
					<p className="toast" role="status">
						{rewriter.status ?? notice}
					</p>
				)}
				<main className={expanded ? "layout expanded" : "layout"}>
					<section className="stage">
						<Player
							report={report}
							markers={markers}
							seek={seek}
							onTime={setCurrentTime}
							tab={tab}
							drawing={drawing}
							highlight={highlight}
							videos={videos}
							more={
								editor
									? []
									: [
											{
												label: intl.formatMessage({ id: "app.copyMomentLink" }),
												hint: intl.formatMessage({
													id: "app.copyMomentLinkHint",
												}),
												icon: <LinkIcon />,
												onSelect: copyMomentLink,
											},
										]
							}
							overlay={
								openShot &&
								openShotUrl && (
									<ScreenshotOverlay
										screenshot={openShot}
										url={openShotUrl}
										offset={openShot.t - origin}
										shapes={shapesAt(allComments, openShot.t)}
										onClose={() => setOpenShot(null)}
									/>
								)
							}
							controls={
								<>
									{nearShot && !openShot && mediaUrl(nearShot.media) && (
										<button
											type="button"
											className="btn"
											onClick={() => setOpenShot(nearShot)}
											title={intl.formatMessage({ id: "app.screenshotHint" })}
										>
											<ScreenshotIcon />
											<FormattedMessage id="app.screenshot" />
										</button>
									)}
									<button
										type="button"
										className="icon-btn"
										onClick={() => setExpanded((current) => !current)}
										aria-label={intl.formatMessage({
											id: expanded ? "app.showInspector" : "app.expandPlayer",
										})}
										title={intl.formatMessage(
											{ id: "app.withKey" },
											{
												action: intl.formatMessage({
													id: expanded
														? "app.showInspector"
														: "app.expandPlayer",
												}),
												key: "F",
											},
										)}
									>
										{expanded ? <CollapseIcon /> : <ExpandIcon />}
									</button>
								</>
							}
							onPickTab={(index) => setPicked({ tab: index, over: activeTab })}
							{...(editor && {
								trim: { ...editor.range, onChange: editor.onRange },
							})}
						/>
					</section>
					<section className="devtools">
						<nav className="tabs">
							{panels.map((name) => (
								<button
									type="button"
									key={name}
									className={name === panel ? "tab active" : "tab"}
									onClick={() => setPanel(name)}
								>
									<FormattedMessage id={TAB_TITLES[name]} />
									{name === "Comments" && allComments.length > 0 && (
										<span className="count notes">{allComments.length}</span>
									)}
									{(errorTabs.get(name) ?? 0) > 0 && (
										<span
											className="count error"
											title={intl.formatMessage(
												{ id: "app.errorCount" },
												{ count: errorTabs.get(name) },
											)}
										>
											{errorTabs.get(name)}
										</span>
									)}
								</button>
							))}
							{pluginTabs.map(({ data }) => (
								<button
									type="button"
									key={data.name}
									className={
										panel === `plugin:${data.name}` ? "tab active" : "tab"
									}
									onClick={() => setPanel(`plugin:${data.name}`)}
								>
									{data.tab}
								</button>
							))}
						</nav>
						{pluginTab && (
							<PluginTabPanel
								key={`${pluginTab.source} ${pluginTab.data.name}`}
								source={pluginTab.source}
								name={pluginTab.data.name}
								report={report}
								tab={tab}
								currentTime={currentTime}
							/>
						)}
						{Panel && (
							<Panel
								report={report}
								tab={tab}
								currentTime={currentTime}
								onSeek={onSeek}
								origin={origin}
								focus={focus}
								onHighlight={(target) => {
									setPicked({ tab: target.tab, over: activeTab })
									setHighlight(target)
								}}
								onOpenEvent={openEvent}
								mediaUrl={mediaUrl}
								onOpenScreenshot={(screenshot) => {
									onSeek(screenshot.t)
									setOpenShot(screenshot)
								}}
								compare={compare}
								onCloseCompare={() => {
									setCompare(null)
									setPanel("Info")
								}}
							/>
						)}
					</section>
				</main>
			</div>
		</CommentsContext.Provider>
	)
}

const TAB_TITLES: Record<TabName, MessageId> = {
	Info: "tab.info",
	Comments: "tab.comments",
	Console: "tab.console",
	Network: "tab.network",
	Actions: "tab.actions",
	State: "tab.state",
	Environment: "tab.environment",
	Diff: "tab.diff",
}

function viewerKeys(intl: IntlShape): [string, string][] {
	const panelKeys = Object.entries(PANEL_KEYS).map(
		([key, name = "Info"]): [string, string] => [
			`Shift+${key}`,
			intl.formatMessage(
				{ id: "keys.panel" },
				{ tab: intl.formatMessage({ id: TAB_TITLES[name] }) },
			),
		],
	)

	return [
		...playerKeys(intl),
		...panelKeys,
		["F", intl.formatMessage({ id: "keys.expand" })],
		["/ ⌘K", intl.formatMessage({ id: "keys.search" })],
		["?", intl.formatMessage({ id: "keys.help" })],
	]
}

/** A modal `dialog`: Escape and the close button close it. */
function KeyboardHelp({ onClose }: { onClose: () => void }) {
	const intl = useIntl()
	const dialog = useRef<HTMLDialogElement>(null)
	useEffect(() => dialog.current?.showModal(), [])

	return (
		<dialog
			ref={dialog}
			className="keys-help"
			aria-label={intl.formatMessage({ id: "keys.title" })}
			onClose={onClose}
		>
			<h2>
				<FormattedMessage id="keys.title" />
			</h2>
			<dl>
				{viewerKeys(intl).map(([key, action]) => (
					<Fragment key={key}>
						<dt>
							<kbd>{key}</kbd>
						</dt>
						<dd>{action}</dd>
					</Fragment>
				))}
			</dl>
			<form method="dialog">
				<button type="submit" className="btn">
					<FormattedMessage id="app.close" />
				</button>
			</form>
		</dialog>
	)
}

/** Video segments of the report by tab, with playable URLs; a segment without its file stays out. */
function videoSegments(
	report: Report,
	mediaUrl: (media: MediaRef) => string | undefined,
) {
	const byTab = new Map<number, VideoSegmentView[]>()
	for (const event of report.events) {
		const url = event.kind === "video" ? mediaUrl(event.media) : undefined
		if (event.kind !== "video" || !url) continue

		const tab = tabOf(event)
		byTab.set(tab, [
			...(byTab.get(tab) ?? []),
			{ t: event.t, duration: event.duration, url },
		])
	}

	return byTab
}

/** The player offers a screenshot this long after it was taken. */
const SCREENSHOT_NEAR_MS = 5000

/** The latest screenshot of the tab on the stage shortly before the player time. */
function screenshotNear(report: Report, tab: number, t: number) {
	return report.events.findLast(
		(event): event is ScreenshotEvent =>
			event.kind === "screenshot" &&
			tabOf(event) === tab &&
			event.t <= t &&
			t - event.t <= SCREENSHOT_NEAR_MS,
	)
}

/** How long a confirmation stays on the screen. */
const NOTICE_MS = 2500

/** How long the outline of a web vital element stays over the replay. */
const HIGHLIGHT_MS = 4000

/**
 * The shapes over the replay: the drawing in progress in the editor, else the drawings of comments whose moment the
 * player has just passed.
 */
function playerDrawing(
	comments: ReportComment[],
	currentTime: number,
	draft: PlayerDrawing | undefined,
): PlayerDrawing | undefined {
	if (draft) return draft

	const shapes = shapesAt(comments, currentTime)

	return shapes.length ? { shapes } : undefined
}

function commentMarkers(comments: ReportComment[], intl: IntlShape): Marker[] {
	return comments.flatMap((comment) => {
		const t = commentTime(comment)
		const label = comment.text || intl.formatMessage({ id: "marker.comment" })

		return t === undefined ? [] : [{ t, kind: "comment" as const, label }]
	})
}

/** Errors per inspector tab: console errors, failed requests, plugin failures. */
function tabsWithErrors(report: Report) {
	const counts = new Map<TabName, number>()
	const add = (name: TabName) => counts.set(name, (counts.get(name) ?? 0) + 1)
	for (const event of report.events) {
		if (event.kind === "console" && event.level === "error") add("Console")
		if (event.kind === "network" && isFailedRequest(event)) add("Network")
		if (event.kind === "plugin-error") add("Info")
	}

	return counts
}

const MODE_NAMES: Record<Report["meta"]["mode"], MessageId> = {
	"instant-replay": "app.mode.instantReplay",
	recording: "app.mode.recording",
}

/** Host, tabs, mode and save time under the title: what this report is at a glance. */
/** `18 Oct, 17:23`: the year of a fresh report adds nothing. */
const SAVED_FORMAT: Intl.DateTimeFormatOptions = {
	day: "numeric",
	month: "short",
	hour: "2-digit",
	minute: "2-digit",
}

function exportLabel(exporting: boolean, part: object | undefined): MessageId {
	if (exporting) return "app.exporting"

	return part ? "app.exportPart" : "app.export"
}

function metaLine(report: Report, editing: boolean, intl: IntlShape) {
	const { meta } = report
	const host = URL.canParse(meta.url) ? new URL(meta.url).host : meta.url
	const range = reportRange(report)
	const length = Math.max(Math.round((range.to - range.from) / 1000), 0)

	return [
		host,
		report.tabs &&
			intl.formatMessage({ id: "app.tabCount" }, { count: report.tabs.length }),
		intl.formatMessage({
			id: editing ? "app.notExported" : MODE_NAMES[meta.mode],
		}),
		meta.mockedFrom &&
			intl.formatMessage({ id: "app.mockedFrom" }, { file: meta.mockedFrom }),
		`${Math.floor(length / 60)}:${String(length % 60).padStart(2, "0")}`,
		!editing &&
			intl.formatMessage(
				{ id: "app.saved" },
				{ date: intl.formatDate(meta.createdAt, SAVED_FORMAT) },
			),
	].filter((part): part is string => Boolean(part))
}
