import { browser } from "wxt/browser"
import { setRuntimePlugins } from "../../../plugins/registry.ts"
import { environmentFacts } from "../../../shared/environment.ts"
import {
	openPluginFrame,
	openPluginFrames,
} from "../../../shared/plugin-frames.ts"
import { readReportFile } from "../../../shared/report-archive.ts"
import type { OffscreenRequest } from "../../messages.ts"
import { PLUGIN_FRAME_URL } from "../../plugin-pages.ts"
import { getDownload } from "../../report/report-store.ts"
import {
	flushVideo,
	startVideo,
	stopVideo,
} from "../../video/video-recorder.ts"

/**
 * The service worker has no `URL.createObjectURL`, no `getUserMedia` and no document for a plugin frame: this
 * document turns a stored download archive into a blob URL for `chrome.downloads`, records the video of tabs, asks
 * the plugins for the facts of a stored archive and reads what a newer file of a linked plugin is.
 */

/** Runs the runtime plugins of a stored archive in frames of this document and asks every plugin for its facts. */
async function pluginFacts(key: string, locale: string) {
	const { report, plugins } = await readReportFile(await getDownload(key))
	const { frames } = await openPluginFrames(
		[...plugins.values()],
		PLUGIN_FRAME_URL,
		document.body,
	)
	try {
		setRuntimePlugins(
			frames.flatMap((frame) => frame.plugins.map(({ plugin }) => plugin)),
		)

		return await environmentFacts(report, { locale })
	} finally {
		setRuntimePlugins([])
		for (const frame of frames) frame.close()
	}
}

browser.runtime.onMessage.addListener(
	(message: OffscreenRequest, _sender, sendResponse) => {
		if (message.target !== "offscreen") return undefined

		const done = (task: Promise<unknown>) => {
			task.then(
				() => sendResponse(true),
				(error: unknown) => sendResponse({ error: String(error) }),
			)
			return true
		}
		if (message.type === "start-video") return done(startVideo(message))
		if (message.type === "flush-video") return done(flushVideo(message.tabId))
		if (message.type === "stop-video") return done(stopVideo(message.tabId))
		if (message.type === "environment-facts") {
			pluginFacts(message.key, message.locale).then(
				(facts) => sendResponse({ facts }),
				(error: unknown) => sendResponse({ error: String(error) }),
			)
			return true
		}
		if (message.type === "describe-plugin") {
			openPluginFrame(message.source, PLUGIN_FRAME_URL, document.body).then(
				(frame) => {
					frame.close()
					sendResponse({ plugins: frame.plugins.map(({ data }) => data) })
				},
				(error: unknown) => sendResponse({ error: String(error) }),
			)
			return true
		}
		if (message.type === "create-url") {
			getDownload(message.key)
				.then((file) => sendResponse(URL.createObjectURL(file)))
				.catch(() => sendResponse(undefined))
			return true
		}

		URL.revokeObjectURL(message.url)
		sendResponse(true)

		return undefined
	},
)
