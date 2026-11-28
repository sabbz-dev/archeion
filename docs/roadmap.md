# Roadmap

Where Archeion goes from its first release to 1.0. Each release has one theme and a test for when it's done. The order can change; 1.0's promises don't.

## Releases

| Release | Theme | Done when |
| --- | --- | --- |
| **0.1.0** | Works for isoloop | Archeion lives in this repo with its history. `@sabbz/archeion` provides `serve`, `build`, `check` and `ship`, with the Board, Agenda, Hive, Keywords, Timeline and Sources views and the As of option. isoloop installs the package and keeps its registry in `.archeion/`. The skill has been tried on isoloop. Released quietly, without an announcement. |
| **0.2.0** | Works for any repo | `/archeion init` and `update` are tried on 3–5 public repos with different ADR styles (Nygard, MADR, log4brains layouts, plain folders). `init` detects the template and proposes concepts that fit. A hand-checked sample per repo scores the extraction: facts true today, refs that open the right place, one fact per rule. The scores are published. |
| **0.3.0** | The format becomes a spec | The format's gaps are closed: Proposed rules without a target, refs to RFCs and plans, `Rules:` lines under clarified headings. The format has a version (`formatVersion` in `archeion.json`), a published JSON Schema and a written spec. `archeion migrate` upgrades a registry from one format version to the next. |
| **0.4.0** | Views you can trust | The design system's literal ban covers chart geometry in the views, not only CSS. Every chart has a keyboard path and a table fallback. The page stays responsive at 2,000 rules. Theming is documented. |
| **0.5.0** | Sharing | `build` output works on GitHub Pages and other static hosts, with a recipe for each. Search across rules. Docs and a live demo at `sabbz.dev/archeion`, built with Archeion. First public announcement. |
| **0.6.0** | In the team's workflow | A published GitHub Action for `archeion check`. A PR comment that lists the rules an ADR change touches. The ADR-to-rules pairing check works in any repo. |
| **0.9.x** | Release candidates | The format and the CLI are frozen. Deprecated paths are removed. More trials on outside repos. |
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
- **A minor may break anything** before 1.0; a patch only fixes.
- **A format change ships with a migration** in the same release, or it doesn't ship.
- **Releases happen only on the maintainer's word,** through `release.yml` with npm trusted publishing and provenance.

## Not planned yet

Ideas that aren't in any release above. Each needs its own decision before it gets one.

- One board for several repos.
- Forges other than GitHub (GitLab, Gitea) for refs and the CI check.
- Importing decision logs kept outside the repo (Notion, Confluence).
