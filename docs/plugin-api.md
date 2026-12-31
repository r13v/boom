# Plugin API

A plugin teaches boom about one library or one product. The contract is the `Plugin` type in `src/shared/plugin.ts`. `boom.plugins.ts` lists the plugins of the build, in install order; `src/plugins/registry.ts` reads the list. The plugins of the core live in `src/plugins/<name>`. What boom knows about a product comes through the contract: a team keeps the plugins of its product in its own repository and gives them to boom as one file of runtime plugins (§ Runtime plugins).

## Contract

A plugin is `{ name, version }` with any of the parts below.

### Data

Data fields are plain values, so every part of boom reads them, the background included.

- `firstParty`: sites of the product besides the site of the page. Requests to them count as first party (`src/shared/first-party.ts`).
- `identifiers`: patterns of values that people look up in logs and admin pages. boom finds them in navigations, first-party requests and analytics pushes; the Environment tab lists them by `label`, the bug draft by `kind`.
- `cookies`: one pattern of cookie names per role, `routing`, `display` and `popup`. The environment snippet, the Playwright test and the comparison of two reports use the cookies that have a role.
- `sentry`: Sentry hosts with their organization slug; without it a Sentry event has no issue link.

### Environment

- `environment(report, moment)` runs in the viewer and, at save, in the offscreen document of the extension, and returns `EnvironmentFacts`: rows of the stand card, sections of the Environment tab, lines of the preconditions, the actor, values for the comparison of two reports, links, and link templates for a request ID. Every field is optional; boom joins the facts of all plugins in list order.
- The plugin does not hold the report. It asks the `ReportReader` for what it needs: `snapshots`, `events` of one kind, `matches` of a pattern in the requests, and the `identifiers`. Every call is asynchronous.
- `moment` gives the player time, the tab and the locale. The plugin writes its texts in that locale; boom does not translate them.
- A plugin that throws or does not answer in `PLUGIN_ANSWER_MS` adds nothing, and a field of another shape is left out; the other plugins still answer.

### Record

- `record(context, page)` runs once per document, in the page world, before any page script. It sets traps for globals that the page creates later; it must not assume they exist.
- `context.emit(type, data)` adds a timed plugin event, for example a Redux action.
- `context.snapshot(key, value)` records the current value of `key`. The viewer shows the latest snapshot at or before the selected moment, and the report keeps the latest snapshot of every key even when it is older than the window. Push a snapshot when the value changes; nothing pulls at save time.
- `context.guard(callback, fallback)` wraps a callback that the page calls later (a store enhancer, a setter). A thrown error becomes a `plugin-error` event and the page gets `fallback(...args)` instead.
- Errors in `record`, `emit` and `snapshot` become `plugin-error` events; an error in `record` has the phase `install`. A plugin never breaks the page or the recording.
- Data is copied through JSON; a value above `MAX_PLUGIN_DATA_CHARS` of JSON becomes `{ truncated, size, preview }`, and an unserializable value becomes `{ unserializable }` (`src/recorder/plugin-host.ts`).
- A plugin counts as detected once it emits, snapshots or fails; only detected plugins appear in `Report.plugins`, with their `version`. Raise `version` when the shape of the plugin data changes; the viewer reads data by this version.
- Throw from `record` only for a real failure. A page without the library is the normal case: set the trap and stay silent, because a `plugin-error` also marks the plugin as detected.
- With the debug log on (`capture-pipeline.md` § Debug log), the host logs each installed plugin, the first event of each type, the first snapshot of each key and every failure. A plugin that is installed but never fires is a trap that the page did not reach.
- `guard` failures are filed under phase `emit`. To pass the page an object whose methods it calls later, wrap each method with `guard`.

### Tab

- `tab: { title, render(root, report, moment) }` adds a tab to the inspector. boom calls `render` with an element of the plugin's own document, the `ReportReader` and the moment, again at every new player time; `render` may be asynchronous, and when the player moves faster than the plugin draws, the plugin gets the latest moment next. The plugin draws with plain DOM calls.
- Only a runtime plugin has a tab: the tab is a frame, and a plugin of the build has none.

## Runtime plugins

A runtime plugin comes in one plain JavaScript file that calls `boom.plugin({...})` with a `Plugin`, once per plugin: a file may hold several plugins, such as the plugins of one company. QA adds the file or a link to it on the plugins page of the extension (the popup opens it), or the file in the Plugins dialog of the viewer menu; no build is needed. `e2e/fixtures/plugins/shop.boom.js` is a complete example.

