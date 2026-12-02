# ADR 021: Snapshot pruning

## Changelog

- 2023-04-02: first draft
- 2023-05-10: the pruning interval made configurable
- 2023-08-21: keep `3` snapshots by default

## Status

ACCEPTED

## Context

Snapshots fill the disk on long-running nodes.

## Decision

### Snapshot interval

A snapshot is taken every `1000` blocks by default.

### Pruning

1. Stop the snapshot worker.
2. Delete snapshots older than the newest `keep-recent`.
3. Restart the worker.

Only the newest `3` snapshots are kept unless `keep-recent` is set.

## Consequences

### Positive

- Disk use is bounded.

## References

- [ADR 008](./adr-008-snapshots.md)
