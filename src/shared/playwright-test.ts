import type { IntlShape } from "react-intl"
import { bugTitle, type Step, startUrl, stepsOf } from "./bug-draft.ts"
import { readEnvironment } from "./environment.ts"
import { isFirstParty } from "./first-party.ts"
import {
	type ActionEvent,
	isFailedRequest,
	type NetworkEvent,
	type Report,
} from "./report.ts"
import { tabOf } from "./tabs.ts"

/** Labels longer than this make a brittle text locator. */
const MAX_TEXT_LOCATOR_CHARS = 40
const API_TYPES = new Set(["XHR", "Fetch", "Document"])
/** The recorder writes this instead of a password value. */
const MASKED_PASSWORD = "••••"

type Options = {
	/** Answer first-party API requests from `boom.har`, the HAR of the same report. */
	replayAnswers?: boolean
}

/**
 * A Playwright test that repeats the steps of the report on the same stand: the same window, language and stand
 * cookies, one statement per step. When the report has a failed first-party request, the test asserts that this
 * request succeeds, so it is red until the fix and becomes the regression test after it.
 */
export function playwrightTest(
	report: Report,
	intl: IntlShape,
	options: Options = {},
) {
	const steps = stepsOf(report)
	const { meta } = report
	const environment = readEnvironment(report)
	const cookies = [
		...environment.routingCookies,
		...environment.displayCookies,
		...environment.popupCookies,
	].map(({ name, value, domain, path, httpOnly }) => ({
		name,
		value,
		domain,
		path,
		httpOnly,
	}))
	const failed = firstFailedRequest(report)
	const body = [
		...(options.replayAnswers
			? [
					`await context.routeFromHAR("boom.har", { url: ${apiHostsPattern(report)}, notFound: "fallback" })`,
				]
			: []),
		...(cookies.length
			? [`await context.addCookies(${JSON.stringify(cookies, null, "\t")})`]
			: []),
		...(failed
			? [
					`const failedResponse = page.waitForResponse((response) => response.url().includes(${JSON.stringify(pathOf(failed.url))}))`,
				]
			: []),
		`await page.goto(${JSON.stringify(startUrl(report, steps[0]))})`,
		...stepStatements(report, steps, intl),
		"",
		`// ${intl.formatMessage({ id: "test.expected" })}`,
		...failedAssertion(failed, intl),
	]

	return [
		'import { expect, test } from "@playwright/test"',
		"",
		`// ${intl.formatMessage({ id: "test.generated" }, { url: meta.url })}`,
		"test.use({",
		`\tviewport: ${JSON.stringify(meta.viewport)},`,
		`\tuserAgent: ${JSON.stringify(meta.userAgent)},`,
		`\tlocale: ${JSON.stringify(meta.language)},`,
		"})",
		"",
		`test(${JSON.stringify(bugTitle(report, intl))}, async ({ page, context }) => {`,
		...indent(body),
		"})",
		"",
	].join("\n")
}

function stepStatements(report: Report, steps: Step[], intl: IntlShape) {
	const statements: string[] = []
	steps.forEach((step, index) => {
		if (isClickBeforeChange(step, steps[index + 1])) return
		if (step.kind === "tab") {
			if (step.action === "activated")
				statements.push(
					`// ${intl.formatMessage({ id: "test.goToTab" }, { number: step.tab + 1 })}`,
				)
			return
		}

		const page = pageVariable(tabOf(step))
		const statement = actionStatement(step, page, intl)
		const next = steps[index + 1]
		const opensTab = next?.kind === "tab" && next.action === "opened"
		statements.push(
			opensTab
				? `const [${pageVariable(next.tab)}] = await Promise.all([context.waitForEvent("page"), ${statement.replace(/^await /, "")}])`
				: statement,
		)
		const navigation = historyNavigationAfter(report, step, next)
		if (navigation)
			statements.push(
				`await expect(${page}).toHaveURL(${JSON.stringify(navigation)})`,
			)
	})

	return statements
}

/** A click on a checkbox or a select is followed by its change, which becomes `check` or `selectOption`. */
function isClickBeforeChange(step: Step, next: Step | undefined) {
	return (
		step.kind === "action" &&
		step.type === "click" &&
		next?.kind === "action" &&
		next.type === "input" &&
		next.selector === step.selector &&
		CHANGE_ROLES.has(next.role ?? "")
	)
}

