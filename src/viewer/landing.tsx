import "./landing.css"
import { type ReactNode, useEffect, useRef, useState } from "react"
import { FormattedMessage, type IntlShape, useIntl } from "react-intl"
import networkShot from "../../docs/readme-network.png"
import reportShot from "../../docs/readme-report.png"
import { LocaleSwitch } from "./i18n/locale.tsx"
import type { MessageId } from "./i18n/messages.ts"
import { BoomMark, CopyIcon } from "./icons.tsx"

/** Bytes of the demo report downloaded so far; `total` is unknown when the site does not give the size. */
export type DemoLoad = { loaded: number; total: number | undefined }

type LandingProps = {
	dragging: boolean
	error: string | undefined
	demoLoad: DemoLoad | undefined
	onFile: (file: File | undefined) => void
	onDemo: () => void
}

/**
 * The start page of the boom site: it sells boom, opens a report file and the demo report, and tells how to install.
 * The red record dot of the logo is the one accent: the drop target, the glow behind the screenshots, the live marks.
 */
export function Landing({
	dragging,
	error,
	demoLoad,
	onFile,
	onDemo,
}: LandingProps) {
	const intl = useIntl()
	const root = useReveal()

	return (
		<div className="landing" ref={root}>
			{demoLoad && <DemoProgress load={demoLoad} />}
			<header className="landing-bar">
				<span className="landing-wordmark">
					<BoomMark />
					boom
				</span>
			</header>

			<main>
				<section className="hero">
					<label className={dragging ? "hero-drop dragging" : "hero-drop"}>
						<input
							type="file"
							accept=".zip"
							aria-label={intl.formatMessage({ id: "landing.reportFile" })}
							className="drop-input"
							onChange={(event) => onFile(event.target.files?.[0])}
						/>
						<span className="hero-drop-dot" />
						<span className="hero-drop-text">
							<span className="hero-drop-lead">
								<FormattedMessage
									id={dragging ? "landing.release" : "landing.drop"}
								/>
							</span>
							<span>
								<FormattedMessage id="landing.dropChoose" />
							</span>
							<span>
								<FormattedMessage id="landing.dropLocal" />
							</span>
						</span>
					</label>
					<div className="hero-copy">
						<p className="hero-eyebrow">
							<FormattedMessage id="landing.eyebrow" />
						</p>
						<h1>
							<FormattedMessage id="landing.title" />
						</h1>
						<p className="hero-sentence">
							<FormattedMessage id="landing.lead" />
						</p>
						<div className="hero-actions">
							<button
								type="button"
								className="button-primary"
								aria-busy={Boolean(demoLoad)}
								onClick={onDemo}
							>
								{demoLoad
									? demoLabel(demoLoad, intl)
									: intl.formatMessage({ id: "landing.openDemo" })}
							</button>
							<a className="hero-link" href="#install">
								<FormattedMessage id="landing.install" />
							</a>
						</div>
						{error && (
							<p className="hero-error" role="alert">
								{error}
							</p>
						)}
					</div>
					<div className="hero-shot">
						<img
							src={reportShot}
							alt={intl.formatMessage(
								{ id: "landing.shotAlt" },
								{ part: intl.formatMessage({ id: "landing.part.replay" }) },
							)}
							width={SHOT_WIDTH}
							height={SHOT_HEIGHT}
						/>
					</div>
				</section>

				<Stages />
				<Showcase />
				<Board />
				<Install />

				<button type="button" className="cta-band" onClick={onDemo}>
					<span className="cta-sentence">
						<FormattedMessage id="landing.cta" />
					</span>
					<svg className="cta-arrow" viewBox="0 0 48 48" aria-hidden="true">
						<path d="M12 36 36 12M16 12h20v20" />
					</svg>
					<span className="cta-word">
						<FormattedMessage id="landing.ctaWord" />
					</span>
				</button>
			</main>

			<footer className="landing-footer">
				<div className="footer-mark" aria-hidden="true">
					<BoomMark />
					<span>boom</span>
				</div>
				<nav className="footer-links">
					<a href="#install">
						<FormattedMessage id="landing.footerInstall" />
					</a>
					<button type="button" onClick={onDemo}>
						<FormattedMessage id="landing.footerDemo" />
					</button>
					{__BOOM_REPO_URL__ && (
						<a href={`${__BOOM_REPO_URL__}#readme`}>README</a>
					)}
				</nav>
				<p className="footer-note">
					<FormattedMessage id="landing.footerNote" />
				</p>
			</footer>
			{/* Last in the DOM, so the first Tab reaches the drop target; CSS puts them in the top corner. */}
			<div className="landing-tools">
				<a href={OPEN_REPOSITORY}>GitHub</a>
				<LocaleSwitch />
			</div>
		</div>
	)
}

