# ADR 0013: Cheaper updates, and how a fall is told from noise

- **Status:** Accepted 2026-12-25 (#147); amended 2026-12-24 (#149); amended 2026-12-31 (#153); amended 2027-01-02 (#154)
- **Date:** 2026-12-23

## Context

0.5.0's work list did not make `/archeion update` cheaper ([ADR 0012](0012-cheaper-agent-runs.md#amended-2026-12-18-the-work-list-runs-measured)). At the three judged repos the falls were inside the noise, and on the two largest lists tokens rose. 0.6.0 needs cuts that reach every update, and a measurement that can tell a fall from noise.

Where a step's tokens go, from the 62 stored 0.5.0 step-runs (totals and the fixed start are measured, the list's share is estimated):

| Share of total tokens | consult | PodOS | UPLC-CAPE | UPLC-CAPE 4 | consult 5 | kuma 15 |
| --- | --- | --- | --- | --- | --- | --- |
| Fixed start, read again on every call | 69% | 77% | 55% | 40% to 42% | 39% to 45% | 15% to 23% |
| Work list, carried by every later call | 14% | 6% | 14% | 28% | 45% to 55% | 37% to 39% |

The number after a repo is its step. The first three columns leave out the large steps. The skill is part of the fixed start, and about a third of its text is never used by an update.

**A correction to ADR 0012.** Its result-token and "dug" figures are characters divided by 4. Tool results measure about 2.3 characters a token, so those figures are low by about 1.7 times. Its percentages and verdicts stand, and its total tokens are not affected.

The maintainer settled the plan on 2026-12-23, in the 0.6.0 grill (questions 243 to 254). Nothing here is built or measured yet.

## Decision

### 1. The comparison: fresh runs, in blocks

The candidate, side B, is compared with 0.5.0, side A, run fresh beside it on the same stored harness copy (question 243). A block is one run of every judged step on each side:

```
block 1   step 1: A B   step 2: B A   step 3: A B  ...
block 2   step 1: B A   step 2: B A   step 3: A B  ...
          the order is shuffled at each step
```

Drift over the hours falls on both sides alike, so there is no separate control. Stored runs are for reference only. At the large steps the stored `main` runs are shown beside the result, so a fall that only undoes 0.5.0's rise is visible.

- **Side A** is the stored pack of `3e7ab4d`, #141's head: the same skill as `v0.5.0`, and code that differs only in comments and tests.
- **Side B** is packed from a copy of the merged commit in which only `package.json`'s version differs. Both packs report 0.4.0, the version the stored replay scripts pin. A diff kept beside the pack shows that nothing else changed.

Rules: `layout.cost-baseline`, `layout.cost-blocks`

### 2. Four judged units, and all must fall

| Unit | Steps |
| --- | --- |
| Large changes | the 8 stored steps with a list over 30,000 characters: consult 5, UPLC-CAPE 4, celestia-app 4 and 9, kuma 1, 11, 14 and 15 |
| consult, PodOS, UPLC-CAPE | their other steps: 6, 15 and 7 |

That is 36 steps a run (question 245). Only total tokens are judged, and they must fall at every unit (question 247). Tool calls are read by the same rule and reported.

Each large step is divided by its own median side A run before the set is summed, so kuma 15 doesn't swamp it. That median is of 3 runs at the first read and of all 5 at the end.

Five of the large steps start from states built for this measurement with `migrate`; kuma 11 and 14 also needed the three recorded closes kuma 15 had.

Rules: `layout.cost-judged-units`, `layout.cost-large-scaled`, `layout.cost-totals`, `layout.cost-counts`

### 3. What counts as a fall

Question 244 (e):

```
blocks 1 to 3 (216 replays), then read:
  every unit: all 3 B runs below all 3 A runs,
              and B's median at least 5% lower    -> fall, stop
  any unit:   B's median not below A's            -> no fall, stop
  otherwise:  blocks 4 and 5 (144 more replays), then every unit needs
              at most 4 of the 25 A-B pairs the wrong way round,
              and B's median at least 5% lower
```

