import type { IntlShape } from "react-intl"
import { ReportFileError } from "../../shared/report-codec.ts"

/** `m:ss` from milliseconds, as in the Jam player. */
export function formatOffset(ms: number) {
	const totalSeconds = Math.max(0, Math.floor(ms / 1000))
	const minutes = Math.floor(totalSeconds / 60)
	const seconds = String(totalSeconds % 60).padStart(2, "0")

	return `${minutes}:${seconds}`
}

export function formatBytes(bytes: number | undefined, intl: IntlShape) {
	if (bytes === undefined) return ""
	if (bytes < 1024)
		return intl.formatMessage({ id: "unit.bytes" }, { value: bytes })

	const tenths = { minimumFractionDigits: 1, maximumFractionDigits: 1 }
	if (bytes < 1024 * 1024)
		return intl.formatMessage(
			{ id: "unit.kilobytes" },
			{ value: intl.formatNumber(bytes / 1024, tenths) },
		)

	return intl.formatMessage(
		{ id: "unit.megabytes" },
		{ value: intl.formatNumber(bytes / 1024 / 1024, tenths) },
	)
}

export function pathOf(url: string) {
	if (!URL.canParse(url)) return url

	const { pathname, search } = new URL(url)

	return `${pathname}${search}`
}

export function copyText(text: string) {
	return navigator.clipboard.writeText(text)
}

/** Saves text as a file from a report opened with file://; a blob URL needs no network and no extension. */
export function saveFile(fileName: string, text: string, type: string) {
	const url = URL.createObjectURL(new Blob([text], { type }))
	const link = document.createElement("a")
	link.href = url
	link.download = fileName
	link.click()
	setTimeout(() => URL.revokeObjectURL(url), 0)
}

const FILE_PROBLEMS = {
	"not-report": "file.notReport",
	newer: "file.newer",
	damaged: "file.damaged",
	schema: "file.schema",
} as const

/** Why a report file did not open, in the viewer language; other errors keep their own text. */
export function openErrorText(reason: unknown, intl: IntlShape) {
	if (!(reason instanceof ReportFileError)) return String(reason)

	const file = reason.fileName ?? intl.formatMessage({ id: "file.unnamed" })

	return intl.formatMessage({ id: FILE_PROBLEMS[reason.problem] }, { file })
}
