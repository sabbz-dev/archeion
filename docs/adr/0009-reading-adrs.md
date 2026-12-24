# ADR 0009: Reading ADRs

- **Status:** Accepted 2026-12-02 (#67); clarified 2026-12-02 (#68); amended 2026-12-02 (#69); clarified 2026-12-02 (#71); amended 2026-12-02 (#73); clarified 2026-12-02 (#74); clarified 2026-12-03 (#75); amended 2026-12-06 (#89); amended 2026-12-14 (#121); amended 2026-12-16 (proposed); amended 2026-12-23 (#147, proposed)
- **Date:** 2026-12-02

## Context

Turning ADRs into rules is the skill's job, and today all of it is the model's judgement: which parts of an ADR are decisions, what a change to an ADR did, which rules it touches. The CLI checks the registry's shape, that refs open and that `Rules:` lines name rules that exist, but it can't say whether the registry matches what the ADRs say. Two runs of `/archeion init` on the same ADRs can give different rules, and the only guard is the reviewer.

The CLI reads ADRs with about 150 lines of regular expressions in `src/registry.ts`, a line at a time: headings and their anchors, code fences, `Rules:` lines and decision units. It sees no blocks (list items, paragraphs, tables), ties no indented line to the item above it, and never compares two versions of an ADR. Pairing ([ADR 0007](0007-pairing-adr-changes-with-rule-changes.md)) only knows that a file changed.

The design was grilled on 2026-12-02 (questions 1 to 27), with two measurements:

- **How ADRs are written,** across isoloop's 25 ADRs (483 rules) and Archeion's 8 (187 rules):
  - Of 50 sampled rules, 30 combine 2 or 3 sentences of one list item or paragraph, usually without the sentence that gives the why. 9 match one sentence, 7 one list item, 2 a table row, and none a single clause.
  - ADRs are mostly edited in place: 98 of the 112 commits to isoloop's ADRs and 22 of the 25 to Archeion's change an existing file. Some edits only move a Status line from Proposed to Accepted; one changed a value without a note.
  - isoloop marks about 78 amendments inline, as `(amended DATE…)` inside a list item, against 22 amendment headings. Archeion uses 47 headings and 3 inline notes.
  - 51 of isoloop's 64 `rejected` events cite `#alternatives-considered`.
- **What exact checks would find** in the two registries today:
  - Values don't tell a clarification from an amendment. 20 of Archeion's 29 `clarified` events and 10 of isoloop's 11 change a backticked value or a number, since a clarification often adds detail, while 31 of Archeion's 70 `amended` events keep every value.
  - No `prev` equals the statement after its event.
  - The link between refs and `Rules:` lines has about 15 mismatches across Archeion's 107 heading units and 27 across isoloop's 124, counted by a script that follows ADR 0003's units, not by the check itself.

## Decision

### 1. Deterministic, and a gate only where exact

Archeion reads ADRs with heuristics in its own code: no model, no network and no natural-language library, so the same files always give the same reading. A reading decides the outcome of `archeion check` only when it can be stated exactly: the link between refs and `Rules:` lines fails it (decision 4), and cosmetic and status changes decide what pairing asks for (decision 5, and [ADR 0007](0007-pairing-adr-changes-with-rule-changes.md), amended 2026-12-02). Every other reading, such as whether a change reworded a unit or changed it, only guides the skill, through `archeion triage` (decision 6).

Rules: `cmd.adr-reading`

### 2. Archeion's own block parser

ADRs are read by a block parser in `src/adr.ts`, written in TypeScript like the rest of the CLI, for the subset of Markdown ADRs use: ATX headings, fenced and indented code, list items nested by indentation with their continuation lines, paragraphs, tables and blockquotes. The package keeps no runtime dependency, and the parser has no native or WebAssembly part.

Heading anchors, `Rules:` lines and decision units all come from that one reading. `slug`, `headingText`, `readAnchors`, `readRulesLines` and `unruledSections` move into `src/adr.ts` on top of it, and their tests pass unchanged. Source documents are read by the same parser.

Rules: `fmt.adr-parser`

### 3. Units, inline notes and section kinds

Decision units stay as [ADR 0003](0003-the-registry-format.md) decision 10 defines them. Two readings are added:

- **Inline notes:** inside a decision, a note that opens with `(amended` or `(clarified` and a date, in any case and with or without emphasis, is a sub-unit of that decision, and so is a paragraph that opens with `Amended` or `Clarified` and a date. It shares the decision's `Rules:` line, as the skill already says.
- **Section kinds:** each `##` section has a kind from its heading: `context`, `decision`, `consequences`, `alternatives` (a heading that starts with "Alternatives", "Options" or "Not taken") or `other`.

Rules: `fmt.inline-notes`, `fmt.section-kinds`

### 4. Refs and `Rules:` lines agree

For each heading unit in a counted ADR (as ADR 0003 decision 10 defines them: the numbered `###` headings, or each `###` when none is numbered, and every heading that says amended or clarified), `archeion check` fails in either direction:

- an id on the unit's `Rules:` line belongs to a rule with no event citing the unit's anchor;
- an event cites the unit's anchor, and its rule's id isn't on the unit's `Rules:` line.

A unit that is a numbered list item has no anchor, so it isn't checked, and neither is a ref to an anchor that isn't a unit, such as `#decision` or `#alternatives-considered`. A mismatch is put right by an event on the rule that cites the unit, or by taking the id off the line. The check fails from the release it ships in, with no warning period: Archeion's mismatches are fixed in the PR that adds it, and isoloop's when it upgrades.

Rules: `cmd.check-rules-link`, `cmd.check`

### 5. What an ADR change did

To compare an ADR with its version at a base, Archeion reads the base version with `git show <base>:<path>`, parses both, and matches units by anchor, or by number for list items. It never parses `git diff` output. Each changed unit gets one kind:

- **`cosmetic`:** the unit's values (its backticked spans and numbers) are identical byte for byte, and outside them only whitespace, punctuation, case or link targets changed.
- **`reworded`:** the words changed, and the values are identical.
- **`changed`:** a value was added, removed or altered.
- **`added`** or **`removed`:** the unit is new, or gone.

Lines outside the units are read too. A Status line that moves between Proposed and Accepted, a Date line and a `Rules:` line are cosmetic. A Status line that ends the ADR (superseded, rejected or deprecated) is a change of kind **`status`**.

Only `cosmetic` and `status` are exact. `reworded` and `changed` guide the skill towards a `clarified` or an `amended` event, and nothing fails on them.

Rules: `cmd.change-kinds`, `cmd.change-cosmetic`

### 6. `archeion triage`

`archeion triage [--since <rev>] [--json]` prints what the skill needs to bring the registry in step, for every counted ADR:

- its units and inline notes, each with the ids on its `Rules:` line and the rules whose events cite it;
- the mismatches of decision 4;
- the items under an `alternatives` section, as candidates for `rejected` rules;
- with `--since`, each changed unit and its kind, and the changes outside units;
- every block the parser couldn't place, such as a setext heading or an HTML block, with its lines, so nothing is skipped without anyone seeing it. `archeion check` says nothing about them.

Without `--since`, it uses the base pairing uses: the commit in `state.json`, or its date when the commit is gone. The JSON carries `"version": 1` and is read only by the skill of the same version; it isn't part of the registry format.

Rules: `cmd.triage`, `cmd.triage-base`, `cmd.triage-unparsed`, `cmd.triage-json`

### 7. The skill starts from `triage`

`/archeion init` and `/archeion update` start from `archeion triage --json`. Every unit it lists either gets rules or events, or appears in the PR body as an open point with the reason it has none.

Rules: `cmd.skill-triage`

### 8. Left for ADR 0010

Which blocks of a unit state a fact, and style checks on a rule's statement (a why in it, two facts in one), are decided in ADR 0010, after an eval shows how well heuristics do on real ADRs. They work on blocks (a list item or a paragraph), not sentences, since most rules combine sentences of one block. The signal words are English by default and a repo can change them in `archeion.json`; the key is designed there.

Rules: `cmd.triage-blocks`

### Clarified 2026-12-02: what the fixture settled

Accepted 2026-12-02 (#68). Labelling the fixture on real ADRs (#68) found cases this ADR's text didn't cover, grilled as questions 28 to 33.

- **Acceptance lines are cosmetic:** inside an amendment, "Proposed DATE, waiting for review." becoming "Accepted DATE (#N)." is cosmetic, like the Status line, though it adds a number.
- **The Status line is a log:** any change to it is cosmetic unless it adds superseded, rejected or deprecated, which is a `status` change.
- **A nested unit's `Rules:` line is its own:** a `Rules:` line inside a unit nested in another (a `####` amendment inside a `###` decision) belongs to the nested unit only.
- **A numbered heading that says amended stays a decision:** `### 10. … (amended DATE)` is decision 10 with an inline note, not an amendment unit.
- **A unit with no fact of its own** marks its line ``Rules: (bears on) `id` ``, naming the rule it bears on most directly. The forward direction of decision 4 skips such a line; the backward direction still applies.
- **`triage` takes `--base <rev>`,** with the same meaning as `check --base`: the merge base of `<rev>` and `HEAD`.

Rules: `cmd.change-cosmetic`, `fmt.nested-rules-lines`, `fmt.inline-notes`, `fmt.bears-on`, `cmd.check-rules-link`, `cmd.triage`, `cmd.triage-base`

### Amended 2026-12-02: ADRs in other templates

Accepted 2026-12-02 (#69). The decisions above were measured on two repos by one author. A survey of 960 ADR files in 21 public repos (Nygard and adr-tools, MADR 2 to 4, log4brains, Tendermint and Cosmos, GOV.UK, Backstage, Airflow, JabRef, Mozilla and others) found that decision 3's units leave 79% of them with none. In 70% of real decision sections the decision is prose and plain lists, with no `###` heading and no numbered item. Status is a `## Status` section in 376 files, front matter in 182 and absent in 276, against 66 `Status:` bullets. No repo writes dated amendment headings; they change ADRs through changelogs, "Amended by" links and edits in place. Grilled as questions 34 to 49.

- **Markdown in other templates, in 0.2.0:** one reader, with no named templates. RST and AsciiDoc (6% of the files) and ADRs in subfolders of the ADR folder are not read.
- **The decision section** is the `##` heading "Decision", "Decisions" or "Decision Outcome". "Decision Drivers" is not.
- **A decision section with no sub-structure is one unit:** units are still the numbered `###` headings, otherwise the numbered items with a bold lead, otherwise the other `###` headings. When the section has none of these, the whole section is the unit, with the section's anchor, and its `Rules:` line goes at its end. That anchor is then a unit anchor for decision 4 and for pairing.
- **A numbered item is a unit only with a bold lead** (`1. **…**`), and is matched across versions by the lead's text, since numbers restart. Plain numbered items are steps or requirements, and stay in the unit around them.
- **Not units:** under the decision section, `###` headings for consequences, positive or negative consequences, confirmation, pros or cons are sections of their own kind.
- **Alternatives** also include headings that start with "Alternative", "Considered Options", "Pros and Cons of the Options", "Rejected" or "Solution Space".
- **Status** is read from front matter, a `## Status` section, or a `Status:` bullet or line, with emoji removed. An ADR with no status has no status readings and nothing fails for it.
- **Front matter** between `---` lines at the top is read as flat `key: value` pairs; only `status` and `date` are used, and nested YAML is listed as unparsed. There's no YAML library.
- **Change markers of the whole ADR:** "Amends", "Amended by" and "Superseded by" links, and dated items in a `## Changelog` section or a `Changelog:` list. `triage` lists them with their dates; pairing ignores them, since the edit they describe is inside a unit, which pairing already sees.
- **More inline notes:** inside a unit, an "Update from DATE:" note or an "UPDATE DATE" heading is an inline note of that unit.
- **Configuration:** `archeion.json` may have an `adr` key with lists `files`, `decision`, `alternatives` and `notUnits`, each added to the built-in defaults, never replacing them. `archeion check` fails on any other key in it.

When this ships, `fmt.rules-lines-sections` is amended to match.

Rules: `fmt.decision-section`, `fmt.whole-section-unit`, `fmt.bold-items`, `fmt.not-units`, `fmt.section-kinds`, `fmt.status-forms`, `fmt.front-matter`, `fmt.change-markers`, `fmt.inline-notes`, `cmd.config-adr`, `fmt.adr-scope`, `fmt.rules-lines-sections`

### Clarified 2026-12-02: the reader as built

Accepted 2026-12-02 (#71). Built in #70; these are the details that build settled.

- **A whole-section unit needs text of its own:** a decision section becomes one unit only when it has text before its first sub-heading. A section that holds only amendment headings has no decision unit of its own. The large test fixture has such ADRs.
- **A `(bears on)` line can sit beside a plain `Rules:` line** in the same unit. A unit that decides its own rules can also name, on a second line, rules another ADR decided and it only touches. ADR 0008's page rounds name the design-system rules ADR 0006 decided this way, and ADR 0006 names a rule of ADR 0008's.
- **An `UPDATE DATE` heading** under the decision section is an inline note of the unit around it, not a unit.
- **`adr.files`** is read with the file patterns of ADR 0003, amended 2026-12-02, not before.

Rules: `fmt.whole-section-unit`, `fmt.bears-on`, `fmt.not-units`

### Amended 2026-12-02: headings hold their items

Accepted 2026-12-02 (#73). Grilled as questions 50 to 53 after comparing the reader's units with the rules both registries cite. As first written, the unit order put bold items before other `###` headings, so a decision section written as `### Two parts`, `### One folder` with bold items inside (ADR 0002, and many of isoloop's) read as its items, which have no anchor. The headings the rules cite weren't units, and the two-way check couldn't see those ADRs: 11 of Archeion's 303 citations and 112 of isoloop's missed. Read this way, all 303 of Archeion's land on a unit, and 376 of isoloop's 510; most of isoloop's rest cite `#decision` or an alternatives section.

A blind check followed, questions 54 to 57. Five model agents labelled 79 ADRs without seeing this ADR or the reader: 6 from each of 10 public repos (adr-tools, MADR, log4brains, CometBFT, Cosmos SDK, Backstage, JabRef, GOV.UK AWS, Mozilla FxA, Arachne), Archeion's 9 and 10 of isoloop's. Each listed the separate things its ADRs decide, their status, later changes and rejected options; a script compared that with the reader. With the changes below, the labelled decisions that fall inside a unit are 158 of 235 in the public sample, 389 of 389 in Archeion's and 285 of 287 in isoloop's (151, 389 and 249 before). The status reads the same in 36 of 36 public files, and the changes the labellers found are all read in the public files. Of the public misses, 48 sit under Tendermint's "Detailed Design", which their Decision section points to. Two agents labelled 15 files each and listed 110 and 88 decisions, 83 of them the same, so how finely to split a decision is partly a judgement call. The check also found that files with Windows line endings lost their changelog and status. The labels quote third-party text and stay out of the repo; the method is above, to run again.

- **Bold items count only directly under the decision section:** the order is numbered `###` headings, otherwise bold items before the section's first `###`, otherwise the other `###` headings, otherwise the whole section. Items inside a `###` belong to that heading's unit, so a change to one of them is a change to the heading's unit when pairing.
- **Lead text is a unit of its own:** when the units are `###` headings and the section has text before its first one, that text is one more unit, with the section's anchor, like a whole-section unit. It is often the main decision ("We will add a `cache` module …"), with the headings giving its parts.
- **A `###` named like an alternative isn't a unit:** under the decision section, a heading starting with a built-in alternatives name (Alternative…, Options, Rejected, Not taken, …) or one under `adr.alternatives` is not a unit, like the consequences headings.
- **"Detailed Design" isn't a decision name by default:** in the sample it holds open options as well as choices. A repo whose Decision section points to it adds it under `adr.decision`.
- **The skill proposes the `adr` key, the CLI stays deterministic:** when `archeion triage` finds many ADRs with no units, the skill reads a few and proposes `adr` names for the maintainer to accept. The CLI uses no model.
- **Two files, one number:** `0007-a.md` and `7-b.md` in one folder are an error naming both, since a ref couldn't tell them apart (built in #72).

Rules: `fmt.whole-section-unit`, `fmt.not-units`, `fmt.adr-files`, `cmd.skill-adr-config`

### Clarified 2026-12-02: change kinds as built

Accepted 2026-12-03 (#74). Built in #74; these are the details that build settled.

- **A unit's text is its own:** a unit's lines less the units nested in it, so a new amendment inside a decision is an added unit and leaves the decision unchanged.
- **List and heading numbers aren't values,** and neither are link targets: renumbering items, or a link whose target holds a number, doesn't make a change `changed`.
- **The `## Status` section is the status:** any change in it, such as an added "Amended by" link, is read as the Status line is, cosmetic unless it adds superseded, rejected or deprecated.
- **Outside the units, the parts are the text before the first `##` and each `##` section,** less the units, the status and the Date line. A new or removed part is `added` or `removed`.
- **A change to a rule is a change to its JSON object;** reformatting the file is not one.

Rules: `cmd.change-kinds`, `cmd.change-cosmetic`, `cmd.pair-per-unit`

### Clarified 2026-12-03: triage as built

Accepted 2026-12-03 (#75). Built in #75; these are the details that build settled.

- **Every ADR, not only counted ones:** `init` runs `triage` before any ADR has a `Rules:` line, so it lists every ADR and marks whether `check` counts it. `withoutUnits` names the ADRs it found no units in, for the skill's proposal of the `adr` key.
- **The working tree against the base:** the base side comes from git, the other from the files as they are, so ADR edits not yet committed show. An ADR is `added`, `changed` or `removed` since the base, or unchanged.
- **No registry yet is not an error:** while `init` hasn't written a readable registry, `triage` lists the ADRs with no rules and says so.
- **The alternatives** are the top-level items and the sub-headings under each alternatives section.
- **The text output** shows in full each ADR that changed or has a mismatch, and the rest one line each; the JSON has everything.

Rules: `cmd.triage`, `cmd.triage-base`

### Amended 2026-12-06: dated updates and design sections

Accepted 2026-12-06 (#89). Settled in the 0.3.0 grill (Q91, Q93 and Q96) from the baseline trials of 0.2.0 on four outside repos. The 2026-12-02 amendment found no repo that writes dated amendment headings. One trial repo does: of the 26 amendment and clarification units its labellers marked in the four repos, 20 are `##` and `###` headings that open with a word such as Update, Refinement or Revision and carry a date, or the sub-headings under them, and 0.2.0 read 1 of them. Two of the four repos put their decisions under "Design" or "Detailed Design", which 0.2.0 read only when the repo named them under `adr.decision`.

- **Dated update headings are units:** a heading at any level that opens with Update, Updated, Updates, Refinement, Amendment, Addendum, Revision, Follow-up, Note or Clarification, and holds a date, is a unit wherever it is, like a heading that says amended or clarified. It is a clarification when it opens with Note or Clarification, and an amendment otherwise. Without a date it is an ordinary heading. This replaces the 2026-12-02 clarification's reading of an `UPDATE DATE` heading under the decision section as an inline note.
- **An update heading reads like a decision section:** its sub-headings one level down are units of the same kind, with the same exclusions as under the decision section (consequences, alternatives and `adr.notUnits` headings aren't units). Its text before them is one more unit, with its anchor. With no such sub-headings, the heading and everything under it is one unit. Headings that say amended or clarified keep holding everything under them, as before.
- **A dated note outside the units is a unit:** a paragraph, list item or blockquote that opens with one of those words, or with `Amended` or `Clarified`, and then a date, is a unit of its own when no unit holds it. A list item takes the lines nested in it. It has no anchor, so it is matched across versions by its kind and lead (`Note (2025-11-15)`), and decision 4 doesn't check it. Its `Rules:` lines follow it, after blank lines. Inside a unit, the Update, Amended and Clarified forms are that unit's inline notes, as before, and the others are part of its text. Notes in the status and the changelog stay the status and change markers.
- **"Design" and "Detailed Design" are decision sections:** the `##` heading that is exactly one of them is a decision section by default, as "Decision" is, so a repo no longer names them under `adr.decision`. A heading that only starts with "Design", such as "Design Goals", isn't one. This replaces the 2026-12-02 amendment's "'Detailed Design' isn't a decision name by default": in the four repos the sections held decisions the labellers marked, and in the 79-ADR check corpus they raise the public decisions inside a unit from 158 of 235 to 204 of 235. Of the 24 decision units that adds there, 7 hold no labelled decision, which is the cost that bullet named.
- **Headings still hold their items:** bold-lead bullets (`- **Lead.** …`) under the decision section stay inside its unit. In the 79-ADR corpus, 4 ADRs have two or more such bullets directly under a decision section. In 3 of them the bullets are lead text before `###` units, and only 1 is read as one whole-section unit. That is too rare to change the rule.

Measured with the reader alone against the four repos' settled labels, as the trials count reader recall (a labelled unit is found when a reader unit starts inside it), with no `adr` key: i-dot-ai/consult 8 to 9 of 22, kumahq/kuma 9 to 26 of 78, IntersectMBO/UPLC-CAPE 20 to 39 of 57 (amendments 1 to 20 of 20) and celestiaorg/celestia-app 7 to 17 of 50. These repos are the ones the change was written from, so the numbers are an upper bound; the 0.3.0 re-run measures it on a fifth repo. In the survey's 939 files, it reads 7 more amendment units, all on dated updates, and 170 more decision units under the two design names. Archeion's 9 ADRs and isoloop's 27 read exactly as before, so their `check` doesn't change.

Rules: `fmt.update-headings`, `fmt.dated-notes`, `fmt.decision-section`, `fmt.inline-notes`, `fmt.not-units`, `fmt.rules-lines-sections`

### Amended 2026-12-14: triage for cheaper updates

Accepted 2026-12-14 (#121). [ADR 0012](0012-cheaper-agent-runs.md) changes decision 6: what `triage --json` carries for a changed unit, a `--changed` flag, a line in the text output when there is nothing for an agent to do, and `"version": 2`. The details are there.

Rules: (bears on) `cmd.triage`, `cmd.triage-json`

### Amended 2026-12-16: the update work list

Proposed 2026-12-16, waiting for review. [ADR 0012](0012-cheaper-agent-runs.md#amended-2026-12-16-the-update-work-list) adds to decision 6 a `work` list in `triage --json --changed`, printed one item a line, and the skill's update walks it (decision 7). The details are there.

Rules: (bears on) `cmd.triage`, `cmd.skill-triage`

### Amended 2026-12-23: a shorter work list

Proposed 2026-12-23, waiting for review. [ADR 0013](0013-a-fall-told-from-noise.md) changes decision 6: `triage --json` goes to `"version": 3`, and `triage --json --changed` [carries what the update's opening looks up](0013-a-fall-told-from-noise.md#5-fewer-calls-one-line-to-open-one-to-close) and [a shorter list](0013-a-fall-told-from-noise.md#7-a-shorter-work-list). The details are there.

Rules: (bears on) `cmd.triage`, `cmd.triage-json`

## Consequences

- `archeion check` fails on mismatches that pass today. The PR that adds decision 4 fixes Archeion's; isoloop fixes its own when it moves to the release with this check, during its planned trial.
- Pairing works per unit ([ADR 0007](0007-pairing-adr-changes-with-rule-changes.md), amended 2026-12-02), and a cosmetic edit no longer needs `--no-rules`.
- The skill no longer decides what to look at, only what each unit means. Two runs can still word rules differently, but neither can skip a unit without saying so.
- The parser handles CommonMark's edge cases only as far as real ADRs need them. What it can't place is listed, not guessed at. If the subset ever stops being enough, a library can go behind the same interface.
- The work lands in this order, each step a PR: this ADR; a hand-labelled fixture in `test/fixtures/adr/` (excerpts and before and after pairs from Archeion's ADRs and their history, plus written edge cases, each with an `expected.json` the maintainer reviews); the parser and decision 4; decision 5 and the pairing amendment; then `triage` and the skill. isoloop's ADRs are measured against the classifiers, not copied into this repo.
- It ships as 0.2.0: a new command and a stricter `check`.

## Alternatives considered

- **A model as the classifier:** not deterministic, needs a key and a network, and can't run in `check`. The skill already supplies a model's judgement; the classifiers check it and narrow what it has to judge.
- **A Markdown library** (micromark or mdast): full CommonMark, but Archeion's first runtime dependency, installed on every `npx`.
- **oxc:** its parser reads only JavaScript and TypeScript. oxfmt formats Markdown with a bundled copy of Prettier's parser, but that isn't public API, and oxfmt is a development tool.
- **The parser in Rust,** as native binaries or WebAssembly: a build for every platform on every release, or a Rust toolchain and glue code, for speed nothing needs. `archeion check` runs in 57 ms on this repo, parsing included.
- **Failing a `clarified` event whose values changed:** it would fail about 30 correct events in the two registries.
- **Checking `prev` against the statement before it:** it found nothing in either registry.
- **Parsing `git diff` hunks:** hunks follow lines, not units, and break when text moves.
- **A warning period for decision 4:** isoloop is the only other user, and before 1.0 a release of warnings costs more than it saves.
- **Classifying sentences:** 41 of 50 sampled rules don't match one sentence.
