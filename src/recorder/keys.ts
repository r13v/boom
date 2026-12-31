import { KEY_MODIFIERS, type KeyEvent } from "../shared/report.ts"

const MODIFIER_FLAGS = {
	ctrl: "ctrlKey",
	alt: "altKey",
	shift: "shiftKey",
	meta: "metaKey",
} as const

/** Records every key that QA presses; rrweb records only what a key changes in the DOM. */
export function recordKeys(page: Window, sink: (event: KeyEvent) => void) {
	page.addEventListener(
		"keydown",
		(event) => {
			// A script of the page may dispatch keys too; an IME sends keys of a word that it has not composed yet.
			if (!event.isTrusted || event.isComposing) return

			sink(keyEvent(event, Date.now()))
		},
		{ capture: true, passive: true },
	)
}

type KeyDown = Pick<
	KeyboardEvent,
	| "key"
	| "repeat"
	| "ctrlKey"
	| "altKey"
	| "shiftKey"
	| "metaKey"
	| "composedPath"
>

export function keyEvent(event: KeyDown, t: number): KeyEvent {
	const modifiers = KEY_MODIFIERS.filter((name) => event[MODIFIER_FLAGS[name]])
	const printable = event.key.length === 1

	return {
		kind: "key",
		t,
		key: printable && inPasswordField(event) ? "•" : event.key,
		...(modifiers.length > 0 && { modifiers }),
		...(event.repeat && { repeat: true }),
	}
}

/** The first node of the path: the target at the window is the shadow host, not the field inside it. */
function inPasswordField(event: KeyDown) {
	const target = event.composedPath()[0] as Partial<HTMLInputElement>

	return target?.tagName === "INPUT" && target.type === "password"
}
