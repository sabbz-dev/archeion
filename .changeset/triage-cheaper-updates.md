---
'@sabbz/archeion': minor
---

`archeion triage --json` is now `"version": 2` (ADR 0012). Each unit change carries the unit's text at the base and now (`textAtBase`, `textNow`), a top-level `rules` list holds the rules the changed units name or are cited by (id, statement, status, and each event's type, date and ref), `earlyStop` says whether `/archeion update` can stop early (an ADR that changed with no change listed, or whose front matter changed beside its status and date lines, blocks it), and a `cosmetic` change that touches an acceptance line is marked `"acceptance": true`. The new `--changed` flag prints only the ADRs changed since the base: their changed units, their changes and their unparsed blocks. The text output opens a line with `nothing for an agent to do: run archeion check --record` when the early-stop test holds and `check` passes. The skill starts `update` from `triage --json --changed` and stops early on `earlyStop`; run `archeion skill` after upgrading.
