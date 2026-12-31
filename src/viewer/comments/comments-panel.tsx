import {
	type ClipboardEvent,
	type DragEvent,
	Fragment,
	useEffect,
	useRef,
	useState,
} from "react"
import { FormattedMessage, useIntl } from "react-intl"
import type { CommentTarget, ReportComment } from "../../shared/report.ts"
import {
	ArrowToolIcon,
	BoxToolIcon,
	CloseIcon,
	CommentIcon,
	HighlightToolIcon,
	MicIcon,
	PaperclipIcon,
	PenIcon,
	StopIcon,
	TextToolIcon,
	TrashIcon,
} from "../icons.tsx"
import { describeEvent } from "../lib/describe-event.ts"
import { formatBytes, formatOffset } from "../lib/format.ts"
import { splitTimes } from "../lib/moment-link.ts"
import type { PanelProps } from "../panels/panel-props.ts"
import { AttachmentView } from "./attachment-view.tsx"
import { commentTime, useComments } from "./comments-context.tsx"

type Anchor = "time" | "report"

/**
 * QA comments: on the whole report, on a moment of the replay or on one event, each with any files. The editor adds
 * the form on top; the exported report shows the list.
 */
export function CommentsPanel({
	report,
	currentTime,
	onSeek,
	origin,
}: PanelProps) {
	const intl = useIntl()
	const context = useComments()
	const comments = [...(context?.comments ?? [])].sort(
		(a, b) => (commentTime(a) ?? -1) - (commentTime(b) ?? -1),
	)

	return (
		<div className="panel comments">
			{context?.editor && (
				<CommentForm currentTime={currentTime} origin={origin} />
			)}
			{comments.length === 0 && (
				<p className="empty">
					<FormattedMessage
						id={context?.editor ? "comments.emptyEditor" : "comments.empty"}
					/>
				</p>
			)}
			<ul className="comment-list">
				{comments.map((comment) => (
					<li key={comment.id} className="comment">
						<CommentHeader
							comment={comment}
							origin={origin}
							onSeek={onSeek}
							describe={(index) => {
								const event = report.events[index]
								return event
									? describeEvent(event, intl)
									: intl.formatMessage({ id: "comments.anEvent" })
							}}
							onRemove={
								context?.editor
									? () => context.editor?.onRemoveComment(comment.id)
									: undefined
							}
						/>
						{comment.text && (
							<p className="comment-text">
								<CommentText
									text={comment.text}
									onTime={(ms) => onSeek(origin + ms)}
								/>
							</p>
						)}
						{comment.drawing && (
							<button
								type="button"
								className="chip drawing-chip"
								onClick={() => {
									const t = commentTime(comment)
									if (t !== undefined) onSeek(t)
								}}
								title={intl.formatMessage({ id: "comments.showDrawing" })}
							>
								<PenIcon />
								<FormattedMessage
									id="comments.drawingChip"
									values={{ count: comment.drawing.length }}
								/>
							</button>
						)}
						{comment.attachments.length > 0 && (
							<div className="attachments">
								{comment.attachments.map((attachment) => (
									<AttachmentView
										key={attachment.id}
										attachment={attachment}
										onPlay={() => {
											const t = commentTime(comment)
											if (t !== undefined) onSeek(t)
										}}
									/>
								))}
							</div>
						)}
					</li>
				))}
			</ul>
		</div>
	)
}

/** QA writes times as `1:23`; each one moves the player to that moment. */
function CommentText({
	text,
	onTime,
}: {
	text: string
	onTime: (ms: number) => void
}) {
	return splitTimes(text).map((part, index) =>
		typeof part === "string" ? (
			// biome-ignore lint/suspicious/noArrayIndexKey: the parts of one text never reorder.
			<Fragment key={index}>{part}</Fragment>
		) : (
			<button
				type="button"
				// biome-ignore lint/suspicious/noArrayIndexKey: the parts of one text never reorder.
				key={index}
				className="link-btn"
				onClick={() => onTime(part.ms)}
			>
				{part.text}
			</button>
		),
	)
}

function CommentHeader({
	comment,
	origin,
	onSeek,
	describe,
	onRemove,
}: {
	comment: ReportComment
	origin: number
	onSeek: (t: number) => void
	describe: (index: number) => string
	onRemove?: () => void
}) {
	const intl = useIntl()
	const { target } = comment

	return (
		<div className="comment-head">
			<div className="comment-target">
				{target.kind === "report" ? (
					<span>
						<FormattedMessage id="comments.onReport" />
					</span>
				) : (
					<>
						<button
							type="button"
							className="time"
							onClick={() => onSeek(target.t)}
							title={intl.formatMessage({ id: "comments.seekHere" })}
						>
							{formatOffset(target.t - origin)}
						</button>
						{target.kind === "event" ? (
							<span className="mono">{describe(target.index)}</span>
						) : (
							<span>
								<FormattedMessage id="comments.onMoment" />
							</span>
						)}
					</>
				)}
			</div>
			{onRemove && (
				<button
					type="button"
					className="icon-btn ghost"
					onClick={onRemove}
					aria-label={intl.formatMessage({ id: "comments.delete" })}
					title={intl.formatMessage({ id: "comments.delete" })}
				>
					<TrashIcon />
				</button>
			)}
		</div>
	)
}

