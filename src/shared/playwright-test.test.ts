import { describe, expect, it, vi } from "vitest"
import { intlFor } from "../viewer/i18n/messages.ts"
import { locatorOf, playwrightTest } from "./playwright-test.ts"
import {
	type ActionEvent,
	REPORT_SCHEMA,
	type Report,
	type ReportEvent,
} from "./report.ts"
import { businessCase, qaseMarkdown } from "./test-case.ts"

// The plugins of the build under test: one that names the routing cookies of the stand.
vi.mock("../../boom.plugins.ts", () => ({
	plugins: [{ name: "stand", version: "1", cookies: { routing: /^backend_/ } }],
}))

const en = intlFor("en")
const ru = intlFor("ru")

function action(extra: Partial<ActionEvent>): ActionEvent {
	return {
		kind: "action",
		t: 10,
		type: "click",
		label: "Book",
		selector: "button.btn",
		...extra,
	}
}

function reportOf(events: ReportEvent[]): Report {
	return {
		schema: REPORT_SCHEMA,
		meta: {
			title: "",
			url: "https://shop.dev.stand.test/hotel/",
			createdAt: 0,
			startedAt: 0,
			extensionVersion: "0",
			userAgent: "UA",
			viewport: { width: 1280, height: 800 },
			language: "en",
			mode: "recording",
		},
		events,
		assets: [],
		plugins: {},
	}
}

describe("locators", () => {
	it("prefer a test id, then role and name, then label, then short text, then the selector", () => {
		expect(
			locatorOf(
				action({ testId: { attribute: "data-testid", value: "book" } }),
			),
		).toBe('page.getByTestId("book")')
		expect(
			locatorOf(
				action({ testId: { attribute: "data-test-id", value: "save" } }),
			),
		).toBe('page.locator("[data-test-id=\\"save\\"]")')
		expect(locatorOf(action({ role: "button" }))).toBe(
			'page.getByRole("button", { name: "Book", exact: true })',
		)
		expect(locatorOf(action({ type: "input", label: "Email" }))).toBe(
			'page.getByLabel("Email")',
		)
		expect(locatorOf(action({}))).toBe(
			'page.getByText("Book", { exact: true }).first()',
		)
		expect(locatorOf(action({ label: "div", selector: "main > div" }))).toBe(
			'page.locator("main > div").first() /* fragile selector */',
		)
	})
})

describe("Playwright test", () => {
	const report = reportOf([
		{
			kind: "navigation",
			t: 1,
			url: "https://shop.dev.stand.test/hotel/",
			cause: "load",
		},
		{
			kind: "snapshot",
			t: 1,
			plugin: "environment",
			key: "cookies",
			value: [
				{
					name: "backend_api",
					value: "f-1",
					domain: ".dev.stand.test",
					path: "/",
					httpOnly: true,
				},
			],
		},
		action({
			t: 2,
			type: "input",
			role: "checkbox",
			label: "Free cancellation",
			value: "true",
		}),
		action({
			t: 3,
			type: "input",
			role: "combobox",
			label: "Currency",
			value: "EUR",
		}),
		action({
			t: 4,
			type: "input",
			role: "textbox",
			label: "Password",
			value: "••••",
		}),
		action({ t: 5, role: "link", label: "Hotel Roma" }),
		{ kind: "tab", t: 6, tab: 1, action: "opened" },
		action({ t: 7, tab: 1, role: "button", label: "Reserve" }),
		{
			kind: "navigation",
			t: 8,
			tab: 1,
			url: "https://shop.dev.stand.test/orders/reserve/x/",
			cause: "history",
		},
		{
			kind: "network",
			t: 9,
			tab: 1,
			requestId: "1",
			redirectHop: 0,
			url: "https://shop.dev.stand.test/api/v2/orders/booking_form/x/",
			method: "GET",
			resourceType: "XHR",
			requestHeaders: [],
			status: 500,
		},
	])
	const test = playwrightTest(report, en)

	it("repeats the stand: window, language and HttpOnly routing cookies", () => {
		expect(test).toContain('viewport: {"width":1280,"height":800}')
		expect(test).toContain('locale: "en"')
		expect(test).toContain('"name": "backend_api"')
		expect(test).toContain('"httpOnly": true')
		expect(test).toContain(
			'await page.goto("https://shop.dev.stand.test/hotel/")',
		)
	})

	it("writes each kind of input and waits for the tab that a click opened", () => {
		expect(test).toContain(
			'await page.getByRole("checkbox", { name: "Free cancellation", exact: true }).check()',
		)
		expect(test).toContain('.selectOption({ label: "EUR" })')
		expect(test).toContain('fill(process.env.BOOM_PASSWORD ?? "")')
		expect(test).toContain(
			'const [page2] = await Promise.all([context.waitForEvent("page"), page.getByRole("link", { name: "Hotel Roma", exact: true }).click()])',
		)
		expect(test).toContain(
			'await page2.getByRole("button", { name: "Reserve", exact: true }).click()',
		)
		expect(test).toContain(
			'await expect(page2).toHaveURL("https://shop.dev.stand.test/orders/reserve/x/")',
		)
	})

	it("fails while the first-party request of the bug fails", () => {
		expect(test).toContain(
			'page.waitForResponse((response) => response.url().includes("/api/v2/orders/booking_form/x/"))',
		)
		expect(test).toContain(
			'expect((await failedResponse).status(), "GET /api/v2/orders/booking_form/x/ answered 500 in the report").toBeLessThan(400)',
		)
	})

	it("answers the API from the HAR of the report on request", () => {
		expect(playwrightTest(report, en, { replayAnswers: true })).toContain(
			'await context.routeFromHAR("boom.har", { url: /^https?:\\/\\/(shop\\.dev\\.stand\\.test)\\//, notFound: "fallback" })',
		)
	})
})

describe("test cases for the generators", () => {
	const report = reportOf([
		action({
			t: 2,
			type: "input",
			label: "Email",
			value: "qa@test.com",
			testId: { attribute: "data-test-id", value: "email" },
		}),
	])

	it("name the real locator of each step and the typed data", () => {
		const markdown = qaseMarkdown(report, ru)

		expect(markdown).toContain(
			'2. Ввести «qa@test.com» в «Email» — `[data-test-id="email"]`',
		)
		expect(markdown).toContain("## Test data\n- Email: qa@test.com")
		expect(businessCase(report, ru)).toContain(
			"## Actors\n- Пользователь без входа",
		)
	})

	it("keep the headings that the generators parse in English and write the rest in the chosen language [RPT-13]", () => {
		const headings = (text: string) =>
			text.split("\n").filter((line) => line.startsWith("## "))

		expect(headings(qaseMarkdown(report, ru))).toEqual(
			headings(qaseMarkdown(report, en)),
		)
		expect(businessCase(report, en)).toContain("## Actors\n- Signed-out user")
		expect(qaseMarkdown(report, en)).toContain(
			'2. Type «qa@test.com» into «Email» — `[data-test-id="email"]`',
		)
	})
})
