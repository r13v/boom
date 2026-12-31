import { useState } from "react"
import { FormattedMessage } from "react-intl"
import { useRuntimePlugins } from "./runtime-plugins.tsx"

/**
 * The plugins that came in the report file and do not run yet. Their code is from whoever made the file, so the
 * user decides: run it for now, or install it. A file equal to a running plugin is not offered.
 */
export function ReportPlugins({ files }: { files: Map<string, string> }) {
	const { frames, install, runFromReport } = useRuntimePlugins()
	const [dismissed, setDismissed] = useState<string[]>([])
	const [error, setError] = useState<string>()
	const offered = [...files].filter(
		([name, source]) =>
			!dismissed.includes(name) &&
			!frames.some((frame) => frame.source === source),
	)
	if (offered.length === 0 && !error) return null

	return (
		<div className="report-plugins">
			{offered.map(([name, source]) => (
				<p key={name}>
					<FormattedMessage
						id="plugins.inReport"
						values={{ name: <strong>{name}</strong> }}
					/>{" "}
					<button
						type="button"
						className="chip"
						onClick={() => runFromReport(name, source)}
					>
						<FormattedMessage id="plugins.run" />
					</button>{" "}
					<button
						type="button"
						className="chip"
						onClick={() =>
							install(source).catch((reason: unknown) =>
								setError(String(reason)),
							)
						}
					>
						<FormattedMessage id="plugins.install" />
					</button>{" "}
					<button
						type="button"
						className="chip"
						onClick={() => setDismissed([...dismissed, name])}
					>
						<FormattedMessage id="plugins.dismiss" />
					</button>
				</p>
			))}
			{error && <p className="warning">{error}</p>}
		</div>
	)
}
