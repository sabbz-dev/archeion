---
'@sabbz/archeion': minor
---

`archeion migrate` moves a registry to the format this release reads, one format at a time; running it again changes nothing (ADR 0011, decision 3; amended: Q134, Q143, Q146).

0.2.0 and 0.3.0 broke the roadmap's own rule: they shipped checks that failed registries the release before accepted, with upgrade notes and no migration. So format 0 to 1 is mostly catch-up for those breaks. It:

- writes `"formatVersion": 1` in `archeion.json`, after `$schema` or first;
- sets a closed status on each rule whose last event closed it (`removed` or `withdrawn` makes it `withdrawn`, `rejected` makes it `rejected`) and drops its `target`;
- repoints a ref to a number two ADR files share when only one of them has the heading, and a ref to an ADR git saw renamed when the new file has the heading;
- rebuilds `rules/README.md`.

What needs a judgement is left as `check` problems, listed as a to-do grouped by id; `--json` gives `{ version, from, to, applied, todo, otherProblems, notices }` for the skill, whose new "Moving to a new format" section finishes them with you. `migrate` needs a clean tree for tracked files; `--dry-run` writes nothing and works on a dirty tree and in CI. It exits 0 with a to-do pending, and 1 on a dirty tree, a newer format or a file it can't read.

It writes only the files it changes, as 2-space JSON with the keys in their order, so a repo that formats JSON with Prettier may see one-line arrays expanded. It never edits ADRs, `state.json`, `web/`, `.gitignore` or `rules/schema.json`, and never removes, retypes or redates a past event. It doesn't touch `rulesLinesFrom`: 0.3.0 changed its default from `"9999"` to `""`, and a repo that relied on the old default sets `"rulesLinesFrom": "9999"` itself.

An unknown key under `tokens` in `theme.json` is now a notice, not a `check` problem: the page ignores it, and renaming a design-system token no longer changes the format (Q130).
