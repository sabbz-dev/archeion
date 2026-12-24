<h1 align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/sabbz-dev/archeion/main/docs/assets/archeion-banner-dark.png">
    <source media="(prefers-color-scheme: light)" srcset="https://raw.githubusercontent.com/sabbz-dev/archeion/main/docs/assets/archeion-banner-light.png">
    <img alt="Archeion" src="https://raw.githubusercontent.com/sabbz-dev/archeion/main/docs/assets/archeion-banner-light.png" width="800">
  </picture>
</h1>

<p align="center">
  <a href="https://www.npmjs.com/package/@sabbz/archeion"><img alt="npm" src="https://img.shields.io/npm/v/@sabbz/archeion"></a>
  <a href="https://github.com/sabbz-dev/archeion/actions/workflows/ci.yml?query=branch%3Amain"><img alt="CI" src="https://img.shields.io/github/actions/workflow/status/sabbz-dev/archeion/ci.yml?branch=main&label=CI"></a>
  <a href="LICENSE"><img alt="Licence: MIT" src="https://img.shields.io/npm/l/@sabbz/archeion"></a>
  <a href="package.json"><img alt="Node" src="https://img.shields.io/node/v/@sabbz/archeion"></a>
  <a href="https://sabbz-dev.github.io/archeion/"><img alt="Live example" src="https://img.shields.io/badge/live_example-registry-blue"></a>
</p>

Archeion turns a repo's decision records (ADRs) into a registry of facts, one rule per fact, each with its history: when it was decided, amended, built and shipped, and why. From that registry it builds a self-contained page with six views of it:

- **Board**: the concepts as columns and their rules as cards.
- **Agenda**: every event, newest first, by day or by release.
- **Timeline**: the concepts as lanes across the days, with each event a mark.
- **Hive**: one axis per concept, and the links between rules of different concepts.
- **Map**: every rule a point, placed near the concepts it links to most.
- **Sources**: where the rules come from and where they live: keywords, ADRs and code.

It comes in three parts:

- **A skill** for coding agents: it reads your ADRs, extracts the rules and opens them as a pull request for you to review.
- **A small CLI**: `check` keeps the rules in step with the ADRs in CI, and `build` writes the page.
- **An open format** for the registry that both share.

**Live examples:**

