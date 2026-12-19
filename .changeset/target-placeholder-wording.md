---
'@sabbz/archeion': patch
---

The docs now say what `conventions.target` in `archeion triage --json --changed` is: the next minor after the highest `vX.Y.Z` or `X.Y.Z` tag on `HEAD`'s history, by version, which need not be the latest release. Its value is unchanged.
