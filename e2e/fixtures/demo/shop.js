const CART_KEY = "kettle.cart"
const money = (cents) => `$${(cents / 100).toFixed(2)}`

const initial = {
	products: [],
	cart: JSON.parse(localStorage.getItem(CART_KEY) ?? "{}"),
	discount: 0,
}

function reducer(state = initial, action) {
	if (action.type === "catalog/loaded")
		return { ...state, products: action.products }
	if (action.type === "cart/added")
		return {
			...state,
			cart: { ...state.cart, [action.id]: (state.cart[action.id] ?? 0) + 1 },
		}
	if (action.type === "promo/applied")
		return { ...state, discount: action.percent }

	return state
}

const enhancers = [window.__REDUX_DEVTOOLS_EXTENSION__?.()].filter(Boolean)
const store = Redux.createStore(reducer, Redux.compose(...enhancers))
const element = (id) => document.getElementById(id)

function render() {
	const { products, cart, discount } = store.getState()
	element("catalog").innerHTML = products
		.map(
			(product) => `<li>
				<img src="/img/tea.svg?hue=${product.hue}" alt="" />
				<strong>${product.name}</strong>
				<p>${product.note}</p>
				<span class="price">${money(product.price)} <button type="button" data-add="${product.id}">Add to cart</button></span>
			</li>`,
		)
		.join("")
	const lines = Object.entries(cart).map(([id, count]) => ({
		product: products.find((item) => item.id === id),
		count,
	}))
	const known = lines.filter((line) => line.product)
	element("cart").innerHTML = known
		.map(
			(line) =>
				`<li><span>${line.product.name} × ${line.count}</span><span>${money(line.product.price * line.count)}</span></li>`,
		)
		.join("")
	const sum = known.reduce(
		(total, line) => total + line.product.price * line.count,
		0,
	)
	element("total").textContent = money(Math.round(sum * (1 - discount / 100)))
	element("discount").hidden = discount === 0
	element("discount").textContent = `Discount ${discount}%`
}

async function loadCatalog(query) {
	const response = await fetch(`/api/products?q=${encodeURIComponent(query)}`)
	const { products } = await response.json()
	store.dispatch({ type: "catalog/loaded", products })
	console.info(`Catalog loaded: ${products.length} products for "${query}"`)
}

async function applyPromo(code) {
	const response = await fetch("/api/promo", {
		method: "POST",
		headers: { "content-type": "application/json" },
		body: JSON.stringify({ code, cart: store.getState().cart }),
	})
	const answer = await response.json()
	// The bug of the demo: an error answer has no `discount`, so this line throws and the button stays busy.
	store.dispatch({ type: "promo/applied", percent: answer.discount.percent })
}

store.subscribe(render)
store.subscribe(() =>
	localStorage.setItem(CART_KEY, JSON.stringify(store.getState().cart)),
)

element("search").addEventListener("submit", (event) => {
	event.preventDefault()
	void loadCatalog(element("query").value)
})
element("catalog").addEventListener("click", async (event) => {
	const id = event.target.dataset?.add
	if (!id) return
	store.dispatch({ type: "cart/added", id })
	await fetch("/api/cart", {
		method: "POST",
		headers: { "content-type": "application/json" },
		body: JSON.stringify({ id }),
	})
})
element("promo").addEventListener("submit", async (event) => {
	event.preventDefault()
	const button = element("apply")
	button.disabled = true
	button.textContent = "Applying…"
	await applyPromo(element("code").value)
	button.disabled = false
	button.textContent = "Apply"
})

void loadCatalog("")
