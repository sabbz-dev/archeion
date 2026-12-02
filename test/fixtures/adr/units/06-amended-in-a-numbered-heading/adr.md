# ADR 0011: Breaking changes

- **Status:** Accepted 2026-11-01; amended 2026-11-24
- **Date:** 2026-11-01

## Decision

### 9. Breaking changes wait for a major version

A breaking change ships only in a major version.

Rules: `rel.breaking-major`

### 10. A breaking change ships with a codemod (amended 2026-11-24)

Every breaking change ships with a codemod, except a removal with no replacement.

Rules: `rel.codemod`

## Consequences

Upgrades are mechanical.
