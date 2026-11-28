# sabbz-dev/archeion

Archeion: decision records turned into a registry of facts with history, and interactive views of it. See [ADR 0001](docs/adr/0001-what-this-repo-is.md).

- **Checks:** `pnpm format:check`, `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm literals` and `pnpm smoke` all pass before a PR merges; a change to the package has a changeset (`pnpm changeset`).
- **The page's sources** (`src/board/`) are browser code inlined into one HTML file: they use the design system's tokens and components only.
- **Decisions** are recorded as ADRs in `docs/adr/`; the maintainer reviews each one.
- **No repo-specific logic:** everything about a particular repo comes from configuration.
- **No hard-coded colours or sizes:** use the design system's tokens and components.
