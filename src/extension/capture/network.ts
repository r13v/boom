import { toBody } from "../../shared/body.ts"
import {
	type Header,
	MAX_ASSET_BYTES,
	type NetworkEvent,
	type ReplayAsset,
	type WebSocketEvent,
} from "../../shared/report.ts"
import type { NetworkClock } from "./clock.ts"

/** Resource types whose response body the report keeps for debugging. */
const BODY_TYPES = new Set([
	"XHR",
	"Fetch",
	"Document",
	"EventSource",
	"Other",
	"Preflight",
])
/** Resource types that the offline replay needs: the viewer serves them instead of the stand. */
const ASSET_TYPES = new Set(["Image", "Font", "Stylesheet"])

type CdpHeaders = Record<string, string>
type RequestExtraInfo = {
	requestId: string
	headers: CdpHeaders
	associatedCookies?: { cookie: { name: string }; blockedReasons: string[] }[]
}
type ResponseExtraInfo = {
	requestId: string
	headers: CdpHeaders
	blockedCookies?: {
		cookie?: { name: string }
		cookieLine: string
		blockedReasons: string[]
	}[]
}

/**
 * A cookie of another path, domain, port or scheme does not belong to the request, whatever else Chrome lists for it:
 * Chromium checks the path and the SameSite rule independently (`CookieBase::IncludeForRequestURL`).
 */
const NOT_FOR_THIS_URL = new Set([
	"NotOnPath",
	"DomainMismatch",
	"PortMismatch",
	"SchemeMismatch",
])
type CdpRequest = {
	url: string
	method: string
	headers: CdpHeaders
	postData?: string
	hasPostData?: boolean
}
type CdpTiming = Omit<NonNullable<NetworkEvent["timing"]>, "startedAt"> & {
	/** `Network.MonotonicTime` in seconds. */
	requestTime: number
}
type CdpResponse = {
	url: string
	status: number
	statusText: string
	headers: CdpHeaders
	mimeType: string
	timing?: CdpTiming
	protocol?: string
	remoteIPAddress?: string
	remotePort?: number
	fromDiskCache?: boolean
	fromServiceWorker?: boolean
	fromPrefetchCache?: boolean
}

export type SendCommand = <Result>(
	method: string,
	params?: object,
) => Promise<Result>

/**
 * Turns CDP Network events of a tab and its child sessions (`sessionKey` is the CDP sessionId, empty for the tab)
 * into report events. Bodies are read on `loadingFinished`: after a navigation or buffer eviction
 * `Network.getResponseBody` fails, so Instant Replay cannot read them at save time.
 */
