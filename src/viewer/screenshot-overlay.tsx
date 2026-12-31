import { FormattedMessage, useIntl } from "react-intl"
import type { DrawingShape, ScreenshotEvent } from "../shared/report.ts"
import { DownloadIcon } from "./icons.tsx"
import { formatOffset } from "./lib/format.ts"

type Props = {
	screenshot: ScreenshotEvent
	url: string
	/** Offset of the screenshot on the player clock. */
	offset: number
	/** Shapes of the comments at the moment of the shot, in CSS pixels of its viewport. */
	shapes: DrawingShape[]
	onClose: () => void
}

/** Real pixels of the browser of QA over the stage, instead of the replay, with its file to download. */
export function ScreenshotOverlay({
	screenshot,
	url,
	offset,
	shapes,
	onClose,
}: Props) {
	const intl = useIntl()
	const name = `boom-screenshot-${formatOffset(offset).replace(":", "-")}`
	const extension = screenshot.media.mimeType.split("/")[1] ?? "img"
	const drawable = shapes.length > 0

	return (
		<div
			className="screenshot-overlay"
			role="dialog"
			aria-label={intl.formatMessage({ id: "app.screenshot" })}
		>
			<div className="toolbar">
				<span>
					<FormattedMessage
						id="screenshot.at"
						values={{ time: formatOffset(offset) }}
					/>{" "}
					· {screenshot.trigger}
				</span>
				<span className="spacer" />
				<a className="btn" href={url} download={`${name}.${extension}`}>
					<DownloadIcon />
					<FormattedMessage id="screenshot.download" />
				</a>
				{drawable && (
					<button
						type="button"
						className="btn"
						onClick={() =>
							downloadWithShapes(
								url,
								shapes,
								screenshot.viewport.width,
								`${name}.png`,
							)
						}
					>
						<DownloadIcon />
						<FormattedMessage id="screenshot.downloadDrawing" />
					</button>
				)}
				<button type="button" className="btn" onClick={onClose}>
					<FormattedMessage id="screenshot.back" />
				</button>
			</div>
			<div className="screenshot-scroll">
				<img
					src={url}
					alt={intl.formatMessage(
						{ id: "screenshot.at" },
						{ time: formatOffset(offset) },
					)}
				/>
			</div>
		</div>
	)
}

/** The screenshot with the comment shapes drawn on it, as one PNG for a ticket. */
async function downloadWithShapes(
	url: string,
	shapes: DrawingShape[],
	viewportWidth: number,
	fileName: string,
) {
	const image = new Image()
	image.src = url
	await image.decode()
	const canvas = document.createElement("canvas")
	canvas.width = image.naturalWidth
	canvas.height = image.naturalHeight
	const context = canvas.getContext("2d")
	if (!context) return

	context.drawImage(image, 0, 0)
	// Shapes are in CSS pixels of the viewport of the shot; the image has its device pixels.
	const scale = image.naturalWidth / Math.max(viewportWidth, 1)
	context.scale(scale, scale)
	for (const shape of shapes) drawShape(context, shape)
	const blob = await new Promise<Blob | null>((resolve) =>
		canvas.toBlob(resolve, "image/png"),
	)
	if (!blob) return

	const link = document.createElement("a")
	link.href = URL.createObjectURL(blob)
	link.download = fileName
	link.click()
	setTimeout(() => URL.revokeObjectURL(link.href), 0)
}

const STROKE = "#dc6803"

function drawShape(context: CanvasRenderingContext2D, shape: DrawingShape) {
	const { tool, x1, y1, x2, y2 } = shape
	context.strokeStyle = STROKE
	context.fillStyle = STROKE
	context.lineWidth = 3
	if (tool === "rect") context.strokeRect(x1, y1, x2 - x1, y2 - y1)
	if (tool === "highlight") {
		context.globalAlpha = 0.25
		context.fillRect(x1, y1, x2 - x1, y2 - y1)
		context.globalAlpha = 1
	}
	if (tool === "arrow") {
		const angle = Math.atan2(y2 - y1, x2 - x1)
		context.beginPath()
		context.moveTo(x1, y1)
		context.lineTo(x2, y2)
		context.lineTo(
			x2 - 14 * Math.cos(angle - 0.4),
			y2 - 14 * Math.sin(angle - 0.4),
		)
		context.moveTo(x2, y2)
		context.lineTo(
			x2 - 14 * Math.cos(angle + 0.4),
			y2 - 14 * Math.sin(angle + 0.4),
		)
		context.stroke()
	}
	if (tool === "text" && shape.text) {
		context.font = "16px sans-serif"
		context.fillText(shape.text, x1, y1)
	}
}
