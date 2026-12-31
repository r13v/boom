/**
 * CDP Network events carry `Network.MonotonicTime` (seconds since an arbitrary point, per target);
 * `requestWillBeSent` and the WebSocket handshake also carry `wallTime` (epoch seconds). The first such
 * event of a session fixes the offset for every later Network event of that session.
 * Runtime and Log timestamps are already epoch milliseconds and need no conversion.
 */
export function createNetworkClock() {
	const offsets = new Map<string, number>()

	return {
		observe(sessionKey: string, timestamp: number, wallTime: number) {
			if (!offsets.has(sessionKey))
				offsets.set(sessionKey, (wallTime - timestamp) * 1000)
		},
		toEpoch(sessionKey: string, timestamp: number) {
			const offset = offsets.get(sessionKey)

			// A Network event before any wallTime in its session does not happen in CDP; Date.now() keeps it visible.
			return offset === undefined ? Date.now() : timestamp * 1000 + offset
		},
	}
}

export type NetworkClock = ReturnType<typeof createNetworkClock>
