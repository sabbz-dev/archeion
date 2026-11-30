# ADR 0004: Checks and generated files

- **Status:** Accepted 2026-11-28 (#6); amended 2026-11-29 (#15); clarified 2026-11-29 (#19); amended 2026-11-30 (proposed)
- **Date:** 2026-11-28
- **From:** isoloop's [ADR 0026](https://github.com/isoloop/isoloop/blob/main/docs/adr/0026-rules-registry.md) (decisions 10, 13–15 and the amendments of 2026-11-27 and 2026-11-28).

## Context

A registry that nothing checks drifts from its ADRs. The README and the site are generated, so they must never be edited by hand or fall out of date.

## Decision

### 1. `archeion check`

`archeion check` fails on a malformed registry, an unknown or repeated id or alias, a broken ADR ref, a status that doesn't match its fields and events, a `Rules:` line naming an unknown rule, a missing `prev`, a `code` path that doesn't exist, an unknown keyword, and a README that `archeion build` would write differently.

Rules: `cmd.check`

### 2. A target already reached

`archeion check` fails when a `decided` or `proposed` rule's `target` is at or below the version the repo's packages are at. A preview such as `1.2.0-next.3` is below `1.2.0`, so previews never trigger it.

Rules: `cmd.ship-due`

### 3. The README

`archeion build` writes `rules/README.md`, which is committed: per concept, a table of rules, then each rule's history.

Rules: `cmd.readme`

### 4. The page

`archeion build` writes one self-contained page with the registry inlined, `web/index.html` in the Archeion folder (gitignored), and `archeion serve` serves the same page.

Rules: `cmd.page`

### 5. The config

`archeion.json` holds what's particular to a repo: the title, the ADR folder, the ADR number from which `Rules:` lines are required, the GitHub owner and repo for links, the theme and the link cap. Nothing in Archeion's code is about one repo.

Rules: `cmd.config`

### 6. Strict flags

Every `archeion` command rejects a flag it doesn't know, with exit code 2, so a typo never runs as something else. `archeion ship --dry` lists the rules it would ship and writes nothing.

Rules: `cmd.strict-flags`, `cmd.ship-dry`

### Amended 2026-11-29: source documents

Accepted 2026-11-29 (#15), with ADR 0003's amendment of the same date.

`archeion.json` also holds `sources`, the other folders of decision documents a ref can open, each with a kind. `archeion check` fails on a broken source ref the same way it fails on a broken ADR ref.

Rules: `cmd.config`, `cmd.check`

### Clarified 2026-11-29: invalid sources

Accepted 2026-11-29 (#19).

A source kind is kebab-case and is never `adr`, and its value is a folder path; any other `sources` entry stops every command with an error naming it. `archeion check` fails when a source folder doesn't exist, or when two files in one folder resolve to the same name, since a ref couldn't tell them apart.

Rules: `cmd.sources-valid`

### Amended 2026-11-30: the project's name, not a title

Proposed 2026-11-30, waiting for review. Settled in the maintainer's walk-through of the page's frame, built in #43. This changes decision 5.

`archeion.json` holds the project's name as `project`, in place of a free-form `title`. The page, its `<title>` and the rules README are called "<project> Archeion", or "Archeion" when no project is set, so every repo's page carries the product's name the same way. `build` and `check` reject a config that still has `title`, and say what replaced it.

This breaks existing configs before 0.1.0. isoloop's `archeion.json` needs `"project": "Isoloop"` in place of its title before it takes a release with this change. The `/archeion init` skill writes `project`.

Rules: `cmd.config`, `cmd.page-name`

## Consequences

- CI can hold a repo's registry to its ADRs with one command.
- Generated files can't drift: the check compares the README with what the build would write.

## Alternatives considered

- **Checking the page in CI as well:** it's built from the same data the README is, so checking the README covers the registry; the page is checked by Archeion's own smoke tests.
