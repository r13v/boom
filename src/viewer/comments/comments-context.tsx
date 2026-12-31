import { createContext, useContext } from "react"
import type {
	Attachment,
	CommentTarget,
	DrawingShape,
	Report,
	ReportComment,
	ReportEvent,
} from "../../shared/report.ts"

/** What the editor adds to the viewer: the kept range, the comment form and the export. */
export type EditorControls = {
	range: { from: number; to: number }
	onRange: (range: { from: number; to: number }) => void
	onAddComment: (
		text: string,
		target: CommentTarget,
		files: File[],
		drawing: DrawingShape[],
	) => void
	onRemoveComment: (id: string) => void
	onExport: () => void
	exporting: boolean
	keepContext: boolean
	onKeepContext: (keep: boolean) => void
	/** Absent where Chrome has no Prompt API, such as on the viewer site. */
	instructions?: InstructionControls
}

export type InstructedDocument = "bugDraft" | "testCase" | "businessCase"

export type Instructions = Partial<Record<InstructedDocument, string>>

export type InstructionControls = {
	saved: Instructions
	onSave: (instructions: Instructions) => void
	/**
	 * Rewrites the English text of a document by its instruction, in the language of the editor. `onDownload` gets
	 * the share of the model that Chrome has downloaded, from 0 to 1.
	 */
	rewrite: (
		document: InstructedDocument,
		english: string,
		onDownload: (loaded: number) => void,
	) => Promise<string>
}

type CommentsValue = {
	report: Report
	comments: ReportComment[]
	/** URL of a comment file: a local file in the editor, the bytes inside the report file in the viewer. */
	attachmentUrl: (attachment: Attachment) => string | undefined
	/** Comments on one event of a list row. */
	countFor: (item: unknown) => number
	/** In the editor: starts a comment on the event of a list row. */
	startComment?: (event: ReportEvent) => void
	/** The event a comment form is about, until QA posts it or clears it. */
	commentEvent: ReportEvent | null
	clearCommentEvent: () => void
	editor?: EditorControls
	/** In the editor: the shapes of the comment that QA is drawing, and the tool. */
	drawing?: {
		tool: DrawingShape["tool"] | undefined
		shapes: DrawingShape[]
		setTool: (tool: DrawingShape["tool"] | undefined) => void
		clear: () => void
	}
}

export const CommentsContext = createContext<CommentsValue | null>(null)

export function useComments() {
	return useContext(CommentsContext)
}

/** Comments per event object, for the 💬 count on list rows. */
export function commentCounts(report: Report, comments: ReportComment[]) {
	const counts = new Map<ReportEvent, number>()
	for (const { target } of comments) {
		if (target.kind !== "event") continue
		const event = report.events[target.index]
		if (event) counts.set(event, (counts.get(event) ?? 0) + 1)
	}

	return counts
}

/** Player time of a comment, when it is about a moment or an event. */
export function commentTime(comment: ReportComment) {
	return comment.target.kind === "report" ? undefined : comment.target.t
}