Simulated, with each run of a unit spreading by 6%. In brackets, the large set at 10%:

| Real fall at every unit | Passes |
| --- | --- |
| none | under 0.1% |
| 10% | 34% (19%) |
| 15% | 91% (69%) |
| 20% | 99.8% (93%) |

The grill gave 38% (22%), 92% (71%) and 99.8% (93%): its script did not test a unit that had passed at block 3 again on all 5 runs, as the rule asks.

Rules: `layout.cost-fall`, `layout.cost-early-read`

### 4. Quality: one figure a unit

Checkers run only once cost has passed, unless the maintainer asks for them: one blind session per repo, side and run, so 30 at 3 runs a side and 50 at 5. Each unit is judged on one figure, the outcomes not right: wrong, extra and missing added up (question 246). The large set's figure is summed over its steps.

- **At 3 a side,** a unit fails when all 3 B runs are worse than all 3 A runs. That is not final: blocks 4 and 5 are run, and 5 a side decides. The cost verdict stands.
- **At 5 a side,** a unit fails when B is not worse in at most 2 of the 25 pairs. A tie is not worse.
- **One verdict per identical event** (question 211), from the first of this measurement's checker runs that judged it, counted by block, then step, the baseline before the candidate. Verdicts stored from 0.5.0 are not reused, so both sides are judged alike.

The four counts and the counts by expected outcome are reported beside the figure. A pass is worded "no loss found", with the limits below beside it.

Rules: `layout.cost-quality-scores`, `layout.cost-checkers-last`, `layout.cost-judged-once`, `layout.cost-rejudge-two-verdicts`

### 5. Fewer calls: one line to open, one to close

Every call reads the whole context again. The steps open and close the same way everywhere:

```
0.5.0   setup | list, saved to a file | read the file | ...work... | build | commit, record | final message
0.6.0   setup + list, printed                         | ...work... | build, commit, record  | final message
```

- **The CLI prints what the opening looks up.** `triage --json --changed` also carries the CLI's version, `archeion.json` and `state.json` (question 249).
- **The opening line** reads the skill's version from its installed copy, picks the repo's install or `npx` at that version, and prints the list. It stops when it finds no version. The agent compares the two versions and stops when they differ or the CLI gives none.
- **The closing line** stops at the first failure. Its order is build, commit the rules, `check --record`, commit `state.json`: pairing reads only committed changes.
- **The JSON's `version` goes from 2 to 3,** for these fields and decision 7's, with or without `--changed`. Version 2 has shipped, and its shape changes.

Rules: `cmd.triage-opening-facts`, `cmd.update-opening`, `cmd.update-closing`, `cmd.triage-json`, `cmd.skill-refresh-first`
Rules: (bears on) `cmd.skill-runs-cli`

### 6. A smaller skill, and its cap

`SKILL.md` keeps what an update needs. The other sections move, word for word apart from the pointers between them, to a second file in `skill/` that the CLI prints (question 250):

| Command | Prints |
| --- | --- |
| `archeion skill --print init` | init, the CI workflow, working in parallel |
| `archeion skill --print migrate` | moving to a new format |

The skill's init and migrate steps start by running it. `archeion skill` still installs one file. [ADR 0002](0002-commands-and-layout.md#amended-2026-11-29-installing-the-skill-as-built) asks for a decision before `skill/` gets a second file; this is it. `docs/cli.md` covers the flag, and not the text it prints.

`SKILL.md` is at most 18,500 bytes, held by a test (question 253). The printed text has no cap, since an update never reads it. If the final text doesn't fit, it goes back to the maintainer.

Rules: `cmd.skill-print`, `cmd.skill-print-first`, `cmd.skill-one-file`, `cmd.skill-standalone`, `cmd.cli-surface`, `layout.cost-skill-cap`

### 7. A shorter work list

Three trims to `triage --json --changed` (question 251), sized by a script on the stored lists:

