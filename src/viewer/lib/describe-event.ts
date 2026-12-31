import type { IntlShape } from "react-intl"
import type { ReportEvent } from "../../shared/report.ts"
import type { MessageId } from "../i18n/messages.ts"
import { pathOf } from "./format.ts"
import { ACTION_VERBS } from "./steps.ts"

/** One line about an event, for a comment target: what QA commented on. */
export function describeEvent(event: ReportEvent, intl: IntlShape) {
	const say = (id: MessageId, values?: Record<string, string | number>) =>
		intl.formatMessage({ id }, values)

	switch (event.kind) {
		case "network":
			return `${event.method} ${pathOf(event.url)} → ${event.status ?? event.failed?.errorText ?? "…"}`
		case "websocket":
			return `WebSocket ${event.direction} ${pathOf(event.url)}`
		case "console":
			return `console.${event.level}: ${event.text.split("\n")[0] ?? ""}`
		case "action":
			return say("step.withLabel", {
				verb: say(ACTION_VERBS[event.type]),
				label: event.label,
			})
		case "key":
			return say("event.key", { key: event.key })
		case "navigation":
			return say("event.navigation", { url: event.url })
		case "tab":
			return say("event.tab", { number: event.tab + 1, action: event.action })
		case "plugin":
			return `${event.plugin} ${event.type}`
		case "snapshot":
			return `${event.plugin} ${event.key}`
		case "plugin-error":
			return say("event.pluginError", {
				plugin: event.plugin,
				message: event.message,
			})
		case "issue":
			return say("event.issue", { code: event.code })
		case "performance":
			return event.type === "long-frame"
				? say("event.longFrame", { ms: event.duration })
				: event.type
		case "screenshot":
			return say("event.screenshot", { trigger: event.trigger })
		case "video":
			return say("event.video")
		case "dom":
			return say("event.replay")
	}
}
