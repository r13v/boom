import { execFile } from "node:child_process"
import { mkdir, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { promisify } from "node:util"
import { expect, test } from "@playwright/test"
import { playwrightTest } from "../src/shared/playwright-test.ts"
import { qaseMarkdown } from "../src/shared/test-case.ts"
import { intlFor } from "../src/viewer/i18n/messages.ts"
import {
	launchWithExtension,
	readDownloadedReport,
	sendToBackground,
	tabIdOf,
} from "./extension.ts"

const run = promisify(execFile)

test("a recorded form becomes a Playwright test that repeats the steps and stays red while the request fails", async () => {
	const harness = await launchWithExtension()
	const url = "http://localhost:4410/checkout.html"
	const page = await harness.context.newPage()
	await page.goto(url)
	const tabId = await tabIdOf(harness, url)
	await sendToBackground(harness, { type: "arm", tabId, reload: true })
	await page.waitForLoadState("load")
	await page.fill("#email", "qa@test.com")
	await page.locator("#email").blur()
	await page.check("#agree")
	await page.selectOption("#currency", { label: "EUR" })
	await page.click("[data-testid=pay]")
	await page.waitForTimeout(500)
	await sendToBackground(harness, { type: "save-instant-replay", tabId })
	const { report } = await readDownloadedReport(harness)
	await harness.close()

	const actions = report.events.filter((event) => event.kind === "action")
	expect(actions).toEqual(
		expect.arrayContaining([
			expect.objectContaining({
				testId: { attribute: "data-test-id", value: "email" },
			}),
			expect.objectContaining({
				testId: { attribute: "data-testid", value: "pay" },
			}),
		]),
	)
	expect(qaseMarkdown(report, intlFor("en"))).toContain(
		'`[data-test-id="email"]`',
	)

	// The generated test runs in its own Playwright process against the fixture server. Playwright finds no tests
	// under `test-results`, and the file must sit inside the repository to resolve `@playwright/test`.
	const dir = join(process.cwd(), ".data", "generated-test")
	await mkdir(dir, { recursive: true })
	await writeFile(
		join(dir, "bug.spec.ts"),
		playwrightTest(report, intlFor("en")),
	)
	await writeFile(
		join(dir, "playwright.config.ts"),
		'export default { testDir: ".", timeout: 20_000 }\n',
	)
	const result = await run("npx", ["playwright", "test", "-c", dir], {
		cwd: process.cwd(),
	}).catch((error: { stdout: string }) => error)

	// Red because `/api/fail` answers 500, after every step passed.
	expect(result.stdout).toContain("answered 500 in the report")
	expect(result.stdout).toContain("1 failed")
})
