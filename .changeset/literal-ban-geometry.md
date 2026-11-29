---
'@sabbz/archeion': patch
---

The page's chart geometry now comes from design tokens. Every offset, gap and minimum size the views' scripts used to write as a number is an `--ar-*` token in `tokens.css`, read with `AR.chart.px`, which now throws on a missing or unreadable token instead of falling back to a hidden number. The page looks the same.
