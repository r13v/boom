import { describe, expect, it } from "vitest"
import type { NetworkEvent } from "../../shared/report.ts"
import { toCurl } from "./curl.ts"

const request: NetworkEvent = {
	kind: "network",
	t: 0,
	requestId: "1",
	redirectHop: 0,
	url: "https://www.dev.shop.test/api/promo?code=it's",
	method: "POST",
	resourceType: "XHR",
	requestHeaders: [
		{ name: ":authority", value: "www.dev.shop.test" },
		{ name: "Cookie", value: "backend_api=f-TASK-1356" },
	],
	requestBody: {
		data: `{"name":"O'Brien"}`,
		base64: false,
		size: 18,
		truncated: false,
	},
}

describe("copy as cURL", () => {
	it("produces a shell-safe command with cookies and body and without HTTP/2 pseudo-headers", () => {
		const command = toCurl(request)

		expect(command).toContain(
			`'https://www.dev.shop.test/api/promo?code=it'\\''s'`,
		)
		expect(command).toContain(`-H 'Cookie: backend_api=f-TASK-1356'`)
		expect(command).toContain(`--data-raw '{"name":"O'\\''Brien"}'`)
		expect(command).not.toContain(":authority")
		expect(command).not.toContain("-X POST")
	})
})