function CommentForm({
	currentTime,
	origin,
}: {
	currentTime: number
	origin: number
}) {
	const intl = useIntl()
	const context = useComments()
	const [text, setText] = useState("")
	const [files, setFiles] = useState<{ id: string; file: File }[]>([])
	const [anchor, setAnchor] = useState<Anchor>("time")
	const [dragging, setDragging] = useState(false)
	const event = context?.commentEvent ?? null
	const drawing = context?.drawing
	const shapes = drawing?.shapes ?? []
	// Writing is the main path; the drawing tools open on request and stay open while there is a drawing.
	const [drawPicked, setDrawOpen] = useState(false)
	const drawOpen = drawPicked || Boolean(drawing?.tool) || shapes.length > 0
	const voice = useVoiceRecorder((file) =>
		setFiles((current) => [...current, { id: crypto.randomUUID(), file }]),
	)
	const canSubmit =
		text.trim().length > 0 || files.length > 0 || shapes.length > 0
	// A FileList is live: clearing the input empties it, so the files are copied before the state update.
	const addFiles = (added: FileList | File[] | null | undefined) => {
		const picked = [...(added ?? [])].map((file) => ({
			id: crypto.randomUUID(),
			file,
		}))
		setFiles((current) => [...current, ...picked])
	}

	const targetOf = (): CommentTarget => {
		if (event)
			return {
				kind: "event",
				index: context?.report.events.indexOf(event) ?? -1,
				t: event.t,
			}

		return anchor === "time"
			? { kind: "time", t: currentTime }
			: { kind: "report" }
	}

	const submit = () => {
		if (!context?.editor || !canSubmit) return
		// A drawing belongs to the moment where QA drew it, not to the whole report.
		const target =
			shapes.length > 0 && anchor === "report" && !event
				? { kind: "time" as const, t: currentTime }
				: targetOf()
		context.editor.onAddComment(
			text.trim(),
			target,
			files.map((picked) => picked.file),
			shapes,
		)
		setText("")
		setFiles([])
		setDrawOpen(false)
		drawing?.clear()
		context.clearCommentEvent()
	}

	return (
		<form
			className={dragging ? "comment-form dragging" : "comment-form"}
			onSubmit={(formEvent) => {
				formEvent.preventDefault()
				submit()
			}}
			onDragOver={(dragEvent) => {
				dragEvent.preventDefault()
				setDragging(true)
			}}
			onDragLeave={() => setDragging(false)}
			onDrop={(dragEvent: DragEvent) => {
				dragEvent.preventDefault()
				setDragging(false)
				addFiles(dragEvent.dataTransfer.files)
			}}
			onPaste={(pasteEvent: ClipboardEvent) =>
				addFiles(pasteEvent.clipboardData.files)
			}
		>
			<div className="comment-anchor">
				{event ? (
					<span className="target-chip">
						<CommentIcon size={14} />
						<span className="mono">{describeEvent(event, intl)}</span>
						<span>
							<FormattedMessage
								id="comments.atTime"
								values={{ time: formatOffset(event.t - origin) }}
							/>
						</span>
						<button
							type="button"
							className="icon-btn"
							onClick={() => context?.clearCommentEvent()}
							aria-label={intl.formatMessage({ id: "comments.unlink" })}
							title={intl.formatMessage({ id: "comments.unlinkHint" })}
						>
							<CloseIcon />
						</button>
					</span>
				) : (
					<fieldset
						className="segmented"
						aria-label={intl.formatMessage({ id: "comments.commentOn" })}
					>
						<button
							type="button"
							aria-pressed={anchor === "time"}
							className={anchor === "time" ? "btn active" : "btn"}
							onClick={() => setAnchor("time")}
						>
							<FormattedMessage
								id="comments.atMoment"
								values={{ time: formatOffset(currentTime - origin) }}
							/>
						</button>
						<button
							type="button"
							aria-pressed={anchor === "report"}
							className={anchor === "report" ? "btn active" : "btn"}
							onClick={() => setAnchor("report")}
						>
							<FormattedMessage id="comments.wholeReport" />
						</button>
					</fieldset>
				)}
				<span className="spacer" />
			</div>
			<textarea
				aria-label={intl.formatMessage({ id: "comments.comment" })}
				placeholder={intl.formatMessage({ id: "comments.placeholder" })}
				value={text}
				onChange={(change) => setText(change.target.value)}
				onKeyDown={(key) => {
					if (key.key === "Enter" && (key.metaKey || key.ctrlKey)) submit()
				}}
			/>
			{files.length > 0 && (
				<div className="picked-files">
					{files.map(({ id, file }) => (
						<span key={id} className="picked-file">
							<PaperclipIcon />
							{file.name}
							<span className="muted">{formatBytes(file.size, intl)}</span>
							<button
								type="button"
								aria-label={intl.formatMessage(
									{ id: "comments.removeFile" },
									{ name: file.name },
								)}
								onClick={() =>
									setFiles((current) =>
										current.filter((picked) => picked.id !== id),
									)
								}
							>
								<CloseIcon />
							</button>
						</span>
					))}
				</div>
			)}
			{drawing?.tool && (
				<p className="hint">
					<FormattedMessage id="comments.drawHint" />
				</p>
			)}
			<div className="comment-actions">
				<label
					className="btn file-pick"
					title={intl.formatMessage({ id: "comments.attachHint" })}
				>
					<PaperclipIcon />
					<FormattedMessage id="comments.attach" />
					<input
						type="file"
						multiple
						onChange={(change) => {
							addFiles(change.target.files)
							change.target.value = ""
						}}
					/>
				</label>
				{voice.supported && (
					<button
						type="button"
						className={voice.recording ? "btn recording" : "btn"}
						onClick={voice.recording ? voice.stop : voice.start}
						title={intl.formatMessage({ id: "comments.voiceHint" })}
					>
						{voice.recording ? <StopIcon /> : <MicIcon />}
						<FormattedMessage
							id={voice.recording ? "comments.voiceStop" : "comments.voice"}
						/>
					</button>
				)}
				{drawing &&
					(drawOpen ? (
						<div className="draw-tools">
							<fieldset
								className="segmented"
								aria-label={intl.formatMessage({ id: "comments.drawTools" })}
							>
								{DRAW_TOOLS.map(({ tool, label, icon: ToolIcon }) => (
									<button
										type="button"
										key={tool}
										aria-pressed={drawing.tool === tool}
										aria-label={intl.formatMessage({ id: label })}
										className={
											drawing.tool === tool
												? "btn icon-only active"
												: "btn icon-only"
										}
										onClick={() =>
											drawing.setTool(drawing.tool === tool ? undefined : tool)
										}
										title={intl.formatMessage(
											{ id: "comments.toolHint" },
											{ tool: intl.formatMessage({ id: label }) },
										)}
									>
										<ToolIcon />
									</button>
								))}
							</fieldset>
							{shapes.length > 0 && (
								<button
									type="button"
									className="btn ghost"
									onClick={drawing.clear}
									title={intl.formatMessage({ id: "comments.clearHint" })}
								>
									<FormattedMessage
										id="comments.clear"
										values={{ count: shapes.length }}
									/>
								</button>
							)}
						</div>
					) : (
						<button
							type="button"
							className="btn"
							onClick={() => setDrawOpen(true)}
							title={intl.formatMessage({ id: "comments.drawHintButton" })}
						>
							<PenIcon />
							<FormattedMessage id="comments.draw" />
						</button>
					))}
				<span className="spacer" />
				<button type="submit" className="btn primary" disabled={!canSubmit}>
					<FormattedMessage id="comments.add" /> <kbd>⌘↵</kbd>
				</button>
			</div>
			{voice.error && <p className="warning hint">{voice.error}</p>}
		</form>
	)
}

