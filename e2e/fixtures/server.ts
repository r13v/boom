import { createReadStream, existsSync } from "node:fs"
import { createServer, type ServerResponse } from "node:http"
import { extname, join } from "node:path"
import { build } from "vite"
import { DEMO_HOST, demoAnswer } from "./demo/api.ts"

// Two origins: the cross-origin iframe on 127.0.0.1 runs in its own process, as a payment iframe does.
export const MAIN_PORT = 4410
export const FRAME_PORT = 4411

const ROOT = import.meta.dirname
/**
 * Fixtures of plugins that live outside this repository, by `BOOM_FIXTURES`: pages next to an optional `api.ts`
 * with their API.
 */
const BUILD_FIXTURES = process.env.BOOM_FIXTURES
const buildApi: { answer?: typeof demoAnswer } =
	BUILD_FIXTURES && existsSync(join(BUILD_FIXTURES, "api.ts"))
		? await import(join(BUILD_FIXTURES, "api.ts"))
		: {}
/** The built viewer (`npm run build`). */
const VIEWER = "/viewer/"
/** Fixtures that are apps: React 19 has no browser build, so the server bundles them at start. */
const BUNDLES = "/build/"
const BUNDLE_DIR = join(ROOT, "../../dist/e2e-fixtures")
const LIBRARIES: Record<string, string> = {
	"/lib/redux.js": "node_modules/redux/dist/redux.js",
	"/lib/mobx.js": "node_modules/mobx/dist/mobx.umd.development.js",
}
const TYPES: Record<string, string> = {
	".html": "text/html",
	".js": "text/javascript",
	".css": "text/css",
	".svg": "image/svg+xml",
}

function send(
	response: ServerResponse,
	status: number,
	type: string,
	body: string,
) {
	response.writeHead(status, {
		"content-type": type,
		"access-control-allow-origin": "*",
	})
	response.end(body)
}

/** Longer than the slow request signal threshold of the viewer. */
const SLOW_MS = 3500

/** Answers a new number on every request, so a replayed answer differs from the live one. */
let counter = 0
let linkedVersion = 0

const handler = (
	request: import("node:http").IncomingMessage,
	response: ServerResponse,
) => {
	const url = new URL(request.url ?? "/", "http://localhost")
	// The demo shop is another site on the same server: its own files and API, and no cookie of the fixtures.
	const demo = request.headers.host === DEMO_HOST
	const answer = demo ? demoAnswer(url) : buildApi.answer?.(url)
	if (answer) return send(response, answer.status, answer.type, answer.body)
	if (url.pathname === "/api/echo")
		return send(
			response,
			200,
			"application/json",
			JSON.stringify({ ok: true, query: url.searchParams.get("q") }),
		)
	// A linked file of two runtime plugins whose team publishes a new version at every read.
	if (url.pathname === "/plugins/linked.boom.js") {
		linkedVersion += 1
		return send(
			response,
			200,
			"text/javascript",
			`boom.plugin({ name: "linked", version: "${linkedVersion}" })
boom.plugin({ name: "linked-tools", version: "${linkedVersion}" })`,
		)
	}
	if (url.pathname === "/api/counter") {
		counter += 1
		return send(response, 200, "application/json", JSON.stringify({ counter }))
	}
	if (url.pathname === "/api/fail")
		return send(
			response,
			500,
			"application/json",
			JSON.stringify({ error: "promo_expired" }),
		)
	if (url.pathname === "/graphql")
		return send(response, 200, "application/json", '{"data":{}}')
	if (url.pathname === "/graphql-error")
		return send(
			response,
			200,
			"application/json",
			JSON.stringify({ data: null, errors: [{ message: "Train not found" }] }),
		)
	if (url.pathname === "/api/slow") {
		setTimeout(
			() => send(response, 200, "application/json", '{"ok":true}'),
			SLOW_MS,
		)
		return
	}
	// `a.localhost` is another site than `localhost` for cookies and another origin for CORS, and still first-party.
	if (url.pathname === "/set-strict-cookie") {
		response.writeHead(200, {
			"content-type": "text/plain",
			"set-cookie": "sid=s-1; Path=/; SameSite=Strict",
		})
		return response.end("cookie set")
	}
	if (url.pathname === "/api/session") {
		response.writeHead(200, {
			"content-type": "application/json",
			"access-control-allow-origin": request.headers.origin ?? "*",
			"access-control-allow-credentials": "true",
		})
		return response.end(
			JSON.stringify({ user: request.headers.cookie ?? null }),
		)
	}
	if (url.pathname === "/api/no-cors") {
		response.writeHead(200, { "content-type": "application/json" })
		return response.end('{"secret":true}')
	}
	if (url.pathname === "/sentry-tunnel")
		return send(response, 200, "application/json", "{}")
	if (url.pathname === "/api/frame")
		return send(
			response,
			402,
			"application/json",
			JSON.stringify({ error: "3ds_required" }),
		)

	const file = fileOf(url.pathname, demo)
	if (!existsSync(file)) return send(response, 404, "text/plain", "not found")

	response.writeHead(200, {
		"content-type": TYPES[extname(file)] ?? "application/octet-stream",
		...(!demo && { "set-cookie": "visitor=v-1356; Path=/" }),
		// A static host may answer with Vary: Origin; the cache of the viewer service worker has to match despite it.
		...(url.pathname.startsWith(VIEWER) && { vary: "Origin" }),
	})
	createReadStream(file).pipe(response)
}

function fileOf(pathname: string, demo: boolean) {
	const library = LIBRARIES[pathname]
	if (library) return join(ROOT, "../..", library)
	if (demo)
		return join(ROOT, "demo", pathname === "/" ? "index.html" : pathname)
	if (pathname.startsWith(BUNDLES))
		return join(BUNDLE_DIR, pathname.slice(BUNDLES.length))
	if (pathname.startsWith(VIEWER))
		return join(
			ROOT,
			"../../dist/viewer",
			pathname.slice(VIEWER.length) || "index.html",
		)

	const file = join(ROOT, pathname === "/" ? "redux.html" : pathname)

	return BUILD_FIXTURES && !existsSync(file)
		? join(BUILD_FIXTURES, pathname)
		: file
}

// A production build, as on a stand: React and TanStack Query with minified component names.
await build({
	configFile: false,
	logLevel: "error",
	define: { "process.env.NODE_ENV": JSON.stringify("production") },
	build: {
		outDir: BUNDLE_DIR,
		emptyOutDir: true,
		lib: {
			entry: join(ROOT, "tanstack-query/app.ts"),
			formats: ["iife"],
			name: "fixture",
			fileName: () => "tanstack-query.js",
		},
	},
})

createServer(handler).listen(MAIN_PORT, "localhost")
createServer(handler).listen(FRAME_PORT, "127.0.0.1")
