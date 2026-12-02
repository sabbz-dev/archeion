---
'@sabbz/archeion': minor
---

`archeion check` pairs ADR changes with rule changes decision by decision (ADR 0007, amended 2026-12-02): each decision that changed needs a change to a rule on its `Rules:` line, or a new id there; an ADR status that becomes superseded, rejected or deprecated needs a change to a rule that cites the ADR. Cosmetic changes (spacing, punctuation, case, link targets, `Rules:` lines, acceptance lines, the status log, the date) and changes outside the decisions pass without `--no-rules`, and `check` prints a note for each such ADR.
