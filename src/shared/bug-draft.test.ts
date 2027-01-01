import { describe, expect, it, vi } from "vitest"
import { intlFor } from "../viewer/i18n/messages.ts"
import { buildBugDraft } from "./bug-draft.ts"
import {
	environmentFacts,
	environmentSnippet,
	readEnvironment,
} from "./environment.ts"
import { REPORT_SCHEMA, type Report, type ReportEvent } from "./report.ts"

// The plugins of the build under test: one that knows the cookies, an identifier and the build of the stand.
vi.mock("../../boom.plugins.ts", () => ({
	plugins: [
		{
			name: "stand",
			version: "1",
			cookies: { routing: /^(backend_|abExperiment|api_host$)/ },
			identifiers: [
				{
					kind: "order_token",
					label: "Order token",
					pattern: /\/orders\/(?:success|order_status)\/(\w+)/g,
				},
			],
			environment: (_report: unknown, { locale }: { locale: string }) => ({
				preconditions: [
					locale === "ru" ? "сборка 2.0.0-617" : "build 2.0.0-617",
				],
				values: { version: "2.0.0-617" },
			}),
		},
	],
}))

const ru = intlFor("ru")

const cookies = [
	{
		name: "backend_api",
		value: "f-TASK-1356",
		domain: ".dev.shop.test",
		path: "/",
		httpOnly: false,
	},
	{
		name: "abExperiment202603_web_discounts",
		value: "control",
		domain: ".dev.shop.test",
		path: "/",
		httpOnly: false,
	},
	{
		name: "sessionid",
		value: "secret",
		domain: ".dev.shop.test",
		path: "/",
		httpOnly: true,
	},
	{
		name: "api_host",
		value: "branch.api",
		domain: ".dev.shop.test",
		path: "/",
		httpOnly: true,
	},
]

const events: ReportEvent[] = [
	{
		kind: "snapshot",
		t: 1,
		plugin: "shop",
		key: "config",
		value: { VERSION: "2.0.0-617" },
	},
	{
		kind: "snapshot",
		t: 1,
		plugin: "environment",
		key: "cookies",
		value: cookies,
	},
	{
		kind: "action",
		t: 2,
		type: "input",
		label: "Промокод",
		selector: "input",
		value: "SALE10",
	},
	{
		kind: "action",
		t: 3,
		type: "click",
		label: "Применить",
		selector: "button",
	},
	{
		kind: "network",
		t: 4,
		requestId: "1",
		redirectHop: 0,
		url: "https://www.dev.shop.test/api/promo/apply",
		method: "POST",
		resourceType: "XHR",
		requestHeaders: [],
		status: 500,
	},
	{
		kind: "console",
		t: 5,
		level: "error",
		source: "exception",
		text: "TypeError: x is undefined\n    at apply",
	},
]

const report: Report = {
	schema: REPORT_SCHEMA,
	meta: {
		title: "Бронирование",
		url: "https://www.dev.shop.test/orders/reserve/",
		createdAt: 10,
		startedAt: 0,
		extensionVersion: "0.1.0",
		userAgent: "test",
		viewport: { width: 1440, height: 900 },
		language: "ru",
		mode: "instant-replay",
	},
	events,
	assets: [],
	plugins: {},
}

describe("environment", () => {
	it("takes the values of the plugins and the cookies that a plugin names as routing", async () => {
		const { values } = await environmentFacts(report, { locale: "en" })
		const environment = readEnvironment(report)

		expect(values).toEqual({ version: "2.0.0-617" })
		expect(environment.routingCookies.map((cookie) => cookie.name)).toEqual([
			"backend_api",
			"abExperiment202603_web_discounts",
			"api_host",
		])
	})

	it("restores settable routing cookies and names the HttpOnly ones instead of leaking session cookies [RPT-11]", () => {
		const snippet = environmentSnippet(readEnvironment(report))

		expect(snippet).toContain(
			'document.cookie = "backend_api=f-TASK-1356; domain=.dev.shop.test; path=/"',
		)
		expect(snippet).toContain(
			"HttpOnly, set them in DevTools → Application → Cookies: api_host",
		)
		expect(snippet).not.toContain("sessionid")
	})
})

