/** Leading and trailing call per window, so the state after the last change is always recorded. */
export function throttle(callback: () => void, windowMs: number) {
	let last = 0
	let timer: ReturnType<typeof setTimeout> | undefined

	return () => {
		const now = Date.now()
		const wait = last + windowMs - now
		if (wait <= 0) {
			last = now
			callback()
			return
		}
		clearTimeout(timer)
		timer = setTimeout(() => {
			last = Date.now()
			callback()
		}, wait)
	}
}
