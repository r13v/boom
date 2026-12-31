import { useEffect, useRef, useState } from "react"
import { FormattedMessage, useIntl } from "react-intl"
import type {
	InstructedDocument,
	InstructionControls,
	Instructions,
} from "./comments/comments-context.tsx"
import { intlFor } from "./i18n/messages.ts"

const DOCUMENTS: InstructedDocument[] = ["bugDraft", "testCase", "businessCase"]

/** The model writes English, so the documents for it are built in English (`InstructionControls.rewrite`). */
export const englishIntl = intlFor("en")

/** One field per document; an empty field keeps the usual document. */
export function InstructionsDialog({
	controls,
	onClose,
}: {
	controls: InstructionControls
	onClose: () => void
}) {
	const intl = useIntl()
	const dialog = useRef<HTMLDialogElement>(null)
	const [draft, setDraft] = useState<Instructions>(controls.saved)
	useEffect(() => dialog.current?.showModal(), [])

	const save = () => {
		const filled = Object.entries(draft).filter(([, text]) => text?.trim())
		controls.onSave(Object.fromEntries(filled))
	}

	return (
		<dialog
			ref={dialog}
			className="keys-help instructions"
			aria-label={intl.formatMessage({ id: "instructions.title" })}
			onClose={onClose}
		>
			<h2>
				<FormattedMessage id="instructions.title" />
			</h2>
			<p className="muted">
				<FormattedMessage id="instructions.intro" />
			</p>
			<form method="dialog" onSubmit={save}>
				{DOCUMENTS.map((document) => (
					<label key={document}>
						<span>
							<FormattedMessage id={`instructions.${document}`} />
						</span>
						<textarea
							rows={4}
							value={draft[document] ?? ""}
							placeholder={intl.formatMessage({
								id: "instructions.placeholder",
							})}
							onChange={(event) =>
								setDraft({ ...draft, [document]: event.target.value })
							}
						/>
					</label>
				))}
				<div className="instructions-actions">
					<button
						type="button"
						className="btn"
						onClick={() => dialog.current?.close()}
					>
						<FormattedMessage id="instructions.cancel" />
					</button>
					<button type="submit" className="btn primary">
						<FormattedMessage id="instructions.save" />
					</button>
				</div>
			</form>
		</dialog>
	)
}

/** A failure stays on screen this long; progress stays until the rewrite ends. */
const FAILURE_MS = 8000

/** Runs a rewrite and says what Chrome does meanwhile: downloads the model, writes, or failed. */
export function useRewrite(controls: InstructionControls | undefined) {
	const intl = useIntl()
	const [status, setStatus] = useState<{ text: string; failed?: boolean }>()

	useEffect(() => {
		if (!status?.failed) return

		const timer = setTimeout(() => setStatus(undefined), FAILURE_MS)

		return () => clearTimeout(timer)
	}, [status])

	const run = async (document: InstructedDocument, english: string) => {
		if (!controls) return undefined

		const writing = intl.formatMessage({ id: "instructions.writing" })
		const onDownload = (loaded: number) =>
			setStatus({
				text:
					loaded < 1
						? intl.formatMessage({ id: "instructions.downloading" }, { loaded })
						: writing,
			})
		setStatus({ text: writing })
		try {
			const text = await controls.rewrite(document, english, onDownload)
			setStatus(undefined)

			return text
		} catch (reason) {
			const failure = intl.formatMessage(
				{ id: "instructions.failed" },
				{ reason: String(reason) },
			)
			setStatus({ text: failure, failed: true })

			return undefined
		}
	}

	return { status: status?.text, run }
}