describe("bug draft", () => {
	it("follows the QA template with facts from the report", async () => {
		const draft = buildBugDraft(
			report,
			"boom-www.dev.shop.test-20261017-0510.html",
			ru,
			await environmentFacts(report, { locale: "ru" }),
		)

		expect(draft.split("\n")[0]).toBe(
			"[/orders/reserve/] POST /api/promo/apply → 500",
		)
		expect(draft).toContain(
			"1. Предусловия: стенд www.dev.shop.test; сборка 2.0.0-617",
		)
		expect(draft).toContain("3. Ввести «SALE10» в «Промокод»")
		expect(draft).toContain("4. Нажать «Применить»")
		expect(draft).toContain("- TypeError: x is undefined")
		expect(draft).toContain("Уточнить: ожидаемое поведение")
	})

	it("is written in the chosen language, apart from the texts of the page", async () => {
		const draft = buildBugDraft(
			report,
			"report.html",
			intlFor("en"),
			await environmentFacts(report, { locale: "en" }),
		)
		const pageTexts = /«[^»]*»/g

		expect(draft).toContain(
			"1. Preconditions: stand www.dev.shop.test; build 2.0.0-617",
		)
		expect(draft).toContain("3. Type «SALE10» into «Промокод»")
		expect(draft.replace(pageTexts, "")).not.toMatch(/\p{Script=Cyrillic}/u)
	})
})

describe("environment snippet for host-only cookies", () => {
	it("omits the domain attribute and names the host to run on", () => {
		const hostOnly: Report = {
			...report,
			events: [
				{
					kind: "snapshot",
					t: 1,
					plugin: "environment",
					key: "cookies",
					value: [
						{
							name: "backend_api",
							value: "f-1",
							domain: "www.dev.shop.test",
							path: "/",
							httpOnly: false,
						},
					],
				},
			],
		}
		const snippet = environmentSnippet(readEnvironment(hostOnly))

		expect(snippet).toContain('document.cookie = "backend_api=f-1; path=/"')
		expect(snippet).toContain("// Run on www.dev.shop.test")
	})
})

describe("bug draft on a stand with ads and analytics", () => {
	it("puts the first-party failure in the title and only counts third-party noise [RPT-10]", () => {
		const noisy: Report = {
			...report,
			events: [
				{
					kind: "network",
					t: 1,
					requestId: "ad",
					redirectHop: 0,
					url: "https://googleads.g.doubleclick.net/pagead/viewthroughconversion/1/",
					method: "GET",
					resourceType: "Script",
					requestHeaders: [],
					failed: { errorText: "", canceled: false, blockedReason: "csp" },
				},
				{
					kind: "console",
					t: 2,
					level: "error",
					source: "browser",
					text: "Framing 'https://mc.yandex.ru/' violates the following Content Security Policy directive",
				},
				...events,
			],
		}
		const draft = buildBugDraft(noisy, "report.html", ru)

		expect(draft.split("\n")[0]).toBe(
			"[/orders/reserve/] POST /api/promo/apply → 500",
		)
		expect(draft).not.toContain("doubleclick")
		expect(draft).not.toContain("Framing")
		expect(draft).toContain(
			"Сбоев сторонних запросов и заблокированных картинок и шрифтов: 1",
		)
	})
})

describe("bug draft start page", () => {
	it("opens the page loaded last before the first step, not the first page of the window", () => {
		const browsing: Report = {
			...report,
			events: [
				{
					kind: "navigation",
					t: 0,
					url: "https://www.dev.shop.test/hotel/russia/adler/",
					cause: "load",
				},
				{
					kind: "navigation",
					t: 1,
					url: "https://www.dev.shop.test/",
					cause: "load",
				},
				...events,
			],
		}

		expect(buildBugDraft(browsing, "report.html", ru)).toContain(
			"2. Открыть https://www.dev.shop.test/\n",
		)
	})
})

