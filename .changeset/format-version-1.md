---
'@sabbz/archeion': minor
---

`archeion.json` carries `"formatVersion": 1`, the format this release reads. A registry without it (format 0, written by 0.1 to 0.3) still works, with a notice in every command that starts `format 0: run archeion migrate`: `check` puts it in its notes (and in `--json`'s `notices`), `triage` in its `notes`, and `build`, `serve` and `ship` on stderr. `check` still passes on a format-0 registry with nothing else wrong. A newer format stops every command with "upgrade @sabbz/archeion" (ADR 0011, decision 2; amended: Q132, Q145).
