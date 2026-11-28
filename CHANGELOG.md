# @sabbz/archeion

## 0.1.0-next.0

### Minor Changes

- 9cff378: The first preview of the `archeion` command: `serve` (localhost, port 2724 or the next free one, rebuilt on change), `build` (the rules README and a self-contained site, with `--out` and `--base`), `check` (validates the registry, for CI) and `ship` (marks planned rules as shipped, with `--dry`). Every command rejects flags it doesn't know.

### Patch Changes

- 85abe1a: `archeion check` now treats a heading that says "clarified" like one that says "amended": it needs its own `Rules:` line.
