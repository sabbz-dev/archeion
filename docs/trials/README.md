# Trials

Reports of Archeion's skill and CLI tried on real repos. Each report scores one repo on its own; repos are never pooled.

- [Skill trial: isoloop, November 2026](2026-11-isoloop.md): the 0.1.0 check of `init` and `update` on isoloop.
- [The 0.3.0 trial method](method.md): how the 0.3.0 trials were run, labelled and scored.
- The 0.3.0 trials, December 2026, one report per repo:
  - [i-dot-ai/consult](2026-12-consult.md)
  - [kumahq/kuma](2026-12-kuma.md)
  - [IntersectMBO/UPLC-CAPE](2026-12-uplc-cape.md), held out for ADR 0010
  - [celestiaorg/celestia-app](2026-12-celestia-app.md), held out for ADR 0010
  - [pod-os/PodOS](2026-12-podos.md), the fresh repo for the re-run
- Label files, paths and line numbers only: [`labels/`](labels/).

## The 0.3.0 trials in one page

Each repo ran on exactly `@sabbz/archeion@0.2.0` (the baseline), then again on exactly `0.3.0-next.0` (the re-run), with the same start commits, replayed commits, settled labels, prompts, $25 cap a step and isolation. UPLC-CAPE ran twice on `0.3.0-next.0`, to see how far one agent's scores move between runs.

### How to read a change

Each report gives every change beside UPLC-CAPE's run-to-run spread: the gap between its two re-runs on the same metric. A change no bigger than the spread is marked **not shown**. A change bigger than it is marked **shown**. The spread comes from one pair of runs, so it is a floor on the noise, not a measure of it.

| Metric | UPLC-CAPE spread |
| --- | --- |
| Reader recall, default config | 0 (`triage` is deterministic) |
| Reader recall, trial config | 4 |
| Coverage, judged | 7 |
| Facts true | 3 |
| Ref right (nearest heading) | 14 |
| Ref right, parent section counted | 12 |
| One fact | 0 |
| Update events right | 14 |
| Rules at the final step | 26 |

### Baseline → re-run

Counts are "of" the labelled units, the labelled fact blocks or the truth sample. UPLC-CAPE gives its two re-runs as run 1 / run 2.

| Metric | consult | kuma | UPLC-CAPE | celestia-app | PodOS |
| --- | --- | --- | --- | --- | --- |
| Reader recall, default config | 8 → 9 of 22 | 9 → 26 of 78 | 20 → 39 / 39 of 57 | 7 → 17 of 50 | 8 → 8 of 8 |
| Coverage, judged | 48 → 49 of 53 | 119 → 144 of 355 | 135 → 174 / 181 of 258 | 118 → 117 of 170 | 17 → 17 of 17 |
| Facts true | 40 → 39 of 40 | 35 → 33 of 40 | 40 → 40 / 37 of 40 | 40 → 40 of 40 | 28 of 28 → 33 of 33 |
| Ref right | 39 → 39 of 40 | 26 → 20 of 40 | 34 → 37 / 23 of 40 | 33 → 30 of 40 | 23 of 28 → 28 of 33 |
| One fact | 27 → 36 of 40 | 25 → 30 of 40 | 27 → 34 / 34 of 40 | 24 → 40 of 40 | 18 of 28 → 31 of 33 |
| Update events right / wrong / extra / missing | 143 / 21 / 0 / 5 → 210 / 1 / 2 / 9 | 167 / 17 / 7 / 40 → 226 / 23 / 12 / 44 | 70 / 1 / 8 / 1 → 100 / 3 / 8 / 12 and 114 / 1 / 12 / 11 | 148 / 2 / 11 / 6 → 254 / 3 / 6 / 13 | 43 / 1 / 2 / 15 → 52 / 1 / 4 / 9 |
| Rules at the final step | 129 → 191 | 587 → 728 | 107 → 178 / 204 | 328 → 523 | 68 → 90 |
| Asks | 26 → 11 | 38 → 10 | 10 → 8 / 10 | 17 → 15 | 11 → 7 |

kuma's events are counted as the method says from 0.3.0: a closing event on a rule whose ADR was deleted counts as right (Q92). Without that, kuma's re-run is 207 / 42 / 12 / 44.

### What the re-run shows