const DRAW_TOOLS = [
	{ tool: "arrow", label: "comments.tool.arrow", icon: ArrowToolIcon },
	{ tool: "rect", label: "comments.tool.box", icon: BoxToolIcon },
	{
		tool: "highlight",
		label: "comments.tool.highlight",
		icon: HighlightToolIcon,
	},
	{ tool: "text", label: "comments.tool.text", icon: TextToolIcon },
] as const

/**
 * A voice note from the microphone (Opus in WebM). The editor is an extension page, so Chrome asks for the
 * microphone once for the extension; the audio stays in the report file.
 */
function useVoiceRecorder(onFile: (file: File) => void) {
	const intl = useIntl()
	const [recording, setRecording] = useState(false)
	const [error, setError] = useState<string>()
	const recorder = useRef<MediaRecorder | null>(null)
	const supported =
		typeof MediaRecorder !== "undefined" &&
		Boolean(navigator.mediaDevices?.getUserMedia)

	useEffect(() => () => recorder.current?.stop(), [])

	const start = () => {
		setError(undefined)
		navigator.mediaDevices
			.getUserMedia({ audio: true })
			.then((stream) => {
				const chunks: Blob[] = []
				const media = new MediaRecorder(stream)
				media.ondataavailable = (data) => chunks.push(data.data)
				media.onstop = () => {
					for (const track of stream.getTracks()) track.stop()
					const stamp = new Date()
						.toISOString()
						.slice(11, 19)
						.replaceAll(":", "")
					onFile(
						new File(chunks, `voice-${stamp}.webm`, {
							type: media.mimeType || "audio/webm",
						}),
					)
					setRecording(false)
				}
				recorder.current = media
				media.start()
				setRecording(true)
			})
			.catch((reason: unknown) =>
				setError(
					intl.formatMessage(
						{ id: "comments.noMicrophone" },
						{ reason: String(reason) },
					),
				),
			)
	}

	const stop = () => {
		recorder.current?.stop()
		recorder.current = null
	}

	return { supported, recording, error, start, stop }
}
