---
'@sabbz/archeion': minor
---

The Hive's links:
- **Chip colours:** each link kind's colour reads at 3:1 or more on a chip that is on or off and on the plot, and `build` and `check` warn when a theme's colours fall below that. Chips that are on now look like a toggle's selected item, raised in the text colour, instead of an accent fill.
- **Keys too common to draw** are judged on the rules in view. A key over the cap across the registry but not among the filtered rules is drawn like any other. The footer lists only the keys still over the cap in view, with their counts in view, each with a checkbox that draws its links. The choice lasts until the page reloads.
- **Selection:** the selected rule keeps itself, its links and the rules it links to at full strength while everything else fades. Hovering another dot previews it, and moving off returns to the selection.
