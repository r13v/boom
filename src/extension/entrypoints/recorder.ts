import { defineUnlistedScript } from "wxt/utils/define-unlisted-script"
import { buildPlugins } from "../../plugins/registry.ts"
import { startRecorder } from "../../recorder/recorder.ts"

// The background injects this bundle through CDP Page.addScriptToEvaluateOnNewDocument; it runs in the page world.
export default defineUnlistedScript(() => startRecorder(window, buildPlugins))
