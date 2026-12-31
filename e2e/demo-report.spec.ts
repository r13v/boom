import { copyFile } from "node:fs/promises"
import { resolve } from "node:path"
import { expect, test } from "@playwright/test"
import { DEMO_HOST } from "./fixtures/demo/api.ts"
import { recordOnStand } from "./stand.ts"

/**
 * Records the demo report of the site on the demo shop (`e2e/fixtures/demo`): a search, two products in the cart and
 * a promo code that the server refuses, which leaves the button busy. The file goes to `src/viewer/public`.
 */
test.skip(!process.env.BOOM_DEMO, "Set BOOM_DEMO=1 to record the demo report")
test.setTimeout(120_000)

/** The fixture server (`MAIN_PORT` in `e2e/fixtures/server.ts`). */
const SERVER = "localhost:4410"
const DEMO_REPORT = resolve("src/viewer/public/demo.boom.zip")

test("demo report", async () => {
	const { file, report, harness } = await recordOnStand(
		`http://${DEMO_HOST}/`,
		async (page) => {
			await page.getByRole("button", { name: "Add to cart" }).first().waitFor()
			await page.waitForTimeout(1500)
			await page
				.getByLabel("Search tea")
				.pressSequentially("black", { delay: 120 })
			await page.getByRole("button", { name: "Search" }).click()
			await page.waitForTimeout(1500)
			await page.getByRole("button", { name: "Add to cart" }).first().click()
			await page.waitForTimeout(1000)
			await page.getByRole("button", { name: "Add to cart" }).last().click()
			await page.waitForTimeout(1500)
			await page
				.getByLabel("Promo code")
				.pressSequentially("TEA10", { delay: 120 })
			await page.getByRole("button", { name: "Apply" }).click()
			await page.waitForTimeout(3000)
		},
		{ args: [`--host-resolver-rules=MAP ${DEMO_HOST} ${SERVER}`] },
	)
	await harness.close()

	// The parts of the story that the viewer shows: the refused promo code, the error it caused and the cart in the store.
	expect(
		report.events.some(
			(event) =>
				event.kind === "network" &&
				event.url.endsWith("/api/promo") &&
				event.status === 500,
		),
	).toBe(true)
	expect(
		report.events.some(
			(event) => event.kind === "console" && event.level === "error",
		),
	).toBe(true)
	expect(
		report.events.some(
			(event) => event.kind === "plugin" && event.plugin === "redux",
		),
	).toBe(true)

	await copyFile(file, DEMO_REPORT)
})
