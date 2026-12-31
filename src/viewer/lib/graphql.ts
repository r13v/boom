import type { NetworkEvent } from "../../shared/report.ts"

type GraphqlRequest = { operationName?: unknown; query?: unknown }

const OPERATION = /^\s*(query|mutation|subscription)\s+([_A-Za-z]\w*)/
/** Skips parsing request bodies that cannot be GraphQL: a report holds hundreds of them, up to `MAX_BODY_BYTES` each. */
const GRAPHQL_FIELD = /"(query|operationName)"\s*:/

/**
 * Operations of a GraphQL request, such as `query TravelPolicy`: every request goes to one URL, so the operation
 * names it. Apollo sends `operationName` in the JSON body, a batch as an array, a GET request in the query string.
 */
export function graphqlOperations(request: NetworkEvent) {
	const operations = requestsOf(request).flatMap((body) => {
		const label = operationLabel(body)

		return label ? [label] : []
	})

	return operations.length > 0 ? operations.join(", ") : undefined
}

function requestsOf(request: NetworkEvent): GraphqlRequest[] {
	const body = request.requestBody
	if (body && !body.base64 && !body.truncated) {
		if (!GRAPHQL_FIELD.test(body.data)) return []

		const parsed = parseJson(body.data)
		const requests: unknown[] = Array.isArray(parsed) ? parsed : [parsed]

		return requests.filter(isObject)
	}
	if (!URL.canParse(request.url)) return []

	const { searchParams } = new URL(request.url)
	const query = searchParams.get("query") ?? undefined
	const operationName = searchParams.get("operationName") ?? undefined

	return query || operationName ? [{ query, operationName }] : []
}

function operationLabel({ operationName, query }: GraphqlRequest) {
	const match = typeof query === "string" ? OPERATION.exec(query) : null
	const name =
		typeof operationName === "string" && operationName
			? operationName
			: match?.[2]
	if (!name) return undefined

	// A persisted query sends only the name and a hash, so the operation type is unknown.
	return match ? `${match[1]} ${name}` : name
}

function parseJson(text: string): unknown {
	try {
		return JSON.parse(text)
	} catch {
		return undefined
	}
}

function isObject(value: unknown): value is GraphqlRequest {
	return typeof value === "object" && value !== null
}
