# The CLI surface

This page lists what the `archeion` command promises a script or a CI job, from 0.4.0. Anything here that goes away or changes keeps working for one minor release and prints a warning first ([ADR 0011, decision 9](adr/0011-format-versions-spec-migrate.md#9-cli-deprecations)). Before 1.0 a minor release may still change it, but only after that warning. A patch release only fixes.

The registry files are a separate promise: [the format spec](spec.md) covers them, and `archeion migrate` moves them from one format to the next.

## Commands and flags

Every command except `skill` takes `--root <dir>`. Every command rejects a flag it doesn't know, and `--help` prints the usage.

| Command | Flags |
| --- | --- |
| `serve` | `--port <n>`: the first port to try. The default is 2724. |
| `build` | `--out <dir>`, `--base <path>`, `--specimen` |
| `check` | `--base <rev>`, `--no-rules`, `--rules-moved`, `--record`, `--json` |
| `triage` | `--base <rev>`, `--changed`, `--json` |
| `ship <version>` | `--date <YYYY-MM-DD>`, `--dry` |
| `migrate` | `--dry-run`, `--json` |
| `skill` | `--dir <path>`, `--force`, `--print <name>`: prints a part of the skill, `init` or `migrate`, and installs nothing. With it, `skill` takes no other flag. |

`archeion --version` prints the version and nothing else.

## Exit codes

| Code | Meaning |
| --- | --- |
| 0 | The command did what it was asked. |
| 1 | It ran and failed: `check` found a problem, `migrate` refused (a dirty tree, a newer format, a file it can't read), `skill` refused to replace an edited copy, or a command stopped on an error. |
| 2 | Bad usage: an unknown command or flag, or a value of the wrong shape. |

`migrate` exits 0 with a to-do still pending, because `check` reports those problems. `check` exits 0 on a registry in the format before, when nothing else fails.

## Output

- **`check` problems:** one line each, `error   <file>: <message> [<id>]`. Under GitHub Actions (`GITHUB_ACTIONS=true`) each is a `::error file=<file>::<message> [<id>]` annotation, and each notice a `::notice::` line.
- **Check ids:** the ids in [the spec's Checks table](spec.md#checks). A message may be reworded; its id stays.
- **`check --json`:** `{ "version": 1, "problems": [{ "id", "file", "message", "rule"? }], "notices": [{ "message" }], "recorded"?: "<sha>" }`, on stdout and nothing else.
- **`migrate --json`:** `{ "version": 1, "from", "to", "applied": [{ "step", "file", "message", "rule"? }], "todo": [<check --json problems>], "otherProblems", "notices": [{ "message" }] }`.
- **The format notice:** on a registry in the format before, a notice that starts with `format <n>: run archeion migrate`. Scripts may look for that text.
- **The nothing-to-do line:** `triage`'s text output, with or without `--changed`, has a line that starts with `nothing for an agent to do: run archeion check --record` when `/archeion update` would stop early and `check` passes ([ADR 0012, decision 6](adr/0012-cheaper-agent-runs.md#6-triage-says-when-there-is-nothing-to-do)). A CI job may look for that text and skip starting an agent. What follows it on the line may change.

The other text the commands print, such as `build`'s list of files and `ship`'s summary, is for people. Its wording may change in any release.

## Not covered

These may change in any minor release, with no warning:

- **`triage --json`, with or without `--changed`.** It's the skill's input, and the skill ships with the CLI of the same version. Its own `"version"` is 3 from 0.6.0. With `--changed` it also prints what `/archeion update` looks up first: the CLI's version, the Archeion folder, `archeion.json` and `state.json`. The `--changed` flag itself is covered, like every flag in the table above.
- **`web/rules.json`.** It's the data the page reads. A host may read it, knowing it may change before 1.0.
- **The skill's own steps and wording,** in `SKILL.md` and in what `archeion skill --print` prints. `archeion skill` installs the `SKILL.md` that matches the CLI.
