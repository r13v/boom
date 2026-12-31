import type { eventWithTime } from "@rrweb/types"
import { record } from "rrweb"
import { RRWEB } from "../shared/replay-resources.ts"
import type { PerformanceEvent, RecordingLoad } from "../shared/report.ts"

/**
 * Periodic full rrweb snapshots let Instant Replay start close to the start of its window. The replay rebuilds the
 * whole DOM at each of them, and the rebuilt images blink, so they stay rare.
 */
export const CHECKOUT_EVERY_MS = 60_000

/**
 * Thresholds of the cost of the recording in the page, on the machine of QA. A full snapshot that long makes the
 * page stutter every checkout; one this long is a freeze that boom itself causes.
 */
const RECORDING_LOAD = {
	heavySnapshotMs: 150,
	heavyFlushMs: 50,
	degradeSnapshotMs: 500,
	/** A degraded recording takes a full snapshot this many times less often. */
	degradedCheckoutFactor: 4,
}

/**
 * Every input change: with `input: "last"` rrweb listens to `change` only, which Chrome fires when a field loses focus,
 * so the field that QA typed into last before the save stays empty in the replay.
 */
const FULL = {
	inlineStylesheet: true,
	sampling: { mousemove: 50, scroll: 150, input: "all" as const },
}
/**
 * Coarser scroll and no inlined stylesheets: the replay loses detail, the page keeps its speed. The mouse and the
 * inputs keep their rate: the snapshot is what costs, a coarser mouse jumps across the replay, and typing is small.
 */
const COARSE = {
	inlineStylesheet: false,
	sampling: { mousemove: 100, scroll: 1000, input: "all" as const },
}

/**
 * rrweb in the top document with its own checkouts. rrweb emits Meta before it serializes the page and FullSnapshot
 * after, so the time between them is the cost of the snapshot, also of the first one, which rrweb defers until the
 * document is interactive. Above `degradeSnapshotMs` the recording degrades once: rrweb restarts with `COARSE` options
 * and checkouts get rarer. `full` (a host where QA keeps the full recording) only warns. Network and console come
 * from CDP and stay complete.
 */
export function recordReplay(
	page: Window,
	emit: (event: eventWithTime) => void,
	sink: (event: PerformanceEvent) => void,
	full: boolean,
) {
	const { navigator } = page as Window & {
		navigator: Navigator & { deviceMemory?: number }
	}
	let level: RecordingLoad = "normal"
	let coarse = false
	let flushMs = 0
	let snapshotStarted: number | undefined
	let stop: (() => void) | undefined
	let timer = 0
	let checkoutMs = CHECKOUT_EVERY_MS

	const onEvent = (event: eventWithTime) => {
		if (event.type === RRWEB.meta) snapshotStarted = page.performance.now()
		emit(event)
		if (event.type !== RRWEB.fullSnapshot || snapshotStarted === undefined)
			return

		const snapshotMs = Math.round(page.performance.now() - snapshotStarted)
		snapshotStarted = undefined
		// rrweb is still inside its snapshot: a restart or the first checkout waits until it returns.
		page.setTimeout(() => report(snapshotMs))
	}
	const start = (options: typeof FULL) => {
		stop?.()
		page.clearInterval(timer)
		timer = 0
		stop = record({
			emit: onEvent,
			recordCrossOriginIframes: true,
			maskInputOptions: { password: true },
			...options,
		})
	}
	function report(snapshotMs: number) {
		const measured = levelOf(snapshotMs, flushMs)
		const next = full && measured === "degraded" ? "heavy" : measured
		if (rank(next) > rank(level)) level = next
		sink({
			kind: "performance",
			type: "recorder-load",
			t: Date.now(),
			snapshotMs,
			flushMs,
			level,
			...(full && { full: true }),
			...(navigator.hardwareConcurrency && {
				cores: navigator.hardwareConcurrency,
			}),
			...(navigator.deviceMemory && { memory: navigator.deviceMemory }),
		})
		flushMs = 0
		if (next === "degraded" && !coarse) {
			coarse = true
			checkoutMs = CHECKOUT_EVERY_MS * RECORDING_LOAD.degradedCheckoutFactor
			start(COARSE)
			return
		}
		// Checkouts start after the first snapshot: rrweb refuses one before it records.
		if (!timer)
			timer = page.setInterval(() => record.takeFullSnapshot(true), checkoutMs)
	}

	// In a loading document rrweb waits for `load`, and a new tab shows nothing in the replay while its images and
	// scripts load, although QA already sees the page. It starts at DOMContentLoaded of the window instead, after the
	// plugins that read the parsed page there, so the first moment of the replay has their snapshots.
	if (page.document.readyState === "loading")
		page.addEventListener("DOMContentLoaded", () => start(FULL), {
			once: true,
		})
	else start(FULL)

	return {
		/** The time of turning one batch into the binding payload. */
		noteFlush(ms: number) {
			flushMs = Math.max(flushMs, Math.round(ms))
		},
	}
}

function levelOf(snapshotMs: number, flushMs: number): RecordingLoad {
	if (snapshotMs >= RECORDING_LOAD.degradeSnapshotMs) return "degraded"
	if (
		snapshotMs >= RECORDING_LOAD.heavySnapshotMs ||
		flushMs >= RECORDING_LOAD.heavyFlushMs
	)
		return "heavy"

	return "normal"
}

const rank = (level: RecordingLoad) =>
	["normal", "heavy", "degraded"].indexOf(level)
