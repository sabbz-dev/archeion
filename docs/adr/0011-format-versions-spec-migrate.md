# ADR 0011: Format versions, the spec and migrate

- **Status:** Accepted 2026-12-07 (#100); amended 2026-12-08 (#105); amended 2026-12-08 (#105); amended 2026-12-08 (#105); amended 2026-12-08 (#105); amended 2026-12-08 (#109); amended 2026-12-09 (#118); amended 2026-12-19 (#144, proposed)
- **Date:** 2026-12-07

## Context

0.4.0 is the release where outside people are asked to test Archeion. A tester puts work into their registry, so from 0.4.0 that registry has to survive every upgrade. The [roadmap](../roadmap.md) gives 0.4.0 a format version, a published JSON Schema, a written spec and `archeion migrate`. The 0.4.0 grill (questions 112 to 127, accepted 2026-12-07) settled what those are. These facts, read at 0.3.0-next.1, drove it:

- **Nothing says which format a registry is in.** No version field exists in `archeion.json`, the rules files, `state.json` or `web/rules.json`. Only `triage --json` carries a version, and [ADR 0009](0009-reading-adrs.md#6-archeion-triage) keeps that JSON out of the format.
- **An older CLI can't read a newer config.** An unknown `archeion.json` key stops every command, not only `check`, so every CLI up to 0.3.0-next.1 stops on a new key before it does anything.
- **The format has changed 21 times since 0.1.0,** without renaming or removing a field or changing the six statuses or the twelve event types:
  - 5 new checks that fail stored data;
  - 2 reader changes that change which ADR text counts;
  - 1 check that only affects the next change;
  - 1 changed default;
  - 5 additions;
  - 6 relaxations;
  - 1 new file Archeion owns.
- **Some fixes need more than the JSON.** Of the changes that fail old data, 3 need the host's ADR text, 3 need git history and 5 need a person's or an agent's judgement.
- **The roadmap's own rule was broken.** "Versioning until 1.0" says a format change ships with a migration, or it doesn't ship. 0.2.0 and 0.3.0 shipped checks that fail old registries, with upgrade notes and no migration.
- **The format is written down in five places:** ADR 0003 with its amendments (and parts of ADRs 0002, 0004, 0006, 0007, 0009 and 0010), the README, the skill's "The format" section, isoloop's hand-written `rules/schema.json`, and Archeion's own `fmt.*` rules.
- **The one schema has drifted.** isoloop's `rules/schema.json` rejects ref forms that have been valid since 0.1.0 or later, such as `adr/7#x`, `0.1.0` and `owner/repo#1`, and has no `corrects`.
- **Rules files can't carry `$schema`.** They, `concepts.json` and `keywords.json` are top-level arrays, so an editor can only bind a schema to them by path.

## Decision

### 1. What the format is

The format is:

- `archeion.json`;
- the JSON in `rules/`: the rules files, `concepts.json` and `keywords.json`;
- `state.json`;
- the ADR-side contract: the `Rules:` lines in the host's ADRs, `(bears on)` lines included, and the `adr` key that tells the reader how to read them.

Files Archeion generates, `rules/README.md` and `web/`, are not part of it.

A format change is any release that rejects a registry the release before it accepted. New checks and reader changes count, not only renamed fields. With that definition, format v2 and v3 are expected before 1.0.

Rules: `fmt.format-scope`, `fmt.format-change`

### 2. A format version

`archeion.json` carries `formatVersion`, an integer. Format 1 is what 0.4.0 writes. A registry without the key is format 0, the format of 0.1.0 to 0.3.x.

For one minor after a format change, a release also reads the format before it, with a notice that names `archeion migrate`. On any other older format, every command fails and says to run `archeion migrate`. On a newer one, every command fails and says to upgrade Archeion.

0.3.0 already recognises the key: a `formatVersion` of 1 or more makes it say the registry needs Archeion 0.4.0 or later, instead of failing on an unknown key.

Rules: `fmt.format-version`, `cmd.format-version-previous`, `cmd.format-version-mismatch`, `fmt.format-version-guard`

### 3. `archeion migrate`

`archeion migrate` takes a registry from the format it finds to the CLI's own, one version at a time, so a v0 registry goes to v1 now and through each later version in one run. Running it again changes nothing.

- **What code can do, it does.** It rewrites the registry files and writes `formatVersion`.
- **What needs judgement is a to-do.** Some changes need the host's ADR text, git history or a decision, such as a `Rules:` line that disagrees with the events citing its heading. `migrate` prints these as a to-do list, also as `--json`, for the maintainer or their agent. Each item is also an `archeion check` failure, so nothing is lost when the terminal closes, and no to-do file is left behind. `formatVersion` is written even while items are pending.
- **Dry runs anywhere.** `--dry-run` writes nothing and works on a dirty tree and in CI. Without it, `migrate` needs a clean git tree, so its changes are one reviewable diff.
- **Limits.** It changes only files in the Archeion folder. It never edits ADRs and never rewrites past events, so the migration commit passes pairing's append-only check.

Its test fixtures are isoloop's registry at each past release, plus synthetic cases we write. The trial registries (consult, kuma, UPLC-CAPE, celestia-app, PodOS) run as a local corpus and are never committed. A tester's registry is used only with their permission.

Rules: `cmd.migrate`, `cmd.migrate-todo`, `cmd.migrate-dry-run`, `cmd.migrate-scope`

### 4. JSON Schemas

The npm package ships a JSON Schema for each format file under `schema/v1/`. Each schema's `$id` is `https://sabbz.dev/archeion/schema/v1/<file>.json`. The URL is served from 0.6.0, with the site. Until then, editors use the copy in `node_modules`.

The schemas are generated from the code's own constants: the field lists, statuses, event types and ref patterns. `archeion check` stays the validator, with no schema library ([ADR 0003](0003-the-registry-format.md#8-concepts-and-files)). A test checks that the schemas and `check` agree on every fixture, so the schema can't drift as isoloop's did. isoloop drops its hand-written schema.

`archeion.json` can point at its schema with `$schema`. Rules files are arrays and can't, so the docs show how to bind them by path.

Rules: `fmt.schemas`
Rules: (bears on) `fmt.json`

### 5. The spec

`docs/spec.md` is the reference for format v1: every file, field, status, event type, ref form and check, and the order in which closing events may follow each other. ADRs stay the history of why. The README's format section and the skill's "The format" section shrink to a summary and a link.

Rules: `layout.spec`
Rules: (bears on) `layout.docs`

### 6. No seventh status

A rule that shipped and was later taken out stays `withdrawn`. Format v1 keeps six statuses. `build` derives a label, "removed", for a `withdrawn` rule whose last closing event came after it shipped, and shows it on the page, in `web/rules.json` and in the rules README. The label isn't stored, so the format doesn't change.

This settles the open point in [ADR 0003](0003-the-registry-format.md#amended-2026-12-07-a-closed-rule-has-a-closed-status). It's settled before v1 freezes the status set, because adding a status later would be a format change.

Rules: `fmt.removed-label`
Rules: (bears on) `fmt.statuses`, `fmt.closed-status`

### 7. Closing events in a row

Two different closing events may follow each other, such as `superseded` then `removed`. The same closing event twice in a row fails, as 0.3.0 already checks. Format v1 keeps this, and the spec lists the orders.

Rules: (bears on) `fmt.no-repeat-close`

### 8. What the format leaves out

- **Git history is required.** Refs to deleted ADRs, `state.json`'s commit and the append-only check all read the repo's history. The spec says so: a registry that is valid in a full clone can fail in a shallow one, or after history is rewritten.
- **`web/rules.json` is not part of the format.** Hosts read it, so it gets its own version or is marked unstable. Which of the two is decided when it's built.
- **`triage --json` is for the skill only.** It keeps its own version and makes no promise to anything else.

Rules: `fmt.git-history`
Rules: (bears on) `cmd.triage-json`, `cmd.build`

### 9. CLI deprecations

From 0.4.0, a command, flag or output that is going away or changing keeps working for one minor and prints a warning first. Format changes follow decisions 2 and 3. Before 1.0, a minor may still break the CLI, but only after that warning. A patch only fixes.

Rules: `cmd.deprecation`, `cmd.cli-surface`

### 10. What testers are told

Testers are recruited after 0.4.0 ships. They're told:

- every format change ships with `migrate`, which rewrites the registry files, and decisions about their ADRs arrive as a list for them or their agent;
- CLI changes are warned for one minor first;
- Archeion sends no telemetry and makes no network calls;
- there's one feedback channel, GitHub issues with an issue template, and support is best effort;
- before `init`, what an agent run costs: $7 to $43 per repo in the [0.3.0 trials](../trials/README.md), for `init` and the update steps.

Rules: `layout.trial-feedback`
Rules: (bears on) `cmd.migrate`

### Amended 2026-12-08: what else the format holds

Accepted 2026-12-08 (#105). Settled in the 0.4.0 grill (Q130, Q131, Q133), after an Opus review. Decision 1 named neither `theme.json` nor the reserved name `rules/schema.json`, and decision 8 left `web/rules.json` open.

- **`theme.json`:** its `brand`, `dark` and `modes` sections are part of format 1, with a schema in `schema/v1/`. Its `tokens` keys are not. They name the design system's tokens, so a token rename would otherwise be a format change. An unknown `tokens` key becomes a notice instead of a `check` failure, and the page ignores it, as it already falls back today.
- **`rules/schema.json`:** the name stays reserved in format 1, so a hand-written schema there is never read as a rules file.
- **`web/rules.json`:** the spec and the README mark it unstable until 1.0, and it gets no version field. A version comes when a host asks for one. This settles decision 8's open point.
- **As built in #106:** an unknown theme token has its own id, `theme.unknown-token`, so the switch to a notice can apply to that id alone. The switch isn't built yet. Theme problems stay plain strings in `theme.ts`, and each gets its id from how its message starts.
- **As built in #108,** for decision 4's schemas:
  - The schemas and `check` agree one way: a schema never rejects what `check` accepts, and it catches the same shape errors. Checks across files and across history can't be written as a schema.
  - The `state.json` schema types `commit` and `date` as strings, though `check` ignores a wrong type there. Only `check --record` writes that file.
  - The theme schema accepts any well-formed token name, as this amendment says. `check` still reports an unknown token as a problem until the switch to a notice is built.
  - The `formatVersion` schema accepts 0 and 1.
  - The rules-file schema is `schema/v1/rules.json`, which isn't `web/rules.json`.

- **As built in #110:** the switch to a notice is built. Format-1 notices have no id field, so the notice ends with `[theme.unknown-token]` in its text, and the id stays in `src/ids.ts` as its marker. The schema test's bad-token case now uses a real token with an unsafe value, since an unknown token no longer fails.
Rules: `fmt.format-scope`, `ds.theme-unknown-token`, `fmt.web-json-unstable`
Rules: (bears on) `ds.theme-valid`, `cmd.build`, `fmt.schemas`

### Amended 2026-12-08: reading the format before

Accepted 2026-12-08 (#105). Settled in the 0.4.0 grill (Q132, Q145), after an Opus review. Decision 2 says a release reads the format before its own with a notice. It didn't say which checks run on it, or what the notice says.

- **The notice:** on a format-0 registry (no `formatVersion`, or `0`), every command, `ship` included, prints a notice that starts with the fixed text `format 0: run archeion migrate`, so the skill can test for it. Under `--json` the notice goes in the JSON, never as text on stdout.
- **Every check runs.** Format 1 is format 0 plus `formatVersion`, so nothing needs switching off. One failure is expected: decision 6's "removed" label changes `rules/README.md`, so `check`'s comparison of the README fails until `build` or `migrate` writes it again. The upgrade notes say so.
- **Checks from a newer format:** `check` is given the registry's format version, and each format check (see "check ids and JSON output" below) records the format it arrived in. On a registry in the format before, a check from a newer format is a notice, not a failure, so the minor of reading the old format is a real one. No check needs this in 0.4.0. The first format-2 check will.
- **As built in #107:**
  - Every existing format check is recorded as arriving in format 0, since 0.1 to 0.3 ran them all.
  - The notice names `archeion migrate`, which arrives with step E, before 0.4.0 ships.
  - A newer-format problem that becomes a notice doesn't hold back the README comparison.
  - 0.3.0's guard, "needs Archeion 0.4.0 or later", no longer holds. Decision 2's newer-format failure replaces it, so its rule is superseded and named on decision 2's `Rules:` line.
  - Every command stops on an `archeion.json` key it doesn't know, not only `check`, as the code always did. The README now says so.

Rules: `cmd.format-0-notice`, `cmd.format-newer-checks`
Rules: (bears on) `cmd.format-version-previous`

### Amended 2026-12-08: check ids and JSON output

Accepted 2026-12-08 (#105). Settled in the 0.4.0 grill (Q135, Q140 to Q142, Q144), after an Opus review. A `check` problem is a file and a message, with nothing stable to point at. `migrate`'s to-do, the spec's list of checks and a tester's CI all need one.

- **Every problem has an id,** `<area>.<what>` in kebab case. The areas are `config`, `format`, `concept`, `keyword`, `rule`, `event`, `ref`, `unit`, `source`, `state`, `pairing`, `theme` and `readme`, as in `rule.closed-status`. One id may cover several messages that share a fix. A message may be reworded, but its id stays. The ids are one list in one small module, and a test fails when `docs/spec.md` doesn't list exactly those ids.
- **Text output** ends each problem with its id in brackets: `<file>: <message> [rule.closed-status]`.
- **Config and format errors are problems.** Under `check`, a broken `archeion.json` or a newer format, which today stops the command before any check runs, is one problem with a `config.*` or `format.*` id, and the exit code is 1. Other commands still stop with the message.
- **`check --json`** prints `{ "version": 1, "problems": [{ "id", "file", "message", "rule"? }], "notices": [{ "message" }], "recorded"?: "<sha>" }` on stdout, with the same exit code as text output. A problem in an ADR has the ADR's path as its `file`. Notices have no ids in version 1, since adding them later is additive. There's no summary line and no GitHub Actions formatting.
- **CLI surface, not format.** Ids, the text output and `check --json` fall under decision 9's deprecation rule.
- **Four classes.** The spec gives each id one class:
  - **format:** fails stored data;
  - **change:** judges a diff against a base, such as per-unit pairing, kept events and kept ids;
  - **generated:** `readme.*`, put right by `build`;
  - **environment:** fails because the host repo changed, such as a target already reached, a missing code path or a shallow clone.

  Only a new failure in the format class is a format change in decision 1's sense.
- **The fixture test.** Refs to deleted ADRs, `state.json` and kept events need history, so each fixture is a git repo that the test builds from committed steps. For each one it writes the README again, pins the package versions and keeps a snapshot of the ids `check` reports. A new format-class id on a fixture fails CI, unless `formatVersion` went up and `migrate` covers it.
- **As built in #106:**
  - The ids and their classes are in `src/ids.ts`.
  - The test that `docs/spec.md` lists exactly the ids lands with the spec in step D. Until then, a test checks that the ids are unique and well formed, and that each is raised somewhere.
  - `source.missing-folder` is classed as environment, not format: the host's repo changed, not the registry.
  - Config problems name their file as `archeion.json`, without its folder, since the folder may be what's missing.

Rules: `cmd.check-ids`, `cmd.check-ids-text`, `cmd.check-config-problems`, `cmd.check-json`, `fmt.check-classes`, `fmt.spec-ids`, `fmt.format-fixtures`
Rules: (bears on) `cmd.deprecation`, `fmt.format-change`

### Amended 2026-12-08: what migrate does

Accepted 2026-12-08 (#105). Settled in the 0.4.0 grill (Q131, Q134, Q143, Q146, Q147), after an Opus review. Decision 3 said what `migrate` promises, not what it does on a format-0 registry or how it runs.

- **Automatic steps, format 0 to 1:**
  1. write `"formatVersion": 1` in `archeion.json`, after `$schema` or first;
  2. close a rule that its last closing event decides: `removed` or `withdrawn` sets `withdrawn`, `rejected` sets `rejected`. The status is set in place and `target` is dropped, since `ship` picks rules by `target`. Each rule it closes is its own entry in the output, for review. `superseded` without `supersededBy` stays on the to-do;
  3. repoint a ref to an ADR number that several files share, when exactly one of them has the anchor;
  4. repoint a ref to an ADR that git saw renamed, when the new file has the anchor;
  5. write `rules/README.md` again, and nothing else that `build` writes.

  These steps catch up with checks that 0.2.0 and 0.3.0 added. The upgrade notes say so. `migrate` leaves `rulesLinesFrom` alone, since it can't tell whether a repo relied on the old default, and the notes say that too.
- **How it writes:** only the files it changes, as 2-space JSON with a trailing newline, keeping the key order. In a host that formats JSON with prettier, this may expand one-line arrays, and the notes say so. It never touches `state.json`, `web/` or `.gitignore`, and it adds no `$schema`.
- **Past events:** decision 3's "never rewrites past events" becomes "never removes, retypes or redates a past event". Repointing an event's ref is allowed, since kept events are matched on type and date, and the ref may change ([ADR 0007](0007-pairing-adr-changes-with-rule-changes.md#amended-2026-12-06-past-events-are-append-only)). Closing a rule changes its status, not its events.
- **The to-do** is what `check` still finds in the format class after the steps. Problems in the change class, such as pairing against an old `state.json`, are counted on one line and left out. `migrate --json` prints `{ "version": 1, "from", "to", "applied": [{ "step", "file", "message", "rule"? }], "todo": [<check --json problems>], "otherProblems" }`. Text output groups the to-do by id. The skill has a recipe for each id a format-0 to format-1 migration can leave, about eight, and one fallback for the rest. The agent proposes each fix, and the maintainer confirms any ADR edit. `--dry-run` checks the migrated registry in memory.
- **Running it:** it opens a format-0 registry without the notice, and stops on a newer format, a broken config or JSON it can't read. A clean tree means no changes to tracked files; untracked files are allowed. It exits 0 while to-do items are pending, since `check` carries them, and non-zero on a dirty tree, a newer format or an error. On a registry already in its format it prints "format 1, nothing to migrate" and the to-do, so the skill can always run `migrate --json`.
- **Around the registry:** `migrate` leaves `rules/schema.json` alone and prints a notice that the package ships the schemas, with the editor mapping to use. It also prints a notice to bump `@sabbz/archeion` in `package.json` and in the CI workflow's `npx` pin in the same commit, then run `archeion skill`, since a CI pinned to 0.3.x stops on a format-1 registry. The skill's `init` writes `"formatVersion"`. Neither `init` nor `migrate` writes `$schema` in 0.4.0: the URL is served from 0.6.0, and `npx` users have no copy in `node_modules`. The spec shows both ways to bind a schema.

- **As built in #110:**
  - `migrate --json` also carries `notices: [{ "message" }]`, as `check --json` does, so the `rules/schema.json` and CI-pin notices reach the skill.
  - `otherProblems` counts environment and generated problems too, not only the change class. Its line says "pairing, or the repo around the registry".
  - `openWorkspace` and `parseConfig` take a read option, `readOlder`, so `migrate` can open formats older than the one-minor window. Only `migrate` passes it.
  - Migrations are a list of `{ from, to, steps }`, so format 1 to 2 is one more entry.
Rules: `cmd.migrate-scope`, `cmd.migrate-todo`, `cmd.migrate-dry-run`, `cmd.migrate-steps`, `cmd.migrate-writes`, `cmd.migrate-exit`, `cmd.migrate-current`, `cmd.migrate-recipes`, `cmd.migrate-notices`, `cmd.init-format-version`

### Amended 2026-12-08: the spec and the removed label as built

Accepted 2026-12-08 (#109). Two points where #109 built decisions 5 and 6 differently from their text, approved by the maintainer.

- **The removed label covers repo rules.** Decision 6 labels a `withdrawn` rule "removed" when its last closing event came after it shipped. A repo rule never ships: it holds from its `built` event. So "after it shipped" also means after a repo rule's `built` event.
- **The skill keeps its format section.** Decision 5 shrinks the skill's "The format" section to a summary and a link. An agent writes rules from that section, and an installed skill may not sit next to the spec, so it stays nearly whole and opens with a link to the spec. The README's section is a summary, as decided.

Rules: `fmt.removed-label`, `layout.spec`

### Amended 2026-12-09: no cost figure for testers

Accepted 2026-12-09 (#118). Settled in the recruiting grill (Q174). Decision 10 tells testers, before `init`, what an agent run costs: $7 to $43 per repo. That range is a whole trial run, `init` plus every update step replayed after it, so it reads as the price of starting and misleads.

- **No figure:** the README and anything sent to testers quote no cost. They say that `/archeion init` and the update steps run on your coding agent and use your own tokens. The README change is #117.
- **Where the numbers stay:** the trial reports in `docs/trials/` keep their measured costs, as a record of those runs. Roadmap 0.5.0 measures where the tokens go and cuts them.

Rules: `layout.trial-feedback`

### Amended 2026-12-19: the schema URL comes with the site

Proposed 2026-12-19, waiting for review. Decision 4 says the schema URL is served "from 0.6.0, with the site", and the amendment "what migrate does" says it is served "from 0.6.0". On 2026-12-19 the roadmap was renumbered: cheaper agent runs became 0.6.0, and Sharing, which carries the site at `sabbz.dev/archeion`, moved to 0.7.0.

- **What holds:** the URL `https://sabbz.dev/archeion/schema/v1/<file>.json` is served with the site. Until then, editors use the copy in `node_modules`, and neither `init` nor `migrate` writes `$schema`.
- **No version number:** this ADR ties the URL to the site, not to a release. The [roadmap](../roadmap.md) says which release carries the site, so a later renumbering doesn't change this ADR.
- **Elsewhere:** the comment on `SCHEMA_BASE` in `src/schema.ts` and the spec's "Schemas" section say the same. The `why` of `cmd.init-format-version`'s `decided` event still names 0.6.0. It's a past event, so it stays as written.

Rules: (bears on) `fmt.schemas`, `cmd.init-format-version`

## Consequences

- From 0.4.0, a format change can't ship without a version bump and a migration, so new checks cost more to add. That's the point.
- 0.4.0 itself is a format change: every 0.1 to 0.3 registry gains `formatVersion` through `migrate`, and isoloop is the first.
- The upgrade notes for 0.4.0 say that 0.2.0 and 0.3.0 broke the migration rule, and that a CLI older than 0.3.0 stops on `formatVersion`.
- `layout.docs` says the README is Archeion's only documentation. It's amended when `docs/spec.md` lands.
- The README's, the skill's and ADR 0003's descriptions of the format stay as they are until the spec exists. Then the spec is the one to keep current.
- The roadmap's "Versioning until 1.0" changes: "a minor may break anything" goes, and the format-version and deprecation rules take its place.

## Alternatives considered

- **Semver or a string for `formatVersion`:** an integer is all a check needs, and the format has no notion of a compatible addition that older CLIs could read, since every unknown key fails.
- **Counting 0.1, 0.2 and 0.3 as formats 1 to 3:** none of them was marked, so `migrate` couldn't tell them apart from the files. They're all format 0.
- **Validating against the schemas at run time:** it needs a library or a second validator, against ADR 0003. The drift test gives the same guarantee.
- **A seventh status for shipped then removed:** it would change the status set, the page's legends and the specimen for a difference the history already records. A derived label shows it without a format change.
- **A to-do file left by `migrate`:** it would be one more file to commit or forget. `check` failures carry the same list and can't go stale.
- **Wrapping rules files in an object so they can carry `$schema`:** a format change to every rules file for an editor hint that binding by path already gives.
