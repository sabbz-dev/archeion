---
'@sabbz/archeion': minor
---

The skill invites an agent that edits an ADR in a repo with an Archeion registry to update the rules in the same session and PR, and its update steps say how: the agent asks once before it commits the edit, and without a yes leaves it; `/archeion update` stays the catch-up for edits made by hand or in another session (ADR 0012). The update steps read `triage --changed` output over about 30,000 characters in parts. `SKILL.md` is trimmed of repeated instructions and stays no larger than it was in 0.4.0. Run `archeion skill` after upgrading.
