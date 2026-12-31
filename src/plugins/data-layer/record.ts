import type { Plugin } from "../../shared/plugin.ts"

type Push = (...items: unknown[]) => number

/**
 * Analytics events that the page pushes into `window.dataLayer` (GTM format): `shop.click`, `ost.rates2` with
 * `search_uuid`. QA checks analytics only through this array, so every push is an event next to its action.
 *
 * GTM replaces `dataLayer.push` with its own function that calls the push it read before. `push` is an accessor
 * on the array: the setter keeps the page function, the getter wraps it. GTM's function then calls our earlier
 * wrapper, so only the outermost call records.
 */
export const dataLayerPlugin: Plugin = {
	name: "data-layer",
	version: "1",
	record(context, page) {
		const target = page as Window & { dataLayer?: unknown }
		const wrapped = new WeakSet<object>()
		let current = target.dataLayer
		let depth = 0
		const record = context.guard(
			(items: unknown[]) => {
				for (const item of items) context.emit("push", item)
			},
			() => {},
		)

		const wrap = (layer: unknown) => {
			if (!Array.isArray(layer) || wrapped.has(layer)) return

			wrapped.add(layer)
			record([...layer])
			let pagePush: Push = layer.push
			const wrappers = new WeakMap<Push, Push>()
			const wrapperOf = (push: Push) => {
				const existing = wrappers.get(push)
				if (existing) return existing

				const wrapper: Push = (...items) => {
					depth++
					try {
						const length = push.apply(layer, items)
						if (depth === 1) record(items)

						return length
					} finally {
						depth--
					}
				}
				wrappers.set(push, wrapper)

				return wrapper
			}

			Object.defineProperty(layer, "push", {
				configurable: true,
				get: () => wrapperOf(pagePush),
				set: (push: Push) => {
					pagePush = push
				},
			})
		}

		wrap(current)
		Object.defineProperty(page, "dataLayer", {
			configurable: true,
			get: () => current,
			set: (value) => {
				current = value
				wrap(value)
			},
		})
	},
}
