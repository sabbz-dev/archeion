---
name: archeion
description: Turn a repo's decision records (ADRs) into a registry of facts with history, keep it in step as ADRs change, and build interactive views of it. Use for /archeion init, update, run or build, or when the user asks to extract, update or view the rules behind their ADRs. After you edit an ADR in a repo with an Archeion registry, use it to update the rules in the same session and PR.
---

# Archeion

Archeion keeps a **registry of rules**: one fact per rule, each with a history of typed events, extracted from the repo's ADRs. You do the reading and judging. The `archeion` command does everything exact. Never hand-write what it generates: the rules `README.md`, the site, `shipped` events and `since`.

## Running the CLI

Below, `<version>` is this skill's version: `archeion-version` in its frontmatter's `metadata`.

- Run `npx @sabbz/archeion@<version> <command>`, never another version. It adds nothing to the repo.
- Only when the repo has `node_modules/@sabbz/archeion`, run its install instead: `npx archeion <command>`, or the package manager's `exec`. Otherwise never run `npx archeion`: that isn't this package.

**First step of `init`, `update` and `migrate`:** compare the CLI's version with `<version>`: `update`'s opening command prints both, the others run `archeion --version`. When they differ, either is missing, or `check` says this skill is from another version, stop. Tell the user to run `archeion skill` with the installed CLI and start the command again, and wait. Never write `.agents/skills/` or `.claude/skills/` yourself. An install older than the skill usually means a stale `node_modules`: the package manager's install fixes it.

The CLI needs Node 22.12 or later. Check with `node --version` first. Without it, stop and tell the user: never do the CLI's work by hand.

Below, `archeion <command>` means whichever of the two applies; `update`'s opening prints which. The format and the steps are on this page or printed by `archeion skill --print`, and `check`'s messages say what to fix. Archeion's own decision records live in Archeion's repo, not this one: don't search the disk for them.

## The CLI

| Command | Use |
| --- | --- |
| `archeion build [--out <dir>] [--base <path>] [--specimen]` | Writes `rules/README.md` and the site (`web/index.html`, `web/rules.json`). |
| `archeion check [--base <rev>] [--no-rules] [--rules-moved] [--record] [--json]` | Validates the registry, and pairs ADR changes with rule changes since the commit in `state.json`. Exit code 0 means it passed. `--record` writes `HEAD` and its date to `state.json` after a pass. Each problem ends with its id, such as `[ref.ambiguous]`; `--json` gives `{ version, problems: [{ id, file, message, rule? }], notices }`. |
| `archeion triage [--base <rev>] [--changed] [--json]` | What each ADR decides and what changed since the commit in `state.json`, read without a model: its units, the ids on their `Rules:` lines, the likely facts, the alternatives, the blocks it couldn't read, and each change since the base with its kind (`cosmetic`, `reworded`, `changed`, `added`, `removed`, `status`). It reads the working tree, so uncommitted edits show. `--changed` keeps only the ADRs changed since the base. |
| `archeion serve [--port <n>]` | The site on localhost, port 2724 or the next free one, rebuilt on change. |
| `archeion ship <version> [--date YYYY-MM-DD] [--dry]` | Marks the rules targeting `<version>` as shipped. Try `--dry` first. |
| `archeion migrate [--dry-run] [--json]` | Moves the registry to this CLI's format; `--dry-run` writes nothing. First run `archeion skill --print migrate` and follow what it prints. |
| `archeion skill [--dir <path>] [--force] [--print init\|migrate]` | `--print` only prints that part of the skill. Otherwise it installs or updates this skill in `.agents/skills/archeion/`, and in `.claude/skills/archeion/` when the repo uses Claude Code. It refuses to replace a copy someone edited, unless `--force`. |

Every command except `skill` takes `--root <dir>`, and every command rejects flags it doesn't know (exit code 2). Without `--root`, it finds the folder from `archeion.json`: `.archeion/` first, then the one in the repo.

**After a squash merge** the commit `check --record` stored is gone from `main`; `check` then pairs from its recorded date and says so, as expected. A `state.json` with no date fails once its commit is gone: fetch the full history or pass `--base`.

## Commands

