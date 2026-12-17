# ADR 0003: The registry format

- **Status:** Accepted 2026-11-28 (#6); amended 2026-11-29 (#15); clarified 2026-11-29 (#19); amended 2026-12-02 (#69); amended 2026-12-04 (#84); amended 2026-12-06 (#88); amended 2026-12-06 (#90); amended 2026-12-07 (#94); amended 2026-12-07 (#99); clarified 2026-12-07 (#99); amended 2026-12-08 (#109); amended 2026-12-16 (#131, proposed); amended 2026-12-16 (#133, proposed); amended 2026-12-16 (#137, proposed)
- **Date:** 2026-11-28
- **From:** isoloop's [ADR 0026](https://github.com/isoloop/isoloop/blob/main/docs/adr/0026-rules-registry.md) (decisions 1–9 and its amendments of 2026-11-27 and 2026-11-28), where the format was grilled and accepted. Their history continues here; isoloop keeps only how it uses Archeion.

## Context

ADRs tell the story of why, and a single fact (a default, a limit, a behaviour) is hard to find in them and harder to trace through amendments. The registry holds those facts on their own, each with its history, so a reader or an agent can look one up and see every decision that touched it.

## Decision

### 1. One fact per rule

A rule holds one fact, as it holds today: one default or one behaviour. An ADR section with several facts becomes several rules, linked through `related`.

Rules: `fmt.one-fact`

### 2. A rule's fields

A rule has an `id`, a `statement`, a `status` and `events`. It may also have `experimental`, `repo`, `values`, `knob`, `errors`, `code`, `since`, `target`, `related`, `supersededBy`, `aliases` and `keywords`.

Rules: `fmt.fields`

### 3. The statement

A statement is one or two sentences in the present tense that say what holds, with no why. A rule's current why is the `why` of its newest `decided`, `amended` or `clarified` event; there's no separate field for it.

Rules: `fmt.statement`, `fmt.current-why`

### 4. Ids

A rule id is `<prefix>.<slug>` in kebab-case and never changes. A renamed or moved rule gets a new id and keeps the old one in `aliases`. A rule that stops holding changes status; it's never deleted.

Rules: `fmt.ids`, `fmt.never-deleted`

### 5. Six statuses

A rule's status is `active`, `decided`, `proposed`, `withdrawn`, `rejected` or `superseded`. Merged but unreleased work is a `built` event, not a status. An alternative becomes a `rejected` rule only when it answers a real "why don't you just…?" question, and its `why` names that question.

Rules: `fmt.statuses`, `fmt.rejected`

### 6. Events

An event has a `type`, a `date`, a `ref` and a one-line `why`. The type is one of twelve: `proposed`, `decided`, `clarified`, `amended`, `built`, `shipped`, `corrected`, `reopened`, `removed`, `rejected`, `withdrawn` and `superseded`. A `clarified` or `amended` event carries `prev`, the wording or behaviour before it.

Rules: `fmt.events`, `fmt.prev`

### 7. Refs

An event's `ref` is something a reader can open:

- `adr/NNNN#anchor` for an ADR heading; the anchor is required, so the ref opens at the decision it means;
- `#N` for a PR or issue in this repo, `repo#N` in another repo of the same owner, and **`owner/repo#N` in any other repo** (new here: rules that moved from another repo keep their history, such as `isoloop/isoloop#483`);
- `vX.Y.Z` for a release tag.

Each event type takes only the ref kinds that fit it.

Rules: `fmt.refs`

### 8. Concepts and files

Concepts are a fixed list in `rules/concepts.json`, each with an id, a prefix, a name, a description and an order; each rule belongs to exactly one. The registry is JSON, one file per concept in `rules/`, validated by `archeion check` with no library. It's the source of truth for what holds today; ADRs keep the story of why.

Rules: `fmt.concepts`, `fmt.json`, `fmt.source-of-truth`

### 9. Rules about the repo

A rule may carry `repo: true` when it's about how the repo works (its checks, process or tooling) rather than what it ships. A repo rule is `active` from its `built` event and has no `since`, `target` or `shipped` event.

Rules: `fmt.repo-rules`

### 10. `Rules:` lines

When a repo uses them, each decision and amendment in an ADR ends with a `Rules:` line naming the rules it adds or changes. Under `## Decision`, a decision is a numbered `###` heading when there are any, otherwise a top-level numbered item, otherwise each `###` section; a heading that says "amended" or "clarified" is an amendment and needs its own line; a `Rules:` line inside a code fence doesn't count.

Clarified headings count because a clarification gives its rules a `clarified` event, so the ADR names them the same way an amendment does (accepted 2026-11-28, #6).

Rules: `fmt.rules-lines-sections`

### 11. Keywords and symbols

Keywords are a fixed vocabulary in `rules/keywords.json`, each with an id, a label, a one-line definition and aliases; a rule names its keywords in `keywords`, and the check fails on an unknown one. Symbols are derived from backticked names in statements, knobs and errors; they feed search and links, and are never written by hand.

Rules: `fmt.keywords`, `fmt.symbols`

### Amended 2026-11-29: proposals without a target, and refs to RFCs and plans

Accepted 2026-11-29 (#15).

Two kinds of fact had no place in the registry. A proposal with no version yet can't be recorded, because `archeion check` fails a `proposed` rule without a `target`. A fact decided in an RFC or a plan can't cite it, because a ref can only open an ADR, a PR or a tag. In isoloop, six rules on supervision defaults cite RFC 0001 only in their `why` and point their ref at ADR 0001, and the M4b devtools decisions live only in a plan.

- **Target:** a `decided` rule has a `target`, the version it's planned for. A `proposed` rule may have one. A proposal without a target gains one in the same change that decides it.
- **Sources:** `archeion.json` may name other folders of decision documents under `sources`, each with a kind, for example `"sources": { "rfc": "docs/rfcs", "plan": "docs/plans" }`.
- **Source refs:** `<kind>/<name>#anchor` opens a heading in a source document, such as `rfc/0001#kernel-config` or `plan/m4-devtools-release#scope`. The name is the file's leading number when it has one, as with ADRs, and otherwise its file name without `.md`. The anchor is required. The check fails when the file or the heading doesn't exist.
- **Event types:** a source ref is accepted by every event type that accepts an ADR ref.
- **No `Rules:` lines:** source documents take no `Rules:` lines and no pairing, for now. They record intent and change often; ADRs stay the place where a fact is settled.
- **Links:** on the page and in the README, a source ref links to its heading on GitHub through `github.owner` and `github.repo`, as an ADR ref does, labelled with its kind.

Alternatives considered:

- **A generic `doc/<path>#anchor` ref with no config:** simpler, but every ref carries a long path, and moving a folder breaks every ref to it. With named sources, a move is one line of config.
- **A hard-coded `rfc` kind:** covers isoloop's RFCs but not its plans, and puts one repo's folder names into Archeion's code.
- **A placeholder target on every proposal:** keeps the check simple, but records a version nobody chose, and the target-reached check would then fire on it.

Rules: `fmt.target`, `fmt.sources`, `fmt.refs`, `fmt.source-ref-events`, `fmt.sources-no-rules-lines`, `fmt.source-links`

### Clarified 2026-11-29: line endings and ref precedence

Accepted 2026-11-29 (#19).

- **Line endings:** Archeion reads every file it parses (ADRs, source documents, rules files, `concepts.json`, `keywords.json`, `archeion.json`, `state.json`) with CRLF or CR line endings as if they were LF. A Windows checkout with `core.autocrlf=true` gives the same registry, page and check result as an LF one.
- **Ref precedence:** a ref is read as an ADR ref first, then as a PR or issue, then as a release tag, then as a source ref. So `owner/repo#483` is always a PR, even when `owner` is also a source kind, and a source heading whose anchor is only digits can't be referenced.

Rules: `fmt.line-endings`, `fmt.ref-precedence`

### Amended 2026-12-02: ADR numbers and file names

Accepted 2026-12-02 (#69). A survey of 21 public repos ([ADR 0009](0009-reading-adrs.md), amended 2026-12-02) found ADR files named `adr-020-name.md`, `ADR-7-name.md`, `022-name.md` and `0004-name/README.md`, as well as `NNNN-name.md`.

- **Files:** an ADR is a file in the ADR folder named `<number>-<name>.md`, `adr-<number>-<name>.md` in any case, or `<number>-<name>/README.md`, plus any pattern under `adr.files` in `archeion.json`. Its number is the digits in that name.
- **Refs:** an ADR ref keeps the number as the file writes it (`adr/020#anchor`, `adr/7#anchor`), and numbers compare as numbers: `adr/20`, `adr/020` and `adr/0020` find the same ADR. Refs written `adr/NNNN` keep working.

When this ships, `fmt.refs` is amended to match.

Rules: `fmt.adr-files`, `fmt.adr-ref-numbers`, `fmt.refs`

### Amended 2026-12-04: ADRs that share a number, and templates

Accepted 2026-12-04 (#84). Settled in the 0.3.0 grill (Q31 to Q35) from #81 and #82. A scout of 22 public repos for the 0.3.0 trials found 6 where two ADR files share a number. Some number by hand and repeat a number (kumahq/kuma, apache/james-project); log4brains names files by date, so two ADRs written on one day share one. 0.2.0 refused such a folder, so `check`, `build` and the skill's `init` stopped. Two repos keep a template in the ADR folder (`0000-TEMPLATE.md`, `000-template.md`), which 0.2.0 read as ADR 0.

- **Files:** two ADR files may share a number. Archeion tells ADRs apart by file, not by number.
- **Refs:** an ADR ref may name the file instead of the number: its path in the ADR folder without `.md`, or the folder of a `<number>-<name>/README.md` (`adr/095-mesh-backend#anchor`). Such a ref finds that file only. A bare number still works when one file has it; when several do, `check` fails on the ref as ambiguous, names the files and shows the ref with the first file's name.
- **Templates:** a file whose name after the number is `template`, in any case, isn't an ADR: `0000-TEMPLATE.md`, `000-template.md`, `adr-000-template.md`.
- **Dates with dashes** (`2023-03-13_name.md`, which reads as ADR 2023) are left for later: a pattern under `adr.files` can't take a number with dashes in it.

The build settled these details:

- The template test reads the name after the number in any form, `adr.files` patterns included, and ignores the `-`, `_`, `.` or space before it. `0001-templates-for-services.md` and `0002-template-engine.md` are ADRs.
- A ref that names the file takes its number from the first digits in the name. Labels show it (`ADR 095 · Heading`), and the Sources tab groups such refs under the file's name.
- The two-way link between a unit and the rules citing it counts both kinds of ref: by the ADR's number and by its file's name.
- A status that ends in an ADR asks for a change to a rule citing that file, by its name or by a number only it has.

When this ships, `fmt.adr-files` stops making two files with one number an error, and `fmt.adr-ref-numbers` and `fmt.refs` are amended to match.

Rules: `fmt.adr-templates`, `fmt.adr-ref-files`, `fmt.adr-files`, `fmt.adr-ref-numbers`, `fmt.refs`

### Amended 2026-12-06: release tags without a `v`

Accepted 2026-12-06 (#88). Settled in the 0.3.0 grill (Q94). Decision 7 takes `vX.Y.Z` for a release tag, and `archeion ship` always cited `v<version>`. In a trial repo whose tags have no `v` (`1.0.0`, `2.0.0`), `ship --date` wrote `shipped` events citing tags that don't exist, so every link was dead.

- **A tag ref is `vX.Y.Z` or `X.Y.Z`,** as the repo names its tags. Nothing else reads as a bare version: a PR ref needs `#`, and a source ref needs a kind and an anchor.
- **`archeion ship <version>` cites the release's tag:** `v<version>` or `<version>`, whichever exists, `v` first, and dates the event from it. With neither, it follows the repo's version tags: bare only when it has some and none starts with `v`; otherwise `v`, as before. It prints the tag it cites.
- **No tag-prefix setting.** Other prefixes (`release-1.0.0`) stay unsupported until a repo needs them.

When this ships, `fmt.refs` and `cmd.ship` are amended to match.

Rules: `fmt.tag-refs`, `cmd.ship-tag`
Rules: (bears on) `fmt.refs`, `cmd.ship`

### Amended 2026-12-06: deleted ADRs, closing refs and corrections

Accepted 2026-12-06 (#90). Settled in the 0.3.0 grill (Q92 and Q99) from the baseline of the [0.3.0 trials](../trials/method.md) on four outside repos. When a repo deleted an ADR, every past event citing it failed `check` with "no ADR N", and no ref kind was left for a new `withdrawn` event. Agents worked round it in ways that each broke the history: they retyped past events as `proposed` with a PR ref (11 rules in kuma, 18 in consult), or copied the deleted ADRs into the Archeion folder and repointed 48 refs to the copies (kuma). When two ADRs shared a number, the hint in `check` named the wrong file for 20 of kuma's 48 ambiguous refs.

- **Deleted ADRs:** a ref whose ADR file is gone from HEAD resolves through git history, at the last commit that had the file, with the anchor checked there. A file deleted in the working tree and not yet committed counts too, so `build` before the commit gives the same README. Past events keep their refs as written.
- **Only up to a close:** such a ref holds only when the rule has a `withdrawn`, `superseded` or `removed` event at or after the event that cites it. A rule still in force can't rest on a deleted ADR, so `check` fails on it as before. The closing event may cite the deleted ADR itself, for a repo with no PR to cite.
- **Renames:** when git sees that the commit that removed the file renamed it, `check` fails and names the new file, and the ref is repointed. Git's rename detection is a heuristic: a renumbered file with large edits reads as deleted, so the message for a deleted ADR also says to repoint the ref if the ADR moved.
- **Shallow clones:** when a ref names no ADR and the clone's history is shallow, `check` says to fetch the full history.
- **Links:** the page links such a ref to the file at the last commit that had it, and labels it `ADR N (deleted)`. The rules README shows the label with no link: a squash merge replaces the branch's commits, so a commit in the README would put it out of date on `main`.
- **Closing refs:** a `withdrawn` or `removed` event may also cite a PR or issue, such as the PR that deleted the ADR or removed the feature.
- **Corrections:** a `corrected` event may carry `corrects`, the type and date of a past event that was recorded wrong, such as `"corrects": "decided 2026-11-27"`. No other event type has it, and the `corrected` event cites the ADR or source document the replaced event was about. A deleted ADR or a changed decision isn't a correction: those get a new closing or amending event. [ADR 0007](0007-pairing-adr-changes-with-rule-changes.md), amended 2026-12-06, makes past events append-only, and this is the one way to change one.
- **The ambiguity hint:** when a bare number is ambiguous, `check` shows the ref with the name of the file that has the heading, or both names when both have it, and says so when none has it. It no longer shows the first file's name.

Alternatives considered:

- **A pinned ref, `adr/0006-name@<sha>#anchor`:** the same lookup made explicit, but every past event citing a deleted ADR is repointed by hand, which is the rewrite this amendment stops.
- **Every event type that cites an ADR also taking a PR ref:** small, but a `decided` event citing a PR blurs what the event records.
- **Resolving every ref to a deleted ADR, with no closing event:** a rule still in force would cite a decision the repo removed, and nothing would ask for its status to change.

Rules: `fmt.adr-ref-deleted`, `fmt.adr-ref-deleted-links`, `fmt.closing-refs`, `fmt.corrects`, `fmt.adr-ref-files`

### Amended 2026-12-07: a closed rule has a closed status

Accepted 2026-12-07 (#94). Settled in the 0.3.0 grill (Q104 and Q109) from the re-run of the [0.3.0 trials](../trials/method.md) on 0.3.0-next.0. The skill now tells agents to append a closing event when a decision or a feature goes, but nothing said which status follows. In kuma, 101 rules ended on a `removed` or `withdrawn` event and kept status `active` or `decided`: 87 of them after a `removed` event, the shipped feature taken out of the code. `check` asked for a `withdrawn` event on every withdrawn rule, so a rule closed by `removed` couldn't be set to `withdrawn` without a second, made-up event. The 0.2.0 baseline had none of these.

- **The last status-setting event decides.** Closing events are `removed`, `withdrawn`, `superseded` and `rejected`; opening events are `reopened`, `proposed` and `decided`. When the last of these closes the rule, its status is closed too: `withdrawn`, `rejected` or `superseded`, and `check` fails otherwise. A `clarified`, `amended`, `corrected`, `built` or `shipped` event after a close doesn't count; a `reopened` event does, and an open status is right again after it.
- **`removed` leads to `withdrawn`.** A withdrawn rule no longer holds, before or after it shipped, so it needs a `withdrawn` or a `removed` event. A rule that was `rejected` and then had its code removed stays `rejected`.
- **No repeat:** the same closing event twice in a row, with no opening event between, fails `check`. Two different ones, such as `superseded` and then `removed`, record two facts and stay valid.
- **Cost:** the page shows a withdrawn rule struck through and dimmed, so a rule that shipped and was later removed looks like one that never happened. Its timeline still ends on `removed`, which tells them apart.
- **Open point:** a seventh status for a shipped rule that was taken out. It would touch the schema, the page's labels and legends and the specimen, so it waits for a repo that needs the difference shown.

Rules: `fmt.closed-status`, `fmt.no-repeat-close`
Rules: (bears on) `fmt.statuses`, `fmt.events`

### Amended 2026-12-07: a correction may cite a PR

Accepted 2026-12-07 (#99). Settled in the 0.3.0 grill (Q118) from one kuma update step run on 0.3.0-next.1. The amendment of 2026-12-06 (#90) let a closing event cite a PR or issue once an ADR is deleted, but left `corrected` citing only an ADR or a source document. A rule whose only ADR was deleted, closed by `removed` twice in a row on `main`, then had no way out: `check` fails the repeat, dropping it breaks append-only, and the `corrected` event that excuses the drop had nothing it could cite.

- **A `corrected` event may cite a PR or issue,** such as the PR that puts the record right, as well as an ADR or a source document. This replaces "the `corrected` event cites the ADR or source document the replaced event was about" in the amendment of 2026-12-06.
- **The repeat's message names the way out:** drop the repeat, with a `corrected` event whose `corrects` names it when it was already merged, or add a `reopened` event between the two.

Rules: `fmt.correction-refs`
Rules: (bears on) `fmt.corrects`, `fmt.no-repeat-close`

### Clarified 2026-12-07: a registry from a later format

Accepted 2026-12-07 (#99). Settled in the 0.4.0 grill (Q113). 0.4.0 adds a `formatVersion` key to `archeion.json`, and 0.3.0 would stop on it as an unknown field, which says nothing about the cause. 0.3.0 doesn't define the format's versions; it only knows the key.

- **Missing or `0`:** read as today.
- **A whole number of 1 or more:** every command stops and says the registry uses that format version and needs Archeion 0.4.0 or later, before any other field is read.
- **Anything else:** `archeion.json` fails with a type error.

Rules: `fmt.format-version-guard`

### Amended 2026-12-08: the spec is the reference

Accepted 2026-12-08 (#109). [ADR 0011](0011-format-versions-spec-migrate.md#5-the-spec) makes [`docs/spec.md`](../spec.md) the reference for format 1. This ADR and its amendments described the format until then, together with the README and the skill.

- **The spec is current.** Every file, field, status, event type, ref form, check id and the order of closing events is in the spec. Where this ADR's text and the spec differ, the spec and `archeion check` are right.
- **This ADR is history.** It and its amendments keep why each part of the format is the way it is. A later change to the format amends an ADR and updates the spec in the same PR.
- **The README and the skill** summarise the format and link to the spec. The skill keeps what an agent needs to write rules.

Rules: `layout.docs`
Rules: (bears on) `layout.spec`

### Amended 2026-12-16: a bare ADR number after a renumber

Proposed 2026-12-16, waiting for review. Settled in the 0.5.0 grill (questions 213, 214 and 231) from consult's step 5 in the 0.5.0 replays, where seven ADRs were renumbered and one number was taken again after a deletion. A ref such as `adr/0009#decision` is read against the working tree only, so once its number belongs to another file it points there:

- 89 refs resolved to the wrong ADR, and `check` didn't fail;
- 30 more failed with a message naming the wrong file;
- `triage` listed each renumbered ADR with the rules of the ADR that had its number before.

The amendment of 2026-12-06 says a renamed ADR's ref is repointed, but `check` finds the rename only when the old number is left empty. After `check --record` the base moves, and the wrong refs can no longer be found.

- **An unchanged ref resolves at the base.** A ref that names an ADR by bare number, on an event the base already had, means the file that had that number at the base, as long as the ref is the same as at the base. "The same" means the ref string: a reworded `why` or `prev` doesn't count as an edit. A ref added or edited since the base resolves in the working tree, as before.
- **A number another file has taken fails `check`.** When the file the ref meant has since left the number and another file has it now, `check` fails with `ref.adr-number-reused` and names the file the ref meant:
  - **Renamed:** when git saw that file renamed, the message names the new file, and the ref is repointed to it.
  - **Deleted** (question 231): the ref is changed to name the deleted file, `adr/<file name>#anchor`, and the rule is closed if its decision is gone. From then on it is a deleted ADR's ref, which holds only when the rule has a closing event at or after it. A ref by file name already resolves to a deleted file through git history. Closing alone is not enough: after the next `check --record` the base has the new file under that number, and the unchanged bare ref would mean it. This narrows question 229's "repoint or close" to "repoint, or name the deleted file and close", and question 213's "the deleted-ADR rule applies" to after the ref names the file.

  When the number is left empty, `ref.adr-renamed` and `ref.adr-deleted` apply as before.
- **A change-class check** (question 214). It judges a ref against the base, as pairing and the append-only check do. So when it fails a tree that 0.4.0 passes, that isn't a format change: there is no new format version, no `migrate` step and no ADR 0011 amendment. Both cases take the new id, so `ref.adr-renamed` and `ref.adr-deleted`, format-class checks since format 0, fail nothing they didn't fail before.
- **`triage` reads refs the same way.** The rules it lists as citing a renumbered ADR are those whose refs meant that ADR at the base, not the rules of the ADR that had its number before.
- **A shared number stays ambiguous.** When the file the ref meant still has the number and another file now shares it, `ref.ambiguous` fails as before.
- **`build`, the page and `migrate` are unchanged.** `build` and the page read refs in the working tree. A tree with a taken number fails `check` until its refs are changed, and after that every reader agrees. `migrate` does nothing on a registry already in the current format. The update's work list carries the refs to change (question 229).
- **The spec gains the id with the code.** When this is built, the spec's Refs section and its Checks table gain `ref.adr-number-reused` in the same PR as the code. The spec lists exactly the ids the code raises (`fmt.spec-ids`), and where it and `check` differ, `check` is right. This is not a format change, so the 2026-12-08 amendment's "same PR as the ADR" doesn't apply.

**Where this departs from question 213's text:** a shared number is not resolved at the base. Read literally, question 213 makes an unchanged ref mean the base's file even when another file now shares its number. `ref.ambiguous` fails it as before instead, since links read the working tree and a ref has to name one file there.

**Known limits:**

- With no base, or for a renumber the base already holds (one recorded before this check existed), nothing changes: those wrong refs can't be found.
- Git's rename detection is a heuristic. A renumbered file with large edits reads as deleted, so the message for a deleted file also says to repoint the ref if the ADR moved.

Alternatives considered:

- **A bare number whose file changed is ambiguous** (question 213 (b)): `triage` would drop those refs from both sides' lists, which are right today, and the agent would work out each ref by hand.
- **Today's behaviour, as a known limit** (question 213 (c)): no code, but the wrong refs become permanent at the next record, and a work list built on `triage` names the wrong rules for a renumbered ADR.
- **A fix inside format 1 under the existing ids** (question 214 (a)): `ref.adr-renamed` and `ref.adr-deleted` would cover a taken number too, which needs a sentence in the format-change definition, an ADR 0011 amendment and a `migrate` step.
- **Format 2** (question 214 (b)): a new `formatVersion`, a `migrate` step from 1 to 2, format 1 read for one minor, and new fixtures, for a check that fails no registry at rest.

Rules: `fmt.adr-ref-at-base`
Rules: (bears on) `fmt.adr-ref-deleted`, `fmt.adr-ref-numbers`, `cmd.triage-citing-rules`

### Amended 2026-12-16: refs at the base, as built

Proposed 2026-12-16, waiting for review. #133 built the amendment above (questions 213, 214 and 231). This amendment records where the build widens it or settles what it left open, and the build's known limits.

- **"At the base" is wider.** When no file had the ref's number at the base, because its ADR was deleted before the base, the ref means the deleted file it reached through history then. When another file has taken the number since, `check` fails with `ref.adr-number-reused` and names that deleted file. The amendment above has no "since the base" in question 231's case, so a number deleted before the base and taken after it fails too. A number deleted and taken both before the base stays the known limit above.
- **`check` and `triage` read the history for it.** Before this build, the history was read only when a ref named no ADR in the working tree. `check` and `triage` also read it when an unchanged bare ref's file at the base is gone from the working tree, or when no file had its number at the base; in that second case they read the base's own history too. `build`, `migrate` and `ship` keep the old trigger.
- **"An event the base already had" is matched as `event.rewritten` matches** ([ADR 0007](0007-pairing-adr-changes-with-rule-changes.md), amended 2026-12-06): the rule by its id or an alias, and the event by its type and date, plus the ref string. A rule's event keeps its base meaning when the base rule has an unused event with the same type, date and ref; any other event resolves in the working tree. Two events that share a type and a date need no tie-break: each takes one base event with its ref.
- **A number shared at the base** can't say which file the ref meant, so the working tree decides, as before.
- **A retitled ADR** that keeps its number, and that git sees as a rename, is the same file, and its refs hold. When git reads it as deleted, the deleted message's hint to repoint names the file that has the number now, by file name, when that file has the ref's heading; otherwise the hint names no file.
- **The messages.** The renamed message names the new file's ref and says to repoint the ref. It doesn't say to name the old file and close the rule if the ADR was deleted, as the handover for this build asked: history records that file as renamed, so a ref naming it fails `ref.adr-renamed`, and the hint couldn't be followed to a pass. The deleted message names the deleted file's ref, and says to repoint the ref if the ADR moved. Each names the commit that took the file from its path.
- **A file renamed and then deleted.** When the file git saw the ADR renamed to is gone too, `check` follows the renames through history to the last file the ADR had, and the deleted message names that file: a ref to an earlier name would fail `ref.adr-renamed`.
- **Only `triage` reads the links at the base.** `triage` lists a moved ref under the file it meant at the base and under the file git saw it renamed to, so the removed entry and the added entry both list it. `check`'s unit checks (`unit.mismatch`) read the working tree as before: they are format checks, and reading them at the base would fail trees that 0.4.0 passes. A renumbered ADR's unit checks can fail beside `ref.adr-number-reused` until its refs are changed.
- **`check --base <rev>`** reads refs at the merge base of `<rev>` and HEAD, as pairing does, and `triage`'s nothing-to-do line runs `check` against the same base.
- **The update's repoint items** (question 229) come from one list in the code: each unchanged bare ref whose file at the base was renamed to a file without its number, whether or not another file has the number now, and each one whose file was deleted when another file has the number now. This is wider than `cmd.triage-work-repoint` as ADR 0012's 2026-12-16 amendment words it ("left the number to another file"): a renamed ref whose old number is empty fails `ref.adr-renamed` and needs the same repoint (question 232). The rule's statement is amended in the PR that builds the item. A ref whose file was deleted and whose number is empty isn't on it: it holds after a closing event, as before, and the deleted-ADR item covers it. For a file renamed and then deleted, the new ref names the last file the ADR had. This narrows question 229 (a): a renumber git reads as a delete, with the number left empty, gets no repoint item.

**Known limits:**

- **Git can read a deletion as a rename.** When a commit deletes an ADR and adds a similar new one, git's rename detection can pair them. `check` then says to repoint the ref to the new file, or passes when the new file has the same number. Naming the old file and closing the rule doesn't help: a ref to the old file fails `ref.adr-renamed`. To recover, git has to see a deletion, for example by committing the deletion and the new file separately.
- **A shallow clone whose history starts at the base** can't see an ADR deleted before the base. When another file takes its number after the base, the bare ref resolves to the new file with no failure and no notice, as before this build.

Rules: `fmt.adr-ref-at-base`
Rules: (bears on) `fmt.adr-ref-deleted`, `cmd.triage-citing-rules`, `cmd.triage-work-repoint`

### Amended 2026-12-16: an ADR moved to a file that is not an ADR

Proposed 2026-12-16, waiting for review. Settled in the 0.5.0 grill (question 235) from the architect's review of the work-list build. Git reads an ADR moved to a file under the ADR folder that isn't an ADR as a rename, for example `git mv docs/adr/0002-public-api.md docs/adr/archive/0002-public-api.md`. `check` then failed every rule citing it with `ref.adr-renamed` and said to repoint the ref. No ref names a file that isn't an ADR, and a ref naming the old file failed the same way, so no edit to the ref could clear it. In `triage`, the ADR's item had `renamedTo`, so under question 233 it carried no suggested event, and it had no repoint items, since the new file has no number. The agent got no instruction.

- **A rename counts only to an ADR file.** A rename whose new file isn't an ADR file, as `readAdrs` finds them (`<number>-<name>.md` or `adr-<number>-<name>.md` in the ADR folder, `<number>-<name>/README.md` one folder down, or a pattern under `adr.files`), is read as a deletion. The file sets no `movedTo` in the history and no `renamedTo` in the work list.
- **`check`** reports `ref.adr-deleted` instead of `ref.adr-renamed`. A `withdrawn`, `superseded` or `removed` event on the rule clears it, as for any deleted ADR.
- **`triage`** lists the ADR as removed, with its closing suggestion (`withdrawn or superseded`) on its item and on each removed unit, and no repoint items unless another file has taken its number.
- **Every reader agrees.** The history (`goneAdrs`), the work list's renames, the repoint items (`repoints()`), `migrate`'s repoint step and the page's links all read the same test. A rename to another ADR file is unchanged.
- **Renames are followed to the last file.** History is read commit by commit, so an ADR renumbered in one commit and archived in a later one is a rename and then a deletion, while `triage`, which compares the base with HEAD, sees one deletion. `check` follows the renames through the history to the last file the ADR had, as the repoint items already did: when the last rename leads to a file in the working tree, the ref is repointed (`ref.adr-renamed`), and the message names that rename; when the last file is gone, the ADR is deleted (`ref.adr-deleted`), and the message names the last file. The page reads the same test: it links a deleted ADR's ref to the file the ref names, at the last commit that had that file, and gives a renamed one no link. This also covers an ADR renamed and then deleted outright, which before this build failed `ref.adr-renamed` toward a file that no longer exists.
- **Not a format change.** A tree that failed `ref.adr-renamed` for such a move, or for a rename followed by a deletion, now fails `ref.adr-deleted`, or passes once its rules are closed. No tree that passed before fails now.

**Where the build goes beyond question 235:** the work list's renames also need the old file to be an ADR file. A rename from a file that isn't an ADR, such as moving `archive/0002-public-api.md` back, reads as an addition, with no `renamedFrom`. The history already needed it: it reads a deleted file only when the file is an ADR file.

Alternatives considered:

- **Keep reading it as a rename, as a known limit** (question 235 (b)): no code, but `check` keeps asking for a repoint that no ref can make, and the agent has to make git see a deletion, for example by committing the deletion and the new file separately.

Rules: `fmt.adr-ref-deleted`, `cmd.triage-work-renames`, `cmd.triage-work-suggested-event`, `cmd.triage-work-repoint`

## Consequences

- A fact has one place, with its values, how to change it, where it's built and every decision that touched it.
- Rules that move between repos keep their whole history, through `owner/repo#N` refs.
- The registry can still say something different from its ADR where no check can see it; review catches that.

## Alternatives considered

- **Markers inside the ADRs, with the registry generated from them:** a rule touched by several ADRs has no single home, and fields an ADR doesn't have (status today, `since`, `code`) would be scattered.
- **One rule per ADR section:** fewer rules, but a rule would again hold a paragraph to dig a default out of.
