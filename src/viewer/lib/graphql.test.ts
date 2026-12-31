import { describe, expect, it } from "vitest"
import { toBody } from "../../shared/body.ts"
import type { NetworkEvent } from "../../shared/report.ts"
import { graphqlOperations } from "./graphql.ts"

function request(url: string, body?: unknown): NetworkEvent {
	return {
		kind: "network",
		t: 0,
		requestId: "1",
		redirectHop: 0,
		url,
		method: body === undefined ? "GET" : "POST",
		resourceType: "Fetch",
		requestHeaders: [],
		...(body !== undefined && {
			requestBody: toBody(JSON.stringify(body), false),
		}),
	}
}

describe("graphqlOperations", () => {
	it("names the operation of every request that goes to the one GraphQL URL", () => {
		expect(
			graphqlOperations(
				request("https://avia.example/graphql", {
					operationName: "TravelPolicy",
					query: "query TravelPolicy($count: Int) { travelPolicy { id } }",
					variables: { count: 1 },
				}),
			),
		).toBe("query TravelPolicy")
		expect(
			graphqlOperations(
				request("https://avia.example/graphql", [
					{ query: "mutation BookOrder { book { id } }" },
					{ operationName: "Offers", extensions: { persistedQuery: {} } },
				]),
			),
		).toBe("mutation BookOrder, Offers")
		expect(
			graphqlOperations(
				request(
					"https://avia.example/graphql?operationName=Offers&query=query%20Offers%20%7B%20a%20%7D",
				),
			),
		).toBe("query Offers")
	})

	it("leaves other requests with a query parameter or field unnamed", () => {
		expect(
			graphqlOperations(
				request("https://shop.example/api/site/multicomplete.json?query=Sochi"),
			),
		).toBeUndefined()
		expect(
			graphqlOperations(
				request("https://shop.example/search", { query: "Sochi" }),
			),
		).toBeUndefined()
	})
})
