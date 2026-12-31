import { useMemo, useState } from "react"
import { FormattedMessage, type IntlShape, useIntl } from "react-intl"
import {
	environmentSnippet,
	latestSnapshots,
	readEnvironment,
} from "../../shared/environment.ts"
import { identifiersOf } from "../../shared/identifiers.ts"
import type { EnvironmentSection } from "../../shared/plugin.ts"
import { sentryEventAt, sentryEvents } from "../../shared/sentry.ts"
import {
	type StorageItems,
	storageSnippetLines,
	webStorageOf,
} from "../../shared/web-storage.ts"
import { CopyIcon } from "../icons.tsx"
import { copyText } from "../lib/format.ts"
import { useEnvironmentFacts } from "../lib/use-environment-facts.ts"
import { JsonTree } from "./json-tree.tsx"
import type { PanelProps } from "./panel-props.ts"

/** What makes the stand behave this way: the host, the stand cookies and storage, and what the plugins know. */
export function EnvironmentPanel({
	report,
	tab,
	currentTime,
	onSeek,
}: PanelProps) {
	const intl = useIntl()
	const environment = readEnvironment(report)
	const { facts, sections, links } = useEnvironmentFacts(
		report,
		currentTime,
		tab,
	)
	const snapshots = latestSnapshots(report, currentTime, tab)
	const storages = webStorageOf(snapshots)
	// The latest origin of the tab: the snippet restores its localStorage.
	const storedLocal = storages.find((stored) => stored.storage === "local")
	const sentry = sentryEventAt(sentryEvents(report), tab, currentTime)
	const [withStorage, setWithStorage] = useState(false)
	const [copied, setCopied] = useState(false)
	const identifiers = useMemo(() => identifiersOf(report), [report])
	const pageCookies = [
		...environment.displayCookies,
		...environment.popupCookies,
	]

	const copySnippet = () => {
		const storageLines =
			withStorage && storedLocal
				? storageSnippetLines(storedLocal.origin, storedLocal.items)
				: []
		copyText(environmentSnippet(environment, storageLines))
			.then(() => setCopied(true))
			.catch(() => {})
	}

	return (
		<div className="panel">
			<h3>
				<FormattedMessage id="env.stand" />
			</h3>
			<dl className="facts card">
				<dt>
					<FormattedMessage id="env.stand" />
				</dt>
				<dd>{environment.host}</dd>
				{facts.map((fact, index) => (
					// biome-ignore lint/suspicious/noArrayIndexKey: two plugins may give a fact of one label, and the order is the plugin order
					<Fact key={`${index}-${fact.label}`} {...fact} />
				))}
				{sentry && (
					<>
						<dt>Sentry</dt>
						<dd>
							{sentry.host ?? intl.formatMessage({ id: "env.sentryTunnel" })}
							{sentry.project &&
								` · ${intl.formatMessage({ id: "sentry.project" }, { project: sentry.project })}`}
							{sentry.environment && ` · ${sentry.environment}`}
							{sentry.release && (
								<span className="muted"> · {sentry.release}</span>
							)}
						</dd>
					</>
				)}
			</dl>
			{sections.map((section, index) => (
				// biome-ignore lint/suspicious/noArrayIndexKey: two plugins may give a section of one title, and the order is the plugin order
				<Section key={`${index}-${section.title}`} section={section} />
			))}
			<h3>
				<FormattedMessage id="env.routing" />
			</h3>
			<p className="muted section-note">
				<FormattedMessage id="env.routingNote" />
			</p>
			<button
				type="button"
				className="btn"
				onClick={copySnippet}
				disabled={
					environment.routingCookies.length === 0 &&
					!(withStorage && storedLocal)
				}
			>
				<CopyIcon />
				<FormattedMessage
					id={copied ? "env.snippetCopied" : "env.copySnippet"}
				/>
			</button>
			{storedLocal && (
				<label className="snippet-option">
					<input
						type="checkbox"
						checked={withStorage}
						onChange={(event) => setWithStorage(event.target.checked)}
					/>{" "}
					<FormattedMessage
						id="env.restoreStorage"
						values={{ origin: storedLocal.origin }}
					/>
				</label>
			)}
			{environment.routingCookies.length === 0 ? (
				<p className="empty inline">
					<FormattedMessage id="env.noRouting" />
				</p>
			) : (
				<ul className="plain card cookie-list">
					{environment.routingCookies.map((cookie) => (
						<li key={`${cookie.domain}-${cookie.name}`} className="mono">
							{cookie.name}={cookie.value}{" "}
							{cookie.httpOnly && <span className="badge">HttpOnly</span>}
						</li>
					))}
				</ul>
			)}
			{pageCookies.length > 0 && (
				<>
					<h3>
						<FormattedMessage id="env.pageCookies" />
					</h3>
					<p className="muted section-note">
						<FormattedMessage id="env.pageCookiesNote" />
					</p>
					<ul className="plain card cookie-list">
						{pageCookies.map((cookie) => (
							<li key={`${cookie.domain}-${cookie.name}`} className="mono">
								{cookie.name}={cookie.value}
							</li>
						))}
					</ul>
				</>
			)}
			{storages.length > 0 && (
				<>
					<h3>
						<FormattedMessage id="env.storage" />
					</h3>
					<p className="muted section-note">
						<FormattedMessage id="env.storageNote" />
					</p>
					{storages.map((stored) => (
						<JsonTree
							key={`${stored.storage}-${stored.origin}`}
							name={`${stored.storage}Storage ${stored.origin}`}
							value={readable(stored.items, intl)}
						/>
					))}
				</>
			)}
			{identifiers.length > 0 && (
				<>
					<h3>
						<FormattedMessage id="env.identifiers" />
					</h3>
					<p className="muted section-note">
						<FormattedMessage id="env.identifiersNote" />
					</p>
					<ul className="plain">
						{identifiers.map((identifier) => (
							<li key={`${identifier.kind}-${identifier.value}`}>
								<button
									type="button"
									className="link-btn"
									onClick={() => onSeek(identifier.t)}
								>
									{identifier.label}
								</button>{" "}
								<span className="mono">{identifier.value}</span>{" "}
								<button
									type="button"
									className="chip"
									onClick={() => copyText(identifier.value).catch(() => {})}
								>
									<FormattedMessage id="common.copy" />
								</button>
							</li>
						))}
					</ul>
				</>
			)}
			{links.length > 0 && (
				<>
					<h3>
						<FormattedMessage id="env.links" />
					</h3>
					<p className="muted">
						<FormattedMessage id="env.linksNote" />
					</p>
					<ul className="plain">
						{links.map((link) => (
							<li key={link.url} className="mono">
								<a href={link.url} target="_blank" rel="noreferrer">
									{link.label}
								</a>
							</li>
						))}
					</ul>
				</>
			)}
		</div>
	)
}

