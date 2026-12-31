import {
	QueryClient,
	QueryClientProvider,
	useQuery,
	useQueryClient,
} from "@tanstack/react-query"
import { createElement as h, useEffect, useState } from "react"
import { createRoot } from "react-dom/client"

// As in a real app: the client lives in a local variable, never in a global.
const queryClient = new QueryClient()
const BOOKING = ["booking", 7]

function Booking() {
	const client = useQueryClient()
	const booking = useQuery({
		queryKey: BOOKING,
		queryFn: () => fetch("/api/counter").then((response) => response.json()),
	})

	return h(
		"div",
		null,
		h("p", null, JSON.stringify(booking.data ?? null)),
		h(
			"button",
			{
				type: "button",
				onClick: () => client.setQueryData(BOOKING, { counter: -1 }),
			},
			"Cancel",
		),
		h(
			"button",
			{
				type: "button",
				onClick: () => client.invalidateQueries({ queryKey: BOOKING }),
			},
			"Reload",
		),
	)
}

/** After its bootstrap the app replaces the loader with a layout: React inserts the layout with the provider inside it. */
function App() {
	const [ready, setReady] = useState(false)
	useEffect(() => {
		setTimeout(() => setReady(true), 300)
	}, [])

	if (!ready) return h("div", null, "Loading")

	return h(
		"main",
		null,
		h(QueryClientProvider, { client: queryClient }, h(Booking)),
	)
}

createRoot(document.getElementById("app") as HTMLElement).render(h(App))
