import type { NetworkEvent } from "../../shared/report.ts"

/** HTTP/2 pseudo-headers that CDP reports with the request headers; curl sets them itself. */
const PSEUDO_HEADER = /^:/

/** A `curl` command that repeats the request, as Chrome DevTools "Copy as cURL (bash)". */
export function toCurl(request: NetworkEvent) {
	const headers = request.requestHeaders
		.filter((header) => !PSEUDO_HEADER.test(header.name))
		.map((header) => `-H ${quote(`${header.name}: ${header.value}`)}`)
	const method =
		request.method === "GET" ||
		(request.method === "POST" && request.requestBody)
			? []
			: [`-X ${request.method}`]
	const body =
		request.requestBody && !request.requestBody.base64
			? [`--data-raw ${quote(request.requestBody.data)}`]
			: []

	return ["curl", quote(request.url), ...method, ...headers, ...body].join(
		" \\\n  ",
	)
}

function quote(value: string) {
	return `'${value.replaceAll("'", `'\\''`)}'`
}
