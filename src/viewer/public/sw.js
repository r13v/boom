// Keeps the code of the viewer for offline use. Network first: an online open always gets the latest build, and the
// cache answers only when the site is out of reach. Report files of QA never pass through here: the viewer
// reads them with the File API. The demo report of the site passes through and is not cached.
const SCOPE = new URL(self.registration.scope)
// One cache per scope: a service worker of another scope on this origin must not drop the bundles of this one.
const CACHE = `boom-viewer ${SCOPE.pathname}`
const PAGE = SCOPE.href

/** The viewer page itself; other pages of the site (latest.json, the build zip, the install scripts) are not cached. */
const isViewerPage = (url) =>
	url.origin === SCOPE.origin &&
	(url.pathname === SCOPE.pathname ||
		url.pathname === `${SCOPE.pathname}index.html`)

/**
 * Caches a build: its bundles first, then the page that names them, so the cached page always has its bundles even
 * when the network drops in between. Vite writes the hashed bundle names into index.html.
 */
async function cacheBuild(page) {
	const html = await page.clone().text()
	const files = [...html.matchAll(/(?:src|href)="(\.\/assets\/[^"]+)"/g)].map(
		(match) => new URL(match[1], PAGE).href,
	)
	const cache = await caches.open(CACHE)
	await cache.addAll(files)
	await cache.put(PAGE, page)

	// The bundles of older builds go away; the cached page names only the new ones.
	const keep = new Set(files)
	for (const request of await cache.keys())
		if (request.url !== PAGE && !keep.has(request.url))
			await cache.delete(request)
}

self.addEventListener("install", (event) => {
	event.waitUntil(
		fetch(PAGE, { cache: "no-store" })
			.then(cacheBuild)
			.then(() => self.skipWaiting()),
	)
})

self.addEventListener("activate", (event) =>
	event.waitUntil(self.clients.claim()),
)

self.addEventListener("fetch", (event) => {
	const { request } = event
	const url = new URL(request.url)
	const navigation = request.mode === "navigate"
	if (request.method !== "GET" || url.origin !== SCOPE.origin) return
	if (navigation && !isViewerPage(url)) return

	event.respondWith(
		(async () => {
			try {
				const response = await fetch(request)
				if (response.ok && navigation)
					event.waitUntil(cacheBuild(response.clone()).catch(() => {}))

				return response
			} catch (error) {
				const cache = await caches.open(CACHE)
				// A static host may answer with Vary: Origin, and the page loads its bundles as CORS requests with an Origin
				// header that the cached requests do not have. The cached files are of this origin, so Vary does not matter.
				const cached = await cache.match(navigation ? PAGE : request, {
					ignoreVary: true,
				})
				if (cached) return cached

				throw error
			}
		})(),
	)
})
