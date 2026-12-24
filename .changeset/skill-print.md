---
'@sabbz/archeion': minor
---

`archeion skill --print init` and `archeion skill --print migrate` print the skill's steps for those two, and install nothing (ADR 0013). `init` also prints the CI workflow and the notes on working in parallel. These sections leave `SKILL.md`, which tells the agent to start `init` and `migrate` by running the command. `archeion skill` still installs one file. Run `archeion skill` after upgrading.