describe("bug draft noise from blocked assets", () => {
	it("keeps an ORB-blocked first-party image out of the title [RPT-10]", () => {
		const blocked: Report = {
			...report,
			events: [
				{
					kind: "network",
					t: 1,
					requestId: "img",
					redirectHop: 0,
					url: "https://cdn.shop.example/t/1024x768/partner/photo.JPEG",
					method: "GET",
					resourceType: "Image",
					requestHeaders: [],
					failed: { errorText: "net::ERR_BLOCKED_BY_ORB", canceled: false },
				},
				...events,
			],
		}

		expect(buildBugDraft(blocked, "report.html", ru).split("\n")[0]).toBe(
			"[/orders/reserve/] POST /api/promo/apply → 500",
		)
	})
})

// A mobile search page recorded on a real stand.
const mobileSerp: Report = {
	...report,
	meta: {
		...report.meta,
		url: "https://stage.p.shop.example/hotel/russia/moscow/?search=yes",
		userAgent:
			"Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/156.0.0.0 Mobile Safari/537.36",
		viewport: { width: 390, height: 844 },
		language: "en-US",
	},
	events: [
		{
			kind: "console",
			t: 1,
			level: "error",
			source: "console",
			text: "Firebase initialization error Error: Notifications are disabled!",
			url: "https://static.shopcdn.test/master/b174628/_next/static/chunks/pages/_app-1.js",
			stack:
				"    at <anonymous> (https://static.shopcdn.test/master/b174628/_next/static/chunks/pages/_app-1.js:24:229)\n    at <anonymous> (https://shop.chat.example/widget/latest.js:2:1052161)",
		},
		{
			kind: "network",
			t: 2,
			requestId: "serp",
			redirectHop: 0,
			url: "https://stage.p.shop.example/hotel/search/v2/site/serp?body=%7B%7D",
			method: "GET",
			resourceType: "Other",
			requestHeaders: [],
			status: 500,
		},
		{
			kind: "network",
			t: 2,
			requestId: "aborted",
			redirectHop: 0,
			url: "https://stage.p.shop.example/favicon.ico",
			method: "GET",
			resourceType: "Other",
			requestHeaders: [],
			failed: { errorText: "net::ERR_ABORTED", canceled: false },
		},
	],
}

describe("bug draft on a Next page", () => {
	it("puts a failed API request that Chrome types Other in the title", () => {
		expect(buildBugDraft(mobileSerp, "report.html", ru).split("\n")[0]).toBe(
			"[/hotel/russia/moscow/] GET /hotel/search/v2/site/serp → 500",
		)
	})

	it("counts a widget error that the page console wrapper logs, without making it a fact", () => {
		const draft = buildBugDraft(mobileSerp, "report.html", ru)

		expect(draft).not.toContain("Firebase")
		expect(draft).toContain(
			"Ошибок в консоли из сторонних скриптов (виджеты, реклама): 1",
		)
	})

	it("names the window size and the browser", () => {
		expect(buildBugDraft(mobileSerp, "report.html", ru)).toContain(
			"окно 390×844, мобильный Chrome 156 (Android), язык en-US",
		)
	})
})

