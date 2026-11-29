---
'@sabbz/archeion': patch
---

A `proposed` rule may now leave out `target`; a `decided` one still needs it. `archeion.json` can name `sources`, other folders of decision documents such as RFCs and plans, and events can cite them as `<kind>/<name>#anchor`. `archeion check` checks the kind, the file and the heading, and the README and the page link them like ADR refs, labelled with their kind.
