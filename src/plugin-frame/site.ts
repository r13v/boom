import { startPluginFrame } from "./main.ts"

// The script of `plugin-frame.html` on the site of the viewer; the extension builds its own from `main.ts`.
startPluginFrame(window)
