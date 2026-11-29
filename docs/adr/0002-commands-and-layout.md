# ADR 0002: Commands and layout

- **Status:** Accepted 2026-11-28 (#1); amended 2026-11-29 (proposed)
- **Date:** 2026-11-28

## Context

Archeion has two kinds of work. Reading ADRs and deciding what the rules are needs judgement, so a coding agent does it. Serving, building and checking the registry must give the same result every time, with or without an agent. A user also needs one predictable place for everything Archeion writes into their repo, and a way to bring the registry up to date as ADRs change.

## Decision

### Two parts

1. **A skill** provides the `/archeion` slash command and does the judgement work: `init` and `update`.

   Rules: `cmd.skill`

2. **A CLI,** `@sabbz/archeion` on npm with the `archeion` command, does the exact work: `serve`, `build`, `check` and `ship`. `/archeion run` and `/archeion build` call it, and it runs on its own in CI or a build pipeline.

   Rules: `cmd.cli`

### One folder

3. **Everything Archeion writes lives in one folder,** `.archeion/` by default. The user may choose another place at `init`, and the whole folder goes there:

   ```
   .archeion/
     archeion.json   config: the ADR folder, concepts, theme            (committed)
     rules/          the registry: concepts, one file per concept, keywords (committed)
     state.json      the last processed commit                          (committed)
     web/            the built site                                     (gitignored)
   ```

   Rules: `layout.one-folder`

4. **`archeion.json` marks the folder.** Commands look for `.archeion/archeion.json` first, then search the repo for an `archeion.json`, skipping `node_modules`. `--root <dir>` always wins. Two `archeion.json` files in one repo is an error that names both.

   Rules: `layout.marker`

### The slash commands

5. **`/archeion init`** sets Archeion up once:
   - it finds the ADR folder, or asks for it, and asks where the Archeion folder goes;
   - it proposes concepts and extracts the rules;
   - it shows the counts (rules in total and per concept), then asks how to open them: **one PR for everything, or one PR per concept**;
   - it asks before adding `Rules:` lines to the user's ADRs, since that edits their files; without them, `check` still validates the rules but can't pair ADR changes with rule changes;
   - it offers a GitHub Actions workflow that runs `archeion check`, plus the pairing check when `Rules:` lines were added;
   - it records the current commit in `state.json`.

   If `archeion.json` already exists, `init` stops and points to `update`. `init --force` starts over.

   Rules: `cmd.init`, `cmd.init-prs`, `cmd.init-asks`

6. **`/archeion update`** reads the ADR changes since the commit in `state.json` (`git log <commit>..HEAD -- <ADR folder>`), falling back to that commit's date if it no longer exists after a rebase or squash. It adds new rules and `amended`, `clarified`, `superseded` and other events, opens a PR, and moves `state.json` forward.

   Rules: `cmd.update`

7. **`/archeion run`** calls `archeion serve`: a local server on `localhost` only, on port **2724** ("ARCH" on a phone keypad), or the next free port above it. It prints the URL and rebuilds the page when a file in `rules/` changes. It uses Node's own `http` module, with no dependencies.

   Rules: `cmd.serve`

8. **`/archeion build`** calls `archeion build`. It writes `web/` by default, or `--out <dir>`, with `--base <path>` for hosting under a sub-path. The output is one self-contained `index.html` plus `rules.json` with the raw data, so it can be dropped into any host or site.

   Rules: `cmd.build`

### CLI only

9. **`archeion check`** validates the registry, and the pairing when `Rules:` lines are in use. It's meant for CI.

   Rules: `cmd.check`

10. **`archeion ship <version>`** marks rules that were planned for a release as shipped. It's for repos that version releases.

   Rules: `cmd.ship`

### Amended 2026-11-29: the state file

Proposed 2026-11-29, waiting for review.

`state.json` holds the last processed commit and that commit's date: `{ "commit": "<sha>", "date": "<ISO 8601>" }`. The date is what decision 6 falls back on: once a squash or rebase has removed the commit, git can no longer tell its date, so it has to be stored. A file with only `commit` still works while that commit exists.

`init` and `update` write `state.json` only through `archeion check --record` ([ADR 0007](0007-pairing-adr-changes-with-rule-changes.md)), which writes `HEAD` and its date after every check passes. `update` commits its rule changes on the PR branch first, so the pairing sees them, then records and commits `state.json`.

Rules: `layout.state`, `cmd.init`, `cmd.update`

### Amended 2026-11-29: what `serve` watches

Proposed 2026-11-29, waiting for review.

`archeion serve` rebuilds the page and reloads open tabs when anything changes in the Archeion folder (except `web/`), the ADR folder, a `sources` folder ([ADR 0003](0003-the-registry-format.md), amended 2026-11-29) or the folder the page's own sources are read from. The last one matters when working on Archeion itself; `pnpm dev` runs `serve` from source for that.

Rules: `cmd.serve`

## Consequences

- The slash command has four verbs; pipelines use the CLI directly.
- A repo gets one folder to commit and one line in `.gitignore`.
- `init` runs once, and `update` keeps the registry in step without re-reading every ADR.
- `update` depends on git history. A repo whose history was rewritten falls back to dates, which can miss or repeat same-day changes.

## Alternatives considered

- **One PR per rule:** a typical repo has hundreds of rules (isoloop has 527), so it would flood the review queue.
- **A pointer file at the repo root** to find a custom folder: one more file outside the folder, and the folder stops being self-contained.
- **A date in `state.json`** instead of a commit: misses or repeats changes made on the same day.
- **Committing `web/`:** it's generated from `rules/`, so it would only add diff noise.
