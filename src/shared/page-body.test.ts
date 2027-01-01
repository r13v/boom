import { describe, expect, it } from "vitest"
import { mergePageBodies, type PageBodyMessage } from "./page-body.ts"
import type { NetworkEvent } from "./report.ts"

const URL_FINISH =
	"https://stage.p.shop.example/api/v2/orders/finish/?order_token=t"

function request(
	url: string,
	finishedAt: number,
	withBody = false,
): NetworkEvent {
	return {
		kind: "network",
		t: finishedAt - 100,
		requestId: url,
		redirectHop: 0,
		url,
		method: "POST",
		resourceType: "XHR",
		requestHeaders: [],
		status: 200,
		finishedAt,
		...(withBody && {
			responseBody: { data: "cdp", base64: false, size: 3, truncated: false },
		}),
		responseBodyError: withBody
			? undefined
			: "No resource with given identifier found",
	}
}

function pageBody(url: string, t: number, data: string): PageBodyMessage {
	return {
		kind: "page-body",
		t,
		url,
		method: "POST",
		status: 200,
		body: { data, base64: false, size: data.length, truncated: false },
	}
}

describe("page bodies", () => {
	it("fills a body that CDP lost from what the page read, and keeps a CDP body [REC-2]", () => {
		const lost = request(URL_FINISH, 10_000)
		const kept = request(
			"https://stage.p.shop.example/api/v2/orders/update/",
			9_000,
			true,
		)

		mergePageBodies(
			[lost, kept],
			[
				pageBody(URL_FINISH, 10_020, '{"status":"ok"}'),
				pageBody(kept.url, 9_010, "page"),
			],
		)

		expect(lost).toMatchObject({
			responseBody: { data: '{"status":"ok"}' },
			responseBodySource: "page",
		})
		expect(kept.responseBody?.data).toBe("cdp")
	})

	it("ignores a page body of the same URL from another moment [REC-2]", () => {
		const lost = request(URL_FINISH, 10_000)

		mergePageBodies([lost], [pageBody(URL_FINISH, 60_000, "late")])

		expect(lost.responseBody).toBeUndefined()
	})
})
