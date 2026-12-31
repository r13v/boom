import { firstPartyDomains } from "../plugins/registry.ts"

/**
 * A request to the page's own site or to a site that a plugin names as first party. Failures of third-party
 * analytics and ads (often blocked by the stand CSP) are noise in a bug report; a failed first-party request is the bug.
 */
export function isFirstParty(
	url: string,
	pageUrl: string,
	domains = firstPartyDomains(),
) {
	if (!URL.canParse(url) || !URL.canParse(pageUrl)) return false

	const host = new URL(url).hostname
	const pageSite = new URL(pageUrl).hostname.split(".").slice(-2).join(".")
	const sites = [pageSite, ...domains]

	return sites.some((site) => host === site || host.endsWith(`.${site}`))
}
