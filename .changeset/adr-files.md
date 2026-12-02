---
'@sabbz/archeion': minor
---

ADR files can be named `NNNN-name.md`, `adr-NNN-name.md` in any case, or `NNNN-name/README.md`, plus patterns under `adr.files` in `archeion.json` (ADR 0003, amended 2026-12-02). ADR numbers compare as numbers, so `adr/7#x`, `adr/007#x` and `adr/0007#x` all find ADR 0007; two files with the same number are an error.
