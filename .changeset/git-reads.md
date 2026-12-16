---
'@sabbz/archeion': patch
---

ADR files with non-ASCII names, such as `docs/adr/0005-café-règles.md`, are now read from git as written. Before, git quoted those names, so `archeion check` and `archeion triage` lost the file's commits, renames and deletion: a ref to such a deleted ADR could not resolve through history, pairing skipped its changes, and `triage` missed it at the base. A file name with a double quote, a backslash or a control character is still quoted by git, and is still not read. `archeion triage` also reads an ADR's text at the base with LF line endings, as it reads the working tree, so an ADR committed with CRLF no longer reads as changed with no units on every update and no longer blocks the early stop.
