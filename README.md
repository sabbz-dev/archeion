# Archeion

Archeion turns a repo's decision records (ADRs) into a registry of facts, one rule per fact, each with its history: when it was decided, amended, built and shipped, and why. From that registry it builds a self-contained page with interactive views: a board, an agenda, a hive plot of how rules connect, a keyword map, a timeline, and where facts come from and live in the code.

It comes in three parts:

- **A skill** for coding agents: it reads your ADRs, extracts the rules and opens them as a pull request for you to review.
- **A small CLI**: `check` keeps the rules in step with the ADRs in CI, and `build` writes the page.
- **An open format** for the registry that both share.

## Status

Not released yet. The code moved here from [isoloop](https://github.com/isoloop/isoloop), where it was built on that project's real registry (527 rules), with its history. The first preview will be `@sabbz/archeion@0.1.0-next.0`.

## The command

```sh
npx @sabbz/archeion <command>
```

| Command | What it does |
| --- | --- |
| `serve` | The site on localhost, on port 2724 or the next free one, rebuilt when a rule or an ADR changes. |
| `build` | The rules `README.md` and the site: `web/index.html` (self-contained) and `web/rules.json`. `--out <dir>` and `--base <path>` for hosting it elsewhere. |
| `check` | Validates the registry: fields, ids, events, refs to ADRs and other decision documents, and `Rules:` lines, and that the README is current. It also pairs ADR changes with rule changes since the commit in `state.json`, and fails when a rule id disappears ([ADR 0007](docs/adr/0007-pairing-adr-changes-with-rule-changes.md)). `--base <rev>` pairs against a PR's base instead; `--no-rules` and `--rules-moved` are the two exemptions; `--record` writes `HEAD` to `state.json` after a pass. For CI, with the full history checked out. |
| `ship <version>` | Marks the rules planned for `<version>` as shipped. `--dry` lists them without writing. |

Every command takes `--root <dir>` and rejects flags it doesn't know.

Everything lives in one folder, `.archeion/` by default ([ADR 0002](docs/adr/0002-commands-and-layout.md)):

```
.archeion/
  archeion.json   config (title, ADR folder, other source folders, GitHub repo); it also marks the folder
  rules/          the registry and its generated README.md
  state.json      the commit the registry matches the ADRs as of
  web/            the built site (gitignored)
```

## Licence

[MIT](LICENSE)
