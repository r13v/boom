import { useEffect, useMemo, useState } from "react"
import { FormattedMessage, type IntlShape, useIntl } from "react-intl"
import { traceIdOf, traceLinks } from "../../shared/identifiers.ts"
import type { Link } from "../../shared/plugin.ts"
import {
	type Body,
	type IssueEvent,
	isFailedRequest,
	type NetworkEvent,
	type ReportEvent,
	type WebSocketEvent,
} from "../../shared/report.ts"
import {
	blockReasons,
	issuesByRequest,
	issuesOf,
} from "../../shared/request-issues.ts"
import { type SentryEvent, sentryEvents } from "../../shared/sentry.ts"
import { tabBadge } from "../../shared/tabs.ts"
import { CloseIcon, CopyIcon, DownloadIcon } from "../icons.tsx"
import { toCurl } from "../lib/curl.ts"
import { copyText, formatBytes, pathOf, saveFile } from "../lib/format.ts"
import { graphqlOperations } from "../lib/graphql.ts"
import { toHar } from "../lib/har.ts"
import { momentUrl } from "../lib/moment-link.ts"
import { useEnvironmentFacts } from "../lib/use-environment-facts.ts"
import type { PanelProps } from "./panel-props.ts"
import { SentryLink } from "./sentry-link.tsx"
import { TimedList } from "./timed-list.tsx"

/** Type chips as in Jam and Chrome DevTools; CDP resource types map onto them. */
const TYPE_FILTERS: Record<string, string[]> = {
	All: [],
	"Fetch/XHR": ["XHR", "Fetch", "Preflight", "EventSource"],
	WS: ["WebSocket"],
	Doc: ["Document"],
	JS: ["Script"],
	CSS: ["Stylesheet"],
	Img: ["Image"],
	Font: ["Font"],
}

type Row = NetworkEvent | WebSocketEvent
type DetailTab = "headers" | "request" | "response"

