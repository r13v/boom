import "../../../viewer/styles.css"
import { StrictMode, useEffect, useMemo, useRef, useState } from "react"
import { createRoot } from "react-dom/client"
import { FormattedMessage, useIntl } from "react-intl"
import { browser } from "wxt/browser"
import { labelOf } from "../../../shared/plugin-data.ts"
import type {
	Attachment,
	CommentTarget,
	DrawingShape,
	Report,
	ReportComment,
} from "../../../shared/report.ts"
import {
	type AttachmentFile,
	mediaOf,
	writeReportArchive,
} from "../../../shared/report-archive.ts"
import { parseReport } from "../../../shared/report-codec.ts"
import { trimReport } from "../../../shared/trim.ts"
import { App } from "../../../viewer/app.tsx"
import type { Instructions } from "../../../viewer/comments/comments-context.tsx"
import { LocaleProvider } from "../../../viewer/i18n/locale.tsx"
import type { Locale } from "../../../viewer/i18n/messages.ts"
import { openErrorText } from "../../../viewer/lib/format.ts"
import { reportRange } from "../../../viewer/lib/timeline.ts"
import {
	RuntimePluginsProvider,
	useRuntimePlugins,
} from "../../../viewer/plugins/runtime-plugins.tsx"
import { LOCALE_KEY } from "../../messages.ts"
import { extensionPluginStore, PLUGIN_FRAME_URL } from "../../plugin-pages.ts"
import { reportFileName } from "../../report/build-report.ts"
import {
	hasOnDeviceModel,
	loadInstructions,
	rewrite,
	saveInstructions,
} from "../../report/instructions.ts"
import {
	type EditorDraft,
	getEditorDraft,
	getEditorFile,
	getEditorReport,
	putEditorDraft,
	putEditorFile,
} from "../../report/report-store.ts"

/** The draft is saved this long after the last change, so a closed or reloaded editor tab keeps the work. */
const AUTOSAVE_MS = 400

type Range = { from: number; to: number }

/**
 * The dashcam editor: the buffer of the armed tabs, opened from the popup or Alt+Shift+X. QA keeps a part of it,
 * comments on moments, events or the whole report with any files, and exports one report file.
 */
