---
'@sabbz/archeion': patch
---

The Board starts with every concept collapsed and remembers the ones you open. Each concept's header counts its shown rules by status, with the status marks, beside its total, shown as a badge (a new `count` variant of Pill). Its columns are wider (22rem, was 17rem) and are laid out as masonry, each concept going to the shortest column, so opening one concept no longer leaves the other columns empty. A concept's chevron is now the same stroked line chevron as the filter drawer's minimise button (one shared drawing, 20px, from a new `--ar-icon-m` token), centred on the title, turning down when the concept opens.