function Fact({
	label,
	value,
	badge,
}: {
	label: string
	value: string
	badge?: string
}) {
	return (
		<>
			<dt>{label}</dt>
			<dd>
				{value} {badge && <span className="badge">{badge}</span>}
			</dd>
		</>
	)
}

/** A section of a plugin: a note, then rows, JSON trees or a warning. */
function Section({ section }: { section: EnvironmentSection }) {
	const { title, note, empty, rows = [], trees = [], warning } = section

	return (
		<>
			<h3>{title}</h3>
			{note && <p className="muted section-note">{note}</p>}
			{rows.length > 0 && (
				<ul className="plain card">
					{rows.map((row) => (
						<li key={row.name} className="mono">
							{row.name} = <b>{row.value}</b>{" "}
							{row.badge && (
								<span className="badge" title={row.hint}>
									{row.badge}
								</span>
							)}
						</li>
					))}
				</ul>
			)}
			{rows.length === 0 && empty && <p className="empty inline">{empty}</p>}
			{trees.map((tree) => (
				<JsonTree
					key={tree.name ?? title}
					name={tree.name}
					value={tree.value}
				/>
			))}
			{warning && <p className="mono warning">{warning}</p>}
		</>
	)
}

/** Storage values as the page meant them: JSON parsed, a cut value as its start and length. */
function readable(items: StorageItems, intl: IntlShape) {
	return Object.fromEntries(
		Object.entries(items).map(([key, value]) => [
			key,
			typeof value === "string"
				? parsedOrText(value)
				: `${value.start.slice(0, 200)}… ${intl.formatMessage({ id: "env.cut" }, { length: value.length })}`,
		]),
	)
}

function parsedOrText(value: string): unknown {
	try {
		return JSON.parse(value)
	} catch {
		return value
	}
}
