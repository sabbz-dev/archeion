# ADR 0005: Views

- **Status:** Accepted 2026-11-28 (#6); superseded by [ADR 0008](0008-the-page.md) (#29), except decisions 6 and 7; decision 6's single date superseded by ADR 0008, amended 2026-11-30 (#45), except its limits; decision 7's keys over the link cap amended by ADR 0008, amended 2026-11-30 (proposed): the Hive judges the cap on the rules in view and draws a listed key on request
- **Date:** 2026-11-28
- **From:** isoloop's [ADR 0026](https://github.com/isoloop/isoloop/blob/main/docs/adr/0026-rules-registry.md) (decision 15, amended 2026-11-28), chosen from eight prototypes built on isoloop's real registry.

## Context

A registry of hundreds of rules needs more than a table: a reader asks what holds now, what changed when, how areas connect, where facts come from and where the registry is weak.

## Decision

### 1. Six tabs

The page has six tabs, routed by the URL's hash: Board, Agenda, Hive, Keywords, Timeline and Sources. Each tab is its own module next to a small shell that holds the tabs, the shared filters, the theme and the rule drawer.

Rules: `view.tabs`, `view.modules`

### 2. Hive

The Hive tab draws one axis per concept and a dot per rule, ordered by first event date and coloured by status, with links as curves between axes.

Rules: `view.hive`

### 3. Keywords

The Keywords tab holds the keyword glossary, each keyword with its definition and its rules by concept, and the keyword map, which joins keywords that tag the same rules.

Rules: `view.keywords`

### 4. Timeline

The Timeline tab shows every event in one lane per concept, by date, with release tags as lines. A Churn heatmap counts `amended`, `clarified` and `corrected` events per concept and day.

Rules: `view.timeline`

### 5. Sources

The Sources tab shows which ADRs feed which concepts, a treemap of the `code` paths rules cite, and a Health list of where the registry is weak.

Rules: `view.sources`

### 6. As of

Board, Agenda and Hive have an "as of" option that rebuilds each rule as it stood on a chosen date or release, and a diff that lists what changed between two points. Its limits are accepted: events have no time, so a point includes its whole day; earlier wording comes from `prev`, which is free text; and only the statement and status have a history.

Rules: `view.as-of`, `view.as-of-limits`

### 7. Links

Links between rules are derived when the page is built, in four kinds: `related` and `supersededBy`, the same ADR section, a shared symbol, and a shared `code` path. A key shared by more than the link cap (12 by default) makes no links, and the page lists it instead. A link from a key shared by n rules weighs 1/(n−1), so a narrow key counts more than a broad one.

Rules: `view.links`, `view.link-cap`, `view.link-weight`

## Consequences

- The page answers what holds, when it changed, how areas connect and where facts live, without a server.
- Derived links are noisier than written ones; the cap and the weights keep the broad ones from drowning the rest.

## Alternatives considered

- **A concept matrix with a chord diagram, and a honeycomb:** built as prototypes and not taken. The matrix read well at rest but the hive plot covered the same question; the chord and the honeycomb were hard to read at this size.
