import { defineUnlistedScript } from "wxt/utils/define-unlisted-script"
import { startPluginFrame } from "../../plugin-frame/main.ts"

// The script of `plugin-frame.html`, the page of the plugin frame in the extension.
export default defineUnlistedScript(() => startPluginFrame(window))
