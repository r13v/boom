/** The host of the demo shop; `e2e/demo-report.spec.ts` maps it to the fixture server. */
export const DEMO_HOST = "shop.example"

type Answer = { status: number; type: string; body: string }

const PRODUCTS = [
	{
		id: "sencha",
		name: "Sencha",
		note: "Green, grassy, Japan",
		price: 1250,
		hue: 110,
	},
	{
		id: "assam",
		name: "Assam",
		note: "Black, malty, India",
		price: 990,
		hue: 20,
	},
	{
		id: "oolong",
		name: "Tieguanyin",
		note: "Oolong, floral, China",
		price: 1890,
		hue: 60,
	},
	{
		id: "earl-grey",
		name: "Earl Grey",
		note: "Black with bergamot",
		price: 1100,
		hue: 260,
	},
	{
		id: "puer",
		name: "Shu Pu'er",
		note: "Dark, earthy, aged",
		price: 2400,
		hue: 0,
	},
	{
		id: "rooibos",
		name: "Rooibos",
		note: "Herbal, no caffeine",
		price: 850,
		hue: 340,
	},
]

const json = (body: unknown, status = 200): Answer => ({
	status,
	type: "application/json",
	body: JSON.stringify(body),
})

/** The API and the product pictures of the demo shop; `undefined` for a path that is a file. */
export function demoAnswer(url: URL): Answer | undefined {
	if (url.pathname === "/api/products") {
		const query = (url.searchParams.get("q") ?? "").toLowerCase()

		return json({
			products: PRODUCTS.filter((product) =>
				`${product.name} ${product.note}`.toLowerCase().includes(query),
			),
		})
	}
	if (url.pathname === "/api/cart") return json({ ok: true })
	if (url.pathname === "/api/promo")
		return json({ error: "promo_expired", request_id: "req_7f3a91c2" }, 500)
	if (url.pathname === "/img/tea.svg") {
		const hue = Number(url.searchParams.get("hue")) || 0

		return {
			status: 200,
			type: "image/svg+xml",
			body: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300"><rect width="400" height="300" fill="hsl(${hue} 35% 88%)"/><circle cx="200" cy="160" r="80" fill="hsl(${hue} 45% 45%)"/><circle cx="200" cy="160" r="56" fill="hsl(${hue} 50% 30%)"/><path d="M280 140q50 0 50 30t-50 30" fill="none" stroke="hsl(${hue} 45% 45%)" stroke-width="14"/></svg>`,
		}
	}

	return undefined
}
