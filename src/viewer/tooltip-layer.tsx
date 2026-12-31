import { useEffect, useLayoutEffect, useRef, useState } from "react"

/** The pointer rests this long before a tooltip shows; keyboard focus shows it at once. */
const HOVER_DELAY_MS = 350
const GAP = 6
/** An icon-only button shows its name: without text, the icon alone may not say what it does. */
const TOOLTIP_OWNERS =
	"[data-tooltip],[title],.icon-btn[aria-label],.icon-only[aria-label]"
const EDGE = 8

/** The text and the box of the element it names; the layer places the tooltip after it measures it. */
type Tip = { text: string; anchor: DOMRect }

/**
 * One tooltip for the whole page, in a fixed layer: a scrolling panel does not cut it, and it stays inside the
 * window. It shows `data-tooltip`, takes over a `title` (the native tooltip comes late and looks foreign), and names
 * an icon-only button by its `aria-label`, on hover and on keyboard focus.
 */
export function TooltipLayer() {
	const [tip, setTip] = useState<Tip>()

	useEffect(() => {
		let timer = 0
		let target: HTMLElement | null = null

		const textOf = (element: HTMLElement) => {
			const title = element.getAttribute("title")
			if (title) {
				element.dataset.tooltip = title
				element.removeAttribute("title")
			}

			return element.dataset.tooltip ?? element.getAttribute("aria-label")
		}
		const show = (element: HTMLElement) => {
			const text = textOf(element)
			if (!text) return

			setTip({ text, anchor: element.getBoundingClientRect() })
		}
		const hide = () => {
			window.clearTimeout(timer)
			target = null
			setTip(undefined)
		}
		const owner = (node: EventTarget | null) =>
			node instanceof Element ? node.closest<HTMLElement>(TOOLTIP_OWNERS) : null

		const onOver = (event: PointerEvent) => {
			const element = owner(event.target)
			if (element === target) return
			hide()
			if (!element) return
			target = element
			timer = window.setTimeout(() => show(element), HOVER_DELAY_MS)
		}
		const onFocus = (event: FocusEvent) => {
			const element = owner(event.target)
			if (!element?.matches(":focus-visible")) return
			target = element
			show(element)
		}
		window.addEventListener("pointerover", onOver)
		window.addEventListener("focusin", onFocus)
		window.addEventListener("focusout", hide)
		window.addEventListener("pointerdown", hide)
		window.addEventListener("scroll", hide, true)
		window.addEventListener("keydown", hide)

		return () => {
			hide()
			window.removeEventListener("pointerover", onOver)
			window.removeEventListener("focusin", onFocus)
			window.removeEventListener("focusout", hide)
			window.removeEventListener("pointerdown", hide)
			window.removeEventListener("scroll", hide, true)
			window.removeEventListener("keydown", hide)
		}
	}, [])

	const box = useRef<HTMLDivElement>(null)

	// Below the element when it fits, else above; centered on it, and inside the window by its real size.
	useLayoutEffect(() => {
		const element = box.current
		if (!tip || !element) return

		const { width, height } = element.getBoundingClientRect()
		const { anchor } = tip
		const centered = anchor.left + anchor.width / 2 - width / 2
		const left = Math.min(
			Math.max(centered, EDGE),
			window.innerWidth - width - EDGE,
		)
		const below = anchor.bottom + GAP
		const top =
			below + height + EDGE <= window.innerHeight
				? below
				: Math.max(anchor.top - GAP - height, EDGE)
		element.style.left = `${left}px`
		element.style.top = `${top}px`
		element.style.visibility = "visible"
	}, [tip])

	if (!tip) return null

	return (
		<div
			ref={box}
			className="tooltip"
			role="tooltip"
			style={{ left: 0, top: 0, visibility: "hidden" }}
		>
			{tip.text}
		</div>
	)
}
