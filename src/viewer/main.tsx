import "./styles.css"
import { StrictMode, useEffect, useMemo, useState } from "react"
import { createRoot } from "react-dom/client"
import { FormattedMessage, type IntlShape, useIntl } from "react-intl"
import type { Attachment } from "../shared/report.ts"
import { type ReportFile, readReportFile } from "../shared/report-archive.ts"
import { App } from "./app.tsx"
import { LocaleProvider } from "./i18n/locale.tsx"
import { type DemoLoad, Landing } from "./landing.tsx"
import { openErrorText } from "./lib/format.ts"
import { type Moment, parseMomentHash } from "./lib/moment-link.ts"
import { ReportPlugins } from "./plugins/report-plugins.tsx"
import {
	RuntimePluginsProvider,
	sitePluginStore,
	useRuntimePlugins,
} from "./plugins/runtime-plugins.tsx"

const DEMO_REPORT = "./demo.boom.zip"

/** `id` remounts the report view when QA opens another file, even one with the same name. */
type Opened = ReportFile & { fileName: string; id: string }

/** The viewer reads a report only from a file that the user picks or drops on the page, or the demo report of the site; nothing leaves the browser. */
function Viewer() {
	const intl = useIntl()
	const [opened, setOpened] = useState<Opened>()
	const [error, setError] = useState<string>()
	const [dragging, setDragging] = useState(false)
	const [demoLoad, setDemoLoad] = useState<DemoLoad>()
	// A page cannot open a local file by its name: a moment of the URL waits for the report that the user opens.
	const [moment, setMoment] = useState(() => parseMomentHash(location.hash))

	useEffect(() => {
		document.title = intl.formatMessage({ id: "landing.pageTitle" })
	}, [intl])

	useEffect(() => {
		const onHash = () => setMoment(parseMomentHash(location.hash))
		window.addEventListener("hashchange", onHash)

		return () => window.removeEventListener("hashchange", onHash)
	}, [])

	const open = (file: File | undefined) => {
		if (!file) return

		return readReportFile(file).then(
			(read) => {
				setOpened({ ...read, fileName: file.name, id: crypto.randomUUID() })
				setError(undefined)
			},
			(reason: unknown) => setError(openErrorText(reason, intl)),
		)
	}

	useEffect(() => {
		const onDragOver = (event: DragEvent) => {
			event.preventDefault()
			setDragging(true)
		}
		// relatedTarget is null only when the drag leaves the window, not when it moves between elements.
		const onDragLeave = (event: DragEvent) => {
			if (!event.relatedTarget) setDragging(false)
		}
		const onDrop = (event: DragEvent) => {
			event.preventDefault()
			setDragging(false)
			void open(event.dataTransfer?.files[0])
		}
		window.addEventListener("dragover", onDragOver)
		window.addEventListener("dragleave", onDragLeave)
		window.addEventListener("drop", onDrop)

		return () => {
			window.removeEventListener("dragover", onDragOver)
			window.removeEventListener("dragleave", onDragLeave)
			window.removeEventListener("drop", onDrop)
		}
	})

	// A file that fails to open leaves the last report on screen, so the error names the file above it.
	if (opened)
		return (
			<>
				{error && <p className="warning editor-error">{error}</p>}
				<OpenedReport key={opened.id} opened={opened} moment={moment} />
				{dragging && (
					<div className="drop-overlay">
						<FormattedMessage id="viewer.dropToOpen" />
					</div>
				)}
			</>
		)

	return (
		<Landing
			dragging={dragging}
			error={error}
			onFile={open}
			demoLoad={demoLoad}
			onDemo={() => {
				if (demoLoad) return

				setDemoLoad({ loaded: 0, total: undefined })
				openDemo(setDemoLoad, intl)
					.then(open, (reason: unknown) => setError(String(reason)))
					.finally(() => setDemoLoad(undefined))
			}}
		/>
	)
}

/**
 * The demo report is a file of the site (`src/viewer/public/demo.boom.zip`), not data of the person who opens it.
 * It is tens of megabytes, so the download reports its progress.
 */
async function openDemo(onProgress: (load: DemoLoad) => void, intl: IntlShape) {
	const response = await fetch(DEMO_REPORT)
	if (!response.ok || !response.body)
		throw new Error(intl.formatMessage({ id: "viewer.noDemo" }))

	const total = downloadSize(response)
	const chunks: Uint8Array<ArrayBuffer>[] = []
	let loaded = 0
	// A reader, not `for await`: Safari cannot iterate a stream.
	const reader = response.body.getReader()
	for (let read = await reader.read(); !read.done; read = await reader.read()) {
		chunks.push(read.value)
		loaded += read.value.byteLength
		onProgress({ loaded, total })
	}

	return new File(chunks, DEMO_REPORT.slice(2))
}

/** Content-Length counts the encoded bytes, and the body stream gives decoded ones: a compressed answer has no known size. */
function downloadSize(response: Response) {
	const length = Number(response.headers.get("Content-Length"))
	const encoded = response.headers.has("Content-Encoding")

	return length > 0 && !encoded ? length : undefined
}

function OpenedReport({
	opened,
	moment,
}: {
	opened: Opened
	moment: Moment | undefined
}) {
	const { report, attachments, media, fileName } = opened
	const { revision } = useRuntimePlugins()
	const urls = useMemo(() => new Map<string, string>(), [])
	useEffect(
		() => () => {
			for (const url of urls.values()) URL.revokeObjectURL(url)
		},
		[urls],
	)

	/** One blob URL per file of the archive; the IDs of attachments and media are UUIDs and do not collide. */
	const fileUrl = (id: string, file: Blob | undefined) => {
		if (!file) return undefined
		if (!urls.has(id)) urls.set(id, URL.createObjectURL(file))

		return urls.get(id)
	}

	return (
		<>
			<ReportPlugins files={opened.plugins} />
			{/* A change of the running plugins changes what every panel reads from them: the report view starts again. */}
			<App
				key={revision}
				report={report}
				attachmentUrl={(attachment: Attachment) =>
					fileUrl(attachment.id, attachments.get(attachment.id))
				}
				mediaUrl={(ref) => fileUrl(ref.id, media.get(ref.id))}
				fileName={fileName}
				moment={moment}
			/>
		</>
	)
}

// The service worker keeps the code of the viewer for offline use; a file:// copy of the viewer has none.
if (location.protocol.startsWith("http"))
	navigator.serviceWorker.register("./sw.js").catch(() => {})

createRoot(document.getElementById("app") as HTMLElement).render(
	<StrictMode>
		<LocaleProvider>
			<RuntimePluginsProvider
				store={sitePluginStore}
				frameUrl="./plugin-frame.html"
			>
				<Viewer />
			</RuntimePluginsProvider>
		</LocaleProvider>
	</StrictMode>,
)
