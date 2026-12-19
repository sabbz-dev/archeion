---
'@sabbz/archeion': minor
---

`archeion triage --json --changed` lists a rule in full in `rules` only where an item needs it (ADR 0012, amended 2026-12-17). When an ADR was only renumbered or renamed, with nothing else changed, a rule whose every ref to it has a repoint item leaves `rules`: its ADR's item carries the id under a new key, `repointed`, and the repoint items carry the change. Rules of deleted or changed ADRs, of ADRs that moved and changed, and rules with a ref that names the old file by name stay in full. The skill's update steps now say to read every part of the list, the `rules` lines too. Run `archeion skill` after upgrading.
