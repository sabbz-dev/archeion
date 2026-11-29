---
'@sabbz/archeion': patch
---

`archeion check` now pairs ADR changes with rule changes (ADR 0007). Since the commit in `state.json`, a counted ADR that changed needs a change under `rules/`, and no rule id or alias may disappear. `--base <rev>` pairs against the merge base of `<rev>` and `HEAD` instead; `--no-rules` and `--rules-moved` are the two exemptions; `--record` writes `HEAD` and its date to `state.json` after a pass. When the stored commit is gone after a squash or rebase, the check pairs against the last commit from its date or earlier. CI needs the full history checked out (`actions/checkout` with `fetch-depth: 0`).
