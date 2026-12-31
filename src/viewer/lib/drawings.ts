import type { DrawingShape, ReportComment } from "../../shared/report.ts"

/** How long a drawing stays over the replay after its moment during playback. */
const DRAWING_SHOWN_MS = 3000

/** Shapes of the comments whose moment the time `t` has just passed. */
export function shapesAt(comments: ReportComment[], t: number): DrawingShape[] {
	return comments.flatMap((comment) => {
		const at = comment.target.kind === "report" ? undefined : comment.target.t
		const near = at !== undefined && t >= at - 1 && t - at <= DRAWING_SHOWN_MS

		return near ? (comment.drawing ?? []) : []
	})
}
