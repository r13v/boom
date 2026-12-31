const CHUNK = 0x8000

type NativeBase64 = {
	toBase64?: () => string
}
type NativeFromBase64 = {
	fromBase64?: (base64: string) => Uint8Array<ArrayBuffer>
}

/**
 * Chrome 140+ and Node 25+ encode natively, which matters for attachments of tens of megabytes. The fallback is
 * chunked: spreading a large array into String.fromCharCode overflows the call stack.
 */
export function bytesToBase64(bytes: Uint8Array) {
	const native = (bytes as Uint8Array & NativeBase64).toBase64
	if (native) return native.call(bytes)

	let binary = ""
	for (let offset = 0; offset < bytes.length; offset += CHUNK) {
		binary += String.fromCharCode(...bytes.subarray(offset, offset + CHUNK))
	}

	return btoa(binary)
}

export function base64ToBytes(base64: string): Uint8Array<ArrayBuffer> {
	const native = (Uint8Array as unknown as NativeFromBase64).fromBase64
	if (native) return native(base64)

	const binary = atob(base64)

	return Uint8Array.from(binary, (char) => char.charCodeAt(0))
}
