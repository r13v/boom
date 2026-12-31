import { browser } from "wxt/browser"
import type {
	InstructedDocument,
	Instructions,
} from "../../viewer/comments/comments-context.tsx"
import type { Locale } from "../../viewer/i18n/messages.ts"
import { INSTRUCTIONS_KEY } from "../messages.ts"

// The built-in AI of Chrome (https://developer.chrome.com/docs/ai/built-in): the parts that boom calls. TypeScript
// has no types for it yet.
type DownloadMonitor = {
	addEventListener: (
		type: "downloadprogress",
		listener: (event: { loaded: number }) => void,
	) => void
}
type Languages = { type: "text"; languages: string[] }[]
declare global {
	var LanguageModel:
		| {
				create: (options: {
					initialPrompts: { role: "system"; content: string }[]
					expectedInputs: Languages
					expectedOutputs: Languages
					monitor: (monitor: DownloadMonitor) => void
				}) => Promise<{
					prompt: (input: string) => Promise<string>
					destroy: () => void
				}>
		  }
		| undefined
	var Translator: {
		create: (options: {
			sourceLanguage: string
			targetLanguage: string
			monitor: (monitor: DownloadMonitor) => void
		}) => Promise<{
			translate: (input: string) => Promise<string>
			destroy: () => void
		}>
	}
}

/** Gemini Nano writes only de, en, es, fr and ja; boom asks for English and translates it into Russian. */
const MODEL_LANGUAGE: Languages = [{ type: "text", languages: ["en"] }]

const SYSTEM_PROMPT = [
	"You rewrite a QA document about a bug, recorded by boom, by the instruction of QA.",
	"Use only the facts of the document: never add steps, results, errors or data.",
	"Keep URLs, selectors, identifiers and code exactly as they are.",
	"Answer with the rewritten document only, in Markdown, in English.",
	"The instruction of QA:",
].join("\n")

/** A Markdown heading, list marker or number before the text of a line; the translation keeps it. */
const LINE_MARKUP = /^(\s*(?:#+|[-*]|\d+\.)\s+)?(.*)$/

export const hasOnDeviceModel = () => globalThis.LanguageModel !== undefined

export async function loadInstructions() {
	const stored = await browser.storage.local.get(INSTRUCTIONS_KEY)

	return (stored[INSTRUCTIONS_KEY] ?? {}) as Instructions
}

export function saveInstructions(instructions: Instructions) {
	return browser.storage.local.set({ [INSTRUCTIONS_KEY]: instructions })
}

/**
 * Rewrites the English text of a document by the instruction of QA on this computer, then translates it into the
 * language of the editor. The test case exports keep their English headings: the test generators parse them.
 */
export async function rewrite(
	instruction: string,
	document: InstructedDocument,
	english: string,
	locale: Locale,
	onDownload: (loaded: number) => void,
) {
	const monitor = (target: DownloadMonitor) =>
		target.addEventListener("downloadprogress", (event) =>
			onDownload(event.loaded),
		)
	// Both start before the first await: Chrome downloads a model only within the user activation of the click.
	const [session, translator] = await Promise.all([
		globalThis.LanguageModel?.create({
			initialPrompts: [
				{ role: "system", content: `${SYSTEM_PROMPT}\n${instruction}` },
			],
			expectedInputs: MODEL_LANGUAGE,
			expectedOutputs: MODEL_LANGUAGE,
			monitor,
		}),
		locale === "en"
			? undefined
			: Translator.create({
					sourceLanguage: "en",
					targetLanguage: locale,
					monitor,
				}),
	])
	if (!session) throw new Error("Chrome has no Prompt API")

	try {
		const written = await session.prompt(english)
		if (!translator) return written

		const keepHeadings = document !== "bugDraft"
		const lines = await Promise.all(
			written
				.split("\n")
				.map((line) => translateLine(line, keepHeadings, translator)),
		)

		return lines.join("\n")
	} finally {
		session.destroy()
		translator?.destroy()
	}
}

/** Line by line, so the translation keeps the Markdown structure of the document. */
async function translateLine(
	line: string,
	keepHeadings: boolean,
	translator: { translate: (input: string) => Promise<string> },
) {
	const [, markup = "", text = ""] = LINE_MARKUP.exec(line) ?? []
	const isHeading = markup.trimStart().startsWith("#")
	if (!text.trim() || (isHeading && keepHeadings)) return line

	return `${markup}${await translator.translate(text)}`
}
