---
'@sabbz/archeion': patch
---

Breaking config change, made before 0.1.0: `archeion.json`'s free-form `title` is replaced by `project`, the project's name. The page and the rules README are called "<project> Archeion" (just "Archeion" with no project). `build` and `check` reject a config that still has `title`, saying what replaced it: change `"title": "Isoloop rules"` to `"project": "Isoloop"`.

The tabs no longer show their key (1 to 6) beside their label: each names it in its tooltip ("Board (1)") and in `aria-keyshortcuts`, and the `?` list still has them. The page's tabs have no side padding of their own; the tab bar spaces them with a gap, so each underline spans just its label. The As of slider no longer moves while it is dragged: the "N changed" and "Back to today" buttons that appear once As of leaves today sit in front of it (on a phone, on the line below), and the date beside it takes the width of the longest date it can show. At phone width the page's name has a line of its own instead of shrinking to nothing, and the tabs sit on a rule of their own so the selected tab's underline no longer touches the As of row.
