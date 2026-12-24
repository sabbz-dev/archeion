# Roadmap

Where Archeion goes from its first release to 1.0. Each release has one theme and a test for when it's done. The order can change; 1.0's promises don't.

## Releases

As of 2026-12-19, 0.1.0 to 0.5.0 are released, and isoloop runs 0.4.0 ([isoloop#659](https://github.com/isoloop/isoloop/pull/659)). Inviting testers is next. 0.5.0 was measured in paid update replays and did not meet its cost targets. It shipped for what it changes in `/archeion update`, which now works from a list the CLI gives it, and made no cost claim. Cheaper agent runs move to 0.6.0. [ADR 0012](adr/0012-cheaper-agent-runs.md) has the figures.

| Release | Theme | Done when |
| --- | --- | --- |
| **0.1.0** | Works for isoloop | Archeion lives in this repo with its history. `@sabbz/archeion` provides `serve`, `build`, `check`, `ship` and `skill`. The page is redesigned ([ADR 0008](adr/0008-the-page.md)): Board, Agenda, Hive, Map and Timeline tabs, a filter drawer, one rule panel and As of, themed by `.archeion/theme.json` to fit the host site. Every chart has a keyboard path and a table fallback, and the page stays responsive at 2,000 rules. isoloop installs the package and keeps its registry in `.archeion/`. The skill has been tried on isoloop. Released quietly, without an announcement. |
| **0.2.0** | Reads ADRs as written | Archeion reads ADRs itself, without a model ([ADR 0009](adr/0009-reading-adrs.md)). Its own reader finds the decisions in Archeion's template and in Nygard, adr-tools, MADR and Tendermint-style ADRs. ADR files can be named in the common ways, and refs compare ADR numbers as numbers. `check` fails when a heading's `Rules:` line and the rules citing it disagree. It tells what each ADR edit did, lets cosmetic edits pass, and pairs each changed decision with a change to its own rules. `archeion triage` lists all of this, and the skill's `init` and `update` start from it. |
| **0.3.0** | Works for any repo | `/archeion init` and `update` were tried on 5 public repos with different ADR styles: [i-dot-ai/consult](https://github.com/i-dot-ai/consult) (Nygard), [kumahq/kuma](https://github.com/kumahq/kuma) (MADR), [IntersectMBO/UPLC-CAPE](https://github.com/IntersectMBO/UPLC-CAPE) (log4brains), [celestiaorg/celestia-app](https://github.com/celestiaorg/celestia-app) (Tendermint) and [pod-os/PodOS](https://github.com/pod-os/PodOS) (MADR), the last one a repo no fix was built from, following the [trial method](trials/method.md). Each was scored on 0.2.0 and again on a 0.3.0 preview against labels made before anyone saw the output, and the [reports](trials/README.md) are published. The fixes they asked for shipped: the reader finds dated updates and "Design" sections, past events are append-only with `corrected` events for mistakes, a closed rule must have a closed status, and the skill asks to be refreshed after an upgrade. The labelled sample was the eval for [ADR 0010](adr/0010-fact-block-hints.md), and `archeion triage` now marks the blocks likely to state a fact. |
| **0.4.0** | The format becomes a spec | The format has a version (`formatVersion` in `archeion.json`) and a written [spec](spec.md) for format 1 ([ADR 0011](adr/0011-format-versions-spec-migrate.md)). The package ships a JSON Schema for each format file, generated from the constants `check` uses. Every `check` problem has a stable id, and `check --json` gives them to scripts. `archeion migrate` upgrades a registry from one format to the next; its first step catches up on what 0.2.0 and 0.3.0 broke. It was run on the five trial repos and on isoloop, and a second run changed nothing. 16 git fixtures built from isoloop's history and from each kind of break test it. Testers get a "Trial report" issue form, a "Trying Archeion" section in the README and a [CLI reference](cli.md). Known limits: `migrate` closes a rule when a `built` or `shipped` event follows its closing event, it rewrites changed files as 2-space JSON, and it asks for a CI pin bump even in a repo with no pin. Testers are invited next, and told: no telemetry and no network calls; one feedback channel, GitHub issues with an issue template, and best-effort support; and that `init` and the update steps run on their coding agent, with their own tokens. |
| **0.5.0** | Updates from a work list | `/archeion update` works from a list the CLI gives it. `archeion triage --json` gives each changed unit its text before and after and the rules that cite it, and `--changed` prints only what changed since the base. `--changed` also gives the update a work list, one item a line: each change with its line diff, the rules in scope, the commits since the base, candidate concepts and a suggested event, and the refs to repoint after a renumber. The update walks that list, reads beyond an item only what the item names, and bounds its code checks by the item. An update with nothing to do stops early, and `triage` says so. The skill invites an agent that edits an ADR to update its rules in the same session and PR. The skill stays one file, with its repetition cut. Two builds were measured in paid update replays on four of the trial repos, and neither met its targets. The work list, run twice, showed no fall in total tokens at the three judged repos, fewer tool calls at one, and quality inside its bars at one. On a change too large to read in one go, an update used more tokens. [ADR 0012](adr/0012-cheaper-agent-runs.md) has the figures. `init` was measured and is left as it is; the ADR gives the reasons. |
| **0.6.0** | Cheaper agent runs | `/archeion update` uses fewer tokens, starting with large changes, where 0.5.0's update used more. The measurement plan allows for the run-to-run spread 0.5.0 found: each side gets enough runs to tell a fall from noise. Done when total tokens fall at each of the four judged units (large changes, and the other steps at consult, PodOS and UPLC-CAPE), with no quality loss found. [ADR 0013](adr/0013-a-fall-told-from-noise.md) has the cuts and how they are measured, and [ADR 0012](adr/0012-cheaper-agent-runs.md) has 0.5.0's figures. |
| **0.7.0** | Sharing | Theming is documented, with the brand tokens, the derived tokens and how to match a host site. `build` output works on GitHub Pages and other static hosts, with a recipe for each. Search across rules. Docs and a live demo at `sabbz.dev/archeion`, built with Archeion. First public announcement. |
| **0.8.0** | In the team's workflow | A published GitHub Action for `archeion check`. A PR comment that lists the rules an ADR change touches. |
| **0.9.x** | Release candidates | The format and the CLI are frozen. Deprecated paths are removed. More trials on outside repos. Every tester issue labelled `for-1.0` is closed. |
| **1.0.0** | Stable | Every promise below holds. |

## What 1.0 promises

1. **Format v1 is frozen.** A later format change ships with `archeion migrate`, so no one rewrites a registry by hand.
2. **The CLI follows semver.** Commands, flags and output files only break in a major.
3. **The skill is proven** on at least 5 outside repos, with the extraction scores published.
4. **The docs are complete:** the spec, the CLI, the skill, theming and hosting.
5. **Accessible:** WCAG AA in both themes, with a keyboard path and a table fallback for every chart.
6. **No known bug** that loses or corrupts registry data.

## Versioning until 1.0

- **Previews** are `x.y.0-next.N` on npm's `next` tag; releases go to `latest`.
- **From 0.4.0, the format has a version.** A release that rejects a registry the release before it accepted bumps `formatVersion` and ships `archeion migrate` for it, in the same release, or it doesn't ship. 0.2.0 and 0.3.0 broke this rule; 0.4.0's `migrate` covers them.
- **From 0.4.0, the CLI warns before it breaks.** A command, flag or output that is going away or changing keeps working for one minor and prints a warning first. A patch only fixes.
- **Releases happen only on the maintainer's word,** through `release.yml` with npm trusted publishing and provenance.

## Not planned yet

Ideas that aren't in any release above. Each needs its own decision before it gets one.

- One board for several repos.
- Forges other than GitHub (GitLab, Gitea) for refs and the CI check.
- Importing decision logs kept outside the repo (Notion, Confluence).
