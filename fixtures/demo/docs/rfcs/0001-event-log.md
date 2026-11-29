# RFC 0001: The event log

- **Status:** Draft
- **Date:** 2026-03-02

## Compaction

Once a log segment holds only superseded events, a background task rewrites it without them.

## Open questions

When compaction runs, and whether it can pause under load.
