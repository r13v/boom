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
9. **Keep the norm current.** The terms and rules of boom are in `norm.yaml` and `norm/*.yaml`. Before you change a file, run `norm context <file>`. When a change adds or renames a domain term, changes its meaning or changes a rule, update the norm in the same change; a human decides a term. For more instructions, run `norm skill`.

## Commands and checks

Use the tools from `mise.toml` (`mise install`: Node.js and hk, whose Git hooks are in `hk.pkl`), npm and local dependencies (`npm ci`; `prepare` runs `wxt prepare`). The tasks in `mise.toml` run `npm ci` when `package-lock.json` changes.

- During work: run only the checks that the change needs, and only on the changed files: `npx --no-install biome check <files>`, `npx --no-install vitest run <test files>`, and `npm run typecheck` when types or exports change. A documentation-only edit needs no code checks. Do not format unrelated files.
- At the end of the task, once: `mise run verify` — TypeScript, unit tests, Biome, Knip, production build of the viewer and the extension, then `norm check -since origin/main`.
- When the change affects capture, plugins or the viewer, also run `mise run e2e` at the end.
- Run checks without approval.

## Documentation

Always run `tree docs` at the beginning (without `tree`: `find docs -name '*.md' | sort`) to get an overview of durable documents; the file names say what each one owns. Before you change code, read the owner document of each topic that the change touches, and `code-style-and-folders.md` before you write or review code. Before you change documentation, read `documentation-rules.md`. During multi-step work, update `work-in-progress.md`; do not store secrets there.

## Invariants

The invariants are rules of the norm; a test names each rule that it proves by its ID. `norm context <ID>` prints a rule, and `norm context <topic>` the rules of `recordings`, `reports` or `plugins`.

- Across the whole of boom: PLG-1 (a plugin failure), PLG-2 (where the file of a runtime plugin runs), REC-1 (the Chrome DevTools Protocol as the source), REC-3 (the extension and the network), RPT-1 (the viewer and the network), RPT-2 (versions).
