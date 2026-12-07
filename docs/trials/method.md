# Trial method for 0.3.0

How the 0.3.0 trials run and how they're scored. The roadmap's 0.3.0 row says `/archeion init` and `update` are tried on public repos with different ADR styles, a hand-checked sample scores the extraction, and the labelled sample is the eval for [ADR 0010](../adr/0010-fact-block-hints.md). This page is what a fresh agent follows to run a trial, label a repo or score one. It decides how we measure, not how Archeion behaves. What changed after the baseline started is listed at the end, in [Changes since 2026-12-05](#changes-since-2026-12-05).

## In short

- Four public repos, one per ADR style, cloned locally, plus a fifth drawn for the re-run. Nothing is sent to them.
- A fresh agent runs `init` at an older commit, then `update` through 5 real ADR edits.
- Two blind labellers mark 8 ADRs per repo before anyone sees the trial's output. Rules frozen in advance and one isolated settler decide where they differ. The settled labels are the reference.
- A fresh checker scores the registry at the last replayed commit. Every score is a count, per repo, never pooled.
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

**The fifth repo.** The fixes after the baseline were built from these four repos, so their gain there is an upper bound. A fifth repo the fixes never saw is added for the re-run. It was drawn by [seed rank](#the-seed) from the two candidates the scout kept back, before any fix was written:

| Style | Repo | ADRs | What it tests |
| --- | --- | --- | --- |
| MADR | [pod-os/PodOS](https://github.com/pod-os/PodOS) | 20 | A repo no fix was built from. It changes its ADRs in place, with no dated sections. |

It is labelled, settled and run on `0.2.0` exactly as the other four, then run on `0.3.0-next.0`. Its ADR count is at its head on 2026-12-06.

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

**It may not edit ADR files.** The registry restates the ADRs; it doesn't change them. After each step the harness compares the ADR folder with the step's commit, reverts any edit, and records it as a finding. A pilot agent renamed two ADRs to get past a bug, which broke the next merge.

**How it is launched.** Each step is one `claude -p` run, isolated from this machine's own setup:

- the environment is cleared, apart from `HOME`, `PATH`, `TERM` and `LANG`, with auto memory off;
- only the clone's project and local settings load, from a settings file the harness writes: deny rules, and a sandbox that can't read the home folder;
- no MCP servers, and only the Bash, Read, Edit, Write and Agent tools, which subagents inherit;
- npm is served from an offline cache that holds only the version under test;
- edits are accepted without prompts, since no one is there to answer them;
- slash commands stay on, so `/archeion` loads from the installed skill;
- each step has a cap of $25. A step that hits it is stopped and recorded.

**When the skill says to ask the user,** the agent takes the skill's recommendation, or the safest answer if there is none, and carries on. It appends each ask to `asks.md` in the working folder: the step, the question as the skill put it, the options, and the answer taken. Every ask is a finding in the report.

**It stops** when the skill's steps are done, or when it can't go on. Where it stopped, why, and how many rules it had written are recorded. Nothing is cut down to fit: kuma runs on all its ADRs.

## Replaying history

`update` is tried on real ADR edits, not made-up ones.

1. List the repo's first-parent commits that change an existing ADR file. A commit that only adds new ADRs is not an edit of an existing one. Leave out commits that touch more than 5 ADRs. Templates, index and README files, and files in sub-folders, are not ADRs. A draft ADR in the folder is.
2. Keep the substantive ones: more than 4 changed lines in ADR files, and not only a status change. Changed lines are git numstat lines, added plus deleted, summed over every ADR file in the commit, new and deleted ADRs included. A commit that changes a status and adds text explaining it is substantive.
3. Take the **5 most recent** substantive edits. The **start commit** is the parent of the earliest of them.
4. The **replayed commits** are every first-parent commit from the start commit to the **pinned head** of the clone that changes an ADR file, in order, substantive or not. That includes commits that touch more than 5 ADRs: rule 1 only keeps them out of the 5 edits. Each first-parent commit, merges included, is one step.
5. A repo with fewer than 5 substantive edits gets synthetic edits on top of its pinned head to make up the number. Each is written by us, says what it changes, and is marked as synthetic in the report. It takes the form the repo's own edits take: in place if the repo edits in place, a dated section if it writes those. It changes one decided fact, consistent with the code, by more than 4 lines. Its text stays in the local clone. The last synthetic edit becomes the pinned head, so labels, samples and scores are taken there.

**Running it.** In the clone, make a branch `trial` at the start commit. Step 0 runs `/archeion init` there and commits the result. For each replayed commit in order, the harness (not the trial agent) runs `git merge --no-edit <commit>` into `trial`, then a fresh trial agent runs `/archeion update` and commits. The registry folder is new, so its files don't conflict. The **last replayed commit** is the merge of the pinned head: the registry's "today".

**A conflict in `.gitignore`.** `init` in `0.2.0` adds a line to the root `.gitignore`, so a later upstream change to that file can conflict. The harness sets `.gitignore merge=union` in the clone's `.git/info/attributes` before step 0, so both sides' lines are kept. Each union merge is recorded as a finding. No other file gets this.

The clones are full clones, pinned and never fetched. The pinned heads:

| Repo | Pinned head |
| --- | --- |
| consult | `fd4a8e1076b5` |
| UPLC-CAPE | `d1f1c8140e9b` |
| celestia-app | `eeb1ebef5288` |
| kuma | `a4854073f9bd` |
| PodOS | `404384e38d13`, a synthetic edit on top of upstream `06909205e63e` |

PodOS has 4 substantive edits, so it gets one synthetic edit by rule 5. It changes one fact in ADR 0008 in place, as PodOS's own edits do. Its window starts at `49ad80515177` and replays 15 commits, the synthetic one last.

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

Two labellers per ADR, A and B, each a fresh agent on Sonnet 5.5, a different model from the trial agent. They work independently on the same ADR files at the same commit and see only this page and the ADR files. Where A and B disagree, the row is settled as in [Settling](#settling). The settled labels are the reference.

**The ceiling.** Each labeller's precision and recall on `fact` against the settled labels is published per repo, with unit agreement. It's the ceiling for ADR 0010: a heuristic can't be held to more agreement than two labellers reach.

### Settling

Agreed labels stand. Only rows the scores use are settled:

- unit rows where a labeller gave `decision`, `amendment` or `clarification`. A row where both gave `alternative` or `context` is left as it is;
- `fact` on blocks inside scored units, including blocks only one labeller gave.

Rows where A and B differ only on `why`, `multi` or `checkable` aren't settled. The settled file leaves those values `null`, and the report counts them.

**In this order:**

1. **Rules.** A unit rule and a fact rule, written from the tuning repos (Archeion, isoloop, consult, kuma) before any held-out row was opened. Their clauses are marked [M], for a script, or [J], for judgement. Both files are frozen by SHA-256 before use. The script applies every [M] clause first. If an [M] clause gives an answer neither labeller gave, the row goes to the settler.
2. **The settler** decides every row left. For 0.3.0 the settler is one isolated outside agent, Gemini 4 Neon, at the maintainer's choice, given a fixed prompt. It sees both votes without knowing which labeller gave which, the ADR text and the rules, and no model's proposal. It edits only the answer lines. It may not open the labellers' files, the settling script's output, the spot-check key or any log. Its answers are checked by script before they're applied. Each report names it.
3. **Spot check.** The settler also labels, blind, up to 20 blocks A and B agreed on: 10 agreed facts and 10 agreed non-facts, picked by [seed rank](#the-seed). Fewer are checked when fewer were agreed: PodOS had 4 agreed non-facts, so 14. Where the settler's answer differs from the agreed label, its answer replaces the label. The number of such corrections is published.
4. **Freeze.** The settled file's SHA-256 is recorded before anything is built on it.

Settled files carry `"settled_by"`, the settler's model and date.

### The schema

**Units.** A unit is a part of an ADR that a rule could cite. For each, the labeller gives:

- `span`: first and last line, inclusive. It starts at the unit's heading or the item's first line and ends at its last non-blank line, `Rules:` lines included.
- `kind`: one of `decision`, `amendment`, `clarification`, `alternative`, `context`.

**Blocks.** A block is a paragraph, a list item, a table or a code block inside a `decision`, `amendment` or `clarification` unit. Headings and `Rules:` lines aren't blocks. A list item with nested items is one block per item. A table is one block, also inside a list item. Each block is named by its first line and gets:

- `fact`: does it state something about what the repo does or must do, that could be true or false today? A block is a fact when that is its main job. Plans the ADR doesn't commit to, such as maybes, future work and nice-to-haves, aren't facts. A plan it commits to for a later release can be one.
- For facts only:
  - `why`: does it also give a reason?
  - `multi`: does it state two or more facts that could each change on their own?
  - `checkable`: could code or files in this repo confirm it?

Blocks in `alternative` and `context` units aren't labelled.

### Worked examples

All from Archeion's own ADRs at `a55c775`. Line numbers are that file's.

**Unit kinds**

- `decision`: [ADR 0004](../adr/0004-checks-and-generated-files.md) lines 13–17, "### 1. `archeion check`". [ADR 0002](../adr/0002-commands-and-layout.md) lines 14–16, the numbered item "**A skill** provides the `/archeion` slash command", is a unit too, because it's a numbered item with a bold lead. [ADR 0001](../adr/0001-what-this-repo-is.md) line 12 is one in the same way.
- Not a unit of its own: [ADR 0008](../adr/0008-the-page.md) line 274, "**The control.**", a line that is only bold text inside "### Amended 2026-11-30: As of is a range". The amendment holds it.
- `amendment`: ADR 0004 lines 49–55, "### Amended 2026-11-29: source documents", and lines 65–73, "### Amended 2026-11-30: the project's name, not a title".
- `clarification`: ADR 0004 lines 57–63, "### Clarified 2026-11-29: invalid sources".
- `alternative`: ADR 0004 line 82, "**Checking the page in CI as well:**", and ADR 0002 line 211, "**One PR per rule:**".
- `context`: ADR 0004 lines 7–9, and [ADR 0007](../adr/0007-pairing-adr-changes-with-rule-changes.md) lines 7–13.

**`fact`**

- Yes: ADR 0004 line 27. "`archeion build` writes `rules/README.md`, which is committed" says what the tool does, and it could stop being true.
- Yes: ADR 0007 line 25. "The base is `state.commit` in `state.json`" names the value a check uses.
- No: ADR 0004 line 51. "Accepted 2026-11-29 (#15), with ADR 0003's amendment of the same date." records how the amendment was accepted, not what the repo does. Line 67, "Accepted 2026-11-30 (#44). Settled in the maintainer's walk-through ... This changes decision 5.", is the same.
- No: ADR 0002 line 160, "The details:". A lead-in of three words or fewer before a colon and a list isn't a fact. Its items carry the facts.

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
  "commit": "<pinned head, or main's SHA for Archeion and isoloop>",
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

`labeller` is `a`, `b` or `settled`. `why`, `multi` and `checkable` are left out when `fact` is false. In `settled.json` they are `null` where the labellers differed and the row wasn't settled, and the file adds `"settled_by": { "model": "...", "date": "YYYY-MM-DD" }`. No ADR text goes in these files, only paths and line numbers.

## Scoring

A script computes the metrics that need no judgement: reader recall, the ref-proxy coverage line and the event counts. Fresh isolated agents on Opus 5.5 judge the rest: coverage, facts true, one fact, and which event each changed unit should have caused. They see the registry, the clone and the settled labels, and never the trial agent's notes, asks, logs or step records. Everything is scored at the **last replayed commit**, the merge of the pinned head.

Every repo is reported on its own, never pooled. Archeion's numbers are marked: the worked examples above come from its ADRs, so its labellers agree more than they otherwise would.

### The truth sample

40 rules, or all of them if fewer, drawn by [seed rank](#the-seed) from the rules whose ref cites one of the 8 labelled ADRs. The key is the rule id. When fewer than 40 rules cite them, the sample is all of them, and the report says so: PodOS's baseline has 28.

### The six metrics

Each is published as a count, "35 of 36", never as a percentage alone.

1. **Reader recall:** labelled `decision`, `amendment` and `clarification` units for which `archeion triage --json` reports a unit starting inside the labelled span. Given twice: with the default config, and with the `adr` config the trial ended with. The re-run adds a second count beside it: labelled units that lie inside a reader unit. A coarser reader unit that holds a labelled one is a miss by the first count, but a rule can still cite it.
2. **Coverage:** labelled fact blocks for which at least one rule states the fact, or the part of it the block's other facts don't cover. Whether the rule's ref is right doesn't matter here. A checker judges each block as yes, partly or no. A ref-proxy count is given on its own line, labelled as not this metric: blocks inside a section that some rule's ref opens, strict and counting the parent section.
3. **Facts true:** sampled rules that are true at the last replayed commit, judged against the ADR and, for checkable facts, against the code. Rules that can't be judged either way are counted apart and left out of the share.
4. **Ref right:** sampled rules whose ref opens the unit that holds the fact. Also given counting a ref to the unit's parent section as right.
5. **One fact:** sampled rules that state one fact, in the sense of `multi`.
6. **Update events:** for each replayed commit, every unit `archeion triage --base <previous step>` reports as changed and not cosmetic is given the event it should have caused. The trial's events are counted as right, wrong, extra or missing. This one covers every changed unit in the step, not just the 8 labelled ADRs. The outcomes are:
   - `amended`, `clarified` or `superseded`, for a decided fact that changed, was explained, or was replaced;
   - a new rule, for a new fact;
   - none, for a change that states no fact;
   - `withdrawn`, for a fact whose ADR was deleted or whose decision was dropped;
   - a ref update, for an ADR that was renamed or renumbered. The rule itself doesn't change. It's right when the rule's ref is fixed and missing when it isn't.

A trial that stopped early is scored on what it wrote.

## The fix-or-explain list

Each report ends with a list of every failure the scores found: every false fact, wrong ref, merged rule, missed unit, wrong or missing event, and every ask. Each entry gets either a fix, with an issue or PR, or a reason it stays as it is. The fixes ship in 0.3.0. There's no pass mark.

## ADR 0010's eval

The settled block labels are the data for ADR 0010.

- **Baseline:** every block in a `decision`, `amendment` or `clarification` unit is a fact.
- **Bar:** a heuristic for `fact` passes when it has higher precision than the baseline and recall of at least 90%, on the held-out repos.
- **Tuning set:** Archeion, isoloop and the 2 outside repos that aren't held out.
- **Held-out pair:** the 2 outside repos ranked first by [seed rank](#the-seed), with the repo's `owner/name` as the key. Their settled labels stay uncommitted in `.trials/` and unopened while the heuristic is built. The test runs once, and its result is published whatever it shows.

**The order.**

1. The settled files of the held-out pair are hashed before tuning starts. Scripts that touch them print counts only.
2. The heuristic is tuned on the tuning set and tested on the settled labels' blocks, not on `triage`'s.
3. Before the test, the heuristic, the evaluation script and a pre-registration are frozen by hash. The pre-registration names the bar, a 4-rule core reported beside the full heuristic, and a shipping gate on top of the bar: on both held-out repos the full heuristic removes at least 25% of non-facts and loses at most 3% of facts.
4. The test runs once. After it the held-out pair is spent: any later change to the rules needs repos it hasn't seen.
5. ADR 0010 is written from the result before the held-out repos' trial reports are.

ADR 0010 gives the result, the gate's margin, and the two counts from the held-out pair that were seen before the test. Neither showed which blocks are facts.

If the heuristic passes, `triage` marks fact blocks as a hint for the skill. Nothing in `check` fails on it. If it doesn't pass, ADR 0010 records the decision and the numbers only. It passed, and the hint code is built after the re-run, so the re-run measures the 0.3.0 fixes without it.

## The seed

Every random pick uses one rule, so anyone can repeat it. For each candidate, compute the SHA-256 of the string `archeion-0.3.0:<purpose>:<key>`, as lowercase hex. Sort the candidates by that hash, lowest first, and take as many as needed.

| Purpose | Candidates | Key |
| --- | --- | --- |
| `adrs:<owner>/<name>` | ADRs not yet picked in that repo | the ADR's path |
| `rules:<owner>/<name>` | rules citing the 8 labelled ADRs | the rule id |
| `holdout` | the 4 outside repos | `owner/name` |
| `spot:<owner>/<name>` | blocks A and B agreed on, facts and non-facts apart | `<path>:<line>` |
| `fifth` | the 2 candidates the scout kept back, ev-node and PodOS | `owner/name` |

For example, the hash for the repo `i-dot-ai/consult` in the held-out draw is:

```sh
printf '%s' 'archeion-0.3.0:holdout:i-dot-ai/consult' | sha256sum
```

## Baseline and re-run

- **Baseline:** every trial runs on exactly `@sabbz/archeion@0.2.0`, even after 0.2.1 is out. The two bugs 0.2.1 fixes still count as baseline findings, marked "fixed in 0.2.1".
- **Re-run:** after the fixes, every trial runs again on exactly `@sabbz/archeion@0.3.0-next.0`, installed from npm's `next` tag. It uses the same start commits, the same replayed commits and the same settled labels. The truth sample is drawn again by the same rule, since rule ids can differ. Each report gives both scores side by side.

**The re-run also:**

- runs the fifth repo, PodOS, on both versions, scored like the others. The fixes never saw it;
- runs the reader of both versions over [ADR 0009](../adr/0009-reading-adrs.md)'s 79-ADR check corpus, which no trial repo is in. That costs nothing, since `triage` needs no agent;
- runs UPLC-CAPE twice on `0.3.0-next.0`, to measure how much one agent's scores move between runs. At 40 rules a repo, a few rules either way can be sampling noise;
- reports rule counts and agent cost beside the scores, since more facts per ADR means more rules;
- keeps what 0.2.1 fixed apart from what 0.3.0 fixed. The baseline reports `check` and reader recall on 0.2.1 as well, so a change already in 0.2.1 isn't credited to 0.3.0;
- marks kuma's coverage change as confounded. Its baseline `init` agent chose Sonnet for all 12 of its subagents.

**Deleted ADRs in the re-run.** From 0.3.0, a rule may keep its ref to a deleted ADR when it has a closing event: `withdrawn`, `superseded` or `removed`. Such a ref counts as right, and the step's event as `withdrawn`, not as a missing ref update. 0.3.0's `check` also fails when a past event is rewritten. A step that fails on it is recorded like any other `check` failure, and the replay goes on.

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

Each repo's work is a set of background agents: the trial agent per step, 2 labellers, the settler, and the scoring script with its checkers. At most 2 repos run at a time, each in its own subfolder, `.trials/<owner>-<name>/`. The order is consult and UPLC-CAPE first, then celestia-app and kuma, then PodOS.

## Changes since 2026-12-05

Made while the baseline ran, each decided with the maintainer before it was used. Dated 2026-12-07.

- Settling covers only the rows the scores use. Disagreements on `why`, `multi` or `checkable` alone stay unsettled and are counted.
- A unit rule and a fact rule, written from the tuning repos and frozen by hash, settle what a script can before anyone else does.
- One isolated outside agent, Gemini 4 Neon, settled the rest and ran the spot checks, in place of the maintainer. Its prompt was fixed and it saw both votes without labeller names.
- The spot check is up to 20 agreed blocks per repo. A wrong agreed label is corrected, and the count published.
- The ceiling is each labeller's precision and recall against the settled labels, per repo.
- A table is one block. A block is a fact when stating what the repo does is its main job. Uncommitted plans aren't facts.
- Worked examples: ADR 0002 lines 14–16 explained as a numbered item with a bold lead, and two added, ADR 0008 line 274 and ADR 0002 line 160.
- The trial agent may not edit ADR files. The harness reverts any edit and records it.
- The launch is stated: isolated `claude -p`, project settings only, offline npm, edits accepted, slash commands on, $25 a step.
- `.gitignore` conflicts in the replay merge with `merge=union`, recorded as findings.
- Synthetic edits take the repo's own edit form and become the pinned head.
- The held-out labels were hashed before tuning, the heuristic frozen and pre-registered before its one test, and ADR 0010 written before the held-out reports. The pair is now spent.
- Mechanical metrics are scripted, judged ones go to isolated Opus checkers, and repos are never pooled.
- Coverage is judged yes, partly or no. The ref-proxy count is a separate line. Ref right is also given counting the parent section.
- Update events gain `withdrawn` and the ref update, for deleted and renumbered ADRs.
- The truth sample is all citing rules when fewer than 40.
- A fifth repo, pod-os/PodOS, drawn by seed, is labelled and run on both versions, with one synthetic edit.
- The re-run adds the 79-ADR corpus, a "contained in a reader unit" recall count, a second UPLC-CAPE run, rule counts and cost, 0.2.1 effects kept apart, kuma's confound, and the scoring of refs to deleted ADRs.
