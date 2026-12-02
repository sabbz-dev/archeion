# ADR 0017: The balancer

- **Status:** Accepted 2026-11-10; amended 2026-11-16; amended 2026-11-24
- **Date:** 2026-11-10

## Context

Workers fall behind under load.

## Decision

### When the balancer acts

1. **The balancer acts every `250` ms.** It moves at most `2` tasks per tick. *(Amended 2026-11-16: at most `4` tasks per tick when a worker is more than `1000` tasks behind.)*

   Rules: `bal.tick`
2. **A worker is behind** when its backlog is over `100` tasks.
   - A worker that is behind gets an event (amended 2026-11-24: the event carries the backlog size), so the app can see it.

   Amended 2026-11-20: the backlog counts only tasks older than `50` ms.

   Rules: `bal.behind`, `bal.behind-event`

### What it never does

3. **The balancer never moves a pinned task.**

   Rules: `bal.pinned`

## Consequences

- Load spreads within a second.

## Alternatives considered

- **Work stealing:** each worker takes from the others. More moving parts.
- **A fixed split:** no balancing at all. Rejected because load is uneven.