| Trim | Characters saved |
| --- | --- |
| One repoint item for each old and new ref, naming its rules and events | consult 5: 20,779 of 149,036 |
| A commit's first 20 file names, and a count of the rest | UPLC-CAPE 4: 18,083 of 43,233 |
| `adrs` keeps each ADR's file, number, status and unread blocks; the anchor and the ids on the `Rules:` lines, `(bears on)` ones marked, of each changed unit still in the ADR; and the likely-fact lines of added and changed units | the 8 large lists: 1,905 to 23,735 |

The third row was sized with each unit's dated notes kept; they are left out, so it saves slightly more. The third trim also drops the units' mismatches from the JSON; `check` reports them. Lists over 30,000 characters go from 9 to 6 of the 63 stored steps (UPLC-CAPE 4 is stored twice).

The update may ask `git` for a commit's file names past the 20th, when its code check needs them. That joins the short list of what it reads beyond an item. A changed ADR's own file stays off that list.

Rules: `cmd.triage-changed-adr-fields`, `cmd.triage-work-repoint`, `cmd.triage-work-commits`, `cmd.triage-changed-mismatches`, `cmd.triage-unit-text`, `cmd.update-work-reads`, `cmd.triage-changed`
Rules: (bears on) `cmd.triage-blocks`, `cmd.update-code-check-bound`

### 8. One build, and a pilot first

Decisions 5 to 7 go into one build (question 248). If it fails on quality, the shorter list comes out first, since it is the only cut that removes something the update reads.

A pilot of side B alone runs before the full measurement, to see whether agents do what the new text asks (question 254). It reads behaviour. Tokens are recorded and not compared with stored runs. It has 11 sessions: a probe of the harness, then one replay each of celestia-app 4, consult 3, 5 and 7, PodOS 1, 8 and 15, and UPLC-CAPE 1, 4 and 8. celestia-app 4 goes first, since no session has run from its start state.

| Count | Under 0.5.0 | Stops the pilot |
| --- | --- | --- |
| **Opening followed:** the first call is the opening line, the list is not made again, and no later call does nothing but look up the version, the config or `state.json` | 0 of 62 | fewer than 6 of 10 |
| **Closing followed:** the last build, every commit the step makes and `check --record` are in one call; a line that fails, is fixed and is run again counts | 2 of 62 | fewer than 6 of 10 |
| **File names:** `git` is asked about a commit with more than 20 files, and prints names past the 20th | 7 of 16 | 4 or more of the 5 steps that have one |
| **Breakage:** a harness or setup failure, a failed final `check`, work left uncommitted, or a ref at consult 5 not repointed as the list says | 0 of 62 | the first one, at once |

```
nothing stops it       -> the counts go to the maintainer; the full
                          measurement needs their word
opening or closing,    -> fix the skill's wording only (no CLI change, inside
and nothing else          the cap), the maintainer merges it, then the same
                          11 sessions once more, by the same rule
file names, breakage,  -> back to the maintainer, no more sessions
or a second stop
```

The closing count under 0.5.0 is the pilot's own. The grill said "at most 5", from a script that missed one way of writing the build command.

The maintainer approved these 11 sessions and the one repeat on 2026-12-23. They start once the maintainer has reviewed this ADR, the build is merged and the checks that need no agent pass. Any other rerun, a session after a failure, and the full measurement each need the maintainer's word.

The released rules that decisions 5 to 7 change are amended in the PR that builds each change, so the registry says what the code does. Until then they are named here as `(bears on)`.

Rules: `layout.cost-pilot-first`, `layout.cost-pilot-stop`

### Amended 2026-12-24: what the build changed

