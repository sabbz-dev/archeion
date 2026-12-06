---
'@sabbz/archeion': minor
---

A ref to an ADR file that was deleted now resolves through git history, at the last commit that had the file, when the rule has a `withdrawn`, `superseded` or `removed` event at or after it. Past events keep their refs as written, and the page links them to that commit. A renamed or renumbered ADR still needs its refs repointed, and a shallow clone gets a "fetch the full history" error. `withdrawn` and `removed` events may cite a PR. When two ADR files share a number, `check`'s hint names the file that has the heading. With no `rulesLinesFrom`, no ADR is held to `Rules:` lines by its number, so repos with date-numbered ADRs pass. Past events are append-only: `check` fails when an event a rule had at the base is gone or has a new type or date, unless a `corrected` event names it in `"corrects"`. A registry whose history rewrote events since its recorded commit fails on upgrade until each is put back or corrected.
