# 0.3.0 trial: celestiaorg/celestia-app, December 2026

`/archeion init` and `update` run on [celestiaorg/celestia-app](https://github.com/celestiaorg/celestia-app) on `@sabbz/archeion@0.2.0` (the baseline), then on `0.3.0-next.0` (the re-run), following the [trial method](method.md). The [summary](README.md) explains how a change is read against UPLC-CAPE's run-to-run spread. This report names files, lines and rule ids, and quotes no ADR text.

celestia-app and UPLC-CAPE are the held-out pair for [ADR 0010](../adr/0010-fact-block-hints.md). This report was written after ADR 0010 was accepted (#91).

## The repo

- **ADRs:** Tendermint style, with `## Status` sections and `## Detailed Design` headings, in `docs/architecture`. 30 ADRs at the pinned head.
- **Pinned head:** `eeb1ebef5288a28bffb07957ba0fb5ebf2b0ef42`.
- **Start commit:** `fd31d49839f0`. `init` ran there.
- **The 5 substantive edits:** `53778db102b4`, `8117a95e7581`, `55b32e61f5e5`, `8f9b0cd5d6e7` and `6ce94e4afe35`.
- **Replayed:** 9 commits, so 10 steps with `init`.

### The 8 labelled ADRs

| ADR | Why |
| --- | --- |
| `adr-006-non-interactive-defaults.md` | longest (699 lines) |
| `adr-031-…` | shortest (51 lines) |
| `adr-001-abci++-adoption.md` | most edited (16 commits) |
| `adr-009-non-interactive-default-rules-for-reduced-padding.md` | variant: status section, no decision heading |
| `adr-005-qgb-reduce-state-usage.md` | seed rank |
| `adr-007-…` | seed rank |
| `adr-028-secondary-fee-token.md` | seed rank |
| `adr-013-non-interactive-default-rules-for-zero-padding.md` | seed rank |

## The labels

[`labels/celestiaorg-celestia-app/`](labels/celestiaorg-celestia-app/)

- **Agreement:**
  - unit spans 91 of 97 exact, 93 of 97 overlapping;
  - unit kind 93 of 93;
  - blocks on the same line 205 of 210;
  - fact 197 of 205.
- **Settled:** 92 units, 207 blocks, 170 of them facts. The settler decided 12 rows; none was settled by script.
- **Spot check:** the settler disagreed with 1 of 20 agreed blocks, and it was corrected.
- **Ceiling:** each labeller against the settled labels.

  | Labeller | Fact precision | Fact recall | Units exact |
  | --- | --- | --- | --- |
  | A | 170 of 179 | 170 of 170 | 91 of 95 |
  | B | 170 of 172 | 170 of 170 | 92 of 95 |

## ADR 0010, held-out test

One run on 2026-12-06, against labels hashed before the heuristic was tuned. The baseline is "every block in a unit is a fact": 170 of 207.

| | Precision | Recall | Non-facts removed | Facts lost |
| --- | --- | --- | --- | --- |
| Baseline | 170 of 207 | 170 of 170 | | |
| ADR 0010, all 8 rules | 169 of 195 | 169 of 170 | 11 of 37 | 1 of 170 |
| ADR 0010, rules 1, 2, 3 and 5 | 169 of 197 | 169 of 170 | 9 of 37 | 1 of 170 |

The shipping gate (remove at least a quarter of non-facts, lose at most 3% of facts) passed here by one block: a quarter of 37 is 10, and all 8 rules removed 11. Rules 1, 2, 3 and 5 alone would have failed it, but the gate is set on all 8. The pair is now spent as a held-out set.

## Scores

| Metric | Baseline 0.2.0 | Re-run 0.3.0-next.0 | Change | Spread | |
| --- | --- | --- | --- | --- | --- |
| Reader recall, default config | 7 of 50 | 17 of 50 | +10 | 0 | shown |
| Reader recall, contained in a reader unit | 15 of 50 | 31 of 50 | +16 | 0 | shown |
| Reader recall, trial config | 19 of 50 | 20 of 50 | +1 | 4 | not shown |
| Coverage, judged | 118 of 170 | 117 of 170 | −1 | 7 | not shown |
| Coverage, partly / no | 23 / 29 | 24 / 29 | | | |
| Facts true | 40 of 40 | 40 of 40 | 0 | 3 | not shown |
| Ref right (nearest heading) | 33 of 40 | 30 of 40 | −3 | 14 | not shown |
| One fact | 24 of 40 | 40 of 40 | +16 | 0 | shown |
| Update events right / wrong / extra / missing | 148 / 2 / 11 / 6 | 254 / 3 / 6 / 13 | right +106 | 14 | shown |
| Expected events made | 134 of 140 | 210 of 223 | | | |
| Rules after `init` | 181 | 275 | | | |
| Rules at the final step | 328 | 523 | +195 | 26 | shown |
| Asks | 17 | 15 | −2 | 2 | not shown |

- **The truth sample** is 40 rules, drawn by seed rank from the rules that cite the 8 labelled ADRs: 62 at baseline, 90 at re-run.
- **Ref misses:** at baseline 5 to the wrong ADR and 2 to the wrong section; at re-run 7 and 3. No ref to a parent section in either run.

## What changed

- **One fact rose from 24 to 40 of 40.** It is the largest gain in the trials, and it came with 195 more rules (328 → 523) while judged coverage stayed at 118 → 117 of 170. The registry says the same facts in more, smaller rules.
- **Reader recall with the default config rose from 7 to 17 of 50.** "Detailed Design" is now a decision section (#89, Q96). With the trial's own `adr` config, which already named it, recall is 19 → 20. Most of what's left is decision units under topical headings: `adr-028-…` has no decision section at all, and `adr-006-…:287` to `:475` sits under headings the reader treats as one unit.
- **Update events right rose from 148 to 254,** mostly because the re-run makes more rules per new ADR section. Missing events rose from 6 to 13, most on `adr-030-…`'s new sections at step 2.
- **No status finding.** None of the 523 rules ends on a closing event with an open status.

## Fix or explain

| Finding | Baseline | Re-run | Fix or explain |
| --- | --- | --- | --- |
| The PR body committed as `archeion-init.md` at the repo root | step 0 | none | Fixed: with no remote, the PR body goes in the reply and the commit message, never in a file in the repo (#88). |
| Multi-fact rules | 16 of 40 | 0 of 40 | Fixed: a one-fact test and a split pass in the skill (#88). |
| "Detailed Design" not a decision section | 7 of 50 with the default config | 17 of 50 | Fixed (#89, ADR 0009). |
| Wrong ADR cited | 5 of 40: `prop.prepare-malleates-wire-pfb`, `bs.confirm-checks`, `sq.process-proposal-subtree-commitment-check`, `sq.estimate-and-prune`, `bs.valset-confirm-msg` | 7 of 40: `abci.block-data-carries-messages`, `square.ni-defaults-optional`, `commit.mountain-range-min-square-size`, `shares.compact-reserved-byte-single`, `square.ni-rule-min-square-size-multiple`, `abci.process-proposal-subtree-root-commitments`, `abci.malleated-tx-share-index` | Open. No change shown. Every one is on a superseded or withdrawn rule. At baseline the fact was restated in a later ADR, and the rule cited the later one. #88's "cite the first ADR that decides a fact" didn't reduce it. |
| Decision written as bold-lead bullets | `adr-031-…:19` to `:26`, 7 units read as 1 | the same | Explain: 1 of the 79 corpus ADRs is written so; ADR 0009 keeps bullets inside their section (#89). |
| Reader: no units | `adr-009-…` | the same | Explain: no decision section. |
| Reader: status line that partly supersedes | `adr-013-…:3` | the same | Explain: no date or heading for the reader to go on. |
| Coverage: no rule states the fact | 29 | 29 | Explain: extraction depth; no change. |
| Extra update events | 11 | 6 | Explain: new rules for details the checker didn't count as a change to the ADR, such as gRPC limits at step 6. |
| Missing update events | 6 | 13 | Explain: the expected list comes from each version's own `triage`; most misses are `adr-030-…`'s new sections at step 2. |
| Wrong event type | 2 | 3 | Explain: inside the spread. All on `fibre.*` rules at step 4. |

## Asks

- **Baseline, 17:**
  - 10 at `init`, the skill's routine questions;
  - 1 at step 3;
  - 2 at step 4, including an ADR still `Proposed` but merged with no release;
  - 4 at step 9: 3 judgement calls the agent answered itself, and whether to drop a rule's `code` field.
- **Re-run, 15:** 11 at `init`, and 4 at step 9, including which concept a new ADR's rules go in.

## Cost

| Run | Agent | Steps | Minutes | Checkers |
| --- | --- | --- | --- | --- |
| Baseline | $21.33 | 10 | 34.5 | $8.77 |
| Re-run | $19.08 | 10 | 31.6 | $7.87 |

The re-run's `init` ran 5 subagents, all on Opus.
