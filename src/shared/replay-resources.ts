import type { eventWithTime } from "@rrweb/types"

export const CSS_URL = /url\(\s*(['"]?)([^'")]+)\1\s*\)/g

/** Attributes whose value makes the browser load a resource; `a[href]` and other links do not load anything. */
export const LOADING_ATTRIBUTES: Record<string, string[]> = {
	img: ["src", "srcset"],
	source: ["src", "srcset"],
	video: ["src", "poster"],
	audio: ["src"],
	track: ["src"],
	input: ["src"],
	link: ["href"],
	image: ["href", "xlink:href"],
	use: ["href", "xlink:href"],
}

/** Loading attributes of a mutation, which does not name the element tag. */
export const UNTAGGED_LOADING_ATTRIBUTES = ["src", "srcset", "poster"]

export const RRWEB = {
	fullSnapshot: 2,
	incrementalSnapshot: 3,
	meta: 4,
	mutation: 0,
	elementNode: 2,
	textNode: 3,
} as const

export type SerializedNode = {
	type: number
	tagName?: string
	attributes?: Record<string, unknown>
	childNodes?: SerializedNode[]
	textContent?: string
	isStyle?: boolean
}

export type Mutation = {
	adds: { node: SerializedNode }[]
	attributes: { id: number; attributes: Record<string, unknown> }[]
	texts: { id: number; value: string | null }[]
}

/** Absolute URLs that rrweb events make the replay load: images, stylesheets and `url()` in inline CSS. */
export function referencedUrls(events: eventWithTime[], initialUrl: string) {
	const urls = new Set<string>()
	let base = initialUrl
	const add = (url: string) => {
		const trimmed = url.trim()
		if (trimmed && !trimmed.startsWith("data:") && URL.canParse(trimmed, base))
			urls.add(new URL(trimmed, base).href)
	}
	const addCss = (css: string) => {
		for (const [, , url] of css.matchAll(CSS_URL)) if (url) add(url)
	}
	const addAttributes = (
		attributes: Record<string, unknown>,
		loading: string[],
	) => {
		for (const [name, value] of Object.entries(attributes)) {
			if (typeof value !== "string") continue
			if (name === "style" || name === "_cssText") addCss(value)
			else if (name === "srcset" && loading.includes(name))
				for (const candidate of value.split(","))
					add(candidate.trim().split(/\s+/)[0] ?? "")
			else if (loading.includes(name)) add(value)
		}
	}
	const addNode = (node: SerializedNode) => {
		if (node.type === RRWEB.elementNode && node.attributes)
			addAttributes(
				node.attributes,
				LOADING_ATTRIBUTES[node.tagName?.toLowerCase() ?? ""] ?? [],
			)
		if (node.type === RRWEB.textNode && node.isStyle && node.textContent)
			addCss(node.textContent)
		for (const child of node.childNodes ?? []) addNode(child)
	}

	for (const event of events) {
		if (event.type === RRWEB.meta) base = (event.data as { href: string }).href
		if (event.type === RRWEB.fullSnapshot)
			addNode((event.data as { node: SerializedNode }).node)
		if (
			event.type === RRWEB.incrementalSnapshot &&
			(event.data as { source: number }).source === RRWEB.mutation
		) {
			const mutation = event.data as unknown as Mutation
			for (const { node } of mutation.adds) addNode(node)
			for (const { attributes } of mutation.attributes)
				addAttributes(attributes, UNTAGGED_LOADING_ATTRIBUTES)
			for (const { value } of mutation.texts)
				if (value?.includes("url(")) addCss(value)
		}
	}

	return urls
}
