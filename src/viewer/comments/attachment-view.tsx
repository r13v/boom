import { useIntl } from "react-intl"
import type { Attachment } from "../../shared/report.ts"
import { DownloadIcon, FileIcon } from "../icons.tsx"
import { formatBytes } from "../lib/format.ts"
import { useComments } from "./comments-context.tsx"

/** An image, a video or a sound plays in place; any other file is a tile with its name, size and a download. */
export function AttachmentView({
	attachment,
	onPlay,
}: {
	attachment: Attachment
	/** A voice note on a moment moves the replay to that moment when it starts. */
	onPlay?: () => void
}) {
	const intl = useIntl()
	const url = useComments()?.attachmentUrl(attachment)
	const download = intl.formatMessage(
		{ id: "attachment.download" },
		{ name: attachment.name },
	)
	const media = /^(image|video|audio)\//.exec(attachment.mimeType)?.[1]
	const caption = (
		<figcaption>
			{!media && (
				<span className="file-icon">
					<FileIcon />
				</span>
			)}
			{url ? (
				<a
					className="file-name"
					href={url}
					download={attachment.name}
					title={download}
				>
					{attachment.name}
				</a>
			) : (
				<span
					className="file-name muted"
					title={intl.formatMessage({ id: "attachment.missing" })}
				>
					{attachment.name}
				</span>
			)}
			<span className="file-size">{formatBytes(attachment.size, intl)}</span>
			{url && (
				<a
					className="icon-btn ghost"
					href={url}
					download={attachment.name}
					aria-label={download}
				>
					<DownloadIcon />
				</a>
			)}
		</figcaption>
	)

	return (
		<figure className={media ? "attachment media" : "attachment"}>
			{url && media === "image" && <img src={url} alt={attachment.name} />}
			{url && media === "video" && (
				// biome-ignore lint/a11y/useMediaCaption: QA screen recordings have no captions.
				<video src={url} controls />
			)}
			{url && media === "audio" && (
				// biome-ignore lint/a11y/useMediaCaption: QA voice notes have no captions.
				<audio src={url} controls onPlay={onPlay} />
			)}
			{caption}
		</figure>
	)
}