Accepted 2026-12-25 (#149). #148 built decision 6, and #149 decisions 5 and 7. This amendment records where #149 departs from their text or settles what they left open, and the size of the built list. The context's "Nothing here is built or measured yet" was true when this ADR was proposed: decisions 5 to 7 are built now, and no agent has run on them, so the pilot and the comparison are still to come. The released rules that decisions 5 to 7 change are amended too, so decision 8's "Until then they are named here as `(bears on)`" is over: their ids are on their decisions' `Rules:` lines.

- **The list also carries the Archeion folder's path,** from the repo root, as `folder`. Decision 5 names the CLI's version, `archeion.json` and `state.json`. The closing line names `<folder>/rules` and `<folder>/state.json`, and a repo can move the folder, so without it the agent would look it up in a call of its own.
- **A unit in `adrs` keeps its name.** A unit's item in `work` names the unit by its name, and a dated note has no anchor.
- **Likely-fact lines are counted in the unit's own text, from 1:** the first line of each likely-fact block, with the lines of units nested in it left out. The hunks of the item's line diff count the same way, and a changed ADR's own file stays off the update's reading list. For a changed unit, a fact line outside every hunk has no text in the list.
- **Each commit of the closing line names its paths:** the rules folder with any other file the update edited, then `state.json`. A file someone else left staged stays staged and out of both. New files still need the `git add`, and the paths are quoted, since a folder's path can hold a space. For an ADR the update moved, its old and new folder are named, since `git add` fails on the old path.
- **The agent words both commit messages,** by the repo's commit rules, sign-off included. They are in single quotes, so the shell leaves backticks alone.
- **An empty first commit doesn't stop the closing line.** When that commit fails, `git diff` compares the named paths with `HEAD`: the line goes on only if they are the same. So it is always run whole, with no rule changed or after a failure, and a rules README that only `build` changed is committed too.
- **What the closing line can't see:** a file the update edited and the agent doesn't name stays out of the commit. Someone else's edits to a file or folder that is named go in. Git refuses a commit with paths during a merge, so the line stops there.
- **Two known limits of the closing line.** A hook that reformats a file and adds it again can leave the old text staged, though the commit is right. A new rules file that `.gitignore` matches is left out.
- **A migrate also starts by comparing the versions.** Its steps are printed by the CLI since #148, and a user can ask for one without an update, whose opening line would have compared them.
- **A recount.** The `why` of `cmd.update-closing`'s `decided` event said 57 of 62 step-runs, as the grill did. It is 60, and the event now says so.
- **Side A's commit.** `3e7ab4d` was #141's head when 0.5.0 was measured. #141 merged from `937af6e`, one commit later, which changes only the rules files.

**The built list, measured.** From #149 on the 63 stored steps, with no agent run:

- It sums to 1,155,884 characters against 1,391,759 under 0.5.0, median 12,872 against 15,636.
- It goes over 30,000 characters in 6 steps: celestia-app 4 and 9, kuma 11, 14 and 15, and consult 5. The nearest under is kuma 1, at 27,497.
- The opening facts are 237 to 352 characters a step. Six small lists are longer than 0.5.0's, by 103 to 214 characters: consult 7, kuma 8 and 16, and PodOS 2, 3 and 9.
- `SKILL.md` is 18,465 bytes, within 18,500.

Rules: `cmd.triage-opening-facts`, `cmd.triage-changed-adr-fields`, `cmd.skill-refresh-first`
Rules: (bears on) `cmd.update-closing`

### Amended 2026-12-31: every file name again, after the pilot

Accepted 2027-01-01 (#153). The pilot ran on 2026-12-31, on the build with #152, and stopped on the file-names count. So every file name is listed again, that count no longer stops a pilot, and a retest of 5 sessions comes before the full measurement.

**The pilot's result.** All 11 sessions ran, the probe included:

| Count | Result | Stops the pilot |
| --- | --- | --- |
| Opening followed | 10 of 10, each word for word | fewer than 6 |
| Closing followed | 10 of 10 | fewer than 6 |
| File names | 4 of the 5 steps that have such a commit | 4 or more |
| Breakage | none; all 119 refs at consult 5 repointed as the list says | the first one |

The four steps are celestia-app 4, consult 3 and UPLC-CAPE 1 and 4. Over them the trim cut about 26,800 characters. About 25,650 of them were at UPLC-CAPE 1 and 4. At celestia-app 4 and consult 3 the trim cut 692 and 457. The `git show --stat` calls that listed the same commits' files returned 29,642 characters, commit messages included. The lines that name files are 25,231 of those, with change counts, and repeat some of the first 20 names. At celestia-app 4 the agent opened 8 of the 26 files the list had left out, and at consult 3, 2 of 10.

**Decision 7, without the file-names trim.** `commits` lists every file a commit touched, as in 0.5.0, and has no count of the rest.

- **Why:** over those four steps the agents fetched nearly as many characters from `git` as the trim had saved, and in two of them they opened files it had hidden.
- **What stays:** the other two trims, the opening facts and both command lines.
- **What the update reads:** `git` for the names past the 20th is off the short list of what it reads beyond an item.
- **The JSON's `version` stays 3.** No release has printed version 3 yet: 0.5.0, the latest on npm, prints 2. So no released skill reads the count.

**Decision 8, the file-names count.** It is recorded and stops nothing. With every name in the list, a `git` call that prints them says nothing about the trim.

**Decision 8, a retest in place of a second pilot.** Before the full measurement, this build runs 5 sessions: a probe of the harness, then one replay each of celestia-app 4, consult 3 and UPLC-CAPE 1 and 4, the steps that stopped the pilot. It stops at the first breakage, and goes back to the maintainer when the opening or the closing line is followed in fewer than 3 of the 4. The file-names count is recorded. With no stop, it and the pilot of 2026-12-31 together stand as decision 8's pilot. No repeat is approved, and the full measurement still needs the maintainer's word. The maintainer approved these 5 sessions on 2027-01-01, to start once #153 is merged and the checks that need no agent pass.

```
breakage                          -> stops at once, back to the maintainer
opening or closing, under 3 of 4  -> back to the maintainer, no repeat
file names                        -> recorded, stops nothing
no stop                           -> the pilot is done; the full measurement
                                     needs the maintainer's word
```

With only 4 steps, the retest can't show quality, token savings or a reliable rate of following.

**The list, measured again.** On the 63 stored steps, by the same script as #149's, with no agent run:

| | 0.5.0 | #149 | Now |
| --- | --- | --- | --- |
| All 63 lists, characters | 1,391,759 | 1,155,884 | 1,242,231 |
| Median list | 15,636 | 12,872 | 14,575 |
| Lists over 30,000 | 9 | 6 | 8 |
| UPLC-CAPE 4, its longer stored list | 43,232 | 23,431 | 41,510 |
| `SKILL.md`, bytes | 25,714 | 18,465 | 18,389 |

- UPLC-CAPE 4 is stored twice, and both of its lists are over 30,000 characters again. The other six are the ones #149 had. The nearest under is still kuma 1, at 27,497.
- Eight small lists are longer than 0.5.0's, by 72 to 214 characters: #149's six, and kuma 9 and 13.
- `SKILL.md` was 18,493 bytes after #152. The freed bytes are left unused.

**The ceilings are lower.** The tables under Consequences count all three trims. Worked out again by the same scripts without this one, the shorter list could save at most 1% at consult, PodOS and UPLC-CAPE and 7% at the large set. All the cuts together: 30%, 37%, 27% and 19%. Savings are still unmeasured. The simulated passes, by how many agents follow both lines, with the large set at 10% in brackets:

| 9 in 10 | 3 in 4 | half | a quarter |
| --- | --- | --- | --- |
| 95% (66%) | 90% (58%) | 69% (40%) | 18% (10%) |

**What #152 changed,** after trial updates on isoloop:

- **The opening prints the `npx` form it picked,** `npx archeion` or `npx @sabbz/archeion@<version>`, so the agent uses the same one afterwards.
- **The closing names the full package,** `npx @sabbz/archeion@<version>`. Where the opening printed `npx archeion`, the agent uses that.
- **The closing commits `<folder>/.gitignore`** with the rules, since `build` writes that file when it is missing.
- **It did not use up decision 8's one wording fix and repeat.** It came from the isoloop runs, before the pilot (decided by the maintainer on 2026-12-30).

**Known limits of the closing line, added:**

- An apostrophe in a single-quoted commit message usually breaks the command. In rare shapes the line commits files someone else had staged, and still exits 0.
- Someone else's uncommitted edit to `<folder>/.gitignore` is committed too. When the registry sits at the repo root, that is the repo's own `.gitignore`.
- The line stops if git ignores `<folder>/.gitignore` and the file was never committed.
- Run from a subfolder, the line stops with an error before it commits anything.
- Run again after it has passed, the line adds one more `state.json` commit.

Two known limits below no longer apply: the extra `git` call at UPLC-CAPE 4, and the chance that the file-names count stops a pilot.

Rules: `cmd.triage-work-commits`, `cmd.update-work-reads`, `cmd.update-opening`, `cmd.update-closing`, `layout.cost-pilot-first`, `layout.cost-pilot-stop`
Rules: (bears on) `cmd.triage-json`, `cmd.skill-runs-cli`, `layout.cost-skill-cap`

### Amended 2027-01-02: fewer tokens, fewer rules, and a fix before more runs

| Part | State |
| --- | --- |
| Decisions 255 to 261 and 263, in the table below. 263 covers the test's marks | accepted, on their dates |
| The sentence's wording, the tie rule, the reading of 5% as against the measured 0.6.0 build, ending before 5 a side | proposed 2027-01-02, accepted by the maintainer's merge of #154 |

Blocks 1 to 3 ran on `1dae585`, after the retest passed on 2027-01-01. Tokens fell at every unit, and quality failed its early read at PodOS. The skill gets one sentence back, and a small test comes before anything else.

**The result of blocks 1 to 3.** 216 replays, then 30 checkers, each figure a median of 3 runs a side:

| Unit | Total tokens | Outcomes not right, 0.5.0 | 0.6.0 | Quality at 3 a side |
| --- | --- | --- | --- | --- |
| Large changes | -21.1% | 114 | 95 | holds |
| consult | -17.8% | 18 | 18 | holds |
| PodOS | -26.1% | 15 | 19 | **fails:** 15, 16, 15 against 18, 21, 19 |
| UPLC-CAPE | -25.3% | 33 | 29 | holds |

No run failed its final `check`, and no tie decided a unit.

**What was lost: new rules.** Of 284 expected in a run, 0.5.0 missed 38, 52 and 48, and 0.6.0 missed 64, 72 and 68. The likely cause is decision 6's move, and it is unproven. Init's step 5 had a closing pass: go through every unit item by item, lists included, and account for each fact. It went to the text `--print init` prints, which an update never reads.

**What the quality check can't show:**

- **3 a side is an early read.** With no real change, some unit fails it about 15% of the time.
- **The count of new rules was picked after seeing the results,** so it is a lead and not a verdict.
- **It can't name the cause.** At four steps, one pilot run of 0.6.0 wrote 35 new rules, where 0.5.0 wrote 37, 32 and 30; one on the measured build wrote 28. In older stored runs, 0.4.0 had the text and wrote fewer than 0.5.0.

**Decided by the maintainer:**

| Question | Date | Decision |
| --- | --- | --- |
| 255 | 2027-01-01 | Block 1 runs first, and its runs count towards the full measurement |
| 256 | 2027-01-01 | A run that finishes and fails its final `check` is kept and counted the same for both sides. Only a run that never finished is rerun, once |
| 257 | 2027-01-02 | Blocks 2 and 3 run |
| 258 | 2027-01-02 | The launch script is repaired after block 1, before blocks 2 and 3 |
| 259 | 2027-01-02 | The 30 checkers run on blocks 1 to 3 |
| 260 | 2027-01-02 | Blocks 4 and 5 don't run on this build, which is fixed first. Decision 4 would have run them |
| 261 | 2027-01-02 | The sentence comes first, and the list's `blocks` only if the test fails. Decision 8 would have taken the shorter list out first |
| 263 | 2027-01-02 | The test's marks are the ones below, and it stops on tokens only at +10% or more. The 5% limit on tokens is judged in the full measurement |

The lead settled before block 3 was read, and told the maintainer, that a cost tie doesn't count against 0.6.0.

Only the maintainer ends a measurement before 5 a side, as in decision 260. The build measured so far then has no quality verdict, and the changed build's quality verdict takes none of its figures. The small test below still compares with its stored runs.

Their answer to 260 and 261 set a condition: "we need to improve quality without increasing tokens more than 5%". It is read here as 5% above the 0.6.0 build just measured. That reading is the lead's, and the maintainer has been told of it.

**The fix.** Update step 2 of `SKILL.md` now says, before it lists what to do with each fact:

> Take the item's added lines one by one, lists and tables too: each fact gets its own rule or PR body line.

`SKILL.md` is 18,496 bytes, within 18,500. What the changed build saves is unmeasured.

**The test, on the changed build only.** A probe, then three replays each of celestia-app 9, UPLC-CAPE 1 and 4, and PodOS 4 and 14. New rules written there in the stored runs:

| Steps | 0.5.0 | 0.6.0 | Passes at a median of |
| --- | --- | --- | --- |
| celestia-app 9 | 149, 132, 130 | 116, 101, 114 | at least 124 |
| The other four together | 33, 30, 31 | 22, 19, 20 | at least 26 |

- **Tokens:** the 16-session test screens the fix and cannot show the 5% limit on tokens: it stops only at +10% or more over the five steps, and otherwise reports the figure. The figure is the mean of log tokens per step against the three stored 0.6.0 runs, each step counting alike.
- **Quality, if the test gets that far:** outcomes not right over the five steps, at a median of at most 27. The stored medians are 22 for 0.5.0 and 38 for 0.6.0.
- **Why these marks:** 124 and 26 are about halfway between the two builds' stored medians, and 27 is 0.5.0's worst stored run.

The maintainer's 5% limit is judged in the full measurement that comes before a release.

```
stage 1: probe + 15 replays
  pass             both rules marks met, tokens under +10%   -> the 9 checkers may run
  fail             a rules mark missed                       -> the list's `blocks` comes next,
                                                                after the maintainer's word
  stop on tokens   both rules marks met, tokens +10% or more -> back to the maintainer

stage 2: 9 checkers, only after a pass
  fail             the quality mark missed                   -> back to the maintainer
  pass             the quality mark met                      -> back to the maintainer, who decides
                                                                how the changed build is judged
```

It is 25 paid sessions at most, one launch per stage, with no repeat. The maintainer approved up to 25 on 2027-01-02, to start once this change is merged and the checks that need no agent pass.

**What the test can't show:** the five steps were picked for their gap, so a rerun may close part of it with no fix. More rules can also be padding, which only the checkers would see. The other 31 steps are not tested.

Rules: `cmd.update-each-fact`, `layout.cost-fall`, `layout.cost-quality-scores`, `layout.cost-unfinished-run`, `layout.cost-fix-test`, `layout.cost-fix-tokens`
Rules: (bears on) `cmd.skill-print`, `cmd.update-work-fact-blocks`, `layout.cost-skill-cap`, `layout.cost-early-read`

## Consequences

**What the cuts could save at most.** These are ceilings, worked out on the stored 0.5.0 runs, not results. Each assumes the agent does everything else the same, and 0.5.0's own expectations were not met.

| Cut | consult | PodOS | UPLC-CAPE | Large set (3 of its 8 steps) |
| --- | --- | --- | --- | --- |
| Fewer calls | 23% | 29% | 21% | 9% |
| Smaller skill | 7% | 10% | 7% | 4% |
| Shorter list | 1% | 1% | 3% | 11% |
| **All three** | **30%** | **37%** | **29%** | **23%** |

The rows don't add up, since a smaller skill saves less when there are fewer calls. The skill's row is net of the new text, on a rough draft of 18,111 bytes. The grill gave 8% to 12% for it at the small units and 31%, 38%, 30% and 24% in all, before that text was counted.

**How much following matters.** Simulated on these ceilings, with the skill and list cuts saving half of theirs. In brackets, the large set at 10%:

| Agents follow both lines | 9 in 10 | 3 in 4 | half | a quarter |
| --- | --- | --- | --- | --- |
| The full measurement passes decision 3 | 98% (77%) | 96% (69%) | 83% (52%) | 28% (15%) |
| One line stops the pilot | under 1% | 8% | 62% | 98% |

The grill gave 99% (78%), 97% (71%), 86% (56%) and 38% (22%) for the first row, on the ceilings before the new text was counted and, as in decision 3, without testing again a unit that had passed at block 3.

**What the update loses:** guidance on subagents, since "Working in parallel" leaves `SKILL.md`. One of the 62 stored runs started a subagent. It also lost init's closing pass over every fact, and 0.6.0 then recorded fewer new rules than 0.5.0. [The amendment of 2027-01-02](#amended-2027-01-02-fewer-tokens-fewer-rules-and-a-fix-before-more-runs) has the figures and the fix.

[ADR 0012](0012-cheaper-agent-runs.md#amended-2026-12-23-what-adr-0013-replaces) lists which of its decisions change.

### Known limits

- **The measurement:**
  - The large set's spread is not measured, and 10% is an assumption. Five of its 8 steps have never run under 0.5.0: kuma 1, 11 and 14, and celestia-app 4 and 9.
  - **Only a large loss of quality is caught.** Simulated at 5 a side, 10 more outcomes not right at UPLC-CAPE, about a quarter more than its mean, fails 39% to 43% of the time. After a pass at 3 a side it is 29% to 32%. With no real change, some unit fails by luck 4% to 5% of the time.
  - **kuma 14 says nothing about missed outcomes.** The 0.3.0 checker expects none there: its 21 changed items are all cosmetic. In the 0.3.0 re-run it scored 0 right, wrong, extra and missing. It counts in full for cost.
  - A build that swaps missing for wrong keeps the same figure. The four counts show it.
  - At UPLC-CAPE 4, one extra `git` call for file names would take back 9 to 10 of the 13 points the trims save.
  - A result can't be credited to one cut.
  - No run measures `init` or `migrate` with their text printed by the CLI.
  - One harness and one model family.
- **The pilot:**
  - Ten replays show only a clear failure to follow, and nothing about quality beyond breakage, or about kuma.
  - Agents who follow 3 times in 4 are stopped on one line or the other about 15% of the time. At 0.5.0's own rate, the file-name count stops the pilot by chance about 1 time in 8.
- **The opening line** needs a POSIX shell. It names `npx`, where the skill allows the package manager's own `exec`. The agent fills in the skill's folder, and a first call that looks for the folder counts as not followed.
- **Two limits stay from 0.5.0:** a list too long to print in one call is not always read whole, and the target placeholder follows the highest tag. The pilot records short reads and doesn't judge them. Consult 5's list is still about 104,000 characters after the trims.

## Alternatives considered

- **The measurement:**
  - **The stored 0.5.0 runs as the baseline, with a same-day control:** cheapest, and 0.5.0's control missed on its first try.
  - **Large changes must fall and the rest must only not rise:** a real 10% rise at one unit would be caught about 2 times in 3.
  - **Right, wrong, extra and missing judged apart:** 16 figures, so a build with no real change fails too often.
- **The cuts:**
  - **One cut at a time:** 216 to 360 replays each, and no cut reaches 15% at every unit even at its ceiling.
  - **Two installed skill files:** the agent would have to find and open a file its harness did not load.
  - **A command that builds, checks, commits and records:** the CLI would write commits for the first time.
  - **The list in pages:** each page stays in the context once read.
  - **A large list split across subagents:** each one pays its own start.
- **The pilot:**
  - **Blind checkers in it:** with no 0.5.0 run beside it, only a gross loss would show.
  - **No repeat:** a wording fix would need another approval for the same sessions.
