# ADR 0002: Commands and layout

- **Status:** Accepted 2026-11-28 (#1); amended 2026-11-29 (#19); amended 2026-11-29 (#21); amended 2026-11-29 (#23); clarified 2026-11-29 (#37); amended 2026-12-01 (#62); amended 2026-12-06 (#88); clarified 2026-12-07 (#94); amended 2026-12-07 (#99); amended 2026-12-23 (#NNN, proposed)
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

   Rules: (bears on) `cmd.check`

10. **`archeion ship <version>`** marks rules that were planned for a release as shipped. It's for repos that version releases.

   Rules: `cmd.ship`

### Clarified 2026-11-29: the root folder decides the repo

Accepted 2026-11-30 (#37). Found while building the redesign (#39).

Decision 4 says `--root <dir>` always wins. It decides the repo too: the repo root is the git top level of the `--root` folder, not of the folder the command runs from. Before #39, `pnpm dev --root <another repo>/.archeion` read the ADRs of the checkout it ran from, so every ADR ref lost its section title.

Rules: `layout.marker`

### Amended 2026-11-29: the state file

Accepted 2026-11-29 (#19).

`state.json` holds the last processed commit and that commit's date: `{ "commit": "<sha>", "date": "<ISO 8601>" }`. The date is what decision 6 falls back on: once a squash or rebase has removed the commit, git can no longer tell its date, so it has to be stored. A file with only `commit` still works while that commit exists.

`init` and `update` write `state.json` only through `archeion check --record` ([ADR 0007](0007-pairing-adr-changes-with-rule-changes.md)), which writes `HEAD` and its date after every check passes. `update` commits its rule changes on the PR branch first, so the pairing sees them, then records and commits `state.json`.

Rules: `layout.state`, `cmd.init`, `cmd.update`

### Amended 2026-11-29: what `serve` watches

Accepted 2026-11-29 (#19).

`archeion serve` rebuilds the page and reloads open tabs when anything changes in the Archeion folder (except `web/`), the ADR folder, a `sources` folder ([ADR 0003](0003-the-registry-format.md), amended 2026-11-29) or the folder the page's own sources are read from. The last one matters when working on Archeion itself; `pnpm dev` runs `serve` from source for that.

Rules: `cmd.serve`

### Amended 2026-11-29: distributing the skill

Accepted 2026-11-29 (#21).

Decisions 1 and 2 said what the skill does but not how a user gets it. The package published only `bin/` and `dist/`, so the skill stayed in this repo.

The skill ships in the npm package: `skill/` is in the package's `files`. A fifth CLI command, `archeion skill`, installs it into the repo, and running it again updates it. The CLI's commands are now `serve`, `build`, `check`, `ship` and `skill`.

Agents read project skills from different folders. As far as the vendors' docs and secondary guides show, Codex, Gemini CLI, GitHub Copilot and Cursor read `.agents/skills/`, the shared folder of the Agent Skills standard; Claude Code reads only `.claude/skills/`. So `archeion skill`:

- always writes `.agents/skills/archeion/`;
- also writes `.claude/skills/archeion/` when the repo root has a `.claude/` folder or a `CLAUDE.md`;
- writes nothing else;
- with `--dir <path>`, writes that one folder instead of all of the above;
- reports each folder it wrote and why, for example "found `CLAUDE.md`".

Folders are relative to the repo root. Each copy names the Archeion version it came from, and a fingerprint of its own content, in its frontmatter.

An existing copy is handled by what it contains:

- **the same as the one being installed:** nothing is written;
- **unedited since Archeion wrote it** (its content still matches its fingerprint): it's replaced, which is how an upgrade works;
- **edited:** `archeion skill` refuses, names the file, and replaces it only with `--force`.

The skill folders are committed, so a team shares one version. An upgrade is one PR: bump `@sabbz/archeion` (or the pinned version in the `npx` call), run `archeion skill`, commit.

`archeion check` prints a notice, and doesn't fail, when a copy in `.agents/skills/archeion/` or `.claude/skills/archeion/` names a different version from the CLI's. A copy installed with `--dir` elsewhere isn't checked, since `check` doesn't know the folder.

Rules: `cmd.skill`, `cmd.cli`, `cmd.skill-install`, `cmd.skill-folders`, `cmd.skill-overwrite`, `cmd.skill-committed`, `cmd.skill-version-notice`

### Amended 2026-11-29: how the skill runs the CLI

Accepted 2026-11-29 (#21).

The skill runs the repo's own install when there is one (`node_modules/.bin/archeion`). Otherwise it runs `npx @sabbz/archeion@<version>`, where the version is the skill's own exact version, never the latest, and nothing is added to the repo. Both ways are equally supported.

In a repo with a `package.json`, `/archeion init` asks once whether to install `@sabbz/archeion` as a devDependency pinned to that exact version, or to keep using `npx`. A repo without a `package.json` isn't asked.

The CLI needs Node 22.12 or later. Without it, the skill stops and says so: it doesn't do the CLI's work by hand, since the result would differ from CI's.

Rules: `cmd.skill-runs-cli`, `cmd.init`

### Amended 2026-11-29: the skill links to tagged ADRs

Accepted 2026-11-29 (#21).

The skill points the agent at Archeion's ADRs. In this repo, `skill/SKILL.md` links to them relatively (`../docs/adr/…`), so the source stays readable. When the package is built, `scripts/build-package.ts` rewrites those links to GitHub at the release's tag, `https://github.com/sabbz-dev/archeion/blob/v<version>/docs/adr/…`, so an installed copy opens the ADRs its version was built from.

Rules: `cmd.skill-links`

### Amended 2026-11-29: installing the skill, as built

Accepted 2026-11-29 (#23).

Building `archeion skill` (#22) changed one decision above and settled details the amendments didn't state.

**The links are rewritten at install, not at package build.** Rewriting `skill/SKILL.md` in place during the build would change a committed source file, and a rewritten copy in `dist/` would still need the same step when the CLI runs from source. So the package ships `skill/SKILL.md` as written, with relative links and a `{{version}}` placeholder. `archeion skill` fills in the version and points the links at GitHub at that version's tag as it writes each copy. The package build only checks that every relative link opens a file in this repo, and fails if one doesn't. This replaces the second paragraph of "the skill links to tagged ADRs".

The details:

- **`--dir <path>` names a skills folder,** and the skill goes in `archeion/SKILL.md` under it: `--dir tools/skills` writes `tools/skills/archeion/SKILL.md`. A relative path is read from the repo root, and an absolute one is used as given.
- **`archeion skill` takes no `--root`,** since it runs before there's an Archeion folder. The repo root is git's top level, or the current folder outside a git repo.
- **The version and the fingerprint live in the frontmatter's `metadata` field,** the Agent Skills standard's place for a tool's own keys, as `archeion-version` and `archeion-fingerprint`.
- **A copy Archeion never wrote is refused like an edited one,** with its own reason, and replaced only with `--force`.
- **A refusal writes nothing at all,** not even the copies that could be written, so the folders never end up on different versions.
- **Only `SKILL.md` is installed.** It's the only file in `skill/`; a second file there would need its own decision.
- **The `check` notice also covers a copy in the default folders that names no version.**

Rules: `cmd.skill-links`, `cmd.skill-folders`, `cmd.skill-overwrite`, `cmd.skill-version-notice`, `cmd.skill-root`, `cmd.skill-stamp`, `cmd.skill-refusal`, `cmd.skill-one-file`

### Amended 2026-12-01: when watching fails

Accepted 2026-12-01 (#62). Built in #60. `serve` used to swallow a watcher's errors, so when the system's limit on watched files was reached (ENOSPC on Linux) the page silently stopped rebuilding.

- **A watcher that fails, at start or later, is reported on stderr** with what failed and what to do: for ENOSPC, the `sysctl` that raises `fs.inotify.max_user_watches` and how to keep it; for EMFILE, `ulimit -n`; otherwise the error's own message.
- **That folder is then checked once a second instead,** so the page keeps rebuilding and open tabs keep reloading. `web/` stays ignored.
- **The notice is on stderr only,** not on the page: a page notice would need a new message from the server to the page.

Rules: `cmd.serve`

### Amended 2026-12-01: the README, and a live page

Accepted 2026-12-01 (#62). Built in #58.

- **The README is Archeion's only documentation for 0.1.0:** what it is, getting started, every command and flag, the page and its keys, every `archeion.json` key, theming and the registry format, on one page with anchors. There's no separate website yet.
- **Archeion's own registry is published to GitHub Pages** from `main` by `.github/workflows/pages.yml`, built with `archeion build --base /archeion/`, as the live example the README links to.

Rules: `layout.docs`

### Amended 2026-12-06: the folder's own `.gitignore`, and a skill that stands alone

Accepted 2026-12-06 (#88). Found in the 0.3.0 trials, where `init` ran on outside repos with no help.

**The `.gitignore`.** Decision 3 gitignores `web/`, and the consequences give a repo "one line in `.gitignore`". The skill told the agent to add that line to the repo's root `.gitignore`, and every trial repo ended up with its own wording of it. On one repo a later upstream change to the root `.gitignore` then conflicted with it.

- **`archeion build` writes `.gitignore` in the Archeion folder,** holding `web/`, when the folder has none. It leaves an existing one alone, and writes none when `--out` sends the site elsewhere.
- **Nothing Archeion does edits the repo's root `.gitignore`.** The skill says so. A repo gets one folder to commit, with its own `.gitignore` inside; this replaces the consequence's "one line in `.gitignore`".
- This repo moves its own line from the root `.gitignore` to `.archeion/.gitignore`.

**The skill stands alone.** The skill linked to this repo's ADRs 0002, 0003 and 0007 and said to read them when a case wasn't covered. An agent working offline can't open the links, and in one trial it searched the whole disk for them.

- **The skill doesn't link or point to Archeion's own ADRs.** It states inline the format and the steps an agent needs, and says Archeion's decision records aren't in the user's repo.
- `archeion skill` still rewrites any relative ADR link as "installing the skill, as built" says; the source has none now.

Rules: `layout.folder-gitignore`, `layout.root-gitignore`, `cmd.skill-standalone`
Rules: (bears on) `layout.one-folder`, `cmd.build`, `cmd.init`, `cmd.skill-links`

### Clarified 2026-12-07: `archeion --version`

Accepted 2026-12-07 (#94). Settled in the 0.3.0 grill (Q105). Checking the published `0.3.0-next.0`, `archeion --version` printed the usage text, so the only way to see which CLI ran was to read its `package.json`.

- `archeion --version`, or `-v`, prints the package's version and exits 0.

Rules: `cmd.version`

### Amended 2026-12-07: the skill asks for its own update

Accepted 2026-12-07 (#99). Settled in the 0.3.0 grill (Q117) from one kuma update step run on 0.3.0-next.1. The repo had next.1 installed and the skill copies from next.0. The update flow never ran `archeion skill`, the agent couldn't write `.claude/skills/` in its sandbox, and the old copy ran `npx @sabbz/archeion@0.3.0-next.0`, which fails offline.

- **The version is written once in a copy,** as `archeion-version` in its `metadata`. `archeion skill` no longer fills a `{{version}}` placeholder in the text; the skill reads its version from its metadata. This replaces the placeholder in "installing the skill, as built". It still points the links at the version's tag.
- **The skill runs the CLI as before:** the repo's install when `node_modules/@sabbz/archeion` exists, otherwise `npx @sabbz/archeion@<version>` at its own version. Bare `npx archeion` is used only with the install, since without it npx fetches a different package.
- **The first step of `init` and `update` compares versions.** When `archeion --version` differs from the skill's, or `check` says the copy is from another version, the skill stops, tells the user to run `archeion skill` and start again, and waits. It no longer falls back to `npx` meanwhile.
- **The agent never writes the skill folders,** `.agents/skills/` or `.claude/skills/`: only `archeion skill` does.

Rules: `cmd.skill-refresh-first`
Rules: (bears on) `cmd.skill-runs-cli`, `cmd.skill-install`

### Amended 2026-12-23: a second file in `skill/`

Proposed 2026-12-23, waiting for review. [ADR 0013](0013-a-fall-told-from-noise.md#6-a-smaller-skill-and-its-cap) decides the second file that "installing the skill, as built" left open: `skill/` also holds the text `archeion skill --print` prints, and `archeion skill` still installs only `SKILL.md`. An update's version check [moves into its opening line](0013-a-fall-told-from-noise.md#5-fewer-calls-one-line-to-open-one-to-close).

Rules: (bears on) `cmd.skill-one-file`, `cmd.skill-standalone`, `cmd.skill-refresh-first`

### Alternatives considered for distributing the skill

- **A Claude Code plugin marketplace in this repo:** one command for Claude Code users, but only them, and the skill would come from `main` rather than the installed version. It can be added later without changing any of the above.
- **Writing `.claude/skills/` only:** misses every other agent.
- **Detecting agent folders and writing only where one is found:** a repo whose agent leaves no folder, such as Codex with only an `AGENTS.md`, would get nothing.
- **Writing all six known folders:** four would be redundant, since those agents read `.agents/skills/`.
- **Linking to ADRs shipped in `node_modules`, or copying the facts into the skill:** an agent reading `node_modules`, or two copies of the format that drift.
- **Requiring an install:** many repos with ADRs aren't Node projects and have no `package.json`.
- **A per-user install in `~/.claude/skills/` or `~/.agents/skills/`:** each person's skill could be on a different version.
- **Refusing every copy that differs:** every upgrade would need `--force`, which would also overwrite edited copies without telling them apart.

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
