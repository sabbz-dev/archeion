# ADR 0001: What this repo is

- **Status:** Accepted
- **Date:** 2026-11-28

## Context

Isoloop's decision records read as stories, and a single fact (a default, a limit, a rule) was hard to find and harder to trace through its amendments. Isoloop built a rules registry to fix that ([its ADR 0026](https://github.com/isoloop/isoloop/blob/main/docs/adr/0026-rules-registry.md)): one rule per fact, each with typed events, checked in CI against the ADRs, and shown on a board with several views. The tool is useful for any repo with ADRs, so it becomes a product of its own.

## Decision

1. **Archeion is this product:** a skill for coding agents, a small CLI (`check`, `build`) and an open registry format. The name is the Greek *archeion*, the office where a city's official records were kept.
2. **It lives under the `sabbz-dev` org,** an umbrella for agent skills, with one repo per skill. Packages are published under the `@sabbz` npm scope, and docs will live at `sabbz.dev`.
3. **It's built inside isoloop first,** in `scripts/rules/`, on isoloop's real registry. It moves here with its history once its views and format are finished.
4. **It's product-neutral.** Nothing about a particular repo is hard-coded: concepts, prefixes, paths, the ADR template and the theme come from configuration.
5. **Its own design system:** tokens in three layers with the `--ar-` prefix, components, layout primitives and a chart toolkit, with no hard-coded colours or sizes, checked in CI. A repo's palette is a theme.
6. **No product depends on it at run time.** A repo uses Archeion only as development tooling, at the repo root.

## Consequences

- Until the move, changes happen in isoloop and follow isoloop's rules. This repo holds only this record, the README and the licence.
- The design and format decisions recorded in isoloop's ADR 0026 move here as Archeion's own ADRs when the code moves.
