import type { CookieRoles, Plugin } from "./plugin.ts"

type Pattern = { source: string; flags: string }

/**
 * The part of a plugin that is data, as JSON. The frame of a runtime plugin reads it from the plugin once, at
 * install; the contexts that never run the code of the plugin, such as the background, read the plugin from it.
 */
export type PluginData = {
	name: string
	version: string
	firstParty?: string[]
	identifiers?: { kind: string; label: string; pattern: Pattern }[]
	cookies?: Partial<Record<keyof CookieRoles, Pattern>>
	sentry?: { host: string; organization: string }[]
	/** The plugin has `record`: the background injects its file into the page. */
	records: boolean
	/** The plugin has `environment`. */
	describes: boolean
	/** The title of the tab of the plugin. */
	tab?: string
}

/** A file of runtime plugins as boom stores it: the file and the data that its frame read from it, per plugin. */
export type PluginFile = {
	source: string
	plugins: PluginData[]
	/** The link that the file came from; the extension reads it again for a newer file. */
	url?: string
	/** Why the last read of `url` gave no newer file. The installed file stays. */
	updateError?: string
}

/** The names of the plugins of a file, as people read them. */
export const labelOf = (file: Pick<PluginFile, "plugins">) =>
	file.plugins.map(({ name }) => name).join(", ")

/** The files with `file` among them. It replaces the file of its link and every file that has a plugin of its names. */
export function withFile(files: PluginFile[], file: PluginFile) {
	const names = new Set(file.plugins.map(({ name }) => name))

	return [
		...files.filter(
			(other) =>
				!(file.url && other.url === file.url) &&
				!other.plugins.some(({ name }) => names.has(name)),
		),
		file,
	]
}

const ROLES: (keyof CookieRoles)[] = ["routing", "display", "popup"]

function patternOf(pattern: RegExp): Pattern {
	if (!(pattern instanceof RegExp))
		throw new Error("A pattern of the plugin is not a RegExp")

	return { source: pattern.source, flags: pattern.flags }
}

/** Throws on a plugin without a name or a version, and on a pattern that is not a RegExp. */
export function dataOf(plugin: Plugin): PluginData {
	if (typeof plugin?.name !== "string" || !plugin.name)
		throw new Error("The plugin has no name")
	if (typeof plugin.version !== "string" || !plugin.version)
		throw new Error("The plugin has no version")

	const cookies = ROLES.flatMap((role) => {
		const pattern = plugin.cookies?.[role]
		return pattern ? [[role, patternOf(pattern)] as const] : []
	})

	return {
		name: plugin.name,
		version: plugin.version,
		...(plugin.firstParty && { firstParty: plugin.firstParty.map(String) }),
		...(plugin.identifiers && {
			identifiers: plugin.identifiers.map(({ kind, label, pattern }) => ({
				kind: String(kind),
				label: String(label),
				pattern: patternOf(pattern),
			})),
		}),
		...(cookies.length > 0 && { cookies: Object.fromEntries(cookies) }),
		...(plugin.sentry && {
			sentry: plugin.sentry.map(({ host, organization }) => ({
				host: String(host),
				organization: String(organization),
			})),
		}),
		records: typeof plugin.record === "function",
		describes: typeof plugin.environment === "function",
		...(plugin.tab && { tab: String(plugin.tab.title) }),
	}
}

/** The data fields of a plugin, without its code. */
export function pluginOf(data: PluginData): Plugin {
	const regExp = ({ source, flags }: Pattern) => new RegExp(source, flags)
	const cookies = ROLES.flatMap((role) => {
		const pattern = data.cookies?.[role]
		return pattern ? [[role, regExp(pattern)] as const] : []
	})

	return {
		name: data.name,
		version: data.version,
		firstParty: data.firstParty,
		identifiers: data.identifiers?.map((identifier) => ({
			...identifier,
			pattern: regExp(identifier.pattern),
		})),
		cookies: Object.fromEntries(cookies),
		sentry: data.sentry,
	}
}