const MEGABYTE = 1024 * 1024

const demoLabel = ({ loaded, total }: DemoLoad, intl: IntlShape) => {
	if (total && loaded >= total)
		return intl.formatMessage({ id: "landing.demoOpening" })
	if (total)
		return intl.formatMessage(
			{ id: "landing.demoLoading" },
			{ progress: `${Math.floor((loaded / total) * 100)}%` },
		)

	const megabytes = intl.formatNumber(loaded / MEGABYTE, {
		minimumFractionDigits: 1,
		maximumFractionDigits: 1,
	})

	return intl.formatMessage(
		{ id: "landing.demoLoading" },
		{
			progress: intl.formatMessage(
				{ id: "unit.megabytes" },
				{ value: megabytes },
			),
		},
	)
}

/** A bar at the top of the window: the demo opens from the hero, the band and the footer, and each of them shows it. */
function DemoProgress({ load }: { load: DemoLoad }) {
	const intl = useIntl()
	const { loaded, total } = load
	const share = total ? Math.min(loaded / total, 1) : undefined

	return (
		<div
			className={
				share === undefined ? "demo-progress unknown" : "demo-progress"
			}
			role="progressbar"
			aria-label={demoLabel(load, intl)}
			aria-valuemin={0}
			aria-valuemax={100}
			aria-valuenow={share === undefined ? undefined : Math.floor(share * 100)}
		>
			<span style={{ width: `${(share ?? 1) * 100}%` }} />
		</div>
	)
}

type Stage = {
	name: MessageId
	clause: MessageId
	detail: MessageId
	ui: ReactNode
}

const STAGES: Stage[] = [
	{
		name: "landing.arm",
		clause: "landing.armClause",
		detail: "landing.armDetail",
		ui: (
			<div className="ui-popup" data-ui>
				<p className="ui-debug-bar">
					<FormattedMessage id="landing.debugBar" />
					<span>
						<FormattedMessage id="landing.cancel" />
					</span>
				</p>
				<div className="ui-popup-body">
					<p className="ui-popup-host">
						<BoomMark />
						shop.example
					</p>
					<span className="ui-button">
						<FormattedMessage id="landing.armButton" />
					</span>
					<p className="ui-note">
						<FormattedMessage id="landing.armNote" />
					</p>
				</div>
			</div>
		),
	},
	{
		name: "landing.test",
		clause: "landing.testClause",
		detail: "landing.testDetail",
		ui: (
			<div className="ui-buffer" data-ui>
				<p className="ui-rec">
					<span className="ui-rec-dot" />
					Instant Replay
				</p>
				<p className="ui-buffer-time">4:58</p>
				<p className="ui-note">
					<FormattedMessage id="landing.bufferNote" />
				</p>
				<div className="ui-track">
					<span style={{ left: "8%" }} />
					<span style={{ left: "31%" }} className="step" />
					<span style={{ left: "52%" }} className="step" />
					<span style={{ left: "77%" }} />
					<span style={{ left: "91%" }} className="step" />
				</div>
			</div>
		),
	},
	{
		name: "landing.press",
		clause: "landing.pressClause",
		detail: "landing.pressDetail",
		ui: (
			<div className="ui-keys" data-ui>
				<p>
					<kbd>Alt</kbd>
					<kbd>Shift</kbd>
					<kbd>X</kbd>
				</p>
				<p className="ui-note">
					<FormattedMessage id="landing.pressNote" />
				</p>
			</div>
		),
	},
	{
		name: "landing.handOver",
		clause: "landing.handOverClause",
		detail: "landing.handOverDetail",
		ui: (
			<div className="ui-file" data-ui>
				<p className="ui-file-row">
					<span className="ui-file-name">
						boom-shop.example-2026-10-18.boom.zip
					</span>
					<span className="ui-note">4.2 MB</span>
				</p>
				<span className="ui-button">
					<FormattedMessage id="app.copyDraft" />
				</span>
				<p className="ui-note">
					<FormattedMessage id="landing.handOverNote" />
				</p>
			</div>
		),
	},
]

