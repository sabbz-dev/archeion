# ADR 0008: The page

- **Status:** Proposed
- **Date:** 2026-11-29
- **Supersedes:** [ADR 0005](0005-views.md) (views), except its decisions 6 and 7 on As of's limits and on links, which still hold.

## Context

The maintainer judged the page that shipped in `0.1.0-next.1` not good enough to release: its look, its structure and its interactions all needed work. The Board and Agenda ideas and the graphs were worth keeping. The redesign was grilled on 2026-11-29 (questions 1 to 28) and decided before 0.1.0, with no release date set.

Three throwaway prototypes were built on isoloop's real registry (483 rules, 2,139 links): Reference (reading first), Workbench (dense, everything on one screen) and Map (graph first). The maintainer chose Workbench, but with one main column at a time, since the first build put too much on one page, and took Map in as a tab. A fourth prototype, Workbench 2, merged them and was checked in a browser at 1280 and 420 pixels wide in both themes. This ADR records that page, including 12 details the prototype settled that the grill didn't. The themes it uses are in [ADR 0006](0006-design-system.md), amended 2026-11-29.

The code lands on a `redesign` branch, which merges into `main` only after this ADR is accepted. Adjustments made on the live page go into amendments before that merge.

## Decision

### 1. What stays

The page stays one self-contained HTML file with the registry inlined, with no UI framework and no chart library. Colours and sizes come only from tokens. The build-time model and `rules.json` don't change; only the page does. Everything the six tabs of ADR 0005 showed carries over unless a decision below says where it went.

Rules: `view.page-stays`

### 2. Five tabs, one column at a time

The page has five tabs, routed by the URL's hash: Board, Agenda, Hive, Map and Timeline. One tab fills the main column at a time. Each tab is its own module next to a shell that holds the top bar, the filter drawer and the rule panel.

Rules: `view.five-tabs`, `view.modules`

### 3. The top bar

The top bar has two rows. The first holds the title, search and the theme controls; the second holds the tabs, with As of at its right end. Search is always visible. At phone width the filters open from a button in the top bar.

Rules: `view.top-bar`

### 4. The filter drawer

Filters sit in a drawer on the left that minimises to a narrow rail. The rail shows how many filters are active: one per chosen concept, one for a keyword, and one when the status set isn't the default. The default status set is active, decided and proposed. A hidden status is filtered out, not shown dimmed.

Keywords are a facet in the drawer, with the keyword's definition and a find box of their own, and they list only keywords that tag a rule the other filters leave visible. Choosing a keyword narrows every tab.

Rules: `view.drawer`, `view.status-filter`, `view.keywords-facet`

### 5. The rule panel

Choosing a rule on any tab opens it in one panel on the right. On a wide screen the panel sits beside the main column; below 1180 pixels it covers the page. Escape closes it. Every rule has a link of its own.

The panel shows, in this order: its History, each event with its why and its source, and the wording before each amendment; Related rules; Connected rules, grouped by link kind with at most 24 per kind; Keywords; and Sources: the ADR sections it was decided in, its `code` paths, and the health checks that name it, or "no warnings".

Rules: `view.panel`, `view.panel-sections`, `view.panel-sources`

### 6. Board

The Board keeps its layout: concepts as columns, rules as cards. A card shows its status by shape as well as colour: a solid dot for active, a ring for decided, a dashed ring for proposed, a struck mark for rejected or withdrawn, and a square for superseded. It shows the rule's values as code and a "changed since" mark. Each concept column collapses.

Rules: `view.board`, `view.status-shapes`

### 7. Agenda

The Agenda lists events newest first, grouped by day or by release, in pages. With As of in the past it stops at the chosen date.

Rules: `view.agenda`

### 8. Hive

The Hive keeps ADR 0005's axes and dots, and shows only links that cross concepts.

Rules: `view.hive`

### 9. Map

The Map draws every rule as a point and each concept as a region. Regions sit near the concepts they link to most, and a region's most connected rules sit at its centre. It pans, zooms, and goes to a region when its name is chosen. Arrow keys move to the nearest rule in that direction. It fits its column, and refits when the panel opens until the reader pans or zooms.

Rules: `view.map`

### 10. Link kinds shown by default

Hive and Map start with two link kinds on, `related` and the same ADR section, and with shared symbols and shared `code` paths off. The reader turns kinds on and off.

Rules: `view.link-defaults`

### 11. Timeline

The Timeline is a table: one row per concept, one column per day, with release days marked. Arrow keys move between cells, and Enter lists a cell's events. It has two modes. Events colours each mark by one of five event families. Churn is a 5-step heat ramp of `amended`, `clarified` and `corrected` events.

Rules: `view.timeline`

### 12. As of

As of sits in the top bar and every tab follows it. It's a slider that steps over the days that have events; `[` and `]` step it from the keyboard, and "Back to today" shows whenever it isn't today. With As of in the past, "changed since" marks a rule whose status or statement differs from today, the Agenda stops at the date, the Timeline hatches the days after it, and the panel shows the statement as it was and fades later events. ADR 0005's limits still hold. The diff between two points carries over; where it sits is settled when it's built.

Rules: `view.as-of`, `view.as-of-steps`

### 13. Keyboard and tables

`1` to `5` choose a tab, `/` searches, `j` and `k` step through rules, `f` opens or minimises the drawer, `t` switches a chart to its table, `Escape` closes the panel, and `?` lists every key. Every chart, Hive, Map and Timeline, has a keyboard path and a table that shows the same data.

Rules: `view.keys`, `view.chart-tables`

### 14. Narrow screens and size

Below 1180 pixels the rule panel covers the page, and below 760 pixels the drawer opens over the page behind a scrim. The page stays responsive at 2,000 rules. Colours meet WCAG AA in every theme and mode Archeion ships.

Rules: `view.breakpoints`, `view.scale`

### 15. The theme dialog

The page has a theme dialog that shows the theme in use as `theme.json` ([ADR 0006](0006-design-system.md), amended 2026-11-29), lets a reader try changes live with a table of contrast results, and rejects unknown keys. Nothing it changes is saved.

Rules: `view.theme-dialog`

## Consequences

- A reader sees one thing at a time, and the selected rule follows them from tab to tab.
- Keywords and Sources stop being tabs. ADR 0005's keyword map, the Sources view of which ADRs feed which concepts, the treemap of `code` paths and the registry-wide Health list have no place yet; they come back only if a later decision gives them one.
- The page is built for keyboard and screen-reader use from the start, which brings 0.4.0's chart items into 0.1.0.

## Alternatives considered

- **Reference, as built:** a document of chapters with charts opened on request. It read well, but put the Board, the idea the maintainer wanted kept, behind a reading layout.
- **Workbench, as first built:** Board, Agenda, the panel and the Hive on one screen. Too much on one page to follow.
- **Map, as built:** the graph as the landing page. Interesting as a page, so it became the Map tab rather than the whole page.
- **A UI framework:** faster to build rich interactions with, but a dependency for a page that renders once from inlined data. A later decision can revisit this if the page needs one.
