---
'@sabbz/archeion': minor
---

New command `archeion triage [--base <rev>] [--json]` (ADR 0009, decision 6): what each ADR decides and what changed since the base, read without a model. It lists each decision with the ids on its `Rules:` line and the rules citing it, their mismatches, the alternatives, the blocks it couldn't read, and each change with its kind, reading uncommitted edits too. The skill's `init` and `update` start from `triage --json`, account for every decision it lists, and propose names for the `adr` key when many ADRs read with no decisions.
