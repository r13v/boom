import { dataLayerPlugin } from "./src/plugins/data-layer/record.ts"
import { mobxPlugin } from "./src/plugins/mobx/record.ts"
import { reduxPlugin } from "./src/plugins/redux/record.ts"
import { tanstackQueryPlugin } from "./src/plugins/tanstack-query/record.ts"
import { zustandPlugin } from "./src/plugins/zustand/record.ts"
import type { Plugin } from "./src/shared/plugin.ts"

/**
 * The plugins of this build. The order is the install order in the page, which matters for plugins that share a
 * global: zustand wraps the Redux DevTools accessor that redux defines.
 */
export const plugins: Plugin[] = [
	reduxPlugin,
	zustandPlugin,
	mobxPlugin,
	dataLayerPlugin,
	tanstackQueryPlugin,
]