- **`/archeion init`**: once per repo. Stop and suggest `update` if `archeion.json` already exists, unless the user passed `--force`. Otherwise, once the versions match, start by running `archeion skill --print init` and follow what it prints.
- **`/archeion update`**: bring the registry up to date with ADR changes since the commit in `state.json`.
- **`/archeion run`**: run `archeion serve` in the background and give the user the URL it prints.
- **`/archeion build`**: run `archeion build` with the user's `--out` / `--base`, and report where the site is.

## update

**In the session that edits an ADR,** ask, then commit the edit on a branch and run these steps there: everything goes in the PR with the edit, never a second one. Without a yes, leave it: `/archeion update` catches up on edits made by hand or in another session.

1. **Open with this one command,** as your whole first call. Let it print. Run it once, unless a step below says so.

   ```sh
   V=$(sed -n 's/^  archeion-version: "\(.*\)"/\1/p' "<this skill's folder>/SKILL.md"); P=@sabbz/archeion@$V; [ -d node_modules/@sabbz/archeion ] && P=archeion; echo "skill $V"; [ -n "$V" ] && node --version && echo "npx $P" && npx $P triage --json --changed
   ```

   Check `cli` against the version after `skill`, as in "Running the CLI". `folder` (Archeion's), `config` (`archeion.json`) and `state` (`state.json`) are there too: don't look them up. If the harness moves it to a file, read that by line ranges, one item a line. Read every part, the `rules` lines too.

   `work` has an item for each changed ADR, unit, part outside the units, front matter and ref to repoint, with a line diff, the rules in scope (`rules` in full, `candidates` short), ranked `concepts` and a `suggested` event. `commits`, `conventions` and `adrs` hold what items point to: `adrs` has each changed unit's `anchor`, the ids on its `Rules:` lines (`bearsOn`: the `(bears on)` ones) and its likely `facts` by line, its first line being 1. A `cosmetic` change takes no event, but one marked `"acceptance": true` touched an acceptance line: decide whether a rule's status or events follow from it. A `status` change closes the rules it decided.

   **When a note says `format <n>: run archeion migrate`, or `archeion migrate` left a to-do,** first run `archeion skill --print migrate`, follow what it prints, then open again.

   **When `earlyStop` is `true`, stop early:** run `archeion check --record`, commit only `state.json` and open one PR, as in step 3. If that `check --record` fails, run the update in full.

   **When `state` is `null` or has no commit,** the base is the last commit that changed the rules, `git log -1 --format=%H -- <folder>/rules`. Open again with it as `triage`'s `--base`, give `check --record` the same, and say so in the PR body.
2. **Walk `work` in order.** Often the ADR's PR already changed its rules: `check` pairs them unit by unit. Beyond each item read only: a new ADR's file, another ADR the item names, a candidate's full record, and the code as bounded below. Take the item's added lines one by one, lists and tables too: each fact gets its own rule or PR body line. For each fact the item adds or changes:
   - no rule yet: add a **new rule** in one of its `concepts`;
   - the rule's events don't cover it: add the `suggested` event; a change outside the units has none: choose one, citing its ADR item's `cite` ref;
   - the change is in force (merged code, or for a repo rule the merged PR that put it in force) and the rule has no `built` event for it: add `built` citing that PR;
   - otherwise nothing.

   `superseded` needs the replacing rule, existing or added now, as `supersededBy`; otherwise `withdrawn`. A repoint item's `ref` becomes its `to` in each event `events` names by rule and index, from 0; when `deleted` is `true`, repoint it if the ADR moved, otherwise write `to` and close the rule. An item with `renamedFrom` or `renamedTo` moved: add and close no rules; follow its repoint items. Check `conventions.target` against the package's version before using it.

   **Check the code only for `changed` and `added` items:** the files their commits touched, and one search per value they name. A fact must be true **today**: the rule follows the code and the mismatch goes in the PR body; a value with no match is not verifiable. Never delete a rule. **Events are append-only:** never retype, redate or delete a past event. Only an event recorded wrong (the wrong type or date for what happened then) is put right, with a `corrected` event that names it: `"corrects": "decided 2026-11-27"`. A deleted ADR or a changed decision is never a correction.

   **When an ADR file is deleted** and an added ADR holds its decisions, repoint the refs there. Otherwise leave past events citing it: `check` reads it from history. Close its rules: `withdrawn` cites the PR that deleted it, `superseded` the replacing ADR. **A closing event sets a closed status:** after `removed` or `withdrawn` the status is `withdrawn`, after `superseded` it is `superseded` (a `rejected` rule stays `rejected`); only `reopened` makes an open status right again. Never copy ADRs into the Archeion folder.

   Each item gets rules or events, or a line in the PR body saying why it has none. The PR body also names: each rule outside scope you think touched; each alternative not made a `rejected` rule; each likely-fact block of a new unit with no rule; and why, when you take none of the `concepts` or another event than `suggested`.
3. **Close with this one command,** on the PR branch, after your last edit:

   ```sh
   set -- "<folder>/.gitignore" "<folder>/rules" && npx @sabbz/archeion@<version> build && git add "$@" && { git commit -m '<message>' "$@" || git diff --quiet HEAD -- "$@"; } && npx @sabbz/archeion@<version> check --record && git add "<folder>/state.json" && git commit -m '<message>' "<folder>/state.json"
   ```

   Use `npx archeion` if the opening printed it. After `"<folder>/rules"`, name any other file you edited (an ADR; its old and new folder, if moved). Both messages follow the repo's commit rules (sign-off too). If it stops, fix that and run it all again. If only `state.json` changed, the PR body says the registry was in step. Never commit a PR body or scratch notes. Then open one PR; with no remote, its body goes in your reply and the commit message.

## Writing rules

- **One fact per rule:** one default, one limit or one behaviour. If an ADR section holds three facts, write three rules and link them with `related`. The test: a statement that joins two behaviours with "and", lists values with different effects, says "X does A; Y does B", or says both what something checks and what it makes, is more than one rule. One that fails it, shortened: "`archeion serve` serves the page on localhost only, on port 2724 or the next free port above it, and rebuilds it when the rules change". That is three rules: where it listens, which port, and when it rebuilds. Before `build`, re-read every new statement and split the ones that fail.
- **The statement** is one or two present-tense sentences saying what holds, with no why. The why goes in the events.
- **Ids** are `<prefix>.<kebab-slug>`, never changed. A renamed or moved rule gets a new id and keeps the old one in `aliases`.
- **Rejected rules** only for an alternative that answers a real "why don't you just…?". Say that question in the `why`. Smaller options stay in the ADR.
- **`built` events** come from `git log` and the PR history, never from memory. Without history, leave them out and list the rule as an open point.
- **Shipped versions are generated:** give a released rule `target: <version>` and run `archeion ship <version>`. It cites the release's tag as the repo names it (`v1.2.0` or `1.2.0`) and dates the event from it; with no tag, pass `--date`.
- **Keywords** come only from the vocabulary in `rules/keywords.json`, at most four per rule, narrow ideas first. A keyword that only repeats the rule's concept is noise. `init` leaves the vocabulary empty; tagging is a later pass the user asks for.

## The format

What rules need to pass `check`. The [format spec](https://github.com/sabbz-dev/archeion/blob/main/docs/spec.md) has every field, every check id and the order closing events may come in.

- **Files.** `rules/concepts.json` is an array of `{ "id", "prefix", "name", "description", "order" }`. Each concept's rules are an array in `rules/<concept id>.json`, named by the concept's id, not its prefix, and every id in it starts with that concept's prefix. `rules/keywords.json` is an array of `{ "id", "label", "definition", "aliases" }`.
- **Statuses and fields.**
  - `active`: released; has `since` and a `shipped` event.
  - `decided`: has a `target`, the version it's planned for. "Merged but not released" is a `built` event on a `decided` rule, not a status. In a repo that doesn't release versions (a continuously deployed app), product rules target the next minor after the latest tag (`0.1.0` with none), and the PR body says it's a placeholder.
  - `proposed`: may have a `target`, or leave it out until it's decided. A rule built while its ADR still says Proposed stays `proposed`, with a `built` event.
  - `withdrawn`, `rejected`, `superseded`: each needs its event; `superseded` also needs `supersededBy`. None has a `target`.
  - **Repo rules** (`repo: true`: CI, release process, layout) never have `since`, `target` or a `shipped` event. A repo rule is `active` once it has a `built` event, and `decided` before.
- **Events** are oldest first. Each has a `type`, a `date`, a `ref` and a one-line `why`; `amended` and `clarified` also need `prev`, the old wording, so the rule as it was can be read without the ADR.
- **Refs** must be something a reader can open:
  - `adr/NNNN#heading-anchor`, anchor required; when two ADR files share a number, name the file without `.md` instead (`adr/0095-mesh-backend#heading-anchor`), the file whose headings hold that anchor, since a bare number they share fails `check`;
  - `<kind>/<name>#heading-anchor` for a document in a folder named in `sources` (the name is the file's leading number, or its file name without `.md`: `rfc/0001#kernel-config`, `plan/m4-devtools-release#scope`);
  - `#123`, `other-repo#123` or `owner/repo#123` for PRs and issues;
  - `vX.Y.Z`, or `X.Y.Z` where the repo's tags have no `v`, for tags.

  **Which heading:** the unit `triage` lists that holds the fact, even when a deeper heading inside it has the words (pairing matches the unit's anchor); never a status heading. A fact decided in one ADR and restated in a later one cites the first for `decided`, and the later one only for its own event. When a document has no heading for the decision, use the nearest anchor and note it as an open point. A fact decided in an RFC or a plan cites it directly; when an ADR later adopts it, the ADR gets its own event.
- **Which ref each event type takes:**

  | Event | Ref |
  | --- | --- |
  | `proposed` | an ADR, a source document, or a PR or issue |
  | `decided`, `clarified`, `amended`, `rejected`, `superseded` | an ADR or a source document |
  | `withdrawn`, `removed`, `corrected` | an ADR, a source document, or a PR or issue (the PR that deleted the ADR, removed the feature or puts the record right) |
  | `built`, `reopened` | a PR or issue |
  | `shipped` | a tag |

  `corrected`: the record put right where it said something the decision didn't. `removed`: taken out, it no longer holds. `withdrawn`: no longer holds, before or after it shipped. `rejected`: considered and turned down. `reopened`: open again after it was settled.

## `Rules:` lines

- In an ADR numbered at or above `rulesLinesFrom`, **every decision and every amendment** ends with `Rules: \`id\`, \`id\``, naming the rules it adds or changes. `check` fails on one without a line.
- **The units** are what `archeion triage` lists. Under the decision section (`## Decision`, `Decisions`, `Decision Outcome`, `Design` or `Detailed Design`, plus names under `adr.decision`): each numbered `###` heading when there are any; otherwise each numbered item with a bold lead (`1. **…**`) directly under the section; otherwise each other `###` heading, holding the items inside it. Text before the first `###` is a unit of its own, and a section with no structure is one unit. Headings for consequences, confirmation, pros, cons or alternatives are not units. Every heading whose text says "amended" or "clarified" is a unit of its own, up to the next heading of the same or a higher level. So is a heading that opens with Update, Refinement, Revision, Amendment, Addendum, Follow-up, Note or Clarification and holds a date; its sub-headings one level down are units too, and so is its text before them. A dated note (`Note (DATE): …`, `Update DATE: …`) that no unit holds is a unit of its own, with no anchor; its `Rules:` line goes right after it.
- An amendment written as an inline note rather than a heading belongs to the decision it sits in: that decision's line names its rules too.
- **The line and the events agree,** both ways, for every heading unit: each rule on the line has an event citing the heading, and each rule with an event citing the heading is on the line. `check` fails on a mismatch; `triage` lists them.
- When a unit names a rule it doesn't decide (a milestone note, a pointer elsewhere, a rule another ADR decided), put it on a line of its own marked ``Rules: (bears on) `id` ``; such a line needs no event citing the heading. A unit can have both kinds of line. When a unit adds or changes no fact of its own, name the rule it bears on most directly this way, and list it as an open point.
- When two rules come from the same spot, list both ids on one line. A `Rules:` line inside a code fence doesn't count. Source documents take no `Rules:` lines.

## Before you finish

- `archeion check` passes.
- You report the PR links, the counts, the ADR-vs-code mismatches, and the facts you couldn't verify.
