---
'@sabbz/archeion': minor
---

The skill's `/archeion update` now walks the work list in `archeion triage --json --changed`. It prints `triage` once, reads only what an item points to, and checks the code only for `changed` and `added` items. It takes each item's suggested event unless the PR body says why not, and names in the PR body each rule outside scope it thinks a change touched, each alternative not made a `rejected` rule and each likely fact with no rule. It changes each ref a repoint item names; for an ADR git reads as deleted, it repoints the ref if the ADR moved, or otherwise writes the item's new ref and closes the rule. It adds no rules from an ADR git reads as renamed, and checks the target placeholder against the package's version before using it. The skill no longer names `textAtBase` or `textNow`.
