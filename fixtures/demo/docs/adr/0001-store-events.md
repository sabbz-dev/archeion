# ADR 0001: Store events in an append-only log

- **Status:** Accepted
- **Date:** 2026-01-10

## Context

The service loses events on restart.

## Decision

### 1. An append-only log

Events are appended to a log on disk and never rewritten.

Rules: `store.append-only`

### 2. Flush every 50 ms

Appends are flushed in batches, every 50 ms or 500 events.

Rules: `store.flush-batch`

### Amended 2026-02-01: flush every 20 ms

The flush interval drops to 20 ms.

Rules: `store.flush-batch`

## Alternatives considered

- **A database:** another service to run, for a log we only append to.

Rules: `store.no-database`
