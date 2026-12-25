# How Archeion works

Archeion turns the decisions in your ADRs into a registry of rules (one fact each, with its history) and keeps the two in step. Your agent does the reading and judging; the CLI does everything exact, with no model and no network, so the same files always give the same result.

```mermaid
flowchart LR
  adrs["Your ADRs"]
  pr["A pull request<br/>of rule changes"]
  registry[("The registry")]
  tag["A release tag"]
  page["The page"]

  adrs -->|"/archeion init or update"| pr
  pr -->|"archeion check, then your review"| registry
  tag -->|"archeion ship"| registry
  registry -->|"archeion build"| page
```

## The loop

1. **You write decisions as ADRs,** as you do now, in your usual template.
2. **Your agent turns them into rules.** `/archeion init` reads every ADR once; `/archeion update` reads the ADRs that changed since the last run. Each decision becomes one or more rules, and each rule gets an event for what happened to it (decided, amended, built and so on) with a link to the ADR heading and a one-line why. The agent opens the changes as a pull request.
3. **You review that pull request** like code, and merge it.
4. **CI keeps the two in step:** `archeion check` fails a pull request whose ADRs and rules disagree (see [How a pull request is checked](#how-a-pull-request-is-checked)).
5. **A release dates them:** `archeion ship <version>` marks the rules planned for that version as shipped.
6. **`archeion build` writes the page,** one HTML file you can open locally or host anywhere; `archeion serve` rebuilds it as you edit.

## How Archeion reads an ADR

Archeion parses ADRs with its own Markdown reader ([ADR 0009](adr/0009-reading-adrs.md)). From each one it reads:

- **The decisions ("units").** In the decision section (Decision, Decisions or Decision Outcome), the units are, in this order:
  - its numbered `###` headings;
  - otherwise the numbered items that open with a bold lead (`1. **…**`);
  - otherwise its other `###` headings, where items inside a heading belong to it.

  Text before the first heading is one more unit. A section with no structure at all is one unit. Headings named like consequences, confirmation, pros, cons or alternatives are not units.
- **Amendments and clarifications:** a heading that says "Amended DATE" or "Clarified DATE" is a unit of its own. A note such as `(amended DATE: …)` inside a decision belongs to that decision.
- **The status:** from front matter, a `## Status` section, or a `Status:` line.
- **Later changes:** changelog items, and "Amends", "Amended by" and "Superseded by" links.

It reads files named `0007-name.md`, `adr-007-name.md`, `ADR-7-name.md` or `0007-name/README.md`. ADR numbers compare as numbers, so `adr/7#x` and `adr/0007#x` are the same ref.

If your template puts its decisions somewhere else, name the section in `archeion.json`, for example `"adr": { "decision": ["Detailed Design"] }`. The `adr` key also takes `alternatives`, `notUnits` and file patterns under `files`.

## How an ADR and its rules are linked

Each decision ends with a `Rules:` line naming the rules it decides:

```md
### 2. Errors carry a code

Every error body has a `code` field, such as `not_found`.

Rules: `api.error-codes`
```

Each of those rules has an event whose ref points back at the heading, here `adr/0002#2-errors-carry-a-code`. `archeion check` holds the two sides to each other:

- **A rule named on a `Rules:` line** must have an event citing that heading.
- **A rule with an event citing a heading** must be named on that heading's `Rules:` line.
- **A decision that only mentions a rule decided elsewhere** says so with ``Rules: (bears on) `id` ``, and is exempt from the first check.

## How a pull request is checked

`archeion check` compares each ADR with its version at the base: the commit in `state.json`, or a pull request's base with `--base`. It works decision by decision ([ADR 0007](adr/0007-pairing-adr-changes-with-rule-changes.md)). Each change gets a kind:

| Kind | What changed | What check asks for |
|---|---|---|
| cosmetic | Spacing, punctuation, case, a link target, a `Rules:` line, "Proposed" becoming "Accepted", the date | Nothing (it prints a note) |
| reworded | The words, with the same values (backticked spans and numbers) | A change to a rule on that decision's `Rules:` line, or a new id on the line |
| changed | A value | The same |
| added, removed | A whole decision | The same |
| status | The ADR became superseded, rejected or deprecated | A change to a rule that cites the ADR |

- **Changes outside the decisions** (Context, Consequences, Alternatives) need no rule change.
- **A decision with no `Rules:` line** is satisfied by any change under `rules/`.
- **Two exemptions:** `--no-rules`, for an edit that changes no fact but isn't cosmetic; `--rules-moved`, for rules that move to another registry.
- **Ids never disappear:** a rule that stops holding changes status, and a renamed rule keeps its old id in `aliases`.

## How we know the reader is right

- **A hand-labelled fixture** (`test/fixtures/adr/`): ADRs in several templates, and pairs of ADR versions, each with the reading a person expects. The tests hold the reader to it.
- **The rules already written:** all of Archeion's citations land on a decision the reader finds.
- **A blind check:** AI agents labelled 79 ADRs from 12 repos without seeing the reader, and a script compared their labels with what it reads. ADR 0009 records the numbers and the method, so the check can be run again.

## How the skill starts

`archeion triage` lists what the reader found: each ADR's decisions with their `Rules:` lines and the rules citing them, the mismatches between the two, whether each block of a decision is likely a fact (a hint for the agent, which still decides), the alternatives (candidates for rejected rules), the blocks it couldn't read, and, for each ADR changed since the base, what each change did. It reads the working tree, so edits not yet committed show.

`/archeion init` starts from `archeion triage --json`, and `/archeion update` from `archeion triage --json --changed`, which keeps only the ADRs changed since the base and adds a work list: an item for each changed ADR, decision and other part, with a line diff and the rules it touches, and one for each old and new ref after a renumber, naming the events to repoint. It also prints the CLI's version, the Archeion folder, `archeion.json` and `state.json`, so an update opens with one command. It closes with one too, which builds, commits the rules, runs `check --record` and commits `state.json`. The agent starts from facts rather than reading each ADR cold, and an update with only cosmetic changes stops early. Every decision triage lists ends up with rules or events, or as an open point in the pull request with its reason. When many ADRs read with no decisions at all, the agent reads a few and proposes names for the `adr` key in `archeion.json` for you to accept.
