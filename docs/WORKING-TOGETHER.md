# Working together

Two branches live in parallel: `mobile` and `desktop`. Each one has its own worktree in `.worktrees/`.

| Path | Owner |
| --- | --- |
| `packages/core`, `apps/mobile` | mobile |
| `packages/ui`, `apps/desktop` | desktop |

- A change in the package of the other branch: ask its owner, do not edit it.
- Shared packages reach `main` early, in small commits that pass `npm test` and `npm run typecheck`.
  The other branch merges `main` before building on them.
- Only the owner of a package merges it into `main`. The apps reach `main` when they work.
- Components, words and colours: [ui-components.it.md](ui-components.it.md) and [ui-rules.it.md](ui-rules.it.md).
  A missing component is added there first.
- Version: the same everywhere, `6.0.1` now. 6.0 is `6.0.0` where three numbers are required.
- Paid only on the App Store and Google Play: the check of the subscription lives in `apps/mobile`, the desktop app has none.
- Commit messages and comments in English. Interface texts in Italian and English, in files per language.
- Never in the repository: signing keys, store credentials, tokens, real notes.
