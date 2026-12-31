import { useEffect, useRef, useState } from "react"
import { FormattedMessage, useIntl } from "react-intl"
import type { PluginData } from "../../shared/plugin-data.ts"
import type { MessageId } from "../i18n/messages.ts"
import { useRuntimePlugins } from "./runtime-plugins.tsx"

const PARTS: [(data: PluginData) => boolean, MessageId][] = [
	[(data) => data.records, "plugins.part.record"],
	[(data) => data.describes, "plugins.part.environment"],
	[(data) => Boolean(data.tab), "plugins.part.tab"],
]

/** The runtime plugins of the user: the list, a file input and, in the extension, a link field to add one, and a button to remove one. */
export function PluginsManager() {
	const intl = useIntl()
	const { installed, install, links, remove } = useRuntimePlugins()
	const [error, setError] = useState<string>()
	const [url, setUrl] = useState("")

	const run = async (name: string, task: () => Promise<void>) => {
		setError(undefined)
		try {
			await task()
		} catch (reason) {
			setError(
				intl.formatMessage(
					{ id: "plugins.failed" },
					{
						file: name,
						error: reason instanceof Error ? reason.message : String(reason),
					},
				),
			)
		}
	}
	const add = async (file: File | undefined) => {
		if (file) await run(file.name, async () => install(await file.text()))
	}

	return (
		<div className="plugins-manager">
			<p className="muted">
				<FormattedMessage id="plugins.intro" />
			</p>
			{installed.length === 0 ? (
				<p className="muted">
					<FormattedMessage id="plugins.none" />
				</p>
			) : (
				<ul className="plain plugins-list">
					{installed.map((file) => (
						<li key={file.source} className="plugins-item">
							<span>
								{file.plugins.map((data) => (
									<span key={data.name} className="plugins-link">
										<strong>{data.name}</strong> {data.version}{" "}
										<span className="muted">
											{PARTS.filter(([has]) => has(data))
												.map(([, id]) => intl.formatMessage({ id }))
												.join(", ")}
										</span>
									</span>
								))}
								{file.url && (
									<span className="muted plugins-link">{file.url}</span>
								)}
								{file.updateError && (
									<span className="warning plugins-link">
										<FormattedMessage
											id="plugins.notUpdated"
											values={{ error: file.updateError }}
										/>
									</span>
								)}
							</span>
							<button
								type="button"
								className="chip"
								onClick={() => void remove(file)}
							>
								<FormattedMessage id="plugins.remove" />
							</button>
						</li>
					))}
				</ul>
			)}
			<label className="btn">
				<FormattedMessage id="plugins.add" />
				<input
					type="file"
					accept=".js,text/javascript"
					hidden
					onChange={(event) => {
						void add(event.target.files?.[0])
						event.target.value = ""
					}}
				/>
			</label>
			{links && (
				<form
					className="plugins-links"
					onSubmit={(event) => {
						event.preventDefault()
						void run(url, () => links.install(url)).then(() => setUrl(""))
					}}
				>
					<input
						type="url"
						required
						value={url}
						aria-label={intl.formatMessage({ id: "plugins.link" })}
						placeholder={intl.formatMessage({ id: "plugins.link" })}
						onChange={(event) => setUrl(event.target.value)}
					/>
					<button type="submit" className="btn">
						<FormattedMessage id="plugins.addLink" />
					</button>
					{installed.some((plugin) => plugin.url) && (
						<button
							type="button"
							className="btn"
							onClick={() =>
								void run(
									intl.formatMessage({ id: "plugins.update" }),
									links.refresh,
								)
							}
						>
							<FormattedMessage id="plugins.update" />
						</button>
					)}
				</form>
			)}
			{error && <p className="warning">{error}</p>}
		</div>
	)
}

export function PluginsDialog({ onClose }: { onClose: () => void }) {
	const intl = useIntl()
	const dialog = useRef<HTMLDialogElement>(null)
	useEffect(() => dialog.current?.showModal(), [])

	return (
		<dialog
			ref={dialog}
			className="keys-help"
			aria-label={intl.formatMessage({ id: "plugins.title" })}
			onClose={onClose}
		>
			<h2>
				<FormattedMessage id="plugins.title" />
			</h2>
			<PluginsManager />
			<form method="dialog">
				<button type="submit" className="btn">
					<FormattedMessage id="plugins.close" />
				</button>
			</form>
		</dialog>
	)
}
