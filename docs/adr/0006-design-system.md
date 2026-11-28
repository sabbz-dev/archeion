# ADR 0006: Design system

- **Status:** Accepted 2026-11-28 (#6)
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

## Consequences

- A view can only be built from the system; a literal fails CI.
- A new repo restyles the page with one theme file, without touching a view.

## Alternatives considered

- **A framework or a component library:** more to load and keep up to date for a page that renders once from inlined data.
- **Pixel snapshots:** they break on every intended change; contrast, literal and smoke checks catch the regressions that matter.
