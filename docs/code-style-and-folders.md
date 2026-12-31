# Code style

Priorities: readability, simplicity, maintainability. Biome (`biome.json`) checks formatting; review checks the other rules.

## Readability

1. **Separate steps with a blank line.** A guard clause, a computation and a result are separate paragraphs. Put a blank line before the final `return`, except in a block with a single statement.
2. **Name the result.** Assign a multi-line expression to a variable with a domain name, then return the variable.
3. **Keep ternaries short.** The condition is a variable or a call; the branches are simple values. Do not use a ternary after a multi-line expression.
4. **Use early return.** Remove unsuitable cases before the main scenario.
5. **Destructure a repeated path.** Instead of `run.output.a`, `run.output.b`, write `const { a, b } = run.output`.

## Simplicity

6. **Access data directly.** For the last N items, use `slice(-N)`; for the last item, use `at(-1)`. Do not compute an array of indexes to iterate over them.
7. **Do not nest callbacks deeper than one level.** Move a callback with several steps or with its own callback to a named function.
8. **Do not create abstractions for the future.** Extract a function or a constant for reuse or to name a non-obvious step. Do not add wrappers for future flexibility.

## Maintainability

9. **Name complex conditions.** For example, move a check for a finite positive number to `isPositiveNumber`.
10. **Name non-obvious literals.** A threshold, a window and a response code get a constant near their use.
11. **Explain the reason in a comment.** The code and the names must make the action clear.
12. **Keep shared helpers in one `lib` folder.** A helper of one module stays in that module; do not create copies.
13. **Give the extension of a relative import.** Write `.ts` in relative imports; Vite and WXT resolve the source files.
14. **Update dependencies deliberately.** Choose current stable versions, check compatibility and update the lockfile. Do not update the whole stack as part of an unrelated task.

## Code structure

- `src/extension/entrypoints` holds only WXT entrypoints: `background.ts` (service worker: CDP session, report assembly, download), `recorder.ts` (page world: rrweb and plugins; the background injects it through CDP), `popup/`, `offscreen/`, `editor/` (trim, comment and export of a report), `options/` (the plugins page), `plugin-frame.ts` (the script of the plugin frame). An entrypoint wires modules together; logic lives outside `entrypoints`.
- `src/extension/capture` — CDP sessions of an armed tab, network and console mapping, the event buffer; `src/extension/report` — report assembly and download.
- `src/recorder` — capture in the page: rrweb, actions, the plugin host.
- `src/plugin-frame` — the page that runs a runtime plugin outside the page: its protocol and its script, built by `vite.frame.config.ts` for the viewer site and as the WXT entrypoint `plugin-frame.ts` for the extension; `src/shared/plugin-frames.ts` is the host side. `src/viewer/plugins` — the runtime plugins of the viewer and the editor: the store, the Plugins dialog, the banner of a report and the tab of a plugin.
- `src/plugins/<name>` — one folder per plugin of the core, see `plugin-api.md`; `boom.plugins.ts` — the plugins of the build.
- Viewer UI: icons are Heroicons through `src/viewer/icons.tsx`; a `title` or the `aria-label` of an icon-only button becomes a tooltip of `src/viewer/tooltip-layer.tsx`; a secondary action goes into a `Menu` (`src/viewer/menu.tsx`) with a label and a one-line hint, so a screen shows its main actions only.
- Viewer, editor and site text: react-intl messages in ICU format, English in `src/viewer/i18n/en.ts` (the source and the default) and Russian in `src/viewer/i18n/ru.ts`; TypeScript checks every message ID and that `ru.ts` has every key. Text built outside React (the bug draft, the test case exports, signal labels) takes an `IntlShape`; the popup (`src/extension/entrypoints/popup`, no React) formats its texts with `intlFor`. The editor and the popup share one origin and one choice; they also copy it to `storage.local`, where the background reads it for the bug draft of a saved report. The headings of the test case exports stay English in both languages, because the test generators parse them. Write Russian as a Russian interface says it, not word for word.
- `src/viewer` — the report viewer, built by `vite.config.ts` into the static site in `dist/viewer`; its helpers are in `src/viewer/lib`, its tabs in `src/viewer/panels`, its service worker in `src/viewer/public`.
- `src/shared` — contracts that the recorder, the background and the viewer share: report format, plugin API, environment, bug draft.
- `src/public` — files that WXT copies into the extension as they are: the logo `icon.svg` (the source of truth, also used by the popup, the Pages site and the README) and `icon/<size>.png`, which WXT puts into the manifest. Export the PNGs again after a logo change: `rsvg-convert -w <size> -h <size> src/public/icon.svg -o src/public/icon/<size>.png` for 16, 32, 48 and 128.
- `e2e` — Playwright tests that load the built extension (`npm run build` first) against `e2e/fixtures`. React has no browser build, so `e2e/fixtures/server.ts` bundles the app fixtures, such as `e2e/fixtures/tanstack-query/app.ts`, with Vite when it starts.
- WXT auto-imports are off (`wxt.config.ts`): import `defineBackground`, `defineContentScript` and `browser` explicitly from `wxt/*`.
- The page world has no extension APIs. Code that runs in the page world uses only page globals and `window.postMessage`.

## Comments

Check all comments and JSDoc within the scope of the task. Do not extend the cleanup to adjacent code, and do not add comments where there were none.

Keep information that the code, names and types do not show:

- the reason for a decision, an external constraint or a workaround with a link to an issue or a specification;
- an invariant, an order of actions, concurrency or safety conditions;
- a unit of measurement, a format or an API contract;
- a current TODO with an owner or an issue.

Remove retelling of the code or the signature, history and development steps, commented-out code, empty separators, and done or ownerless TODOs.

Describe the current state briefly; keep conditions, limits and links. For example: "Not cached: the result depends on the replay cursor." Support for old data is a current contract, not change history.

Keep licenses, copyright, shebangs, directives (`biome-ignore`, `@ts-expect-error`, `@ts-ignore`, pragmas), machine annotations, executable examples and mandatory documentation. You can shorten the content of mandatory JSDoc; do not change the syntax of directives.

If a comment contradicts the code, fix it when the requirements are confirmed. If they are uncertain, report the conflict as MEDIUM and do not guess. Retelling, history and commented-out code are HIGH.

After the cleanup, check that the executable code did not change. For TypeScript, run `npm run verify`; for documentation, run `git diff --check` and the configured documentation linter. Comment cleanup does not need new tests.

## Example

A guard clause, named intermediate values and direct access to the last events:

```ts
const REPLAY_WINDOW_MS = 120_000

function replayWindow(events: RecorderEvent[], now: number) {
	const lastSnapshot = events.findLast(isFullSnapshot)
	if (!lastSnapshot) return []

	const windowStart = Math.min(lastSnapshot.timestamp, now - REPLAY_WINDOW_MS)

	return events.filter((event) => event.timestamp >= windowStart)
}
```

`isFullSnapshot` checks the rrweb event type; the window starts at a full snapshot so that the replay can render from the first event.
