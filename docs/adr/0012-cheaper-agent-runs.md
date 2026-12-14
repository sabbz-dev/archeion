# ADR 0012: Cheaper agent runs

- **Status:** Accepted 2026-12-14 (#121); amended 2026-12-14 (#123)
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
