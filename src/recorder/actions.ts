import type { ActionEvent } from "../shared/report.ts"

const MAX_LABEL_CHARS = 80
const SELECTOR_DEPTH = 4
/** Test attributes that a locator prefers, best first. */
const TEST_ATTRIBUTES = [
	"data-testid",
	"data-test-id",
	"data-key-id",
	"data-qa",
]
const TEST_ID_SELECTOR = TEST_ATTRIBUTES.map((name) => `[${name}]`).join(",")
const INTERACTIVE =
	"a,button,input,select,textarea,label,summary,[role],[onclick],[tabindex]"

/** Records clicks, changed inputs and form submits with a label a human can read in the viewer. */
export function recordActions(
	page: Window,
	sink: (event: ActionEvent) => void,
) {
	const listen = (
		type: ActionEvent["type"],
		domEvent: keyof WindowEventMap,
	) => {
		page.addEventListener(
			domEvent,
			(event) => {
				const target = event.target
				if (!(target instanceof Element)) return

				sink(describeAction(type, target))
			},
			{ capture: true, passive: true },
		)
	}

	listen("click", "click")
	listen("input", "change")
	listen("submit", "submit")
}

function describeAction(
	type: ActionEvent["type"],
	target: Element,
): ActionEvent {
	const element =
		type === "click" ? (target.closest(INTERACTIVE) ?? target) : target
	const role = element.getAttribute("role") ?? implicitRole(element)
	// Production builds have no React fiber names; transfers mark components with `data-sentry-component`.
	const component =
		reactComponentName(element) ??
		element
			.closest("[data-sentry-component]")
			?.getAttribute("data-sentry-component") ??
		undefined
	const testId = testIdOf(element)
	const action: ActionEvent = {
		kind: "action",
		t: Date.now(),
		type,
		label: labelOf(element),
		selector: selectorOf(element),
		...(role && { role }),
		...(component && { component }),
		...(testId && { testId }),
	}
	if (type !== "input") return action

	return { ...action, value: inputValue(element) }
}

function labelOf(element: Element) {
	const labelledBy = element.getAttribute("aria-labelledby")
	const placeholder = element.getAttribute("placeholder")
	const ariaLabel = element.getAttribute("aria-label")
	// A visible <label> wins: some pages set aria-label to the placeholder, an example value such as "+71234567890".
	const candidates = [
		isFormControl(element) && element.labels?.[0]?.textContent,
		labelledBy && element.ownerDocument.getElementById(labelledBy)?.textContent,
		ariaLabel !== placeholder && ariaLabel,
		isFormControl(element) && fieldTitle(element),
		!isFormControl(element) &&
			element instanceof HTMLElement &&
			element.innerText,
		placeholder,
		element.getAttribute("title"),
		element.getAttribute("alt"),
		element instanceof HTMLInputElement &&
			element.type === "submit" &&
			element.value,
		element.getAttribute("name"),
		// A card gallery is a role=button with photos only: the photo alt is the hotel name.
		element.querySelector("img[alt]")?.getAttribute("alt"),
		testIdOf(element)?.value,
	]
	const label = candidates.find(
		(candidate) => typeof candidate === "string" && candidate.trim(),
	)

	return typeof label === "string"
		? label
				.replace(/\s+/g, " ")
				.replace(/\s*\*\s*$/, "")
				.trim()
				.slice(0, MAX_LABEL_CHARS)
		: element.tagName.toLowerCase()
}

const FIELD_TITLE_DEPTH = 3
const MAX_FIELD_TITLE_CHARS = 40

function isFormControl(
	element: Element,
): element is HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement {
	return (
		element instanceof HTMLInputElement ||
		element instanceof HTMLSelectElement ||
		element instanceof HTMLTextAreaElement
	)
}

/**
 * A field title that a design system renders next to the control instead of a `<label>` ("Tel.*" above the phone
 * input). The placeholder is often an example value, so a short text of the nearest wrapper wins over it.
 */
function fieldTitle(control: Element) {
	let wrapper = control.parentElement
	for (let depth = 0; wrapper && depth < FIELD_TITLE_DEPTH; depth++) {
		const text = (wrapper.innerText ?? "")
			.replace("value" in control ? String(control.value) : "", "")
			.replace(/\*/g, "")
			.trim()
		if (text && text.length <= MAX_FIELD_TITLE_CHARS) return text
		wrapper = wrapper.parentElement
	}

	return undefined
}

function implicitRole(element: Element) {
	const tag = element.tagName.toLowerCase()
	if (tag === "a" && element.hasAttribute("href")) return "link"
	if (tag === "button" || tag === "summary") return "button"
	if (tag === "select") return "combobox"
	if (tag === "textarea") return "textbox"
	if (tag !== "input") return undefined

	const type = element.getAttribute("type") ?? "text"
	if (type === "checkbox" || type === "radio") return type
	if (type === "submit" || type === "button") return "button"

	return "textbox"
}

function inputValue(element: Element) {
	if (element instanceof HTMLInputElement) {
		if (element.type === "password") return "••••"
		if (element.type === "checkbox" || element.type === "radio")
			return String(element.checked)
		return element.value
	}
	if (element instanceof HTMLSelectElement)
		return element.selectedOptions[0]?.text ?? element.value
	if (element instanceof HTMLTextAreaElement) return element.value

	return undefined
}

/** The nearest test attribute on the element or an ancestor; on one element the attribute order decides. */
function testIdOf(element: Element) {
	const marked = element.closest(TEST_ID_SELECTOR)
	if (!marked) return undefined

	const attribute = TEST_ATTRIBUTES.find((name) => marked.hasAttribute(name))
	const value = attribute && marked.getAttribute(attribute)

	return attribute && value ? { attribute, value } : undefined
}

/** A short selector for orientation in the viewer, not a unique locator. */
export function selectorOf(element: Element) {
	const parts: string[] = []
	let current: Element | null = element
	while (current && parts.length < SELECTOR_DEPTH) {
		const attribute = TEST_ATTRIBUTES.find((name) =>
			current?.hasAttribute(name),
		)
		if (attribute) {
			parts.unshift(`[${attribute}="${current.getAttribute(attribute)}"]`)
			break
		}
		if (current.id) {
			parts.unshift(`#${current.id}`)
			break
		}
		const className = current.classList[0]
		parts.unshift(
			className
				? `${current.tagName.toLowerCase()}.${className}`
				: current.tagName.toLowerCase(),
		)
		current = current.parentElement
	}

	return parts.join(" > ")
}

type Fiber = { type?: unknown; return?: Fiber | null }

/** React keeps the fiber on the DOM node under a `__reactFiber$<random>` key (React 17+). */
function reactComponentName(element: Element) {
	const fiberKey = Object.keys(element).find((key) =>
		key.startsWith("__reactFiber$"),
	)
	let fiber: Fiber | null | undefined = fiberKey
		? (element as unknown as Record<string, Fiber>)[fiberKey]
		: undefined
	while (fiber) {
		const name = componentName(fiber.type)
		if (name) return name
		fiber = fiber.return
	}

	return undefined
}

function componentName(type: unknown) {
	if (typeof type !== "function") return undefined

	const component = type as { displayName?: string; name?: string }

	return component.displayName ?? component.name
}
