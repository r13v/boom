import { toBody } from "../shared/body.ts"
import type { PageBodyMessage } from "../shared/page-body.ts"
import { MAX_BODY_BYTES } from "../shared/report.ts"

const TEXT_TYPE = /json|text\//i
const REQUEST = Symbol("boom.request")

type TrackedRequest = XMLHttpRequest & {
	[REQUEST]?: { method: string; url: string }
}

/**
 * Keeps the bodies of same-origin fetch and XHR responses that the page reads. CDP loses some bodies (keepalive
 * requests, some requests before a navigation); the background uses these only when CDP has none.
 */
export function recordPageBodies(
	page: Window,
	send: (message: PageBodyMessage) => void,
) {
	const isSameOrigin = (url: string) =>
		URL.canParse(url, page.location.href) &&
		new URL(url, page.location.href).origin === page.location.origin
	const emit = (method: string, url: string, status: number, text: string) =>
		send({
			kind: "page-body",
			t: Date.now(),
			url: new URL(url, page.location.href).href,
			method: method.toUpperCase(),
			status,
			body: toBody(text, false),
		})

	const originalFetch = page.fetch
	page.fetch = function fetch(
		this: unknown,
		input: RequestInfo | URL,
		init?: RequestInit,
	) {
		const response = originalFetch.call(this, input, init)
		const url = input instanceof Request ? input.url : String(input)
		const method =
			init?.method ?? (input instanceof Request ? input.method : "GET")
		if (isSameOrigin(url)) {
			response
				.then(async (result) => {
					const length = Number(result.headers.get("content-length") ?? 0)
					if (
						!TEXT_TYPE.test(result.headers.get("content-type") ?? "") ||
						length > MAX_BODY_BYTES
					)
						return
					emit(
						method,
						result.url || url,
						result.status,
						await result.clone().text(),
					)
				})
				.catch(() => {})
		}

		return response
	}

	const { prototype } = (page as Window & typeof globalThis).XMLHttpRequest
	const { open, send: sendRequest } = prototype
	prototype.open = function (
		this: TrackedRequest,
		method: string,
		url: string | URL,
		...rest: unknown[]
	) {
		this[REQUEST] = { method, url: String(url) }
		return (open as (...args: unknown[]) => void).call(
			this,
			method,
			url,
			...rest,
		)
	}
	prototype.send = function (
		this: TrackedRequest,
		body?: Document | XMLHttpRequestBodyInit | null,
	) {
		const request = this[REQUEST]
		if (request && isSameOrigin(request.url)) {
			this.addEventListener("loadend", () => {
				if (!TEXT_TYPE.test(this.getResponseHeader("content-type") ?? ""))
					return
				if (this.responseType === "" || this.responseType === "text")
					emit(
						request.method,
						this.responseURL || request.url,
						this.status,
						this.responseText,
					)
				else if (this.responseType === "json")
					emit(
						request.method,
						this.responseURL || request.url,
						this.status,
						JSON.stringify(this.response),
					)
			})
		}

		return sendRequest.call(this, body)
	}
}
