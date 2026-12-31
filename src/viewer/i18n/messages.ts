import { createIntl } from "react-intl"
import { en } from "./en.ts"
import { ru } from "./ru.ts"

export type Locale = "en" | "ru"
export type MessageId = keyof typeof en

declare global {
	namespace FormatjsIntl {
		interface Message {
			ids: MessageId
		}
	}
}

export const MESSAGES: Record<Locale, Record<MessageId, string>> = { en, ru }
export const LOCALES = Object.keys(MESSAGES) as Locale[]

export const isLocale = (value: unknown): value is Locale =>
	LOCALES.includes(value as Locale)

/** Text outside React (the background, tests) gets the same messages that the provider gives. */
export function intlFor(locale: Locale) {
	return createIntl({ locale, messages: MESSAGES[locale] })
}

/** The choice of QA; the site and the extension pages (editor, popup) have their own origins, so each keeps its own. */
const STORAGE_KEY = "boom.locale"

/** English unless QA chose another language: the browser language does not pick it. */
export function storedLocale(): Locale {
	try {
		const value = localStorage.getItem(STORAGE_KEY)

		return isLocale(value) ? value : "en"
	} catch {
		return "en"
	}
}

export function storeLocale(locale: Locale) {
	try {
		localStorage.setItem(STORAGE_KEY, locale)
	} catch {}
}
