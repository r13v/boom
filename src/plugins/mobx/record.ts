import type { Plugin } from "../../shared/plugin.ts"

type SpyEvent = {
	type: string
	name?: string
	debugObjectName?: string
	spyReportStart?: boolean
}
type MobxApi = { spy(listener: (event: SpyEvent) => void): () => void }
type DevtoolsHook = { injectMobx(mobx: MobxApi): void }

/** Spy event types that mean a user-visible change; `report-end` and reaction runs repeat them. */
const RECORDED_TYPES = new Set(["action", "update", "add", "delete", "splice"])

/**
 * MobX 6 calls `__MOBX_DEVTOOLS_GLOBAL_HOOK__.injectMobx` when it loads, in development and production builds.
 * `spy` reports only in development builds; a production site needs the `__QA_REC__` bridge instead.
 */
export const mobxPlugin: Plugin = {
	name: "mobx",
	version: "1",
	record(context, page) {
		const hookWindow = page as Window & {
			__MOBX_DEVTOOLS_GLOBAL_HOOK__?: DevtoolsHook
		}
		const realHook = hookWindow.__MOBX_DEVTOOLS_GLOBAL_HOOK__

		const record = context.guard(
			(event: SpyEvent) => {
				if (!RECORDED_TYPES.has(event.type)) return

				context.emit(event.type, { name: event.debugObjectName ?? event.name })
			},
			() => {},
		)

		hookWindow.__MOBX_DEVTOOLS_GLOBAL_HOOK__ = {
			injectMobx(mobx) {
				mobx.spy(record)
				realHook?.injectMobx(mobx)
			},
		}
	},
}