function Stages() {
	const intl = useIntl()
	const [current, setCurrent] = useState(0)
	const stage = STAGES[current] ?? STAGES[0]
	if (!stage) return null

	return (
		<section className="stages" aria-labelledby="stages-heading">
			<div className="stages-clause">
				<h2 id="stages-heading" key={stage.name} className="swap">
					<FormattedMessage id={stage.clause} />
				</h2>
				<p key={`${stage.name} detail`} className="stages-detail swap">
					<FormattedMessage id={stage.detail} />
				</p>
			</div>
			<div className="stages-ui">
				<div key={stage.name} className="swap">
					{stage.ui}
				</div>
			</div>
			<div className="stages-control">
				<div className="stages-track">
					<span
						className="stages-fill"
						style={{ width: `${(current / (STAGES.length - 1)) * 100}%` }}
					/>
					<input
						type="range"
						min={0}
						max={STAGES.length - 1}
						step={1}
						value={current}
						aria-label={intl.formatMessage({ id: "landing.stage" })}
						aria-valuetext={intl.formatMessage({ id: stage.name })}
						onChange={(event) => setCurrent(Number(event.target.value))}
					/>
				</div>
				<ol className="stages-names">
					{STAGES.map((item, index) => (
						<li key={item.name}>
							<button
								type="button"
								aria-current={index === current ? "step" : undefined}
								onClick={() => setCurrent(index)}
							>
								<FormattedMessage id={item.name} />
							</button>
						</li>
					))}
				</ol>
			</div>
		</section>
	)
}

/** A crop of a README screenshot (1440 × 900): x, y and width in its pixels; every crop is 4:3. */
type Crop = { src: string; x: number; y: number; width: number }

type Part = { name: MessageId; fact: MessageId; disc: string; crop: Crop }

const SHOT_WIDTH = 1440
const SHOT_HEIGHT = 900

const PARTS: Part[] = [
	{
		name: "landing.part.replay",
		fact: "landing.part.replayFact",
		disc: "red",
		crop: { src: reportShot, x: 16, y: 150, width: 784 },
	},
	{
		name: "landing.part.timeline",
		fact: "landing.part.timelineFact",
		disc: "yellow",
		crop: { src: reportShot, x: 0, y: 600, width: 400 },
	},
	{
		name: "tab.info",
		fact: "landing.part.infoFact",
		disc: "ink",
		crop: { src: reportShot, x: 806, y: 100, width: 634 },
	},
	{
		name: "tab.network",
		fact: "landing.part.networkFact",
		disc: "grey",
		crop: { src: networkShot, x: 806, y: 190, width: 634 },
	},
]

/** Scales and moves the screenshot so that the 4:3 frame shows only the crop. */
const cropStyle = ({ x, y, width }: Crop) => ({
	width: `${(SHOT_WIDTH / width) * 100}%`,
	transform: `translate(${(-x / SHOT_WIDTH) * 100}%, ${(-y / SHOT_HEIGHT) * 100}%)`,
})

