import type { ConsoleEvent, ConsoleLevel } from "../../shared/report.ts"

type RemoteObject = {
	type: string
	value?: unknown
	description?: string
	unserializableValue?: string
}
type CallFrame = {
	functionName: string
	url: string
	lineNumber: number
	columnNumber: number
}
type StackTrace = { callFrames: CallFrame[] }

type ConsoleApiCalled = {
	type: string
	args: RemoteObject[]
	timestamp: number
	stackTrace?: StackTrace
}
type ExceptionThrown = {
	timestamp: number
	exceptionDetails: {
		text: string
		url?: string
		exception?: RemoteObject
		stackTrace?: StackTrace
	}
}
type LogEntry = {
	entry: {
		source: string
		level: string
		text: string
		timestamp: number
		url?: string
	}
}

/** CDP `Runtime.consoleAPICalled`; its timestamp is already epoch milliseconds. */
export function fromConsoleApi(
	params: ConsoleApiCalled,
	sessionId?: string,
): ConsoleEvent {
	const stack = formatStack(params.stackTrace)

	return {
		kind: "console",
		t: params.timestamp,
		...(sessionId && { sessionId }),
		level: consoleLevel(params.type),
		source: "console",
		text: params.args.map(formatArg).join(" "),
		...(stack && { stack }),
		...(params.stackTrace?.callFrames[0]?.url && {
			url: params.stackTrace.callFrames[0].url,
		}),
	}
}

/** Uncaught errors and unhandled promise rejections. */
export function fromException(
	params: ExceptionThrown,
	sessionId?: string,
): ConsoleEvent {
	const { exceptionDetails } = params
	const description = exceptionDetails.exception?.description
	const stack = formatStack(exceptionDetails.stackTrace)

	return {
		kind: "console",
		t: params.timestamp,
		...(sessionId && { sessionId }),
		level: "error",
		source: "exception",
		text: description ?? exceptionDetails.text,
		...(stack && { stack }),
		...(exceptionDetails.url && { url: exceptionDetails.url }),
	}
}

/** Browser messages that no page script logs: CSP and CORS violations, failed loads, interventions. Only warnings and errors. */
export function fromLogEntry(
	params: LogEntry,
	sessionId?: string,
): ConsoleEvent | undefined {
	const { entry } = params
	if (entry.level !== "warning" && entry.level !== "error") return undefined

	return {
		kind: "console",
		t: entry.timestamp,
		...(sessionId && { sessionId }),
		level: entry.level === "warning" ? "warn" : "error",
		source: "browser",
		text: entry.text,
		...(entry.url && { url: entry.url }),
	}
}

function consoleLevel(type: string): ConsoleLevel {
	if (type === "warning") return "warn"
	if (type === "error" || type === "assert") return "error"
	if (type === "debug" || type === "info") return type

	return "log"
}

function formatArg(arg: RemoteObject) {
	if (arg.unserializableValue !== undefined) return arg.unserializableValue
	if (arg.type === "string") return String(arg.value)
	if (arg.value !== undefined) return JSON.stringify(arg.value)

	return arg.description ?? arg.type
}

function formatStack(stackTrace: StackTrace | undefined) {
	if (!stackTrace?.callFrames.length) return undefined

	return stackTrace.callFrames
		.map(
			({ functionName, url, lineNumber, columnNumber }) =>
				`    at ${functionName || "<anonymous>"} (${url}:${lineNumber + 1}:${columnNumber + 1})`,
		)
		.join("\n")
}
