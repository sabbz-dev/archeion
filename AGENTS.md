# sabbz-dev/archeion

Archeion: decision records turned into a registry of facts with history, and interactive views of it. See [ADR 0001](docs/adr/0001-what-this-repo-is.md).

- **Until the code moves here, build in isoloop** (`scripts/rules/`), not in this repo.
- **Decisions** are recorded as ADRs in `docs/adr/`; the maintainer reviews each one.
- **No repo-specific logic:** everything about a particular repo comes from configuration.
- **No hard-coded colours or sizes:** use the design system's tokens and components.
