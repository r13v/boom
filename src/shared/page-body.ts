import type { Body, NetworkEvent } from "./report.ts"

/**
 * A response body that the page read itself (fetch or XHR). The recorder sends it next to report events; the
 * background merges it into the network event when CDP did not return the body. It never enters the report alone.
 */
export type PageBodyMessage = {
	kind: "page-body"
	t: number
	url: string
	method: string
	status: number
	body: Body
}

/** A page body belongs to a request with the same URL and method that finished within this time. */
const MATCH_WINDOW_MS = 10_000

/** Fills missing response bodies of first-party requests from what the page read. */
export function mergePageBodies(
	events: NetworkEvent[],
	bodies: PageBodyMessage[],
) {
	const unused = new Set(bodies)
	for (const event of events) {
		if (event.responseBody) continue

		const end = event.finishedAt ?? event.t
		const candidates = [...unused].filter(
			(body) =>
				body.url === event.url &&
				body.method === event.method &&
				Math.abs(body.t - end) <= MATCH_WINDOW_MS,
		)
		const closest = candidates.sort(
			(a, b) => Math.abs(a.t - end) - Math.abs(b.t - end),
		)[0]
		if (!closest) continue

		event.responseBody = closest.body
		event.responseBodySource = "page"
		unused.delete(closest)
	}
}
