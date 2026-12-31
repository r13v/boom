import { useEffect, useMemo, useRef, useState } from "react"
import { useIntl } from "react-intl"
import { reportReader } from "../../shared/environment.ts"
import type { Moment } from "../../shared/plugin.ts"
import {
	openPluginFrame,
	type PluginFrame,
} from "../../shared/plugin-frames.ts"
import type { Report } from "../../shared/report.ts"
import { useRuntimePlugins } from "./runtime-plugins.tsx"

/**
 * The tab of a runtime plugin: a frame of its own that the plugin draws in, at the player time. The frame of the
 * plugin that answers `environment` stays hidden, because a frame that moves in the document loads again.
 */
export function PluginTabPanel({
	source,
	name,
	report,
	tab,
	currentTime,
}: {
	source: string
	/** The plugin of the file whose tab this is. */
	name: string
	report: Report
	tab: number
	currentTime: number
}) {
	const { frameUrl } = useRuntimePlugins()
	const { locale } = useIntl()
	const host = useRef<HTMLDivElement>(null)
	const [frame, setFrame] = useState<PluginFrame>()
	const [error, setError] = useState<string>()
	const reader = useMemo(() => reportReader(report), [report])

	useEffect(() => {
		if (!host.current) return

		let current = true
		let opened: PluginFrame | undefined
		openPluginFrame(source, frameUrl, host.current).then(
			(value) => {
				opened = value
				if (current) setFrame(value)
				else value.close()
			},
			(reason: unknown) => {
				if (current) setError(String(reason))
			},
		)

		return () => {
			current = false
			opened?.close()
		}
	}, [source, frameUrl])

	// The player time moves faster than a plugin draws: one call at a time, then the latest moment.
	const drawing = useRef<{ busy: boolean; next?: Moment }>({ busy: false })
	useEffect(() => {
		const plugin = frame?.plugins.find(({ data }) => data.name === name)
		if (!plugin) return

		const state = drawing.current
		const draw = (moment: Moment) => {
			state.busy = true
			plugin
				.render(reader, moment)
				.catch((reason: unknown) => setError(String(reason)))
				.finally(() => {
					state.busy = false
					const { next } = state
					state.next = undefined
					if (next) draw(next)
				})
		}
		const moment = { until: currentTime, tab, locale }
		if (state.busy) state.next = moment
		else draw(moment)
	}, [frame, name, reader, currentTime, tab, locale])

	return (
		<div className="plugin-tab" ref={host}>
			{error && <p className="warning">{error}</p>}
		</div>
	)
}
