# ADR 0006: Design system

- **Status:** Accepted 2026-11-28 (#6); amended 2026-11-29 (#19); amended 2026-11-29 (#29); amended 2026-11-29 (#37); amended 2026-11-30 (#42); amended 2026-11-30 (#45); amended 2026-11-30 (#48); amended 2026-11-30 (#51); amended 2026-12-01 (#53); amended 2026-12-01 (#55); amended 2026-12-01 (#59); amended 2026-12-01 (proposed)
- **Date:** 2026-11-28
- **From:** isoloop's [ADR 0026](https://github.com/isoloop/isoloop/blob/main/docs/adr/0026-rules-registry.md) (amended 2026-11-28: design system), grilled before any view was built.

## Context

Six views written by different hands drift apart unless they share one system: the same values, the same components, the same charts, checked by machine.

## Decision

### 1. Three layers of tokens

Tokens come in three layers: primitives, semantic tokens and component tokens. Components read only semantic and component tokens, and a theme changes only the semantic layer. A repo's palette is a theme: a `.css` file in its Archeion folder, which may bring a webfont.

Rules: `ds.tokens`

### 2. Eight chart slots

Charts have 8 categorical colour slots, and a chart with more than 8 categories groups the rest.

Rules: `ds.chart-slots`

### 3. No literals outside the tokens

A colour, a font size, a font family or a spacing value written in a component or a view fails CI, outside the files on one allowlist (the token files and the themes).

Rules: `ds.literal-ban`

### 4. Components

Components are plain functions that return HTML through an `html` tagged template, which escapes every value; `raw()` marks HTML that's already safe. There's no framework.

Rules: `ds.components`

### 5. Layout

Layout uses four primitives, Stack, Cluster, Grid and Split, spaced with `gap`. A component never sets its own outer margin.

Rules: `ds.layout`

### 6. Type

Type has a 5-step scale (xs, s, m, l, xl), with tabular numbers wherever digits line up. Data views stay at the m step or below. The default font is the system stack.

Rules: `ds.type-scale`

### 7. Charts

Charts share one toolkit: scales, axes, a legend, a tooltip and SVG helpers.

Rules: `ds.chart-toolkit`

### 8. CSS

CSS uses `@layer` (reset, tokens, base, layout, components, views). Each class is prefixed with its owner, a component or a view, and there are no utility classes. Tokens use `--ar-` and classes `.ar-`, from Archeion's name.

Rules: `ds.css-layers`, `ds.prefix`

### 9. Specimen and tests

`archeion build --specimen` writes a page with every token, type step, layout primitive, component and chart part. The design system is tested for WCAG AA contrast in both themes, for the literal ban, with unit tests per component, and with a headless smoke test of every view and the specimen at 2 widths in both themes. There are no pixel snapshots.

Rules: `ds.specimen`, `ds.tests`

### Amended 2026-11-29: numbers in scripts

Accepted 2026-11-29 (#19).

Decision 3 also covers the page's scripts, every `.js` file under `src/board/`, toolkit included. Chart geometry (offsets, gaps, minimum sizes) is a size like any other, so it lives in layer 3 tokens named for the part that uses them (`--ar-chart-*`, `--ar-timeline-*` and so on) and is read with `AR.chart.px`. That function throws on a page when the token is missing or isn't plain `px` or `rem`.

The check is a scanner of our own: it skips comments, strings, template text and regex literals, and fails on any number other than 0, 1 and 2 in code. A number that isn't geometry, such as a tab order or a list cap, passes only with `// literal-ok: <reason>` at the end of its line, or inside a `literal-ok-start: <reason>` and `literal-ok-end` block for sample data. A marker without a reason, or on a line with no number, fails.

Rules: `ds.literal-ban`, `ds.literal-ok`

### Amended 2026-11-29: themes and brand tokens

Accepted 2026-11-29 (#29). Grilled with the redesign of the page ([ADR 0008](0008-the-page.md)).

The page must be able to look like the site it's shipped in, such as a repo's documentation, rather than like Archeion or isoloop. This changes decisions 1, 2 and 6.

**The theme file.** A repo's theme is `.archeion/theme.json`, in the Archeion folder. It's JSON only, so it runs no code and `archeion check` validates it without a library. It's optional: without it the page uses the default theme shipped in the package, and a repo's file is merged over that default key by key, so a file that changes only the accent and the font is two lines. CSS theme files and the `theme` key in `archeion.json` are removed; isoloop's `isoloop.css` moves to a `theme.json`.

**Its sections.** `brand` holds the brand tokens for light. `dark` holds brand tokens for dark mode, and may be left out. `modes` lists the modes a theme supports, such as `["light"]`. `tokens` sets any semantic or component token by name. `archeion check` fails on an unknown key or an invalid value.

**Brand tokens.** A theme sets 15 brand tokens: background, surface, text, muted text, border, accent, accent text, success, warning, danger, the sans and mono font families, the base font size, the corner radius and the density. Every other token is derived from them: hover states, focus rings, tints, the heat ramp, faded marks and the shades of each status. A theme may still override any semantic or component token in `tokens`.

**Modes.** Light is required. Without `dark`, the page derives dark from the light tokens. A theme whose `modes` names one mode shows only that mode, and the page hides the theme switch.

**Chart slots.** The 8 chart slots default to 8 hues 45° apart around the accent, at a fixed lightness per mode (0.55 in light and 0.76 in dark, in OKLCH), so they work against whatever background a theme sets. A theme may override them as a set in `tokens`.

**Contrast.** `archeion build` and `archeion check` warn, and never fail, when a theme's text, muted text, accent text, status colours or chart slots fall below WCAG AA against its background or surface, in each mode it supports.

**The default theme.** The default theme is the Workbench look: Geist and Geist Mono with a system-font fallback, a blue accent, a 14-pixel base size, a 6-pixel radius and roomy density, which spaces the page 1.3 times as wide as compact. A theme chooses compact with the `density` token.

**Fitting a host site.** The page is a standalone file, themed to match and served under the host's path with `build --base`; a site links to it or frames it. A script that mounts the page inside a host page, inheriting its fonts and CSS variables, is a 0.5.0 item that needs its own decision.

Rules: `ds.tokens`, `ds.chart-slots`, `ds.type-scale`, `ds.theme-file`, `ds.theme-sections`, `ds.brand-tokens`, `ds.modes`, `ds.default-theme`, `ds.host-look`, `cmd.config`, `cmd.theme-contrast`

### Amended 2026-11-29: the default font, and themes as built

Accepted 2026-11-30 (#37). The default font was grilled after the redesign was built (question 30); the rest was settled while building it (#30).

**The default font.** The default theme embeds Geist and Geist Mono in the page, so it looks the same on every machine and works offline. As built (#39), each is one variable font file covering every weight, which adds about 200 KB to the page, not the 60 KB the grill estimated: the variable files were smaller than separate files for the weights the page uses. Each family is embedded only while the theme's `fontSans` or `fontMono` is still the default, so a theme that names its own font leaves that file out, and its fonts come from the host site or fall back to the system's. The fonts load with `font-display: swap`, so text shows at once in a fallback font. The files are kept in the repo with their OFL licence, and nothing fetches them at build or run time.

**Derived at build time.** `archeion build` derives a theme's every token from its brand tokens and writes plain values into the page; the browser computes no colours. Derived sizes follow fixed steps: spacing is 0, 0.5, 1, 1.5, 2, 3, 4, 5, 6, 8 and 12 times 4 pixels times the density (1 for compact, 1.3 for roomy); type is 0.79, 0.86, 1, 1.2 and 1.6 times the base size; radii are 0.67, 1 and 1.4 times the radius.

**Dark.** `dark` sets colours only; fonts, size, radius and density are the same in both modes. A near-grey colour's derived dark form takes the accent's hue.

**Validation.** Colours are hex (`#rgb` or `#rrggbb`). The base size is 10 to 24 pixels and the radius 0 to 24. A `tokens` key must name a token that exists. No value may contain `;`, `{`, `}`, `<` or `>`.

**Semantic names.** The existing semantic tokens keep their names and gain `danger`, `danger-soft`, `hover`, `selected` and `faint`. The event families map onto brand colours: decision to the accent, change to warning, delivery to success, ending to muted text and correction to danger. The heat ramp runs to the accent.

Rules: `ds.default-theme`, `ds.theme-derived`, `ds.theme-valid`

### Amended 2026-11-30: a disclosure chevron, a count pill and icon sizes

Accepted 2026-11-30 (#42). Added for the page's first round of feedback ([ADR 0008](0008-the-page.md), amended 2026-11-30; #41).

- **Chevron and Disclose.** `Chevron` is a stroked line chevron, single or double, drawn once for every disclosure and collapse control. `Disclose` places it as the first child of a button with `aria-expanded`: it points right when closed and down when open, sits on the header's baseline centred on its capitals, and turns when the header was just toggled. The Board's concepts, the drawer's sections and the drawer's minimise button use it.
- **The count pill.** Pill has a `count` variant: a number in a tone's fill and a fine border of the same tone, in the UI font with figures of one width. The Board's concept totals, the drawer's section badges and the filter count use it. Its fill and border are tokens set on the pill, so they follow its tone.
- **Icon sizes and the cap height.** `--ar-icon-m` is 20 pixels, the chevron's square. `--ar-cap` is one cap height of the font where it's used, so a symbol beside text is centred on the text's capitals rather than its line box.

Rules: `ds.disclosure`, `ds.count-pill`

### Amended 2026-11-30: a range slider

Accepted 2026-11-30 (#45). Added for As of as a range ([ADR 0008](0008-the-page.md), amended 2026-11-30), built in #46.

- **`AR.range`** is the range's date arithmetic, with no DOM: the axis from the first event day to the last in day, week or month buckets by the span, picking a date from a point on the track (a whole bucket, snapped to a release within half a bucket), stepping a bucket or a release at a time, the readout's labels, and the URL's `from` and `to`. It's tested on its own.
- **`AR.RangeSlider`** draws the slider: a track, two handles, release ticks and the histogram. `AR.range.update` moves its handles and `AR.range.attach` drives it with the pointer and the keyboard. Positions are fractions of the track, set as custom properties.
- **Tokens:** `--ar-range-h` (the slider's height, a 24-pixel touch target), `--ar-range-inset` (half the touch target: the track sits in a rail inset by it, so no handle or focus ring covers the readout or crosses the box's edge), `--ar-range-track`, `--ar-range-handle`, `--ar-range-tick` (22 pixels, taller than a handle), `--ar-range-hist` (the histogram's colour), `--ar-range-hist-opacity` (0.16), `--ar-range-fade` (the handle not being dragged), and the slider's width: `--ar-asof-share` (30% of the window's width) between `--ar-asof-min` (18rem) and `--ar-asof-max` (40rem), and `--ar-asof-phone` on a phone.
- Release ticks are drawn in the Timeline's release green, `--ar-ok`, at the width of its release lines.
- A histogram bar's height is the square root of its bucket's share of the busiest bucket, so quiet buckets still show.

Rules: `ds.range-slider`

### Amended 2026-11-30: one control size and a pager

Accepted 2026-11-30 (#48). Added for the Agenda's pages ([ADR 0008](0008-the-page.md), amended 2026-11-30), built in #47.

- **One control size.** A toolbar's controls are one height: Button, Chip, Tabs, the Pager's steps and its page size select. Tabs take the size the top bar's colour mode selector had: a `--ar-space-1` inset and items of `--ar-text-s` with `--ar-space-1` by `--ar-space-4` padding, which matches a Button's height. Before, Tabs were 49 pixels tall outside the top bar and a Button about 30. The tab bar, Tabs' `line` variant, keeps its own size. The smoke test checks that every tab's toolbar controls match the top bar's.
- **`AR.Pager`** steps through pages: a ‹ and a › icon Button around the page's label, a step disabled at its end, with optional keys named in its tooltips and `aria-keyshortcuts`. Its `pages` option lists numbered page buttons at its start, as a segmented group like Tabs with the current page marked `aria-current="page"`; with a single page it drops the numbers and the steps. Its `sizes` option adds a native select of page sizes, boxed like a Button, with a unit such as "per page" beside it except below 760 pixels.
- **`AR.pageList`** chooses the numbers: every page when they fit in the slots, else always 9 slots, or 5 when compact, with the first and the last page, the current page with two neighbours on each side (none when compact), and "…" for a gap of at least two pages. It's tested on its own: for several totals, every current page gives the same number of slots.
- **Tokens:** `--ar-digit` is one figure's width (`1ch`), so a page slot is sized by the digits of the largest page number, set on the group as `--ar-pager-digits`, and every slot, a number or "…", is one width. `--ar-disabled-opacity` (0.4) fades a control that does nothing where it is, such as a step at the last page.

Rules: `ds.control-size`, `ds.pager`

### Amended 2026-11-30: what the smoke test covers

Accepted 2026-11-30 (#48). Set with the page's supported widths ([ADR 0008](0008-the-page.md), amended 2026-11-30). This changes decision 9.

The smoke test runs every view and the specimen at 1280, 1024 and 400 pixels in both themes, in place of 2 widths. It also runs on a large repo generated when the test runs, at 1280 and 400 pixels in one theme. Contrast, the literal ban and the unit tests are unchanged, and there are still no pixel snapshots.

Rules: `ds.tests`

### Amended 2026-11-30: pan and zoom, chips, a checkbox and a fade

Accepted 2026-12-01 (#51). Added for the Hive's round ([ADR 0008](0008-the-page.md), amended 2026-11-30), built in #50.

- **`AR.zoom`** is one pan and zoom controller for a chart whose marks sit in one SVG group. The view is a scale and an offset, and only that group's transform changes; the chart keeps its marks' size with non-scaling strokes and its own drawing step. It takes the wheel, a drag and a pinch, keeps the view while the page is open, and attaches to each newly drawn SVG. `AR.zoomKey` and `AR.zoomPress` turn the keys `+ − 0` and the buttons into steps. Its arithmetic, `AR.zoomAround`, `AR.zoomLimits` and `AR.panTo`, is pure and tested on its own.
- **`AR.ZoomControls`** is the group of four icon Buttons, Zoom in, Zoom out, Fit all and Centre on rule, floating in a chart's top-left corner at `--ar-zoom-inset`. Centre on rule is hidden until a rule is selected. Tokens: `--ar-zoom-drag` (how far a press moves before it pans) and `--ar-zoom-keep` (how near an edge a rule may come before the chart pans to it) replace the Map's `--ar-map-drag` and `--ar-map-keep`.
- **The chip looks like a toggle's item:** sunk when off; raised on the surface in the text colour, with a border and the toggle's shadow, when on. The accent fill is gone, since it swallowed the first link kind's colour. It's one chip on every tab. A chip marked `aria-disabled` keeps its place and its count, faded to `--ar-disabled-opacity`, with no hover.
- **Link-kind colours at 3:1.** The link kinds use chart slots 1 to 4. Each is checked at 3:1 on the surface (a chip on), on sunk (a chip off) and on the background (the plot), in each mode. The pairs are part of the contrast warnings `build` and `check` give and the theme dialog shows. A unit test checks them for the default theme and three derived ones, and the smoke test measures them on the page.
- **`AR.Check`** is a checkbox with its label, the whole row clickable, in the accent colour. Its `disabled` and `title` sit on the row, so its tooltip shows while it's disabled.
- **`--ar-faded`** is the opacity of what isn't part of a selection, on the Timeline and the Hive. The Map moves to it in its own pass.
- **Hive tokens:** `--ar-hive-min-gap`, the gap between dots at which an axis reads well, which sets how far the Hive zooms in; and `--ar-hive-ring-min`, the smallest radius of a dot drawn as an outline.
- **Keys too common to draw ship their rules.** The build lists each key over the link cap with the ids of the rules that share it, so the page can judge the cap on the rules in view. On the 2,000-rule repo the page grows by 5.8 KB (0.15%), on isoloop's by 4.0 KB.

Rules: `ds.zoom`, `ds.chip`, `ds.link-contrast`, `ds.check`, `ds.faded`, `view.common-keys`

### Amended 2026-12-01: a chip that shows its state, and marks that grow with the zoom

Accepted 2026-12-01 (#53). Added for the Map's round ([ADR 0008](0008-the-page.md), amended 2026-12-01), built in #52. This changes the chip and the link-kind contrast pairs of the Hive's round above.

- **The chip shows its state by shape.** Each chip has a mark. On, the mark is a filled dot in the chip's colour, and the chip has a border in that colour and a tint of it behind the label (`--ar-chip-on-bg`: `--ar-chip-tint`, 16%, of the colour over whatever the chip sits on) with the text at full strength. Off, the mark is an empty ring `--ar-chip-ring` wide, with no background, the `--ar-line` border and muted text. Hover on an off chip shows its on border. A chip's colour is its chart slot, else its tone, else the accent, and never a parent's. A disabled chip is faded to `--ar-disabled-opacity` with a not-allowed cursor. The toggle look, sunk off and raised on, and the tokens `--ar-chip-bg`, `--ar-chip-on-bg` and `--ar-chip-on-border` as they were, are gone.
- **Contrast for the new chip.** The pairs for a chip off measure a link kind's colour on the surface and the background, since an off chip has no background of its own. New pairs measure each link kind's colour, and the accent, on its own tint over the background and over the surface, at 3:1 for the dot and 4.5:1 for the text. `CHIP_TINT` in the build matches `--ar-chip-tint`, and a unit test holds them together. Every pair passes for the default theme and the three derived ones in both modes; the tightest is 3.44:1. The smoke test measures each Hive and Map chip's mark on what's behind it, on and off.
- **`AR.markGrow(z)`** is how much bigger than normal a chart's mark may grow at zoom `z`, relative to the fit: the square root of `z`, at least 1 and at most `--ar-zoom-mark-max` (3). The Hive's dots and the Map's points use it.
- **`AR.zoom` takes a `gesture` hook,** told when a wheel or pinch zoom starts and once it has stopped, 160 milliseconds after the last wheel step or when the pinch ends, so a chart can leave out costly marks while it runs. The Map uses it for its links.
- **`--ar-faded`** is now the fade on the Map too; `--ar-chart-faded` stays for Sources until its pass.

Rules: `ds.chip`, `ds.link-contrast`, `ds.mark-grow`, `ds.zoom`, `ds.faded`

### Amended 2026-12-01: one tooltip, and a divider between tab groups

Accepted 2026-12-01 (#55). Added for the Timeline's round ([ADR 0008](0008-the-page.md), amended 2026-12-01), built in #54. This changes decision 7's chart tooltip, which becomes one tooltip for the whole page, and its colour tokens.

- **`AR.tooltip` is the page's one tooltip,** a single element reused by every view, with the id `ar-tooltip` and no pointer events. `show(content, x, y)` puts it beside the pointer, `showAt(content, rect)` under an element (above when there's no room), and both keep it inside the window, `--ar-tooltip-edge` from each side, and never wider than the window less that room. `pin(el, content)` shows it for the keyboard and has `el` name it in `aria-describedby`; `hide()` takes it away. `wire(root, tipFor)` connects a view: hover, focus that shows (`:focus-visible`), a scroll that moves a pinned one with its element and hides a pointer's, and Escape, which a keyboard tooltip takes before the page and a pointer's lets through. New token: `--ar-tooltip-gap`, the room between a tooltip and the element it describes.
- **`AR.Tip({ head, meta, line, list })`** is a tooltip's content, the same on every chart: a head naming the thing, a muted line of facts and counts, one line of prose cut short, or a short list. **`AR.RuleTip`** is a rule's: its id, its status mark and name, its concept and link count, and the first line of its statement. The specimen shows one.
- **The tooltip takes the theme's colours.** `--ar-tooltip-bg` is the surface and `--ar-tooltip-fg` the text colour (they were the reverse, so it looked inverted in dark mode), and a new `--ar-tooltip-border` is the border colour, all derived for each mode, so a derived or custom theme follows. It keeps the shared shadow. Muted lines inside it use `--ar-muted`. New contrast pairs, "text in a tooltip" and "muted text in a tooltip", are checked at 4.5:1.
- **A divider between groups of tabs.** `AR.Tabs` takes a `group` on each item and marks the first item of each new group; the line variant draws a hairline divider in the gap before it, as a pseudo-element, so the tab list holds only tabs. Tokens: `--ar-tabs-line-gap` (the gap between tabs, `--ar-space-7` as before), `--ar-tabs-divider` (the muted colour) and `--ar-tabs-divider-height`. A new contrast pair checks the divider at 3:1 on the top bar's surface, measured with a theme's own `tabs-divider` token when it sets one.
- **Decided for a follow-up, built in #56: `data-tip`.** A `data-tip` attribute on any control or label, wired once by the shell to the same tooltip, replaces the remaining native `title`s, so every tooltip on the page looks and behaves alike.

Rules: `ds.tooltip`, `ds.tab-divider`, `ds.data-tip`

### Amended 2026-12-01: hit areas, `data-tip`, and two built-in looks

Accepted 2026-12-01 (#59). Added for the page's rounds on targets, control tooltips and its own look ([ADR 0008](0008-the-page.md), amended 2026-12-01), built in #56 and #57. This changes the themes amendment of 2026-11-29: the default theme, the `theme` key in `archeion.json`, and the goal that the page looks like the site it's shipped in, which a repo now opts into. It also changes the tab divider of the Timeline's round above.

- **`AR.hits(svg, selector, world)`** gives a chart's marks targets of at least `--ar-hit-min` (24 pixels): a pointer on the SVG within half of it of a mark's centre acts on the nearest mark, and hover and click are passed to it. It measures the centres once per view of the chart (its transform and box), so a pointer move reads one box and scans the stored centres, and marks the mark it resolved to with `data-hit-hover`. The Hive, the Map and Sources' keyword map use it.
- **`data-tip` is built.** `AR.tooltip.wireTips(document)`, called once by the shell, shows any element's `data-tip` in the shared tooltip on hover and on focus that shows, hides only what it showed itself, so a chart's tooltip wins, and hides on scroll. Every component that took a `title` emits `data-tip`, `AR.Check` included.
- **Two built-in looks, picked in `archeion.json`.** `"theme": "archeion" | "neutral" | "custom"`; a missing key is `archeion`, an unknown value is a config error. The 2026-11-29 amendment had removed a `theme` key from `archeion.json` because a theme's values belong in a file that can be copied between repos; this key only names a look, and the values stay in `theme.json`.
  - **`archeion`**, the default: light background `#f4f4f8`, surface `#ffffff`, text `#171b26`, muted `#585e70`, border `#dcdce6`, accent `#5b4bc4` with white text, radius 4; its dark colours are set, not derived: background `#171b26`, surface `#1e2331`, text `#f2f2f7`, muted `#9ca1b3`, border `#2d3346`, accent `#8b7cf0` with `#171b26` text. Geist, the base size and the density don't change.
  - **`neutral`**: the previous default's greys (`#f3f4f7`, `#ffffff`, `#151821`, `#566070`, `#d9dde5`, radius 6) with archeion's accent; its dark colours are derived, except the accent `#8b7cf0` and its text `#171b26`.
  - **`custom`** reads `.archeion/theme.json` over archeion, key by key. If the file sets any light colour, the whole dark palette is derived from the custom light colours, so a custom page's two modes match; if it sets none, archeion's dark colours stay. A key in the file's `dark` always wins.
  - A `theme.json` without `"theme": "custom"` is ignored, and `build` and `check` say so; `"custom"` with no `theme.json` fails `check`.
- **Status colours share the accent's lightness.** Success, warning and danger sit at the accent's OKLCH lightness, 0.50, at the most vivid chroma their hue reaches in sRGB there: `#0b7643`, `#8a5601` and `#b4291f`, in both looks. Green and orange can't reach the accent's chroma at that lightness, so they're as vivid as they can be.
- **Text on a tint is the text colour.** A count badge's number and a tinted pill's text (ok, info, warn, danger, accent, off, gone) are `--ar-fg` on the tone's tint; each tone sets `--ar-pill-fg`. An untoned pill stays muted on the sunk grey, and an outline pill keeps its tone's colour. New contrast pairs check text on an accent and a plain count and on each tinted pill at 4.5:1, for the built-in looks and custom ones.
- **The tab divider is `--ar-line`,** the border colour, decorative like every border; its 3:1 pair is removed.
- **The mark** is drawn in SVG on a 24-pixel grid, sized by a new token, `--ar-icon-l`.
- **Contrast as built:** 98 pairs per look, none below AA. The tightest is the dark accent on the surface, 4.66 to 1 in archeion and 4.78 in neutral; text on a tinted pill is 10.7 to 15.4, status colours on the surface 5.7 to 8.5.

Rules: `ds.hits`, `ds.data-tip`, `ds.check`, `ds.theme-file`, `ds.themes`, `ds.default-theme`, `ds.custom-dark`, `ds.status-colours`, `ds.tint-text`, `ds.count-pill`, `ds.tab-divider`, `cmd.config`

### Alternatives considered for themes

- **A CSS theme file,** as before: it can set anything, including what breaks the page, and nothing can check what it may set.
- **A JS `const` theme:** `build` would run a file from the user's repo, and `check` couldn't validate it without running it.
- **A `theme` key inside `archeion.json`:** a separate file can be copied between repos as it is.
- **Requiring a full theme:** every repo would copy ours and fall behind when it improves.
- **Asking for all 8 chart colours:** a docs site's palette rarely has 8 colours a reader can tell apart, so this is the step most likely to go wrong.

### Amended 2026-12-01: a view measured at the size it was drawn

Proposed 2026-12-01, waiting for review. A bug found by smoke and fixed in #61: opening the rule panel at 1180 pixels and wider narrows the Hive at once, but the Hive redraws for its new size a frame later, so a zoom or Centre on rule in that frame landed off centre (154 pixels for one rule at 1280).

- **`AR.zoom` takes an optional `box()` source,** the size a view is measured in. A chart that maps its view on a resize passes the size it last drew at, and records the new size before it maps the view, so a zoom or Centre on rule between a resize and the redraw lands where it should. The Map keeps its view in live pixels and doesn't need it.

Rules: `ds.zoom`

## Consequences

- A view can only be built from the system; a literal fails CI.
- A new repo restyles the page with one theme file, without touching a view.

## Alternatives considered

- **A framework or a component library:** more to load and keep up to date for a page that renders once from inlined data.
- **Pixel snapshots:** they break on every intended change; contrast, literal and smoke checks catch the regressions that matter.
