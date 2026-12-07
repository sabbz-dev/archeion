# ADR 0011: Format versions, the spec and migrate

- **Status:** Proposed 2026-12-07, waiting for review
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

Rules: `fmt.format-version`, `cmd.format-version-previous`, `cmd.format-version-mismatch`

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

Rules: `cmd.deprecation`

### 10. What testers are told

Testers are recruited after 0.4.0 ships. They're told:

- every format change ships with `migrate`, which rewrites the registry files, and decisions about their ADRs arrive as a list for them or their agent;
- CLI changes are warned for one minor first;
- Archeion sends no telemetry and makes no network calls;
- there's one feedback channel, GitHub issues with an issue template, and support is best effort;
- before `init`, what an agent run costs: $7 to $43 per repo in the [0.3.0 trials](../trials/README.md), for `init` and the update steps.

Rules: (bears on) `cmd.migrate`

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
