---
'@sabbz/archeion': minor
---

`archeion check` gives every problem a stable id, shown at the end of each line (`[rule.closed-status]`), and `check --json` prints the problems and notices as one JSON object with `"version": 1`. An `archeion.json` that can't be read is now one `check` problem with a `config.*` or `format.*` id, in the text and the JSON output (ADR 0011, amended: Q140 to Q142).
