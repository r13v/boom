import { describe, expect, it, vi } from "vitest"
import { installPlugins } from "../../recorder/plugin-host.ts"
import type { ReportEvent } from "../../shared/report.ts"
import { mobxPlugin } from "./record.ts"

describe("mobx plugin", () => {
	it("records actions through the devtools hook that MobX calls when it loads", async () => {
		const events: ReportEvent[] = []
		// MobX reads the hook as a global identifier, so the page here is the test global scope.
		installPlugins([mobxPlugin], globalThis as unknown as Window, (event) =>
			events.push(event),
		)
		vi.resetModules()
		const { action, makeAutoObservable } = await import("mobx")

		class Cart {
			items = 0
			constructor() {
				makeAutoObservable(this, { add: action })
			}
			add() {
				this.items += 1
			}
		}
		new Cart().add()
		Reflect.deleteProperty(globalThis, "__MOBX_DEVTOOLS_GLOBAL_HOOK__")

		const recorded = events.filter((event) => event.kind === "plugin")

		expect(recorded.some((event) => event.type === "action")).toBe(true)
		expect(recorded.some((event) => event.type === "update")).toBe(true)
	})
})
