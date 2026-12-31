import { expect, test } from "@playwright/test"
import {
	type Harness,
	launchWithExtension,
	recordPage,
	snapshotOf,
} from "./extension.ts"

let harness: Harness

test.beforeAll(async () => {
	harness = await launchWithExtension()
})

test.afterAll(async () => {
	await harness.close()
})

test("data-layer: GTM pushes before and after gtm.js replaces push, once each", async () => {
	const { report } = await recordPage(
		harness,
		"http://localhost:4410/data-layer.html",
		async (page) => {
			await page.getByRole("button", { name: "Book" }).click()
		},
	)
	const pushes = report.events.flatMap((event) =>
		event.kind === "plugin" && event.plugin === "data-layer"
			? [event.data]
			: [],
	)

	expect(pushes).toEqual([
		{ event: "shop.page", page_type: "serp" },
		{ event: "shop.click", "shop.click.target": "book" },
	])
})

test("mobx: actions through the devtools hook of a development build", async () => {
	const { report } = await recordPage(
		harness,
		"http://localhost:4410/mobx.html",
		(page) => page.click("#add"),
	)

	expect(
		report.events
			.filter((event) => event.kind === "plugin" && event.plugin === "mobx")
			.map((event) => event.kind === "plugin" && event.type),
	).toEqual(expect.arrayContaining(["action", "update"]))
})

test("tanstack-query: a provider inside a layout that replaces the loader, its fetch, setQueryData and invalidation", async () => {
	const { report } = await recordPage(
		harness,
		"http://localhost:4410/tanstack-query.html",
		async (page) => {
			await page.getByRole("button", { name: "Cancel" }).click()
			await page.getByRole("button", { name: "Reload" }).click()
			await page.getByText('{"counter":').waitFor()
			// The trailing snapshot of the throttle window, with the observer of the mounted component.
			await page.waitForTimeout(1000)
		},
	)
	const queries = report.events.flatMap((event) =>
		event.kind === "plugin" && event.plugin === "tanstack-query"
			? [event.data as Record<string, unknown>]
			: [],
	)

	// The first fetch starts right after the provider's commit; the plugin has to be subscribed by then.
	expect(queries.map((query) => query.action)).toEqual([
		"fetch",
		"success",
		"success",
		"invalidate",
		"fetch",
		"success",
	])
	expect(queries).toContainEqual(
		expect.objectContaining({ manual: true, data: { counter: -1 } }),
	)
	expect(snapshotOf(report, "tanstack-query", "queries")).toMatchObject({
		value: [{ queryKey: ["booking", 7], observers: 1 }],
	})
})
