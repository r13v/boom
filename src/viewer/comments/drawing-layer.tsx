import { type PointerEvent, useRef, useState } from "react"
import { useIntl } from "react-intl"
import type { DrawingShape } from "../../shared/report.ts"

export type DrawingTool = DrawingShape["tool"]

type Props = {
	width: number
	height: number
	shapes: DrawingShape[]
	/** In the editor while QA draws: new shapes get this tool. */
	tool?: DrawingTool
	onAdd?: (shape: DrawingShape) => void
}

/** A shape shorter than this is a click, not a drag: only a text note keeps it. */
const MIN_DRAG = 4

/**
 * Shapes over the replay. The layer sits inside the scaled wrapper of the rrweb Replayer, so its coordinates are the
 * pixels of the recorded viewport and the shapes scale with the player.
 */
export function DrawingLayer({ width, height, shapes, tool, onAdd }: Props) {
	const intl = useIntl()
	const svg = useRef<SVGSVGElement>(null)
	const [draft, setDraft] = useState<DrawingShape | null>(null)

	const point = (event: PointerEvent) => {
		const matrix = svg.current?.getScreenCTM()?.inverse()
		const local = new DOMPoint(event.clientX, event.clientY).matrixTransform(
			matrix,
		)

		return { x: Math.round(local.x), y: Math.round(local.y) }
	}

	const finish = () => {
		if (!draft || !onAdd) return

		const dragged =
			Math.hypot(draft.x2 - draft.x1, draft.y2 - draft.y1) >= MIN_DRAG
		setDraft(null)
		if (draft.tool === "text") {
			const words = window.prompt(
				intl.formatMessage({ id: "drawing.notePrompt" }),
			)
			if (words) onAdd({ ...draft, text: words })
			return
		}
		if (dragged) onAdd(draft)
	}

	return (
		<svg
			ref={svg}
			className={tool ? "drawing-layer editing" : "drawing-layer"}
			width={width}
			height={height}
			viewBox={`0 0 ${width} ${height}`}
			role="img"
			aria-label={intl.formatMessage({ id: "drawing.label" })}
			onPointerDown={(event) => {
				if (!tool) return
				const { x, y } = point(event)
				event.currentTarget.setPointerCapture(event.pointerId)
				setDraft({ tool, x1: x, y1: y, x2: x, y2: y })
			}}
			onPointerMove={(event) => {
				if (!draft) return
				const { x, y } = point(event)
				setDraft({ ...draft, x2: x, y2: y })
			}}
			onPointerUp={finish}
		>
			<defs>
				<marker
					id="drawing-arrow"
					viewBox="0 0 10 10"
					refX="8"
					refY="5"
					markerWidth="5"
					markerHeight="5"
					orient="auto-start-reverse"
				>
					<path d="M0 0L10 5L0 10z" className="drawing-head" />
				</marker>
			</defs>
			{[...shapes, ...(draft ? [draft] : [])].map((shape) => (
				<Shape
					key={`${shape.tool}-${shape.x1}-${shape.y1}-${shape.x2}-${shape.y2}`}
					shape={shape}
				/>
			))}
		</svg>
	)
}

function Shape({ shape }: { shape: DrawingShape }) {
	const { x1, y1, x2, y2 } = shape
	const box = {
		x: Math.min(x1, x2),
		y: Math.min(y1, y2),
		width: Math.abs(x2 - x1),
		height: Math.abs(y2 - y1),
	}
	if (shape.tool === "arrow")
		return (
			<line
				x1={x1}
				y1={y1}
				x2={x2}
				y2={y2}
				className="drawing-stroke"
				markerEnd="url(#drawing-arrow)"
			/>
		)
	if (shape.tool === "rect") return <rect {...box} className="drawing-stroke" />
	if (shape.tool === "highlight")
		return <rect {...box} className="drawing-highlight" />

	return (
		<text x={x1} y={y1} className="drawing-text">
			{shape.text}
		</text>
	)
}