describe("bug draft across tabs", () => {
	// SERP → hotel card → hotel page in a new tab → Reserve; QA went back to the SERP.
	const serp = "https://shop.dev.stand.test/hotel/en-us/italy/rome/"
	const hotel = `${serp}mid7542655/empire_palace_hotel/`
	const group: Report = {
		...report,
		meta: { ...report.meta, url: hotel, savedTab: 1 },
		tabs: [
			{ title: "Rome hotels", url: serp },
			{ title: "Empire Palace", url: hotel, openedBy: 0 },
		],
		events: [
			{ kind: "navigation", t: 1, url: serp, cause: "load" },
			{
				kind: "action",
				t: 2,
				type: "click",
				label: "Empire Palace",
				selector: "a",
			},
			{ kind: "tab", t: 3, tab: 1, action: "opened" },
			{ kind: "tab", t: 3, tab: 1, action: "activated" },
			{ kind: "navigation", t: 4, url: hotel, cause: "load", tab: 1 },
			{
				kind: "action",
				t: 5,
				type: "click",
				label: "Reserve",
				selector: "button",
				tab: 1,
			},
			{ kind: "tab", t: 6, tab: 0, action: "activated" },
		],
	}

	it("walks the steps through the tabs and starts on the first tab", () => {
		const draft = buildBugDraft(group, "report.html", ru)

		expect(draft).toContain(
			[
				`2. Открыть ${serp}`,
				"3. Нажать «Empire Palace»",
				`4. Страница открывает новую вкладку ${hotel}`,
				"5. Нажать «Reserve»",
				`6. Перейти на вкладку ${serp}`,
			].join("\n"),
		)
		expect(draft).toContain("вкладок: 2")
	})
})

describe("bug draft with editor comments", () => {
	it("lists the comments with their time in the kept part and their files", () => {
		const commented: Report = {
			...report,
			meta: { ...report.meta, startedAt: 1000 },
			comments: [
				{
					id: "1",
					createdAt: 0,
					text: "Цена прыгнула",
					target: { kind: "time", t: 66_000 },
					attachments: [
						{ id: "f", name: "screen.mp4", mimeType: "video/mp4", size: 1 },
					],
				},
				{
					id: "2",
					createdAt: 0,
					text: "Воспроизводится только в Safari",
					target: { kind: "report" },
					attachments: [],
				},
			],
		}

		expect(buildBugDraft(commented, "report.html", ru)).toContain(
			[
				"Комментарии QA",
				"- [1:05] Цена прыгнула (файлы: screen.mp4)",
				"- Воспроизводится только в Safari",
			].join("\n"),
		)
	})
})

describe("bug draft identifiers", () => {
	it("gives the trace ID of a failed request and the booking identifiers of the report", () => {
		const draft = buildBugDraft(
			{
				...report,
				events: [
					{
						kind: "navigation",
						t: 1,
						url: "https://www.dev.shop.test/orders/success/tok_12345678/",
						cause: "load",
					},
					{
						kind: "network",
						t: 2,
						requestId: "f",
						redirectHop: 0,
						url: "https://www.dev.shop.test/api/v2/orders/order_status/tok_12345678/",
						method: "GET",
						resourceType: "XHR",
						requestHeaders: [],
						responseHeaders: [{ name: "X-Request-Id", value: "req-500" }],
						status: 500,
					},
				],
			},
			"boom.html",
			ru,
		)

		expect(draft).toContain(
			"- GET /api/v2/orders/order_status/tok_12345678/ → 500 (trace req-500)",
		)
		expect(draft).toContain("- order_token tok_12345678")
	})
})

describe("bug draft without a failure", () => {
	it("keeps a boom signal out of the title and asks QA to check it [RPT-10]", () => {
		const draft = buildBugDraft(
			{
				...report,
				meta: { ...report.meta, endedAt: 100_000 },
				events: [
					{
						kind: "dom",
						t: 1,
						event: { type: 2, timestamp: 1, data: {} } as never,
					},
					{
						kind: "action",
						t: 1000,
						type: "click",
						label: "Применить",
						role: "button",
						selector: "button",
					},
				],
			},
			"boom.html",
			ru,
		)
		const [title] = draft.split("\n")

		expect(title).toBe(
			"[/orders/reserve/] Уточнить: действие и некорректный результат",
		)
		expect(draft).toContain(
			"Уточнить: фактический результат\n- Проверить, сигнал boom: После нажатия на «Применить» ничего не изменилось",
		)
	})
})