export function NetworkPanel({
	report,
	currentTime,
	onSeek,
	origin,
	focus,
}: PanelProps) {
	const intl = useIntl()
	const [query, setQuery] = useState("")
	const [type, setType] = useState("All")
	const [errorsOnly, setErrorsOnly] = useState(false)
	const [selected, setSelected] = useState<NetworkEvent | null>(null)
	const types = TYPE_FILTERS[type] ?? []

	useEffect(() => {
		if (focus?.kind !== "network") return

		setQuery("")
		setType("All")
		setErrorsOnly(false)
		setSelected(focus)
	}, [focus])
	const all = useMemo(
		() => [...(report.context ?? []), ...report.events],
		[report],
	)
	const { traceLinks: traceTemplates } = useEnvironmentFacts(report)
	const operations = useMemo(() => operationsOf(all), [all])
	const issues = useMemo(() => issuesByRequest(all), [all])
	const sentry = useMemo(
		() => new Map(sentryEvents(report).map((event) => [event.request, event])),
		[report],
	)
	const search = query.toLowerCase()
	const matches = (event: ReportEvent): event is Row => {
		if (event.kind !== "network" && event.kind !== "websocket") return false
		const operation =
			event.kind === "network" ? operations.get(event) : undefined
		const trace = event.kind === "network" ? traceIdOf(event)?.id : undefined
		const text = `${event.url} ${operation ?? ""} ${trace ?? ""}`.toLowerCase()
		if (!text.includes(search)) return false
		if (event.kind === "websocket")
			return (type === "All" || type === "WS") && !errorsOnly

		return (
			(types.length === 0 || types.includes(event.resourceType)) &&
			(!errorsOnly || isFailedRequest(event))
		)
	}
	const rows = report.events.filter(matches)
	const context = report.context?.filter(matches)

	return (
		<div className="panel network">
			<div className="toolbar">
				<input
					type="search"
					placeholder={intl.formatMessage({ id: "network.filter" })}
					aria-label={intl.formatMessage({ id: "network.filter" })}
					value={query}
					onChange={(event) => setQuery(event.target.value)}
				/>
				<label>
					<input
						type="checkbox"
						checked={errorsOnly}
						onChange={(event) => setErrorsOnly(event.target.checked)}
					/>{" "}
					<FormattedMessage id="network.errorsOnly" />
				</label>
				<button
					type="button"
					className="chip"
					onClick={() =>
						saveFile(
							harFileName(report.meta),
							JSON.stringify(toHar(report), null, 2),
							"application/json",
						)
					}
				>
					<DownloadIcon />
					<FormattedMessage id="network.downloadHar" />
				</button>
			</div>
			<div className="chips">
				{Object.keys(TYPE_FILTERS).map((name) => (
					<button
						type="button"
						key={name}
						className={name === type ? "chip active" : "chip"}
						onClick={() => setType(name)}
					>
						{name === "All" ? intl.formatMessage({ id: "network.all" }) : name}
					</button>
				))}
			</div>
			<div className={report.tabs ? "net-head with-tabs" : "net-head"}>
				<span>
					<FormattedMessage id="network.method" />
				</span>
				<span>
					<FormattedMessage id="network.status" />
				</span>
				<span>
					<FormattedMessage id="network.path" />
				</span>
				<span>
					<FormattedMessage id="network.type" />
				</span>
				<span className="num">
					<FormattedMessage id="network.size" />
				</span>
				<span className="num">
					<FormattedMessage id="network.time" />
				</span>
			</div>
			<div className={selected ? "split" : ""}>
				<TimedList
					items={rows}
					context={context}
					isError={(row) => row.kind === "network" && isFailedRequest(row)}
					timeOf={(row) => row.t}
					keyOf={(row, index) =>
						`${row.requestId}-${row.kind === "network" ? row.redirectHop : row.direction}-${index}`
					}
					startedAt={origin}
					badge={tabBadge(report)}
					currentTime={currentTime}
					onSeek={onSeek}
					selected={selected}
					onSelect={(row) => row.kind === "network" && setSelected(row)}
					rowClass={(row) =>
						row.kind === "network" && isFailedRequest(row) ? "failed" : ""
					}
					render={(row) =>
						row.kind === "network" ? (
							<RequestRow
								request={row}
								operation={operations.get(row)}
								issues={issuesOf(issues, row)}
							/>
						) : (
							<SocketRow frame={row} />
						)
					}
				/>
				{selected && (
					<RequestDetails
						request={selected}
						issues={issuesOf(issues, selected)}
						sentry={sentry.get(selected)}
						momentLink={
							// The editor runs on an extension page, which no reader can open; a context request has no moment.
							location.protocol.startsWith("http") &&
							report.events.includes(selected)
								? momentUrl(
										selected.t - origin,
										report.events.indexOf(selected),
									)
								: undefined
						}
						traceTemplates={traceTemplates}
						onClose={() => setSelected(null)}
					/>
				)}
			</div>
		</div>
	)
}

function RequestRow({
	request,
	operation,
	issues,
}: {
	request: NetworkEvent
	operation: string | undefined
	issues: IssueEvent[]
}) {
	const intl = useIntl()
	const [reason] = blockReasons(request, intl)
	const duration = request.finishedAt
		? intl.formatMessage(
				{ id: "unit.ms" },
				{ value: Math.round(request.finishedAt - request.t) },
			)
		: intl.formatMessage({ id: "network.pending" })

	return (
		<span className="request-row">
			<span className="method">{request.method}</span>
			<span>
				<StatusPill request={request} />
			</span>
			<span className="mono url" title={request.url}>
				{operation && <b className="operation">{operation} </b>}
				{pathOf(request.url)}
				{request.mocked && (
					<span
						className="badge mocked"
						title={intl.formatMessage({ id: "network.mockedHint" })}
					>
						<FormattedMessage id="network.mocked" />
					</span>
				)}
				{(reason || issues.length > 0) && (
					<span
						className="badge blocked"
						title={reason ?? issues.map((issue) => issue.code).join(", ")}
					>
						<FormattedMessage
							id={reason ? "network.blocked" : "console.issueBadge"}
						/>
					</span>
				)}
				{traceIdOf(request) && (
					<span
						className="badge trace"
						title={intl.formatMessage({ id: "network.hasTrace" })}
					>
						trace
					</span>
				)}
			</span>
			<span className="muted">{request.resourceType}</span>
			<span className="muted num">
				{formatBytes(request.encodedDataLength, intl)}
			</span>
			<span className="muted num">{duration}</span>
		</span>
	)
}

/** GraphQL operations by request; parsed once per report, not on every filter keystroke. */
function operationsOf(events: PanelProps["report"]["events"]) {
	const operations = new Map<NetworkEvent, string>()
	for (const event of events) {
		if (event.kind !== "network") continue

		const operation = graphqlOperations(event)
		if (operation) operations.set(event, operation)
	}

	return operations
}

