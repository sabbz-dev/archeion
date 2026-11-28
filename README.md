# Archeion

Archeion turns a repo's decision records (ADRs) into a registry of facts, one rule per fact, each with its history: when it was decided, amended, built and shipped, and why. From that registry it builds a self-contained page with interactive views: a board, an agenda, a hive plot of how rules connect, a keyword map, a timeline, and where facts come from and live in the code.

It comes in three parts:

- **A skill** for coding agents: it reads your ADRs, extracts the rules and opens them as a pull request for you to review.
- **A small CLI**: `check` keeps the rules in step with the ADRs in CI, and `build` writes the page.
- **An open format** for the registry that both share.

## Status

Not released. Archeion is being built inside [isoloop](https://github.com/isoloop/isoloop) (`scripts/rules/`, [ADR 0026](https://github.com/isoloop/isoloop/blob/main/docs/adr/0026-rules-registry.md)), where it runs on that project's real registry. It moves here, with its history, once it's finished. See [ADR 0001](docs/adr/0001-what-this-repo-is.md).

## Licence

[MIT](LICENSE)
