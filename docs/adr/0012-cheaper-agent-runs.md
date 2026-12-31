# ADR 0012: Cheaper agent runs

- **Status:** Accepted 2026-12-14 (#121); amended 2026-12-14 (#123); amended 2026-12-15 (#128); amended 2026-12-16 (#132, proposed); amended 2026-12-16 (#134, proposed); amended 2026-12-16 (#135, proposed); amended 2026-12-17 (#141, proposed); amended 2026-12-18 (#142, proposed); amended 2026-12-23 (#147, proposed)
- **Date:** 2026-12-14

## Context

The CLI spends no tokens: it calls local `git` and nothing else. Every token goes to the coding agent that follows `skill/SKILL.md`. That happens once per repo for `/archeion init`, and once per ADR change for `/archeion update`. Finishing `migrate`'s to-do also runs on the agent, and was not measured. The [roadmap](../roadmap.md) gave 0.5.0 one job: measure where those tokens go, then cut them, with the target set after measuring. Its row now names the cuts decided here.

The measurement read the transcripts of the 0.3.0 trials, with no new paid runs. They hold 6 `init` runs and 63 update steps on five outside repos ([the trial method](../trials/method.md)). Its counts, per run:

| | `init` (6 runs) | update (63 steps) |
| --- | --- | --- |
| Output tokens, thinking included | about 157k | about 11k |
| Cache reads | about 12.8M tokens | about 706k tokens |
| Tool calls | about 180 | about 16 |

What it found:

- **`init` grows with the number and length of the ADRs.** Counting input, output, cache reads and cache writes, one `init` used as many tokens as 4.3 (PodOS) to 44 (kuma) median updates of the same repo. Counting output tokens alone, it was 4.8 to 37. Its extraction subagents wrote most of its output in the two largest repos: in kuma, 387k output tokens against 30k in the main agent; in celestia-app, 213k against 21k.
- **`init` writes 1.8 to 3.3 times the registry it leaves**, counting all its output tokens against the finished rule JSON. Thinking is 20% to 43% of that output.
  - Two identical runs on the same repo wrote 56,620 and 115,083 output tokens. About 48k of the difference was one run writing one 64 KB script three times: the harness refused the first two writes.
  - The harness is the program that runs the agent: its prompt, tools and cache.
- **`init` reads code to check facts** (skill step 3). Across the six runs that is 371 narrow reads (182,556 result tokens) and 75 whole-file reads (94,329), plus about 34k tokens of `git` history.
- **Each update starts cold.**
  - Its first call holds 20k to 29k tokens: the harness's prompt and tools, and the skill, which is 25,718 bytes.
  - The skill is the only part of that fixed context Archeion controls.
  - How long the harness keeps that context in its cache is the harness's choice, not ours.
- **Updates dig out what the CLI could give them.**
  - The 63 steps made 357 script calls.
  - `triage --json` names each changed unit, its kind and the ids of the rules that cite it. It doesn't give the unit's text before and after, or those rules' statements and events.
  - The agent rebuilds both from `git` and the registry JSON, and every later call reads that result again.
- **Two `git` costs stay as they are.**
  - Looking for `built` events in the PR history is 2% to 17% of an update's `git` tokens, depending on how a call that mixes reads is counted. By history lines it is 2% to 3%. By calls that do nothing else it is 4% to 8%. Counting calls that mix it with other reads, it is 14% to 17%.
  - Reading the code of an incoming commit is 35% to 43% of an update's `git` tokens (43% of plain `git` calls), and nothing here changes that.
- **`triage --json` is large.** Its median is 133,821 characters a step, and 766,656 at kuma's largest.
  - A simulation from the 63 stored outputs measured a shape close to decision 3's: the changed ADRs' changed units with their text, and the rules citing them, each rule once. Its median is 12,940 characters.
  - It goes over 30,000 characters in 13 of the 63 steps. It is largest at kuma's step 15, which changed 40 ADRs: 174,471 characters.
  - In one step, consult's step 5, it is larger than the full output: 149,030 characters against 100,652.
- **Appending events is cheap already:** 14 of 1,021 update tool calls were edits.

The plan was grilled on 2026-12-14 (questions 179 to 190), and the maintainer accepted every answer. The target's values are set from the first run of the `main` side in decision 8 (questions 189 and 191).

## Decision

### 1. What is counted

A cut gets a numeric target only where counting is exact:

- the size of `SKILL.md`, the part of an update's fixed context that is ours;
- the size of `triage --changed` output;
- the result tokens an update no longer spends digging out units' text and the rules that cite them;
- tool calls per step.

Each run's total tokens are reported beside these, with their spread, and not as the target: one repeated `init` wrote twice the output tokens of its twin. A cut that changes what the agent writes needs quality scores against the 0.3.0 labels as well as counts. The target's values are set from decision 8's first `main` run, before any cut is built. Figures are tokens, calls and runs, never money.

Rules: `layout.cost-counts`, `layout.cost-totals`, `layout.cost-quality-scores`, `layout.cost-units`, `layout.cost-baseline`

### 2. Changed units carry their text and their rules

In `archeion triage --json`, each changed unit carries its text at the base and now. It also carries, as now, the ids on its `Rules:` line and of the rules whose events cite it.

The rules those ids name are listed once per run, in a top-level list. Each has its id, statement and status, and each event's type, date and ref, without `why` or `prev`. The update reads what changed and what it touches from one output, with no `git show` and no script over the registry. No new command is added.

Rules: `cmd.triage-unit-text`, `cmd.triage-citing-rules`
Rules: (bears on) `cmd.triage`

### 3. `triage --changed`

`archeion triage --changed` prints, for each ADR changed since the base, only three things: its changed units, its changes outside the units and its `unparsed` blocks. A changed unit lists its own mismatches, and only when its ADR is counted. The mismatches of unchanged units come from `archeion check`.

With no base it prints only the note that says so. The flag works with and without `--json`. `/archeion update` starts from `triage --json --changed`. `/archeion init` keeps the full output, since it reads every ADR.

Rules: `cmd.triage-changed`, `cmd.triage-changed-mismatches`, `cmd.triage-changed-no-base`
Rules: (bears on) `cmd.skill-triage`

### 4. One JSON version for all of it

Decisions 2, 3 and 5 change the shape of `triage --json` once, and its `version` goes from 1 to 2 in one release. `src/cli.ts`, `docs/cli.md` and this ADR's amendment of ADR 0009 decision 6 move with it.

`docs/cli.md` lists `--changed` among `triage`'s flags, which the deprecation rule covers ([ADR 0011](0011-format-versions-spec-migrate.md#9-cli-deprecations)). It says the flag's JSON is not covered, just as `triage --json` already isn't. When this ships, `cmd.triage`, `cmd.triage-json` and `cmd.skill-triage` are amended to match.

Rules: (bears on) `cmd.triage-json`, `cmd.cli-surface`

### 5. Stop early when nothing changed

`/archeion update` stops early when the JSON's `base` is set and one of two things holds:

- no ADR changed since the base;
- every change, in the units and outside them, is `cosmetic`, no Status changed and no acceptance line changed.

When it stops, it runs `archeion check --record` and commits `state.json` only.

So a change outside the units that is `reworded` or `changed`, or a section added or removed, blocks the stop. A Consequences section can hold a fact the reader didn't count as a unit. When `check --record` fails, there is something to do, and the update runs as before. So does an update with no base.

"A Status changed" means any change to it, not a list of words. So a Proposed ADR becoming Accepted is not an early stop. That is stricter than [ADR 0009](0009-reading-adrs.md#clarified-2026-12-02-what-the-fixture-settled), where both changes are cosmetic. Whether a rule's status or events follow from an acceptance is the agent's judgement. So the JSON marks a cosmetic unit change that touches an acceptance line. It also carries the test's verdict as one field, so the skill reads the verdict rather than repeating the test.

Rules: `cmd.update-early-stop`, `cmd.update-early-stop-fallback`, `cmd.triage-early-stop-verdict`, `cmd.triage-acceptance-mark`

### 6. `triage` says when there is nothing to do

`archeion triage`'s text output says there is nothing for an agent to do when decision 5's test holds and `archeion check` passes. A person or a CI job can then skip starting an agent at all.

CI may rely on that line (question 192). It opens with the fixed text `nothing for an agent to do: run archeion check --record`, as the format notice opens with `format <n>: run archeion migrate`. `docs/cli.md` lists the text beside the format notice, so the deprecation rule covers it: it keeps working for one minor and prints a warning before it changes. What follows it on the line may change. `cmd.cli-surface` is amended to match when this ships.

Rules: `cmd.triage-nothing-to-do`
Rules: (bears on) `cmd.cli-surface`

### 7. Updates in the session that edited the ADR

The skill's description, still one line, invites an agent that edits an ADR in a repo with an Archeion registry to bring the rules up to date in the same session and the same PR. Its context already holds the ADR, and `check` asks that PR for the rule changes anyway. The update steps get wording for that case. `/archeion update` stays the catch-up for edits made by hand or in another session.

Rules: `cmd.update-in-session`
Rules: (bears on) `cmd.update`

### 8. How the cuts are measured

The cuts are measured with paid update replays and no fresh `init`, on the registries the 0.3.0 trials left. The replays are:

- every step of consult (7), PodOS (15) and UPLC-CAPE's second re-run (8);
- kuma's step 15, which changed 40 ADRs.

That is 31 steps a side.

The `main` side runs twice (question 191), so there are 93 replayed steps in all:

- **The first `main` run is now,** before any cut is built, and the target's values are set from it.
- **The second `main` run** is on the same day as the cuts branch, and the comparison uses that one.
- **The two `main` runs** also give each step's spread from one run to the next.

- **The two sides** are two packed builds: `main` before the first cut, and the branch with the cuts. The second `main` run and the cuts run are on the same harness and model, on the same day. Every run is labelled by commit, and both `main` runs use the same `main` commit.
- **True pairs:** every step starts from the stored state before it, on both sides, not from the side's own previous step.
- **The start states** are migrated once, outside the measured runs, then committed and recorded with `check --record`. Every run starts from that same commit. The fixes are recorded as departures from the stored states. The setup:
  - rebuilds the README where `migrate` asks for it;
  - closes the rules `migrate` closes: 51 at the start of kuma's step 15, and 1 to 3 at the start of each of UPLC-CAPE's steps 4 to 8;
  - fixes kuma's 3 `event.repeated-close` to-dos.
- **What each step reports:** decision 1's counts, its total tokens and its failed tool calls.
- **Before the runs,** the harness's permission settings are checked, so a refused call isn't counted as the cut's failure.

Rules: (bears on) `layout.cost-counts`

### 9. The skill stays one file

`SKILL.md` stays one file and is trimmed of repetition. In the `init`, `migrate` and parallel sections, only true duplicates are removed, since no `init` run will score those sections.

Rules: (bears on) `cmd.skill-one-file`

### Amended 2026-12-14: the target's values, and how the runs are made and scored

Accepted 2026-12-14 (#123).

**The decided `--changed` shape, measured.** On the 63 stored outputs, decision 3's shape has a median of 8,741 characters. It goes over 30,000 characters in 10 steps, where the simulated shape did in 13. It is largest at kuma's step 15, at 144,071 characters. At consult's step 5 it is still larger than the full output: 136,469 characters against 100,652. Three of the 10 steps are among the 31 replayed.

**What the first `main` run showed.** Step by step, the `--changed` output is smaller than what the agent dug out in 25 of the 31 steps. The median difference per step, in result tokens, is −1,904 at PodOS (of 2,684 dug out), −7,965 at UPLC-CAPE (of 9,922), +210 at consult and +24,580 at kuma's step 15.

**The values** (questions 189 and 194), each per repo, against the second `main` run:

- `SKILL.md` ends at 25,718 bytes or fewer, its size before the cuts, with the new text included. It holds 894 bytes of strict duplicates and 721 of overlap, and 0.5.0 adds at least 1,030 bytes, so the skill does not get smaller and the fixed context stays where it is.
- Tokens dug out plus `--changed` output tokens, per step: the median falls by at least 30% at PodOS and at UPLC-CAPE, and by more than the spread between the two `main` runs. consult and kuma are reported with no target.
- Tool calls: the median falls by at least 2 calls a step at consult, PodOS and UPLC-CAPE, and by more than the spread.
- The built `--changed` output is within 5% of the measured size at each step.
- Right, wrong, extra and missing each move by no more than the spread between the two `main` runs. kuma is one step and is reported only.

The fixed parts of these values are set now. The spread is known only once the second `main` run is made.

**Scoring** (question 193):

- The second `main` run and the cuts run are scored by the trial method's isolated checker, which is not told which side it reads. That is one checker run per repo and side, 8 agent runs beside the 93 replayed steps.
- The first `main` run was scored by hand, carrying the 0.3.0 checker's verdicts. It is used for the values above and for the spread.
- For the spread only, the second `main` run is also scored by hand in the same way, so that both `main` runs are scored alike.
- The counts are the trial method's: right, wrong, extra and missing, by event. A count by expected outcome is reported beside them.
- An expected outcome whose rules the setup had already closed is counted apart, not as missing: 26 at kuma's step 15 and 1 at UPLC-CAPE's step 4. A script applies this after the checker, on every side.

**How the first `main` run departed from decision 8 and the trial method:**

- each step ran in a fresh clone of its start commit;
- the permission settings let the agent read its own temp folder and the folder where the harness moves large tool output, which the 0.3.0 trials refused;
- the harness was build 2.1.346, where the 0.3.0-next.0 trials ran on 2.1.337;
- update events were scored by hand, as above.

**The later runs** use the same start commits and settings. The harness is held at build 2.1.346 by launching a stored copy, since turning its updates off did not hold it. Each side has its own offline package cache, and each step records the hash of the build it ran.

**Beside the target.** Against the 0.3.0-next.0 trial run of the same 31 steps, the first `main` run used 20.4M tokens against 22.4M and made 446 tool calls against 480. By expected outcome it matched 324 against 371 and missed 74 against 32, with one run on each side and one side scored by hand. At kuma's step 15 it wrote no `amended` events where the earlier run wrote 25: the changes sat in front matter, outside every unit, and the skill does not say which ref an event takes there. That is left as it is until the cuts are measured.

Rules: (bears on) `layout.cost-counts`, `layout.cost-baseline`, `layout.cost-quality-scores`, `cmd.triage-changed`, `cmd.skill-one-file`

### Amended 2026-12-15: what the build changed

Accepted 2026-12-16 (#128). #122 built decisions 2 to 6, #124 decision 7's wording, #125 the answer to question 196, #126 the answer to question 198 and #127 the answer to question 197. This amendment records where they depart from the decisions' text, the answers to questions 195 to 198, the size of the built output and its known limits.

**Where #122, #124, #125 and #126 depart from decisions 2 to 7, or settle what they left open:**

- **The unit text is on the change.** A unit's text at the base and its text now sit on its change, as `changes.units[].textAtBase` and `textNow`, and are `null` on a side the unit isn't on. They are not on the unit objects in `units`. A change holds both sides, so a removed unit's text has a place. The unit objects carry the ids on the unit's `Rules:` line and the ids of the rules that cite it, as decision 2 says.
- **Acceptance lines outside the units are marked too.** A `cosmetic` change outside the units that touches an acceptance line carries the same mark as one in a unit, and it blocks the early stop. Decision 5's test says "no acceptance line changed" and doesn't limit it to the units.
- **With no base, `--changed` keeps its notes and its shape.** Decision 3 says it prints only the note that says there is no base. It prints every note, the format notice included. Its JSON keeps the envelope, with `earlyStop` false and `rules` and `adrs` empty.
- **An ADR added or removed blocks the early stop.** Decision 5's test reads the changes. When an ADR is new or gone, only its Status and its date are compared, not its other parts outside the units. A unit added or removed, or any Status change, already blocks the stop. So only an ADR with no units and no Status, added or removed, would pass the test, with no change listed or a `cosmetic` date change.
- **An ADR that changed with no change listed blocks the early stop** (question 196). The reader doesn't list an edit to a front-matter key other than the status and the date, or blank lines added at the start or end of a part outside the units. The test would hold on an empty list, so such an ADR blocks the stop. A spacing change inside a unit is listed, as `cosmetic`. At kuma's step 15, 22 of the 28 changed ADRs read this way: their only edit was a front-matter `outdated` key. In 20 of them the ADR had no front matter at the base and gained one that holds only that key.
- **A front-matter edit blocks the early stop** (question 198). In the front matter the reader compares only the status and the date. So an ADR with another front-matter key changed and a listed change that is only `cosmetic` would pass the test: the list is not empty, and everything on it is `cosmetic`. The verdict therefore compares each changed ADR's front-matter text at the base and now, and blocks the stop when it differs. It leaves out the status line, since any Status change already blocks the stop under decision 5, and the date lines, whose change the reader already lists as `cosmetic`. Front matter added or removed counts as a difference, even when it holds only a status or a date: an ADR that gains front matter with only `date:` blocks the stop.
- **The `rules` list reads the working tree.** Its statements and events come from the registry as it is in the working tree, as the ADRs' text is. An update in the session that edited the ADR (decision 7) keeps its rule edits there, not yet committed.

**The early stop opens one PR** (question 195). Stopping early, `/archeion update` runs `archeion check --record`, commits only `state.json` and opens one PR, as the full update does, so the record also lands where the default branch is protected.

**The built output, measured.** On the 63 stored steps, the built `--changed` JSON is 1.001 to 1.027 times the decided shape's size at each step, within the 5% the amendment above set. Its median is 8,779 characters, against 8,741 for the decided shape. It goes over 30,000 characters in 10 of the 63 steps, the same 10 as the decided shape. None of the 63 stops early. With #127, `SKILL.md` is 25,680 bytes, within the 25,718 the amendment above set.

**Known limits:**

- **An ADR can be listed as changed with nothing under it.** When the reader lists none of an ADR's edits, `--changed` still lists the ADR, with no units and no changes. The skill says to read what changed from the output, so the agent may not look at the file. These are the 22 ADRs at kuma's step 15 named above.
- **Blank lines at the edges of a part outside the units go uncompared.** The reader trims each part outside the units, so blank lines added or removed at its start or end aren't listed. Beside a listed change that is only `cosmetic`, they don't block the early stop. Alone, they leave the list empty, which blocks it (question 196).
- **A nested `date:` line in front matter reads as the date.** The reader takes any front-matter line that starts with `date:`, indented or after a list marker, as the ADR's date, and the front-matter comparison leaves it out with the date lines. A change to such a line, under another key or in a list, is listed as a `cosmetic` date change, and alone or beside other cosmetic changes it doesn't block the early stop. None of the stored trial repos has such a line.
- **A format notice doesn't suppress the nothing-to-do line.** On a registry in the format before, `triage` prints the line, and the notice `format <n>: run archeion migrate` follows on the next line. A CI job that looks only for the fixed text would skip the agent while a migrate is due.
- **Under `--base`, the stop names plain `check --record`.** `triage --base <rev>` sets `base`, so the verdict can hold, and both the skill's early stop and the nothing-to-do line say `archeion check --record` with no `--base`. That run pairs against `state.json`, not `<rev>`, or skips pairing when `state.json` has no commit. When it fails, the update runs in full (decision 5).

**The in-session update asks, then commits the edit.** Decision 7 says the update steps get wording for the session that edited the ADR, and not what it is. #124 added one paragraph before step 1, and #127 made it ask first (question 197). The agent asks once; with a yes it commits the edit on a branch, runs the steps there, and puts everything in the PR with the edit, never a second one. Without a yes it leaves it, and `/archeion update` catches up. The edit has to be committed: `triage` reads the working tree, but `check --record` records `HEAD` and pairs only committed changes, so an early stop on an uncommitted edit would record the commit before it.

Rules: `cmd.triage-unit-text`, `cmd.triage-acceptance-mark`, `cmd.triage-changed-no-base`, `cmd.update-early-stop`
Rules: (bears on) `cmd.triage-early-stop-verdict`, `cmd.triage-citing-rules`, `cmd.triage-nothing-to-do`, `cmd.update-in-session`

### Amended 2026-12-16: the update work list

Proposed 2026-12-16, waiting for review. The cuts that #122 to #126 built were measured in the paid replays and missed the values of the 2026-12-14 amendment. The maintainer then held 0.5.0 for a work list, and the 0.5.0 grill settled its design (questions 199 to 232; question 204 is parked for a later format grill, and question 208 waits for the runs). This amendment records the cuts' results, that design, the check of its size made before any code, and how the work list will be measured. Nothing in it is built yet. A later amendment records the work-list runs and where the build departs from this text.

**The cuts, measured** (decision 8's runs; per repo, the median step against the second `main` run):

- `SKILL.md` is 25,634 bytes, within 25,718: met.
- The built `--changed` output is within 5% of the decided shape at all 63 stored steps: met.
- Tokens dug out plus `--changed` output tokens rose by 23.8% at PodOS and by 45.9% at UPLC-CAPE, where a fall of at least 30% was the target. They rose by 28.4% at consult and fell by 43.1% at kuma's step 15, both reported only. The tokens dug out alone fell at consult (−46.8%) and kuma (−68.6%), moved by less than the spread at PodOS (−13.3%), and rose at UPLC-CAPE (+15.6%).
- Tool calls moved by −1 at consult, −1 at PodOS and +0.5 at UPLC-CAPE, where a fall of at least 2 was the target.
- Right, wrong, extra and missing stayed within the spread at consult. At PodOS and UPLC-CAPE some moved by more than the spread, in both directions: at PodOS, 3 more right, 1 more wrong and 5 fewer missing; at UPLC-CAPE, 7 more right, 4 more wrong, 8 more extra and 3 fewer missing. At kuma's step 15, reported only, there were 27 fewer right and 27 more wrong.
- Over the 31 steps, the cuts run used 14,607,620 tokens against 15,494,821, and made 345 tool calls against 358.

**Why the agent still digs.** After reading `--changed`, the cuts side made 178 calls and dug about 212k tokens. 82 of those calls, about 144k tokens, went on what `--changed` leaves out, and other registry rules alone took 37 calls and about 84k tokens. In 19 of the 31 steps the `rules` list was empty. 79 rules were changed without `--changed` listing them:

- 29 cite another unit of the same ADR;
- 35 cite a heading of the same ADR that is not a unit, 30 of them headings of ADRs deleted at consult's step 5 and kuma's step 15;
- 8 belong to ADRs whose only change was the status;
- 7 cite only other ADRs.

The two `main` runs, the same version on two days, also chose differently: how deep they checked the code in 25 of the 31 steps, the ids of new rules in 21, and how much of `triage` they printed in 18.

**The decision.** On 2026-12-15 the maintainer put the work list in 0.5.0, not a later minor: "We'll do it now in 0.5.0 nobody is using it so we better get out with some stable version". The CLI gives `/archeion update` a deterministic list of what to do, and fixed rules replace the choices the agent made freely. The work list is in 0.5.0's scope. What 0.5.0 ships (question 208), and so whether this overrides question 200's release split, stays open until the work list is measured.

**The work list** (questions 212, 215, 219, 226, 228 and 229). `triage --json --changed` gains a `work` list, still in JSON version 2. Version 2 has not shipped, so there is no version 3 and no deprecation warning. `work` has an item for each changed ADR, each changed unit, each change outside the units, each front-matter change and each ref to repoint. The items point into `adrs`, `rules`, `candidates`, `commits` and `conventions`, which are listed once. The full `triage --json` that `init` reads is unchanged.

- **Scope follows what happened to the ADR** (question 215). For an ADR removed, renumbered or with its Status changed, `rules` holds every rule citing any heading of it, in full, since each needs an event or a repoint. For a changed ADR, `rules` holds the rules citing its changed units, as built, and `candidates` holds its other citing rules with id, statement and status only. For an added ADR, the item names the ADRs it names by number, with the concepts holding their rules. This scope covers 72 of the 79 unlisted rules, measured. Each full rule also carries `target`, `related` and `supersededBy` when it has them.
- **A line diff in place of both texts** (question 219). A changed unit's item carries a line diff of its text at the base and now, and the changes in `adrs` carry no text. An added or removed unit's item carries its text. Measured on the replayed steps, the diff saves 42,764 bytes at consult and 39,806 at kuma. The wider scope costs more than that at UPLC-CAPE (41,873 bytes more, net) and kuma (20,795 more), and less at consult (19,807 fewer) and PodOS (958 fewer).
- **Other fields** (question 219): the text of a change outside the units, as a line diff where the part is on both sides; the alternatives of an added ADR or unit; the files git read as renamed; the registry's conventions (each concept's id, prefix, name and description); and the target placeholder, the next minor after the highest tag, by version, on `HEAD`'s history. Code paths stay out: they would be guesses from a statement's words.
- **A front-matter change is an item** with its line diff (question 226). At kuma's step 15, 22 ADRs were listed with nothing under them, since only their front matter changed.
- **The commits since the base** (question 228). `commits` lists each commit since the base that changed a listed ADR file, with its date, its subject, the PR its subject names as `(#N)` and the files it touched, from local `git` only. Items name their commits by short sha. This reverses question 182 (d) and the alternative below, "`built` candidates in `triage`". The figure given there still holds. What changed is that the cuts side wrote 93 new `built` events, and question 225's bound needs each commit's files.
- **A suggested event per kind** (question 220): `amended` for a `changed` unit; `clarified`, or none, for a `reworded` one; for a removed unit or a deleted ADR, `withdrawn` or `superseded`. Items for changes outside the units and for front matter carry no suggestion. Items for an added unit or ADR carry none either: no answer names one, a new rule starts with `decided`, and the events the cuts side wrote on existing rules citing an added unit were spread over four types. A `cosmetic` change needs no event. A rule closed by a Status change, the third case question 220 names as "closed", gets its suggestion from no item: a Status change is a change outside the units, and those carry none. The skill already closes the rules a closing Status decided, and the `supersededBy` test above chooses between `withdrawn` and `superseded`. The agent may depart from a suggestion and says why in the PR body. `superseded` needs the replacing rule, existing or added in the same update, as `supersededBy`; otherwise the rule is `withdrawn`. Across the two `main` runs the same rule got a different event type in 6 steps, 9 rules, and 5 of those 9 were `withdrawn` against `superseded`.
- **Ranked candidate concepts** (question 223) on the item for an added or changed ADR or unit, from the concepts that hold the rules citing the ADR or, for an added ADR, the rules of the ADRs it names. The agent picks one, or says why none fits. On the cuts side, a fixed pick of the top concept would have matched 57 of 164 new rules, so the CLI doesn't pick.
- **The ref to cite for a change outside the units** (question 199): the ref of the rule's `decided` event, given for each rule citing the ADR.
- **Repoint items** (questions 229, 231 and 232). An event whose bare-number ADR ref meant a file that git reads as renamed to another number, whether or not another file has taken the old number, or as deleted with its number taken by another file, is an item: the rule, the event, the ref and its new ref. For a renamed file the new ref is that file's. For a file git reads as deleted, it is `adr/<deleted file name>#anchor`, and the item says the file reads as deleted. The agent then repoints the ref, when the ADR moved and git missed the rename, or writes the file-name ref and closes the rule when its decision is gone. Closing alone doesn't pass `check`, which fails with `ref.adr-number-reused` until the ref names the file. This narrows question 229 (a)'s "repoint or close", following [ADR 0003's amendment of 2026-12-16](0003-the-registry-format.md#amended-2026-12-16-a-bare-adr-number-after-a-renumber) (#131). A deleted file whose number is left empty gets no repoint item: the deleted ADR's item covers it, and its bare ref still resolves through history (question 232). Repoint items carry no suggested event; the closing suggestion stays on the deleted ADR's item. In that amendment, "the same as at the base" means the ref string itself (question 213): a reworded `why` or `prev` is not an edit, so its ref still resolves at the base. They are one more field for the size check below to measure: 119 at consult's step 5, 89 refs that pointed at the wrong ADR in silence and 30 that failed.
- **One item a line** (question 230). `triage --json --changed` prints its top-level keys one a line, and each element of `rules`, `candidates`, `adrs` and `work`, and each `commits` entry, on a line of its own with no indentation. The full `triage --json` keeps its two-space indentation. No test, document, rule or ADR fixed the two-space printing of `--changed`, and `docs/cli.md` lists the JSON as not covered by the deprecation rule.

**What the update does with it** (questions 202, 218, 222, 224 and 225):

- **It walks `work` in order** and reads beyond an item only: an added ADR's file; another ADR the item names; the full record of a candidate rule; and the code, as question 225 bounds it. The changed ADR's own file is not on that list, and the skill's "Read each changed unit in full" goes. A rule outside scope that the agent thinks touched becomes an open point in the PR body, not a search.
- **Each item gets rules or events, or a line in the PR body.** The PR body also names each alternative not made a `rejected` rule (question 202), each likely-fact block of an added unit with no rule (question 222), and why, when the agent takes none of an item's concepts or another event than its suggestion. The test for writing a rejected rule stays as it is.
- **Code checks are bounded by the item** (question 225). There is no code check for `reworded`, `cosmetic`, front-matter or status changes, removed units or deleted ADRs. For `changed` and `added` items the agent reads only the files the item's commits touched, plus one search for each value the item names, and reports a fact with no match as not verifiable. This narrows the skill's "a fact must be true today" for `update`; `init`'s check against the code stays as it is (question 181). No rule in the registry stated the update's check, so a new rule records the bound, and is not an `amended` event on an existing one.
- **`triage` is printed once** (question 224), and not printed again or reshaped by a script.
- **Rule ids stay the agent's choice** (question 221): no rule fixes them, so new rules will seldom match across runs.

**The size check, made on a prototype** (questions 212 and 230). Question 212 set two checks before any code: the rewritten update section must keep `SKILL.md` within 25,718 bytes, and the `work` shape must leave no more than 10 of the 63 stored trial steps over 30,000 characters. Every figure here is measured on a prototype of the `work` list, a script run on the 63 stored steps, not on built CLI output. Its two-space and no-indentation writers matched the CLI's printing to the character on all 63 outputs as built; one item a line is a formula for what the CLI would print, not built code. The prototype also put `decided` on added items, so its figures are slightly high. No agent run was made.

| Shape, on the 63 stored steps | Steps over 30,000 characters |
| --- | --- |
| As built, for comparison | 10 |
| (a) and (a′), every field on every item, as answered | 33 each |
| (a), the layout calls below | 17 |
| (a′), the layout calls below | 15 |
| (a) and (a′), the layout calls and one item a line | 9 each |

- **Shape (a)**, the `work` list beside the per-ADR changes, passes both checks printed one item a line, so it stays, and #122's per-ADR shape stands. Printed this way, (a) sums to 1,350,064 characters, against 1,813,121 with two-space indentation.
- **Measured and not taken:**
  - **Question 219 (b),** a diff that replaces only the text at the base: 35 steps over for (a) and 34 for (a′), as answered, against 33 for (a).
  - **Shape (a′),** items only, with the per-ADR shape dropped: smaller at every step, by 88,211 characters (4.9%) in all (two-space; 34,253 one item a line) and 2 steps fewer over on the layout calls. Question 212 takes it only when a check fails, and both pass.
  - **Narrowed conventions,** each concept's id and prefix only: 88,721 characters fewer over the 63 steps, and 15 steps over for (a) and 14 for (a′) on the layout calls. Not taken, since it changes question 219's fields and question 218's read list.
- **The skill:** a drafted update section, spliced into `SKILL.md` as it was at #128, gives 25,714 of 25,718 bytes. That is a draft, not the shipped file, and it still says "repoint or close" for a deleted file. The skill PR carries question 231's wording (repoint if the ADR moved; otherwise write the item's new ref and close the rule). If that doesn't fit the cap, it returns to the maintainer.
- **Line lengths grow.** Across the 63 steps, shape (a) printed one item a line has 120 lines over 2,000 characters, against 36 for the same content with two-space indentation, and its longest line is 19,381 characters, against 16,832. The output as built has 56 such lines, the longest 17,035 characters.

**What the 30,000-character limit means, corrected.** The Consequences below say output over the limit "is read in parts". The transcripts show something else. The 27 moved outputs counted there came from the 0.3.0 trial transcripts on 2026-12-14, before the replays; this recount finds 25 in the trials' main sessions and 38 with their subagents, and the difference from 27 was not traced. The main sessions of the trials and the replays hold 31 tool outputs that the harness moved to a file, 6 in the replays and 25 in the 0.3.0 trials, and 13 of them were `triage` output. After a moved `triage` output, the agent's next call ran `triage` again through a script 9 times, tried to read the saved file and was refused by the harness's permissions once, and did something else 3 times. Over all 44 moved outputs, subagents included, the saved file was read at a later call 7 times: 6 reads were refused, all in the trials, and 1 returned the file whole. So output over the limit was mostly run again through a script, not read in parts. Only 2 of the 44 come from the cuts side, the one side whose skill said to read long output in parts, so this shows the habit without that instruction, not that the instruction fails. A script over the JSON doesn't care how long its lines are.

**How the work list is measured** (questions 210, 211 and 217):

- **The runs:** the work-list build runs twice over decision 8's 31 steps, plus a cuts run on UPLC-CAPE's 8 steps on the same day as a control: 70 steps and 8 checker runs. The runs wait for the maintainer's go-ahead.
- **Judged on sums per repo, against the second `main` run.** The judged measures are the tokens dug out plus the work list's output tokens, in both the decided and the like-for-like figures (question 207), and tool calls. A fall counts when both work-list runs beat the larger of 10% and the repo's gap between the two `main` runs. The gap is the larger of the figures with and without the first `main` run's PodOS steps 4 and 5. Total tokens are reported, not judged. The figures against the cuts run are reported too. kuma's step 15 is reported only.
- **Output tokens are reported by repo** beside the judged measures, with their gaps between the two `main` runs.
- **Listed mismatches are reported** (question 225): for each side, the mismatches its updates listed. The stored runs didn't record them, so for those they are taken from the final messages in the session transcripts.
- **Quality fails** only on a worsening larger than both the repo's gap between the two `main` runs and the difference between its hand and checker scores.
- **One verdict per event** (question 211). An event with the same unit, type, ref and text on two sides or in two runs is judged once, and its verdict reused. The stored scoring keys an event by step, rule, type and ref, and keeps no text, so the event's text is added from the registry diff the scoring already reads. If that can't be done for the stored runs, the narrower key is a departure, recorded before the runs are scored.
- **The control:** the UPLC-CAPE cuts run is compared with the stored cuts run on question 210's judged measures, summed, with no checker run. If it misses, `main` is also rerun on the same day, and the work list is judged against that run. Those extra steps go to the maintainer first.
- These replace the median targets of the 2026-12-14 amendment for the work list. Question 194's cap on `SKILL.md` stays.
- **The built output is measured again** on the 63 stored steps, repoint items and file-name refs included, and the result goes in the results amendment. More than 10 steps over returns to the maintainer (question 230). The skill's size is measured again in its PR.

**Where this departs from the answers and from decision 8:**

- **The conventions and the target are listed once at the top.** Question 219 (a) says each item carries them.
- **The commits are listed once at the top,** and items name them by short sha. Question 228 (a) says each item carries them.
- **Question 199's refs sit once on each ADR's item,** as a map from rule to ref, and not on each item for a change outside the units, as the routine call with question 219 said. With the two layout calls above, no field is lost, and the steps over 30,000 characters fall from 33 to 17 for (a) and 15 for (a′).
- **Candidate concepts sit only on items for an added or changed ADR or unit.** Question 223 says each item carries them. A removed unit, a deleted ADR, a front-matter change or a repoint takes no new rule, so it has no concept to choose.
- **Question 224 was accepted as one sentence;** the skill's draft carries three: print `triage` once, read output over the limit in parts, and read a moved file by line ranges, one item a line.
- **Not on the same day.** Decision 8 ran the second `main` run and the cuts run on the same day. The work-list runs are judged against the stored second `main` run of 2026-12-15. The first `main` run was made on 2026-12-14, so the gap between the two `main` runs that each fall must beat already holds a day's drift. The same-day UPLC-CAPE control checks that the cuts still measure as stored.
- **The change to question 193.** An event that holds two stored verdicts, one by hand and one by the checker, is judged once more, and that verdict is used everywhere.
- **Question 212 said #122's tests stand.** That is only partly true: question 219 (a) takes `textAtBase` and `textNow` out of `--changed`, so `src/triage.test.ts` and the field-name test in `src/skill.test.ts` change.

**What this changes in the decisions above.** In `--changed`, decision 2's unit text gives way to the line diff, and decision 3's "only three things" grows by `work` and what its items point to. The median values of the 2026-12-14 amendment give way, for the work list, to the sums above.

**Known limits:**

- **Each stored step has one commit,** so the commit lists measured above are at their smallest.
- **Whether the harness's file read cuts long lines was not checked.** Before the runs, a check confirms that the agent can read the harness's folder of saved output and that a line of about 20,000 characters comes back whole. If either fails, or passes only by changing the permission settings the stored runs had, it goes to the maintainer.
- **The moved-file instruction relies on the harness** letting the agent read its own saved output. Another harness, or a stricter setup, may refuse it, and the skill gives no fallback.
- An added ADR's links are found by number in its text, so a link written as a title is missed.
- Candidate concepts come from the registry, so a repo's first rule in a new area has none.
- The measurements come from one harness and one model family.

Rules: `cmd.triage-changed`, `cmd.triage-citing-rules`, `cmd.triage-unit-text`, `cmd.skill-triage`, `cmd.triage-changed-one-item-a-line`, `cmd.triage-work-commits`, `cmd.triage-work-conventions`, `cmd.triage-work-outside-text`, `cmd.triage-work-candidates`, `cmd.triage-work-rule-fields`, `cmd.triage-work-alternatives`, `cmd.triage-work-named-adrs`, `cmd.triage-work-renames`, `cmd.triage-work-concepts`, `cmd.triage-work-suggested-event`, `cmd.triage-work-cite`, `cmd.triage-work-repoint`, `cmd.update-repoint`, `cmd.update-work-reads`, `cmd.update-work-out-of-scope`, `cmd.update-code-check-bound`, `cmd.update-superseded-needs-successor`, `cmd.update-work-alternatives`, `cmd.update-work-fact-blocks`, `cmd.update-work-departures`, `layout.cost-counts`, `layout.cost-baseline`, `layout.cost-quality-scores`, `layout.cost-judged-once`, `layout.cost-rejudge-two-verdicts`
Rules: (bears on) `cmd.triage`, `cmd.triage-json`, `cmd.update`, `layout.cost-totals`, `fmt.adr-ref-at-base`

### Amended 2026-12-16: what the work-list build changed

Proposed 2026-12-16, waiting for review. #134 built the work list the amendment above designs, with #133's `repoints()` as the source of its repoint items. This amendment records where the build departs from that text or settles what it left open, the size of the built output and its known limits. The amendment above says a later amendment records both the work-list runs and the build's departures, and that the re-measure goes in the results amendment. The departures and the re-measure are recorded here instead, before the runs; the runs' results stay for the results amendment.

**Where #134 departs from the amendment above, or settles what it left open:**

- **Alternatives sit on the ADR's item.** The amendment gives the alternatives of an added ADR or unit. Alternatives sit in an ADR's alternatives sections, not in its units, so an added ADR's item carries all of them, and a changed ADR's item the ones it gained since the base, matched by their text. A unit's item carries none.
- **An added ADR's status is not a Status change.** Scope puts every rule citing an ADR in full when its Status changed, and the reader lists an added ADR's status as a change outside the units. The build applies that test to a changed ADR only. An added ADR's item keeps, in `rules`, the rules its units name or are cited by, as before the work list.
- **A rule with no `decided` event cites its `proposed` one** (question 234). The ref to cite is the rule's `decided` event's; a rule that was only `proposed`, as when a Proposed ADR is accepted, had none. It now gets the ref of its `proposed` event. Built in #135 and measured on the 63 stored steps: still 9 over 30,000 characters, with celestia-app's step 4 at 39,743 characters against 35,955 and the sum at 1,402,125 against 1,393,006.
- **Refs to cite are for changed ADRs only.** An added or removed ADR's status and date are listed as `cosmetic` changes outside the units, so they get `outside` items, but its item carries no `cite`: the rule says "an ADR changed outside its units", and the rules citing an added ADR reach it only through its number or a rename. At consult's step 5 the first build gave a renumbered ADR's added file a `cite` with its old number's refs and an empty `rules`.
- **Each ADR's item points to its scope.** It carries `rules` and `candidates`, the ids of its scope in those two top-level lists, and its `change`. A rule in one ADR's full scope and in another's short form is listed once, in `rules`, and both items point to it there.
- **How an added ADR names another:** by "ADR" and a number (`ADR 7`, `ADR-0007`, `ADR #7`), or by a Markdown link to its file, read through the repo's file patterns. A number on its own is not read as an ADR.
- **How concepts are ranked:** by how many of the rules each concept holds, ties in the registry's concept order. A changed ADR's items rank the concepts of every rule citing it; an added ADR's rank those of the ADRs it names.
- **A renamed ADR's items carry no suggestion** (question 233). The file git reads as renamed is listed as removed, with `renamedTo`; its item and its units suggest nothing, and its repoint items say what to do. The update adds no rules for either file and closes none: the ADR moved, and its repoint items change the refs.
- **A suggested event is one string:** `amended`, `clarified or none`, or `withdrawn or superseded`. A `cosmetic` unit change gets an item, with its diff and no suggestion.
- **Front-matter items are for changed ADRs only.** An added ADR's front matter is in the file the agent reads, and a removed ADR's goes with it. A date change outside the units carries the diff of the date lines.
- **The commits.** One `git log` since the base gives each commit and the files it touched, a rename read as a delete and an add. A merge commit lists no files, so no item names it. The PR is the last `(#N)` in the subject, so "Merge pull request #12" gives none. A short sha has 12 characters. An edit not yet committed has no commit.
- **The target placeholder** is the next minor after the highest tag, by version, on `HEAD`'s history that reads `v<major>.<minor>.<patch>` or `<major>.<minor>.<patch>`; prereleases are left out, and with no such tag it is `0.1.0`.
- **With no base,** `--changed` keeps `candidates`, `commits` and `work` empty, as it keeps `rules` and `adrs`, and still lists `conventions`.
- **A repoint item's new ref names the file** (`adr/<file name>#anchor`), for a renamed file as for a deleted one, as `repoints()` gives it: the renamed file's number may be taken or shared. The item gives the event's index, type and date, and `deleted` as `true` or `false`. It names no commits: the ref is the registry's, not the ADR's, so the rule that each item names its commits holds for the other items only.
- **The line diff is built in,** with no new dependency, in the format the prototype measured: hunks with no context lines, each opening with a unified diff's `@@` line, and no file header lines. It pairs the lines of a longest common subsequence, so on some texts its hunks differ from the prototype's.

**The built output, measured** (question 230). Run from #134 on the 63 stored steps, with no agent run, `triage --json --changed` goes over 30,000 characters in 9 of them, within the limit of 10: kuma's steps 1, 11, 14 and 15, celestia-app's 4 and 9, UPLC-CAPE's 4 in both runs, and consult's 5. The nearest under is kuma's step 10, at 27,900. The prototype had 9 over as well. The output sums to 1,393,006 characters against 1,350,064 on the prototype, median 15,636, and has 119 lines over 2,000 characters, the longest 19,381. Consult's step 5 is 159,401 characters against 150,739 on the prototype. Most of that is the repoint items: with the event's type and date, the `item` key, `deleted` on every item and file-name refs, they carry 14,534 characters more there.

- **Repoint items:** 124. 119 are at consult's step 5, 103 for renamed files and 16 for deleted ones, as the prototype counted. The other 5 are at kuma's step 2: refs to an ADR deleted before the base whose number an added ADR took, which the prototype, reading only the files at the base, didn't count. At kuma's step 2 the ADR was deleted before the base, so no deleted-ADR item carries a closing suggestion for those 5 rules; the stored registry had already withdrawn all 5, so only their refs change.
- **The prototype undercounted celestia-app.** It read an ADR's number only at the start of its file name, and celestia-app names its ADRs `adr-<n>-<name>.md`, so it found no rules citing them. Built, celestia-app's step 4 is 35,955 characters against 30,781 on the prototype, and its step 3 is 17,815 against 6,848.

**Known limits:**

- **A renumbered ADR is listed as removed and added,** so its units' text is printed on both items and not diffed.
- **A rename is read against the working tree,** so a renamed file not yet added to git shows as removed and added, with no `renamedFrom` or `renamedTo`.
- **An ADR named another way,** by its title or by a number without "ADR", is not in an added ADR's `names`.
- **The target placeholder falls back to `0.1.0`** when the clone has no release tags, as a shallow clone may, or when the repo names its tags another way, such as `@scope/pkg@1.2.0` or `pkg-v1.2.0`. The agent checks the placeholder against the package's version before using it.
- **A renamed ADR's added file carries `concepts: []`** unless its text names other ADRs: the rules cite its old file. Its repoint items say what to do.
- **A very long part is diffed as one block.** Past 4,000,000 pairs of lines, after the lines both sides share at the start and the end, the diff takes out every line of the middle and puts every line back, rather than pairing them.
- **A file name with a double quote, a backslash or a control character** is still quoted by git, so its commits, renames and deletion are not read.
- **A file name the disk and git hold in different Unicode forms** (composed and decomposed, as can happen on macOS) is compared as written, with no normalisation, so the file can show as removed and added. This is not tested, and neither is git's `core.precomposeunicode` setting.

Rules: `cmd.triage-work-alternatives`, `cmd.triage-work-commits`, `cmd.triage-work-cite`, `cmd.triage-changed-no-base`, `cmd.update-renamed-adr`, `cmd.update-target-check`
Rules: (bears on) `cmd.triage-changed`, `cmd.triage-citing-rules`, `cmd.triage-changed-one-item-a-line`, `cmd.triage-work-conventions`, `cmd.triage-work-named-adrs`, `cmd.triage-work-concepts`, `cmd.triage-work-suggested-event`, `cmd.triage-work-repoint`

### Amended 2026-12-17: rules in full only where an item needs them

Proposed 2026-12-17, waiting for review. On 2026-12-17 pilot (c) replayed consult's 7 steps with the work list. At step 5 the agent read `work` whole, but read `rules` only to its first 3,000 bytes, so the pilot's written rule stopped it (question 240). 94 of the 126 rules listed in full at that step belong only to ADRs git reads as renamed. For those, the skill already says to add and close no rules and to follow the repoint items. This amendment narrows question 215's scope for them and adds a line to the skill.

- **A rule leaves `rules` when its ADR only moved and repoint items carry its refs to it.** The amendment of 2026-12-16 says: "For an ADR removed, renumbered or with its Status changed, `rules` holds every rule citing any heading of it, in full, since each needs an event or a repoint." For an ADR git reads as renamed, that now holds only when the ADR also changed. A rule citing an ADR that only moved leaves `rules` when it has an event citing that ADR and every such event has a repoint item. Rules of deleted ADRs and of changed ADRs keep their scope, and so does a rule another item puts in full.
- **What "only moved" means.** The ADR's file at the base is compared with the file git reads it as renamed to, as that file is now. When the two title lines differ only in their digits, the new title is read as the old one. The ADR only moved when every change is `cosmetic`, none touches the status or an acceptance line, and the front matter outside the status and date lines is the same: the test the early stop applies to a changed ADR (decision 5). An ADR that moved and changed keeps every citing rule in full.
- **A ref that names the old file keeps its rule in full.** Repoint items go to bare-number refs only (question 232). Once the file is renamed, a ref naming it fails `check` with `ref.adr-renamed`, so the agent needs the rule's record to repoint it. At consult's step 5, 10 rules cite renamed files this way, and `check` at that step fails all 10.
- **A ref that already names the new file keeps its rule in full too.** It has no repoint item, so its rule fails the test. No stored step has one.
- **The ids that leave go under `repointed`.** The amendment of 2026-12-16 says the items "point into `adrs`, `rules`, `candidates`, `commits` and `conventions`, which are listed once", and the build's amendment says each ADR item carries "`rules` and `candidates`, the ids of its scope in those two top-level lists". Both still hold. The item of an ADR that only moved also carries `repointed`: the ids of the rules that left, which have no top-level list. Their changes are on the repoint items. Each of the two items lists the ids from its own scope: the removed file's holds every rule citing any heading of it, the added file's only the rules its units name or that cite them. At consult's step 5, the units of `0008-merge-themefinder-into-consult-as-a-uv-workspace.md` are bold-lead items with no anchor, and its rules cite its sections, so its added file's item lists no ids and the removed file's item lists all 14. Leaving those ids in the item's `rules` would make `rules` name rules that have no full record, while the skill reads `rules` as the rules in full.
- **A Status change is read from the renamed pair,** not from the added file alone. Git reads a renumbered file as removed and added, and the added file's status, compared with no file, reads as a `status` change whenever it holds an ending word such as "Superseded". At consult's step 5, `0011-minimum-self-serve-decision.md` was listed that way. Its Status read "Superseded by [0016]" before and after the renumber, so the ADR only moved. Its one rule still in full, `perm.three-tiers`, is there because it also cites ADR 0016, which changed.
- **The skill reads every part.** The update's step 1 gains "Read every part, the `rules` lines too." Three sentences of the update section are shorter, so `SKILL.md` is 25,714 bytes, within question 194's 25,718.

**The built output, measured again** (question 230). Run from #141 on the 63 stored steps, with no agent run, `triage --json --changed` is over 30,000 characters in 9 of them, as on `main` at #140. Only consult's step 5 changed: 149,035 characters against 159,401, with 88 rules in `rules` against 126, and 38 ids under `repointed`. The output sums to 1,391,759 characters against 1,402,125, and the median stays 15,636.

Question 240 counted 84 rules leaving `rules` at step 5, a little under 31,572 characters, taking all eight renamed ADRs as only moved. The build moves 38. Two of the eight changed beyond their title. `0013-modular-evaluation-framework-for-themefinder.md` became 0012, and its Decision now says "ADR-0010" where it said "ADR-0011", so its 46 rules stay in full. `0014-dvc-for-eval-pipeline-version-control.md` made the same edit in its Context and Related sections; its 7 rules name the file by name and would stay in full anyway. Reading every renamed ADR as only moved would give 131,128 characters and 42 rules.

**Known limits:**

- **A renumber that also rewrites ADR numbers in the text,** as at consult's step 5, reads as a change, so its rules stay in full (question 241).
- **A retitled ADR reads as changed,** with every citing rule in full.
- **A title that changes only in its digits reads as the same title,** so a number changed in the title alone, such as a count, is not read as a change. The facts sit in the units, which are compared in full.
- **The added file of a renamed ADR still gets an `outside` item of kind `status`** when its Status holds an ending word, though the pair's Status is unchanged. Only the scope reads the pair. At consult's step 5 that item sits beside four `decided` rules listed under `repointed`.
- **An ADR that moved and changed its Status keeps its rules in full, but the skill gives two instructions for it:** add and close no rules for an item with `renamedFrom` or `renamedTo`, and close the rules a `status` change decided. Which one holds is not decided.

Rules: `cmd.triage-citing-rules`, `cmd.triage-work-repointed`, `cmd.triage-work-moved-only`, `cmd.update-read-whole-list`
Rules: (bears on) `cmd.update-renamed-adr`, `cmd.triage-work-repoint`

### Amended 2026-12-18: the work-list runs, measured

Proposed 2026-12-18, waiting for review. The work list was run twice over decision 8's 31 steps on 2026-12-18. It did not meet its targets. This amendment records the change to what was judged, the pilots, the runs and their results, and what 0.5.0 ships.

**What is judged changed before the runs** (question 237, 2026-12-17). Decision 1 gave total tokens no target. The amendment of 2026-12-16 judged the tokens dug out plus the work list's output, and tool calls. A first pilot at UPLC-CAPE then showed the dug figures rising by 44.5% and 22.7% while total tokens moved by −19.4% and tool calls by −24.5%: the list is read once, and it counted as dug. The judged cost measures became total tokens and tool calls, summed per repo, each against the larger of 10% and the repo's gap between the two `main` runs. The dug figures, output tokens, model calls and the list's size are reported. The control's test moved to the same two measures. The measure was changed after that pilot's result was seen; the counted runs were made after the change. This replaces decision 1's "not as the target" for the work list, and the sentence "Total tokens are reported, not judged" above.

**Three pilots, recorded and not counted:**

- **UPLC-CAPE's 8 steps** (2026-12-17, from #140): as above, read under the earlier measures. Quality 101/3/5/23 against 86/11/10/23.
- **Consult's 7 steps** (2026-12-17, from #140): total tokens −11.0%, tool calls −15.3%, quality 202/1/0/16 against 200/1/1/16. It stopped on its written rule: at step 5 the agent read the `rules` list only to its first 3,000 bytes. #141 followed (the amendment above).
- **Consult's step 5** (2026-12-18, from #141's head): the list the run printed was 148,840 characters, and the agent went through it by script again. Quality 154/0/0/0. The step used 1,183,998 tokens against 981,312 in the pilot before it and 676,069 in the second `main` run.

**The runs.** The maintainer then had the full runs made, with the read-whole rule recorded and not a stop (question 242). 79 sessions ran on 2026-12-18, one at a time, all clean: 8 for the control, 62 for the two work-list runs and 9 checkers. Both runs used one pack of #141's head, 3e7ab4d, before it merged, on harness build 2.1.346.

**The control missed, and `main` was not rerun.** The cuts build, run again on UPLC-CAPE's 8 steps, used 4,297,470 tokens against the stored 5,033,029 (−14.6%, bar 10%). Tool calls held: 100 against 109 (−8.3%). Almost all of the move is cache reads. The rule was to stop and rerun `main` the same day. The runs went on without it, so the work list is read against the second `main` run of 2026-12-15, and this is a departure. The same build ran lighter on the later day, so a correction would make the moves below smaller.

**Total tokens: no fall at any judged repo.**

| | Second `main` run | First run | Second run | Bar |
| --- | --- | --- | --- | --- |
| consult | 4,077,967 | −4.9% | −9.7% | 11.2% |
| PodOS | 4,685,074 | −7.2% | −15.1% | 10% |
| UPLC-CAPE | 4,667,008 | −9.9% | −11.8% | 10% |

A fall counts when both runs beat the bar. With 14.6% as the bar, the verdicts are the same. Against the same-day control, UPLC-CAPE moved by −2.2% and −4.2%.

**Tool calls: a fall at UPLC-CAPE only.** UPLC-CAPE 92 and 87 against 110 (−16.4% and −20.9%); consult 76 and 73 against 85 (−10.6% and −14.1%, bar 11.2%); PodOS 137 and 125 against 137.

**Quality: holds at PodOS, fails at consult and UPLC-CAPE** (right, wrong, extra, missing, by the blind checker):

| | Second `main` run | First run | Second run | Bar |
| --- | --- | --- | --- | --- |
| consult | 200/1/1/16 | 205/2/0/14 | 202/0/0/18 | 2/0/1/3 |
| PodOS | 44/0/8/19 | 52/0/3/12 | 49/1/2/13 | 2/1/2/2 |
| UPLC-CAPE | 86/11/10/23 | 93/12/10/23 | 107/2/12/19 | 7/6/1/1 |

Consult fails on one more wrong in the first run, and UPLC-CAPE on two more extra in the second. Right outcomes rose at each repo in both runs. The two runs differ from each other by more than the bars: UPLC-CAPE's step 8 scored 6/12/7/2 and 19/0/9/2.

**Reported:**

- **kuma's step 15:** 5,699,695 and 9,149,494 tokens against 2,064,772 in the second `main` run and 7,329,256 in the first; 44 and 57 tool calls against 26 and 120. Quality 40/62/3/5 and 45/56/2/7 against 12/53/0/42.
- **Over the 31 steps:** 18,130,875 and 20,924,481 tokens against 15,494,821; 349 and 342 tool calls against 358.
- **The dug figures:** the decided figure rose at every judged repo, by 5.7% to 96.7%. The like-for-like figure rose at consult and UPLC-CAPE and fell at PodOS (−13.7% and −6.4%).
- **Output tokens:** −17.0% and −16.8% at consult, −7.1% and −11.6% at PodOS, +0.6% and −0.2% at UPLC-CAPE.
- **Run to run:** one work-list run printed `triage` at half again the other's size or more in 0 steps, where the two `main` runs did in 18. New rule ids differed in 22 steps against 21, and the depth of code checks in 24 against 25.
- **Mismatches** between ADRs, rules and code, as the updates reported them, checked by hand. Most listed items were not mismatches: "none found" sentences, version notes and rules not built yet. Real ones, at consult, PodOS, UPLC-CAPE and kuma: the second `main` run 0, 0, 0, 0; the cuts 2, 0, 1, 1; the first work-list run 0, 1, 2, 0; the second 0, 0, 0, 2. Two of them, both at kuma's step 15, are rules withdrawn with a deleted ADR whose behaviour is still in the code (question 204 left that to a later format grill).

**The verdict.** The work list did not meet its targets: no fall in total tokens, a fall in tool calls at one repo of three, and quality outside its bars at two.

**What 0.5.0 ships** (question 208). The work list as measured, #141 included. The cuts alone missed too. Their one run fell 11.8% in total tokens at consult against an 11.2% bar, where the rule needs two runs to beat it; their tool calls did not fall, and their quality loss at UPLC-CAPE was larger. Going back to them means an unmeasured build. Nothing in 0.5.0 says an update uses fewer tokens.

**One verdict per event, as applied** (question 211). An identical event has the same repo, step, rule, event type, ref (before and after for a repoint) and text, the text read from the registry diff. 27 repoint events at kuma's step 15 held two stored verdicts and were judged once more, and that verdict is used on every side. That re-judge moves the second `main` run's kuma counts from 39/26/0/42 to 12/53/0/42. The cuts' move from 12/53/0/41 to 12/53/0/42 for another reason: one matched outcome is reused per identical event, so 8 events that kept their verdict took their group's matched outcome. So the cuts' "27 fewer right and 27 more wrong" at kuma, recorded above, no longer holds: the two sides score the same. No judged repo's stored sums move. No event was judged differently by the two work-list checkers alone.

**Counting.** A read of an output the harness moved to a file counts as dug when its source call does. This adds 7,384 tokens to the cuts' UPLC-CAPE step 3.

**Known limits:**

- **A list too large for one read costs more.** Two of the 63 stored steps have one: consult's step 5 (149,035 characters) and kuma's step 15 (182,240), as #141's re-measure on the stored steps gives them. The runs printed 148,840 and 182,157. At consult's step 5 the two runs used 1,089,646 and 1,156,265 tokens against 676,069, at the same quality.
- **Such a list is not always read whole.** With the skill's "Read every part" line, it was read whole in two of five reads, and otherwise gone through by script. No difference in quality followed at consult's step 5. Printing the list in parts was considered and not built.
- **The run-to-run spread of total tokens is wider than the bars assumed.** UPLC-CAPE's gap between the two `main` runs was 0.7%, and one build moved 14.6% between two days.
- **One control run** cannot tell a day's drift from run-to-run spread.
- **kuma is one step,** and its two `main` runs differ by a factor of 3.5.
- **The target placeholder follows the highest tag.** `triage` suggests the minor after the highest `X.Y.Z` tag on `HEAD`'s history. At consult, bare tags reached 1.54.1, and 2.0.0 by step 7, while the app's releases are tagged `v1.17.x`, so it suggested 1.55.0 and then 2.1.0. The skill's target check caught it in both runs, and no agent used the suggested target.

Rules: `layout.cost-totals`, `layout.cost-counts`
Rules: (bears on) `layout.cost-baseline`, `layout.cost-quality-scores`, `layout.cost-judged-once`, `layout.cost-rejudge-two-verdicts`, `cmd.update-read-whole-list`

### Amended 2026-12-23: what ADR 0013 replaces

Proposed 2026-12-23, waiting for review. [ADR 0013](0013-a-fall-told-from-noise.md) sets 0.6.0's cuts and how they are measured. This ADR stays as 0.5.0's record. The amendments above that wait for review still do.

| Here | For 0.6.0 |
| --- | --- |
| Decision 1, and question 237: total tokens and tool calls judged per repo | [Total tokens only, over four units; tool calls reported](0013-a-fall-told-from-noise.md#2-four-judged-units-and-all-must-fall) |
| Decision 8, and question 210: stored `main` runs, a bar of 10% or the gap between them, kuma reported only | [Fresh runs in blocks](0013-a-fall-told-from-noise.md#1-the-comparison-fresh-runs-in-blocks), [a rank rule with a 5% floor](0013-a-fall-told-from-noise.md#3-what-counts-as-a-fall), kuma judged in the large set |
| Question 210: four quality counts, each with its own bar | [One figure a unit](0013-a-fall-told-from-noise.md#4-quality-one-figure-a-unit) |
| Questions 193 and 211: a second look at an event with two stored verdicts | [The first checker run's verdict](0013-a-fall-told-from-noise.md#4-quality-one-figure-a-unit) |
| Decision 4: JSON version 2 | [Version 3](0013-a-fall-told-from-noise.md#5-fewer-calls-one-line-to-open-one-to-close) |
| Decision 9, and question 187: the skill stays one file | [One installed file; the CLI prints the rest](0013-a-fall-told-from-noise.md#6-a-smaller-skill-and-its-cap) |
| Question 194: `SKILL.md` within 25,718 bytes | [18,500 bytes](0013-a-fall-told-from-noise.md#6-a-smaller-skill-and-its-cap) |
| Questions 229 and 232: one repoint item an event | [One for each old and new ref](0013-a-fall-told-from-noise.md#7-a-shorter-work-list) |
| Question 228: every file a commit touched | [The first 20 and a count](0013-a-fall-told-from-noise.md#7-a-shorter-work-list); from 2026-12-31 [every file again](0013-a-fall-told-from-noise.md#amended-2026-12-31-every-file-name-again-after-the-pilot) |
| Question 230: every field of `adrs` kept | [Only the fields an update reads](0013-a-fall-told-from-noise.md#7-a-shorter-work-list) |
| Question 218: what an update reads beyond an item | [Also `git`, for file names past the 20th](0013-a-fall-told-from-noise.md#7-a-shorter-work-list); from 2026-12-31 [as in 0.5.0 again](0013-a-fall-told-from-noise.md#amended-2026-12-31-every-file-name-again-after-the-pilot) |

The result-token and "dug" figures above are characters divided by 4, and are low by about 1.7 times ([ADR 0013](0013-a-fall-told-from-noise.md#context)). The percentages and verdicts stand.

Rules: (bears on) `layout.cost-totals`, `layout.cost-counts`, `layout.cost-baseline`, `layout.cost-quality-scores`, `layout.cost-judged-once`, `layout.cost-rejudge-two-verdicts`, `cmd.triage-json`, `cmd.skill-one-file`, `cmd.triage-work-repoint`, `cmd.triage-work-commits`, `cmd.triage-unit-text`, `cmd.update-work-reads`

## Consequences

- 0.5.0 cuts `update` only. `init` was measured and is left as it is; the reasons are under Alternatives considered. The roadmap gives `init` a row of its own only when a tester asks for one.
- The skill of 0.5.0 reads `triage` JSON version 2 and no other. A repo upgrades the CLI and runs `archeion skill` in one commit, as before.
- **On wide changes the `--changed` output stays large.** In the simulation it was larger than the full output in one step of 63.
  - Before building, the decided shape is measured on the 63 stored outputs against about 30,000 characters, a check that needs no agent run, and the number of steps over is recorded.
  - The limit comes from the trial transcripts: the harness moved a tool's output to a file instead of showing it 27 times, and the smallest of those outputs was 29.4 KB. Output over the limit is read in parts.
- `--changed` leaves out alternatives and change markers, so for a new ADR the agent reads the file.
- Only Archeion's two acceptance-line forms are known to the reader ("Proposed DATE, waiting for review." and "Accepted DATE (#N)."). An acceptance written any other way changes a word or a number, so it is not cosmetic and blocks the stop, which is the safe direction.
- The replays exercise neither the early stop nor an update in the session that edited the ADR, since every replayed step changed an ADR and ran cold.
- **The fixed context of 20k to 29k tokens was measured on the trial machine.** A tester's harness, tools and instructions make it larger or smaller.
- **The measurements come from one harness and one model family.**
  - Other coding agents cache and count differently.
  - Every cut here is in the skill or the CLI, so it applies to them too, but its size may differ.
- **`migrate` can close a rule wrongly.** It closes a rule whose last closing event is followed by `built`, `shipped` or `amended`, and the skill's review of `close-rule` entries catches it.
  - None of the replay setup's closes is of that kind: each follows a final `removed` with nothing after it.
  - kuma's 51 were judged by that structural test, not one by one against the code.

## Alternatives considered

- **A smaller model for the extraction subagents:**
  - It is the largest single cut to `init`.
  - The skill says "on your own model" on purpose, so that quality doesn't depend on the agent's choice. Changing that needs a scored `init` trial, and 0.5.0 runs no `init`.
  - Smaller subagent batches are out for the same reason.
- **Scoping `init`'s check against the code** to the lines that match a named value: it would save reads, but could miss the ADR-against-code mismatches users get in the PR body. Step 3 stays as it is.
- **`built` candidates in `triage`:** looking for `built` events is 2% to 17% of an update's `git` tokens, depending on how a call that mixes reads is counted. That is too little to add to `triage`.
- **New commands,** one for the rules citing a unit and one that appends an event: edits are 14 of 1,021 update calls. A richer `triage --json` gives the rest without new CLI surface.
- **A compact form for writing rules that the CLI expands:** deferred, not dropped.
  - 74% of the rule content `init` writes is generator scripts, not JSON, so a compact JSON form would cut the smaller part.
  - It would also be a second input format to specify and keep.
- **Splitting the skill into one file per command,** read on demand: an agent may not open the file, and some harnesses load only `SKILL.md`. Trimming one file keeps `cmd.skill-one-file` as it is.
- **One target for each command's total tokens:** two identical `init` runs differed by a factor of two in output tokens, so a total moves more from noise than from a cut.
