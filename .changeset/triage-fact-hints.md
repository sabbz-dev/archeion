---
'@sabbz/archeion': minor
---

`archeion triage --json` gives each unit its `blocks`: for each paragraph, item, table, code block or quote, whether it's likely a fact and, when it isn't, the `rule` that set it aside (`empty`, `process`, `lead-in`, `bold-heading`, `image`, `example`, `not-committed` or `labelled`). It's a hint for the skill, which still decides; `check` doesn't read it. The signal words are English by default, and `adr.hints` in `archeion.json` adds to them: `{ "adr": { "hints": { "examples": ["Beispiel"] } } }`, with lists `empty`, `process`, `examples`, `notCommitted` and `labels` ([ADR 0010](docs/adr/0010-fact-block-hints.md)).
