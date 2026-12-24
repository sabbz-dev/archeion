# The parts of the skill printed on request

`archeion skill --print init` prints the sections up to "Moving to a new format", and `archeion skill --print migrate` prints that one. An update doesn't need them, so they aren't in `SKILL.md`. The sections they name that aren't here are in `SKILL.md`. Nothing above the first section is printed.

## init, step by step

1. **Find the ADRs.** Look for `docs/adr`, `doc/adr`, `adr`, `docs/decisions`; ask if none or several. Ask where the Archeion folder goes (default `.archeion/`), and create it with:
   - `archeion.json`: `{ "formatVersion": 1, "project": "<Project>", "adrDir": "<adr folder>", "github": { "owner": "<owner>", "repo": "<repo>" } }`, plus `"sources": { "rfc": "docs/rfcs", "plan": "docs/plans" }` for any folders of RFCs, plans or other decision documents the rules should cite. Take the owner and repo from `git remote get-url origin`; when there's no remote, ask the user. Leave `rulesLinesFrom` out for now (step 8 adds it). Leave `theme` out too, for the default look (`archeion`), unless the user asks for `"neutral"`, or for `"custom"` with a `theme.json` beside it;
   - `rules/concepts.json`, one `rules/<concept id>.json` per concept, and `rules/keywords.json` as `[]`;
   Never edit the repo's root `.gitignore`: `archeion build` writes `<folder>/.gitignore` (holding `web/`) when it's missing.
2. **Run `archeion triage --json`.** It lists every ADR's units: each is a decision or amendment you account for. Read a few ADRs with units and a few in `withoutUnits`. When decisions sit in sections the reader has no name for (a proposal, design or implementation section), propose those names for the `adr` key in `archeion.json` (`"adr": { "decision": ["Proposal"] }`, also `alternatives` and `notUnits`; ADRs not in English may need `hints` signal words), and once the user accepts, run `triage` again. Each ADR's `alternatives` are the candidates for rejected rules.
3. **Read every ADR in full,** amendments included, and the code where a fact names a default, a limit, an error code or an event name. A fact follows the code, as in update step 2; don't fix their ADR. When there's no code to compare with, say so: report those facts as **not verifiable**, never as "no mismatch".
4. **Propose concepts:** the areas the rules group into, each with a short prefix. Fit the number to the repo: a few for a handful of ADRs, up to about 20 for a large registry. Show them and let the user adjust before extracting.
5. **Extract the rules** (see **Writing rules** and **The format**), concept by concept. Then a closing pass: walk every unit `triage` listed paragraph by paragraph and item by item, sub-headings and lists included, and account for each fact as a rule or an open point. Each unit's `blocks` are a hint, not a verdict: a block with `fact: false` names the `rule` that set it aside (an example, a lead-in, a reason) and usually needs no rule of its own; a likely fact no rule states is worth a second look. Read both and decide yourself. Facts in sections outside the units (design, parameters, implementation details) are rules too.
6. **Run `archeion build`, then `archeion check`,** and fix every failure.
7. **Show the counts** (total and per concept), the mismatches and not-verifiable facts you found, and anything you couldn't settle.
8. **Ask before adding `Rules:` lines** to the user's ADRs (it edits their files). If yes: add the lines (see **`Rules:` lines**), set `"rulesLinesFrom"` in `archeion.json` to the first ADR number that has them, and run `archeion build` and `archeion check` again until they pass. `triage` lists the units still without a line and every mismatch between a line and the events citing its heading.
   - **Offer the CI workflow** (template below).
   - **When the repo has a `package.json`, ask once:** install `@sabbz/archeion` as a devDependency pinned to `<version>` (faster, offline, locked in the lockfile), or keep using `npx`. Both are fine; don't push either. A repo without a `package.json` isn't asked.
   - **Commit the skill folders** `archeion skill` wrote (`.agents/skills/archeion/`, and `.claude/skills/archeion/` if it wrote one), so the team shares one version. To upgrade later: bump the version, run `archeion skill`, commit.
9. **Ask: one PR for everything, or one PR per concept?** When `Rules:` lines name rules from more than one concept, recommend one PR: a per-concept PR fails `check` until the others are in.
10. **Commit the work on the PR branch, then run `archeion check --record`**; commit `state.json` too. Open the PRs. Each PR body lists every rule (id, status, statement) and the open points. With no remote, the PR body goes in your reply and the commit message. Never commit a PR body or scratch notes: a run adds only what these steps name.

