import { CSS_URL, referencedUrls } from "../../shared/replay-resources.ts"
import type { ReplayAsset, ReportEvent } from "../../shared/report.ts"

/**
 * Assets that the kept DOM events reference, plus images and fonts that those stylesheets reference.
 * Instant Replay of a page loaded before the window still needs assets whose requests are outside the window.
 */
export function selectAssets(
	events: ReportEvent[],
	assets: ReplayAsset[],
	pageUrl: string,
) {
	const domEvents = events.flatMap((event) =>
		event.kind === "dom" ? [event.event] : [],
	)
	const urls = referencedUrls(domEvents, pageUrl)
	const byUrl = new Map(assets.map((asset) => [asset.url, asset]))

	for (const url of [...urls]) {
		const asset = byUrl.get(url)
		if (asset?.mimeType !== "text/css" || asset.body.base64) continue
		for (const [, , inner] of asset.body.data.matchAll(CSS_URL)) {
			if (inner && !inner.startsWith("data:") && URL.canParse(inner, url))
				urls.add(new URL(inner, url).href)
		}
	}

	return assets.filter((asset) => urls.has(asset.url))
}
