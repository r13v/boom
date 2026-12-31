import { describe, expect, it } from "vitest"
import type { KeyEvent } from "../../shared/report.ts"
import { KEY_SHOWN_MS, keyEventsOf, keyPressesAt } from "./key-presses.ts"

const key = (
	t: number,
	name: string,
	extra: Partial<KeyEvent> = {},
): KeyEvent => ({ kind: "key", t, key: name, ...extra })

const labels = (events: KeyEvent[], t: number, mac = true) =>
	keyPressesAt(keyEventsOf(events, 0), t, mac).map(({ label, count }) =>
		count > 1 ? `${label} ×${count}` : label,
	)

describe("key overlay", () => {
	it("shows a shortcut once with its modifiers, not the modifier press before it", () => {
		const events = [
			key(100, "Meta", { modifiers: ["meta"] }),
			key(110, "c", { modifiers: ["meta"] }),
			key(200, "Shift", { modifiers: ["shift"] }),
		]

		expect(labels(events, 300)).toEqual(["⌘C", "⇧"])
		expect(labels(events, 300, false)).toEqual(["Win+C", "Shift"])
	})

	it("joins typed characters into one run, capitals included, and keeps named keys apart", () => {
		const events = [
			key(100, "Shift", { modifiers: ["shift"] }),
			key(110, "I", { modifiers: ["shift"] }),
			key(120, "v"),
			key(130, " "),
			key(140, "a"),
			key(150, "Escape"),
		]

		expect(labels(events, 200)).toEqual(["Iv a", "Esc"])
	})

	it("counts a held or repeated key instead of filling the overlay with it", () => {
		const events = [
			key(100, "ArrowDown"),
			key(130, "ArrowDown", { repeat: true }),
			key(160, "ArrowDown", { repeat: true }),
			key(190, "ArrowDown", { modifiers: ["shift"] }),
		]

		expect(labels(events, 200)).toEqual(["↓ ×3", "⇧↓"])
	})

	it("shows only the recent keys of the shown tab up to the player time", () => {
		const events = [
			key(100, "Tab"),
			key(1000, "Enter", { tab: 1 }),
			key(1500, "Escape"),
			key(1600, "F5"),
		]

		expect(labels(events, 1550)).toEqual(["⇥", "Esc"])
		expect(labels(events, 100 + KEY_SHOWN_MS)).toEqual(["Esc", "F5"])
	})
})
