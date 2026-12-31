/**
 * A moment of a report in the viewer URL: `#t=83.4&event=12`, seconds on the player clock and the index of a request
 * in `events`, which the Network tab selects.
 */
export type Moment = { t: number; event?: number }

export function parseMomentHash(hash: string): Moment | undefined {
	const params = new URLSearchParams(hash.replace(/^#/, ""))
	const t = Number(params.get("t") ?? Number.NaN)
	if (!Number.isFinite(t) || t < 0) return undefined

	const event = Number(params.get("event") ?? Number.NaN)

	return Number.isInteger(event) && event >= 0 ? { t, event } : { t }
}

export function momentHash(ms: number, event?: number) {
	const t = `#t=${(Math.max(ms, 0) / 1000).toFixed(1)}`

	return event === undefined ? t : `${t}&event=${event}`
}

/** The viewer URL of a moment; the reader opens the same report file there. */
export function momentUrl(ms: number, event?: number) {
	return `${location.origin}${location.pathname}${momentHash(ms, event)}`
}

/** `1:23` or `1:02:03` as a word of its own; a date or a ratio such as `12:30:45:10` is not a time. */
const TIME_IN_TEXT = /(?<![\d:])(?:(\d{1,2}):)?(\d{1,2}):([0-5]\d)(?![\d:])/g

/** Text of a comment split into plain parts and times on the player clock, in milliseconds. */
export function splitTimes(text: string) {
	const parts: (string | { text: string; ms: number })[] = []
	let last = 0
	for (const match of text.matchAll(TIME_IN_TEXT)) {
		const [whole, hours, minutes, seconds] = match
		const ms =
			((Number(hours ?? 0) * 60 + Number(minutes)) * 60 + Number(seconds)) *
			1000
		if (match.index > last) parts.push(text.slice(last, match.index))
		parts.push({ text: whole, ms })
		last = match.index + whole.length
	}
	if (last < text.length) parts.push(text.slice(last))

	return parts
}
