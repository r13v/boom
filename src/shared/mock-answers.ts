import { bytesToBase64 } from "./base64.ts"
import { isFirstParty } from "./first-party.ts"
import type { Header, NetworkEvent, Report } from "./report.ts"

/** Query parameters that change on every request: cache busters and timestamps. */
const VOLATILE_PARAMS = new Set([
	"_",
	"t",
	"ts",
	"timestamp",
	"rnd",
	"random",
	"nocache",
	"cb",
])
const API_TYPES = new Set(["XHR", "Fetch"])
/**
 * Headers that the recorded answer cannot keep: the body in the report is already decoded, and `Set-Cookie` would
 * change the routing cookies of the developer.
 */
const DROPPED_HEADERS = new Set([
	"set-cookie",
	"content-encoding",
	"content-length",
	"transfer-encoding",
])

export type MockAnswer = {
	key: string
	status: number
	headers: Header[]
	/** Base64, as CDP `Fetch.fulfillRequest` takes it. */
	body: string
}

/** What the loaded report gives to mock mode: the answers, and the requests that cannot be replayed. */
export type MockSet = {
	source: string
	answers: MockAnswer[]
	skipped: number
	hosts: string[]
}

/**
 * Answers of the first-party XHR and Fetch requests of a report, in recorded order. A request without a full body
 * (cut at `MAX_BODY_BYTES`, a keepalive without a body) is skipped and goes to the network.
 */
export function mockSet(report: Report): MockSet {
	const requests = report.events.filter(
		(event): event is NetworkEvent =>
			event.kind === "network" &&
			API_TYPES.has(event.resourceType) &&
			isFirstParty(event.url, report.meta.url),
	)
	const answers = requests.flatMap((request) => {
		const answer = answerOf(request)

		return answer ? [answer] : []
	})
	const hosts = new Set(
		requests.flatMap((request) =>
			URL.canParse(request.url) ? [new URL(request.url).host] : [],
		),
	)

	return {
		source: `${report.meta.url} (${new Date(report.meta.createdAt).toISOString()})`,
		answers,
		skipped: requests.length - answers.length,
		hosts: [...hosts],
	}
}

function answerOf(request: NetworkEvent): MockAnswer | undefined {
	if (request.status === undefined) return undefined

	const key = mockKey(request.method, request.url, request.requestBody?.data)
	const headers = (request.responseHeaders ?? []).filter(
		(header) => !DROPPED_HEADERS.has(header.name.toLowerCase()),
	)
	// A redirect hop answers with its status and Location; the browser then asks for the next hop.
	if (request.redirectUrl)
		return {
			key,
			status: request.status,
			headers: [
				...headers.filter((header) => header.name.toLowerCase() !== "location"),
				{ name: "Location", value: request.redirectUrl },
			],
			body: "",
		}

	const body = request.responseBody
	if (!body || body.truncated) return undefined

	return {
		key,
		status: request.status,
		headers,
		body: body.base64
			? body.data
			: bytesToBase64(new TextEncoder().encode(body.data)),
	}
}

/**
 * Method, URL without volatile query parameters, and the request body: a POST search or a GraphQL query (its
 * operation and variables are in the body) answers only the same request.
 */
export function mockKey(method: string, url: string, body?: string) {
	if (!URL.canParse(url)) return `${method} ${url} ${body ?? ""}`

	const parsed = new URL(url)
	const query = [...parsed.searchParams.entries()]
		.filter(([name]) => !VOLATILE_PARAMS.has(name))
		.sort(([a], [b]) => a.localeCompare(b))
		.map(([name, value]) => `${name}=${value}`)
		.join("&")

	return `${method} ${parsed.origin}${parsed.pathname}?${query} ${method === "GET" ? "" : (body ?? "")}`
}

/**
 * Answers in recorded order for each key: polling and a repeated search get their answers one by one, then the
 * last one again.
 */
export function createMockMatcher(answers: MockAnswer[]) {
	const byKey = new Map<string, MockAnswer[]>()
	for (const answer of answers)
		byKey.set(answer.key, [...(byKey.get(answer.key) ?? []), answer])
	const served = new Map<string, number>()

	return (method: string, url: string, body?: string) => {
		const key = mockKey(method, url, body)
		const list = byKey.get(key)
		if (!list) return undefined

		const index = served.get(key) ?? 0
		served.set(key, index + 1)

		return list[Math.min(index, list.length - 1)]
	}
}
