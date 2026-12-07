# 0.3.0 trial: i-dot-ai/consult, December 2026

`/archeion init` and `update` run on [i-dot-ai/consult](https://github.com/i-dot-ai/consult) on `@sabbz/archeion@0.2.0` (the baseline), then on `0.3.0-next.0` (the re-run), following the [trial method](method.md). The [summary](README.md) explains how a change is read against UPLC-CAPE's run-to-run spread. This report names files, lines and rule ids, and quotes no ADR text.

## The repo

- **ADRs:** Nygard style, `## Status` sections and a `## Decision` heading, in `docs/architecture/decisions`. 17 ADRs at the pinned head.
- **Pinned head:** `fd4a8e1076b558751a9fe5fa372407b279b131a1`.
- **Start commit:** `5fc05c15fe5a` (2026-10-06). `init` ran there.
- **The 5 substantive edits:** `9238078d83f3`, `63106b3ab22e`, `f5f38e6d889e`, `6f5e77c25fe4` and `707dbc617076`.
- **Replayed:** 7 commits, so 8 steps with `init`. Two replayed commits aren't substantive edits: `b6d51b26a011` (step 5) deletes ADRs 0007 and 0008 and renumbers 9 others, and `98cdc437342a` (step 7) changes 2 lines.

### The 8 labelled ADRs

| ADR | Why |
| --- | --- |
| `0006-database-redesign-for-self-serve-data-setup.md` | longest (143 lines) |
| `0001-record-architecture-decisions.md` | shortest (19 lines) |
| `0012-modular-evaluation-framework-for-themefinder.md` | most edited (8 commits, renames followed) |
| `0003-define-structure-for-consultation-data-to-be-imported.md` | seed rank |
| `0010-evaluation-tooling.md` | seed rank |
| `0011-minimum-self-serve-decision.md` | seed rank |
| `0015-sentry-vs-logging-for-exceptions.md` | seed rank |
| `0017-two-stage-pipeline-re-architecture.md` | seed rank |

Every ADR here has the same template, so no pick was made for a variant.

## The labels

[`labels/i-dot-ai-consult/`](labels/i-dot-ai-consult/)

- **Agreement:**
  - unit spans 38 of 41 exact, 41 of 41 overlapping;
  - unit kind 41 of 41;
  - blocks on the same line 59 of 63;
  - fact 59 of 59.
- **Settled:** 41 units, 61 blocks, 53 of them facts. The frozen rules settled 2 rows by script and realigned 3 line slips. No row was left for the settler.
- **Spot check:** the settler agreed with all 18 agreed blocks it was shown (10 facts, 8 non-facts).
- **Ceiling:** each labeller against the settled labels.

  | Labeller | Fact precision | Fact recall | Units exact |
  | --- | --- | --- | --- |
  | A | 53 of 53 | 53 of 53 | 41 of 41 |
  | B | 53 of 53 | 53 of 53 | 39 of 41 |

## Scores

| Metric | Baseline 0.2.0 | Re-run 0.3.0-next.0 | Change | Spread | |
| --- | --- | --- | --- | --- | --- |
| Reader recall, default config | 8 of 22 | 9 of 22 | +1 | 0 | shown |
| Reader recall, contained in a reader unit | 19 of 22 | 20 of 22 | +1 | 0 | shown |
| Reader recall, trial config | 8 of 22 | 9 of 22 | +1 | 4 | not shown |
| Coverage, judged | 48 of 53 | 49 of 53 | +1 | 7 | not shown |
| Facts true | 40 of 40 | 39 of 40 | −1 | 3 | not shown |
| Ref right (nearest heading) | 39 of 40 | 39 of 40 | 0 | 14 | not shown |
| One fact | 27 of 40 | 36 of 40 | +9 | 0 | shown |
| Update events right / wrong / extra / missing | 143 / 21 / 0 / 5 | 210 / 1 / 2 / 9 | right +67 | 14 | shown |
| Expected events made | 93 of 119 | 174 of 183 | | | |
| Rules at the final step | 129 | 191 | +62 | 26 | shown |
| Asks | 26 | 11 | −15 | 2 | shown |

- **The truth sample** is 40 rules, drawn by seed rank from the rules that cite the 8 labelled ADRs: 67 at baseline, 99 at re-run.
- **The default and trial configs** are the same: the trial added no `adr` key.
- **Refs to deleted ADRs:** the re-run's registry has 32 refs to ADRs 0007 and 0008, which step 5 deleted. Every one is on a rule closed afterwards, so each counts as right under Q92. The baseline has none.

## What changed

- **One fact rose from 27 to 36 of 40,** with 62 more rules and coverage the same.
- **Deleted ADRs are handled.** At baseline step 5, 18 rules were reopened where they should have been withdrawn, and their past events were retyped as `proposed` with a PR ref. That was the only valid ref left once the ADR file was gone. Those 21 wrong events fell to 1 at re-run. 0.3.0 lets a closed rule keep its ref to a deleted ADR, and makes past events append-only (#90).
- **`check` passes at every step.** At baseline it failed at steps 0 to 4 on shared ADR numbers. That is 0.2.1's fix (#84): re-checked with 0.2.1, the baseline's final registry passes. It isn't 0.3.0's.
- **Reader recall rose by 1 unit.** Most of consult's misses are numbered bold items inside a `###` in `0017` (10 units), which ADR 0009 deliberately keeps inside their heading's unit (Q93). Counting labelled units that lie inside a reader unit, recall is 19 → 20 of 22.

## Fix or explain

| Finding | Baseline | Re-run | Fix or explain |
| --- | --- | --- | --- |
| `check` failed on shared ADR numbers | steps 0 to 4 | none | Fixed in 0.2.1 (#84). |
| No base for `update` when `check` failed | 9 asks | none | Fixed: the skill falls back to the last commit that changed the rules folder (#88). |
| Deleted ADRs: rules reopened, past events retyped | 18 rules, 21 wrong events | 1 wrong event | Fixed: refs to a deleted ADR hold on a closed rule, and events are append-only (#90). |
| `shipped` events cited `vX.Y.Z` tags that don't exist | consult's tags have no `v` | none | Fixed: `ship` cites the tag that exists (#88). |
| Multi-fact rules | 13 of 40 | 4 of 40 | Fixed in part: a one-fact test and a split pass in the skill (#88). |
| Ref misses | wrong ADR: `perm.three-tier-roles` | wrong section: `eval.benchmark-keeps-langfuse-tracing` | No change shown. The skill now says to cite the first ADR that decides a fact (#88). |
| False fact | none | `eval.ports-are-abcs` | Explain: one rule, inside the spread of 3. |
| Reader: numbered bold items inside a `###` | 10 units in `0017` | 10 units | Explain: headings hold their items (ADR 0009, Q93). |
| Reader: status line that partly supersedes, dated note | `0003-…:9`, `0012-…:108` | the same | Explain: no date or heading for the reader to go on. |
| Missing update events | 5 | 9 | Explain: the expected list comes from each version's own `triage`; most misses are in step 6, on ADR 0017's new sections and `0003`'s status line. |

## Asks

- **Baseline, 26:**
  - 9 on shared ADR numbers (no base, `check` stops);
  - 9 routine `init` questions;
  - 3 on versions and tags;
  - 2 on opening a PR with no remote;
  - 1 on a deleted ADR;
  - 1 on whether to edit an ADR to match the code;
  - 1 on which branch to start from (a stale local `main` in the clone).
- **Re-run, 11:** all at `init`, all routine questions the skill asks by design.

## Cost

| Run | Agent | Steps | Minutes | Checkers |
| --- | --- | --- | --- | --- |
| Baseline | $14.43 | 8 | 31.6 | $5.80 |
| Re-run | $9.27 | 8 | 20.9 | $5.71 |

The baseline's checker cost includes a probe run.
