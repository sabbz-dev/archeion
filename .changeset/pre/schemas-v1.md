---
'@sabbz/archeion': minor
---

The package ships a JSON Schema for each format file in `schema/v1/`: `archeion.json`, `rules.json` (any rules file), `concepts.json`, `keywords.json`, `state.json` and `theme.json`, with `$id` under `https://sabbz.dev/archeion/schema/v1/`. They're generated from the constants `archeion check` validates with, and a test checks that no schema rejects a registry `check` accepts. They're editor hints only, and the CLI doesn't read them; the README shows the `.vscode/settings.json` mapping for the rules files, which can't name a schema themselves (ADR 0011, decision 4).
