import { browser } from "wxt/browser"

const OFFSCREEN_PATH = "/offscreen.html"

/**
 * Chrome allows one offscreen document per extension. A download needs it until Chrome reads its blob URL, a video
 * recording for as long as it runs, so the document closes only when nothing holds it.
 */
const holders = new Set<string>()
/** Creating and closing run one after another: two creates fail, and a close must not end a new holder's document. */
let transition: Promise<void> = Promise.resolve()

function serially(step: () => Promise<void>) {
	const next = transition.then(step)
	transition = next.catch(() => {})

	return next
}

/** Resolves once the document exists for `holder`; a failed create takes the holder back. */
export function holdOffscreen(holder: string) {
	holders.add(holder)

	return serially(async () => {
		if (await browser.offscreen.hasDocument()) return

		await browser.offscreen.createDocument({
			url: OFFSCREEN_PATH,
			reasons: ["BLOBS", "USER_MEDIA"],
			justification:
				"Create blob URLs for report downloads and record the video of a tab",
		})
	}).catch((error: unknown) => {
		holders.delete(holder)
		throw error
	})
}

/** Closes the document when its last holder goes; a holder that came meanwhile keeps it. */
export function releaseOffscreen(holder: string) {
	holders.delete(holder)

	return serially(async () => {
		if (holders.size > 0 || !(await browser.offscreen.hasDocument())) return

		await browser.offscreen.closeDocument().catch(() => {})
	})
}