### The CI workflow

Offer this as `.github/workflows/rules.yml`, with the action versions the repo already uses. It re-runs when a label changes, so the two exemptions work as labels:

```yaml
name: Rules
on:
  pull_request:
    types: [opened, synchronize, reopened, labeled, unlabeled]
  push:
    branches: [main]
permissions:
  contents: read
jobs:
  check:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
        with:
          fetch-depth: 0 # pairing needs the history back to the base
      - uses: actions/setup-node@v7
        with:
          node-version: 22
      - name: archeion check
        env:
          LABELS: ${{ join(github.event.pull_request.labels.*.name, ',') }}
          BASE: ${{ github.base_ref }}
        run: |
          flags=""
          case ",$LABELS," in *,no-rules,*) flags="$flags --no-rules" ;; esac
          case ",$LABELS," in *,rules-moved,*) flags="$flags --rules-moved" ;; esac
          if [ -n "$BASE" ]; then flags="$flags --base origin/$BASE"; fi
          npx --yes @sabbz/archeion@<version> check $flags
```

`no-rules` is for an ADR edit that changes no fact but isn't cosmetic, such as rewording a decision without changing it (spacing, punctuation, case, link targets, `Rules:` lines and acceptance lines already pass on their own); `rules-moved` for rules moving to another registry. The label names are the repo's choice. Write the version out in place of `<version>`; a repo with the devDependency runs its install and `npx archeion check` instead.

## Working in parallel

When the registry is large, split extraction across subagents **one concept each**, on your own model, grouping concepts that share ADRs into the same agent so two agents don't edit the same decision. Every PR regenerates `rules/README.md`: when merging several, merge the base in and re-run `archeion build`, never hand-merge it.

## Moving to a new format

A new Archeion may read the registry in a new format. `check` and `triage` then note `format <n>: run archeion migrate`. Do this before an `update`:

1. **On a clean tree, run `archeion migrate --json`.** It rewrites only the registry files, and `applied` lists every change it made. Read the `close-rule` entries: each rule was closed because its last event says so. If one holds again, tell the user.
2. **Commit what it wrote** with `@sabbz/archeion` bumped in `package.json` and in the CI workflow's `npx` pin, in the same commit. Then ask the user to run `archeion skill`, as in "Running the CLI".
3. **Fix each `todo` item, by its id.** Each is a `check` problem. You propose each fix; the user confirms any ADR edit before you make it.
   - `rule.closed-status`: a rule's last event closed it, but its status is open. For `superseded`, find the rule that replaced it in the ADR, then set `supersededBy` and the status.
   - `unit.rules-line-missing`: the reader counts this ADR unit, and it has no `Rules:` line. Propose the line: the rules the unit decides, or a `(bears on)` line when it decides none.
   - `unit.mismatch`: a unit's `Rules:` line and the events citing its heading disagree. Add the id to the line, move it to a `(bears on)` line, or repoint the event's ref, whichever matches what the unit decides.
   - `unit.unknown-rule`: a `Rules:` line names a rule that doesn't exist. Fix the id, or add the rule.
   - `ref.ambiguous`: two ADR files share the number and both have the heading. Read both, and repoint the ref to `adr/<file name>#anchor` for the one the event came from. `git log -p` on the rules file shows when it was added.
   - `ref.adr-missing`, `ref.adr-renamed`: repoint the ref to the heading that holds the decision now.
   - `ref.adr-deleted`: as in update step 2.
   - `event.repeated-close`: the same closing event twice. If the second one is wrong, drop it, with a `corrected` event when it was already merged; if the rule was reopened between them, add the `reopened` event.
   - `rule.status-fields`: the message names the field to set or remove.
   - Any other id: the message names the fix.

   `otherProblems` counts pairing and environment problems, such as `event.rewritten` and `pairing.unpaired`. They aren't part of migrating: fix them as `update` does.
4. **Run `archeion build`, then `archeion migrate --json` again.** It says the format is current, and the to-do is done when `todo` is empty. Commit, run `archeion check --record`, and open one PR, as in update step 3.
