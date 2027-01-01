# Documentation rules

Follow the spirit of Unix when you work with the documentation in `docs/` and with code comments.

- Document only what would surprise an experienced engineer who knows TypeScript, Chrome extensions (Manifest V3), the Chrome DevTools Protocol, rrweb, Vite with WXT, Vitest and Playwright. Contracts and reasons, not a retelling of the code.
- When you update `docs/` or comments, bring them in sync with the project: remove stale and obvious text, update the surprises.
- Each topic has one owner document; the file name says which. Other documents refer to it and do not repeat it. A number or a limit lives in one place: the owner or the code.
- Describe the current state only. No history ("was", "used to", "previously", "no longer", "Done"), no run or ticket dates, no commit hashes. Support for old data is a current contract, not history.
- Plans live only in `work-in-progress.md`. Do not describe an unimplemented item as working.
- `docs/backlog` holds feature proposals that nobody works on yet: one self-contained document per feature, marked as a proposal. When work on a feature starts, its plan moves to `work-in-progress.md`; when it ships, its contracts move to the owner documents and the proposal goes away.
- A contract change updates its owner document in the same change.
- Give descriptive kebab-case file names: `tree docs` shows only the names.
- Assume the reader can grep and follow a path. Mention an npm script, a file or a function by name instead of retelling it.
- The full doc tree is in the context at the start of each session. Refer to a document by its file name in backticks when the name is unambiguous in the tree, for example `plugin-api.md`; refer to its section as `plugin-api.md` § Lifecycle. Refer to any other file by its repo-root path without a leading slash, for example `src/viewer/main.tsx`. Do not use Markdown links or `../` paths for repository files. External URLs stay links. `README.md` is for people and keeps Markdown links.
- Every path exists and has no line number.
- Use the domain terms of the norm (`norm context` lists them, `AGENTS.md` rule 9 says when to update it); the UI uses them verbatim. A document names a rule of the norm by its ID and does not repeat its text. Write in English for clarity (STE clarity mode): active voice, short sentences. `work-in-progress.md` may be in Russian.
- No manual wrapping of lines in Markdown files.
- No tables unless asked: use lists.
- `AGENTS.md` stays minimal: working rules, commands, invariants and the pointers that `tree docs` cannot show.

Before you commit a documentation edit:

- Every referenced path exists; only templates such as `<name>` may be missing: ``grep -ohE '`(docs|src|e2e|scripts)/[^`]+`' AGENTS.md docs/*.md | tr -d '`' | sed 's/ §.*//' | sort -u | while read p; do ls -d "$p" >/dev/null 2>&1 || echo "missing: $p"; done``.
- No history: `grep -nE 'previously|used to|was changed|migrated|no longer|Done|Implemented|20[0-9]{2}-[0-9]{2}-[0-9]{2}' AGENTS.md README.md docs/*` finds nothing new outside `work-in-progress.md`.
- No duplicates: grep all documents for the topic and keep the text only in its owner.
- `git diff --check`.
