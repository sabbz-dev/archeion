---
'@sabbz/archeion': patch
---

The page's tabs come in groups, with a clearly visible divider between them: Board │ Agenda, Timeline │ Hive, Map │ Sources. The keys follow the new order: Timeline is now 3, Hive 4 and Map 5 (Board 1, Agenda 2 and Sources 6 stay). The theme's contrast checks measure the divider against the top bar (3:1). The Timeline's marks are bigger (14px squares, 12px icons) and sit one spacing step apart, in a row and between rows. Each Timeline row has a divider that starts under its label, and the row under the pointer is lit across. A Timeline mark's tooltip, shown on hover and on keyboard focus and dismissed with Escape, gives the event's type, rule, date, ref and the first line of its why; a "+n" row's lists the events it hides. The design system's tooltip never runs off the window, takes the theme's own colours (a raised surface with the text colour and a border, so it's dark in dark mode), and hides when the tab changes.
