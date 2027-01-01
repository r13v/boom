import { readFile } from "node:fs/promises"
import { expect, test } from "@playwright/test"
import { launchWithExtension, sendToBackground, tabIdOf } from "./extension.ts"

const PAGE = "http://localhost:4410/redux.html"

test.setTimeout(120_000)

/**
 * Chrome for Testing has no Gemini Nano: the stand-in model answers with a fixed case and keeps what boom sent;
 * the translator marks every text it gets.
 */
function stubBuiltInAi() {
	const model = {
		create: async (options: {
			initialPrompts: { content: string }[]
			monitor: (target: {
				addEventListener: (
					type: string,
					listener: (event: { loaded: number }) => void,
				) => void
			}) => void
		}) => {
			options.monitor({
				addEventListener: (_type, listener) => listener({ loaded: 0.5 }),
			})
			Object.assign(window, { sentSystem: options.initialPrompts[0]?.content })

			return {
				prompt: async (input: string) => {
					Object.assign(window, { sentDocument: input })

					return "# Promo is not applied\n\n## Steps\n1. Open the page"
				},
				destroy: () => {},
			}
		},
	}
	const translator = {
		create: async () => ({
			translate: async (text: string) => `ru:${text}`,
			destroy: () => {},
		}),
	}
	Object.defineProperty(window, "LanguageModel", { value: model })
	Object.defineProperty(window, "Translator", { value: translator })
}

test("an instruction rewrites the test case on the computer and keeps its English headings in Russian [RPT-13]", async () => {
	const harness = await launchWithExtension()
	await harness.context.addInitScript(stubBuiltInAi)
	const page = await harness.context.newPage()
	await page.goto(PAGE)
	const tabId = await tabIdOf(harness, PAGE)
	await sendToBackground(harness, { type: "arm", tabId, reload: true })
	await page.waitForLoadState("load")
	await page.click("#search")
	await page.waitForTimeout(1000)
	const [editor] = await Promise.all([
		harness.context.waitForEvent("page"),
		sendToBackground(harness, { type: "open-editor", tabId }),
	])
	await expect(editor.locator(".player-stage iframe")).toBeVisible()

	// Without an instruction the export has only the usual documents.
	await editor.locator(".tab", { hasText: "Actions" }).click()
	await editor.getByRole("button", { name: "Export steps" }).click()
	await expect(
		editor.getByRole("menuitem", { name: /by your instruction/ }),
	).toHaveCount(0)
	await editor.keyboard.press("Escape")

	await editor.getByRole("button", { name: "More report actions" }).click()
	await editor.getByRole("menuitem", { name: /Instructions for AI/ }).click()
	await editor
		.getByRole("textbox", { name: "Test case" })
		.fill("Short steps, no selectors")
	await editor.getByRole("button", { name: "Save", exact: true }).click()

	// The instruction outlives the editor tab.
	await editor.reload()
	await editor.getByRole("button", { name: "More report actions" }).click()
	await editor.getByRole("menuitem", { name: /Instructions for AI/ }).click()
	await expect(editor.getByRole("textbox", { name: "Test case" })).toHaveValue(
		"Short steps, no selectors",
	)
	await editor.getByRole("button", { name: "Cancel", exact: true }).click()

	await editor.getByRole("button", { name: "RU", exact: true }).click()
	await editor.locator(".tab", { hasText: "Шаги" }).click()
	await editor.getByRole("button", { name: "Экспорт шагов" }).click()
	const [download] = await Promise.all([
		editor.waitForEvent("download"),
		editor
			.getByRole("menuitem", { name: /Тест-кейс по вашей инструкции/ })
			.click(),
	])
	const written = await readFile((await download.path()) as string, "utf8")

	expect(written).toBe(
		"# Promo is not applied\n\n## Steps\n1. ru:Open the page",
	)
	// The model gets the usual case in English, whatever the editor language, and the instruction of QA.
	const sent = await editor.evaluate(() => ({
		system: (window as unknown as { sentSystem: string }).sentSystem,
		document: (window as unknown as { sentDocument: string }).sentDocument,
	}))
	expect(sent.system).toContain("Short steps, no selectors")
	expect(sent.document).toContain("## Steps")
	expect(sent.document).toContain("## Expected")

	await harness.close()
})
