# boom: instructions for coding agents

boom is a Chrome extension for QA: it records a bug on a test stand and saves one report archive with a DOM replay, console, network and application state, which the viewer on the boom Pages site opens. These rules apply to the whole checkout. Work from the repository root.

## Working rules

1. **Think before coding.** State the significant assumptions and the success criteria. Research the available facts yourself; if an ambiguity changes the task result, ask. Propose a simpler solution when it solves the task.
2. **Simplicity first.** Write the minimum code for the current task, without features for the future and without one-time abstractions. Before you write your own implementation, check the standard capabilities of WXT, rrweb and the Chrome APIs.
3. **Surgical changes.** Change only what is necessary. Keep existing user changes, including staged ones. Do not include adjacent fixes and refactoring in the task.
4. **Goal-driven execution.** Bring the result to verification. Fix the errors that your change causes, run the affected checks again and report their limits.
5. **Surface conflicts.** Do not mix contradictory models. Explain why you chose the more current or better-verified approach; mark any remaining contradiction explicitly.
6. **Read before writing.** Before a change, read the affected exports, their direct consumers and the shared utilities. Do not replace a contract that you do not understand with a guess.
7. **Test intent.** Test the domain reason for the behavior: a test must catch a broken invariant, not reproduce the implementation. Do not add an artificial test for a simple text edit.
8. **Match conventions.** Follow the existing patterns and Biome. Discuss a harmful convention explicitly; do not silently create a second style.
9. **Keep the glossary current.** When a change adds or renames a domain term or changes its meaning, update `CONTEXT.md` in the same change, as `glossary-format.md` specifies.

## Commands and checks

Use the tools from `mise.toml` (`mise install`: Node.js and hk, whose Git hooks are in `hk.pkl`), npm and local dependencies (`npm ci`; `prepare` runs `wxt prepare`). The tasks in `mise.toml` run `npm ci` when `package-lock.json` changes.

- During work: run only the checks that the change needs, and only on the changed files: `npx --no-install biome check <files>`, `npx --no-install vitest run <test files>`, and `npm run typecheck` when types or exports change. A documentation-only edit needs no code checks. Do not format unrelated files.
- At the end of the task, once: `mise run verify` — TypeScript, unit tests, Biome, Knip, production build of the viewer and the extension.
- When the change affects capture, plugins or the viewer, also run `mise run e2e` at the end.
- Run checks without approval.

## Documentation

Always run `tree docs` at the beginning (without `tree`: `find docs -name '*.md' | sort`) to get an overview of durable documents; the file names say what each one owns. Before you change code, read the owner document of each topic that the change touches, and `code-style-and-folders.md` before you write or review code. Before you change documentation, read `documentation-rules.md`. During multi-step work, update `work-in-progress.md`; do not store secrets there.

## Invariants

- A plugin failure never stops the recording: the recorder isolates each plugin and records the failure as an event.
- The viewer is a static site on the boom Pages site. It reads a report only from a file that the user opens or from the demo report of the site, and sends no report data over the network; its only requests load its own files.
- The report archive and the event schema have versions. boom has no users yet, so the viewer reads only the current version of both.
- Network and console come from the Chrome DevTools Protocol; page patches capture only what CDP does not see.
- boom evaluates the file of a runtime plugin only in the recorded page and in a plugin frame, never in the service worker or in a page of the extension or the viewer (`docs/plugin-api.md` § Runtime plugins).
- The extension sends nothing over the network: the only way a report leaves the browser is the file that QA downloads. Its only requests of its own read the files of the runtime plugins that the user linked.
