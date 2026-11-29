# Skill trial: isoloop, November 2026

The roadmap's 0.1.0 row says "The skill has been tried on isoloop." This report records that trial: what was run, how the result scores against isoloop's hand-built registry, and every gap it found. It decides nothing; the fix list at the end is a proposal.

## Setup

Both trials used `@sabbz/archeion@0.1.0-next.1` from npm and the skill as `archeion skill` installs it. Each was run by a fresh agent that knew only the repo, the installed `SKILL.md` and the slash command. It had no part of the session that built Archeion. Where the skill said to ask the user, the agent wrote the question down, took the skill's recommendation or the safest answer, and carried on.

- **Trial A, `/archeion update`:** on the real isoloop repo at `99b3a56`, after the switch-over to next.1 (isoloop#538). `state.json` held `c7a7bf3`, with no date. The agent opened a PR and didn't merge it.
- **Trial B, `/archeion init`:** on a throwaway repo holding 6 of isoloop's 26 ADRs (0002, 0004, 0007, 0012, 0019, 0026), chosen for their styles:

  | ADR | Style |
  | --- | --- |
  | 0002 | plain `###` sections, no numbers |
  | 0004 | short, one `## Decision` with no headings |
  | 0007 | numbered `###` decisions and 4 amendments |
  | 0012 | numbered items, no `Rules:` lines in isoloop either |
  | 0019 | numbered `###` decisions, amendments, the longest |
  | 0026 | numbered items, 8 amendments and clarifications |

  `Rules:` lines and the registry were removed, as in a repo before `init`. There was no code, no tags, no PR history and no remote. Nothing was pushed: the agent committed on a branch and wrote what each PR would contain to a file.

One caveat applies to Trial B's scores. The agent read Archeion's source (`src/`) to learn parts of the format the skill and its linked ADRs don't teach. A user's agent won't have that source, so the scores are an upper bound for what a user gets today.

## Trial A: `update` on isoloop

The result was correct and small. Since `c7a7bf3`, four PRs changed ADRs (#533, #534, #535, #538), and each had already updated `.archeion/rules/` in the same PR. The agent added no rules and no `amended`, `clarified` or `superseded` events twice. It found 6 missing `built` events for amendments those PRs put in force and added them, rebuilt, ran `check --record`, and opened isoloop#539. It found no ADR that disagrees with the code it checked (4 values, among them the 16 ms in both adapters' `shared-topic.ts`).

## Trial B: `init` on 6 ADRs

The agent produced 139 rules in 8 concepts, added 65 `Rules:` lines, added a CI workflow and recorded `state.json`. `archeion check` passes, plain and with `--base main`. 117 of the 139 rules are `decided`, because with no tags or PR history there's nothing to mark `built` or `shipped`. Statuses are therefore not scored.

### Coverage

Each hand rule was matched to a trial rule by fact, not by id. For ADR 0026, the 48 rules that moved to Archeion's own registry are left out: ADR 0026 says those sections moved, and the agent correctly didn't extract them into isoloop.

| ADR | Hand rules | Covered by the trial | Trial rules | Trial rules with no hand equivalent |
| --- | --- | --- | --- | --- |
| 0002 | 19 | 18 | 20 | 1 new |
| 0004 | 3 | 3 | 5 | 0 |
| 0007 | 23 | 19 | 27 | 1 new, 5 held elsewhere |
| 0012 | 0 | n/a | 12 | 12 new |
| 0019 | 44 | 42 | 51 | 6 new |
| 0026 | 16 | 13 | 24 | 4 new, 4 held elsewhere |
| **Total** | **105** | **95 (90 %)** | **139** | **24 new, 9 held elsewhere** |

- **What the trial missed (10):** 6 are rejected or superseded alternatives: `route.no-history-patching`, `dur.no-indexeddb`, `dur.no-main-thread-mirror`, `dur.no-snapshots`, `ver.no-standing-branches` and `ver.no-support-window`. The other 4 are `dur.tab-own-bus`, `tool.rules-lines` (the trial has only the 0026 cutoff, not the general rule), `tool.rules-backfill` and `tool.rules-keyword-review`.
- **"Held elsewhere" (9):** facts the hand registry has, filed under ADRs outside the six, such as the bus's short-run count and lag clock (ADR 0001) and the contracts module's load failure and boot buffer (ADR 0003). A trial on 6 ADRs couldn't see those.
- **New (24):** facts the hand registry lacks. 12 are ADR 0012's, which the hand registry has none of (a known gap). The rest include `dur.fallback-gets-reset`, `ver.partial-stage`, `ver.release-problems`, `ver.workflows-frozen-during-release`, `ver.apps-outside-support`, `route.direct-url-writes-rejected` and `tool.rules-on-site-rejected`. One, `ver.support-sentence` (a sentence appears in four documents), is closer to noise than a fact.
- **Splits:** the other 106 trial rules map to the 95 covered hand rules; 11 hand rules were split into two or more trial rules, for example `route.link-clicks` into `route.link-click` and `route.link-browser-default`.

### Facts true today

Sample: every fourth trial rule per ADR in file order, 36 rules (0002: 5, 0004: 2, 0007: 7, 0012: 3, 0019: 13, 0026: 6). Each statement was checked against the ADR at isoloop `99b3a56` and, where it states code behaviour, against isoloop's code (16 of the 36).

- **35 of 36 are true today.**
- **1 is false:** `iso.version-range` says the failure reasons are `runtime-too-old` and `isolate-too-old`. The code (`packages/host/src/kernel/version.ts`) uses `runtime_too_old` and `isolate_too_old`. The trial copied ADR 0012's text, which disagrees with the code; it had no code to check.
- **Outside the sample, the same kind of error:** `dur.one-tab-owns-files` and `dur.no-sync-access-fallback` say `bus:durability-degraded`, as ADR 0007 does; the code emits `bus:durability_degraded`. The hand registry has the code's spelling.
- **One stale wording:** `ver.one-shared-version` says "the unscoped `isoloop` CLI once it exists". It exists (`packages/cli`, in the `fixed` group); ADR 0019's text predates it.

### Refs

`archeion check` passes, so every ref's ADR and heading exist. On the sample, 36 of 36 refs open a heading that contains the fact. 4 of them point at a whole `## Decision` section (ADRs 0004 and 0012 have no finer headings), and 1 cites Consequences rather than a decision. Over all 139 rules, the agent counted 8 that cite Context, Consequences or Alternatives, which no `Rules:` line can name.

### One fact per rule

On the sample, 31 of 36 hold one fact. The 5 that hold two: `bus.client-buffers-publishes` (buffering, and re-sending unanswered calls), `ver.experimental-may-change` (the policy, and today's list of experimental APIs), `ver.github-releases` (who gets a Release, and where its text comes from), `ver.finish-run` (what it checks, and what it makes) and `ver.codemod-coverage` (full codemods, and comments where there's no syntax).

## Gaps found

### Skill gaps

1. **`update` when the registry is already in step.** The skill says "bring the registry up to date with ADR changes since the commit in `state.json`" and doesn't say what to do when every change already came with its rules, which is the usual case in a repo that pairs them in the same PR. Trial A chose to audit, fill gaps and record.
2. **`built` events in `update`.** The update steps cover only decision events: "decide per fact: a new rule, or an event on an existing one (`amended`, `clarified`, …)". The only `built` guidance is "`built` events come from `git log` and the PR history". Trial A found its 6 missing `built` events by following a precedent in isoloop's registry, not the skill.
3. **A stale install.** The skill says to run `node_modules/.bin/archeion` when it exists. It doesn't say to check that its version matches the skill's. In Trial A, `node_modules` held next.0, which has no `skill` command and no `--record`.
4. **The recorded commit after a squash.** Step 8 says to "commit the rule changes on the PR branch. Then run `archeion check --record`", and step 1 says "if that commit is gone, use its date". It doesn't say that in a squash-merge repo the recorded commit is always gone after the merge, or that a `state.json` written before next.1 has no date.
5. **Step order in `init`.** "Fix every failure before showing anything" can't be met in order: with `rulesLinesFrom` set in step 1, `check` fails 65 times until step 7 adds the `Rules:` lines.
6. **Which units need a `Rules:` line.** The skill says "add lines only to the decisions your rules come from", while `check` requires a line on every decision and amendment, including units with no fact of their own (ADR 0012's "6. Built in M3"). Inline *Amended …* notes that aren't headings (ADR 0019) can't have lines of their own.
7. **"8–20 areas".** Too many concepts for a small repo: 6 ADRs gave 8, already thin.
8. **No code to check.** Step 2 says to read the code; with none, the agent couldn't check defaults and set no `code` paths. The skill doesn't say to report this as "not verifiable" rather than "no mismatch", which is what produced the 3 false facts above.
9. **Keywords.** The skill says keywords come from `rules/keywords.json`; `init` never creates that file.
10. **No workflow template.** The skill offers a CI workflow and gives no template, so the agent wrote its own.
11. **Things `init` never asks:** the GitHub owner and repo when there's no remote, the title, `sources`, keywords.
12. **Per-concept PRs can't pass.** `Rules:` lines name rules from several concepts (ADR 0007 decision 4 names three), so one PR per concept fails `check` until all are in. The agent chose one PR.

### CLI bugs

1. **`ship` appends unsorted.** With `--date` earlier than a rule's last event, `ship` appends the `shipped` event at the end, and `check` then fails "events must be oldest first" (3 rules in the trial).
2. **`ship` without a tag uses today, silently.** The skill says it "dates the event from the `v<version>` tag"; with no tag it uses today's date and says nothing.
3. **`check` miscounts ADR 0012.** It reads the amendment's numbered points 1 to 6 as a second set of decisions 1 to 6, and its errors don't say which set they mean.
4. **No `--version`.** `archeion --version` exits with "unknown command", so neither the skill nor a user can check which CLI runs.
5. **No way to skip the pairing.** isoloop#538 runs `check --base HEAD` in `ci.yml` to check the registry without the pairing, because a label change doesn't re-run that workflow. It works, but it's a workaround for a missing flag.

### Format and ADR gaps

What the skill and ADRs 0002 and 0003 don't teach, which the Trial B agent learnt from Archeion's source:

1. **Which ref kinds each event type takes:** `built` takes only a PR or issue, `shipped` only a tag (the table is in `src/registry.ts`, not in any ADR).
2. **That a `decided` repo rule needs no `target`.**
3. **That each rules file is named by concept id**, not by prefix.
4. **How `check` decides which parts of an ADR need a `Rules:` line**, beyond ADR 0003 decision 10's summary, for example for numbered items inside an amendment.
5. **That `ship` falls back to today's date and appends without sorting** (the CLI bugs above).

### isoloop data issues

1. **ADR 0012 and ADR 0007 disagree with the code** on `runtime-too-old` / `isolate-too-old` and `bus:durability-degraded` (the code uses underscores).
2. **ADR 0019 contradicts itself:** decision 9 says the apps deploy from `main` with no branches; its 2026-11-28 amendment says `isoloop/web` uses the release branch for the live site.
3. **ADR 0026 has an empty code fence** in decision 9's example and a stray bullet after decision 11's list.
4. **ADR 0026's 2026-11-29 amendment still says "Proposed"** after isoloop#538 merged, so the trial marked its 4 rules `proposed`.
5. **ADR 0019's text predates the CLI** ("once it exists").

## Proposed fixes

Not decided here. Each is marked with what it would take.

| # | Fix | Takes |
| --- | --- | --- |
| 1 | `update`: say what to do when the registry is already in step (audit, fill `built` gaps, record) | skill PR |
| 2 | `update`: look for missing `built` events for amendments put in force | skill PR |
| 3 | Check the installed CLI's version against the skill's before running it | skill PR, after fix 9 |
| 4 | Say that the recorded commit is gone after a squash and the date carries it | skill PR |
| 5 | `init`: reorder so `Rules:` lines come before the first `check`, or set `rulesLinesFrom` last | skill PR |
| 6 | `init`: ask for the GitHub owner and repo when there's no remote; create `keywords.json`; give a workflow template; scale "8–20 areas" to the repo | skill PR |
| 7 | Say to report "not verifiable" when there's no code to check facts against | skill PR |
| 8 | Teach the format the skill relies on: ref kinds per event type, repo rules and `target`, file names, which units need `Rules:` lines | skill PR, or a written spec (roadmap 0.3.0) |
| 9 | `archeion --version` | needs ADR (a new flag) |
| 10 | A flag to skip the pairing, such as `--no-pairing` | needs ADR |
| 11 | `ship`: insert the `shipped` event in date order | code PR |
| 12 | `ship`: say when there's no tag and it uses today's date, or require `--date` | code PR, or needs ADR if it becomes required |
| 13 | `check`: don't count numbered points inside an amendment as decisions; name the set in the error | code PR, after ADR 0003 decision 10 is clarified |
| 14 | One PR per concept: let `init` order the PRs so `check` passes, or recommend one PR | skill PR |
| 15 | isoloop: fix ADR 0007 and 0012's error and event names, ADR 0019's contradiction and stale wording, ADR 0026's fence and bullet, and mark its 2026-11-29 amendment accepted | isoloop docs PR |