- The file has no imports and no build step, and two contexts evaluate it: the page for `record`, the plugin frame for the rest. Code at the top level of the file runs in both, so keep it to the `boom.plugin` call and helpers.
- At install a plugin frame evaluates the file and reads the `PluginData` of each plugin from it (`src/shared/plugin-data.ts`): name, version, the data fields with each `RegExp` as source and flags, and which parts the plugin has. boom stores the file with the data of its plugins (`PluginFile`): the extension in `storage.local`, the viewer site in `localStorage`. A file that throws, registers no plugin, has a plugin without a name or a version, names two plugins alike, or takes the name of a plugin of the build is refused with the error. A new file replaces the file of the same link and every file that has a plugin of one of its names (`withFile`).
- A link (`PluginFile.url`) lets a team publish one file for everybody. The link is `https`, or `localhost` for the author of a plugin, because the file runs in every armed page. The extension reads it with the cookies of the user, so the link may point into a private repository; the manifest has `<all_urls>` in `host_permissions` for that. The background reads every link again at the start of the browser, every `PLUGINS_REFRESH_MINUTES` and on "Check for updates" (`refreshPlugins` in `src/extension/entrypoints/background.ts`); the offscreen document says what a newer file is. A link that fails, or a file that is not a file of plugins, keeps the installed file, and the plugins page shows why. One refresh runs at a time and changes only the files that are still installed when it ends. An armed tab gets the newer file at its next arming. The viewer site has no links: it requests only its own files, and a report carries the files of its plugins.
- The service worker and the pages of the extension never evaluate the file. They read the data fields from `PluginData` (`pluginOf`), so the registry (`src/plugins/registry.ts`) holds the plugins of the build and the runtime plugins as one list, the plugins of the build first.
- `record`: when a tab is armed, the background adds one script per file that records before the recorder bundle, with `Page.addScriptToEvaluateOnNewDocument` (`runtimePluginScript` in `src/recorder/plugin-host.ts`). The script puts the file into a queue under `Symbol.for("boom.plugins")`; the recorder takes the queue and the host installs the plugins after the plugins of the build and before the replay starts, with the same isolation, so the first snapshot of a plugin is not later than the first moment of the replay. A file that throws becomes a `plugin-error` event of phase `install`. A plugin added while a tab is armed records from the next arming, in the documents that load after it. A file that throws names all its plugins in the event, so none of them counts as detected.
- `environment` and `tab` run in a plugin frame: `plugin-frame.html` in an `<iframe sandbox="allow-scripts">`; the extension also lists the page in `sandbox.pages` of the manifest. The frame has an opaque origin, no extension API and no access to the document of the viewer; its CSP is `default-src 'none'` with its own script, `unsafe-eval`, inline styles and `data:` images, so the plugin fetches nothing. The frame talks to its host over a `MessagePort` (`src/plugin-frame/protocol.ts`): the host calls `describe`, `environment` and `render`, and the frame asks the `ReportReader` of that call for the parts of the report.
- A frame that does not load in `FRAME_LOAD_MS` or does not answer `describe` in `DESCRIBE_MS` fails the plugin, not the viewer (`src/shared/plugin-frames.ts`); the Plugins dialog shows the error of a file that QA adds, and a line above the report names a plugin that did not start. The page waits for the frames of the installed plugins before it shows a report, within these limits. `environment` keeps the limit `PLUGIN_ANSWER_MS`.
- A report carries the files of the runtime plugins that were installed at save (`report-format.md` § File), so the report opens with the same facts and tabs on another machine. The viewer runs such a file only after the user agrees (`report-format.md` § Viewer). A plugin name runs once: a file of the report that the user lets run stands in for every installed file that has one of its names.
- Trust: a plugin is code that QA chose to run. In the page it has the rights of the page. In the frame it reads the whole report through the reader. The CSP of the frame blocks requests, but the frame can still leak data through WebRTC or a navigation of itself, so boom does not claim that a plugin cannot send a report away: install only plugins that you trust. An endless loop in a file freezes the tab that runs it, as in any page script; boom sets no limit on it.

## Conventions

