import {
	ArrowDownTrayIcon,
	ArrowsPointingInIcon,
	ArrowsPointingOutIcon,
	ArrowsRightLeftIcon,
	ArrowUpRightIcon,
	ArrowUpTrayIcon,
	BackwardIcon,
	ChatBubbleLeftIcon,
	ChevronLeftIcon as ChevronLeft,
	ChevronRightIcon as ChevronRight,
	CodeBracketIcon,
	CommandLineIcon,
	DocumentDuplicateIcon,
	DocumentIcon,
	EllipsisHorizontalIcon,
	ForwardIcon as Forward,
	LinkIcon as Link,
	LockClosedIcon,
	MagnifyingGlassIcon,
	MicrophoneIcon,
	PaintBrushIcon,
	PaperClipIcon,
	PauseIcon as Pause,
	PencilIcon,
	PhotoIcon,
	PlayIcon as Play,
	ScissorsIcon as Scissors,
	SparklesIcon as Sparkles,
	StopIcon as Stop,
	TrashIcon as Trash,
	XMarkIcon,
} from "@heroicons/react/20/solid"
import { StopIcon as SquareOutline } from "@heroicons/react/24/outline"
import type { ComponentType, SVGProps } from "react"

type HeroIcon = ComponentType<SVGProps<SVGSVGElement>>

/**
 * Heroicons (mini, solid) at 16 px in the current text color. Decorative: the button around an icon carries its
 * label, as text or `aria-label`, and Heroicons render with `aria-hidden`.
 */
const icon =
	(Svg: HeroIcon, defaultSize = 16) =>
	({ size = defaultSize }: { size?: number }) => (
		<Svg className="icon" width={size} height={size} aria-hidden="true" />
	)

export const PlayIcon = icon(Play)
export const PauseIcon = icon(Pause)
export const BackIcon = icon(BackwardIcon)
export const ForwardIcon = icon(Forward)
export const CommentIcon = icon(ChatBubbleLeftIcon)
export const TrashIcon = icon(Trash)
export const PaperclipIcon = icon(PaperClipIcon)
export const DownloadIcon = icon(ArrowDownTrayIcon)
export const CloseIcon = icon(XMarkIcon)
export const FileIcon = icon(DocumentIcon)
export const LockIcon = icon(LockClosedIcon, 12)
export const ScissorsIcon = icon(Scissors)
export const CopyIcon = icon(DocumentDuplicateIcon)
export const ExportIcon = icon(ArrowUpTrayIcon)
export const MicIcon = icon(MicrophoneIcon)
export const StopIcon = icon(Stop)
export const ChevronLeftIcon = icon(ChevronLeft)
export const ChevronRightIcon = icon(ChevronRight)
export const CompareIcon = icon(ArrowsRightLeftIcon)
export const SearchIcon = icon(MagnifyingGlassIcon)
export const PenIcon = icon(PencilIcon)
export const ArrowToolIcon = icon(ArrowUpRightIcon)
export const BoxToolIcon = icon(SquareOutline)
export const HighlightToolIcon = icon(PaintBrushIcon)
export const LinkIcon = icon(Link)
export const MoreIcon = icon(EllipsisHorizontalIcon)
export const KeyboardIcon = icon(CommandLineIcon)
export const ScreenshotIcon = icon(PhotoIcon)
export const SparklesIcon = icon(Sparkles)
export const InspectIcon = icon(CodeBracketIcon)
export const ExpandIcon = icon(ArrowsPointingOutIcon)
export const CollapseIcon = icon(ArrowsPointingInIcon)

/** The letter of the text tool: Heroicons has no plain "T". */
export const TextToolIcon = () => (
	<svg
		className="icon"
		width={16}
		height={16}
		viewBox="0 0 20 20"
		fill="currentColor"
		aria-hidden="true"
	>
		<path d="M4 4h12v3h-2V6h-3v8h1.5v2h-5v-2H9V6H6v1H4z" />
	</svg>
)

export const BoomMark = () => (
	<svg
		className="boom-mark"
		width="24"
		height="24"
		viewBox="0 0 64 64"
		aria-hidden="true"
	>
		{/* The drawing of src/public/icon.svg, the logo of the extension. */}
		<rect width="64" height="64" rx="15" fill="#18181b" />
		<path
			d="M9 25A16 16 0 0 1 41 25"
			fill="none"
			stroke="#e5484d"
			strokeOpacity=".65"
			strokeWidth="4.5"
			strokeLinecap="round"
		/>
		<circle cx="25" cy="25" r="7.5" fill="#e5484d" />
		<path
			d="M30 30l22 8.5-9.5 3.5L38.5 52z"
			fill="#fff"
			stroke="#fff"
			strokeWidth="3"
			strokeLinejoin="round"
		/>
	</svg>
)
