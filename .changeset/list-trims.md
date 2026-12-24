---
'@sabbz/archeion': minor
---

`/archeion update` opens with one command and closes with one (ADR 0013). The opening reads the skill's version from its installed copy and prints the work list. The closing builds, commits the rules, runs `check --record` and commits `state.json`, and stops at the first failure. Neither commit takes in other files that are staged.

`archeion triage --json --changed` also prints the CLI's version, the Archeion folder, `archeion.json` and `state.json`. Three parts of its list are cut: one item for each old and new ref to repoint, naming its rules and events; a commit's first 20 file names and a count of the rest; and, of each ADR, its file, number, status and unread blocks, with the anchor, the `Rules:` ids and the likely facts of its changed units. The JSON's `version` is 3, with or without `--changed`. When `state.json` isn't valid JSON, the error now names the file. Run `archeion skill` after upgrading.