export function createNetworkCollector(
	clock: NetworkClock,
	emit: (event: NetworkEvent | WebSocketEvent) => void,
) {
	/** Hops of each request in order; a redirect keeps its requestId, so one key holds several hops. */
	const hops = new Map<string, NetworkEvent[]>()
	/** Which hops already carry the headers on the wire from ExtraInfo. */
	const wire = new WeakMap<
		NetworkEvent,
		{ request: boolean; response: boolean }
	>()
	/** ExtraInfo that arrived before the hop it belongs to. */
	const earlyRequestExtras = new Map<string, RequestExtraInfo[]>()
	const earlyResponseExtras = new Map<string, ResponseExtraInfo[]>()
	const assets = new Map<string, ReplayAsset>()
	const assetLoadedAt = new Map<string, number>()
	const sockets = new Map<string, string>()

	const keyOf = (sessionKey: string, requestId: string) =>
		`${sessionKey}:${requestId}`
	const current = (key: string) => hops.get(key)?.at(-1)
	const wireOf = (event: NetworkEvent) => {
		const flags = wire.get(event) ?? { request: false, response: false }
		wire.set(event, flags)

		return flags
	}

	function onRequestWillBeSent(
		sessionKey: string,
		params: RequestWillBeSent,
		send: SendCommand,
	) {
		clock.observe(sessionKey, params.timestamp, params.wallTime)
		const key = keyOf(sessionKey, params.requestId)
		const previous = current(key)
		if (previous && params.redirectResponse) {
			applyResponse(sessionKey, previous, params.redirectResponse)
			previous.redirectUrl = params.request.url
			previous.finishedAt = clock.toEpoch(sessionKey, params.timestamp)
			emit(previous)
		}

		const { request } = params
		const event: NetworkEvent = {
			kind: "network",
			t: clock.toEpoch(sessionKey, params.timestamp),
			...(sessionKey && { sessionId: sessionKey }),
			...(params.frameId && { frameId: params.frameId }),
			requestId: params.requestId,
			redirectHop: hops.get(key)?.length ?? 0,
			url: request.url,
			method: request.method,
			resourceType: params.type ?? "Other",
			requestHeaders: toHeaders(request.headers),
			...(request.postData !== undefined && {
				requestBody: toBody(request.postData, false),
			}),
		}
		hops.set(key, [...(hops.get(key) ?? []), event])
		const earlyRequest = earlyRequestExtras.get(key)?.shift()
		if (earlyRequest) applyWireRequest(event, earlyRequest)
		const earlyResponse = earlyResponseExtras.get(key)?.shift()
		if (earlyResponse) applyWireResponse(event, earlyResponse)

		if (request.hasPostData && request.postData === undefined) {
			send<{ postData: string }>("Network.getRequestPostData", {
				requestId: params.requestId,
			})
				.then(({ postData }) => {
					event.requestBody = toBody(postData, false)
				})
				.catch(() => {})
		}
	}

	/**
	 * ExtraInfo carries the headers on the wire, including Cookie and Set-Cookie, which the page-level events hide.
	 * It may arrive before or after its main event, so it goes to the first hop of the request without it.
	 */
	function onRequestExtraInfo(sessionKey: string, params: RequestExtraInfo) {
		const key = keyOf(sessionKey, params.requestId)
		const hop = hops.get(key)?.find((event) => !wireOf(event).request)
		if (hop) applyWireRequest(hop, params)
		else
			earlyRequestExtras.set(key, [
				...(earlyRequestExtras.get(key) ?? []),
				params,
			])
	}

	function onResponseExtraInfo(sessionKey: string, params: ResponseExtraInfo) {
		const key = keyOf(sessionKey, params.requestId)
		const hop = hops.get(key)?.find((event) => !wireOf(event).response)
		if (hop) applyWireResponse(hop, params)
		else
			earlyResponseExtras.set(key, [
				...(earlyResponseExtras.get(key) ?? []),
				params,
			])
	}

	function onResponseReceived(
		sessionKey: string,
		params: { requestId: string; type?: string; response: CdpResponse },
	) {
		const event = current(keyOf(sessionKey, params.requestId))
		if (!event) return

		applyResponse(sessionKey, event, params.response)
		if (params.type) event.resourceType = params.type
	}

	function applyWireRequest(event: NetworkEvent, extra: RequestExtraInfo) {
		event.requestHeaders = toHeaders(extra.headers)
		const blocked = (extra.associatedCookies ?? []).flatMap(
			({ cookie, blockedReasons }) =>
				blockedReasons.length === 0 ||
				blockedReasons.some((reason) => NOT_FOR_THIS_URL.has(reason))
					? []
					: [{ name: cookie.name, reasons: blockedReasons }],
		)
		if (blocked.length) event.blockedCookies = blocked
		wireOf(event).request = true
	}

	function applyWireResponse(event: NetworkEvent, extra: ResponseExtraInfo) {
		event.responseHeaders = toHeaders(extra.headers)
		const rejected = (extra.blockedCookies ?? []).map(
			({ cookie, cookieLine, blockedReasons }) => ({
				name: cookie?.name ?? cookieLine.split("=")[0] ?? "",
				reasons: blockedReasons,
			}),
		)
		if (rejected.length) event.rejectedCookies = rejected
		wireOf(event).response = true
	}

	/** Page-level response fields; headers from ExtraInfo stay when they arrived first. */
	function applyResponse(
		sessionKey: string,
		event: NetworkEvent,
		response: CdpResponse,
	) {
		const { responseHeaders, ...fields } = responseFields(response, (time) =>
			clock.toEpoch(sessionKey, time),
		)
		Object.assign(event, fields)
		if (!wireOf(event).response) event.responseHeaders = responseHeaders
	}

	function finish(key: string) {
		const event = current(key)
		hops.delete(key)
		earlyRequestExtras.delete(key)
		earlyResponseExtras.delete(key)

		return event
	}

	async function onLoadingFinished(
		sessionKey: string,
		params: LoadingFinished,
		send: SendCommand,
	) {
		const event = finish(keyOf(sessionKey, params.requestId))
		if (!event) return

		event.encodedDataLength = params.encodedDataLength
		event.finishedAt = clock.toEpoch(sessionKey, params.timestamp)
		const wantsBody = BODY_TYPES.has(event.resourceType)
		const wantsAsset = ASSET_TYPES.has(event.resourceType)
		if (wantsBody || wantsAsset) {
			// How late the worker asks for the body after the response ended; Chrome may drop it by then.
			const lag = Math.round(Date.now() - event.finishedAt)
			const body = await send<{ body: string; base64Encoded: boolean }>(
				"Network.getResponseBody",
				{
					requestId: params.requestId,
				},
			).catch((error: unknown) =>
				error instanceof Error ? error : new Error(String(error)),
			)
			if (wantsBody) event.responseBodyDelay = lag
			if (body instanceof Error) {
				if (wantsBody) event.responseBodyError = body.message
			} else {
				if (wantsBody)
					event.responseBody = toBody(body.body, body.base64Encoded)
				if (wantsAsset)
					addAsset(event.url, event.mimeType, body.body, body.base64Encoded)
			}
		}

		emit(event)
	}

	function onLoadingFailed(sessionKey: string, params: LoadingFailed) {
		const event = finish(keyOf(sessionKey, params.requestId))
		if (!event) return

		event.finishedAt = clock.toEpoch(sessionKey, params.timestamp)
		event.failed = {
			errorText: params.errorText,
			canceled: params.canceled ?? false,
			...(params.blockedReason && { blockedReason: params.blockedReason }),
			...(params.corsErrorStatus && {
				corsError: {
					error: params.corsErrorStatus.corsError,
					parameter: params.corsErrorStatus.failedParameter,
				},
			}),
		}
		emit(event)
	}

	function addAsset(
		url: string,
		mimeType: string | undefined,
		data: string,
		base64: boolean,
	) {
		const body = toBody(data, base64, MAX_ASSET_BYTES)
		if (body.truncated || assets.has(url)) return

		assetLoadedAt.set(url, Date.now())
		assets.set(url, {
			url,
			mimeType: mimeType ?? "application/octet-stream",
			body,
		})
	}

	/**
	 * Responses that arrived while the debugger was away have no body, and rrweb cannot inline a cross-origin
	 * stylesheet, so the replay would lose the styles of the page. The renderer still keeps the files of the
	 * document: `Page.getResourceContent` reads them without a network request.
	 */
	async function recoverAssets(send: SendCommand) {
		const { frameTree } = await send<{ frameTree: FrameResourceTree }>(
			"Page.getResourceTree",
		)
		const missing = missingAssets(frameTree, (url) => assets.has(url))
		for (const { frameId, url, mimeType } of missing) {
			const content = await send<{ content: string; base64Encoded: boolean }>(
				"Page.getResourceContent",
				{ frameId, url },
			).catch(() => undefined)
			if (content)
				addAsset(url, mimeType, content.content, content.base64Encoded)
		}

		return missing.length
	}

	function onWebSocket(
		sessionKey: string,
		method: string,
		params: WebSocketParams,
	) {
		if (method === "Network.webSocketCreated" && params.url) {
			sockets.set(keyOf(sessionKey, params.requestId), params.url)
			return
		}
		if (
			method === "Network.webSocketWillSendHandshakeRequest" &&
			params.wallTime !== undefined &&
			params.timestamp !== undefined
		) {
			clock.observe(sessionKey, params.timestamp, params.wallTime)
		}

		const direction = socketDirection(method)
		if (!direction) return

		const frame = params.response
		emit({
			kind: "websocket",
			t:
				params.timestamp === undefined
					? Date.now()
					: clock.toEpoch(sessionKey, params.timestamp),
			...(sessionKey && { sessionId: sessionKey }),
			requestId: params.requestId,
			url: sockets.get(keyOf(sessionKey, params.requestId)) ?? "",
			direction,
			...(frame && { data: toBody(frame.payloadData, frame.opcode === 2) }),
		})
	}

	/** Requests that did not finish before the save: the report shows them without a response. */
	function unfinished() {
		return [...hops.values()].flatMap((requestHops) => requestHops.at(-1) ?? [])
	}

	return {
		onRequestWillBeSent,
		onRequestExtraInfo,
		onResponseReceived,
		onResponseExtraInfo,
		onLoadingFinished,
		onLoadingFailed,
		onWebSocket,
		unfinished,
		recoverAssets,
		assets: () => [...assets.values()],
		/**
		 * Drops assets that no buffered DOM event references any more; photos of a long session would fill the worker
		 * memory. Assets loaded after `recentSince` stay: the DOM event that references them may still be in the page queue.
		 */
		retainAssets(kept: ReplayAsset[], recentSince: number) {
			const keep = new Set(kept.map((asset) => asset.url))
			for (const url of assets.keys()) {
				if (keep.has(url) || (assetLoadedAt.get(url) ?? 0) >= recentSince)
					continue
				assets.delete(url)
				assetLoadedAt.delete(url)
			}
		},
	}
}

