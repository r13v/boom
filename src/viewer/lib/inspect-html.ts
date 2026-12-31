import { base64ToBytes, bytesToBase64 } from "../../shared/base64.ts"

/**
 * Copies the DOM replay of one moment into a new tab, where Chrome DevTools inspects its layout and styles.
 *
 * `importNode` keeps the state of form fields: the HTML cloning steps copy the value, checkedness and selectedness.
 * A clone loses the rest of what the replay holds in the CSSOM and in the browsing contexts, so the copy brings it
 * over: rules inserted with `insertRule` (CSS-in-JS) and adopted style sheets, open shadow roots, the documents of
 * nested frames and the scroll positions. The new tab runs no script: this page builds it.
 *
 * `blobs` are the `blob:` URLs of the replay with their files. The page that made a `blob:` URL owns it: another
 * report or a closed viewer revokes it, so the copy gets its own URLs for the same files.
 *
 * Returns false when the browser blocked the new tab.
 */
export function inspectHtml(
	source: Document,
	title: string,
	blobs: ReadonlyMap<string, Blob>,
) {
	// The URL class of the new tab makes URLs that the new tab owns.
	const target = window.open("") as (Window & typeof globalThis) | null
	if (!target) return false

	const owned = new Map<string, string>()
	const ownUrl = (url: string) => {
		const blob = blobs.get(url)
		if (!blob) return url

		const local = owned.get(url) ?? target.URL.createObjectURL(blob)
		owned.set(url, local)

		return local
	}
	const context: Context = {
		scrolled: [],
		rehome: (text) => text.replace(BLOB_URL, ownUrl),
	}
	copyDocument(source, target.document, context)
	target.document.title = title
	const restoreScroll = () => {
		for (const { element, top, left } of context.scrolled) {
			element.scrollTop = top
			element.scrollLeft = left
		}
	}
	restoreScroll()
	// Web fonts change the heights after the copy, and the browser clamps a scroll to the height of that moment.
	target.document.fonts.ready.then(restoreScroll).catch(() => {})

	return true
}

/** A `blob:` URL in an attribute, a `srcset` or a CSS `url()`. */
const BLOB_URL = /blob:[^\s"'(),]+/g

type Context = {
	/** The scroll of copied elements, read at the copy: the replay may play on before the fonts of the copy load. */
	scrolled: { element: Element; top: number; left: number }[]
	/** Replaces the `blob:` URLs of the replay with the URLs of the copy. */
	rehome: (text: string) => string
}

/** `about:blank` is in quirks mode; the copy takes the mode of the replay, which changes the layout. */
function copyDocument(source: Document, target: Document, context: Context) {
	target.open()
	target.write(source.compatMode === "CSS1Compat" ? "<!doctype html>" : "")
	target.close()
	const root = target.importNode(source.documentElement, true)
	keepFramesBlank(root)
	target.replaceChild(root, target.documentElement)
	appendSheets(source.adoptedStyleSheets, target.head ?? root, context)
	copyState(source.documentElement, root, context)
}

/** A frame with a source would load it after the insertion and replace the copied document. */
function keepFramesBlank(root: ParentNode) {
	for (const frame of root.querySelectorAll("iframe")) {
		frame.removeAttribute("src")
		frame.removeAttribute("srcdoc")
	}
}

/** Walks the replay and its copy together: the copy has the same light DOM tree. */
function copyState(from: Node, to: Node, context: Context) {
	if (from.nodeType === Node.ELEMENT_NODE) {
		const source = from as Element
		const copy = to as Element
		if (source.scrollTop || source.scrollLeft)
			context.scrolled.push({
				element: copy,
				top: source.scrollTop,
				left: source.scrollLeft,
			})
		for (const attribute of copy.attributes)
			attribute.value = rehomeAttribute(attribute.value, context)
		// The cloning steps copy the state of an input but not the selectedness of an option.
		if (source.localName === "option")
			(copy as HTMLOptionElement).selected = (
				source as HTMLOptionElement
			).selected
		if (source.localName === "style")
			copyCssom(source as HTMLStyleElement, copy, context)
		if (source.localName === "iframe") copyFrame(source, copy, context)
		if (source.shadowRoot) copyShadow(source.shadowRoot, copy, context)
	}
	from.childNodes.forEach((child, index) => {
		const pair = to.childNodes[index]
		if (pair) copyState(child, pair, context)
	})
}

/**
 * A stylesheet link that the replay did not inline is a `data:` URL of the stylesheet with the `blob:` URLs of its
 * images inside (`createAssetResolver`), so the copy rewrites the stylesheet too.
 */
function rehomeAttribute(value: string, context: Context) {
	if (!value.startsWith(CSS_DATA_URL))
		return value.includes("blob:") ? context.rehome(value) : value

	const css = new TextDecoder().decode(
		base64ToBytes(value.slice(CSS_DATA_URL.length)),
	)
	if (!css.includes("blob:")) return value

	return (
		CSS_DATA_URL + bytesToBase64(new TextEncoder().encode(context.rehome(css)))
	)
}

const CSS_DATA_URL = "data:text/css;base64,"

/** The CSSOM of the replay, not the text of the element: rrweb and CSS-in-JS insert rules with `insertRule`. */
function copyCssom(source: HTMLStyleElement, copy: Element, context: Context) {
	const rules = cssText(source.sheet) ?? source.textContent ?? ""
	if (rules.includes("blob:") || rules !== source.textContent)
		copy.textContent = context.rehome(rules)
}

function copyFrame(source: Element, copy: Element, context: Context) {
	const frameDocument = (source as HTMLIFrameElement).contentDocument
	const target = (copy as HTMLIFrameElement).contentDocument
	if (frameDocument?.documentElement && target)
		copyDocument(frameDocument, target, context)
}

function copyShadow(source: ShadowRoot, host: Element, context: Context) {
	const shadow = host.attachShadow({ mode: "open" })
	const children = host.ownerDocument.createDocumentFragment()
	for (const child of source.childNodes)
		children.append(host.ownerDocument.importNode(child, true))
	keepFramesBlank(children)
	shadow.append(children)
	appendSheets(source.adoptedStyleSheets, shadow, context)
	copyState(source, shadow, context)
}

/** A sheet of another document cannot be adopted here, so it becomes a style element at the end. */
function appendSheets(
	sheets: readonly CSSStyleSheet[],
	parent: ParentNode,
	context: Context,
) {
	for (const sheet of sheets) {
		const style = (parent as Node).ownerDocument?.createElement("style")
		const rules = cssText(sheet)
		if (!style || rules === undefined) continue

		style.textContent = context.rehome(rules)
		parent.append(style)
	}
}

/** The rules of a sheet, or nothing when the browser does not expose them. */
function cssText(sheet: CSSStyleSheet | null) {
	try {
		return sheet
			? [...sheet.cssRules].map((rule) => rule.cssText).join("\n")
			: undefined
	} catch {
		return undefined
	}
}
