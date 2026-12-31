import { createIntl } from "react-intl"
import { describe, expect, it } from "vitest"
import { en } from "./en.ts"
import { LOCALES, MESSAGES, type MessageId } from "./messages.ts"

/** `{name}` or `{name, plural`; a branch body such as `one {step}` follows its plural or select key and is not one. */
const ARGUMENT =
	/(?<!(?:zero|one|two|few|many|other|opened|activated|closed|=\d+) )\{(\w+)(?:\s*,\s*(\w+))?/g

const TAG = /<(\w+)>/g

/**
 * The arguments of an English message: a plural or select gets a number, a rich text tag keeps its text, and the
 * others get a marker to find in the text.
 */
function valuesOf(message: string) {
	const tags = [...message.matchAll(TAG)].map(([, name = ""]) => [
		name,
		(chunks: string[]) => chunks.join(""),
	])
	const values = [...message.matchAll(ARGUMENT)].map(([, name = "", type]) => [
		name,
		type ? 2 : `⟦${name}⟧`,
	])

	return Object.fromEntries([...tags, ...values])
}

describe("messages", () => {
	it("format in every language with the arguments of the English text, and show each plain argument", () => {
		for (const locale of LOCALES) {
			const errors: unknown[] = []
			const intl = createIntl({
				locale,
				messages: MESSAGES[locale],
				onError: (error) => errors.push(error),
			})
			for (const id of Object.keys(en) as MessageId[]) {
				const values = valuesOf(en[id])
				const text = intl.formatMessage({ id }, values)
				const markers = Object.values(values).filter(
					(value) => typeof value === "string",
				)

				expect(errors, `${locale} ${id}`).toEqual([])
				for (const marker of markers)
					expect(text, `${locale} ${id}`).toContain(marker)
			}
		}
	})
})
