---
'@sabbz/archeion': minor
---

In `archeion triage --json --changed`, a rule with no `decided` event now gives the ref of its `proposed` event as the ref to cite for a change outside an ADR's units, so a rule that was only proposed has a ref when its ADR is accepted (ADR 0012, question 234).
