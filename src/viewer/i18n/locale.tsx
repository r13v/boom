import {
	createContext,
	type ReactNode,
	useContext,
	useEffect,
	useState,
} from "react"
import { IntlProvider, useIntl } from "react-intl"
import {
	LOCALES,
	type Locale,
	MESSAGES,
	storedLocale,
	storeLocale,
} from "./messages.ts"

const LocaleContext = createContext<(locale: Locale) => void>(() => {})

export function LocaleProvider({
	children,
	onChange,
}: {
	children: ReactNode
	/** Also told of the first locale, so a copy of the choice elsewhere starts in sync. */
	onChange?: (locale: Locale) => void
}) {
	const [locale, setLocale] = useState(storedLocale)

	useEffect(() => {
		document.documentElement.lang = locale
		onChange?.(locale)
	}, [locale, onChange])

	const choose = (next: Locale) => {
		setLocale(next)
		storeLocale(next)
	}

	return (
		<IntlProvider locale={locale} messages={MESSAGES[locale]}>
			<LocaleContext.Provider value={choose}>{children}</LocaleContext.Provider>
		</IntlProvider>
	)
}

/** EN | RU: each language names itself, so a reader of either finds it. */
export function LocaleSwitch() {
	const intl = useIntl()
	const choose = useContext(LocaleContext)

	return (
		<fieldset
			className="locale-switch"
			aria-label={intl.formatMessage({ id: "locale.label" })}
		>
			{LOCALES.map((locale) => (
				<button
					type="button"
					key={locale}
					lang={locale}
					aria-pressed={intl.locale === locale}
					title={LANGUAGE_NAMES[locale]}
					onClick={() => choose(locale)}
				>
					{locale.toUpperCase()}
				</button>
			))}
		</fieldset>
	)
}

const LANGUAGE_NAMES: Record<Locale, string> = {
	en: "English",
	ru: "Русский",
}
