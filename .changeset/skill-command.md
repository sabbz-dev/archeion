---
'@sabbz/archeion': patch
---

The skill now ships in the package, and `archeion skill` installs it: into `.agents/skills/archeion/`, which Codex, Gemini CLI, GitHub Copilot and Cursor read, and into `.claude/skills/archeion/` when the repo has a `.claude/` folder or a `CLAUDE.md`. `--dir <path>` writes one skills folder instead. Each copy names its version and carries a fingerprint, so running it again replaces a copy nobody edited and refuses an edited one unless `--force`. The installed skill runs the CLI of its own version, and links to the ADRs at that version's tag. `archeion check` notes a copy whose version differs from the CLI's.
