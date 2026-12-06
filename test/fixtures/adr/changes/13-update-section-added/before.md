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

Keys also include the target platform, after two platforms shared an entry.

### Consequences

* Good, because unchanged steps finish in seconds.

