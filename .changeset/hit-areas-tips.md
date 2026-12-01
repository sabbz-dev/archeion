---
'@sabbz/archeion': patch
---

Every dot on the Hive and the Map, and every keyword's dot on Sources' keyword map, can be hovered and clicked within 12px of its centre (a 24px hit area, `--ar-hit-min`, WCAG 2.2 target size), however small it's drawn; where hit areas overlap, the nearest dot wins. The visible dot keeps its size. No control or label uses the browser's own tooltip any more: a `data-tip` attribute shows its text in the design system's tooltip, on hover and on keyboard focus, dismissed with Escape like the charts' tooltips. On Sources, a picked keyword's near keywords are links with their count of shared rules instead of toggle chips.