- Event `type` and snapshot `key` are short kebab-case words: `action`, `init`, `state`, `live-settings`. A plugin that records several stores uses the store name as the key and puts it into event data.
- Throttle snapshots of state that changes on every keystroke or frame to at most one per second, and always record the last state (leading and trailing call): `throttle` in `src/plugins/lib/throttle.ts`.
- Several plugins may need one page global. Each wraps the existing property descriptor and chains to its getter and setter instead of replacing it; the descriptor stays `configurable`. `boom.plugins.ts` sets the install order.
- A core test that needs plugin data mocks `boom.plugins.ts` with a plugin of its own.
- A repository of plugins bundles them into one file with an IIFE build, imports only types from boom, and tests the built file through the e2e harness of boom (`e2e/extension.ts`, option `plugins`); `BOOM_FIXTURES` adds its fixture pages to the fixture server.
- Unit tests install the plugin with `installPlugins` from `src/recorder/plugin-host.ts` on a plain object as the page, or on `globalThis` when the library reads a global identifier such as `window`; vitest runs without a DOM. Event types are in `src/shared/report.ts`.

## Bridge

- Applications without a hook can push data themselves through `window.__QA_REC__.emit(plugin, type, data)` and `window.__QA_REC__.snapshot(plugin, key, value)` (`BRIDGE_GLOBAL`). The global exists only on armed tabs, so callers use optional chaining.

## Viewer

- The State tab shows the latest snapshots of all plugins at the player time and lists plugin events with a JSON tree; a plugin needs no viewer code for this.
- Its Changes mode diffs consecutive snapshots of each plugin key (`src/shared/json-diff.ts`): changed paths with old and new values, and the plugin events between the two snapshots, because snapshots are throttled. Array items are matched by `id`, `hash`, `uid`, `slug` or `key` when every item has it. A truncated value is compared as a whole. The watch box keeps only the paths that contain its text.

## Plugins of the core

- `redux`: defines `__REDUX_DEVTOOLS_EXTENSION__` and `__REDUX_DEVTOOLS_EXTENSION_COMPOSE__` as configurable accessors. The getter of the first returns a function that returns a store enhancer; it has no `connect`. A real Redux DevTools extension that sets the globals later is composed after the boom enhancer. Emits every action; throttles `state` snapshots (`STATE_THROTTLE_MS`), the last state included.
- `zustand`: wraps the redux accessor and adds `connect`, which the zustand `devtools` middleware calls. Emits `init` and `action` with the store name and snapshots each store under its name (`store-N` when unnamed). zustand turns `devtools` off in production builds unless the app passes `enabled: true`; a production site needs the bridge. On an armed tab the global turns zustand devtools on, which parses a stack trace for every unnamed `set`.
- `mobx`: sets `__MOBX_DEVTOOLS_GLOBAL_HOOK__`; MobX 6 calls `injectMobx` when it loads, in development and production builds. `spy` reports only in development builds, so a production site needs the bridge.
- `data-layer`: traps the `window.dataLayer` assignment and emits `push` with every item, the items already in the array included. gtm.js replaces `push` with a function that calls the push it read before; `push` is an accessor on the array, so the page function is kept and only the outermost call records.
- `tanstack-query`: TanStack Query v5 keeps no global, so the plugin finds the `QueryClient` in the React tree. React inserts a new subtree as one node, so for each added node (`__reactFiber$<random>`) a `MutationObserver` on the document walks the fiber `return` chain up and the inserted subtree down to a fiber whose `value` prop has `getQueryCache` and `getMutationCache`: the `QueryClientProvider` context provider; component names are minified in production. The plugin does not define `__REACT_DEVTOOLS_GLOBAL_HOOK__`: React DevTools does not install its hook when the global exists. Emits `query` on each `updated` and `removed` cache event, `mutation` on each mutation `updated` event (no variables or data), and throttles `queries` snapshots (`hash`, `queryKey`, `status`, `fetchStatus`, `stale`, `invalidated`, `disabled`, `observers`, `dataUpdatedAt`) on every query cache event, observer changes included. A `query` event carries `data` only for `setQueryData` (`manual`): fetched data is in the network response. `failed` and `error` events carry the error of their attempt: during a retry the query state can still hold the error of an earlier refetch. When the provider mounts in an urgent render, such as after a click, React runs effects before the observer callback and the first `fetch` event is missing; the snapshot still shows the query.
- `environment` is not a plugin: the background snapshots `cookies` with `Network.getCookies` at save time. The viewer shows them at every moment of the replay and in every tab: they describe the stand.
