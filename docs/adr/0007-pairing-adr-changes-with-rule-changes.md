# ADR 0007: Pairing ADR changes with rule changes

- **Status:** Accepted 2026-11-29 (#14); amended 2026-11-29 (#19); amended 2026-12-02 (#67); clarified 2026-12-06 (#90); amended 2026-12-06 (#90); clarified 2026-12-07 (#94); amended 2026-12-16 (#138, proposed)
- **Date:** 2026-11-29
- **From:** isoloop's Rules workflow (`scripts/rules-pairing/pr.ts`, isoloop ADR 0026 decision 11), which did this for one repo.

## Context

The registry is only worth reading if it moves with its ADRs. An ADR edit that changes a fact and leaves the registry alone makes the registry wrong, and no check of the registry on its own can see that. A rule id that disappears breaks every link to it, and it hides a rule that should have changed status.

[ADR 0002](0002-commands-and-layout.md) decision 9 says `archeion check` validates the pairing when `Rules:` lines are in use, but not how. isoloop built it as its own script, with its ADR cutoff, its label names and its old registry path written into the code. This ADR decides how Archeion does it for any repo, from configuration.

A pairing check needs a point to compare against. `state.json` already holds one: the commit `/archeion update` last processed (ADR 0002 decision 6). This repo squash-merges, so a commit recorded on a PR branch is often gone from `main` after the merge.

## Decision

### 1. A part of `archeion check`

`archeion check` pairs ADR changes with registry changes since a base commit, on top of its other checks. There's no separate command.

Rules: `cmd.pair`

### 2. The base commit

The base is `state.commit` in `state.json`. It has one meaning: the registry matches the ADRs as of this commit. `/archeion update` moves it forward, and so does a passing `archeion check --record`.

When that commit no longer exists after a rebase or squash, the check compares the changes since that commit's date, as `update` does, and says so in its output. `--base <rev>` overrides the stored commit with the merge base of `<rev>` and `HEAD`, for a CI job that knows the exact base of a PR.

Rules: `cmd.pair-base`, `cmd.pair-date-fallback`, `cmd.pair-base-flag`

### 3. Which ADR changes count

An ADR counts when its number is at or above `rulesLinesFrom` in `archeion.json`, or when it has `Rules:` lines before or after the change. When a counted ADR changed since the base, something under `rules/` must have changed too. The check is per change set, not per ADR: it doesn't ask which rules each ADR names.

A repo with no `rulesLinesFrom` and no `Rules:` lines has no ADR pairing; only decision 4 applies.

Rules: `cmd.pair-counted`, `cmd.pair-rules-changed`

### 4. No rule id disappears

Every id and alias in the registry at the base must still be an id or an alias at `HEAD`. A rule that stops holding changes status, and a renamed one keeps its old id in `aliases` ([ADR 0003](0003-the-registry-format.md) decision 4).

Rules: `cmd.pair-ids-kept`

### 5. Two exemptions, as flags

- `--no-rules` lets a counted ADR change without a registry change, for an edit that changes no fact: a typo, a link.
- `--rules-moved` lets ids disappear, for the one change that moves rules to another registry.

Archeion reads no PR labels. A CI workflow that wants labels maps them to these flags. Once `--record` moves the base past the exempted change, later checks don't see it again.

Rules: `cmd.pair-no-rules`, `cmd.pair-rules-moved`

### 6. Read-only unless told to record

`archeion check` writes nothing by default. `archeion check --record` writes the current `HEAD` to `state.commit` after every check passes. A repo that wants CI to record gives that workflow write access and commits `state.json` there. Otherwise the author runs `--record` before pushing and commits the updated `state.json` on the branch.

Rules: `cmd.pair-read-only`, `cmd.pair-record`

### 7. No base, no pairing

When `state.json` is missing or has no commit, the pairing is skipped with a notice that names `archeion check --record`. The rest of the check runs and passes or fails as usual.

Rules: `cmd.pair-no-state`

### Amended 2026-11-29: the history the check needs

Accepted 2026-11-29 (#19).

- **Full history:** the pairing needs the base commit, and for `--base` and the date fallback the history back to it, in the clone. CI checkouts are shallow by default (`actions/checkout` fetches one commit), so the job that runs `archeion check` sets `fetch-depth: 0`. On a shallow clone where the base is missing, the check fails and says to fetch the full history or pass `--base`. A local clone has the full history and needs nothing.
- **No repository:** outside a git repository, or before its first commit, the pairing is skipped with a notice, as decision 7 does without a state commit. The rest of the check runs.
- **The date:** `--record` writes `HEAD`'s commit date next to its id ([ADR 0002](0002-commands-and-layout.md), amended 2026-11-29).

Alternatives considered for shallow clones:

- **Fetching only the base commit** (`git fetch --depth=1 origin <sha>`): cheaper on a very large repo, but it doesn't cover `--base` or the date fallback, and the workflow has to read `state.json` first.
- **Archeion fetching the commit itself:** a check would reach the network and change the clone.
- **Skipping the pairing on a shallow clone:** CI would pass without pairing and nobody would notice.

Rules: `cmd.pair-full-history`, `cmd.pair-no-state`, `cmd.pair-record`

### Clarified 2026-11-29: the date fallback

Accepted 2026-11-29 (#19).

When `state.commit` is gone, decision 2's base is the last commit on `HEAD`'s first-parent history whose commit date is at or before `state.date`. With no `date` in `state.json`, or no such commit, the check fails and says to fetch the full history or pass `--base`.

Rules: `cmd.pair-date-fallback`

### Amended 2026-12-02: pairing per unit

Accepted 2026-12-02 (#67). [ADR 0009](0009-reading-adrs.md) reads what each ADR change did and links every heading unit to the rules that cite it, so the pairing can say which rules a change needs, as this ADR's alternatives left for later.

- **Per unit:** for each counted ADR, each unit that changed since the base, other than cosmetically (ADR 0009 decision 5), needs a change to a rule on its `Rules:` line, or a new id on that line. A change to a rule is any difference in its JSON object. Adding an id to the line answers the misfire this ADR's alternatives noted.
- **A unit with no `Rules:` line,** in an ADR that counts only because other units have one, pairs as before: any change under `rules/` answers it.
- **Outside the units:** changes to Context, Consequences, Alternatives and other sections need no rule change; `archeion triage` lists them. A Status line that ends the ADR needs a change to a rule that cites the ADR.
- **Cosmetic changes need no flag:** an ADR whose changes are all cosmetic passes without `--no-rules`, and `archeion check` prints a line for each ADR it let through this way. `--no-rules` stays for an edit the reading can't tell is cosmetic.

When this ships, `cmd.pair-rules-changed` is superseded by `cmd.pair-per-unit`.

Rules: `cmd.pair-per-unit`, `cmd.pair-cosmetic`, `cmd.pair-rules-changed`

### Clarified 2026-12-06: no `rulesLinesFrom`

Accepted 2026-12-06 (#90). Decision 3 says a repo with no `rulesLinesFrom` and no `Rules:` lines has no ADR pairing. The code gave a missing `rulesLinesFrom` the value `9999`, so an ADR named by date (`20250114-name.md`, number 20250114) counted, and `check` asked for `Rules:` lines in it. The [0.3.0 trials](../trials/method.md) met this in UPLC-CAPE, whose agent set `rulesLinesFrom` to `99999999` to get past it, and in SSW.CleanArchitecture.

- With no `rulesLinesFrom`, or an empty one, no ADR counts by its number: not for pairing, not for `Rules:` lines and not in `archeion triage`. An ADR with `Rules:` lines still counts.

Rules: `cmd.pair-counted`

### Amended 2026-12-06: past events are append-only

Accepted 2026-12-06 (#90). Settled in the 0.3.0 grill (Q99). In the baseline of the 0.3.0 trials, agents rewrote past events in place: in kuma, 11 rules had their `decided` and `rejected` events retyped as `proposed`, and one event was deleted; in consult, about 18 rules had theirs retyped. The history was lost, and `check` passed, because decision 4 keeps only ids.

- **Kept events:** every event a rule had at the base is still on it at HEAD with the same `type` and `date`. Its `ref`, `why` and `prev` may change: a ref is repointed when an ADR moves, and a why may be reworded. The rule is found by its id or an alias. Events are compared as a set, not by position, so a missed event added later with its true date may sit anywhere in the list.
- **Corrections:** a past event that was recorded wrong is changed or removed only with a `corrected` event that names it in `corrects` ([ADR 0003](0003-the-registry-format.md), amended 2026-12-06). Each `corrects` excuses one past event. The record keeps what the event was, and review sees the correction in the diff.
- **Every repo:** this runs whenever there's a base, as decision 4 does, so it covers a repo with no `Rules:` lines too. In decision 3, "only decision 4 applies" now reads "only decision 4 and this amendment apply". `--no-rules` and `--rules-moved` don't lift it.

Alternatives considered:

- **A flag, as with `--rules-moved`:** it lasts one run and leaves no trace in the registry, and a CI job that maps a label to it would let any PR rewrite history.
- **A `corrected` event with no `corrects`, lifting the check for its rule:** the skill already asks for `corrected` events for other reasons, so one would switch the protection off without saying which event changed.
- **Matching events by position:** a missed event added later with its true date lands mid-list, and would fail.

Rules: `cmd.pair-events-kept`

### Clarified 2026-12-07: saying what was compared

Accepted 2026-12-07 (#94). Settled in the 0.3.0 grill (Q106). In the re-run of the [0.3.0 trials](../trials/method.md), the harness ran `check` against the base the agent had just recorded, so there was nothing to compare and the append-only check of the amendment above never ran. Every step passed, and nothing showed that the pass compared nothing.

- After the pairing, `check` prints a notice naming the base it paired against (its commit, and how it was found when that wasn't `state.json`'s commit) and how many files under the ADR folder changed since. With no base, decision 7's notice now ends "no base: nothing compared". Neither notice fails the check.

Rules: `cmd.pair-base-note`

### Amended 2026-12-16: a renamed ADR in pairing

Proposed 2026-12-16, waiting for review. Settled in the 0.5.0 grill (question 236). [ADR 0003's amendment of 2026-12-16](0003-the-registry-format.md#amended-2026-12-16-refs-at-the-base-as-built) says that a retitled ADR git sees as a rename is the same file, and its refs hold. Pairing doesn't follow the rename. In the 63 stored steps of the 0.5.0 replays, git sees no rename between two ADR files with the same number, so this is recorded as a known limit, with no code change.

**Known limits:**

- **A renamed ADR is paired as removed and added.** Pairing compares a file with the same path at the base, so a retitle or a move to `<n>-<name>/README.md` fails `pairing.unpaired` for each decision, though its refs hold. Each rule citing it needs an event, or the run needs `--no-rules`.

Rules: (bears on) `cmd.pair-per-unit`

## Consequences

- Pairing works locally and in any CI, with no base ref to configure. A PR job can still pass `--base` for an exact range.
- After a squash merge the base is usually found by date. The squashed commit falls inside the range, and its ADR and rule changes pair with each other, so it still passes.
- The check is coarse: one rules change pairs with every counted ADR change in the range. An ADR edit can slip through next to an unrelated rule edit; review catches that until a per-ADR check exists.
- isoloop's fallback to its old `docs/rules` folder isn't carried over: Archeion reads the registry only from its configured folder. isoloop drops `scripts/rules-pairing/` and its Rules workflow when it moves to a release with this check.

## Alternatives considered

- **A separate `archeion pair` command:** one more command to learn, and ADR 0002 already puts pairing in `check`.
- **A base ref only, such as `origin/main`:** it needs CI to pass the right ref, and a local run before a push has none.
- **CI writing the commit by default:** every repo would need push rights for CI and a commit on `main` after each merge.
- **Archeion reading PR labels:** that ties it to one host's API, and a local run has no labels.
- **A second `checked` field next to `state.commit`:** two "since" points that can disagree about where the registry is up to date.
- **Pairing per ADR now:** each changed ADR would need changes to the rules its `Rules:` lines name. It catches more, but it misfires on an edit that adds a new rule id. It can follow once there's data on what the coarse check misses.
