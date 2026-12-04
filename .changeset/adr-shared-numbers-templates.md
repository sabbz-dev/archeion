---
'@sabbz/archeion': patch
---

Two ADR files may share a number, as in repos that number by hand or name files by date (log4brains). Archeion tells them apart by file: a ref can name the file (`adr/095-mesh-backend#anchor`), and `check` fails on a bare number that several files share, naming them. A template in the ADR folder (`0000-TEMPLATE.md`, `000-template.md`) is no longer read as ADR 0.