- **One fact is a real gain, and it has a cost.** It went up in all five repos, PodOS included, and no fix was built from PodOS. The cost is in registry size and a little truth, not in coverage. celestia-app's rules grew from 328 to 523 while its judged coverage stayed at 118 → 117 of 170, and consult's grew from 129 to 191 with coverage 48 → 49. Facts true fell from 155 to 152 of 160 across the first runs of the four baseline repos, inside the spread of 3 for each repo.
- **Reader recall rose where the reader fixes apply** (#89): dated update headings in UPLC-CAPE (20 → 39 of 57, all 20 amendments now found), and the Design section names in kuma (9 → 26 of 78) and celestia-app (7 → 17 of 50). These four repos are where the fixes came from, so their gain is an upper bound. The evidence from repos no fix saw is ADR 0009's 79-ADR check corpus: labelled decisions inside a reader unit went from 832 to 878 of 911, and on its 60 public files from 158 to 204 of 235. The cost there is 7 more units that hold no labelled decision (1 → 8). PodOS is at ceiling on recall and coverage, so it doesn't test this.
- **Ref right: no change shown.** No repo moved by more than the spread of 14. Refs are mostly set by one `init` run, so the 40 sampled rules aren't independent, and one run per repo can't show a change of this size. Two causes stay open: refs to the wrong ADR (celestia-app 5 → 7, UPLC-CAPE run 2: 5) and "no ADR source found" (kuma 2, UPLC-CAPE run 2: 2, none at baseline). The "cite the first ADR" guidance in #88 didn't reduce wrong-ADR refs.
- **Update events: the right count rose in every repo, but as a share kuma is flat.** Under Q92, kuma's share right is 226 of 305 (74%) against 167 of 231 (72%). consult's wrong events fell from 21 to 1: they were deleted ADRs, fixed by #90. In UPLC-CAPE and celestia-app, missing events rose (1 → 12 and 11, 6 → 13) because the expected list comes from each version's own `triage`, and 0.3.0's reader reports more units, so the two counts don't share a denominator.
- **Asks fell in every repo.** The 26 asks about shared ADR numbers are gone: 0.2.1 stopped `check` failing on them (#84), and #88 gives `update` a base when `check` has none.

### Kept apart

- **What 0.2.1 fixed.** The baseline's own final registries were re-checked by 0.2.0, 0.2.1 and `0.3.0-next.0`, with no agent. consult's `check` failures (steps 0 to 4) and kuma's (every step) were shared ADR numbers, which 0.2.1 fixed. Reader recall on the same ADRs is the same on 0.2.0 and 0.2.1 in every repo, so the whole reader gain is 0.3.0's.
- **kuma's coverage is confounded.** Its baseline `init` agent chose Sonnet for all 12 of its subagents; the re-run's `init` ran 9 on Opus. The coverage change (119 → 144) can't be credited to 0.3.0.
- **The append-only rule was proven after the runs, not during them.** The harness ran `check` against the base the agent had just recorded, so it couldn't see a rewritten event. Run afterwards against each previous step, 0.3.0's `check --base` passes on all 63 replayed steps of the six re-runs. The same check fails on the baseline (consult step 5: 21 errors; kuma step 15: 48), so it does catch rewrites. The harness is being fixed, and `check` prints the base it compared against (Q106, in #94).

### A finding from the re-run

**A rule's status can contradict its events, and `check` lets it through.** 104 of kuma's 728 rules end on a `removed` or `withdrawn` event but keep an open status (among them 87 `removed` and `active`, 12 `withdrawn` and `active`). UPLC-CAPE's run 2 has 3. The baseline has none: the cause is 0.3.0's own guidance to append a closing event, while `check` demanded a `withdrawn` event for a `withdrawn` status and so refused `removed`. One of kuma's 7 false facts is such a rule. The fix is Q104, in #94: a rule's status follows its last status-setting event, and `withdrawn` covers a rule that stopped holding before or after it shipped. #94's `check`, run on the re-run registries, finds exactly 104 problems in kuma (101 rules open after a closing event, 3 closed twice), and 1 and 3 in UPLC-CAPE's two re-runs.

### ADR 0010 and the held-out pair

UPLC-CAPE and celestia-app were held out for [ADR 0010](../adr/0010-fact-block-hints.md): their labels were hashed before the heuristic was tuned, and the heuristic was tested on them once. Both passed the bar and the shipping gate; the counts are in each report and in the ADR. Their trial reports were written after ADR 0010 was accepted, as the method requires. The pair is now spent.

### Cost

| | Agents | Checkers |
| --- | --- | --- |
| Baseline, 5 repos | $91.77 | $37.05 |
| Re-run, 6 runs | $99.81 | $47.12 |

Labelling and settling aren't included.
