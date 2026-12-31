import { describe, expect, it } from "vitest"
import { STORAGE_EXPRESSION, storageSnapshots } from "./web-storage.ts"

describe("Web Storage snapshots", () => {
	it("cuts a long value, keeps its length and origin, and reports a storage that the page may not use", () => {
		const window = {
			location: { origin: "https://www.shop.example" },
			localStorage: storage({ lang: "ru", cache: "x".repeat(70_000) }),
			get sessionStorage(): Storage {
				throw new DOMException("denied", "SecurityError")
			},
		}
		const read = new Function(
			"window",
			"location",
			`return ${STORAGE_EXPRESSION}`,
		)(window, window.location)

		const { snapshots, errors } = storageSnapshots(read, 10)

		expect(errors).toEqual(["sessionStorage: SecurityError: denied"])
		expect(snapshots).toHaveLength(1)
		expect(snapshots[0]).toMatchObject({
			key: "local-storage https://www.shop.example",
			value: {
				lang: "ru",
				cache: { truncated: true, length: 70_000 },
			},
		})
	})
})

function storage(items: Record<string, string>) {
	const keys = Object.keys(items)

	return {
		length: keys.length,
		key: (index: number) => keys[index] ?? null,
		getItem: (key: string) => items[key] ?? null,
	} as Storage
}