type RequestWillBeSent = {
	requestId: string
	frameId?: string
	type?: string
	timestamp: number
	wallTime: number
	request: CdpRequest
	redirectResponse?: CdpResponse
}
type LoadingFinished = {
	requestId: string
	timestamp: number
	encodedDataLength: number
}
type LoadingFailed = {
	requestId: string
	timestamp: number
	errorText: string
	canceled?: boolean
	blockedReason?: string
	corsErrorStatus?: { corsError: string; failedParameter: string }
}
type FrameResourceTree = {
	frame: { id: string }
	resources: {
		url: string
		type: string
		mimeType: string
		failed?: boolean
		canceled?: boolean
	}[]
	childFrames?: FrameResourceTree[]
}

/** Loaded replay resources of a frame and its same-process child frames that the collector has no body for. */
function missingAssets(
	tree: FrameResourceTree,
	has: (url: string) => boolean,
): { frameId: string; url: string; mimeType: string }[] {
	const own = tree.resources
		.filter(
			(resource) =>
				ASSET_TYPES.has(resource.type) &&
				!resource.failed &&
				!resource.canceled &&
				!has(resource.url),
		)
		.map(({ url, mimeType }) => ({ frameId: tree.frame.id, url, mimeType }))
	const children = (tree.childFrames ?? []).flatMap((child) =>
		missingAssets(child, has),
	)

	return [...own, ...children]
}

