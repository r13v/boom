import { afterEach, describe, expect, it, vi } from "vitest"

/** Closes of writables wait for the test when it holds them: a slow disk is when two writes overlap. */
let holdCloses = false
const heldCloses: (() => void)[] = []

/** OPFS as Chrome gives it: `getFileHandle` creates the file empty, a writable publishes its content on `close`. */
class FakeDirectory {
	entries = new Map<string, FakeDirectory | Blob>()

	async getDirectoryHandle(name: string, options?: { create?: boolean }) {
		const entry = this.entries.get(name)
		if (entry instanceof FakeDirectory) return entry
		if (!options?.create) throw new DOMException(name, "NotFoundError")
		const created = new FakeDirectory()
		this.entries.set(name, created)

		return created
	}

	async getFileHandle(name: string, options?: { create?: boolean }) {
		if (!this.entries.has(name)) {
			if (!options?.create) throw new DOMException(name, "NotFoundError")
			this.entries.set(name, new Blob([]))
		}

		return {
			getFile: async () => this.entries.get(name) as Blob,
			createWritable: async () => {
				let content: Blob | string = ""
				return {
					write: async (data: Blob | string) => {
						content = data
					},
					close: async () => {
						if (holdCloses)
							await new Promise<void>((resolve) => heldCloses.push(resolve))
						this.entries.set(name, new Blob([content]))
					},
					abort: async () => {},
				}
			},
		}
	}
}

let root = new FakeDirectory()
vi.stubGlobal("navigator", {
	storage: { getDirectory: async () => root },
})

const { getEditorDraft, putEditorDraft, putEditorReport, getEditorReport } =
	await import("./report-store.ts")

afterEach(() => {
	root = new FakeDirectory()
	holdCloses = false
	// A held write blocks the queue of drafts for the next test.
	for (const release of heldCloses.splice(0)) release()
})

const settle = () => new Promise((resolve) => setTimeout(resolve))

describe("editor draft", () => {
	it("keeps the last change when an earlier autosave is still writing", async () => {
		holdCloses = true
		const first = putEditorDraft("editor-1-a", { comments: [] })
		const second = putEditorDraft("editor-1-a", {
			range: { from: 1, to: 2 },
			comments: [],
		})
		// The later write finishes first, as a small write overtakes a large one.
		for (let round = 0; round < 10; round++) {
			await settle()
			for (const release of heldCloses.splice(0).reverse()) release()
		}
		await Promise.all([first, second])

		expect(await getEditorDraft("editor-1-a")).toEqual({
			range: { from: 1, to: 2 },
			comments: [],
		})
	})

	it("opens the report when the first autosave left an empty draft", async () => {
		await putEditorReport("editor-1-a", '{"schema":1}')
		holdCloses = true
		putEditorDraft("editor-1-a", { comments: [] })
		await settle()

		expect(await getEditorDraft("editor-1-a")).toBeUndefined()
		expect(await getEditorReport("editor-1-a")).toBe('{"schema":1}')
	})
})
