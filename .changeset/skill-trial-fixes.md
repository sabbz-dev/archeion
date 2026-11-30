---
'@sabbz/archeion': patch
---

The skill covers what the isoloop trials found missing. `update` audits a registry that's already in step, adds missing `built` events, and records `state.json` even when nothing else changed. The skill checks that an installed CLI matches its own version, explains the recorded commit after a squash merge, and teaches the format `check` enforces: files, statuses and fields, repo rules, which ref each event type takes, and which ADR units need `Rules:` lines. `init` sets `rulesLinesFrom` only after the lines are added, so `check` can pass at every step; it asks for the owner and repo when there's no remote, creates an empty `keywords.json`, reports facts it can't check against code as not verifiable, fits the number of concepts to the repo, recommends one PR when `Rules:` lines cross concepts, and offers a CI workflow template.
