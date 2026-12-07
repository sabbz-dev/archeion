---
'@sabbz/archeion': minor
---

A rule whose last status-setting event closes it (`removed`, `withdrawn`, `superseded` or `rejected`, after any `reopened`, `proposed` or `decided`) must have a closed status: `withdrawn`, `superseded` or `rejected`, with `removed` leading to `withdrawn`. A withdrawn rule may close on a `removed` event, and the same closing event twice in a row fails `check`. `check` now says which base it paired against and how many ADR files changed since, or "no base: nothing compared". `archeion --version` (or `-v`) prints the version. A registry with closed rules left open fails `check` on upgrade until their status is set.
