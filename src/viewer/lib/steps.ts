import type { ActionEvent, TabEvent } from "../../shared/report.ts"
import type { MessageId } from "../i18n/messages.ts"

/** The verb of a step before its element: `Clicked «Search»`. */
export const ACTION_VERBS: Record<ActionEvent["type"], MessageId> = {
	click: "step.click",
	input: "step.input",
	submit: "step.submit",
	keydown: "step.keydown",
}

/** A tab step with the tab name: `Switched to Tab 2 · Hotel`. */
export const TAB_VERBS: Record<TabEvent["action"], MessageId> = {
	opened: "step.tabOpened",
	activated: "step.tabActivated",
	closed: "step.tabClosed",
}
