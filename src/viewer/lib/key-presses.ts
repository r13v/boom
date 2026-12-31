import type { KeyEvent, ReportEvent } from "../../shared/report.ts"
import { tabOf } from "../../shared/tabs.ts"

/** How long a key stays on the overlay after QA pressed it, in player time. */
export const KEY_SHOWN_MS = 2000
const MAX_KEYS = 6
const MAX_TEXT_CHARS = 24

/** One keycap of the overlay: a key or a combination pressed `count` times in a row, or a run of typed text. */
type KeyPress = { label: string; count: number; t: number }

const MAC_MODIFIERS = { ctrl: "⌃", alt: "⌥", shift: "⇧", meta: "⌘" }
const PC_MODIFIERS = {
	ctrl: "Ctrl+",
	alt: "Alt+",
	shift: "Shift+",
	meta: "Win+",
}
const MODIFIER_KEYS: Record<string, keyof typeof MAC_MODIFIERS> = {
	Control: "ctrl",
	Alt: "alt",
	Shift: "shift",
	Meta: "meta",
}
const KEY_NAMES: Record<string, string> = {
	" ": "Space",
	Escape: "Esc",
	ArrowUp: "↑",
	ArrowDown: "↓",
	ArrowLeft: "←",
	ArrowRight: "→",
	Backspace: "⌫",
	Delete: "Del",
	Enter: "↵",
	Tab: "⇥",
	PageUp: "PgUp",
	PageDown: "PgDn",
}

export function keyEventsOf(events: ReportEvent[], tab: number) {
	return events.filter(
		(event): event is KeyEvent => event.kind === "key" && tabOf(event) === tab,
	)
}

/** The keys of one tab that QA pressed during the `KEY_SHOWN_MS` before `t`, oldest first. */
export function keyPressesAt(tabKeys: KeyEvent[], t: number, mac: boolean) {
	const recent = tabKeys.filter((key) => key.t <= t && key.t > t - KEY_SHOWN_MS)
	// A modifier that the next key carries is a part of that combination or capital letter: ⌘C, not ⌘ and ⌘C.
	const keys = recent.filter((key, index) => {
		const own = MODIFIER_KEYS[key.key]
		const combined = own && recent[index + 1]?.modifiers?.includes(own)

		return !combined && !(own && key.repeat)
	})
	const presses: (KeyPress & { text?: true })[] = []
	for (const key of keys) {
		const last = presses.at(-1)
		const char = typedChar(key)
		if (char !== undefined && last?.text) {
			last.label = (last.label + char).slice(-MAX_TEXT_CHARS)
			last.t = key.t
			continue
		}

		const label = char ?? keyLabel(key, mac)
		if (char === undefined && last?.label === label) {
			last.count++
			last.t = key.t
			continue
		}

		presses.push({
			label,
			count: 1,
			t: key.t,
			...(char !== undefined && { text: true as const }),
		})
	}

	return presses.slice(-MAX_KEYS).map(({ label, count, t }) => ({
		label: label === " " ? KEY_NAMES[" "] : label,
		count,
		t,
	}))
}

/** A printable key without a shortcut modifier joins the run of typed text; Shift is already in the character. */
function typedChar(key: KeyEvent) {
	const shortcut = key.modifiers?.some((name) => name !== "shift")

	return key.key.length === 1 && !shortcut ? key.key : undefined
}

function keyLabel(key: KeyEvent, mac: boolean) {
	const symbols = mac ? MAC_MODIFIERS : PC_MODIFIERS
	const own = MODIFIER_KEYS[key.key]
	const held = (key.modifiers ?? []).filter((name) => name !== own)
	const prefix = held.map((name) => symbols[name]).join("")
	const name = own
		? symbols[own].replace("+", "")
		: (KEY_NAMES[key.key] ?? capital(key.key))

	return prefix + name
}

/** A letter of a shortcut reads as on the keycap: ⌘C; a named key keeps its name: F5, Home. */
function capital(key: string) {
	return key.length === 1 ? key.toUpperCase() : key
}