function StatusPill({ request }: { request: NetworkEvent }) {
	const intl = useIntl()
	const status = request.status
	const kind = statusKind(request)
	const text =
		status ??
		(request.failed ? intl.formatMessage({ id: "network.failed" }) : "…")

	return (
		<span
			className={`status-pill ${kind}`}
			title={request.failed?.errorText ?? request.statusText}
		>
			{text}
		</span>
	)
}

function statusKind(request: NetworkEvent) {
	if (isFailedRequest(request)) return "fail"
	if (request.status === undefined) return "pending"

	return request.status >= 300 ? "redirect" : ""
}

function SocketRow({ frame }: { frame: WebSocketEvent }) {
	const intl = useIntl()

	return (
		<span className="request-row">
			<span className="method">WS</span>
			<span className="status-pill redirect">{frame.direction}</span>
			<span className="mono url">
				{frame.data ? bodyText(frame.data, intl) : frame.url}
			</span>
		</span>
	)
}

function RequestDetails({
	request,
	issues,
	sentry,
	momentLink,
	traceTemplates,
	onClose,
}: {
	request: NetworkEvent
	issues: IssueEvent[]
	/** The Sentry event that this request sent: an envelope of the Sentry SDK. */
	sentry: SentryEvent | undefined
	/** A viewer URL that opens this request once the reader opens the same report file. */
	momentLink: string | undefined
	/** Links of a request ID that the plugins give, see `EnvironmentFacts`. */
	traceTemplates: Link[]
	onClose: () => void
}) {
	const intl = useIntl()
	const reasons = blockReasons(request, intl)
	const trace = traceIdOf(request)
	const links = trace ? traceLinks(trace, traceTemplates) : []
	const [tab, setTab] = useState<DetailTab>("headers")
	const [copied, setCopied] = useState(false)
	const [linkCopied, setLinkCopied] = useState(false)

	const copyCurl = () => {
		copyText(toCurl(request))
			.then(() => setCopied(true))
			.catch(() => {})
	}

	return (
		<section className="details">
			<div className="details-head">
				{(["headers", "request", "response"] as const).map((name) => (
					<button
						type="button"
						key={name}
						className={name === tab ? "chip active" : "chip"}
						onClick={() => setTab(name)}
					>
						<FormattedMessage id={DETAIL_TABS[name]} />
					</button>
				))}
				<span className="spacer" />
				{momentLink && (
					<button
						type="button"
						className="chip"
						onClick={() =>
							copyText(momentLink)
								.then(() => setLinkCopied(true))
								.catch(() => {})
						}
					>
						<CopyIcon />
						<FormattedMessage
							id={linkCopied ? "network.linkCopied" : "network.copyLink"}
						/>
					</button>
				)}
				<button type="button" className="chip" onClick={copyCurl}>
					<CopyIcon />
					<FormattedMessage
						id={copied ? "common.copied" : "network.copyCurl"}
					/>
				</button>
				<button
					type="button"
					className="icon-btn ghost"
					onClick={onClose}
					aria-label={intl.formatMessage({ id: "network.closeDetails" })}
					title={intl.formatMessage({ id: "app.close" })}
				>
					<CloseIcon />
				</button>
			</div>
			<div className="details-body">
				{tab === "headers" && (
					<dl className="headers">
						<dt>URL</dt>
						<dd className="mono">{request.url}</dd>
						<dt>
							<FormattedMessage id="network.status" />
						</dt>
						<dd>
							{request.failed
								? `${request.failed.errorText}${request.failed.blockedReason ? ` (${request.failed.blockedReason})` : ""}`
								: `${request.status ?? "—"} ${request.statusText ?? ""}`}
						</dd>
						{trace && (
							<>
								<dt>Trace</dt>
								<dd className="mono">
									{trace.id}{" "}
									<button
										type="button"
										className="chip"
										onClick={() => copyText(trace.id).catch(() => {})}
									>
										<CopyIcon />
										<FormattedMessage id="common.copy" />
									</button>{" "}
									{links.map((link) => (
										<a
											key={link.label}
											href={link.url}
											target="_blank"
											rel="noreferrer"
										>
											{link.label}{" "}
										</a>
									))}
									<span className="muted">{trace.header}</span>
								</dd>
							</>
						)}
						{(reasons.length > 0 || issues.length > 0) && (
							<>
								<dt>
									<FormattedMessage id="network.blockedByChrome" />
								</dt>
								<dd className="warning">
									{reasons.map((reason) => (
										<div key={reason}>{reason}</div>
									))}
									{issues.map((issue, index) => (
										// biome-ignore lint/suspicious/noArrayIndexKey: the issues of a request never reorder.
										<details key={index}>
											<summary>{issue.code}</summary>
											<pre>{JSON.stringify(issue.details, null, 2)}</pre>
										</details>
									))}
								</dd>
							</>
						)}
						{sentry && (
							<>
								<dt>Sentry</dt>
								<dd>
									<SentryLink event={sentry} />
								</dd>
							</>
						)}
						{request.redirectUrl && (
							<>
								<dt>
									<FormattedMessage id="network.redirectTo" />
								</dt>
								<dd className="mono">{request.redirectUrl}</dd>
							</>
						)}
						{request.remoteAddress && (
							<>
								<dt>
									<FormattedMessage id="network.remoteAddress" />
								</dt>
								<dd className="mono">{request.remoteAddress}</dd>
							</>
						)}
						{request.protocol && (
							<>
								<dt>
									<FormattedMessage id="network.protocol" />
								</dt>
								<dd>{request.protocol}</dd>
							</>
						)}
						{request.mocked && (
							<>
								<dt>
									<FormattedMessage id="network.answeredBy" />
								</dt>
								<dd className="warning">
									<FormattedMessage id="network.answeredByMock" />
								</dd>
							</>
						)}
						{request.servedFrom && (
							<>
								<dt>
									<FormattedMessage id="network.servedFrom" />
								</dt>
								<dd className="warning">
									<FormattedMessage
										id="network.notFromServer"
										values={{ source: request.servedFrom }}
									/>
								</dd>
							</>
						)}
						{request.frameId && (
							<>
								<dt>
									<FormattedMessage id="network.frame" />
								</dt>
								<dd className="mono">
									{request.frameId}
									{request.sessionId &&
										` ${intl.formatMessage({ id: "network.oopFrame" })}`}
								</dd>
							</>
						)}
						<h4>
							<FormattedMessage id="network.responseHeaders" />
						</h4>
						{(request.responseHeaders ?? []).map((header) => (
							<HeaderRow
								key={`r-${header.name}`}
								name={header.name}
								value={header.value}
							/>
						))}
						<h4>
							<FormattedMessage id="network.requestHeaders" />
						</h4>
						{request.requestHeaders.map((header) => (
							<HeaderRow
								key={`q-${header.name}`}
								name={header.name}
								value={header.value}
							/>
						))}
					</dl>
				)}
				{tab === "request" && <BodyView body={request.requestBody} />}
				{tab === "response" && <BodyView body={request.responseBody} />}
			</div>
		</section>
	)
}

