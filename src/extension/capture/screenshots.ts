import { base64ToBytes } from "../../shared/base64.ts"
import type { SendCommand } from "./network.ts"

/** Automatic screenshots of errors come at most this often: a burst of errors would fill the buffer with images. */
export const AUTO_SCREENSHOT_GAP_MS = 5000
/** One shot above this many bytes stays out of the buffer. */
export const MAX_SCREENSHOT_BYTES = 10 * 1024 * 1024
const FORMAT = "webp"
const QUALITY = 80

type LayoutMetrics = {
	cssVisualViewport: { clientWidth: number; clientHeight: number }
}

/**
 * The visible part of the tab through the debugger session, so no new permission is needed. A full-page shot resizes
 * the viewport, and rrweb would record that relayout in the last frames, the moment of the bug.
 */
export async function captureScreenshot(send: SendCommand) {
	const { cssVisualViewport } = await send<LayoutMetrics>(
		"Page.getLayoutMetrics",
	)
	const { data } = await send<{ data: string }>("Page.captureScreenshot", {
		format: FORMAT,
		quality: QUALITY,
	})
	const blob = new Blob([base64ToBytes(data)], { type: `image/${FORMAT}` })
	const bitmap = await createImageBitmap(blob)
	const size = { width: bitmap.width, height: bitmap.height }
	bitmap.close()

	return {
		blob,
		...size,
		viewport: {
			width: Math.round(cssVisualViewport.clientWidth),
			height: Math.round(cssVisualViewport.clientHeight),
		},
	}
}
