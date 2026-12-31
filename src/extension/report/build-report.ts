import {
	REPORT_SCHEMA,
	type ReplayAsset,
	type Report,
	type ReportEvent,
	type ReportMeta,
	type ReportTab,
} from "../../shared/report.ts"
import { selectAssets } from "./select-assets.ts"

export type PageInfo = {
	title: string
	url: string
	userAgent: string
	language: string
	viewport: { width: number; height: number }
}

/** Page facts of the report (title, URL, window); the background evaluates it in the armed tab. */
export const PAGE_INFO_EXPRESSION = `({
	title: document.title,
	url: location.href,
	userAgent: navigator.userAgent,
	language: document.documentElement.lang || navigator.language,
	viewport: { width: innerWidth, height: innerHeight },
})`

type BuildInput = {
	page: PageInfo
	events: ReportEvent[]
	from: number
	assets: ReplayAsset[]
	mode: ReportMeta["mode"]
	extensionVersion: string
	/** Every installed plugin; the report lists those that recorded something. */
	plugins: { name: string; version: string }[]
	tabs?: ReportTab[]
	savedTab?: number
}

export function buildReport({
	page,
	events,
	from,
	assets,
	mode,
	extensionVersion,
	plugins,
	tabs,
	savedTab,
}: BuildInput): Report {
	return {
		schema: REPORT_SCHEMA,
		meta: {
			...page,
			createdAt: Date.now(),
			startedAt: from,
			extensionVersion,
			mode,
			...(tabs && savedTab !== undefined && { savedTab }),
		},
		...(tabs && { tabs }),
		events,
		assets: selectAssets(events, assets, page.url),
		plugins: activePlugins(events, plugins),
	}
}

/** `boom-<host>-<YYYYMMDD-HHmm>.boom.zip`, local time, safe for every file system. */
export function reportFileName(url: string, createdAt: number) {
	const date = new Date(createdAt)
	const pad = (value: number) => String(value).padStart(2, "0")
	const stamp = `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}`
	const host = URL.canParse(url) ? new URL(url).hostname : "page"

	return `boom-${host.replace(/[^a-z0-9.-]/gi, "_")}-${stamp}.boom.zip`
}

/** A plugin counts as detected once it emits, snapshots or fails; the viewer reads plugin data by this version. */
function activePlugins(
	events: ReportEvent[],
	plugins: { name: string; version: string }[],
) {
	const active = new Set(
		events.flatMap((event) =>
			event.kind === "plugin" ||
			event.kind === "snapshot" ||
			event.kind === "plugin-error"
				? [event.plugin]
				: [],
		),
	)

	return Object.fromEntries(
		plugins
			.filter((plugin) => active.has(plugin.name))
			.map(({ name, version }) => [name, { version }]),
	)
}
