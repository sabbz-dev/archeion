---
'@sabbz/archeion': patch
---

The skill no longer leads an agent to run `npx archeion` in a repo without `@sabbz/archeion` installed, where that name isn't this package. The closing command of `/archeion update` names `npx @sabbz/archeion@<version>` in full, and the opening prints which of the two forms the repo needs. The closing also commits the Archeion folder's `.gitignore` when `archeion build` has just written it. Run `archeion skill` after upgrading.
