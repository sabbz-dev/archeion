---
'@sabbz/archeion': minor
---

The redesigned page's foundation. The page has one main column at a time: a two-row top bar (title, search and colour mode; then the tabs and As of), a filter drawer on the left that minimises to a rail (statuses, concepts and a keyword facet), and one rule panel on the right for every tab, with the rule's history, related and connected rules, keywords and sources. The Board keeps concepts as columns and rules as cards, now with status marks by shape as well as colour. The Keywords and Sources tabs are gone: keywords are a filter, sources a section of the rule panel. Agenda, Hive, Map and Timeline are placeholders until their redesigned views land.

Breaking: the page's look now comes from `.archeion/theme.json` (`brand`, `dark`, `modes`, `tokens`), merged over Archeion's default, with dark mode and every other colour and size derived at build time. The `theme` setting in `archeion.json` and `.css` theme files are gone; `archeion check` fails on a `theme` key and points to `theme.json`. `build` and `check` warn when a theme's colours fall below WCAG AA contrast. The page loads nothing from the network.