function Showcase() {
	const intl = useIntl()
	const [current, setCurrent] = useState(0)
	const part = PARTS[current] ?? PARTS[0]
	if (!part) return null

	return (
		<section className="showcase" aria-labelledby="showcase-heading">
			<div className={`showcase-stage disc-${part.disc}`} data-reveal>
				<div className="showcase-frame">
					{PARTS.map((item, index) => (
						<img
							key={item.name}
							src={item.crop.src}
							alt={intl.formatMessage(
								{ id: "landing.shotAlt" },
								{ part: intl.formatMessage({ id: item.name }) },
							)}
							width={SHOT_WIDTH}
							height={SHOT_HEIGHT}
							loading="lazy"
							className={index === current ? "current" : undefined}
							style={cropStyle(item.crop)}
						/>
					))}
				</div>
			</div>
			<div className="showcase-list" data-reveal>
				<h2 id="showcase-heading">
					<FormattedMessage id="landing.showcase" />
				</h2>
				<ul>
					{PARTS.map((item, index) => (
						<li key={item.name}>
							<button
								type="button"
								aria-pressed={index === current}
								onClick={() => setCurrent(index)}
								onMouseEnter={() => setCurrent(index)}
							>
								<FormattedMessage id={item.name} />
							</button>
						</li>
					))}
				</ul>
				<p className="showcase-fact" key={part.name}>
					<FormattedMessage id={part.fact} />
				</p>
			</div>
		</section>
	)
}

function Board() {
	return (
		<section className="board" aria-labelledby="board-heading">
			<div className="tile tile-head" data-reveal>
				<h2 id="board-heading">
					<FormattedMessage id="landing.board" />
				</h2>
			</div>
			<Tile
				size="wide-tall"
				colour="red"
				name="landing.tile.problems"
				line="landing.tile.problemsLine"
			>
				<p className="el-keys">
					<kbd>N</kbd>
					<span>
						<FormattedMessage id="player.nextProblem" />
					</span>
				</p>
			</Tile>
			<Tile
				size="small"
				colour="surface"
				name="landing.tile.diff"
				line="landing.tile.diffLine"
			>
				<p className="el-status">
					<FormattedMessage
						id="landing.tile.diffElement"
						values={{ count: 3 }}
					/>
				</p>
			</Tile>
			<Tile
				size="small"
				colour="white"
				name="landing.tile.backend"
				line="landing.tile.backendLine"
			>
				<p className="el-badges">
					<span>trace</span>
					<span>sentry</span>
				</p>
			</Tile>
			<Tile
				size="tall"
				colour="yellow"
				name="landing.tile.test"
				line="landing.tile.testLine"
			>
				<p className="el-test">
					<span className="el-test-dot" />
					<FormattedMessage id="landing.tile.testElement" />
				</p>
			</Tile>
			<Tile
				size="tall"
				colour="surface"
				name="landing.tile.answers"
				line="landing.tile.answersLine"
			>
				<p className="el-toggle">
					<span className="el-switch" />
					<FormattedMessage id="landing.tile.answersElement" />
				</p>
			</Tile>
			<Tile
				size="wide"
				colour="white"
				name="landing.tile.draft"
				line="landing.tile.draftLine"
			>
				<p className="el-button">
					<FormattedMessage id="app.copyDraft" />
				</p>
			</Tile>
			<Tile
				size="wide"
				colour="ink"
				name="landing.tile.private"
				line="landing.tile.privateLine"
			>
				<p className="el-figure">
					<FormattedMessage id="landing.tile.privateElement" />
				</p>
			</Tile>
		</section>
	)
}

function Tile({
	size,
	colour,
	name,
	line,
	children,
}: {
	size: "small" | "tall" | "wide" | "wide-tall"
	colour: "red" | "yellow" | "white" | "surface" | "ink"
	name: MessageId
	line: MessageId
	children: ReactNode
}) {
	return (
		<div className={`tile tile-${size} tile-${colour}`} data-reveal>
			<div className="tile-element" data-ui>
				{children}
			</div>
			<p className="tile-caption">
				<strong>
					<FormattedMessage id={name} />
				</strong>
				<FormattedMessage id={line} />
			</p>
		</div>
	)
}

/** The open repository of boom: the source of a build that the site does not give. */
const OPEN_REPOSITORY = "https://github.com/r13v/boom"

/** A site that serves the install scripts installs with one command; any other site tells how to build boom. */
const Install = __BOOM_INSTALL_SCRIPTS__ ? ScriptInstall : SourceInstall

