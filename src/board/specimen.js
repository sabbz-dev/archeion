// The specimen page (ADR 0006, decision 9): every token, type step, layout
// primitive, component and chart part, on one tab. `archeion build
// --specimen` builds it in place of the views.
Rules.view({
  id: 'specimen',
  label: 'Specimen',
  order: 0,
  render() {
    const { html } = AR;
    const COLORS = [
      'bg',
      'surface',
      'sunk',
      'line',
      'border',
      'fg',
      'muted',
      'accent',
      'accent-soft',
      'on-accent',
      'focus',
      'hover',
      'selected',
      'faint',
      'ok',
      'ok-soft',
      'info',
      'info-soft',
      'warn',
      'warn-soft',
      'off',
      'off-soft',
      'gone',
      'gone-soft',
      'danger',
      'danger-soft',
      'tooltip-bg',
      'tooltip-fg',
      'tooltip-border',
      'grid',
      'axis',
    ];
    const SLOTS = ['1', '2', '3', '4', '5', '6', '7', '8', 'other'];
    const SPACE = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10'];
    const TEXT = ['xs', 's', 'm', 'l', 'xl'];
    // literal-ok-start: the specimen's sample data, made-up counts and dates
    const SAMPLE = {
      // 11 categories, so 3 fall into Other.
      cats: 'abcdefghijk'
        .split('')
        .map((k, i) => ({ key: k, label: 'Category ' + k.toUpperCase(), count: 24 - i * 2 })),
      catMax: 25,
      dates: ['2026-11-03', '2026-11-28'],
      ticks: 5,
      flows: [
        { from: 'a', to: 'x', value: 6, kind: 'one' },
        { from: 'a', to: 'y', value: 2, kind: 'two' },
        { from: 'b', to: 'x', value: 3, kind: 'one' },
        { from: 'c', to: 'y', value: 4, kind: 'three' },
      ],
      kinds: [
        { key: 'one', label: 'One', count: 9 },
        { key: 'two', label: 'Two', count: 2 },
        { key: 'three', label: 'Three', count: 4 },
      ],
      items: [1, 2, 3],
      moreItems: [1, 2, 3, 4, 5],
      shares: [
        { key: 'a', label: 'One', value: 5, slot: 1 },
        { key: 'b', label: 'Two', value: 3, slot: 2 },
        { key: 'c', label: 'Three', value: 2, slot: 3 },
        { key: 'd', label: 'Other', value: 1, slot: 'other' },
      ],
      chips: [12, 3, 7],
      rows: [
        { name: 'Supervision', n: 25 },
        { name: 'Durability', n: 26 },
        { name: 'Bus', n: 123 },
      ],
      legendValue: 10,
      heat: [0, 1, 2, 3, 5, 6, 8],
      strip: { counts: [2, 5, 0, 9, 3, 1, 7, 4, 0, 6], selected: [3, 6] },
    };
    // literal-ok-end
    const { px } = AR.chart;
    const TONES = ['ok', 'info', 'warn', 'off', 'gone', 'danger', 'accent'];
    const section = (title, body) =>
      html`<section class="ar-stack ar-specimen-section">
        <h2 class="ar-specimen-h">${title}</h2>
        ${body}
      </section>`;
    const swatch = (name, value) =>
      html`<div class="ar-specimen-swatch">
        <span class="ar-specimen-chip" style="background: var(--ar-${name})"></span
        ><code>--ar-${name}</code>${value ? html`<span>${value}</span>` : ''}
      </div>`;

    // A sample chart.
    const cats = SAMPLE.cats;
    const s = AR.chart.slots(cats);
    const W = px('specimen-chart-width');
    const H = px('specimen-chart-height');
    const axisRoom = px('specimen-axis-room');
    const pad = px('specimen-pad');
    const foot = px('specimen-foot');
    const bandPad = 0.2; // literal-ok: a share of each band
    const x = AR.chart.scaleBand(
      cats.map((c) => c.key),
      [axisRoom, W - pad],
      bandPad,
    );
    const y = AR.chart.scaleLinear([0, SAMPLE.catMax], [H - foot, pad]);
    const bars = cats.map((c) =>
      AR.chart.rect({
        x: x(c.key),
        y: y(c.count),
        width: x.bandwidth(),
        height: y(0) - y(c.count),
        slot: s.slotOf(c.key),
      }),
    );
    const t = AR.chart.scaleTime(SAMPLE.dates, [axisRoom, W - pad]);
    const chart = AR.ChartFrame({
      title: 'Bars by category',
      sub: 'Scales, axes, grid lines, slots and a legend; more than 8 categories are grouped.',
      legend: AR.chart.legendFor(s.groups, 'Categories'),
      body: AR.chart.svg({
        width: W,
        height: H,
        label: 'Sample bar chart',
        body: html`${AR.chart.axisLeft({ scale: y, x: axisRoom, count: SAMPLE.ticks, gridTo: W - pad })}${bars}${AR.chart.line({ x1: axisRoom, y1: H - foot, x2: W - pad, y2: H - foot, cls: 'ar-chart-axis-line' })}${cats.map(
          (c) =>
            AR.chart.text({
              x: x(c.key) + x.bandwidth() / 2,
              y: H - px('specimen-foot-label'),
              value: c.key.toUpperCase(),
              anchor: 'middle',
              cls: 'ar-chart-axis',
            }),
        )}`,
      }),
      note: 'Sample data.',
    });
    const timeAxis = AR.ChartFrame({
      title: 'A time axis',
      body: AR.chart.svg({
        width: W,
        height: px('specimen-time-height'),
        label: 'Time axis',
        body: AR.chart.axisBottom({
          scale: t,
          y: pad,
          count: SAMPLE.ticks,
          format: (d) => d.slice(5), // literal-ok: drop the year from YYYY-MM-DD
        }),
      }),
    });

    // A sample Sankey: three sources into two targets, coloured by kind.
    const sk = AR.chart.sankey({
      left: [
        { key: 'a', label: 'Source A' },
        { key: 'b', label: 'Source B' },
        { key: 'c', label: 'Source C' },
      ],
      right: [
        { key: 'x', label: 'Target X' },
        { key: 'y', label: 'Target Y' },
      ],
      flows: SAMPLE.flows,
      width: W - px('specimen-sankey-labels'),
      height: px('specimen-sankey-height'),
    });
    const kinds = AR.chart.slots(SAMPLE.kinds);
    const nodeW = px('chart-sankey-node');
    const labelGap = px('chart-sankey-label-gap');
    const centre = px('chart-label-centre');
    const sankey = AR.ChartFrame({
      title: 'A Sankey',
      sub: 'sankey() lays out nodes and ribbons; ribbons are paths with the ar-chart-ribbon class.',
      legend: AR.chart.legendFor(kinds.groups, 'Kinds'),
      body: AR.chart.svg({
        width: W,
        height: px('specimen-sankey-box'),
        label: 'Sample Sankey',
        body: html`<g transform="translate(${px('specimen-sankey-left')} ${px('chart-sankey-pad')})"
          >${sk.flows.map((f) =>
            AR.chart.path({ d: f.d, slot: kinds.slotOf(f.kind), cls: 'ar-chart-ribbon' }),
          )}${[...sk.left, ...sk.right].map((nd) =>
            AR.chart.rect({ x: nd.x, y: nd.y, width: nodeW, height: nd.h, cls: 'ar-chart-node' }),
          )}${sk.left.map((nd) =>
            AR.chart.text({
              x: -labelGap,
              y: nd.y + nd.h / 2 + centre,
              value: nd.label,
              anchor: 'end',
            }),
          )}${sk.right.map((nd) =>
            AR.chart.text({
              x: nd.x + nodeW + labelGap,
              y: nd.y + nd.h / 2 + centre,
              value: nd.label,
            }),
          )}</g
        >`,
      }),
      note: 'Sample data.',
    });

    // A sample treemap: squarify() places cells as close to square as it can.
    const tm = AR.chart.squarify(
      cats.map((c) => ({ key: c.key, value: c.count })),
      { width: W, height: H },
    );
    const inset = px('chart-cell-inset');
    const baseline = px('chart-cell-baseline');
    const treemap = AR.ChartFrame({
      title: 'A treemap',
      sub: 'Cells use the ar-chart-cell class and a slot.',
      body: AR.chart.svg({
        width: W,
        height: H,
        label: 'Sample treemap',
        body: tm.map(
          (c) =>
            html`${AR.chart.rect({ x: c.x, y: c.y, width: c.width, height: c.height, slot: s.slotOf(c.key), cls: 'ar-chart-cell' })}${AR.chart.text(
              { x: c.x + inset, y: c.y + baseline, value: c.key.toUpperCase() + ' ' + c.value },
            )}`,
        ),
      }),
      note: 'Sample data.',
    });

    // Marks in tones (statuses, events) rather than slots, placed in polar coordinates.
    const ring = px('specimen-ring');
    const ringR = px('specimen-ring-radius');
    const toneDots = AR.ChartFrame({
      title: 'Marks in tones, placed by angle',
      body: AR.chart.svg({
        width: ring,
        height: ring,
        label: 'Tone marks around a circle',
        body: html`<g transform="translate(${ring / 2} ${ring / 2})">
          ${TONES.map((tone, i) => {
            const [cx, cy] = AR.chart.polar(ringR, -Math.PI / 2 + (2 * Math.PI * i) / TONES.length);
            return AR.chart.circle({ cx, cy, r: px('dot'), tone, changed: i === 0 });
          })}
        </g>`,
      }),
    });

    return AR.Stack({
      gap: '9',
      attrs: { 'data-specimen': '' },
      children: [
        section(
          'Semantic colours',
          AR.Grid({ gap: '4', min: 'col-min', children: COLORS.map((c) => swatch(c)) }),
        ),
        section(
          'Chart slots',
          AR.Cluster({ gap: '5', children: SLOTS.map((c) => swatch('cat-' + c)) }),
        ),
        section(
          'Type scale',
          AR.Stack({
            gap: '3',
            children: TEXT.map(
              (t) =>
                html`<p class="ar-specimen-type" style="font-size: var(--ar-text-${t})">
                  --ar-text-${t} · Rules hold one fact 0123456789
                </p>`,
            ),
          }),
        ),
        section(
          'Space',
          AR.Stack({
            gap: '2',
            children: SPACE.map(
              (n) =>
                html`<div class="ar-cluster">
                  <span class="ar-specimen-bar" style="width: var(--ar-space-${n})"></span
                  ><code>--ar-space-${n}</code>
                </div>`,
            ),
          }),
        ),
        section(
          'Layout primitives',
          AR.Stack({
            gap: '5',
            children: [
              html`<p>Stack</p>`,
              AR.Stack({
                gap: '3',
                children: SAMPLE.items.map(
                  (i) => html`<div class="ar-specimen-box">Item ${i}</div>`,
                ),
              }),
              html`<p>Cluster</p>`,
              AR.Cluster({
                gap: '3',
                children: SAMPLE.moreItems.map(
                  (i) => html`<div class="ar-specimen-box">Item ${i}</div>`,
                ),
              }),
              html`<p>Grid</p>`,
              AR.Grid({
                gap: '4',
                children: SAMPLE.items.map(
                  (i) => html`<div class="ar-specimen-box">Cell ${i}</div>`,
                ),
              }),
              html`<p>Split</p>`,
              AR.Split({
                gap: '5',
                children: html`<div class="ar-specimen-box">Side</div>
                  <div class="ar-specimen-box">Main</div>`,
              }),
              html`<p>Split, side at the end</p>`,
              AR.Split({
                gap: '5',
                end: true,
                children: html`<div class="ar-specimen-box">Main</div>
                  <div class="ar-specimen-box">Side</div>`,
              }),
            ],
          }),
        ),
        section(
          'Share bar',
          AR.ShareBar({
            label: 'Sample shares',
            parts: SAMPLE.shares,
          }),
        ),
        section(
          'Tabs',
          AR.Tabs({
            items: [
              { id: 'a', label: 'One' },
              { id: 'b', label: 'Two' },
              { id: 'c', label: 'Three' },
            ],
            selected: 'a',
            label: 'Sample tabs',
            key: 'specimen-tab',
          }),
        ),
        section(
          'Tabs, line variant',
          AR.Tabs({
            items: [
              { id: 'a', label: 'Board', key: '1' },
              { id: 'b', label: 'Agenda', key: '2' },
            ],
            selected: 'a',
            label: 'Sample tab bar',
            key: 'specimen-line',
            variant: 'line',
          }),
        ),
        section(
          'Status marks',
          AR.Cluster({
            gap: '6',
            children: ['active', 'decided', 'proposed', 'rejected', 'withdrawn', 'superseded'].map(
              (status) => AR.Mark({ status, label: true }),
            ),
          }),
        ),
        section(
          'Buttons and keys',
          AR.Cluster({
            gap: '4',
            children: [
              AR.Button({ label: 'Button' }),
              AR.Button({ label: 'Primary', variant: 'primary' }),
              AR.Button({ label: 'Quiet', variant: 'quiet' }),
              AR.Button({ label: '?', icon: true, attrs: { 'aria-label': 'Help' } }),
              AR.Kbd({ key: '/' }),
              AR.Kbd({ key: 'Esc' }),
            ],
          }),
        ),
        section(
          'Pager',
          AR.Cluster({
            gap: '6',
            children: [
              AR.Pager({
                label: 'Sample months',
                text: 'November 2026',
                title: 'Page 1 of 3',
                prev: { 'data-specimen-page': 'older' },
                next: null,
                keys: ', .',
              }),
              AR.Pager({
                label: 'Sample events',
                text: '26–50 of 844',
                prev: { 'data-specimen-page': 'first' },
                next: { 'data-specimen-page': 'third' },
              }),
            ],
          }),
        ),
        section(
          'Pager, numbered pages',
          AR.Pager({
            label: 'Sample numbered pages',
            text: '226–250 of 844',
            prev: { 'data-specimen-page': 'back' },
            next: { 'data-specimen-page': 'on' },
            pages: { current: 9, total: 34, attrs: (n) => ({ 'data-specimen-page': n }) }, // literal-ok: sample data, page 10 of 34
            sizes: {
              options: [10, 25, 50, 100], // literal-ok: sample data, page sizes
              current: 25, // literal-ok: sample data, a page size
              label: 'Events per page',
              unit: 'per page',
              attrs: { 'data-specimen-size': '' },
            },
          }),
        ),
        section(
          'Zoom controls',
          AR.Cluster({
            gap: '6',
            children: [
              html`<div class="ar-specimen-zoom">
                ${AR.ZoomControls({ label: 'Sample zoom' })}
              </div>`,
              html`<div class="ar-specimen-zoom">
                ${AR.ZoomControls({ label: 'Sample zoom, a rule selected', centre: true })}
              </div>`,
            ],
          }),
        ),
        section(
          'Pills and dots',
          AR.Cluster({
            gap: '3',
            children: [
              ...TONES.map((tone) => AR.Pill({ text: tone, tone })),
              AR.Pill({ text: 'outline', tone: 'warn', variant: 'outline' }),
              AR.Pill({ text: 'code', variant: 'code' }),
              ...TONES.map((tone) => AR.Dot({ tone })),
            ],
          }),
        ),
        section(
          'Chips',
          AR.Stack({
            gap: '4',
            children: [
              html`<p>
                On: a filled dot, a tint and a border in the chip's colour. Off: an empty ring, no
                background. Hover on an off chip shows the border it would take; a disabled chip is
                faded and can't be pressed.
              </p>`,
              AR.Cluster({
                gap: '3',
                children: [
                  AR.Chip({ label: 'On', pressed: true, count: SAMPLE.chips[0], slot: 1 }),
                  AR.Chip({ label: 'Off', count: SAMPLE.chips[1], slot: 2 }),
                  AR.Chip({
                    label: 'Off, hovered',
                    count: SAMPLE.chips[2],
                    slot: 3, // literal-ok: a chart slot, not a size
                    attrs: { 'data-specimen-hover': '' },
                  }),
                  AR.Chip({
                    label: 'Disabled',
                    count: 0,
                    slot: 4, // literal-ok: a chart slot, not a size
                    attrs: { 'aria-disabled': 'true' },
                  }),
                ],
              }),
              AR.Cluster({
                gap: '3',
                children: [
                  AR.Chip({ label: 'A tone, on', pressed: true, tone: 'ok' }),
                  AR.Chip({ label: 'A tone, off', tone: 'warn' }),
                  AR.Chip({ label: 'The accent, on', pressed: true }),
                  AR.Chip({ label: 'The accent, off' }),
                ],
              }),
            ],
          }),
        ),
        section(
          'Cards',
          AR.Grid({
            gap: '4',
            children: [
              AR.Card({
                top: ['id.one', AR.Pill({ text: 'Active', tone: 'ok' })],
                body: html`<p>A card with a top and a foot.</p>`,
                foot: ['3 events', 'since 0.1.0'],
              }),
              AR.Card({
                dim: true,
                top: ['id.two', AR.Pill({ text: 'Rejected', tone: 'off' })],
                body: html`<p>A dimmed card.</p>`,
              }),
            ],
          }),
        ),
        section(
          'Table',
          AR.Table({
            caption: 'A table with numbers',
            columns: [
              { key: 'name', label: 'Name' },
              { key: 'n', label: 'Rules', align: 'end' },
            ],
            rows: SAMPLE.rows,
          }),
        ),
        section(
          'Legend',
          AR.Stack({
            gap: '4',
            children: [
              AR.Legend({
                label: 'Sample legend',
                items: SLOTS.map((sl) => ({
                  label: 'Slot ' + sl,
                  slot: sl,
                  value: SAMPLE.legendValue,
                })),
              }),
              AR.Legend({
                label: 'A legend in tones',
                items: TONES.map((tone) => ({ label: tone, tone })),
              }),
            ],
          }),
        ),
        section(
          'Tooltip',
          html`${AR.Tooltip({ content: 'A tooltip, placed in flow here.' })}
          ${AR.Tooltip({
            content: AR.RuleTip({
              id: 'storage.append-only',
              status: 'active',
              concept: 'Storage',
              statement: 'Events are appended, never rewritten.',
              links: 3, // literal-ok: a count of links
            }),
          })}`,
        ),
        section('Empty state', AR.EmptyState({ text: 'No rules match.' })),
        section(
          'Field and toolbar',
          AR.Toolbar({
            label: 'Sample toolbar',
            children: [
              AR.Field({ id: 'specimen-field', label: 'A field', placeholder: 'Type…' }),
              AR.Chip({ label: 'A chip' }),
            ],
          }),
        ),
        section(
          'Select and stepper',
          AR.Stack({
            gap: '5',
            children: [
              AR.Select({
                id: 'specimen-select',
                label: 'A select',
                options: [
                  { id: 'a', label: 'v0.1.0 · 23 Nov' },
                  { id: 'b', label: 'Today · 28 Nov' },
                ],
                selected: 'b',
              }),
              AR.Stepper({
                id: 'specimen-stepper',
                label: 'A stepper',
                items: [
                  { id: 'a', label: '3 Nov' },
                  { id: 'b', label: 'v0.1.0 · 23 Nov' },
                  { id: 'c', label: 'Today · 28 Nov' },
                ],
                selected: 'b',
              }),
            ],
          }),
        ),
        section(
          'Range slider',
          AR.RangeSlider({
            id: 'specimen-range',
            label: 'A range',
            ax: AR.range.axis({
              first: SAMPLE.dates[0],
              last: SAMPLE.dates[1],
              dates: SAMPLE.dates,
              releases: [{ date: SAMPLE.dates[1], label: 'v0.1.0' }],
            }),
            from: SAMPLE.dates[0],
            to: SAMPLE.dates[1],
            text: (edge, d) => `${edge === 'from' ? 'Start' : 'End'}, ${d}`,
          }),
        ),
        section(
          'Badge and before/after',
          AR.Stack({
            gap: '5',
            children: [
              AR.Cluster({
                gap: '5',
                children: [
                  AR.Badge({ text: 'changed since' }),
                  ...TONES.map((tone) => AR.Badge({ text: tone, tone })),
                ],
              }),
              AR.BeforeAfter({
                before: 'Restarts 3 times in 60 s.',
                after: 'Restarts 3 times, then fails.',
              }),
            ],
          }),
        ),
        section(
          'Charts',
          AR.Stack({ gap: '7', children: [chart, timeAxis, toneDots, sankey, treemap] }),
        ),
        section(
          'Event symbols',
          AR.Stack({
            gap: '5',
            children: [
              html`<p>
                Five families, one colour each (--ar-event-*); shape and fill tell the types apart.
              </p>`,
              AR.Cluster({
                gap: '4',
                children: AR.events.ORDER.map((type) =>
                  AR.Chip({
                    label: AR.events.typeOf(type).label,
                    icon: AR.EventIcon({ type }),
                    pressed: true,
                  }),
                ),
              }),
            ],
          }),
        ),
        section(
          'Heat and strip',
          AR.Stack({
            gap: '5',
            children: [
              AR.HeatRamp({ label: 'Count' }),
              AR.chart.svg({
                width: SAMPLE.heat.length * px('specimen-heat-cell'),
                height: px('specimen-heat-cell'),
                label: 'Heat cells, counts 0 to 8',
                body: SAMPLE.heat.map((count, i) => {
                  const cell = px('specimen-heat-cell');
                  return AR.chart.heatCell({
                    x: i * cell + 1,
                    y: 1,
                    width: cell - 2,
                    height: cell - 2,
                    count,
                  });
                }),
              }),
              AR.chart.strip({
                counts: SAMPLE.strip.counts,
                width: W,
                height: px('strip-height'),
                selected: SAMPLE.strip.selected,
                labels: [
                  { index: 0, text: 'first' },
                  { index: SAMPLE.strip.counts.length - 1, text: 'last' },
                ],
                label: 'A strip with a selected range',
              }),
            ],
          }),
        ),
        section(
          'Drawer',
          html`<p>
            Open the drawer from a card on the rules page; its markup is AR.Drawer({ title, lead,
            facts, sections }).
          </p>`,
        ),
      ],
    });
  },
});
