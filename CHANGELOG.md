# @sabbz/archeion

## 0.1.0-next.1

### Patch Changes

- 8232c97: `archeion check` now pairs ADR changes with rule changes (ADR 0007). Since the commit in `state.json`, a counted ADR that changed needs a change under `rules/`, and no rule id or alias may disappear. `--base <rev>` pairs against the merge base of `<rev>` and `HEAD` instead; `--no-rules` and `--rules-moved` are the two exemptions; `--record` writes `HEAD` and its date to `state.json` after a pass. When the stored commit is gone after a squash or rebase, the check pairs against the last commit from its date or earlier. CI needs the full history checked out (`actions/checkout` with `fetch-depth: 0`).
- 5aa70b9: Hive: hovering a dot no longer moves the plot under the pointer when the plot is below the fold, so the side panel stops flickering between rules.
- ad66657: The page's chart geometry now comes from design tokens. Every offset, gap and minimum size the views' scripts used to write as a number is an `--ar-*` token in `tokens.css`, read with `AR.chart.px`, which now throws on a missing or unreadable token instead of falling back to a hidden number. The page looks the same.
- e908292: Read ADRs, rules, the config and the README the same whatever line endings the checkout has. A Windows checkout with CRLF endings no longer misreads ADR headings and `Rules:` lines.
- 0b186b5: `archeion serve` also rebuilds and reloads open tabs when the page's own sources change, so `pnpm dev` in this repo shows edits to `src/board/` straight away.
- bb72358: The skill now ships in the package, and `archeion skill` installs it: into `.agents/skills/archeion/`, which Codex, Gemini CLI, GitHub Copilot and Cursor read, and into `.claude/skills/archeion/` when the repo has a `.claude/` folder or a `CLAUDE.md`. `--dir <path>` writes one skills folder instead. Each copy names its version and carries a fingerprint, so running it again replaces a copy nobody edited and refuses an edited one unless `--force`. The installed skill runs the CLI of its own version, and links to the ADRs at that version's tag. `archeion check` notes a copy whose version differs from the CLI's.
- 20f38ea: A `proposed` rule may now leave out `target`; a `decided` one still needs it. `archeion.json` can name `sources`, other folders of decision documents such as RFCs and plans, and events can cite them as `<kind>/<name>#anchor`. `archeion check` checks the kind, the file and the heading, and the README and the page link them like ADR refs, labelled with their kind.

## 0.1.0-next.0

### Minor Changes

- 9cff378: The first preview of the `archeion` command: `serve` (localhost, port 2724 or the next free one, rebuilt on change), `build` (the rules README and a self-contained site, with `--out` and `--base`), `check` (validates the registry, for CI) and `ship` (marks planned rules as shipped, with `--dry`). Every command rejects flags it doesn't know.

### Patch Changes

- 85abe1a: `archeion check` now treats a heading that says "clarified" like one that says "amended": it needs its own `Rules:` line.
