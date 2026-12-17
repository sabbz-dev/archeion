---
'@sabbz/archeion': patch
---

An ADR moved to a file that isn't an ADR, such as `git mv docs/adr/0002-public-api.md docs/adr/archive/0002-public-api.md`, now reads as deleted (ADR 0003, amended 2026-12-16). Before, git's rename detection made `archeion check` fail every rule citing it with `ref.adr-renamed`, which no ref could clear. Now `check` fails with `ref.adr-deleted`, which a `withdrawn`, `superseded` or `removed` event on the rule clears, and `archeion triage --json --changed` lists the ADR as removed with the suggestion `withdrawn or superseded`. The same holds when the ADR was first renamed to another ADR file and then moved or deleted in a later commit: `check` follows the renames and names the last file. A rename to another ADR file that is still there works as before.