function Editor({
	storeKey,
	report,
	draft,
	files,
	media,
}: {
	storeKey: string
	report: Report
	draft: EditorDraft | undefined
	files: Map<string, Blob>
	/** Screenshots of the buffer by media ID. */
	media: Map<string, Blob>
}) {
	const intl = useIntl()
	const full = useMemo(() => reportRange(report), [report])
	const [range, setRange] = useState<Range>(draft?.range ?? full)
	const [comments, setComments] = useState<ReportComment[]>(
		draft?.comments ?? [],
	)
	const [exporting, setExporting] = useState(false)
	const [keepContext, setKeepContext] = useState(true)
	const [instructions, setInstructions] = useState<Instructions>({})
	const [error, setError] = useState<string>()
	const urls = useRef(new Map<string, string>())

	useEffect(() => {
		document.title = intl.formatMessage({ id: "editor.pageTitle" })
	}, [intl])

	useEffect(() => {
		loadInstructions().then(setInstructions, () => {})
	}, [])

	const onSaveInstructions = (next: Instructions) => {
		setInstructions(next)
		saveInstructions(next).catch((reason: unknown) =>
			setError(
				intl.formatMessage(
					{ id: "instructions.notSaved" },
					{ reason: String(reason) },
				),
			),
		)
	}

	useEffect(() => {
		const timer = setTimeout(() => {
			putEditorDraft(storeKey, { range, comments }).catch((reason: unknown) =>
				setError(
					intl.formatMessage(
						{ id: "editor.draftNotSaved" },
						{ reason: String(reason) },
					),
				),
			)
		}, AUTOSAVE_MS)

		return () => clearTimeout(timer)
	}, [storeKey, range, comments, intl])

	const fileUrl = (id: string, file: Blob | undefined) => {
		if (!file) return undefined
		if (!urls.current.has(id)) urls.current.set(id, URL.createObjectURL(file))

		return urls.current.get(id)
	}

	const onAddComment = (
		text: string,
		target: CommentTarget,
		added: File[],
		drawing: DrawingShape[],
	) => {
		const attachments = added.map((file) => {
			const attachment: Attachment = {
				id: crypto.randomUUID(),
				name: file.name,
				mimeType: file.type || "application/octet-stream",
				size: file.size,
			}
			files.set(attachment.id, file)
			putEditorFile(storeKey, "attachments", attachment.id, file).catch(
				(reason: unknown) =>
					setError(
						intl.formatMessage(
							{ id: "editor.fileNotSaved" },
							{ name: file.name, reason: String(reason) },
						),
					),
			)

			return attachment
		})
		setComments((current) => [
			...current,
			{
				id: crypto.randomUUID(),
				createdAt: Date.now(),
				text,
				target,
				attachments,
				...(drawing.length > 0 && { drawing }),
			},
		])
	}

	const { installed, revision } = useRuntimePlugins()

	const onExport = () => {
		setExporting(true)
		setError(undefined)
		const trimmed = trimReport(
			{ ...report, comments },
			range.from,
			range.to,
			keepContext,
		)
		const attached: AttachmentFile[] = (trimmed.comments ?? []).flatMap(
			(comment) =>
				comment.attachments.flatMap((attachment) => {
					const blob = files.get(attachment.id)
					return blob ? [{ attachment, blob }] : []
				}),
		)
		writeReportArchive(
			trimmed,
			attached,
			media,
			new Map(installed.map((file) => [labelOf(file), file.source])),
		)
			.then((file) => {
				const link = document.createElement("a")
				link.href = URL.createObjectURL(file)
				link.download = reportFileName(report.meta.url, Date.now())
				link.click()
				setTimeout(() => URL.revokeObjectURL(link.href), 60_000)
			})
			.catch((reason: unknown) =>
				setError(
					intl.formatMessage(
						{ id: "editor.exportFailed" },
						{ reason: String(reason) },
					),
				),
			)
			.finally(() => setExporting(false))
	}

	return (
		<>
			{error && <p className="warning editor-error">{error}</p>}
			{/* A change of the running plugins changes what every panel reads from them: the report view starts again. */}
			<App
				key={revision}
				report={report}
				comments={comments}
				attachmentUrl={(attachment: Attachment) =>
					fileUrl(attachment.id, files.get(attachment.id))
				}
				mediaUrl={(ref) => fileUrl(ref.id, media.get(ref.id))}
				editor={{
					range,
					onRange: setRange,
					onAddComment,
					onRemoveComment: (id) =>
						setComments((current) =>
							current.filter((comment) => comment.id !== id),
						),
					onExport,
					exporting,
					keepContext,
					onKeepContext: setKeepContext,
					instructions: hasOnDeviceModel()
						? {
								saved: instructions,
								onSave: onSaveInstructions,
								rewrite: (document, english, onDownload) =>
									rewrite(
										instructions[document] ?? "",
										document,
										english,
										intl.locale as Locale,
										onDownload,
									),
							}
						: undefined,
				}}
			/>
		</>
	)
}

async function load(storeKey: string) {
	const json = await getEditorReport(storeKey)
	if (json === undefined) return undefined

	const report = parseReport(json)
	const draft = await getEditorDraft(storeKey)
	const files = new Map<string, Blob>()
	for (const attachment of (draft?.comments ?? []).flatMap(
		(comment) => comment.attachments,
	)) {
		const file = await getEditorFile(
			storeKey,
			"attachments",
			attachment.id,
			attachment.mimeType,
		)
		if (file) files.set(attachment.id, file)
	}
	const media = new Map<string, Blob>()
	for (const ref of mediaOf(report)) {
		const file = await getEditorFile(storeKey, "media", ref.id, ref.mimeType)
		if (file) media.set(ref.id, file)
	}

	return { report, draft, files, media }
}

function LoadError({ error }: { error: unknown }) {
	const intl = useIntl()

	return <p className="warning editor-error">{openErrorText(error, intl)}</p>
}

/** The background writes the bug draft of a report that QA saves without the editor: it reads this choice. */
const shareLocale = (locale: Locale) =>
	void browser.storage.local.set({ [LOCALE_KEY]: locale })

const root = createRoot(document.getElementById("app") as HTMLElement)
const storeKey = location.hash.slice(1)

load(storeKey).then(
	(loaded) =>
		root.render(
			<StrictMode>
				<LocaleProvider onChange={shareLocale}>
					{loaded ? (
						<RuntimePluginsProvider
							store={extensionPluginStore}
							frameUrl={PLUGIN_FRAME_URL}
						>
							<Editor storeKey={storeKey} {...loaded} />
						</RuntimePluginsProvider>
					) : (
						<p className="warning editor-error">
							<FormattedMessage id="editor.notStored" />
						</p>
					)}
				</LocaleProvider>
			</StrictMode>,
		),
	(error: unknown) =>
		root.render(
			<LocaleProvider>
				<LoadError error={error} />
			</LocaleProvider>,
		),
)