- **Archeion:** [its own registry](https://sabbz-dev.github.io/archeion/), built from this repo's ADRs.
- **Isoloop:** [its registry](https://isoloop.dev/rules/), from the project Archeion was first built on.

## Contents

- [Status](#status)
- [How it works](#how-it-works)
- [Install](#install)
- [Getting started](#getting-started)
- [Trying Archeion](#trying-archeion)
- [Commands](#commands)
- [The page](#the-page)
- [Configuration](#configuration)
- [The format](#the-format)
- [Licence](#licence)

## Status

0.5.0 is the current release, on npm's `latest` tag as `@sabbz/archeion`; 0.1.0 was the first. `/archeion update` now works from a list the CLI gives it, and refs read correctly after an ADR is renumbered or moved. Since 0.4.0 the format has a version and a written [spec](docs/spec.md), and `archeion migrate` upgrades a registry from one format to the next. To try it on your own repo, see [Trying Archeion](#trying-archeion). 0.3.0 was tried on five outside repos; the [trial reports](docs/trials/README.md) have the scores. The code moved here from [isoloop](https://github.com/isoloop/isoloop), where it was built on that project's real registry (527 rules), with its history.

## How it works

- **You write decisions as ADRs,** in your usual template; Archeion reads them with its own parser, no model involved.
- **Your agent turns each decision into rules** (`/archeion init`, `/archeion update`) and opens them as a pull request for you to review.
- **Each decision's `Rules:` line names its rules, and each rule cites the decision back;** `archeion check` fails when the two disagree.
- **In CI, a decision that changed needs a change to one of its rules;** cosmetic edits pass on their own.
- **`archeion ship` dates rules by release, and `archeion build` writes the page.**

The details, with a diagram: [How Archeion works](docs/how-it-works.md).

## Install

Archeion needs Node 22.12 or later. There are three ways to run it.

**Without installing, with `npx`.** Good for trying it and for one-off commands such as `skill`. npx fetches the package for the command and adds nothing to the repo:

```sh
npx @sabbz/archeion <command>
```

**As a dev dependency, for a team's Node repo.** This is the recommended way when the repo has a `package.json`. The version is pinned in `package.json` and the lockfile, so everyone on the team, the skill and `archeion check` in CI run the same one:

```sh
npm install --save-dev --save-exact @sabbz/archeion
npx archeion <command>
```

**Globally, for your own use across repos.** One `archeion` command everywhere. Its version isn't pinned to any repo, so it can drift from the one the repo's skill expects; the skill never uses it:

```sh
npm install --global @sabbz/archeion
archeion <command>
```

## Getting started

The skill ships in the package. From your repo's root:

```sh
npx @sabbz/archeion skill
```

It writes `.agents/skills/archeion/`, which Codex, Gemini CLI, GitHub Copilot and Cursor read, and also `.claude/skills/archeion/` when the repo has a `.claude/` folder or a `CLAUDE.md`. `--dir <path>` writes one skills folder of your choice instead. Commit what it writes, so everyone on the team runs the same version. Then ask your agent for `/archeion init`: it creates the Archeion folder, reads your ADRs and proposes the first rules as a pull request.

The skill runs the CLI of its own version: the repo's install when there is one, otherwise `npx @sabbz/archeion@<that version>`, which adds nothing to the repo. When the CLI and the skill name different versions, the skill asks you to run `archeion skill` first. In a Node repo, `/archeion init` offers the dev dependency ([Install](#install)). To upgrade, bump the version and run `archeion skill` again: it replaces copies nobody edited and refuses edited ones unless `--force`.

## Trying Archeion

Archeion hasn't reached 1.0, and we're looking for repos to try it on. What you can count on ([ADR 0011](docs/adr/0011-format-versions-spec-migrate.md)):

- **Your registry survives upgrades.** Every format change ships with `archeion migrate`, which rewrites the registry files for you. Anything that needs a decision about your ADRs comes back as a list, for you or your agent to work through.
- **CLI changes are warned first.** A command, flag or output that changes keeps working for one minor release and prints a warning. [The CLI surface](docs/cli.md) lists what this covers.
- **Nothing leaves your machine.** Archeion sends no telemetry and makes no network calls. `serve` listens on localhost only.
- **Agent runs use your tokens.** `/archeion init` and the update steps run on your coding agent and use your own tokens.
- **Support is best effort,** with no set response time.

To tell us how it went, open a [trial report](https://github.com/sabbz-dev/archeion/issues/new?template=trial-report.yml). It asks for the repo, your ADR style, the versions, what the agent cost and what went wrong. Your registry is only used as a test fixture if you say yes.

## Commands

```sh
npx @sabbz/archeion <command>
```

| Command | What it does |
| --- | --- |
| `serve` | The site on localhost, on port 2724 or the next free one, rebuilt when a rule or an ADR changes. `--port <n>` is the first port to try. |
| `build` | The rules `README.md` and the site: `web/index.html` (self-contained) and `web/rules.json`. `--out <dir>` and `--base <path>` for hosting it elsewhere; `--specimen` also writes the design system's specimen page. |
| `triage` | What each ADR decides and what changed since the commit in `state.json`, read without a model: each decision with its `Rules:` line and the rules citing it, their mismatches, each block with whether it's likely a fact (a hint, [ADR 0010](docs/adr/0010-fact-block-hints.md)), the alternatives, the blocks it couldn't read, and each change with its kind. It reads the working tree. `--base <rev>` reads changes against a PR's base; `--changed` keeps only the ADRs changed since the base; `--json` is the skill's input. When `/archeion update` would have nothing to do and `check` passes, it prints a line that starts with `nothing for an agent to do: run archeion check --record`. |
| `check` | Validates the registry: fields, ids, events, refs to ADRs and other decision documents, `Rules:` lines, and that each ADR heading's `Rules:` line names exactly the rules whose events cite it ([ADR 0009](docs/adr/0009-reading-adrs.md)), and that the README is current. It also pairs ADR changes with rule changes since the commit in `state.json`, decision by decision: each decision that changed needs a change to a rule on its `Rules:` line, or a new id there, and a cosmetic change needs none. It fails when a rule id disappears ([ADR 0007](docs/adr/0007-pairing-adr-changes-with-rule-changes.md)). `--base <rev>` pairs against a PR's base instead; `--no-rules` and `--rules-moved` are the two exemptions; `--record` writes `HEAD` to `state.json` after a pass. Each problem ends with its id in brackets, such as `[rule.closed-status]`; `--json` prints the problems and notices as one JSON object with `"version": 1`. For CI, with the full history checked out. |
| `ship <version>` | Marks the rules planned for `<version>` as shipped, citing and dated by the release's tag, `v<version>` or `<version>` as the repo names its tags. `--date <YYYY-MM-DD>` dates them when there's no tag; `--dry` lists them without writing. |
| `migrate` | Moves the registry to this version's format: it writes `formatVersion` and fixes what needs no judgement. What's left is listed as `check` problems, for the skill's `/archeion update` to finish. It needs a clean tree; `--dry-run` writes nothing and works on a dirty one; `--json` prints what it changed and the to-do. See [Moving to a new format](#moving-to-a-new-format). |
| `skill` | Installs or updates the skill for coding agents (see above). `--print init` and `--print migrate` print the steps the skill follows for those two, and install nothing. `check` notes a copy whose version differs from the CLI's. |

Every command except `skill` takes `--root <dir>`, and every command rejects flags it doesn't know.

[The CLI surface](docs/cli.md) lists the flags, exit codes and JSON output that scripts and CI can rely on.

Everything lives in one folder, `.archeion/` by default ([ADR 0002](docs/adr/0002-commands-and-layout.md)):

```
.archeion/
  archeion.json   config (see Configuration); it also marks the folder
  theme.json      optional: your own look, read when archeion.json sets "theme": "custom"
  rules/          the registry and its generated README.md
  state.json      the commit the registry matches the ADRs as of
  .gitignore      written by build: ignores web/, so the repo's root .gitignore is left alone
  web/            the built site (gitignored)
```

## The page

One self-contained HTML file: no server, no network, no fonts to fetch. The top bar holds the title, the search, the colour mode, the tabs and the range. One tab fills the main column at a time.

### The tabs

| Tab | Key | What it shows |
| --- | --- | --- |
| Board | `1` | The concepts as columns and their rules as cards, each card with its status, values and latest event. Columns start collapsed; each header counts its rules by status. |
| Agenda | `2` | Every event in the range, newest first, by day or by release. By day shows a month at a time, by release up to 31 releases. Each day or release is a group that opens to its events, a page at a time (10, 25, 50 or 100). |
| Timeline | `3` | The concepts as lanes across the days, release days marked, each event a mark. Events shows each event; Churn shows the amended, clarified and corrected events as a heat ramp. Presets set the range: all, 14 days, 7 days, around a release. |
| Hive | `4` | One axis per concept, a dot per rule from its first event (centre) to its newest (tip), and links between rules of different concepts. Chips choose the link kinds: related, same ADR section, same symbol, same code file. Keys too common to draw are listed under the plot, each with a checkbox to draw it. |
| Map | `5` | Every rule a point and every concept a region, placed near the concepts it links to most. The same registry always gives the same map. |
| Sources | `6` | Three views: the keyword map (keywords that tag the same rules sit close together), which ADRs feed which concepts, and which code files hold the most rules. Picking a mark lists its rules. |

The tabs sit in groups: the Board; the Agenda and Timeline, about time; the Hive and Map, about links; and Sources.

The Hive and the Map pan and zoom: drag, scroll, pinch, or the controls in the top-left corner, which also fit everything and centre on the selected rule. Zooming spreads the marks apart rather than enlarging them.

### Filters, the rule panel and the range

- **Filters**: a drawer on the left, minimised to a rail. Its sections are Status, Concepts, Keywords and Health (the registry's own checks, such as concepts with no written link to another concept). Every tab follows them, and the search.
- **The rule panel**: selecting a rule anywhere opens it on the right: its status, concept and the values it names, its statement, its related rules, and its history, each event with its date, its ref and its why. "Show in timeline" opens the Timeline on that rule.
- **The range**: the slider in the top bar has a start and an end, from the first event to today by default, with the release days marked. The Board, Hive, Map and Sources show the rules as they stood at the end; the Agenda and Timeline show the events in between. "N changed" lists what changed across the range: new rules, ended rules, status changes and wording changes. The range is kept in the URL, as `?from=&to=`, and the tab as `#board` and so on.
- **Tooltips**: every mark and control has one. They show on hover and on keyboard focus.

### Keyboard

`?` lists these on the page.

| Key | What it does |
| --- | --- |
| `1`–`6` | Board, Agenda, Timeline, Hive, Map, Sources |
| `/` | Search |
| `j` `k` | Next and previous rule; opens it in the panel |
| `f` | Open or minimise the filters |
| `t` | On a chart: show it as a table |
| `←` `→` `↑` `↓` | On a focused chart: move between rules or cells |
| `Enter` | On a chart: open what the cursor is on |
| `+` `−` `0` | On the Hive and the Map: zoom in, zoom out, fit everything |
| `[` `]` | The range: move its end a step earlier or later |
| `,` `.` | On the Agenda: the earlier or later page |
| `←` `→` `Home` `End` | On a range handle: a step, Shift for the next release, the first or last day |
| `c` | The range: open or close the list of what changed in it |
| `Esc` | Close the panel, a dialog, or the search |
| `?` | The list of keys |

### Widths and accessibility

The page is made for a desk: designed at 1180 pixels and wider, fully usable from 760, and readable and working down to 400 (a phone, or a laptop zoomed to 320%). Below 1180 the rule panel covers the page, and below 760 the filters open over it.

Colours meet WCAG AA in both built-in themes, light and dark. Every chart has a keyboard path and a table (`t`), and every dot has a click target of at least 24 pixels.

## Configuration

`archeion.json` in the Archeion folder. Every key is optional; every command stops on one it doesn't know.

| Key | What it sets | Default |
| --- | --- | --- |
| `formatVersion` | The registry's format version, a whole number ([ADR 0011](docs/adr/0011-format-versions-spec-migrate.md)). This release reads `1`, and the skill's `init` writes it. It still reads a registry with no `formatVersion` (format 0, from 0.1 to 0.3), with a notice that starts `format 0: run archeion migrate`; a newer format stops every command until Archeion is upgraded. | `0` |
| `project` | The project's name. The page and the rules README are called "<project> Archeion", or just "Archeion" without one. | none |
| `theme` | The page's look: `"archeion"`, `"neutral"` or `"custom"` (see [Theming](#theming)). | `"archeion"` |
| `mark` | `false` hides the Archeion mark, a link to this repo, from the page's top bar. | `true` |
| `adrDir` | Where the ADRs live, relative to the repo root, as `NNNN-title.md`. | `"docs/adr"` |
| `rulesLinesFrom` | From this ADR number on, every decision and amendment has a `Rules:` line. | none: no ADR is held to `Rules:` lines by its number |
| `sources` | Other folders of decision documents a ref can open, by kind: `{ "rfc": "docs/rfcs" }` makes `rfc/0001#anchor` a ref. | `{}` |
| `github` | `{ "owner": "…", "repo": "…" }`, for links from refs; empty leaves refs unlinked. | empty |
| `packagesDir` | Where published packages live, relative to the repo root, to read a shared version. | none |
| `links` | `{ "cap": n }`: a key shared by more than `n` rules in view is too common to draw as links. | `{ "cap": 12 }` |
| `symbolsIgnore` | Backticked names that aren't symbols worth linking or searching by. | `[]` |
| `readmeIntro` | The rules README's first paragraph, in Markdown. | a generic one |
| `adr` | File patterns and section names added to the ADR reader's defaults: `{ "files": ["RFC-<n>.md"], "decision": ["Proposal"], "alternatives": ["Rejected ideas"], "notUnits": ["Risks"] }`; in a pattern `<n>` is the number and `*` any name. "Design" and "Detailed Design" are decision sections by default ([ADR 0009](docs/adr/0009-reading-adrs.md)). `hints` holds signal words for `triage`'s fact hints, each list added to the English defaults: `{ "hints": { "empty": ["Keine"], "process": ["Beschlossen"], "examples": ["Beispiel"], "notCommitted": ["später"], "labels": ["Grund"] } }` ([ADR 0010](docs/adr/0010-fact-block-hints.md)). | none |

### Theming

`"theme"` picks the page's look:

- **`"archeion"`**, the default: Archeion's own look, light and dark.
- **`"neutral"`**: plain cool greys with the same accent and status colours.
- **`"custom"`**: your own, from a `theme.json` in the Archeion folder, so the page looks like the rest of your docs. Set only what differs from the archeion theme.

A `theme.json` for `"custom"`:

```json
{
  "brand": {
    "accent": "#0a7d5a",
    "fontSans": "Inter, system-ui, sans-serif",
    "fontSize": 15,
    "radius": 8,
    "density": "compact"
  }
}
```

- **`brand`**: `background`, `surface`, `text`, `muted`, `border`, `accent`, `accentText`, `success`, `warning` and `danger` (hex colours), `fontSans` and `fontMono` (font-family lists), `fontSize` and `radius` (px), and `density` (`compact` or `roomy`).
- **`dark`**: any of the colours again, for dark mode. When `brand` sets any colour, the whole dark palette is derived from your light colours, and `dark` overrides any of them. When it sets none, the archeion theme's own dark colours stay.
- **`modes`**: `["light"]` or `["dark"]` for a page with one mode and no switch.
- **`tokens`**: any design token by name, such as `"cat-3": "#c2410c"`, when the brand isn't enough.

The page loads no fonts itself, so name fonts your site already serves, with a fallback. `archeion check` fails on a key or value it doesn't know, and on `"custom"` without a `theme.json`; it notes a `theme.json` that a built-in theme leaves unread, and `build` and `check` warn when a colour pair falls below WCAG AA contrast.

## The format

The registry is JSON in the Archeion folder: one file per concept in `rules/`, plus `concepts.json` (the concepts, in order) and `keywords.json` (the keyword vocabulary). Each rule is one fact. One rule, from this repo:

```json
{
  "id": "cmd.ship-dry",
  "statement": "`archeion ship --dry` lists the rules it would ship and writes nothing.",
  "status": "active",
  "code": [
    "src/ship.ts"
  ],
  "since": "0.1.0",
  "related": [
    "cmd.ship"
  ],
  "events": [
    {
      "type": "decided",
      "date": "2026-11-28",
      "ref": "adr/0004#6-strict-flags",
      "why": "A release step should be safe to preview."
    },
    {
      "type": "built",
      "date": "2026-11-28",
      "ref": "#4",
      "why": "Built in the @sabbz/archeion package."
    },
    {
      "type": "shipped",
      "date": "2026-12-01",
      "ref": "v0.1.0",
      "why": "First released in 0.1.0."
    }
  ]
}
```

- **Six statuses:** `active`, `decided`, `proposed`, `withdrawn`, `rejected` and `superseded`. A rule that stops holding changes status; it's never deleted.
- **Twelve event types,** each with a date, a ref a reader can open and a one-line why. Events are append-only.
- **`Rules:` lines** in your ADRs name the rules each decision adds or changes, and `check` holds the two sides together.
- **A format version** in `archeion.json`. From 0.4.0, every format change ships with `archeion migrate`.
- **JSON Schemas** for your editor ship in the package, in `schema/v1/`.
- **Git history is needed:** in CI, fetch the full history.

[The format spec](docs/spec.md) is the reference: every file, field, status, event type, ref form and check id, the order closing events may come in, and how to bind the schemas in your editor. `web/rules.json`, the data the page reads, isn't part of the format and may change in any minor until 1.0.

### Moving to a new format

`archeion.json` holds the registry's `formatVersion`. A release that changes the format reads the previous one for one minor release, with a notice that starts `format <n>: run archeion migrate`. Older formats need `archeion migrate` from a release that still reads them; a newer one needs a newer Archeion ([ADR 0011](docs/adr/0011-format-versions-spec-migrate.md)).

`archeion migrate` moves the registry one format at a time, and running it again changes nothing. From format 0 (0.1 to 0.3) to 1 it:

- writes `"formatVersion": 1`, after `$schema` or first;
- sets a closed status on each rule whose last event closed it (`removed` or `withdrawn` makes it `withdrawn`, `rejected` makes it `rejected`), and drops its `target`, so `ship` can't make it active again;
- repoints a ref to a number two ADR files share, when only one of them has the heading, and a ref to an ADR git saw renamed, when the new file has the heading;
- rebuilds `rules/README.md`.

It writes only the files it changes, as 2-space JSON with the keys in their order, so a repo that formats JSON with Prettier may see one-line arrays expanded. It never edits ADRs, `state.json`, `web/` or `.gitignore`, and it never removes, retypes or redates a past event. What needs a judgement is left as `check` problems, such as a `Rules:` line to add to an ADR, or a superseded rule with no `supersededBy`. `/archeion update` finishes them with you.

Commit the migration with `@sabbz/archeion` bumped in `package.json` and in your CI's `npx` pin, in the same commit, then run `archeion skill`: a CI on an older Archeion stops on a newer format.

## Licence

[MIT](LICENSE)
