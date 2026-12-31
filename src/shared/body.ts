import { type Body, MAX_BODY_BYTES } from "./report.ts"

const BASE64_BYTES_PER_CHAR = 3 / 4

/** Builds a report body from a CDP body, cut to `maxBytes`; a cut binary body keeps only its size. */
export function toBody(
	data: string,
	base64: boolean,
	maxBytes = MAX_BODY_BYTES,
): Body {
	const size = base64
		? Math.floor(data.length * BASE64_BYTES_PER_CHAR)
		: new TextEncoder().encode(data).length
	if (size <= maxBytes) return { data, base64, size, truncated: false }
	if (base64) return { data: "", base64, size, truncated: true }

	return { data: data.slice(0, maxBytes), base64, size, truncated: true }
}
