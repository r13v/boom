import {
	createContext,
	type ReactNode,
	useContext,
	useEffect,
	useMemo,
	useRef,
	useState,
} from "react"
import { FormattedMessage } from "react-intl"
import { setRuntimePlugins } from "../../plugins/registry.ts"
import { labelOf, type PluginFile, withFile } from "../../shared/plugin-data.ts"
import {
	openPluginFrame,
	openPluginFrames,
	type PluginFrame,
} from "../../shared/plugin-frames.ts"
import { PluginsDialog } from "./plugins-manager.tsx"

/** Where the runtime plugins of the user are kept: the storage of the extension, or of the viewer site. */
export type PluginStore = {
	read(): Promise<PluginFile[]>
	write(list: PluginFile[]): Promise<void>
	/** Only the extension installs a plugin by a link: the viewer site requests nothing but its own files. */
	links?: {
		load(url: string): Promise<string>
		/** Reads the linked plugins again and stores the newer files. */
		refresh(): Promise<void>
	}
}

export type RuntimePlugins = {
	installed: PluginFile[]
	/** The files whose plugins run now: the installed ones, and the ones of a report that the user let run. */
	frames: PluginFrame[]
	/** Changes with `frames`. What the plugins say about a report is read again then. */
	revision: number
	frameUrl: string
	/** Runs the file once to read what its plugins are, then keeps it. Rejects with the failure of the file. */
	install(source: string): Promise<void>
	/** Installs the file behind a link and reads all linked plugins again; absent where the store has no links. */
	links?: {
		install(url: string): Promise<void>
		refresh(): Promise<void>
	}
	remove(file: PluginFile): Promise<void>
	/** Runs a file of plugins that came in a report, until the page closes. Its plugins replace the installed ones of the same names. */
	runFromReport(label: string, source: string): void
	/** Opens the dialog of the installed plugins. It stays open while the report view starts again. */
	showManager(): void
}

const Context = createContext<RuntimePlugins | null>(null)

export function useRuntimePlugins() {
	const plugins = useContext(Context)
	if (!plugins) throw new Error("No RuntimePluginsProvider above")

	return plugins
}

/**
 * Runs the runtime plugins in frames and gives them to the plugin registry. The children wait for the first set of
 * frames, so a report never opens without the plugins that are installed.
 */
export function RuntimePluginsProvider({
	store,
	frameUrl,
	children,
}: {
	store: PluginStore
	frameUrl: string
	children: ReactNode
}) {
	const host = useRef<HTMLDivElement>(null)
	const [installed, setInstalled] = useState<PluginFile[]>()
	const [fromReport, setFromReport] = useState(new Map<string, string>())
	const [managerShown, setManagerShown] = useState(false)
	// The page waits for the frames, so a report opens with the facts of its plugins; a frame answers or fails
	// within its time limits.
	const [running, setRunning] = useState<{
		frames: PluginFrame[]
		failures: { name: string; error: string }[]
		revision: number
	}>()

	useEffect(() => {
		store.read().then(setInstalled, (error: unknown) => {
			console.warn("boom: the installed plugins were not read", error)
			setInstalled([])
		})
	}, [store])

	useEffect(() => {
		if (!installed || !host.current) return

		let current = true
		// A plugin name runs once, in the first file that has it: the file that the user let run last, then the
		// earlier ones, then the installed files. A file that loses a name does not run at all.
		const labels = new Map([
			...[...fromReport]
				.reverse()
				.map(([label, source]) => [source, label] as const),
			...installed
				.filter(({ source }) => ![...fromReport.values()].includes(source))
				.map((file) => [file.source, labelOf(file)] as const),
		])
		void openPluginFrames([...labels.keys()], frameUrl, host.current).then(
			({ frames: opened, failures }) => {
				if (!current) {
					for (const frame of opened) frame.close()
					return
				}
				const names = new Set<string>()
				const frames = opened.filter((frame) => {
					if (frame.plugins.some(({ data }) => names.has(data.name))) {
						frame.close()
						return false
					}
					for (const { data } of frame.plugins) names.add(data.name)
					return true
				})
				setRuntimePlugins(
					frames.flatMap((frame) => frame.plugins.map(({ plugin }) => plugin)),
				)
				setRunning((before) => ({
					frames,
					failures: failures.map(({ source, error }) => ({
						name: labels.get(source) ?? "",
						error,
					})),
					revision: (before?.revision ?? 0) + 1,
				}))
			},
		)

		return () => {
			current = false
		}
	}, [installed, fromReport, frameUrl])

	const frames = running?.frames
	useEffect(
		() => () => {
			for (const frame of frames ?? []) frame.close()
		},
		[frames],
	)

	const value = useMemo<RuntimePlugins | undefined>(() => {
		if (!installed || !running) return undefined

		const { links } = store
		const save = async (list: PluginFile[]) => {
			await store.write(list)
			setInstalled(list)
		}
		const install = async (source: string, url?: string) => {
			if (!host.current) return

			const frame = await openPluginFrame(source, frameUrl, host.current)
			frame.close()
			await save(
				withFile(installed, {
					source,
					plugins: frame.plugins.map(({ data }) => data),
					...(url && { url }),
				}),
			)
		}

		return {
			installed,
			frames: running.frames,
			revision: running.revision,
			frameUrl,
			install: (source) => install(source),
			...(links && {
				links: {
					install: async (url) => install(await links.load(url), url),
					refresh: async () => {
						await links.refresh()
						setInstalled(await store.read())
					},
				},
			}),
			remove: (file) => save(installed.filter((other) => other !== file)),
			runFromReport: (label, source) =>
				setFromReport((before) => new Map(before).set(label, source)),
			showManager: () => setManagerShown(true),
		}
	}, [installed, running, frameUrl, store])

	return (
		<>
			<div ref={host} hidden />
			{running?.failures.map(({ name, error }, index) => (
				// biome-ignore lint/suspicious/noArrayIndexKey: two files may have one label, and the list does not reorder
				<p key={index} className="warning plugin-failure">
					<FormattedMessage id="plugins.notStarted" values={{ name, error }} />
				</p>
			))}
			{value && (
				<Context value={value}>
					{children}
					{managerShown && (
						<PluginsDialog onClose={() => setManagerShown(false)} />
					)}
				</Context>
			)}
		</>
	)
}

const SITE_KEY = "boom.plugin-files"

/** The store of the viewer site: `localStorage` of its origin. */
export const sitePluginStore: PluginStore = {
	read: async () => JSON.parse(localStorage.getItem(SITE_KEY) ?? "[]"),
	write: async (list) => localStorage.setItem(SITE_KEY, JSON.stringify(list)),
}
