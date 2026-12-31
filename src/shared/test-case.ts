import type { IntlShape } from "react-intl"
import {
	bugTitle,
	describeStep,
	failuresOf,
	preconditionsOf,
	type Step,
	startUrl,
	stepsOf,
} from "./bug-draft.ts"
import { NO_FACTS } from "./environment.ts"
import type { EnvironmentFacts } from "./plugin.ts"
import type { ActionEvent, Report } from "./report.ts"

/**
 * Test cases for the AI test generators of the QA teams, built from the steps of a report:
 * - Qase Markdown (Title, Preconditions, Test data, Steps, Expected);
 * - a business case (Actors, Pages, Preconditions, Happy Path, Error Scenarios, Test Data).
 * Every step names its real locator, so the generator does not open the page again to find selectors. The section
 * headings are the input format of the generators and stay in English; the text under them is in the viewer language.
 */
export function qaseMarkdown(
	report: Report,
	intl: IntlShape,
	facts: EnvironmentFacts = NO_FACTS,
) {
	const steps = stepsOf(report)

	return [
		`# ${bugTitle(report, intl)}`,
		"",
		"## Preconditions",
		...preconditionsOf(report, intl, facts).map((line) => `- ${line}`),
		"",
		"## Test data",
		...testData(steps, intl),
		"",
		"## Steps",
		...stepLines(report, steps, intl),
		"",
		"## Expected",
		expectedOf(report, intl),
		"",
	].join("\n")
}

export function businessCase(
	report: Report,
	intl: IntlShape,
	facts: EnvironmentFacts = NO_FACTS,
) {
	const steps = stepsOf(report)
	const actor = facts.actor ?? intl.formatMessage({ id: "case.anonymous" })
	const failures = failuresOf(report, intl).facts

	return [
		`# ${bugTitle(report, intl)}`,
		"",
		"## Actors",
		`- ${actor}`,
		"",
		"## Pages",
		...pagesOf(report).map((url) => `- ${url}`),
		"",
		"## Preconditions",
		...preconditionsOf(report, intl, facts).map((line) => `- ${line}`),
		"",
		"## Happy Path",
		...stepLines(report, steps, intl),
		"",
		"## Error Scenarios",
		...(failures.length
			? failures.map((failure) => `- ${failure}`)
			: [`- ${intl.formatMessage({ id: "draft.tbd" })}`]),
		"",
		"## Test Data",
		...testData(steps, intl),
		"",
	].join("\n")
}

/** The start page, then every step with its locator. */
function stepLines(report: Report, steps: Step[], intl: IntlShape) {
	return [
		`1. ${intl.formatMessage({ id: "draft.open" }, { url: startUrl(report, steps[0]) })}`,
		...steps.map(
			(step, index) => `${index + 2}. ${stepWithLocator(report, step, intl)}`,
		),
	]
}

/** A CSS locator from the test attribute; the short selector of the recorder otherwise. */
export function cssLocator(action: ActionEvent) {
	return action.testId
		? `[${action.testId.attribute}="${action.testId.value}"]`
		: action.selector
}

function stepWithLocator(report: Report, step: Step, intl: IntlShape) {
	const text = describeStep(report, step, intl)
	if (step.kind !== "action") return text

	const role = step.role ? `, role ${step.role}` : ""

	return `${text} — \`${cssLocator(step)}\`${role}`
}

/** Values that QA typed; password fields are already masked by the recorder. */
function testData(steps: Step[], intl: IntlShape) {
	const inputs = steps.filter(
		(step): step is ActionEvent =>
			step.kind === "action" && step.type === "input",
	)
	if (inputs.length === 0)
		return [`- ${intl.formatMessage({ id: "case.noData" })}`]

	return inputs.map((input) => `- ${input.label}: ${input.value ?? ""}`)
}

/** Unique page loads in order; history navigations of a single-page app are steps, not pages. */
function pagesOf(report: Report) {
	const urls = report.events.flatMap((event) =>
		event.kind === "navigation" && event.cause === "load" ? [event.url] : [],
	)

	return [...new Set(urls.length ? urls : [report.meta.url])]
}

/** The comment of QA on the last moment says what QA expected; otherwise QA fills it in. */
function expectedOf(report: Report, intl: IntlShape) {
	const comment = report.comments?.findLast(
		(item) => item.target.kind !== "report",
	)

	return comment?.text ?? intl.formatMessage({ id: "draft.tbdExpected" })
}
