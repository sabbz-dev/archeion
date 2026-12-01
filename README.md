# Archeion

Archeion turns a repo's decision records (ADRs) into a registry of facts, one rule per fact, each with its history: when it was decided, amended, built and shipped, and why. From that registry it builds a self-contained page with interactive views: a board, an agenda, a hive plot of how rules connect, a keyword map, a timeline, and where facts come from and live in the code.

It comes in three parts:

- **A skill** for coding agents: it reads your ADRs, extracts the rules and opens them as a pull request for you to review.
- **A small CLI**: `check` keeps the rules in step with the ADRs in CI, and `build` writes the page.
- **An open format** for the registry that both share.

## Status

Previews only, on npm's `next` tag: the first is `@sabbz/archeion@0.1.0-next.0`. The code moved here from [isoloop](https://github.com/isoloop/isoloop), where it was built on that project's real registry (527 rules), with its history.

## Getting the skill

The skill ships in the package. From your repo's root, with Node 22.12 or later:

```sh
npx @sabbz/archeion@next skill
```

It writes `.agents/skills/archeion/`, which Codex, Gemini CLI, GitHub Copilot and Cursor read, and also `.claude/skills/archeion/` when the repo has a `.claude/` folder or a `CLAUDE.md`. `--dir <path>` writes one skills folder of your choice instead. Commit what it writes, so everyone on the team runs the same version. Then ask your agent for `/archeion init`.

The skill runs the CLI of its own version: the repo's install when there is one, otherwise `npx @sabbz/archeion@<that version>`, which adds nothing to the repo. In a Node repo you can install it instead (`npm install --save-dev --save-exact @sabbz/archeion@next`); `/archeion init` offers this. To upgrade, bump the version and run `archeion skill` again: it replaces copies nobody edited and refuses edited ones unless `--force`.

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
| `skill` | Installs or updates the skill for coding agents (see above). `check` notes a copy whose version differs from the CLI's. |

Every command except `skill` takes `--root <dir>`, and every command rejects flags it doesn't know.

Everything lives in one folder, `.archeion/` by default ([ADR 0002](docs/adr/0002-commands-and-layout.md)):

```
.archeion/
  archeion.json   config (project name, ADR folder, other source folders, GitHub repo, theme); it also marks the folder
  theme.json      optional: your own look, read when archeion.json sets "theme": "custom"
  rules/          the registry and its generated README.md
  state.json      the commit the registry matches the ADRs as of
  web/            the built site (gitignored)
```

## Theming

`"theme"` in `archeion.json` picks the page's look:

- **`"archeion"`**, the default: Archeion's own look, light and dark.
- **`"neutral"`**: plain cool greys with the same accent and status colours.
- **`"custom"`**: your own, from a `theme.json` in the Archeion folder, so the page looks like the rest of your docs. Set only what differs from the archeion theme; everything else is derived, including dark mode.

`"mark": false` hides the Archeion mark, a link to this repo, from the page's top bar.

A `theme.json` for `"custom"`:

```json
{
  "brand": {
    "accent": "#0a7d5a",
    "fontSans": "Inter, system-ui, sans-serif",
    "fontSize": 15,
    "radius": 8,
    "density": "compact"
  }
}
```

- **`brand`**: `background`, `surface`, `text`, `muted`, `border`, `accent`, `accentText`, `success`, `warning` and `danger` (hex colours), `fontSans` and `fontMono` (font-family lists), `fontSize` and `radius` (px), and `density` (`compact` or `roomy`).
- **`dark`**: any of the colours again, for dark mode. Colours you leave out are derived from `brand`.
- **`modes`**: `["light"]` or `["dark"]` for a page with one mode and no switch.
- **`tokens`**: any design token by name, such as `"cat-3": "#c2410c"`, when the brand isn't enough.

The page loads no fonts itself, so name fonts your site already serves, with a fallback. `archeion check` fails on a key or value it doesn't know, and on `"custom"` without a `theme.json`; it notes a `theme.json` that a built-in theme leaves unread, and `build` and `check` warn when a colour pair falls below WCAG AA contrast.

## Licence

[MIT](LICENSE)
