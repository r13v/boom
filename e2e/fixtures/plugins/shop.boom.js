// A runtime plugin for the demo shop (`e2e/fixtures/demo`): what a product team writes to teach boom its product.
boom.plugin({
	name: "shop",
	version: "1",
	identifiers: [
		{
			kind: "request_id",
			label: "Request",
			pattern: /"request_id":"(req_\w+)"/g,
		},
	],

	// In the page, before its scripts.
	record(context, page) {
		const cart = () =>
			JSON.parse(page.localStorage.getItem("kettle.cart") ?? "{}")
		context.snapshot("cart", cart())
		page.addEventListener(
			"submit",
			context.guard(
				(event) => {
					if (event.target.id !== "promo") return
					context.emit("promo", {
						code: page.document.getElementById("code").value,
					})
					context.snapshot("cart", cart())
				},
				() => {},
			),
			true,
		)
	},

	// In the viewer: the report comes through `report`, a part at a time.
	async environment(report, moment) {
		const snapshots = await report.snapshots(moment)
		const products = Object.keys(snapshots["shop/cart"] ?? {})
		const [request] = await report.matches(/req_\w+/g, 1)

		return {
			facts: [{ label: "Cart", value: products.join(", ") || "empty" }],
			preconditions:
				products.length > 0 ? [`cart: ${products.join(", ")}`] : [],
			links: request
				? [
						{
							label: "Logs of the request",
							url: `https://logs.shop.example/?request=${request}`,
						},
					]
				: [],
		}
	},

	tab: {
		title: "Shop",
		async render(root, report, moment) {
			const promos = (await report.events("plugin")).filter(
				(event) => event.plugin === "shop",
			)
			const snapshots = await report.snapshots(moment)
			const products = Object.keys(snapshots["shop/cart"] ?? {})
			root.innerHTML = "<h3>Promo codes</h3>"
			root.querySelector("h3").textContent += ` for ${products.join(", ")}`
			const list = root.appendChild(document.createElement("ul"))
			for (const promo of promos)
				list.appendChild(document.createElement("li")).textContent =
					promo.data.code
		},
	},
})
