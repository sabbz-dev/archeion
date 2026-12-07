# ADR 0010: Fact-block hints

- **Status:** Accepted 2026-12-06 (#87); amended 2026-12-07 (proposed)
- **Date:** 2026-12-06

## Context

[ADR 0009](0009-reading-adrs.md#8-left-for-adr-0010) left two readings for this ADR: which blocks of a unit state a fact, and style checks on a rule's statement. Both were to wait for an eval on real ADRs. The 0.3.0 trials built that eval, following the [trial method](../trials/method.md):

- **Labels:** 8 ADRs in each of 6 repos (Archeion, isoloop, i-dot-ai/consult, kumahq/kuma, IntersectMBO/UPLC-CAPE, celestiaorg/celestia-app). Two labellers (Sonnet 5.5) marked each ADR's units and, for every block in a decision, amendment or clarification unit, whether it states a fact. Their disagreements were settled by a third agent (Gemini 4 Neon), working blind to which labeller said what. 20 blocks the labellers agreed on were checked per outside repo; 1 of 20 was corrected in kuma and 1 of 20 in celestia-app.
- **Tuning set:** Archeion, isoloop, consult and kuma. Each repo is scored on its own, never pooled. Archeion is contaminated: the method's worked examples come from 4 of its 8 sampled ADRs, so it is reported but didn't drive any choice.
- **Held-out pair:** UPLC-CAPE and celestia-app, drawn by seed. Their settled labels were hashed before tuning started, and the test ran once.
- **The bar:** precision above the baseline, with recall of 90% or more. The baseline calls every block in a decision, amendment or clarification unit a fact. Before the held-out run, a stronger gate was written down: on both held-out repos, the heuristic removes at least 25% of the non-fact blocks and loses at most 3% of the facts.
- **The ceiling:** each labeller's precision and recall against the settled labels, per repo.

The heuristic was scored on the settled labels' own units and blocks, not on the units `triage` finds. How well `triage` finds units is a separate number, reader recall, scored in the trial reports.

## Decision

### 1. `triage` marks likely fact blocks, as a hint

For every block in a decision, amendment or clarification unit, `archeion triage` says whether it is likely a fact, and when it isn't, which rule set it aside. The skill uses it as a guide: a block marked as not a fact usually needs no rule of its own, and a block marked as a fact with no rule is worth a look. The skill still decides. Nothing in `archeion check` fails on it, as [ADR 0009](0009-reading-adrs.md#1-deterministic-and-a-gate-only-where-exact) decision 1 requires for readings that aren't exact.

The code ships after the 0.3.0 re-run, so the re-run measures the trial fixes without the hint.

Rules: `cmd.triage-blocks`

### 2. The heuristic

A block is a fact unless one of these rules sets it aside. Each rule only takes blocks away.

1. **Empty:** the block is only "None", "N/A", "TBD" or "-".
2. **How the change was made:** the first block of a unit opens with Accepted, Proposed, Grilled, Decided, Settled, Agreed, Approved or "Open point", and holds a date, a `#` number or a question number.
3. **Short lead-in:** a paragraph of 6 words or fewer that ends with a colon, or of 4 words or fewer followed by the list, code block or table it introduces. Its items carry the facts.
4. **Bold heading:** a paragraph that is only bold text, of 10 words or fewer.
5. **Image or caption:** an image, or a paragraph that is only italic text.
6. **Example:** a block that opens with "Example", "For example", "For instance" or "e.g.", or an item, code block or table under a lead-in that does, or that opens with "In this example".
7. **Not committed:** an item, code block or table under a lead-in that names future releases, future work, nice to have, not decided or out of scope.
8. **Labelled aside:** a block that opens with a bold label such as Why, Reason, Problem, Measured, Findings, Open question, Not decided or Alternative not taken, and the blocks that hang from it.

Words are counted after removing emphasis and backticks. A block's lead is the nearest paragraph above it with only items, code or tables between; for a nested item, the nearest item above with less indent. Everything the rules read comes from the block parser's blocks (ADR 0009 decision 2). The signal words are English. The `archeion.json` key that lets a repo change them, which ADR 0009 promised here, is designed with the build and recorded as an amendment.

Rules: (bears on) `cmd.triage-blocks`

### 3. What it measured

Tuning, per repo. Precision and recall are counts of fact blocks; "removed" is the non-fact blocks set aside, "lost" the facts set aside.

| Repo | Baseline precision | Precision | Recall | Removed | Lost | Labeller ceiling, precision (A; B) |
| --- | --- | --- | --- | --- | --- | --- |
| consult | 53/61 | 53/58 | 53/53 | 3 of 8 | 0 | 53/53; 53/53 |
| kuma | 355/544 | 354/469 | 354/355 | 74 of 189 | 1 | 335/363; 349/364 |
| isoloop | 369/458 | 367/426 | 367/369 | 30 of 89 | 2 | 366/375; 363/367 |
| Archeion (contaminated) | 407/496 | 407/420 | 407/407 | 76 of 89 | 0 | 407/407; 406/406 |

The held-out test, one run. The core is rules 1, 2, 3 and 5, frozen alongside as the secondary result.

| Repo | Variant | Baseline precision | Precision | Recall | Removed | Lost | Labeller ceiling, precision (A; B) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| UPLC-CAPE | all 8 rules | 258/336 | 256/285 | 256/258 | 49 of 78 | 2 | 253/258; 252/260 |
| UPLC-CAPE | core | 258/336 | 256/287 | 256/258 | 47 of 78 | 2 | |
| celestia-app | all 8 rules | 170/207 | 169/195 | 169/170 | 11 of 37 | 1 | 170/179; 170/172 |
| celestia-app | core | 170/207 | 169/197 | 169/170 | 9 of 37 | 1 | |

Both variants meet the bar on both held-out repos, and the full heuristic passes the gate. On celestia-app the gate needed 10 of 37 removed and the heuristic removed 11. The core's 9 would have missed it.

Rules: (bears on) `cmd.triage-blocks`

### 4. Style checks stay open

The eval labelled facts, not statements, so it says nothing about style checks on a rule (a why in the statement, two facts in one). They aren't decided here. The trials score "one fact per rule" by hand: 27 of 40 sampled rules in consult and 25 of 40 in kuma state one fact. A later ADR can use those reports.

Rules: (bears on) `cmd.triage-blocks`

### Amended 2026-12-07: the hint as built

Proposed 2026-12-07, waiting for review. Built after the 0.3.0 re-run, as decision 1 said (0.3.0 grill Q108). Decision 2 left the `archeion.json` key to the build; this records it and how `triage` feeds the rules.

- **What `triage` gives:** each unit in `triage --json` has `blocks`, one per block, with its first line, `fact` (true or false) and `rule`, the first rule in decision 2's order that set it aside: `empty`, `process`, `lead-in`, `bold-heading`, `image`, `example`, `not-committed` or `labelled`. A likely fact has `rule: null`.
- **Which blocks:** the block parser's paragraphs, list items, tables, code blocks and quotes whose first line is inside the unit. Headings and `Rules:` lines aren't blocks. A block ends where the next one starts, and the rules read its lines as the trials' heuristic did.
- **The same answers as the heuristic the trials froze:** the rules are ported rule for rule. Run on the same input, each labelled repo's settled units and blocks, the two agree on every block, fact and rule alike: 2,123 blocks in seven repos, 496 in Archeion, 458 in isoloop, 61 in i-dot-ai/consult, 544 in kumahq/kuma, 336 in IntersectMBO/UPLC-CAPE, 207 in celestiaorg/celestia-app and 21 in pod-os/PodOS. So decision 3's counts hold for the code as built.
- **The key:** `adr.hints` in `archeion.json`, with five lists of signal words: `empty` (rule 1), `process` (rule 2), `examples` (rule 6), `notCommitted` (rule 7) and `labels` (rule 8). Each list is added to the English defaults, never replacing them, as the other `adr` lists are, and its words are matched as whole words in any case. `archeion check` fails on any other list. It sits under `adr` because it is about reading ADRs, so ADR 0009's "fails on any other key in it" now allows `hints` too. The word counts and the bold-heading length stay fixed: the trials measured those, not other values.
- **On a repo no tuning saw:** pod-os/PodOS, labelled for the 0.3.0 re-run, has 21 blocks in its labelled units, 17 of them facts. The hint sets aside none of the 4 non-facts and loses no fact, so there it neither helps nor hurts.
- **The JSON keeps version 1:** `blocks` is a field added to each unit, and nothing else changed.

Rules: `cmd.config-hint-words`, `cmd.config-adr`

Rules: (bears on) `cmd.triage-blocks`

## Consequences

- The skill gets a reading of each block, not just each unit, and still makes every call itself.
- The hint is only as good as the units `triage` finds. On the 0.2.0 reader, reader recall was 8 of 22 labelled units in consult and 9 of 78 in kuma, so the reader fixes in 0.3.0 matter more than the hint.
- **The limits of the evidence:**
  - The bar is easy to pass. The baseline's recall is 100% by construction, so removing a single non-fact passes it. The gate, written down before the run, is the real test.
  - Only the core has evidence outside the repo it was tuned on. Rules 4 and 8 help only isoloop, and rules 6 and 7 only kuma, so no repo left out of tuning tested them.
  - Widening rule 3 from 3 words to 6 gained mostly in Archeion, the repo that wasn't meant to drive choices. It stayed in the frozen set.
  - Two counts from the held-out pair were seen before the test, though no held-out block or label was: the tuning agent saw their fact totals, and the test's runner printed one labeller's ceiling rows. Neither says which blocks are facts.
  - The labels were settled by an agent, not by the maintainer.
- UPLC-CAPE and celestia-app are spent as a held-out pair. Any change to the rules needs new repos to test it.
- How the skill words its use of the hint is decided when it's built.

## Alternatives considered

- **No hint, the decision only:** the method's fallback if the bar wasn't met. It was met, and the gate too.
- **Shipping only the core:** better evidence outside the tuning repos, but it would have missed the gate on celestia-app, 9 removed of 37.
- **Code blocks as non-facts:** in kuma it removed 52 non-facts and 29 facts. Whether code is a fact depends on whether it shows a shape or one example, which the text doesn't tell apart.
- **Modal verbs** (maybe, might, could): in kuma it removed 1 non-fact and 21 facts, since kuma often states its decisions with "could".
- **Past tense, numbers with units, and tables as non-facts:** each removed about as many facts as non-facts.
- **A fitted model or a language model:** not deterministic, or not explainable in an ADR, against ADR 0009 decision 1.
