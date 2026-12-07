# 0.3.0 trial: IntersectMBO/UPLC-CAPE, December 2026

`/archeion init` and `update` run on [IntersectMBO/UPLC-CAPE](https://github.com/IntersectMBO/UPLC-CAPE) on `@sabbz/archeion@0.2.0` (the baseline), then twice on `0.3.0-next.0` (re-runs 1 and 2), following the [trial method](method.md). The gap between the two re-runs is the run-to-run spread every report reads its changes against; the [summary](README.md) explains how. This report names files, lines and rule ids, and quotes no ADR text.

UPLC-CAPE and celestia-app are the held-out pair for [ADR 0010](../adr/0010-fact-block-hints.md). This report was written after ADR 0010 was accepted (#91).

## The repo

- **ADRs:** log4brains, numbered by date (`20251009-…`) after a few numbered `0001`-style, with dated update headings, in `doc/adr`. 16 ADRs at the pinned head.
- **Pinned head:** `d1f1c8140e9b246660508af86b4dc599f0690483`.
- **Start commit:** `828dfed4ffc1`. `init` ran there.
- **The 5 substantive edits:** `642e6b3953f6`, `3e050c74a394`, `529fcb7075d9`, `b88d0d5d0664` and `c529dcc002c4`.
- **Replayed:** 8 commits, so 9 steps with `init`.

### The 8 labelled ADRs

| ADR | Why |
| --- | --- |
| `20251022-…` | longest (327 lines) |
| `0001-…` | shortest |
| `20260526-evolution-report-per-compiler-version-view.md` | most edited (6 commits) |
| `20251017-uplc-pretty-printing-integration.md` | seed rank |
| `0006-standard-builtindata-formats-with-json-type-dispatch.md` | seed rank |
| `20251009-scenario-based-approach-replacing-mode-system.md` | seed rank |
| `20251106-…` | seed rank |
| `20260520-…` | seed rank |

## The labels

[`labels/IntersectMBO-UPLC-CAPE/`](labels/IntersectMBO-UPLC-CAPE/)

- **Agreement:**
  - unit spans 104 of 126 exact, 113 of 126 overlapping;
  - unit kind 110 of 113;
  - blocks on the same line 324 of 336;
  - fact 309 of 324.
- **Settled:** 111 units, 336 blocks, 258 of them facts. The frozen rules settled 2 rows by script, and the settler decided 32.
- **Spot check:** the settler agreed with all 20 agreed blocks it was shown.
- **Ceiling:** each labeller against the settled labels.

  | Labeller | Fact precision | Fact recall | Units exact |
  | --- | --- | --- | --- |
  | A | 253 of 258 | 253 of 253 | 106 of 126 |
  | B | 252 of 260 | 252 of 257 | 105 of 113 |

## ADR 0010, held-out test

One run on 2026-12-06, against labels hashed before the heuristic was tuned. The baseline is "every block in a unit is a fact": 258 of 336.

| | Precision | Recall | Non-facts removed | Facts lost |
| --- | --- | --- | --- | --- |
| Baseline | 258 of 336 | 258 of 258 | | |
| ADR 0010, all 8 rules | 256 of 285 | 256 of 258 | 49 of 78 | 2 of 258 |
| ADR 0010, rules 1, 2, 3 and 5 | 256 of 287 | 256 of 258 | 47 of 78 | 2 of 258 |

The shipping gate (remove at least a quarter of non-facts, lose at most 3% of facts) passed on this repo. The pair is now spent as a held-out set.

## Scores

Change is baseline to re-run 1. Spread is |run 1 − run 2|.

| Metric | Baseline 0.2.0 | Re-run 1 | Re-run 2 | Change | Spread | |
| --- | --- | --- | --- | --- | --- | --- |
| Reader recall, default config | 20 of 57 | 39 of 57 | 39 of 57 | +19 | 0 | shown |
| Reader recall, contained in a reader unit | 22 of 57 | 41 of 57 | 41 of 57 | +19 | 0 | shown |
| Reader recall, trial config | 20 of 57 | 39 of 57 | 43 of 57 | +19 | 4 | shown |
| Coverage, judged | 135 of 258 | 174 of 258 | 181 of 258 | +39 | 7 | shown |
| Coverage, partly / no | 28 / 95 | 18 / 66 | 19 / 58 | | | |
| Facts true | 40 of 40 | 40 of 40 | 37 of 40 | 0 | 3 | not shown |
| Ref right (nearest heading) | 34 of 40 | 37 of 40 | 23 of 40 | +3 | 14 | not shown |
| Ref right, parent section counted | 36 of 40 | 39 of 40 | 27 of 40 | +3 | 12 | not shown |
| One fact | 27 of 40 | 34 of 40 | 34 of 40 | +7 | 0 | shown |
| Update events right / wrong / extra / missing | 70 / 1 / 8 / 1 | 100 / 3 / 8 / 12 | 114 / 1 / 12 / 11 | right +30 | 14 | shown |
| Expected events made | 76 of 77 | 88 of 100 | 107 of 118 | | | |
| Rules after `init` | 51 | 101 | 112 | | | |
| Rules at the final step | 107 | 178 | 204 | +71 | 26 | shown |
| Asks | 10 | 8 | 10 | −2 | 2 | not shown |

- **The truth sample** is 40 rules, drawn by seed rank from the rules that cite the 8 labelled ADRs: 63 at baseline, 119 at re-run 1, 142 at re-run 2.
- **The two re-runs differ most on refs.** Re-run 2's 17 misses are 6 to the wrong section, 5 to the wrong ADR, 4 to a parent section and 2 with no ADR source found. All 80 sampled refs across the two re-runs open a real place in the ADRs.

## What changed

- **Dated update headings are read** (#89). All 20 labelled amendment and clarification units were missed at baseline but one. The reader now takes a `##` heading with a date as an update unit, with the `###`s under it. That is the whole recall gain, and it is a gain on the repo the fix came from, so it is an upper bound. The fairer test is ADR 0009's 79-ADR corpus, in the [summary](README.md).
- **Coverage rose by 39, beyond the spread of 7.** The reader's new units give the agent more sections to cite. The share of facts with no rule fell from 95 to 66 (58 on re-run 2).
- **One fact rose from 27 to 34 of 40 on both re-runs**, with 71 more rules.
- **`check` works on date-numbered ADRs.** At baseline `init`, `check` demanded `Rules:` lines in 9 ADRs whose dates read as numbers. The agent set `rulesLinesFrom` to `"99999999"` to get past it. 0.3.0 defaults it to none (#90).
- **Missing events rose from 1 to 12.** Each version's own `triage` sets the expected list. 0.3.0's `triage` lists 94 units across the steps where 0.2.0 listed 37, so the two counts don't share a denominator. Most misses are on the new update sections of `20260526-…` at steps 1 and 2.

## Re-run 2's status finding

3 of re-run 2's 204 rules end on a closing event but keep an open status:
- `rpt.missing-scenario-file-error`;
- `sub.htlc-plinth-1-65-default-monadic`;
- `sub.htlc-plinth-older-default-asdata`.

Re-run 1 has none. It is the same cause as kuma's 104 (see the [kuma report](2026-12-kuma.md)). The fix is Q104, in #94. #94's `check`, run on the final registries, finds 1 problem on re-run 1 and 3 on re-run 2: it also counts a rule closed twice, which the count above leaves out. `sub.htlc-plinth-1-65-default-monadic` is also one of re-run 2's 3 false facts.

## Fix or explain

| Finding | Baseline | Re-run 1 / 2 | Fix or explain |
| --- | --- | --- | --- |
| Dated update headings not read | 19 of 20 update units missed | found | Fixed (#89, ADR 0009). |
| `Rules:` lines demanded in date-numbered ADRs | `rulesLinesFrom` set to `"99999999"` by the agent | none | Fixed: `rulesLinesFrom` defaults to none (#90). |
| `find /` while handling a `removed` event | step 8, about 10 minutes idle | none | Fixed: the skill stands alone and says where its references are (#88). |
| Multi-fact rules | 13 of 40 | 6 / 6 of 40 | Fixed in part: a one-fact test and a split pass in the skill (#88). |
| Decision units under headings the reader doesn't treat as decision sections | 18 | 18 / 14 | Explain: topical `##` headings, such as `20251009-…:198`. The trial config can name them. |
| Coverage: no rule states the fact | 95 | 66 / 58 | Explain: extraction depth. Inside and outside units the rates are close. |
| Ref misses | 6 of 40 | 3 / 17 of 40 | No change shown. Wrong ADR (`sub.directory-naming` at baseline; `sub.mode-default-all`, `sub.mode-cli-flag`, `sub.variant-suffix-documentation-only`, `sub.open-mode-slug`, `sub.base-open-modes` on re-run 2) and no ADR source found (`rpt.invalid-category-error`, `td.other-json-types-rejected` on re-run 2) are open. |
| False facts | none | none / 3 | Inside the spread on run 1. Re-run 2: `sub.source-readme-pins-commit`, `sub.htlc-plinth-1-65-default-monadic` (the status finding, Q104, #94), `ci.preview-data-change-gate`. |
| Status contradicts events | none | none / 3 rules | Q104, in #94. Its `check` finds 1 and 3 problems. |
| Extra update events | 8 | 8 / 12 | Explain: new rules for details the checker didn't count as a change to the ADR, such as rejected alternatives at step 3 and network profiles at step 8. |
| Missing update events | 1 | 12 / 11 | Explain: the expected list comes from each version's own `triage` (above). |
| Wrong event type | 1 (`data.pubkey-hash-reference`, step 6) | 3 / 1 | Explain: inside the spread. |

## Asks

- **Baseline, 10:** all at `init`. 8 are the skill's routine questions, 1 is the `Rules:` lines workaround above, and 1 asks which ADR edits to suggest.
- **Re-run 1, 8, and re-run 2, 10:** all at `init`, all routine. Re-run 2 also asked where the ADRs are and which sources to cite.

## Cost

| Run | Agent | Steps | Minutes | Checkers |
| --- | --- | --- | --- | --- |
| Baseline | $8.65 | 9 | 33.4 | $7.10 |
| Re-run 1 | $9.56 | 9 | 23.0 | $8.31 |
| Re-run 2 | $11.56 | 9 | 41.6 | $7.80 |
