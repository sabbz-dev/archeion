# ADR 0012: Caching responses

- **Status:** Accepted
- **Date:** 2026-10-02

## Context

Responses are fetched again on every page load.

## Decision

### The cache

Responses are cached for `300` seconds by default.

Rules: `cache.ttl`

### What is never cached

Responses with a `Set-Cookie` header are never cached.

Rules: `cache.no-cookies`

#### Amended 2026-10-20: errors

Error responses (`5xx`) are never cached either.

Rules: `cache.no-errors`

## Consequences

Pages load faster after the first visit.

## Options

- **No cache:** every load pays the full cost.
