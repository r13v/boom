import { plugins as buildPlugins } from "../../boom.plugins.ts"
import type { CookieRoles, Plugin } from "../shared/plugin.ts"

export { buildPlugins }

let runtimePlugins: Plugin[] = []

/**
 * The runtime plugins of this context. A context that runs their code in frames gives the plugins of the frames;
 * the background gives their data fields. Until the call, the list has only the plugins of the build.
 */
export function setRuntimePlugins(list: Plugin[]) {
	runtimePlugins = list
}

/** The plugins of the build, then the runtime plugins. */
export const plugins = () => [...buildPlugins, ...runtimePlugins]

export const firstPartyDomains = () =>
	plugins().flatMap((plugin) => plugin.firstParty ?? [])

export const identifierPatterns = () =>
	plugins().flatMap((plugin) => plugin.identifiers ?? [])

export const sentryOrganizations = () =>
	plugins().flatMap((plugin) => plugin.sentry ?? [])

/** The role of a cookie name by the patterns of every plugin. */
export function cookieRole(name: string): keyof CookieRoles | undefined {
	const roles: (keyof CookieRoles)[] = ["routing", "display", "popup"]

	return roles.find((role) =>
		plugins().some((plugin) => plugin.cookies?.[role]?.test(name)),
	)
}
