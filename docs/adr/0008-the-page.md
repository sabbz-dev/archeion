# ADR 0008: The page

- **Status:** Accepted 2026-11-29 (#29); amended 2026-11-29 (#37); amended 2026-11-30 (#42); amended 2026-11-30 (#44); amended 2026-11-30 (#45); amended 2026-11-30 (#48); amended 2026-11-30 (#51); amended 2026-12-01 (#53); amended 2026-12-01 (#55); amended 2026-12-01 (#59)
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

Rules: `view.five-tabs`, `view.modules`, `view.tabs`

### 3. The top bar

The top bar has two rows. The first holds the title, search and the theme controls; the second holds the tabs, with As of at its right end. Search is always visible. At phone width the filters open from a button in the top bar.

Rules: `view.top-bar`

### 4. The filter drawer

Filters sit in a drawer on the left that minimises to a narrow rail. The rail shows how many filters are active: one per chosen concept, one for a keyword, and one when the status set isn't the default. The default status set is active, decided and proposed. A hidden status is filtered out, not shown dimmed.

Keywords are a facet in the drawer, with the keyword's definition and a find box of their own, and they list only keywords that tag a rule the other filters leave visible. Choosing a keyword narrows every tab.

Rules: `view.drawer`, `view.status-filter`, `view.keywords-facet`, `view.keywords`

### 5. The rule panel

Choosing a rule on any tab opens it in one panel on the right. On a wide screen the panel sits beside the main column; below 1180 pixels it covers the page. Escape closes it. Every rule has a link of its own.

The panel shows, in this order: its History, each event with its why and its source, and the wording before each amendment; Related rules; Connected rules, grouped by link kind with at most 24 per kind; Keywords; and Sources: the ADR sections it was decided in, its `code` paths, and the health checks that name it, or "no warnings".

Rules: `view.panel`, `view.panel-sections`, `view.panel-sources`, `view.sources`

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

### Amended 2026-11-29: a sixth tab, and Health as a filter

Accepted 2026-11-30 (#37). Grilled after the redesign was built (questions 29 to 33), because four views of ADR 0005 had no place and decision 1 says nothing is lost. This changes decisions 2, 4 and 13, and the second consequence.

The page has six tabs: Board, Agenda, Hive, Map, Timeline and Sources, and `1` to `6` choose them. Sources holds the views of the whole registry: the keyword map, which ADRs feed which concepts, and the treemap of `code` paths.

Health is a section at the bottom of the filter drawer. It lists each kind of health warning with its count, such as rules without keywords, and choosing one filters every tab to the rules it names. It counts as one active filter.

As built (#38):

- The Sources tab has three views, Keywords, ADRs and Code, switched in the column's heading; Keywords opens first, and the choice is remembered when the browser allows. Keywords is the keyword map; ADRs is a Sankey of the rules each ADR gives each concept; Code is a treemap of the cited paths, grouped by folder.
- **The old keyword Glossary is gone,** and so is the treemap's "Most cited" table: each view's table, the keyword table and the table of every code path, takes their place. This drops a view the old page had, against decision 1's promise that nothing is lost, so it's marked for the maintainer's review.
- The keyword map lays out every keyword whatever the keyword filter says, and follows every other filter, the search and As of. Picking a keyword shows its definition, its ties as chips, its rules and a button that filters every tab by it.
- All three charts share one keyboard path: the arrow keys move to the nearest mark in that direction, counting distance off the arrow's line double, and Enter picks it as a click would. Switching view, or between a chart and its table, starts at the top of the column.
- Below 760 pixels the keyword map labels only the picked keyword, its ties and the cursor, and the Sankey shows ADR numbers without counts.
- A Health check that names rules is a filter that holds one check at a time, counted over the rules the statuses, concepts and keyword leave; a check with none is disabled. A check that names ADR files or concepts opens a list instead, and a listed concept toggles the concept filter.

Rules: `view.six-tabs`, `view.sources-tab`, `view.health-filter`, `view.five-tabs`, `view.keys`

### Amended 2026-11-29: link kinds, As of's changes and the theme dialog

Accepted 2026-11-30 (#37). Grilled with the sixth tab. This changes decisions 10, 12 and 15.

**Hive's link kinds.** The Hive starts with `related`, same-ADR-section and shared-symbol links on, and shared-`code` links off. The Map keeps decision 10's defaults. In isoloop's registry every `related` link stays inside one concept, so with decision 10's defaults the Hive drew 39 links; with shared symbols it draws 157. The choice is remembered under a new key, so a reader's old choice doesn't hide the new default.

**What changed.** With As of in the past, the As of control shows how many rules changed since that day. Choosing the count, or pressing `c`, opens a list in the main column of the rules added, removed, and changed in status or wording between that day and today, grouped by kind; each rule opens in the panel. It replaces the old page's Compare view, which the first build removed. As built (#39):

- The groups are Added since (the rule didn't exist then), Ended since (its status became withdrawn, rejected or superseded), Status changed and Wording changed, in that order of precedence; a rule appears once, and a status change that also reworded shows both, with the earlier status or wording.
- The list ignores the status filter, which would hide every rule that ended, and follows the concepts, the keyword and the search; the count follows the same set.
- `c` opens and closes the list while As of is in the past, and choosing a tab closes it. Escape closes, in order, a dialog, the search field, the panel, the drawer at phone width, then the list.

**The theme dialog** shows the theme in use, where each brand token comes from (the shipped default or `.archeion/theme.json`), and the contrast results in each mode. It's read-only: a static page can't save a file, so a theme is changed in the file. As built (#39), it opens from a Theme button in the top bar, an icon below 760 pixels, and lists each brand token with its value and source, the dark colours as derived or set, the names of any token overrides without their values, and the 13 contrast pairs per mode as pass or below the ratio needed.

Rules: `view.link-defaults`, `view.as-of-changes`, `view.theme-dialog`

### Clarified 2026-11-29: the shell, search and the Board, as built

Accepted 2026-11-30 (#37). Settled while building the shell (#30).

- Search matches the statement, id, knob, `code`, errors, aliases, symbols, event refs and whys, and keyword labels; every word must match. There's no separate symbol filter.
- The keyword facet holds one keyword at a time.
- "Changed since" marks a rule whose status or statement differs from today, not one that only has later events.
- The panel's Sources section treats an event ref of the form `kind/name#anchor` as a source when its anchor isn't only digits, and groups sources by document.
- Each tab handles `t` and its own chart keys; the shell lists every key.
- Board columns stay collapsed while the page is open, and are remembered when the browser allows.
- Below 760 pixels the tab key hints are hidden and the title is shortened, so the top bar fits.
- The selected tab is kept in view in the tab row, which scrolls sideways at narrow widths (#38).
- A filter count of 0 isn't shown, on the rail or on the phone's Filters button (#39).
- The panel's "Decided in" shows the ADR section's title, or its anchor when the build has no title for it, never the raw ref (#39).
- The panel's "No keywords" note says the keyword filter and the keyword map can't find such rules (#38, #39).

Rules: `view.search`, `view.changed-since`, `view.board`

Rules: (bears on) `view.keys`

### Clarified 2026-11-29: Agenda, as built

Accepted 2026-11-30 (#37). Settled while building the Agenda (#31).

- A page holds 200 events. Changing the grouping, search, filters or As of returns to the first page and the top; "Show more" keeps the scroll.
- When grouped by release, an event belongs to the first release dated on or after it, and later events are "Not released yet"; each release heading shows its date.
- A row shows the event's type in its family colour, the rule id, its concept and source, and the why clamped to two lines. Below 760 pixels the type sits above the rest of the row.
- `j` and `k` step through rules in the order their first event appears, not through events; a selected rule highlights all its rows.
- The grouping is remembered when the browser allows.

Rules: `view.agenda`

### Clarified 2026-11-29: Hive, as built

Accepted 2026-11-30 (#37). Settled while building the Hive (#34).

- The plot is drawn at the smaller of its box's width and height, up to the plot's maximum size, centred, without scrolling the page.
- The link-kind choices sit in the column's heading, count only links across concepts, and are remembered under a key of their own.
- The table lists link counts per pair of concepts, or with a rule selected, that rule's links across concepts; a row opens its rule.
- The first arrow key puts the cursor on the selected rule, or on the first rule of the first axis; Left and Right keep the cursor's place along the axis.
- A rule changed since the As of day has a ring around its dot. Hovering an axis traces every link of its concept.
- Keys shared by too many rules to draw are listed in a collapsed note under the plot. In a narrow plot, axes are labelled with the concept's prefix.

Rules: `view.hive`

### Clarified 2026-11-29: Map, as built

Accepted 2026-11-30 (#37). Settled while building the Map (#33).

- The layout is computed once from every rule and is the same for the same registry, so filters and As of hide points without moving the rest; a region with no rule shown fades.
- Regions are placed largest first, then the one that links most to those already placed, each on a spiral from the weighted centre of its links.
- A dot grows with its link count, up to 30 links. A superseded rule is a small square; other statuses use the status shapes of decision 6.
- Links inside a concept are straight; links across concepts bow out.
- When fitting everything would crowd the points, the Map starts on its largest region at a readable zoom, with Fit all as a button. Region names keep their size as it zooms, and zoom is limited to between half the smaller and 8 times the larger of the fitted and readable zooms.
- The table puts each statement under its rule's id, so it fits a phone.

Rules: `view.map`

### Clarified 2026-11-29: Timeline, as built

Accepted 2026-11-30 (#37). Settled while building the Timeline (#32) and in the maintainer's first two rounds of feedback on the live page (#35, #36).

- The grid runs from the first event to today, whatever As of shows; As of hatches the later days. It fills its column: the label column has a fixed width and the days share the rest, each at least a set minimum, and the grid scrolls sideways when they don't fit.
- Events uses the design system's 5 event families. A cell shows at most 3 rows of marks, as many per row as its width holds, and a 4th row "+n" for the rest; a lane grows when it needs that row.
- Each mark opens its own rule. A mark is a 12-pixel square, below WCAG 2.2's 24-pixel target size, under its exception for targets also reachable another way: every event is also in the cell's full-width list. Only the listed cell's marks are in the tab order.
- While a rule is selected its marks stay at full strength and every other mark fades; with nothing selected, hovering or focusing a mark does the same for its rule, and selection wins over hover. A selected rule's mark moves to the front of its cell so it's never hidden behind "+n".
- Churn's heat step is a cell's count over the busiest cell shown, in 5 steps.
- The range is All, 14 days, 7 days, or the 7 days around the latest release. The mode is remembered when the browser allows; the range and the table are not.
- A listed cell's events sit under the grid and take at most 38% of the column, and `j` and `k` step through that cell's rules. The listed cell clears when the mode changes or its day or concept is no longer shown.

Rules: `view.timeline`, `view.timeline-cells`

### Amended 2026-11-30: the Board's headers and layout

Accepted 2026-11-30 (#42). The maintainer's first round of feedback on the live page, built in #41. This changes decision 6, and the shell clarification's line on Board columns.

- Every concept starts collapsed, so a first visit shows the whole registry at a glance. The concepts a reader opens are remembered when the browser allows, in place of the collapsed ones. "Expand all" and "Collapse all" open and close them all.
- Columns are at least 22rem wide, and as many as fit are laid out as masonry: each concept, in order, goes to the shortest column. CSS columns balanced the page around one open concept and left the other columns empty.
- A concept's header shows its shown rules by status, as each status's mark and count for the statuses present, then its total as a count badge. The column's own heading keeps only the total of shown rules.
- The header's chevron points right when closed and down when open, and turns when toggled unless the reader prefers reduced motion. The title, the breakdown and the badge share the title's baseline, and the chevron and the status marks are centred on the capitals of the text beside them.

Rules: `view.board`, `view.board-headers`

### Amended 2026-11-30: the filter drawer

Accepted 2026-11-30 (#42). The same round of feedback (#41). This changes decision 4.

- The drawer's sections, Status, Concepts, Keywords and Health, are accordions with the Board's header: a chevron, the section's name and a count badge of its active filters, hidden at 0. Status and Concepts start open and Keywords and Health closed, and each section's state is remembered when the browser allows. A section's reset or clear link sits at the far end of its header.
- The filter count on the rail and on the phone's Filters button is the total of the active filter items, which is the sum of the section badges: each status turned on, each concept chosen, a keyword and a Health check. With the default statuses it's 3, and it's hidden only at 0. This replaces decision 4's count, which counted the statuses as one filter, and only when they weren't the default. "Clear every filter" still shows only when a filter differs from the defaults.
- A concept's count is the number of rules choosing it would show, given every other filter, the search and As of; a status's count is the same, given the other filters. A concept no rule would match stays listed, faded.
- The drawer's head sets "Filters" and the shown count on one baseline, the count in the UI font with figures of one width.

Rules: `view.drawer`, `view.drawer-sections`, `view.facet-counts`

### Amended 2026-11-30: the rule panel and the Timeline

Accepted 2026-11-30 (#42). The same round of feedback (#41). This changes decisions 5 and 11.

- The rule's facts, such as its status, concept and version, sit in a card of their own between the statement and the History. In the status row, tags such as "experimental" and "repo" are compact, so every row is one line high.
- Each History event is drawn with the Timeline's own mark for its type, the design system's event icon, on the line that joins the events and centred on the event's first line.
- "Show in timeline", under the last event, opens the Timeline with the rule selected and the panel still on it. The Timeline shows its grid in Events mode, where marks are drawn; switches its range to All when the current range shows none of the rule's events; and scrolls so every event is in view, or, when they don't fit, the most recent.
- While a rule is selected on the Timeline, its concept's row carries a faint band of the accent. The row's day dividers take the same tint so they keep their contrast, and a release day's line keeps its colour.

Rules: `view.panel-sections`, `view.show-in-timeline`, `view.timeline-band`

### Clarified 2026-11-30: the page never scrolls as a whole

Accepted 2026-11-30 (#42). Found in the same round of feedback (#41).

The shell fills the window and only its panes scroll: the drawer, the main column and the panel. Each pane is the containing block of anything placed absolutely inside it, such as the screen-reader labels beside status marks. Before, those labels were placed against the page, so a long open Board made the whole page taller than the window and the shell scrolled away. The smoke test checks that the page itself never scrolls, on every tab, with every concept and the panel open. A column's title and its summary sit on one baseline.

Rules: `view.no-page-scroll`

### Amended 2026-11-30: the top bar's name, tabs and As of row

Accepted 2026-11-30 (#44). Settled in the maintainer's walk-through of the page's frame, built in #43. This changes decisions 3 and 13, and the shell clarification's line on narrow screens.

- The top bar's first row holds the page's name, "<project> Archeion" ([ADR 0004](0004-checks-and-generated-files.md), amended 2026-11-30). At phone width the name has a line of its own, and it's cut short only when it's wider than the screen.
- No key hints are drawn beside the tabs, at any width: on this page a number beside a label reads as a count. Each tab names its key in its tooltip, such as "Board (1)", and in `aria-keyshortcuts`, and `?` lists every key. This replaces the shell clarification's line that hides the hints below 760 pixels. Decision 13's `1` to `5` has read `1` to `6` since the sixth tab (amended 2026-11-29).
- The tabs have no side padding and a gap between them, on a strip with square corners, so the selected tab's underline isn't clipped at either end. On a phone the tabs sit on a rule of their own.
- In the As of row, "N changed" and "Back to today" sit on the left, and "As of" and the date are right-aligned against the slider. The slider has a fixed width and ends the row, its right edge in line with the top row's last control, so it never moves when the date changes width or As of leaves today; the smoke test checks this. On a phone the slider has a fixed width of its own and the buttons take the line below it.

Rules: `view.top-bar`, `view.keys`, `view.tab-strip`, `view.as-of-row`

### Amended 2026-11-30: As of is a range

Accepted 2026-11-30 (#45). Grilled in two rounds (questions 1 to 19) after the maintainer asked for a range in place of a single day, and accepted in full, with three questions on the draft after (20 to 22); it's built in its own PR into `redesign` (#46). This changes decisions 3, 7, 11 and 12, the What changed of the 2026-11-29 amendment, the shell clarification's "changed since", the Agenda, Hive and Timeline clarifications, the drawer amendment's counts, the panel amendment's "Show in timeline" and the frame amendment's As of row. It supersedes [ADR 0005](0005-views.md)'s decision 6 except its limits: a whole day at a time, earlier wording from `prev`, and a history for the statement and the status only.

**The control.**

- As of is one slider with two handles, a start and an end. By default the start is the earliest event's date and the end the latest's, so the default range hides nothing. While one handle is dragged the other fades, so the reader sees where it's going. The handles may meet, in a range of one bucket, but not cross.
- The track is in buckets that follow the data's span: days up to 92 days, weeks starting on Monday up to two years, and months beyond. A bucket is inclusive: a start is its bucket's first day and an end its last. Releases are ticks on the track, and a handle released within half a bucket of a tick snaps to the release's own date.
- Under the track, a faint histogram shows how many events each bucket holds, one bar per bucket in a muted token. It's decoration, not a control.
- Each handle is a slider of its own (`role="slider"`), named by its `aria-valuetext`, such as "Start, 17 Nov 2026". The arrow keys move a handle one bucket, Shift with an arrow moves it to the next release tick, and Home and End move it to the earliest and the latest date. `[` and `]` step the end handle one bucket; the start handle has no shortcut.

**The readout, Reset and the URL.**

- The readout replaces the "As of" label: "17 Nov 2026 → today", or "All time" at the default. It sits right-aligned against the slider, and the slider's box never moves. Reset, in place of "Back to today", shows when the range isn't the default, and it and "N changed" sit to the readout's left.
- The range lives in the URL, not in the browser's storage, as `?from=YYYY-MM-DD&to=YYYY-MM-DD`, each left out at its default, so an untouched page has a clean URL. A `to` with a date stays fixed; without one, the end is the latest event.
- On a phone the slider and the readout take a full-width row of their own under the tabs, with Reset and "N changed" below them, and every touch target is at least 24 pixels.

**What each tab shows.**

- The Board, Hive, Map and Sources show the rules as they stood at the end date, limited to those with at least one event in the range: a range of 17 to 23 Nov shows only the rules decided, changed, built or shipped that week. The Hive and the Map draw links only between rules that are both shown, as with the other filters.
- The Agenda follows the range; By day and By release are only groupings. Grouped by release, it lists only the releases in the range, and a release group that straddles the start shows only its events in the range, with its heading marked "partly in range".
- The Timeline's grid spans exactly the range, so dragging a handle zooms it as a preset does; the days after the end are no longer drawn hatched, since they're no longer drawn. Its presets stay in its heading as shortcuts that set both handles: "14 days" and "7 days" run from the end less 14 or 7 days to the end, "Around vX" from the release before vX to the release after it, and "All" from the earliest date to the latest. The preset that matches the range shows as selected, and a range dragged by hand selects none.
- The rule panel's History shows every event and fades those outside the range. A rule with no event in the range still opens, from search, `/` or a link, with a quiet note: "No events in 17–23 Nov."

**What changed.** "N changed" and its list are the net difference between the state at the start and the state at the end, grouped as new, status changed, superseded, removed and amended. A rule that changed and changed back doesn't count: it isn't a list of events, which the Agenda gives. "N changed" is hidden at the default range. With only the end moved, it compares the earliest date with the end, as the single date did.

**Counts, search and an empty range.**

- The range hides rules as a filter does: the drawer's "38 of 483", the column summaries and the facet counts follow it. It isn't counted in the filter badges or on the rail, and "Clear every filter" leaves it alone, since it has its own Reset.
- A column's summary names the range when it isn't the default, such as "38 rules with events 17–23 Nov · 12 concepts", and is unchanged at the default.
- Search lists the rules in the range first, then "N more outside the range", faded.
- A range with no events shows each tab's empty state, "Nothing happened between 17 and 18 Nov", with a Reset link.

**Settled on the draft (questions 20 to 22).**

- `[` and `]` step the end handle one bucket, keeping decision 12's keys; the start handle has no shortcut.
- "Show in timeline" keeps the range when the rule has at least one event in it. Otherwise it widens the range just enough to take in the rule's events, to whole buckets, and never resets it to the default. Before, it switched the Timeline's own range to All (amended 2026-11-30).
- The "changed" mark on a Board card and the ring around a Hive dot flag a rule that differs between the range's start and its end, by the same net-difference test as What changed. At the default range there's no mark. Before, they compared a rule with today.

**Build decisions.** Settled while building (#46):

- The Timeline runs from the first event day to the last, not to the calendar date, so "7 days" means the last 7 days with events.
- With only the end moved, What changed compares the state at the end of the first day with the state at the end, so the rules that already exist on the first day aren't all counted as new.
- Search's "N more outside the range" sits under the column heading, lists at most 24 ids and then "+n", and also lists rules that didn't exist yet at the end.
- The rule panel shows "No events in …" and "As it stood on …" as one line.
- The readout names a date as "v0.1.0 · 23 Nov" on a release day, as "Week of 16 Nov 2026" or "Nov 2026" when a handle sits on a whole bucket's edge, and as "17 Nov 2026" otherwise.
- A press on the track moves the nearer handle.
- On a phone the readout and the slider share their row: the slider has a fixed width (`--ar-asof-phone`, 48% of the screen's width), and the readout is cut short with an ellipsis, its full text in a tooltip.
- The Board's badge reads "changed in the range". What changed's groups are "New in the range", "Ended in the range", "Status changed" and "Wording changed", and Reset replaces "Back to today". The maintainer settled these four groups in place of question 2's five: superseded and removed rules are both under "Ended in the range", and amended ones under "Wording changed".
- The slider is the design system's (ADR 0006, amended 2026-11-30), with tokens of its own. Its width comes from the window alone, so its box changes only when the window is resized.
- Over 1180 pixels the tabs keep their width and the readout gives way, cut short with an ellipsis and its full text in a tooltip. At 1180 pixels and below the range takes a line of its own under the tabs. The phone layout above is unchanged.
- The top bar's first row is a three-column grid with the search centred, at most `--ar-search-max` wide.

Rules: `view.as-of`, `view.as-of-range`, `view.as-of-keys`, `view.range-url`, `view.range-scope`, `view.range-summaries`, `view.range-changes`, `view.range-panel`, `view.range-search`, `view.timeline-range`, `view.agenda`, `view.as-of-row`, `view.facet-counts`, `view.show-in-timeline`, `view.changed-since`, `view.top-bar`, `view.as-of-steps`, `view.as-of-changes`

### Amended 2026-11-30: the Agenda's groups, pages and pagers

Accepted 2026-11-30 (#48). The maintainer's walk-through of the Agenda and four rounds of feedback on it, built in #47. This changes decision 7 and the Agenda clarification: a page is no longer 200 events with "Show more", and a row no longer marks its type with a square in its family colour. The pager and the one control size are the design system's ([ADR 0006](0006-design-system.md), amended 2026-11-30).

**The list and its groups.**

- The list fills its column, as the Board does; it used to stop at 56rem, out of line with its toolbar. Only an event's text keeps a reading width, `--ar-measure`.
- Each day or release is an accordion with the Board's header: the chevron, the day or the release (with its date and "partly in range"), the group's events counted by type with the Timeline's marks, and a count badge. Every group starts collapsed. A group's header stays in view while the group is open.
- The open groups are remembered when the browser allows, separately for By day and By release, as the Board's open concepts are.
- "Expand all" and "Collapse all" sit in the column's heading. "Expand all" opens the groups on the page shown; "Collapse all" closes every group.
- A row shows its event type with the Timeline's mark, the design system's event icon.

**Pages.**

- By day, a page is one calendar month, so it holds at most 31 days. Only months with events in the range, the filters and the search are pages, and the newest is shown first. The page shown is kept while it still exists; when the range, a filter or the search removes it, the newest page takes its place. Switching the grouping scrolls back to the top.
- By release, a page holds at most 31 releases, newest first. Its label is the span of releases it holds, such as "Not released yet – v0.1.0", or the one release when it holds one, and its tooltip gives the page's number, such as "Page 2 of 3": the span says what the page holds.
- The pager sits in the column's heading, between By day / By release and "Expand all": ‹, the page's label, ›. ‹ steps to older pages and › to newer ones, with the past on the left as in a calendar; at either end the step is disabled.
- `,` steps to the older page and `.` to the newer one; `[` and `]` stay with As of. `?` lists both.

**A group's own pages.**

- An open group with more than 10 events shows them a page at a time, with a pager under its events: numbered pages on the left, then a page size, "1–25 of 844", ‹ and ›. A group of 10 events or fewer has no pager.
- The page size is 10, 25, 50 or 100 events, 25 by default, in a native select named "Events per page", with "per page" beside it except below 760 pixels. One size holds for the whole Agenda and is remembered when the browser allows. Changing it takes each group to the page that holds the first event it was showing, and scrolls only when that event would be off screen.
- The numbered pages always fill the same number of slots, so the pager never changes width while paging: 9 slots, and 5 below 760 pixels; a group with fewer pages than slots lists every page. A "…" fills a slot and always hides at least two pages. The first and the last page always show, and the current page with two neighbours on each side (none below 760 pixels): "1 2 3 4 5 6 7 … 36" near the start, "1 … 8 9 10 11 12 … 36" in the middle and "1 … 30 31 32 33 34 35 36" near the end; below 760 pixels "1 2 3 … 36", "1 … 10 … 36" and "1 … 34 35 36". Every slot is one width, sized for the group's largest page number.
- The current page is marked with `aria-current="page"` and looks like a toggle's selected item. A group with one page shows the page size and "1–23 of 23" with no numbers and no steps, since there's nowhere to go.
- A group's page is kept in memory only, and goes back to the first when the grouping, the range, the search or the filtered events change. Stepping keeps the group's header in view, and focus stays on the control pressed without scrolling to it.

**Keys.** `j` and `k` step through the rules of the events shown: the current page of each open group. They don't open a group or change a page.

**Build decisions.** Settled while building (#47):

- Every toolbar control on every tab is one height, the size of the top bar's colour mode selector, and the smoke test checks it.
- The shell passes a select's `change` to the tab, as it passes clicks and keys, so the page size works through the same view interface.

Rules: `view.agenda`, `view.agenda-groups`, `view.agenda-pages`, `view.agenda-keys`, `view.agenda-group-pages`, `view.agenda-page-size`

### Amended 2026-11-30: supported widths and testing at scale

Accepted 2026-11-30 (#48). Grilled on 2026-11-30 (questions 1 and 3 to 6, with 6b) after the Agenda's toolbar took two rows on a phone. This changes decision 14, and ADR 0006's decision 9 on the smoke test's widths ([ADR 0006](0006-design-system.md), amended 2026-11-30).

**Who reads the page, and where.** Most readers are maintainers and contributors at a desk. Now and then someone opens a linked rule from a chat, an issue or a PR, perhaps on a phone. WCAG AA also asks that someone who zooms a desktop browser is served.

**Three tiers of width.**

- **1180 pixels and wider:** the designed layout, polished.
- **760 to 1180 pixels:** fully usable, with nothing hidden; some parts may stack.
- **Below 760 pixels, down to a floor of 400 pixels:** the page reads and works. Nothing scrolls sideways, every function can be reached, and a linked rule opens and reads well. Toolbars may wrap, and a graph may simplify or fall back to its table. No polish is done at this tier.

The Agenda's toolbar taking two rows at 400 pixels is accepted under the third tier. The phone pass planned across the tabs shrinks to fixing what breaks the third tier.

**What AA means here.** Decision 14's "WCAG AA" is made precise: the colours meet WCAG AA in every theme and mode Archeion ships, and the layout reflows down to 400 pixels, which is a 1280-pixel screen at 320% zoom. It isn't WCAG 1.4.10's 320 pixels.

**Testing.**

- The smoke test runs at 1280, 1024 and 400 pixels, one width per tier.
- It also runs on a large repo generated when the test runs, by `pnpm fixture:large <dir>`, with fixed numbers: about 2,000 rules, at least 33 releases, one release with about 900 events, and at least 3 months, one of them with an event on every day. The large repo gets the full pass at 1280 and 400 pixels in one colour mode. The maintainer can run `pnpm dev` on it.
- The demo fixture stays small and written by hand.

The large repo and the third width are being built in their own PR into `redesign`.

Rules: `view.widths`, `view.scale`, `view.scale-repo`

### Amended 2026-11-30: the Hive's controls, links and selection

Accepted 2026-12-01 (#51). The maintainer's walk-through of the Hive, grilled in rounds (questions 1 to 21) and built in #50. This changes decisions 8, 9 and 10, the Hive and Map clarifications, and [ADR 0005](0005-views.md)'s decision 7 on keys over the link cap: the Hive pans and zooms, the Map's controls move, a link kind's chip follows what is in view, and a key too common to draw is judged on the rules in view and can be drawn on request. The zoom controller, the chip, the checkbox and the fade are the design system's ([ADR 0006](0006-design-system.md), amended 2026-11-30).

**Pan and zoom, on the Hive and the Map.**

- Both tabs share one pan and zoom. Zoom in, Zoom out, Fit all and Centre on rule float in the plot's top-left corner, stacked, as icon Buttons at the one control size; each tooltip names its key. The rule panel opens on the right, so it leaves them clear at 1280 and 1024 pixels; at 400 pixels the open panel may cover them, which the third width tier accepts.
- The wheel zooms around the pointer, a drag pans and a pinch zooms. `+` (or `=`), `-` and `0` zoom in, zoom out and fit anywhere on the tab, not only with the plot focused; the arrow keys still need the plot focused. `?` lists the keys. A click that ends a drag doesn't reach the page.
- Fit all is how the Hive opens: the whole hive fitted and centred in its box. Centre on rule shows only while a rule on the plot is selected, and puts its dot in the middle without changing the zoom.
- Selecting a rule, from the plot, the panel or `j` and `k`, or moving the keyboard cursor, pans only when the dot comes near an edge. When opening the panel resizes the plot, the pan waits for the plot to be drawn again.
- Zoom reaches from half the smaller of the fitted and readable zooms to 8 times the larger, as on the Map. On the Hive, readable is where the most crowded axis's dots are `--ar-hive-min-gap` apart, so a 2,000-rule hive can zoom far enough to tell its dots apart.
- The view lasts while the page is open, across tab switches and filter changes. A resize keeps the zoom and scales the offset from the centre. The Hive fits again when a filter changes its axes, and on a reload. The view isn't in the URL.

**The Hive's marks as it zooms.**

- Zooming spreads the hive out and keeps its marks at their size: lines don't thicken, and the axis labels sit just past each axis's end at their size.
- A dot is 42% of its slot on screen, between its smallest and its full size. A crowded axis's dots are small at first and grow back to their full size as zooming opens space, never past it.
- A dot drawn as an outline, a ring or a dashed ring, never shrinks below `--ar-hive-ring-min`, so a proposed rule's dashed ring still reads as one on a crowded axis. Without this, two proposed rules on isoloop's Watchers axis read as a stray amber mark.
- The Hive stays SVG rather than canvas. On the 2,000-rule repo it pans and zooms at 60 frames a second.

**Link kinds.**

- A kind's chip counts its links across concepts in view, whether the kind is on or off, the links of ticked keys included. In isoloop every `related` link stays inside one concept, so Related counts 0 there: that count is true.
- A kind with no links across concepts in view keeps its 0 but is disabled: it shows as off, a click does nothing, and its tooltip gives the count of its links inside concepts in view, such as "No related links across concepts in view (286 inside concepts)".
- A kind whose only links across concepts come from keys too common to draw stays enabled, with a tooltip that says to tick one below, so that its keys can be ticked (question 21).
- The chips are the plot's legend: a link takes its kind's colour, and that colour reads at 3:1 or more on a chip that is on or off and on the plot.

**Keys too common to draw.**

- The link cap is judged on the rules in view. A key shared by more than the cap across the registry but not among the rules in view is drawn like any other. A key whose rules in view all sit on one axis isn't listed, since the Hive would draw nothing for it.
- The note under the plot lists the keys still over the cap in view, biggest first. Each has its own checkbox and says what ticking it costs in view, such as "packages/host/src/kernel/kernel.ts · Same code file, 59 rules, 1,464 links".
- A ticked key draws every pair of its rules in view that crosses concepts, in its kind's colour, while its kind is on, and its kind's chip counts those links. While the kind is off, the key's checkbox is unavailable, with a tooltip that says to turn the kind on. Ticked keys are kept in memory only, not in the URL, and the list stays open while the reader ticks.

**Selection.**

- A selected rule, its links and the rules it links to stay at full strength; every other dot, "changed" ring and axis label fades to `--ar-faded`, as on the Timeline, and other links fade to their faint opacity.
- Hovering another dot previews its links, and moving off a dot or an axis goes back to the selection. Escape and closing the panel clear it. Centre on rule works on it.

**The Map, as built here.** The Map uses the same controls in the same corner, with Fit all as an icon. A click on a Map dot opens its rule; before, the dot's status attribute made the click toggle that status in the filters.

**Decided for the Map pass.** Built in #52 ([amended 2026-12-01](#amended-2026-12-01-the-maps-chips-and-marks-and-a-chip-that-shows-its-state)), with question 9 replaced there by questions 26 and 27.

- The Map's dots keep their size as it zooms, as the Hive's do (question 9).
- During a zoom gesture the Map hides its links and draws them once at the end, rather than moving to canvas: at 2,000 rules its zoom runs at about 30 frames a second, because it draws 4,629 links again on every step (question 10).
- The Map's selection fades to `--ar-faded`, in place of its own 0.18.

**Build decisions.** Settled while building (#50):

- The large generated repo names one code file from rules of every concept, so the smoke test always has a key too common to draw across concepts.
- The smoke test pans and zooms both tabs at every width: the controls' corner, each button and key, Fit all, and Centre on rule within 4 pixels. On the Hive it also checks the chips' counts against their state, the disabled chips and their tooltips, the link colours' contrast, ticking and unticking a key, and the selection's fade and Escape. Judging keys on the rules in view is checked in unit tests, since the page alone can't tell the smoke test which filter brings a key under the cap.

Rules: `view.hive`, `view.map`, `view.link-cap`, `view.zoom`, `view.hive-marks`, `view.link-chips`, `view.common-keys`, `view.hive-selection`, `view.map-zoom-plan`

### Amended 2026-12-01: the Map's chips and marks, and a chip that shows its state

Accepted 2026-12-01 (#53). The Map pass, grilled in rounds (questions 22 to 27) and built in #52, with the three items the Hive's round left for it. This changes decision 9, the Map clarification and the Hive's round above: a chip shows whether it's on by its shape, the Map's chips become its legend, and on both graphs a mark grows as the reader zooms in. The chip and the growth are the design system's ([ADR 0006](0006-design-system.md), amended 2026-12-01).

**A chip shows its state by shape (question 22).** On and off differed only by how bright the label was, which the maintainer couldn't read. Now, on every tab:

- **On:** a filled dot in the chip's colour, a tint of that colour behind the label, a border in it, and the text at full strength.
- **Off:** an empty ring in place of the dot, no background, the faint line border, and muted text.
- Hovering an off chip shows the border it would take. A disabled chip stays faded with a not-allowed cursor, which keeps it apart from off.
- The state reads by shape, a filled dot or an empty ring, without the colour.

**The Map's chips are its legend (question 23).** Each link kind's chip on the Map has its kind's colour and counts that kind's links between the rules in view, whether the chip is on or off. The Map draws each link in its kind's colour, as the Hive does. The head's link count still counts only the kinds turned on.

**An empty kind can't be turned on (question 24).** A Map kind with no links between the rules in view keeps its chip and its 0 but is disabled, as the Hive's are: it shows as off, a click does nothing, and its tooltip reads "No related links between the rules in view". The Map has no keys too common to draw, so the Hive's exception for them (question 21) doesn't arise.

**Marks grow as the reader zooms in (questions 26 and 27).** Zoomed far in, a dot held at its normal size read as a speck.

- A mark still takes the room it has, but its cap rises with the zoom: its normal size times the square root of the zoom relative to the fit, from 1 at the fit and below to at most `--ar-zoom-mark-max`, 3, from 9 times the fit. The square root grows fastest on the first steps in.
- **The Hive:** a dot's cap rises this way. A dot drawn as an outline keeps `--ar-hive-ring-min` as its floor, and its ring keeps its stroke width, so a large ring still reads as a ring. A dot is what the pointer hits, so its target grows with it. Links stay thin. This changes the Hive's round, where a dot never grew past its full size (question 11).
- **The Map:** a point is its size at zoom 1 times the smaller of the zoom and that cap, the fit counted as zoom 1 when it's closer than that. Zoomed out it still shrinks with the map, so the regions stay apart; at the fit it's as before. This replaces question 9, where a point kept its zoom-1 size.

**The Map, as built.**

- While a wheel or pinch zoom runs, the links are left out, and they're drawn again 160 milliseconds after the last step (question 10). A button or a key zooms in one step, and the links stay drawn.
- A selection fades the rest to `--ar-faded`, as on the Hive and the Timeline.
- Fit all fits every point inside the map at every width, 400 pixels included, which the third width tier needs.
- Only a change of zoom restyles the points and the region names; a pan moves the drawing and nothing else.
- On the 2,000-rule repo the Map zooms at 16.6 milliseconds a frame at the median and pans at 60 frames a second; the Hive does both at 60 frames a second.

**Decided for the Sources pass, built in #56 (question 25).** The keywords listed near a keyword on Sources become plain link-style buttons, the keyword and its count, with no ring or dot: they pick a keyword rather than switch something on and off, so they shouldn't look like chips.

**Build decisions.** Settled while building (#52): the smoke test checks, on the Hive and the Map, that each link chip reads as on or off by its mark and its tint and that its mark reaches 3:1 on what's behind it, the Map's chip counts and its disabled chips, that a mark at the fit is no bigger than before and zoomed far in is bigger than normal and at most 3 times it, that a wheel zoom hides the links and brings them back, that Fit all fits every point, and the Map's fade.

Rules: `view.map`, `view.map-zoom-plan`, `view.map-chips`, `view.hive-marks`, `view.sources-near-keywords`

### Amended 2026-12-01: the Timeline's marks and rows, tabs in groups, and one tooltip

Accepted 2026-12-01 (#55). The maintainer's walk-through of the Timeline, grilled in rounds (questions 29 to 37) and built in #54. This changes decisions 2, 11 and 13, the Timeline clarification and the frame amendment's tab strip and keys, and the Hive's and the Map's rounds above on their tooltips. The tooltip and the tab divider are the design system's ([ADR 0006](0006-design-system.md), amended 2026-12-01).

**Bigger Timeline marks, set apart (questions 29 and 31).** A mark's square, `--ar-timeline-mark`, goes from 12 to 14 pixels, and the event icon inside it, `--ar-timeline-icon`, from 10 to 12, on the Timeline only: the icons elsewhere (the rule panel's history, the Agenda, the legends) keep `--ar-marker`. A cell's marks sit `--ar-timeline-mark-gap` (one spacing step) apart both ways, between rows and within a row, so a row holds fewer marks before "+n"; the three-rows-then-"+n" rule stays.

**Rows you can follow (from the walk-through).** Each row's divider starts under its name in the pinned label column, not only under its lanes, and the first row has one above it too, so every row is boxed alike. The row under the pointer is lit across, name and lanes, with `--ar-hover`; a selected rule's band still shows over it.

**Tabs in groups (question 30).** The tabs run Board │ Agenda, Timeline │ Hive, Map │ Sources: what holds, then time, then links, then where rules come from. A short divider sits in the gap before each group after the first, with no group labels. The keys follow the order: Board 1, Agenda 2, Timeline 3, Hive 4, Map 5, Sources 6, which moves Timeline from 5 and Hive and Map up one; tooltips, `aria-keyshortcuts`, the `?` list and "Show in timeline"'s hint all read the key from the tab. A tab's URL is still its name, not its number.

**A divider you can see (question 32).** "I can barely see it": the divider is the muted text colour, a hairline wide and about as tall as a tab's text, and it must reach 3:1 against the top bar in every theme and mode, which the theme's contrast warnings check.

**One tooltip on every chart (questions 34 and 37, and the maintainer's "the same tooltips" on the Hive, the Map and Sources).** The charts' data marks show the design system's one tooltip in place of the browser's own `title`:

- **Where:** the Timeline's marks and its "+n" rows (which list the events they hide); the Hive's dots, and its axis names where a phone shortens them; the Map's points; on Sources, the keyword map's keywords, the ADR view's flows and its ADR and concept nodes, and the code view's files.
- **What it says, short and the same everywhere:** for a rule on the Hive or the Map, its id, its status (mark and name), its concept, its link count and the first line of its statement; for an event on the Timeline, its icon and type, its rule, date and ref, and the first line of its why; on Sources, what the mark is (a keyword, an ADR's flow into a concept, an ADR or a concept, a file) and its counts.
- **When:** beside the pointer on hover; under the mark on keyboard focus (focus that shows, not a click's) and under the keyboard cursor's mark on the Hive and the Map as the cursor moves; never off the window, at 400 pixels too. A focused or cursor mark names it in `aria-describedby`; each mark keeps its own accessible name.
- **Escape (question 37):** a keyboard tooltip takes the first Escape, so the next does what the page does; one beside the pointer just goes, and the same Escape goes on, closing the panel a click under the pointer opened, say.
- **It goes away** when the tab changes (question 34), when a rule is selected, and on any Escape.
- **It follows the theme:** a raised surface in the theme's text colour with its border, dark in dark mode; it looked inverted before.

**Decided for a follow-up, built in #56.**

- **Bigger targets on the graphs (question 35).** Each Hive dot and Map point gets an invisible hit area of at least 24 by 24 pixels, and where two overlap the nearest dot wins, which WCAG 2.2's target size (2.5.8) asks for; a dot on a crowded axis is drawn much smaller than that.
- **One tooltip for controls too (question 36).** A `data-tip` attribute, wired once by the shell, replaces every remaining native `title` on controls and labels: the top bar's buttons, the drawer, the panel, the zoom controls, tabs' key hints, chips, truncated labels and counts.

**Build decisions.** Settled while building (#54):

- The Timeline's tooltip code became the design system's (`AR.tooltip.wire`, `AR.tooltip.pin`, `AR.Tip`, `AR.RuleTip`), and the Hive, the Map (whose own tooltip it replaces) and Sources use it. Sources' tooltips read the data the chart was last drawn from, so hovering computes nothing.
- The Hive's keyboard cursor shows its tooltip when it moves, after panning to its dot, not on a redraw.
- The smoke test checks: the tabs' order, keys 1 to 6 and a divider before Agenda, Hive and Sources only, at 3:1 against the top bar and at least a tab's text high; a Timeline mark is 14 pixels with a 12-pixel icon and its marks a spacing step apart both ways; the first row's top divider, a label's divider and the row hover; on the Timeline, the Hive, the Map and each Sources view, that no data mark has a native title and hovering one the pointer can reach shows the tooltip inside the window; on the Timeline, that keyboard focus shows it with `aria-describedby`, that Escape hides it and leaves the focus where it was, that "+n" lists the hidden events, that a tab change hides it, and that it's dark in dark mode and light in light mode.
- The smoke test's Centre on rule check waits until the rule's dot is where it was a frame before (or 2 seconds) before measuring its distance from the centre (question 33); it had failed once in CI by measuring mid-move. Its Hive selection check clicks a dot big enough to click, since on the 2,000-rule repo the first dot sits on a crowded axis.

Rules: `view.six-tabs`, `view.tab-groups`, `view.timeline-cells`, `view.timeline-marks`, `view.timeline-rows`, `view.tooltips`, `view.mark-targets`

Rules: (bears on) `ds.tooltip`, `ds.tab-divider`, `ds.data-tip`

### Amended 2026-12-01: bigger targets, one tooltip for controls, and Archeion's own look

Accepted 2026-12-01 (#59). Two rounds built into `redesign`: the follow-up the Timeline's round left (questions 35 to 37, 46 and 47, with question 25 from the Map's round and a bug on Sources), built in #56; and the page's look, from a theme the maintainer made to match the sabbz organisation, previewed and grilled (questions 38 to 54), built in #57. This changes decisions 3 and 15, the frame amendment's name, the Timeline's round above on the tab divider, and narrows the redesign's goal that the page looks like a repo's own docs site: that's now something a repo opts into. The hit areas, `data-tip` and the themes are the design system's ([ADR 0006](0006-design-system.md), amended 2026-12-01).

**Targets you can hit (question 35, built).** Every Hive dot, Map point and Sources keyword dot answers a pointer within 12 pixels of its centre, a 24-pixel target (WCAG 2.2, 2.5.8), however small it's drawn: hover, its trace and tooltip, and a click go to the nearest dot, and on a dot itself the pointer keeps it unless another dot's centre is nearer. The pointer shows as a hand inside a target. Drags and presses already under way are left alone, and the visible dots keep their size.

**The hover look follows the target (question 46).** A dot reached from beside it, not under the pointer, carries `data-hit-hover` until the pointer leaves or another dot wins; on the Hive it also shows its trace, exactly as when pointed at. The Map's points and Sources' keyword dots have no hover look of their own, so the attribute is there for one.

**One tooltip for controls too (questions 36, 37 and 47, built).** No element on the page keeps a native `title`: tabs and their key hints, the top bar's buttons, the drawer and its rows, the panel, truncated ids and counts, the Agenda's counts and pager, the Timeline's headers, labels and legend, the zoom controls, chips and checkboxes, Sources' tabs, the heat ramp and the range slider's text and ticks all show the shared tooltip from `data-tip`, on hover and on focus that shows. A chart's own tooltip wins over a control's. Escape is as the charts': a keyboard tooltip takes the first Escape, a pointer's lets it through. A control's tooltip hides when anything scrolls, as a chart's does (question 47). The rail's "Open filters" button, named only by its title before, gets an `aria-label`.

**Near keywords are links (question 25, built).** A picked keyword's near keywords on Sources are link-style buttons, the keyword and its count of shared rules in muted mono, with no dot or ring, a visible focus ring, and Enter to pick.

**A keyword you can click (bug).** On the isoloop copy at 1024 pixels, a click on a keyword's group between its small dot and its label picked nothing; a reader clicking just beside a small dot missed the same way. The keyword dots' targets fix it in the page.

**Archeion's own look by default (question 38).** The page's default look is Archeion's own, the sabbz identity, named `archeion`. A repo that wants the page to match its own docs site opts in with a custom theme; the redesign had made that the starting point.

**Choosing a look (questions 44, 48 and 49).** `"theme"` in `archeion.json` is `"archeion"`, the default when it's missing, `"neutral"`, the previous greys with the same accent, or `"custom"`, colours from `theme.json`. A name rather than "default" or "base", so a repo can pin a look and the page can say which look it shows. The Theme dialog names it: "Archeion, the default", "Neutral, built in", or "Custom, from theme.json over Archeion", and each token's source says `archeion`, `neutral`, `theme.json` or `derived`.

**The mark (questions 39 to 41).** Archeion's mark, brackets around stacked tablets, sits before the page's name in the top bar at every width, 24 pixels: the brackets in the text colour and the tablets in the accent, so it follows the look and the mode. It links to Archeion's repository in a new tab, named "Built with Archeion" for screen readers and in its tooltip. `"mark": false` in `archeion.json` hides it.

**The name in two words (question 43).** The top bar reads "<project> Archeion", both words bold and the same size, "Archeion" in the muted colour; with no project, "Archeion". The browser tab's title is unchanged.

**Badges you can read (questions 51 and 53).** A count badge's number and a tinted pill's text are in the text colour on their tint: in the archeion look's dark mode, the accent on its own tint was 3.49 to 1, below AA.

**Status colours as a set (question 52).** Success, warning and danger share the accent's lightness, so they read as one set: `#0b7643`, `#8a5601` and `#b4291f`, in both built-in looks.

**The tab divider is a border (from the walk-through).** The divider between tab groups takes the colour of every other border on the page, so it's decorative like them; the Timeline's round had made it the muted colour at 3 to 1.

**Build decisions.** Settled while building (#56, #57):

- On the 2,000-rule repo the Hive and the Map pan and zoom at 16.7 milliseconds a frame, median and p95, with the targets; the first pointer move after a zoom, which measures every dot's centre again, takes under a millisecond. These come from a new timing harness, so they don't compare with the Map round's numbers.
- The smoke test checks: a click at the centre of the smallest mark, and 10 pixels beside a small lone one, selects it; a click just below a keyword's dot picks it; near keywords aren't chips and Enter picks one; no element on any tab has a native `title` and a tab's tooltip shows on hover; the mark, its name and tooltip, and the two words' equal weight; and each of `archeion` with `"mark": false`, `neutral` and a custom theme, in light and dark, with its own colours, the Theme dialog naming it and no pair below AA.

Rules: `view.mark-targets`, `view.top-bar`, `view.mark`, `view.theme-dialog`

Rules: (bears on) `ds.hits`, `ds.data-tip`, `ds.check`, `cmd.config`

## Consequences

- A reader sees one thing at a time, and the selected rule follows them from tab to tab.
- Keywords and Sources stop being tabs. ADR 0005's keyword map, the Sources view of which ADRs feed which concepts, the treemap of `code` paths and the registry-wide Health list have no place yet; they come back only if a later decision gives them one.
- The page is built for keyboard and screen-reader use from the start, which brings 0.4.0's chart items into 0.1.0.

## Alternatives considered

- **Reference, as built:** a document of chapters with charts opened on request. It read well, but put the Board, the idea the maintainer wanted kept, behind a reading layout.
- **Workbench, as first built:** Board, Agenda, the panel and the Hive on one screen. Too much on one page to follow.
- **Map, as built:** the graph as the landing page. Interesting as a page, so it became the Map tab rather than the whole page.
- **A UI framework:** faster to build rich interactions with, but a dependency for a page that renders once from inlined data. A later decision can revisit this if the page needs one.
