# ADR 0003: The registry format

- **Status:** Proposed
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

When a repo uses them, each decision and amendment in an ADR ends with a `Rules:` line naming the rules it adds or changes. Under `## Decision`, a decision is a numbered `###` heading when there are any, otherwise a top-level numbered item, otherwise each `###` section; a heading that says "amended" is an amendment; a `Rules:` line inside a code fence doesn't count.

**Proposed here, open for review:** headings that say "clarified" count as amendments too, so a clarification names the rules it rewords. A clarification gives its rules a `clarified` event, so the ADR should name them the same way an amendment does. Until this is accepted, the check counts only "amended" headings.

Rules: `fmt.rules-lines-sections`

### 11. Keywords and symbols

Keywords are a fixed vocabulary in `rules/keywords.json`, each with an id, a label, a one-line definition and aliases; a rule names its keywords in `keywords`, and the check fails on an unknown one. Symbols are derived from backticked names in statements, knobs and errors; they feed search and links, and are never written by hand.

Rules: `fmt.keywords`, `fmt.symbols`

## Consequences

- A fact has one place, with its values, how to change it, where it's built and every decision that touched it.
- Rules that move between repos keep their whole history, through `owner/repo#N` refs.
- The registry can still say something different from its ADR where no check can see it; review catches that.

## Alternatives considered

- **Markers inside the ADRs, with the registry generated from them:** a rule touched by several ADRs has no single home, and fields an ADR doesn't have (status today, `since`, `code`) would be scattered.
- **One rule per ADR section:** fewer rules, but a rule would again hold a paragraph to dig a default out of.
