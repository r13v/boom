import type { eventWithTime } from "@rrweb/types"
import { base64ToBytes, bytesToBase64 } from "../../shared/base64.ts"
import {
	CSS_URL,
	LOADING_ATTRIBUTES,
	type Mutation,
	RRWEB,
	type SerializedNode,
	UNTAGGED_LOADING_ATTRIBUTES,
} from "../../shared/replay-resources.ts"
import type { ReplayAsset } from "../../shared/report.ts"

/**
 * The report CSP blocks every network load, and the replay must not even try one. Before replay, every resource
 * URL in the rrweb events becomes a local URL from the response bodies that the report stored, or an empty value
 * when the report has no body for it. Images and media get `blob:` URLs, kept in `blobs` with their files: a full
 * snapshot or a mutation carries a short URL of one file instead of a long `data:` URL to parse at every rebuild of
 * the DOM. Fonts and stylesheets stay `data:` URLs, because the CSP of the viewer allows `blob:` only for images and
 * media. `revoke` frees the files.
 */
export function createAssetResolver(assets: ReplayAsset[]) {
	const isCss = (asset: ReplayAsset) => asset.mimeType === "text/css"
	const blobs = new Map<string, Blob>()
	const toUrl = ({ mimeType, body }: ReplayAsset) => {
		if (!BLOB_TYPES.test(mimeType))
			return toDataUrl(mimeType, body.data, body.base64)

		const bytes = body.base64
			? base64ToBytes(body.data)
			: new TextEncoder().encode(body.data)
		const blob = new Blob([bytes], { type: mimeType })
		const url = URL.createObjectURL(blob)
		blobs.set(url, blob)

		return url
	}
	const dataUrls = new Map(
		assets
			.filter((asset) => !isCss(asset))
			.map((asset) => [asset.url, toUrl(asset)]),
	)
	const revoke = () => {
		for (const url of blobs.keys()) URL.revokeObjectURL(url)
	}

	const resolve = (url: string, base: string) => {
		const trimmed = url.trim()
		if (!trimmed || trimmed.startsWith("data:") || trimmed.startsWith("#"))
			return url
		if (!URL.canParse(trimmed, base)) return url

		const absolute = new URL(trimmed, base)
		const isNetwork =
			absolute.protocol === "http:" || absolute.protocol === "https:"

		return dataUrls.get(absolute.href) ?? (isNetwork ? "" : url)
	}
	const rewriteCss = (css: string, base: string) =>
		css.replace(CSS_URL, (match, _quote, url: string) => {
			const resolved = resolve(url, base)

			return resolved === url ? match : `url("${resolved}")`
		})

	// url() inside a stylesheet resolves against the stylesheet URL, which a data: URL loses.
	for (const asset of assets.filter(isCss)) {
		dataUrls.set(
			asset.url,
			toDataUrl(asset.mimeType, rewriteCss(asset.body.data, asset.url), false),
		)
	}

	return { resolve, rewriteCss, revoke, blobs }
}

type AssetResolver = ReturnType<typeof createAssetResolver>

/** Rewrites resource URLs in full snapshots and DOM mutations; the base URL follows the Meta event of each page. */
export function serveEventsOffline(
	events: eventWithTime[],
	resolver: AssetResolver,
	initialUrl: string,
) {
	let base = initialUrl

	return events.map((event) => {
		if (event.type === RRWEB.meta) {
			base = (event.data as { href: string }).href
			return event
		}
		if (event.type === RRWEB.fullSnapshot) {
			const data = event.data as { node: SerializedNode }
			return {
				...event,
				data: { ...data, node: rewriteNode(data.node, resolver, base) },
			} as eventWithTime
		}
		if (
			event.type === RRWEB.incrementalSnapshot &&
			(event.data as { source: number }).source === RRWEB.mutation
		) {
			return {
				...event,
				data: rewriteMutation(
					event.data as unknown as Mutation,
					resolver,
					base,
				),
			} as unknown as eventWithTime
		}

		return event
	})
}

function rewriteMutation(
	mutation: Mutation,
	resolver: AssetResolver,
	base: string,
): Mutation {
	return {
		...mutation,
		adds: mutation.adds.map((add) => ({
			...add,
			node: rewriteNode(add.node, resolver, base),
		})),
		// A mutation does not name the element tag, so every value that looks like a resource URL is rewritten.
		attributes: mutation.attributes.map((change) => ({
			...change,
			attributes: rewriteAttributes(
				change.attributes,
				undefined,
				resolver,
				base,
			),
		})),
		texts: mutation.texts.map((text) => ({
			...text,
			value: text.value?.includes("url(")
				? resolver.rewriteCss(text.value, base)
				: text.value,
		})),
	}
}

function rewriteNode(
	node: SerializedNode,
	resolver: AssetResolver,
	base: string,
): SerializedNode {
	const rewritten: SerializedNode = { ...node }
	if (node.type === RRWEB.elementNode && node.attributes)
		rewritten.attributes = rewriteAttributes(
			node.attributes,
			node.tagName,
			resolver,
			base,
		)
	if (node.type === RRWEB.textNode && node.isStyle && node.textContent)
		rewritten.textContent = resolver.rewriteCss(node.textContent, base)
	if (node.childNodes)
		rewritten.childNodes = node.childNodes.map((child) =>
			rewriteNode(child, resolver, base),
		)

	return rewritten
}

function rewriteAttributes(
	attributes: Record<string, unknown>,
	tagName: string | undefined,
	resolver: AssetResolver,
	base: string,
) {
	const loading = tagName
		? (LOADING_ATTRIBUTES[tagName.toLowerCase()] ?? [])
		: UNTAGGED_LOADING_ATTRIBUTES
	const rewritten: Record<string, unknown> = { ...attributes }
	for (const [name, value] of Object.entries(attributes)) {
		if (typeof value !== "string") continue
		if (name === "style" || name === "_cssText")
			rewritten[name] = resolver.rewriteCss(value, base)
		else if (name === "srcset" && loading.includes(name))
			rewritten[name] = rewriteSrcset(value, resolver, base)
		else if (loading.includes(name))
			rewritten[name] = resolver.resolve(value, base)
	}
	// Chrome warns about a resource hint (`preload`, `prefetch`, `preconnect`) with an empty href; without `rel` the link is inert.
	if (tagName?.toLowerCase() === "link" && rewritten.href === "")
		delete rewritten.rel

	return rewritten
}

function rewriteSrcset(srcset: string, resolver: AssetResolver, base: string) {
	return srcset
		.split(",")
		.map((candidate) => {
			const [url = "", ...descriptor] = candidate.trim().split(/\s+/)
			const resolved = resolver.resolve(url, base)

			return resolved ? [resolved, ...descriptor].join(" ") : ""
		})
		.filter(Boolean)
		.join(", ")
}

const BLOB_TYPES = /^(image|video|audio)\//

function toDataUrl(mimeType: string, data: string, base64: boolean) {
	const encoded = base64 ? data : bytesToBase64(new TextEncoder().encode(data))

	return `data:${mimeType};base64,${encoded}`
}