function SourceInstall() {
	const intl = useIntl()

	return (
		<section id="install" className="install" aria-labelledby="install-heading">
			<div className="install-intro" data-reveal>
				<h2 id="install-heading">
					<FormattedMessage id="landing.sourceTitle" />
				</h2>
				<p>
					<FormattedMessage id="landing.sourceLead" />
				</p>
			</div>
			<div className="install-steps" data-reveal>
				<Command
					label={intl.formatMessage({ id: "landing.inTerminal" })}
					command={`git clone ${OPEN_REPOSITORY}.git && cd boom && mise install && mise run install && npm run build`}
				/>
				<p>
					<FormattedMessage
						id="landing.sourceSteps"
						values={{
							code: (chunks) => <code>{chunks}</code>,
							b: (chunks) => <b>{chunks}</b>,
						}}
					/>
				</p>
			</div>
		</section>
	)
}

type System = "unix" | "windows"

/** The site that serves this page also serves the install scripts. */
const siteUrl = () => new URL(".", location.href).href

const COMMANDS: Record<System, { install: string; update: string }> = {
	unix: {
		install: `curl -fsSL ${siteUrl()}install.sh | bash`,
		update: `curl -fsSL ${siteUrl()}install.sh | bash -s update`,
	},
	windows: {
		install: `irm ${siteUrl()}install.ps1 | iex`,
		update: `& ([scriptblock]::Create((irm ${siteUrl()}install.ps1))) update`,
	},
}

function ScriptInstall() {
	const intl = useIntl()
	const [system, setSystem] = useState<System>(() =>
		navigator.userAgent.includes("Windows") ? "windows" : "unix",
	)
	const { install, update } = COMMANDS[system]

	return (
		<section id="install" className="install" aria-labelledby="install-heading">
			<div className="install-intro" data-reveal>
				<h2 id="install-heading">
					<FormattedMessage id="landing.installTitle" />
				</h2>
				<p>
					<FormattedMessage id="landing.installLead" />
				</p>
				<div className="install-systems">
					<button
						type="button"
						aria-pressed={system === "unix"}
						onClick={() => setSystem("unix")}
					>
						<FormattedMessage id="landing.unix" />
					</button>
					<button
						type="button"
						aria-pressed={system === "windows"}
						onClick={() => setSystem("windows")}
					>
						Windows
					</button>
				</div>
			</div>
			<div className="install-steps" data-reveal>
				<Command
					label={intl.formatMessage({
						id:
							system === "unix" ? "landing.inTerminal" : "landing.inPowerShell",
					})}
					command={install}
				/>
				<p>
					<FormattedMessage
						id="landing.installSteps"
						values={{
							code: (chunks) => <code>{chunks}</code>,
							b: (chunks) => <b>{chunks}</b>,
						}}
					/>
				</p>
				<Command
					label={intl.formatMessage({ id: "landing.updateNow" })}
					command={update}
				/>
			</div>
		</section>
	)
}

function Command({ label, command }: { label: string; command: string }) {
	const [copied, setCopied] = useState(false)
	const copy = () =>
		navigator.clipboard.writeText(command).then(
			() => setCopied(true),
			() => setCopied(false),
		)

	return (
		<div className="command">
			<p className="command-label">{label}</p>
			<div className="command-row">
				<pre>
					<code>{command}</code>
				</pre>
				<button type="button" className="command-copy" onClick={copy}>
					<CopyIcon />
					<FormattedMessage id={copied ? "common.copied" : "common.copy"} />
				</button>
			</div>
		</div>
	)
}

/**
 * Marks each `[data-reveal]` element with `data-revealed` once it enters the window; CSS animates the entrance.
 * An attribute, not a class: React rewrites `className` on a re-render, such as the disc colour of the showcase.
 */
function useReveal() {
	const root = useRef<HTMLDivElement>(null)

	useEffect(() => {
		const elements = root.current?.querySelectorAll("[data-reveal]") ?? []
		const observer = new IntersectionObserver(
			(entries) => {
				for (const entry of entries.filter((item) => item.isIntersecting)) {
					entry.target.setAttribute("data-revealed", "")
					observer.unobserve(entry.target)
				}
			},
			{ threshold: 0.15 },
		)
		for (const element of elements) observer.observe(element)

		return () => observer.disconnect()
	}, [])

	return root
}