function HeaderRow({ name, value }: { name: string; value: string }) {
	return (
		<>
			<dt className="mono">{name}</dt>
			<dd className="mono">{value}</dd>
		</>
	)
}

function BodyView({ body }: { body: Body | undefined }) {
	const intl = useIntl()
	if (!body)
		return (
			<p className="empty">
				<FormattedMessage id="network.noBody" />
			</p>
		)
	if (body.base64) return <p className="empty">{bodyText(body, intl)}</p>

	return (
		<>
			{body.truncated && (
				<p className="warning">
					<FormattedMessage
						id="network.truncated"
						values={{
							kept: formatBytes(body.data.length, intl),
							size: formatBytes(body.size, intl),
						}}
					/>
				</p>
			)}
			<pre className="body">{prettyJson(body.data)}</pre>
		</>
	)
}

function prettyJson(text: string) {
	try {
		return JSON.stringify(JSON.parse(text), null, 2)
	} catch {
		return text
	}
}

function bodyText(body: Body, intl: IntlShape) {
	return body.base64
		? intl.formatMessage({ id: "network.binary" }, { size: body.size })
		: body.data
}

const DETAIL_TABS = {
	headers: "network.headers",
	request: "network.request",
	response: "network.response",
} as const

function harFileName(meta: { url: string; createdAt: number }) {
	const host = URL.canParse(meta.url) ? new URL(meta.url).hostname : "page"

	return `boom-${host}-${meta.createdAt}.har`
}
