---
'@sabbz/archeion': minor
---

`archeion build` writes the Archeion folder's own `.gitignore` (holding `web/`) when it has none, and the skill no longer edits the repo's root `.gitignore`. `archeion ship` cites the release's tag as the repo names it, `v1.2.0` or `1.2.0`, and a tag ref may be either form. The skill stands alone: it no longer points at Archeion's own ADRs, and it now covers an update with no recorded commit, one fact per rule with a test, a closing pass over every unit, which heading a ref cites, checking a changed fact against the code, versions for apps that don't release, `adr` names for decisions outside decision sections, and never committing a PR body.
