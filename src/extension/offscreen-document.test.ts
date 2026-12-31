import { describe, expect, it, vi } from "vitest"

let exists = false
let creates = 0
/** Steps of Chrome that the test finishes when it wants. */
const pending: (() => void)[] = []
const later = (action: () => void) =>
	new Promise<void>((resolve) =>
		pending.push(() => {
			action()
			resolve()
		}),
	)

vi.mock("wxt/browser", () => ({
	browser: {
		offscreen: {
			hasDocument: async () => exists,
			createDocument: () =>
				later(() => {
					if (exists) throw new Error("Only a single offscreen document")
					exists = true
					creates++
				}),
			closeDocument: () =>
				later(() => {
					exists = false
				}),
		},
	},
}))

const { holdOffscreen, releaseOffscreen } = await import(
	"./offscreen-document.ts"
)

async function runChrome() {
	for (let round = 0; round < 10; round++) {
		await new Promise((resolve) => setTimeout(resolve))
		for (const step of pending.splice(0)) step()
	}
}

describe("offscreen document", () => {
	it("creates one document for two holders that come at once", async () => {
		const video = holdOffscreen("video:1")
		const download = holdOffscreen("download:a")
		await runChrome()
		await Promise.all([video, download])

		expect(creates).toBe(1)
		expect(exists).toBe(true)
	})

	it("keeps the document for a holder that came while the last one was closing it", async () => {
		await releaseOffscreen("video:1")
		// The download ends: Chrome starts closing the document...
		const closing = releaseOffscreen("download:a")
		await new Promise((resolve) => setTimeout(resolve))
		// ...and QA adds a video before the close finished.
		const video = holdOffscreen("video:2")
		await runChrome()
		await Promise.all([closing, video])

		expect(exists).toBe(true)
		expect(creates).toBe(2)
	})
})
