# The Archeion format, version 1

This is the reference for format 1, the format Archeion 0.4.0 reads and writes. It lists every file, field, status, event type, ref form and check. The ADRs in [`docs/adr/`](adr/) record why each part is the way it is: [ADR 0003](adr/0003-the-registry-format.md) for the registry, [ADR 0011](adr/0011-format-versions-spec-migrate.md) for format versions and this spec.

`archeion check` is the validator. Where this page and `check` disagree, `check` is right and this page has a bug.

## Contents

- [What the format is](#what-the-format-is)
- [Format versions](#format-versions)
- [archeion.json](#archeionjson)
- [The rules folder](#the-rules-folder)
- [A rule](#a-rule)
- [Statuses](#statuses)
- [Events](#events)
- [Refs](#refs)
- [Closing events and their order](#closing-events-and-their-order)
- [Rules: lines in ADRs](#rules-lines-in-adrs)
- [state.json](#statejson)
- [theme.json](#themejson)
- [Git history](#git-history)
- [Outside the format](#outside-the-format)
- [Schemas](#schemas)
- [Checks](#checks)

## What the format is

The format is the files a repo commits for Archeion, and what `check` holds them to:

- `archeion.json`, in the Archeion folder (`.archeion/` by default);
- the JSON in `rules/`: one file per concept, `concepts.json` and `keywords.json`;
- `state.json`;
- the `brand`, `dark` and `modes` sections of `theme.json`;
- the ADR side: the `Rules:` lines in the repo's ADRs, `(bears on)` lines included, and the `adr` key in `archeion.json` that tells the reader how to read them.

Files that `build` writes are not part of it: `rules/README.md`, `web/` and the folder's `.gitignore`. Nor is the `tokens` section of `theme.json`, which names the design system's tokens.

A **format change** is a release that rejects a registry the release before it accepted. A new check counts, and so does a change to how ADRs are read, not only a renamed field.

## Format versions

`archeion.json` carries `formatVersion`, a whole number.

| Version | Releases | How it's marked |
| --- | --- | --- |
| 0 | 0.1.0 to 0.3.x | no `formatVersion`, or `0` |
| 1 | 0.4.0 on | `"formatVersion": 1` |

Format 1 is format 0 plus the key. Every check 0.3.0 ran is still a check.

A release reads its own format and, for one minor after a format change, the format before it:

- **The format before:** every command works, and prints a notice that starts with `format 0: run archeion migrate`. The text is fixed so a script can look for it. With `--json` the notice goes in the JSON, never as text on stdout. Every check runs, and `check` exits 0 when nothing else fails.
- **A check from a newer format:** on a registry in the format before, its problems are notices, not failures, until `archeion migrate` moves the registry on. Each format check records the format it arrived in; see [Checks](#checks).
- **An older format:** every command stops and says to run `archeion migrate`.
- **A newer format:** every command stops and says to upgrade `@sabbz/archeion`.

`archeion migrate` takes a registry from the format it finds to the CLI's own, one format at a time, and running it again changes nothing. It rewrites only files in the Archeion folder, never edits ADRs, and never removes, retypes or redates a past event. Whatever needs a person's judgement it leaves as format-class `check` problems, its to-do. The README's [Moving to a new format](../README.md#moving-to-a-new-format) lists the steps from format 0 to 1.

`migrate --json` prints `{ "version": 1, "from", "to", "applied": [{ "step", "file", "message", "rule"? }], "todo": [<check --json problems>], "otherProblems", "notices": [{ "message" }] }`. `otherProblems` counts the problems outside the format class, such as pairing against an old `state.json`.

On format 0, `rules/README.md` from 0.3.x differs from what 0.4.0 writes when a rule carries the [derived "removed" label](#statuses). `check` reports `readme.out-of-date` until `build` or `migrate` writes it again.

## archeion.json

A JSON object. Every key is optional. Every command stops on a key it doesn't know.

| Key | Type | Default | What it sets |
| --- | --- | --- | --- |
| `$schema` | any | none | Read by editors; Archeion skips it. |
| `formatVersion` | whole number | `0` | The format version, above. |
| `project` | string | `""` | The project's name. The page and the rules README are called "&lt;project&gt; Archeion". |
| `theme` | `"archeion"`, `"neutral"` or `"custom"` | `"archeion"` | The page's look. `"custom"` reads `theme.json`. |
| `mark` | boolean | `true` | `false` hides the Archeion mark in the page's top bar. |
| `adrDir` | string | `"docs/adr"` | Where the ADRs live, from the repo root. |
| `rulesLinesFrom` | string | `""` | From this ADR number on, every unit needs a `Rules:` line. Empty: no ADR is held to it by number. |
| `sources` | object of strings | `{}` | Other folders of decision documents, by kind: `{ "rfc": "docs/rfcs" }`. |
| `github` | `{ "owner", "repo" }` | empty | For links from refs. |
| `packagesDir` | string | none | Where published packages live, to read a shared version. |
| `links` | `{ "cap": number }` | `{ "cap": 12 }` | A key shared by more than `cap` rules in view isn't drawn as links. |
| `symbolsIgnore` | array of strings | `[]` | Backticked names that aren't symbols. |
| `readmeIntro` | string | a generic one | The rules README's first paragraph. |
| `adr` | object | none | Added to the ADR reader's defaults; see below. |

`title` was replaced by `project` before 0.1.0, and fails with a message that says so.

**`adr`** holds lists, each added to the reader's defaults ([ADR 0009](adr/0009-reading-adrs.md), [ADR 0010](adr/0010-fact-block-hints.md)):

| Key | What it adds |
| --- | --- |
| `files` | ADR file name patterns: `<n>` is the number, `*` any name. |
| `decision` | Section names that hold decisions. |
| `alternatives` | Section names that hold alternatives. |
| `notUnits` | Section names that are never units. |
| `hints` | Signal words for `triage`'s fact hints: `empty`, `process`, `examples`, `notCommitted` and `labels`, each an array of strings. |

Any other key under `adr` or `adr.hints` stops every command.

## The rules folder

`rules/` in the Archeion folder holds:

- **`concepts.json`:** an array of concepts, required. Each is `{ "id", "prefix", "name", "description", "order" }`: four non-empty strings and a number. A prefix is lower-case letters and digits. Ids and prefixes are unique. Every concept has a rules file.
- **`<concept id>.json`:** an array of rules, one file per concept, named by the concept's id. Every rule id in it starts with that concept's prefix.
- **`keywords.json`:** an array of keywords, optional. Each is `{ "id", "label", "definition", "aliases" }`: three non-empty strings and an array of strings, which may be empty. Ids are kebab-case and unique.

Any other `*.json` file names a concept. The name `schema.json` is reserved and never read, so a hand-written schema there isn't taken for a rules file. Other files are ignored.

## A rule

A JSON object. `id`, `statement`, `status` and `events` are required. Any other field fails.

| Field | Type | What it holds |
| --- | --- | --- |
| `id` | string | `<prefix>.<kebab-case-slug>`. Never changed. |
| `statement` | non-empty string | What holds, in one or two present-tense sentences, with no why. |
| `status` | one of six | See [Statuses](#statuses). |
| `experimental` | boolean | The fact may change without a deprecation. |
| `repo` | boolean | A rule about how the repo works rather than what it ships. |
| `values` | array of strings | Defaults and limits, with units. |
| `knob` | non-empty string | How to change it. |
| `errors` | array of strings | Errors and events it raises. |
| `code` | array of strings | Paths that build it, from the repo root. Each must exist. |
| `since` | version | The release it shipped in. |
| `target` | version | The release it's planned for. |
| `related` | array of rule ids | Other rules; each must exist. |
| `supersededBy` | rule id | The rule that replaced it; it must exist. |
| `aliases` | array of strings | Old ids, each with a known prefix. No id or alias is used twice. |
| `keywords` | array of keyword ids | From `keywords.json`. |
| `events` | non-empty array | See [Events](#events). |

A version is `X.Y.Z` with an optional prerelease, such as `0.4.0` or `0.4.0-next.0`.

A rule is never deleted, and an id never disappears. A renamed rule gets a new id and keeps the old one in `aliases`.

## Statuses

Six statuses. The status says whether the rule holds today; the events say what happened.

| Status | Means | Needs |
| --- | --- | --- |
| `active` | Holds, and released. | `since` and a `shipped` event. A repo rule needs a `built` event instead. |
| `decided` | Decided, not yet released. | `target`. Merged but unreleased work is a `built` event, not a status. |
| `proposed` | Put forward, not decided. | Nothing more; `target` is optional. |
| `withdrawn` | No longer holds, before or after it shipped. | A `withdrawn` or `removed` event. |
| `rejected` | Considered and turned down. | A `rejected` event. |
| `superseded` | Replaced by another rule. | A `superseded` event and `supersededBy`. |

- Only `decided` and `proposed` rules have `target`.
- Only `superseded` rules have `supersededBy`.
- A repo rule never has `since`, `target` or a `shipped` event.

**The "removed" label.** A `withdrawn` rule whose last closing event came after it held (after its `shipped` event, or a repo rule's `built` event) is shown as removed. `build` derives the label for the page, `web/rules.json` (`"removed": true`) and the rules README (`withdrawn, removed`). It isn't stored, and the status stays `withdrawn`.

## Events

Events are oldest first. Each is an object with these fields; any other field fails.

| Field | Type | When |
| --- | --- | --- |
| `type` | one of twelve | Always. |
| `date` | `YYYY-MM-DD` | Always. |
| `ref` | a [ref](#refs) | Always, of a kind the type takes. |
| `why` | non-empty string | Always, one line. |
| `prev` | non-empty string | Required on `amended` and `clarified`, allowed on any event: the wording or behaviour before. |
| `corrects` | `"<type> <YYYY-MM-DD>"` | Only on `corrected`: the past event it puts right. |

| Type | What happened | Ref kinds |
| --- | --- | --- |
| `proposed` | Put forward. | ADR, source, PR or issue |
| `decided` | Decided. | ADR, source |
| `clarified` | Reworded, with no change to what holds. | ADR, source |
| `amended` | Changed. | ADR, source |
| `built` | Merged, not yet released. | PR or issue |
| `shipped` | Released. Written only by `archeion ship`. | tag |
| `corrected` | The record put right, where it said something the decision didn't. | ADR, source, PR or issue |
| `reopened` | Open again after it was settled. | PR or issue |
| `removed` | Taken out: it no longer holds. | ADR, source, PR or issue |
| `rejected` | Considered and turned down. | ADR, source |
| `withdrawn` | No longer holds, before or after it shipped. | ADR, source, PR or issue |
| `superseded` | Replaced by another rule. | ADR, source |

**Events are append-only.** Against a base commit, every past event stays on the rule with its type and date. Its `ref`, `why` and `prev` may change. The one way to drop or change a past event's type or date is a `corrected` event whose `corrects` names it. A deleted ADR or a changed decision isn't a correction: those get a new closing or amending event.

## Refs

A ref is something a reader can open.

| Kind | Form | Example |
| --- | --- | --- |
| ADR | `adr/<number>#<anchor>` | `adr/0007#1-supervise-the-bus-like-an-isolate` |
| ADR, by file | `adr/<file name without .md>#<anchor>` | `adr/0095-mesh-backend#decision` |
| Source document | `<kind>/<name>#<anchor>` | `rfc/0001#kernel-config` |
| PR or issue | `#<n>`, `<repo>#<n>` or `<owner>/<repo>#<n>` | `#390`, `isoloop/isoloop#483` |
| Tag | `vX.Y.Z`, or `X.Y.Z` where the repo's tags have no `v` | `v0.1.0` |

- **The anchor is required** for ADRs and source documents, and must be a heading in that file.
- **Numbers compare as numbers:** `adr/7#x` and `adr/0007#x` name the same ADR.
- **Shared numbers:** when two ADR files share a number, a bare number is ambiguous and fails. Name the file instead.
- **Sources:** `<kind>` is a key of `sources` in `archeion.json`. `<name>` is the file's leading number, or its name without `.md`.
- **Deleted ADRs:** a ref to an ADR that is gone from the working tree resolves through git history, at the last commit that had the file. It holds only when the rule has a `withdrawn`, `superseded` or `removed` event at or after the event citing it. When git saw the file renamed to another ADR file, through any later renames, and the last one is still there, the ref must be repointed to it. A file moved to one that isn't an ADR file, such as `archive/0002-public-api.md`, or renamed and later deleted, counts as deleted.
- **A number taken by another file:** against a base, a bare-number ref that is the same as at the base means the file that had the number then, or, when no file had it then, the deleted file the ref reached through history then. When that file left the number and another has it, `check` fails: repoint the ref to the renamed file, or name the deleted file (`adr/<file name>#anchor`).

## Closing events and their order

`removed`, `withdrawn`, `superseded` and `rejected` close a rule. `reopened`, `proposed` and `decided` open it. Together they set the status. Other event types don't.

- **The last one decides.** When the last status-setting event closes the rule, its status is closed: `removed` and `withdrawn` lead to `withdrawn`, `superseded` to `superseded`, `rejected` to `rejected`. A `rejected` rule whose code is later removed stays `rejected`.
- **No repeat.** The same closing event twice in a row, with no opening event between, fails.

Every order of two closing events in a row:

| First | Then `removed` | Then `withdrawn` | Then `superseded` | Then `rejected` |
| --- | --- | --- | --- | --- |
| `removed` | fails | allowed | allowed | allowed |
| `withdrawn` | allowed | fails | allowed | allowed |
| `superseded` | allowed | allowed | fails | allowed |
| `rejected` | allowed | allowed | allowed | fails |

An opening event between two closing events makes any pair allowed.

## Rules: lines in ADRs

The repo's ADRs carry the other half of the format. ADRs are read as written; [ADR 0009](adr/0009-reading-adrs.md) says how, and `archeion triage` lists the units it finds.

- **A unit** is a decision under the decision section, an amendment or clarification heading, a dated update heading, or a dated note. Consequences, confirmation, pros, cons and alternatives are not units.
- **`Rules: \`id\`, \`id\``** ends a unit and names the rules it adds or changes. In an ADR numbered at or above `rulesLinesFrom`, every unit needs one.
- **Line and events agree.** For a heading unit, each rule on the line has an event citing the heading, and each rule with an event citing the heading is on the line.
- **`Rules: (bears on) \`id\``** names a rule the unit touches without deciding it. It needs no event citing the heading.
- Every id on a line must exist. A line inside a code fence doesn't count. Source documents take no `Rules:` lines.

## state.json

`{ "commit": "<sha>", "date": "<ISO 8601>" }`, both optional. `archeion check --record` writes it once everything passes. Its commit is the base for pairing and for the append-only check. A missing file means no base, with a notice.

## theme.json

Read only when `archeion.json` sets `"theme": "custom"`. A JSON object, with these sections:

| Section | In the format | What it holds |
| --- | --- | --- |
| `$schema` | yes | Read by editors. |
| `brand` | yes | `background`, `surface`, `text`, `muted`, `border`, `accent`, `accentText`, `success`, `warning` and `danger` as hex colours; `fontSans` and `fontMono` as font lists; `fontSize` (10 to 24) and `radius` (0 to 24) in px; `density`, `compact` or `roomy`. |
| `dark` | yes | Any of the ten colours again, for dark mode. |
| `modes` | yes | `["light"]`, `["dark"]` or `["light", "dark"]`. |
| `tokens` | no | Any design token by name, such as `"cat-3": "#c2410c"`. |

An unknown section, an unknown key in `brand` or `dark`, or a bad value fails `check`. `tokens` follows the design system, so its names may change without a format change. An unknown `tokens` key is a notice, never a failure: the page ignores it, and the notice names `theme.unknown-token`.

## Git history

The format needs the repo's git history. Refs to deleted ADRs, `state.json`'s commit and the append-only check all read it. A registry that is valid in a full clone can fail in a shallow one, or after history is rewritten. In CI, fetch the full history (`fetch-depth: 0` on GitHub Actions).

## Outside the format

These are not part of format 1 and carry no promise across versions:

- **`web/rules.json`**, the data `build` writes for the page. It is unstable until 1.0 and has no version field. A host may read it, knowing it may change in any minor.
- **`triage --json`**, which is for the skill. It has its own `version` and makes no promise to anything else.
- **`rules/README.md`** and the rest of what `build` writes.

`check --json` and the check ids below are CLI surface, not format: a change to them gets a warning one minor ahead, under [ADR 0011's](adr/0011-format-versions-spec-migrate.md#9-cli-deprecations) deprecation rule. [The CLI surface](cli.md) lists everything that rule covers.

## Schemas

The npm package ships a JSON Schema for each format file in `schema/v1/`: `archeion.json`, `rules.json` (any rules file), `concepts.json`, `keywords.json`, `state.json` and `theme.json`. They are generated from the same constants `check` uses. They are editor hints: `check` checks more than a schema can, such as refs that resolve.

Each schema's `$id` is `https://sabbz.dev/archeion/schema/v1/<file>.json`. That URL is served with Archeion's site, which the [roadmap](roadmap.md) places in Sharing. Until then, point at the copy in `node_modules`.

There are two ways to bind a schema:

- **`$schema`:** `archeion.json` and `theme.json` are objects, so they may name it themselves: `"$schema": "./node_modules/@sabbz/archeion/schema/v1/archeion.json"`. Neither `init` nor `migrate` writes it.
- **By path:** the rules files, `concepts.json` and `keywords.json` are arrays and can't. Map them in the editor, as in `.vscode/settings.json`:

```json
{
  "json.schemas": [
    {
      "fileMatch": ["/.archeion/archeion.json"],
      "url": "./node_modules/@sabbz/archeion/schema/v1/archeion.json"
    },
    {
      "fileMatch": ["/.archeion/theme.json"],
      "url": "./node_modules/@sabbz/archeion/schema/v1/theme.json"
    },
    {
      "fileMatch": ["/.archeion/rules/concepts.json"],
      "url": "./node_modules/@sabbz/archeion/schema/v1/concepts.json"
    },
    {
      "fileMatch": ["/.archeion/rules/keywords.json"],
      "url": "./node_modules/@sabbz/archeion/schema/v1/keywords.json"
    },
    {
      "fileMatch": [
        "/.archeion/rules/*.json",
        "!/.archeion/rules/concepts.json",
        "!/.archeion/rules/keywords.json"
      ],
      "url": "./node_modules/@sabbz/archeion/schema/v1/rules.json"
    }
  ]
}
```

This needs `@sabbz/archeion` installed as a devDependency.

## Checks

Every problem `archeion check` reports has an id, `<area>.<what>`. Text output ends each problem with it: `<file>: <message> [rule.closed-status]`. `check --json` prints `{ "version": 1, "problems": [{ "id", "file", "message", "rule"? }], "notices": [{ "message" }], "recorded"?: "<sha>" }`. A message may be reworded; its id stays.

Each id has one class:

- **format:** fails stored data. Only a new failure in this class is a format change. "Since" is the format the check arrived in.
- **change:** judges a diff against a base, such as pairing and the append-only check.
- **generated:** a file `build` writes is out of date; `build` puts it right.
- **environment:** fails because the repo changed, not the registry, such as a target already reached or a shallow clone.

Under `check`, a broken `archeion.json` or a newer format is one problem with a `config.*` or `format.*` id, and the exit code is 1. Other commands stop with the message.

| Id | Class | Since | Fails when |
| --- | --- | --- | --- |
| `config.missing` | format | 0 | there's no `archeion.json` where the command looked |
| `config.invalid` | format | 0 | `archeion.json` isn't valid JSON or has a bad field |
| `format.unsupported` | format | 0 | `formatVersion` isn't a whole number, or is newer than this Archeion reads |
| `concept.shape` | format | 0 | `concepts.json` or a concept has the wrong shape |
| `concept.duplicate` | format | 0 | a concept id or prefix is used twice |
| `concept.no-file` | format | 0 | a concept has no rules file |
| `keyword.shape` | format | 0 | `keywords.json` or a keyword has the wrong shape |
| `keyword.duplicate` | format | 0 | a keyword id is used twice |
| `rule.file-shape` | format | 0 | a rules file isn't valid JSON, isn't an array, or names no concept |
| `rule.shape` | format | 0 | a rule has an unknown field or a field of the wrong type |
| `rule.id` | format | 0 | a rule id or alias doesn't fit its concept's prefix |
| `rule.duplicate-id` | format | 0 | an id or alias is used twice |
| `rule.unknown-link` | format | 0 | `related` or `supersededBy` names a rule that doesn't exist |
| `rule.unknown-keyword` | format | 0 | a keyword isn't in `keywords.json` |
| `rule.status-fields` | format | 0 | the status and its `since`, `target`, `supersededBy` or events disagree |
| `rule.repo-rule` | format | 0 | a repo rule has versions or a `shipped` event |
| `rule.closed-status` | format | 0 | the last status-setting event closes the rule, but its status is open |
| `rule.code-path` | environment | | a `code` path doesn't exist |
| `rule.target-reached` | environment | | a decided or proposed rule targets a version the packages already reached |
| `event.shape` | format | 0 | an event has an unknown field or a field of the wrong type |
| `event.order` | format | 0 | events aren't oldest first |
| `event.ref-form` | format | 0 | a ref doesn't parse, or isn't a kind its type takes |
| `event.repeated-close` | format | 0 | the same closing event follows itself with no opening event between |
| `event.rewritten` | change | | a past event from the base is no longer on the rule |
| `ref.adr-missing` | format | 0 | a ref names an ADR or heading that doesn't exist |
| `ref.ambiguous` | format | 0 | a bare ADR number is shared by several files |
| `ref.adr-renamed` | format | 0 | a ref names an ADR file git saw renamed to another ADR file |
| `ref.adr-deleted` | format | 0 | a ref to a deleted ADR on a rule with no closing event after it |
| `ref.adr-number-reused` | change | | an unchanged bare-number ref whose ADR left the number, and another file has it now |
| `ref.shallow-history` | environment | | a ref names no ADR, and a shallow clone can't look up deleted ones |
| `ref.source` | format | 0 | a source ref names an unknown kind, document or heading |
| `unit.rules-line-missing` | format | 0 | a counted unit has no `Rules:` line |
| `unit.unknown-rule` | format | 0 | a `Rules:` line names a rule that doesn't exist |
| `unit.mismatch` | format | 0 | a unit's `Rules:` line and the events citing it disagree |
| `source.missing-folder` | environment | | a `sources` folder doesn't exist |
| `source.duplicate-name` | format | 0 | two source files have one name |
| `state.base-missing` | environment | | the base commit isn't in this clone |
| `pairing.unpaired` | change | | an ADR unit changed and none of its rules did |
| `pairing.status-ended` | change | | an ADR's status ended and no rule citing it changed |
| `pairing.ids-removed` | change | | rule ids or aliases disappeared since the base |
| `theme.unreadable` | format | 0 | `theme.json` is missing or isn't valid JSON |
| `theme.field` | format | 0 | a theme section or value is wrong |
| `theme.unknown-token` | format | 0 | a `tokens` key isn't a token the page defines. A notice from format 1, never a failure |
| `readme.out-of-date` | generated | | `rules/README.md` isn't what `build` writes |
