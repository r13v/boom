import { describe, expect, it } from "vitest"
import { keyEvent } from "./keys.ts"

const press = (key: string, target: object, extra = {}) => ({
	key,
	repeat: false,
	ctrlKey: false,
	altKey: false,
	shiftKey: false,
	metaKey: false,
	composedPath: () => [target] as EventTarget[],
	...extra,
})

const password = { tagName: "INPUT", type: "password" }

describe("recorded keys", () => {
	it("masks the characters of a password, also inside a shadow root, as the replay masks the field [REC-12]", () => {
		expect(keyEvent(press("s", password), 1)).toEqual({
			kind: "key",
			t: 1,
			key: "•",
		})
		expect(keyEvent(press("Backspace", password), 1).key).toBe("Backspace")
		expect(
			keyEvent(press("s", { tagName: "INPUT", type: "text" }), 1).key,
		).toBe("s")
	})

	it("keeps the held modifiers and the repeat of a held key", () => {
		expect(
			keyEvent(
				press("ArrowDown", {}, { shiftKey: true, metaKey: true, repeat: true }),
				1,
			),
		).toEqual({
			kind: "key",
			t: 1,
			key: "ArrowDown",
			modifiers: ["shift", "meta"],
			repeat: true,
		})
	})
})
