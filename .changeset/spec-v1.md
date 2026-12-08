---
'@sabbz/archeion': minor
---

`docs/spec.md` is the reference for format 1: every file, field, status, event type, ref form and check id, and the order closing events may come in. The README's and the skill's format sections now summarise it and link to it (ADR 0011, decision 5). `build` labels a `withdrawn` rule "removed" when its last closing event came after it shipped: on the page, as `"removed": true` in `web/rules.json`, and as `withdrawn, removed` in the rules README. The status stays `withdrawn` and nothing new is stored (ADR 0011, decision 6). A format-0 registry with such a rule fails `check`'s README comparison until `build` runs.
