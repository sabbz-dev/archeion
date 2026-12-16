---
'@sabbz/archeion': minor
---

A bare ADR ref such as `adr/0009#decision` that an event already had at the base now means the file that had that number at the base, in `archeion check` and `archeion triage` (ADR 0003, amended 2026-12-16). When that file was renamed or deleted and another file has taken its number, `check` fails with the new change-class check `ref.adr-number-reused`: repoint the ref to the renamed file, or name the deleted file as `adr/<file name>#anchor` and close the rule. Before, such a ref quietly pointed at the ADR that took the number. A number deleted before the base and taken after it fails the same way. `triage` lists such refs under the ADR they meant. Refs added or edited since the base, a shared number (`ref.ambiguous`) and a repo with no base work as before. `check --base <rev>` now also reads refs at that base.