type WebSocketParams = {
	requestId: string
	url?: string
	timestamp?: number
	wallTime?: number
	response?: { opcode: number; payloadData: string }
}

function socketDirection(
	method: string,
): WebSocketEvent["direction"] | undefined {
	if (method === "Network.webSocketHandshakeResponseReceived") return "open"
	if (method === "Network.webSocketFrameSent") return "sent"
	if (method === "Network.webSocketFrameReceived") return "received"
	if (method === "Network.webSocketClosed") return "close"
	if (method === "Network.webSocketFrameError") return "error"

	return undefined
}

function responseFields(
	response: CdpResponse,
	toEpoch: (monotonicSeconds: number) => number,
) {
	const { requestTime, ...phases } = response.timing ?? { requestTime: 0 }
	const servedFrom = servedFromOf(response)

	return {
		status: response.status,
		statusText: response.statusText,
		responseHeaders: toHeaders(response.headers),
		mimeType: response.mimeType,
		...(response.timing && {
			timing: {
				startedAt: toEpoch(requestTime),
				...phases,
			} as NetworkEvent["timing"],
		}),
		...(response.protocol && { protocol: response.protocol }),
		...(response.remoteIPAddress && {
			remoteAddress: formatAddress(
				response.remoteIPAddress,
				response.remotePort,
			),
		}),
		...(servedFrom && { servedFrom }),
	}
}

function servedFromOf(response: CdpResponse): NetworkEvent["servedFrom"] {
	if (response.fromServiceWorker) return "service-worker"
	if (response.fromPrefetchCache) return "prefetch-cache"
	if (response.fromDiskCache) return "disk-cache"

	return undefined
}

function toHeaders(headers: CdpHeaders): Header[] {
	return Object.entries(headers).map(([name, value]) => ({ name, value }))
}

/** `host:port`; an IPv6 host goes in brackets so that the port stays separable. */
function formatAddress(ip: string, port: number | undefined) {
	const host = ip.includes(":") ? `[${ip}]` : ip

	return port === undefined ? host : `${host}:${port}`
}
