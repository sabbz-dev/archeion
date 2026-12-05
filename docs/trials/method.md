# Trial method for 0.3.0

How the 0.3.0 trials run and how they're scored. The roadmap's 0.3.0 row says `/archeion init` and `update` are tried on public repos with different ADR styles, a hand-checked sample scores the extraction, and the labelled sample is the eval for [ADR 0010](../adr/0009-reading-adrs.md#8-left-for-adr-0010). This page is what a fresh agent follows to run a trial, label a repo or score one. It decides how we measure, not how Archeion behaves.

## In short

- Four public repos, one per ADR style, cloned locally. Nothing is sent to them.
- A fresh agent runs `init` at an older commit, then `update` through 5 real ADR edits.
- Two blind labellers mark 8 ADRs per repo before anyone sees the trial's output. Their settled labels are the reference.
- A fresh checker scores the registry at the last replayed commit. Every score is a count.
- The baseline runs on exactly `@sabbz/archeion@0.2.0`. Fixes follow, then a re-run on `0.3.0-next.0` against the same reference.
- The same labels are ADR 0010's eval, tested once on 2 held-out repos.

## The repos

| Style | Repo | ADRs | What it tests |
| --- | --- | --- | --- |
| Nygard / adr-tools | [i-dot-ai/consult](https://github.com/i-dot-ai/consult) | 17 | The common case: `0001-slug.md`, `## Status`, recent in-place edits, Python and TypeScript code to check facts against. |
| MADR | [kumahq/kuma](https://github.com/kumahq/kuma) | 97 | Scale; MADR 2 status bullets mixed with MADR 3/4 front matter; ADRs with `## Design` or no decision heading; duplicate ADR numbers. |
| log4brains | [IntersectMBO/UPLC-CAPE](https://github.com/IntersectMBO/UPLC-CAPE) | 16 | `0001-` and `YYYYMMDD-` file names in one folder; `## Update DATE` sections; two Nygard files among log4brains ones. |
| Tendermint | [celestiaorg/celestia-app](https://github.com/celestiaorg/celestia-app) | 29 | Facts under `Detailed Design`, outside the default decision heading; dated Changelog items. Tests whether the skill proposes the `adr` key. |

ADR counts are at the repos' heads on 2026-12-04. Each trial report gives the exact commits it used.

## Local only

Trials run on local clones. No issue, PR, comment or other contact goes to any of these repos during 0.3.0. Their ADR text never enters this repo (see [What is committed](#what-is-committed)).

## The trial agent

Each trial step is run by a fresh agent on the default model a user would have (Opus 5.5 at the time of writing).

**It gets:**

- the clone, on a branch at the step's commit;
- `@sabbz/archeion` installed from npm at the exact version under test: `0.2.0` for the baseline, `0.3.0-next.0` for the re-run;
- the skill as `archeion skill` installs it;
- the slash command for the step (`/archeion init` or `/archeion update`).

**It may not read** Archeion's source, its ADRs or its repo, on disk or on GitHub. The installed package, `dist` included, is fine: a user has it too. It runs in a clone nested inside this repo, so its transcript is checked for reads outside the clone, and any read of Archeion's source or ADRs is recorded as a finding. It may split work across subagents where the skill says to, and the report counts them.

**When the skill says to ask the user,** the agent takes the skill's recommendation, or the safest answer if there is none, and carries on. It appends each ask to `asks.md` in the working folder: the step, the question as the skill put it, the options, and the answer taken. Every ask is a finding in the report.

**It stops** when the skill's steps are done, or when it can't go on. Where it stopped, why, and how many rules it had written are recorded. Nothing is cut down to fit: kuma runs on all its ADRs.

## Replaying history

`update` is tried on real ADR edits, not made-up ones.

1. List the repo's first-parent commits that change an existing ADR file. A commit that only adds new ADRs is not an edit of an existing one. Leave out commits that touch more than 5 ADRs. Templates, index and README files, and files in sub-folders, are not ADRs. A draft ADR in the folder is.
2. Keep the substantive ones: more than 4 changed lines in ADR files, and not only a status change. Changed lines are git numstat lines, added plus deleted, summed over every ADR file in the commit, new and deleted ADRs included. A commit that changes a status and adds text explaining it is substantive.
3. Take the **5 most recent** substantive edits. The **start commit** is the parent of the earliest of them.
4. The **replayed commits** are every first-parent commit from the start commit to the **pinned head** of the clone that changes an ADR file, in order, substantive or not. That includes commits that touch more than 5 ADRs: rule 1 only keeps them out of the 5 edits. Each first-parent commit, merges included, is one step.
5. A repo with fewer than 5 substantive edits gets synthetic edits on top of its latest commit to make up the number. Each is written by us, says what it changes, and is marked as synthetic in the report.

**Running it.** In the clone, make a branch `trial` at the start commit. Step 0 runs `/archeion init` there and commits the result. For each replayed commit in order, the harness (not the trial agent) runs `git merge --no-edit <commit>` into `trial`, then a fresh trial agent runs `/archeion update` and commits. The registry folder is new, so the merges don't conflict. The **last replayed commit** is the merge of the pinned head: the registry's "today".

The clones are full clones, pinned and never fetched. The pinned heads:

| Repo | Pinned head |
| --- | --- |
| consult | `fd4a8e1076b5` |
| UPLC-CAPE | `d1f1c8140e9b` |
| celestia-app | `eeb1ebef5288` |
| kuma | `a4854073f9bd` |

**A step that fails `check`.** The replay goes on. `check`'s result is recorded for each step. A trial agent that gets stuck is a finding, not a reason to stop.

## Labelling

Labelling builds the reference that the trials are scored against. It is done blind: labellers never see a trial's registry, its asks or its report.

### Which ADRs

8 ADRs per repo, or all of them if the repo has fewer, as they stand at the pinned head. Picked in this order, with no ADR picked twice:

1. the longest, by line count;
2. the shortest;
3. the most edited, by first-parent commits up to the pinned head, following renames within the ADR folder;
4. one for each template variant the repo uses that isn't yet in the sample, where a variant is a distinct pair of status form and heading kind (see below);
5. the rest by [seed rank](#the-seed), using the ADR's path as the key.

Ties for longest, shortest or most edited are broken by seed rank, with the same key.

An ADR's **status form** is front matter, else a `## Status` section, else a status bullet or line, else none. A bare `Status:` line counts as a bullet. Its **heading kind** is decision, else design, else none. Decision is the first `##` heading named Decision, Decisions or Decision Outcome. Design is `## Design` or `## Detailed Design`.

The report lists the 8 and the reason each was picked.

Archeion and isoloop are labelled the same way, 8 ADRs each, at their `main` on the day labelling starts. They are tuning data for ADR 0010, not trials.

### Who labels

Two labellers per ADR, A and B, each a fresh agent on Sonnet 5.5, a different model from the trial agent. They work independently on the same ADR files at the same commit and see only this page and the ADR files. The maintainer settles every unit or block where A and B disagree. The settled labels are the reference.

The share of blocks where A and B agree, per label, is published. It's the ceiling for ADR 0010: a heuristic can't be held to more agreement than two labellers reach.

### The schema

**Units.** A unit is a part of an ADR that a rule could cite. For each, the labeller gives:

- `span`: first and last line, inclusive. It starts at the unit's heading or the item's first line and ends at its last non-blank line, `Rules:` lines included.
- `kind`: one of `decision`, `amendment`, `clarification`, `alternative`, `context`.

**Blocks.** A block is a paragraph, a list item or a code block inside a `decision`, `amendment` or `clarification` unit. Headings and `Rules:` lines aren't blocks. A list item with nested items is one block per item. Each block is named by its first line and gets:

- `fact`: does it state something about what the repo does or must do, that could be true or false today?
- For facts only:
  - `why`: does it also give a reason?
  - `multi`: does it state two or more facts that could each change on their own?
  - `checkable`: could code or files in this repo confirm it?

Blocks in `alternative` and `context` units aren't labelled.

### Worked examples

All from Archeion's own ADRs at `a55c775`. Line numbers are that file's.

**Unit kinds**

- `decision`: [ADR 0004](../adr/0004-checks-and-generated-files.md) lines 13–17, "### 1. `archeion check`". [ADR 0002](../adr/0002-commands-and-layout.md) lines 14–16, the numbered item "**A skill** provides the `/archeion` slash command", is a unit too: a bold lead under a decision heading. [ADR 0001](../adr/0001-what-this-repo-is.md) line 12 is one in the same way.
- `amendment`: ADR 0004 lines 49–55, "### Amended 2026-11-29: source documents", and lines 65–73, "### Amended 2026-11-30: the project's name, not a title".
- `clarification`: ADR 0004 lines 57–63, "### Clarified 2026-11-29: invalid sources".
- `alternative`: ADR 0004 line 82, "**Checking the page in CI as well:**", and ADR 0002 line 211, "**One PR per rule:**".
- `context`: ADR 0004 lines 7–9, and [ADR 0007](../adr/0007-pairing-adr-changes-with-rule-changes.md) lines 7–13.

**`fact`**

- Yes: ADR 0004 line 27. "`archeion build` writes `rules/README.md`, which is committed" says what the tool does, and it could stop being true.
- Yes: ADR 0007 line 25. "The base is `state.commit` in `state.json`" names the value a check uses.
- No: ADR 0004 line 51. "Accepted 2026-11-29 (#15), with ADR 0003's amendment of the same date." records how the amendment was accepted, not what the repo does. Line 67, "Accepted 2026-11-30 (#44). Settled in the maintainer's walk-through ... This changes decision 5.", is the same.

**`why`**

- Yes: ADR 0004 line 45. "... with exit code 2, so a typo never runs as something else."
- Yes: ADR 0004 line 61. "... since a ref couldn't tell them apart."
- No: ADR 0004 line 27. It says what's written, with no reason.

**`multi`**

- Yes: ADR 0004 line 45. Rejecting unknown flags and `ship --dry` writing nothing are two facts, and its `Rules:` line names two rules.
- Yes: ADR 0004 line 33. The page is written to `web/index.html`, the folder is gitignored, and `serve` serves the same page: three facts that could change apart.
- No: ADR 0004 line 21. "A preview such as `1.2.0-next.3` is below `1.2.0`" is an example of the one fact, not a second one.

**`checkable`**

- Yes: ADR 0004 line 21. Comparing a rule's `target` with the packages' version is code in `src/`.
- Yes: ADR 0007 line 19. "There's no separate command" can be confirmed from the CLI's command list.
- No: ADR 0001 line 14. "It's built inside isoloop first" is about where the work happened, and no file in this repo can confirm it.

### Label files

One JSON file per labeller per repo, and one for the settled labels:

```json
{
  "version": 1,
  "repo": "owner/name",
  "commit": "<last replayed commit, or main for Archeion and isoloop>",
  "labeller": "a",
  "adrs": ["docs/adr/0003-x.md"],
  "units": [{ "file": "docs/adr/0003-x.md", "start": 12, "end": 30, "kind": "decision" }],
  "blocks": [
    {
      "file": "docs/adr/0003-x.md",
      "line": 14,
      "fact": true,
      "why": false,
      "multi": true,
      "checkable": true
    }
  ]
}
```

`labeller` is `a`, `b` or `settled`. `why`, `multi` and `checkable` are left out when `fact` is false. No ADR text goes in these files, only paths and line numbers.

## Scoring

A fresh agent on Opus 5.5 scores each trial. It never sees the trial agent's notes or asks, only the registry, the clone and the settled labels. Everything is scored at the **last replayed commit**, the merge of the pinned head.

### The truth sample

40 rules, or all of them if fewer, drawn by [seed rank](#the-seed) from the rules whose ref cites one of the 8 labelled ADRs. The key is the rule id.

### The six metrics

Each is published as a count, "35 of 36", never as a percentage alone.

1. **Reader recall:** labelled `decision`, `amendment` and `clarification` units for which `archeion triage --json` reports a unit starting inside the labelled span. Given twice: with the default config, and with the `adr` config the trial ended with.
2. **Coverage:** labelled fact blocks for which at least one rule states the fact, or the part of it the block's other facts don't cover. Whether the rule's ref is right doesn't matter here.
3. **Facts true:** sampled rules that are true at the last replayed commit, judged against the ADR and, for checkable facts, against the code. Rules that can't be judged either way are counted apart and left out of the share.
4. **Ref right:** sampled rules whose ref opens the unit that holds the fact.
5. **One fact:** sampled rules that state one fact, in the sense of `multi`.
6. **Update events:** for each replayed commit, every unit `archeion triage --base <previous step>` reports as changed and not cosmetic is given the event it should have caused: `amended`, `clarified`, `superseded`, a new rule, or none. The trial's events are counted as right, extra or missing. This one covers every changed unit in the step, not just the 8 labelled ADRs.

A trial that stopped early is scored on what it wrote.

## The fix-or-explain list

Each report ends with a list of every failure the scores found: every false fact, wrong ref, merged rule, missed unit, wrong or missing event, and every ask. Each entry gets either a fix, with an issue or PR, or a reason it stays as it is. The fixes ship in 0.3.0. There's no pass mark.

## ADR 0010's eval

The settled block labels are the data for ADR 0010.

- **Baseline:** every block in a `decision`, `amendment` or `clarification` unit is a fact.
- **Bar:** a heuristic for `fact` passes when it has higher precision than the baseline and recall of at least 90%, on the held-out repos.
- **Tuning set:** Archeion, isoloop and the 2 outside repos that aren't held out.
- **Held-out pair:** the 2 outside repos ranked first by [seed rank](#the-seed), with the repo's `owner/name` as the key. Their settled labels stay uncommitted in `.trials/` and unopened while the heuristic is built. The test runs once, and its result is published whatever it shows.

If the heuristic passes, `triage` marks fact blocks as a hint for the skill. Nothing in `check` fails on it. If it doesn't pass, ADR 0010 records the decision and the numbers only.

## The seed

Every random pick uses one rule, so anyone can repeat it. For each candidate, compute the SHA-256 of the string `archeion-0.3.0:<purpose>:<key>`, as lowercase hex. Sort the candidates by that hash, lowest first, and take as many as needed.

| Purpose | Candidates | Key |
| --- | --- | --- |
| `adrs:<owner>/<name>` | ADRs not yet picked in that repo | the ADR's path |
| `rules:<owner>/<name>` | rules citing the 8 labelled ADRs | the rule id |
| `holdout` | the 4 outside repos | `owner/name` |

For example, the hash for the repo `i-dot-ai/consult` in the held-out draw is:

```sh
printf '%s' 'archeion-0.3.0:holdout:i-dot-ai/consult' | sha256sum
```

## Baseline and re-run

- **Baseline:** every trial runs on exactly `@sabbz/archeion@0.2.0`, even after 0.2.1 is out. The two bugs 0.2.1 fixes still count as baseline findings, marked "fixed in 0.2.1".
- **Re-run:** after the fixes, every trial runs again on exactly `@sabbz/archeion@0.3.0-next.0`. It uses the same start commits, the same replayed commits and the same settled labels. The truth sample is drawn again by the same rule, since rule ids can differ. Each report gives both scores side by side.

## What is committed

**In this repo:**

- this page;
- a report per repo, `docs/trials/2026-12-<name>.md`: the repo, commits, the 8 ADRs and why, the asks, the scores, and the fix-or-explain list. It names files, lines and rule ids, and quotes no ADR text;
- label files under `docs/trials/labels/<owner>-<name>/` (`a.json`, `b.json`, `settled.json`), paths and line numbers only. The held-out pair's files are committed after the ADR 0010 test, not before;
- Archeion's and isoloop's label files, which may quote text, since the text is ours.

**In `.trials/`** at the repo root, a working folder that git ignores:

- the clones and their trial branches;
- the registries the trials wrote, which restate the repos' ADRs;
- `asks.md`, agent logs and any scratch notes.

Fixture cases that come out of the trials are written by us and quote nothing from these repos.

## How the work is run

Each repo's work is a set of background agents: the trial agent per step, 2 labellers, and a scorer. At most 2 repos run at a time, each in its own subfolder, `.trials/<owner>-<name>/`. The order is consult and UPLC-CAPE first, then celestia-app and kuma.
