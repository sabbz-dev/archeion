---
'@sabbz/archeion': minor
---

The Hive's links:
- **Chip colours:** each link kind's colour reads at 3:1 or more on a chip that is on or off and on the plot, and `build` and `check` warn when a theme's colours fall below that. Chips that are on now look like a toggle's selected item, raised in the text colour, instead of an accent fill.
- **Kinds with nothing to draw:** a kind with no links across concepts in view keeps its 0 but is disabled. Its tooltip says how many of its links stay inside concepts.
- **Keys too common to draw** are judged on the rules in view. A key over the cap across the registry but not among the filtered rules is drawn like any other. The footer lists only the keys still over the cap in view, each with a checkbox and what ticking it costs, e.g. "59 rules, 1,464 links".
  - A ticked key draws, and counts, with its kind's chip.
  - While the chip is off, the key's checkbox is unavailable and says why.
  - The choice lasts until the page reloads.
- **Rings stay readable:** dots drawn as an outline (a ring or a dashed ring) keep a minimum size, so a dashed ring still reads as one on a crowded axis.
- **Selection:** the selected rule keeps itself, its links and the rules it links to at full strength while everything else fades. Hovering another dot previews it, and moving off returns to the selection.
