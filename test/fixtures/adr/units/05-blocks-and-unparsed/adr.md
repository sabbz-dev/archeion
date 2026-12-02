# ADR 0020: Config files

- **Status:** Accepted
- **Date:** 2026-11-01

## Context

Settings are spread across environment variables.

## Decision

### 1. One config file

The config lives in `app.json`. Its keys:

| Key | Default |
| --- | --- |
| `port` | `8080` |
| `host` | `"localhost"` |

An example:

```json
{ "port": 9090 }
```

```md
### 9. Not a heading
Rules: `not.a-rule`
```

Rules: `cfg.file`, `cfg.port`, `cfg.host`

### 2. Unknown keys fail

> Unknown keys are refused at start, with the key's name.

    $ app --check
    unknown key "prot"

Rules: `cfg.unknown-keys`

### 3. Comments

<details>
<summary>Why not JSON5</summary>
A second parser for one feature.
</details>

Comments are not allowed.

Rules: `cfg.no-comments`

Not taken
---------

- **YAML:** indentation errors are silent.
