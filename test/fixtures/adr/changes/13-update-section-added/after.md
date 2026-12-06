---
status: accepted
date: 2025-05-02
---

# Cache build outputs

## Update 2025-09-14 — the cache moved to object storage

The cache now lives in a bucket, not on the build host. Keys are unchanged.

## Context and Problem Statement

Clean builds take 40 minutes, and most of it rebuilds what didn't change.

## Decision Outcome

Chosen option: a content-addressed cache keyed by the hash of each step's inputs.

### Keys

A key is the SHA-256 of the step's inputs and its tool versions.

### Revision (2025-07-01)

Keys also include the target platform, once two platforms had shared one entry.

### Consequences

* Good, because unchanged steps finish in seconds.

## Refinement 2 (2025-11-20)

Entries older than `30` days are evicted.

### Eviction runs nightly

A scheduled job deletes the expired entries at 02:00 UTC.

### Why not evict on read

Reads would pay for deletes, and the hot path must stay fast.

### Consequences

* Bad, because a rarely used step rebuilds once a month.

### Follow-up (2025-12-03)

Pinned entries are never evicted, and neither are entries a release tag points to.
