# ADR 0040: Release trains

- **Status:** ✅ Accepted
- **Date:** 2026-09-01

## Decisions

1. **A release train leaves every `2` weeks.** Whatever is merged by then goes.

   Rules: `rel.train`
2. **A hotfix skips the train.** To ship one:
   1. Branch from the last tag.
   2. Cherry-pick the fix.
   3. Tag and publish.

   UPDATE 2026-10-12: a hotfix also needs a second reviewer.

   Rules: `rel.hotfix`

## Consequences

- Releases are predictable.
