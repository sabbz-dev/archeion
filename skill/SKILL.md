---
name: archeion
description: Turn a repo's decision records (ADRs) into a registry of facts with history, keep it in step as ADRs change, and build interactive views of it. Use for /archeion init, update, run or build, or when the user asks to extract, update or view the rules behind their ADRs.
---

# Archeion

Archeion keeps a **registry of rules**: one fact per rule, each with a history of typed events, extracted from the repo's ADRs. You do the reading and judging. The `archeion` CLI (`npx @sabbz/archeion`) does everything exact: `serve`, `build`, `check`, `ship`. Never hand-write what the CLI generates.

Layout and commands are fixed by [ADR 0002](../docs/adr/0002-commands-and-layout.md). Read it before acting.

## Commands

- **`/archeion init`**: once per repo. Stop and suggest `update` if `archeion.json` already exists, unless the user passed `--force`.
- **`/archeion update`**: bring the registry up to date with ADR changes since the commit in `state.json`.
- **`/archeion run`**: run `archeion serve` and give the user the URL.
- **`/archeion build`**: run `archeion build` with the user's `--out` / `--base`, and report where the site is.

## init, step by step

1. **Find the ADRs.** Look for `docs/adr`, `doc/adr`, `adr`, `docs/decisions`; ask if none or several. Ask where the Archeion folder goes (default `.archeion/`).
2. **Read every ADR in full,** amendments included, and the code where a fact names a default, a limit or an error. A fact must be true **today**: when an ADR and the code disagree, the rule follows the code and you list the mismatch for the user (don't fix their ADR).
3. **Propose concepts:** 8–20 areas the rules group into, each with a short prefix. Show them and let the user adjust before extracting.
4. **Extract the rules** (rules below), concept by concept.
5. **Run `archeion check`** and fix every failure before showing anything.
6. **Show the counts** (total and per concept), the mismatches you found, and anything you couldn't settle. Then ask: **one PR for everything, or one PR per concept?**
7. **Ask before adding `Rules:` lines** to the user's ADRs (it edits their files). Offer the CI workflow that runs `archeion check`.
8. Open the PRs. Each PR body lists every rule (id, status, statement) and the open points. Record the current commit in `state.json`.

## update

1. Read `git log <state.commit>..HEAD -- <adr folder>`; if that commit is gone, use its date and say so.
2. For each changed ADR, decide per fact: a **new rule**, or an event on an existing one (`amended`, `clarified`, `superseded`, `withdrawn`, `removed`, `corrected`, `reopened`). Never delete a rule or change an id.
3. Check, open one PR, and move `state.json` to the new commit in the same PR.

## Writing rules

- **One fact per rule:** one default, one limit or one behaviour. If an ADR section holds three facts, write three rules and link them with `related`.
- **The statement** is one or two present-tense sentences saying what holds, with no why. The why goes in the events.
- **Ids** are `<prefix>.<kebab-slug>`, never changed. A renamed or moved rule gets a new id and keeps the old one in `aliases`.
- **Status** is one of: active, decided, proposed, withdrawn, rejected, superseded. "Merged but not released" is a `built` event, not a status.
- **Rules about the repo itself** (CI, release process, layout) get `repo: true`: they're in force from their `built` event and have no versions.
- **Events** each have a type, a date, a ref and a one-line `why`. `amended` and `clarified` also need `prev`: the old wording, so the rule as it was can be read without the ADR.
- **Refs** must be something a reader can open: `adr/NNNN#heading-anchor` (anchor required), `#123` / `owner-repo#123` for PRs and issues, `vX.Y.Z` for tags. When an ADR has no heading for the decision, use the nearest anchor and note it as an open point. Facts decided only in an RFC or a plan have no valid ref yet: cite the ADR that adopts them if there is one, otherwise leave them out and list them.
- **Rejected rules** only for an alternative that answers a real "why don't you just…?". Say that question in the `why`. Smaller options stay in the ADR.
- **`built` events** come from `git log` and the PR history, never from memory.
- **Shipped versions are generated:** give a released rule `target: <version>` and run `archeion ship <version>`. Never type a `shipped` event or `since` by hand. A rule built but not released stays `decided` with its `target`.
- **Keywords** come only from the vocabulary in `rules/keywords.json`, at most four per rule, narrow ideas first. A keyword that only repeats the rule's concept is noise.

## `Rules:` lines (when the user said yes)

- Each decision and each amendment in an ADR ends with `Rules: \`id\`, \`id\``.
- Add lines only to the decisions your rules come from. When two rules come from the same spot, list both ids on one line.

## Working in parallel

When the registry is large, split extraction across subagents **one concept each**, grouping concepts that share ADRs into the same agent so two agents don't edit the same decision. Every PR regenerates the README and the built files: when merging several, merge the base in and re-run `archeion build`, never hand-merge generated files.

## Before you finish

- `archeion check` passes.
- Every open point is in a PR body, not only in your reply.
- You report the PR links, the counts, and the ADR-vs-code mismatches you found.
