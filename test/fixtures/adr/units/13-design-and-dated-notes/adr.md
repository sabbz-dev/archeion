# ADR 012: Batch writes to the ledger

> **Update (2025-10-02):** batches are also capped at `4` MiB.

## Changelog

- 2025-06-10: Initial draft
- 2025-10-02: Size cap

## Context

Each write is its own transaction today, and the ledger spends most of its time on commits.

## Decision

Writes are grouped into batches, as the design below sets out.

## Detailed Design

### Batch size

A batch closes after `500` writes or `200` ms, whichever comes first.

### Ordering

Writes keep their order inside a batch and across batches.

## Design Goals

Keep the write path simple enough to reason about.

## Status

Accepted

## Consequences

- Commit overhead drops by an order of magnitude.
- Note (2025-11-15): a failed batch is retried whole, so writers must be idempotent.
  The retry limit is `3`.
- A slow writer delays its batch.