const CHANGE_ROLES = new Set(["checkbox", "radio", "combobox"])

function actionStatement(action: ActionEvent, page: string, intl: IntlShape) {
	const locator = locatorOf(action, page)
	if (action.type === "submit")
		return `// ${intl.formatMessage({ id: "test.submit" }, { label: action.label })}`
	if (action.type !== "input") return `await ${locator}.click()`
	if (action.role === "checkbox" || action.role === "radio")
		return `await ${locator}.${action.value === "true" ? "check" : "uncheck"}()`
	if (action.role === "combobox")
		return `await ${locator}.selectOption({ label: ${JSON.stringify(action.value ?? "")} })`
	if (action.value === MASKED_PASSWORD)
		return `await ${locator}.fill(process.env.BOOM_PASSWORD ?? "") // ${intl.formatMessage({ id: "test.password" })}`

	return `await ${locator}.fill(${JSON.stringify(action.value ?? "")})`
}

/** Locators best first: test id, role with name, label, short text, and the recorder selector as the last resort. */
export function locatorOf(action: ActionEvent, page = "page") {
	const { testId, role, label } = action
	// Without a readable label the recorder writes the tag name, which is not a locator.
	const tag = action.selector.split(" ").at(-1)?.split(/[.#[]/)[0]
	const hasLabel = label !== "" && label !== tag
	if (testId?.attribute === "data-testid")
		return `${page}.getByTestId(${JSON.stringify(testId.value)})`
	if (testId)
		return `${page}.locator(${JSON.stringify(`[${testId.attribute}="${testId.value}"]`)})`
	if (role && hasLabel)
		return `${page}.getByRole(${JSON.stringify(role)}, { name: ${JSON.stringify(label)}, exact: true })`
	if (action.type === "input" && hasLabel)
		return `${page}.getByLabel(${JSON.stringify(label)})`
	if (hasLabel && label.length <= MAX_TEXT_LOCATOR_CHARS)
		return `${page}.getByText(${JSON.stringify(label)}, { exact: true }).first()`

	return `${page}.locator(${JSON.stringify(action.selector)}).first() /* fragile selector */`
}

function pageVariable(tab: number) {
	return tab === 0 ? "page" : `page${tab + 1}`
}

/** The last single-page navigation of the tab between this step and the next one. */
function historyNavigationAfter(
	report: Report,
	step: ActionEvent,
	next: Step | undefined,
) {
	const until = next?.t ?? Number.POSITIVE_INFINITY
	const navigation = report.events.findLast(
		(event) =>
			event.kind === "navigation" &&
			event.cause === "history" &&
			tabOf(event) === tabOf(step) &&
			event.t > step.t &&
			event.t <= until,
	)

	return navigation?.kind === "navigation" ? navigation.url : undefined
}

function firstFailedRequest(report: Report) {
	return report.events.find(
		(event): event is NetworkEvent =>
			event.kind === "network" &&
			isFailedRequest(event) &&
			event.status !== undefined &&
			API_TYPES.has(event.resourceType) &&
			isFirstParty(event.url, report.meta.url),
	)
}

function failedAssertion(failed: NetworkEvent | undefined, intl: IntlShape) {
	if (!failed) return []

	const message = intl.formatMessage(
		{ id: "test.failedAnswer" },
		{
			request: `${failed.method} ${pathOf(failed.url)}`,
			status: failed.status,
		},
	)

	return [
		`expect((await failedResponse).status(), ${JSON.stringify(message)}).toBeLessThan(400)`,
	]
}

/** First-party hosts of the API requests in the report, as a regular expression literal. */
function apiHostsPattern(report: Report) {
	const hosts = new Set<string>()
	for (const event of report.events) {
		if (event.kind !== "network" || !API_TYPES.has(event.resourceType)) continue
		if (event.resourceType === "Document") continue
		if (isFirstParty(event.url, report.meta.url) && URL.canParse(event.url))
			hosts.add(new URL(event.url).host)
	}
	const escaped = [...hosts].map((host) => host.replace(/[.]/g, "\\."))

	return `/^https?:\\/\\/(${escaped.join("|") || "$^"})\\//`
}

function pathOf(url: string) {
	return URL.canParse(url) ? new URL(url).pathname : url
}

function indent(lines: string[]) {
	return lines
		.flatMap((line) => line.split("\n"))
		.map((line) => (line ? `\t${line}` : ""))
}
