# ADR 0031: The cache module

## Status

Accepted

## Context

Reads repeat across requests.

## Decision

We will add a `cache` module that keeps read results for `30` seconds.

Rules: `cache.module`

### Keys

A key is the request's path and its query, sorted.

Rules: `cache.keys`

### Eviction

The oldest entry goes first once the cache holds `1000` entries.

Rules: `cache.eviction`

### Alternatives considered for eviction

- Least frequently used: more bookkeeping for little gain.

## Consequences

- Repeated reads return within a millisecond.
