// The Timeline tab (ADR 0008, decisions 11 and 13): a table of concept lanes by
// day, with the release days marked. Events shows each cell's events by their
// family's symbol; Churn shows the amended, clarified and corrected events per
// cell as a five-step heat ramp. The table is its own keyboard path: the arrow
// keys move between cells and Enter lists a cell's events, where picking one
// opens the rule panel. Each event's mark is its own button too: clicking it
// opens that rule. A cell shows at most three rows of marks, as many per row as
// its width holds, and a fourth row "+n" for the rest. While a rule is selected,
// or a mark is hovered or focused, every other rule's marks fade. The grid fills
// its column, with a minimum width per day, and scrolls sideways below that.
// `t` swaps the grid for a table of each concept's total and busiest day. The grid
// spans the page's range (the top bar's slider); the presets in the header (All,
// 14 days, 7 days, Around a release) set both of its handles. Tokens only.
(() => {
  const { html, md, attrs } = AR;
  const CHURN = new Set(['amended', 'clarified', 'corrected']);
  /** The rows of marks a cell shows before a row of "+n". */
  const MARK_ROWS = 3; // literal-ok: a count of rows, not a size
  const HEAT_STEPS = 5; // literal-ok: the heat ramp's steps (tokens --ar-heat-1 to 5)
  /** Each event family's name in the legend; its types come from AR.events. */
  const FAMILY_NAME = {
    decision: 'Decisions',
    change: 'Changes',
    delivery: 'Delivery',
    ending: 'Endings',
    correction: 'Corrections',
  };
  const typesIn = (f) => AR.events.ORDER.filter((t) => AR.events.TYPES[t].family === f);

  // View state, kept across renders.
  let mode = null; // 'events' | 'churn'
  let asTable = false;
  let cell = null; // 'concept|day' of the selected cell
  let focusCell = false; // put the focus back on the selected cell after a render
  let days = null;
  let watch = null; // the ResizeObserver that refits the cells to their width
  let reveal = null; // a rule to scroll into view after the next render (Show in timeline)
  /** The grid's events, by a mark's `data-ev`, for its tooltip; refilled on each render. */
  let shownEvents = [];
  /** How many hidden events a "+n" tooltip lists before "and n more". */
  const TIP_LIST = 8; // literal-ok: a list length, not a size

  const addDay = (d, n) => {
    const x = new Date(d + 'T00:00:00Z');
    x.setUTCDate(x.getUTCDate() + n);
    return x.toISOString().slice(0, 10); // literal-ok: the YYYY-MM-DD prefix
  };
  const today = () => new Date().toISOString().slice(0, 10); // literal-ok: the YYYY-MM-DD prefix
  const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

  /** Every day from the first event to the last (the range's whole span), and the release on each release day. */
  function allDays(ctx) {
    if (days) return days;
    const dates = ctx.allRules.flatMap((r) => r.events.map((e) => e.date)).sort();
    const first = dates[0] || today();
    const last = dates[dates.length - 1] || today();
    const list = [];
    for (let d = first; d <= last; d = addDay(d, 1)) list.push(d);
    const releases = new Map();
    for (const r of ctx.allRules)
      for (const e of r.events)
        if (e.type === 'shipped' && !releases.has(e.date)) releases.set(e.date, e.ref);
    days = { list, releases };
    return days;
  }

  /** The release days, oldest first. */
  const releaseDays = (ctx) => [...allDays(ctx).releases.keys()].sort();
  /** The latest release day, if any. */
  const latestRelease = (ctx) => releaseDays(ctx).pop();

  /** The presets' spans in days, counting both ends. */
  const PRESET_DAYS = { d14: 14, d7: 7 }; // literal-ok: days
  /**
   * Each preset's range, { from, to } with null for a default end: All is the whole
   * history; 14 and 7 days end at the range's end; Around a release runs from the release
   * before the latest one to the one after it (the history's ends where there's none).
   */
  function presetRange(ctx, id) {
    if (id === 'all') return { from: null, to: null };
    const to = ctx.range.toSet ? ctx.range.to : null;
    if (PRESET_DAYS[id]) {
      const from = AR.range.addDays(ctx.range.to, 1 - PRESET_DAYS[id]);
      return { from: from < ctx.range.first ? null : from, to };
    }
    const rels = releaseDays(ctx);
    const i = rels.length - 1;
    return { from: i > 0 ? rels[i - 1] : null, to: null };
  }
  /** The preset whose range is the current one, if any; a hand-dragged range has none. */
  function presetNow(ctx) {
    for (const id of ['all', 'd14', 'd7', 'release']) {
      if (id === 'release' && !latestRelease(ctx)) continue;
      const p = presetRange(ctx, id);
      if (
        (p.from || ctx.range.first) === ctx.range.from &&
        (p.to || ctx.range.last) === ctx.range.to
      )
        return id;
    }
    return null;
  }

  /** The days the range shows, from its start to its end. */
  function shownDays(ctx) {
    const { list } = allDays(ctx);
    return list.filter((d) => ctx.range.has(d));
  }

  const modeOf = (ctx) => (mode ??= ctx.load('ar-timeline-mode') === 'churn' ? 'churn' : 'events');

  /** Each cell's events, keyed 'concept|day', for the shown rules and days. */
  function cellsOf(ctx, dayList) {
    const inRange = new Set(dayList);
    const churn = modeOf(ctx) === 'churn';
    const cells = new Map();
    let total = 0;
    for (const r of ctx.rules)
      for (const e of r.events) {
        if (!inRange.has(e.date) || (churn && !CHURN.has(e.type))) continue;
        const k = r.concept + '|' + e.date;
        if (!cells.has(k)) cells.set(k, []);
        cells.get(k).push({ r, e });
        total++;
      }
    let max = 0;
    for (const v of cells.values()) max = Math.max(max, v.length);
    return { cells, total, max };
  }

  const lanesOf = (ctx) => ctx.concepts.filter((c) => ctx.rules.some((r) => r.concept === c.id));
  const word = (ctx) => (modeOf(ctx) === 'churn' ? 'change' : 'event');
  const releaseTag = (ctx, ref) => ctx.refLabel(ref).replace(/^v/, '');

  function legend(ctx) {
    if (modeOf(ctx) === 'events')
      return html`<ul class="ar-legend ar-timeline-legend" aria-label="Event families">
        ${AR.events.FAMILIES.map(
          (f) =>
            html`<li class="ar-legend-item" title="${typesIn(f).join(', ')}">
              ${typesIn(f).map((t) => AR.EventIcon({ type: t }))}${FAMILY_NAME[f]}
            </li>`,
        )}
      </ul>`;
    return html`<span class="ar-timeline-ramp" aria-label="Fewer to more changes per cell">
      <span class="ar-shell-muted">fewer</span>
      ${Array.from(
        { length: HEAT_STEPS },
        (_, i) => html`<i class="ar-timeline-heat" data-heat="${i + 1}"></i>`,
      )}
      <span class="ar-shell-muted">more</span>
    </span>`;
  }

  function tableOf(ctx, dayList, cells) {
    const rows = lanesOf(ctx).map((c) => {
      let n = 0;
      let busiest = null;
      let most = 0;
      for (const d of dayList) {
        const k = (cells.get(c.id + '|' + d) || []).length;
        n += k;
        if (k > most) {
          most = k;
          busiest = d;
        }
      }
      return {
        concept: c.name,
        n: String(n),
        busiest: busiest ? ctx.fmtLong(busiest) : '',
        most: most ? String(most) : '',
      };
    });
    const w = word(ctx);
    return AR.Table({
      caption: `${w === 'change' ? 'Changes' : 'Events'} per concept, with its busiest day`,
      columns: [
        { key: 'concept', label: 'Concept' },
        { key: 'n', label: w === 'change' ? 'Changes' : 'Events', align: 'end' },
        { key: 'busiest', label: 'Busiest day' },
        { key: 'most', label: 'That day', align: 'end' },
      ],
      rows,
    });
  }

  function gridOf(ctx, dayList, cells, max) {
    shownEvents = [];
    const { releases } = allDays(ctx);
    const churn = modeOf(ctx) === 'churn';
    const lanes = lanesOf(ctx);
    const w = word(ctx);
    const last = dayList.length - 1;
    let lastMonth = '';
    const head = dayList.map((d) => {
      const month = new Date(d + 'T00:00:00').toLocaleDateString('en-GB', { month: 'short' });
      const showMonth = month !== lastMonth;
      lastMonth = month;
      const rel = releases.get(d);
      return html`<th
        scope="col"
        ${attrs({
          'data-release': rel ? 'true' : null,
          title: ctx.fmtLong(d) + (rel ? ' · release ' + ctx.refLabel(rel) : ''),
        })}
      >
        <span class="ar-timeline-month">${rel ? releaseTag(ctx, rel) : showMonth ? month : ''}</span
        >${new Date(d + 'T00:00:00').getDate()}
      </th>`;
    });
    const body = lanes.map((c, li) => {
      const n = dayList.reduce((s, d) => s + (cells.get(c.id + '|' + d) || []).length, 0);
      return html`<tr>
        <th scope="row" title="${c.name}">
          <span class="ar-timeline-label">${c.name}<span class="ar-timeline-n">${n}</span></span>
        </th>
        ${dayList.map((d, di) => {
          const key = c.id + '|' + d;
          const list = cells.get(key) || [];
          const first = !cell && li === 0 && di === last;
          const open = cell === key;
          const marks = (churn ? [] : list).map((x) => {
            const name = `${x.r.id} · ${x.e.type} · ${ctx.fmtLong(d)}`;
            shownEvents.push({ r: x.r, e: x.e, d });
            // No `title`: the tooltip (AR.tooltip) shows on hover and on focus.
            return html`<button
              type="button"
              class="ar-timeline-mark"
              ${attrs({
                'data-id': x.r.id,
                'data-ev': shownEvents.length - 1,
                'aria-current': String(ctx.selected === x.r.id),
                'aria-label': name,
                tabindex: open ? '0' : '-1',
              })}
            >
              ${AR.EventIcon({ type: x.e.type })}
            </button>`;
          });
          // fit() fills in "+n" and hides the marks past the third row.
          const more =
            !churn && list.length > MARK_ROWS
              ? html`<span class="ar-timeline-more" hidden></span>`
              : '';
          const heat =
            churn && list.length ? Math.max(1, Math.ceil((list.length / max) * HEAT_STEPS)) : null;
          return html`<td
            ${attrs({
              'data-release': releases.has(d) ? 'true' : null,
            })}
          >
            <div class="ar-timeline-slot">
              <button
                type="button"
                class="ar-timeline-cell"
                ${attrs({
                  'data-cell': key,
                  'data-li': li,
                  'data-di': di,
                  'data-heat': heat,
                  'aria-pressed': String(open),
                  'aria-label': `${c.name}, ${ctx.fmtLong(d)}: ${plural(list.length, w)}`,
                  tabindex: open || first ? '0' : '-1',
                })}
              >
                ${churn && list.length ? String(list.length) : ''}
              </button>
              ${marks.length ? html`<div class="ar-timeline-marks">${marks}${more}</div>` : ''}
            </div>
          </td>`;
        })}
      </tr>`;
    });
    return html`<div class="ar-timeline-scroll" id="timeline-scroll">
      <table
        class="ar-timeline-grid"
        ${attrs({ 'data-tl-view': modeOf(ctx), style: `--ar-tl-days: ${dayList.length}` })}
        aria-label="${w === 'change' ? 'Changes' : 'Events'} by concept and day. Arrow keys move between cells; Enter lists a cell's events; Tab reaches a listed cell's marks, each opening its rule."
      >
        <thead>
          <tr>
            <th scope="col"><span class="ar-sr">Concept</span></th>
            ${head}
          </tr>
        </thead>
        <tbody>
          ${body}
        </tbody>
      </table>
    </div>`;
  }

  function cellInfo(ctx, cells) {
    if (!cell) return '';
    const [cid, d] = cell.split('|');
    const list = cells.get(cell) || [];
    const order = [...new Set(list.map((x) => x.r.id))];
    ctx.setOrder(order);
    return html`<section class="ar-timeline-info" aria-label="The selected cell's events">
      <h2 class="ar-timeline-info-head">
        <span>${ctx.cName[cid]} · ${ctx.fmtLong(d)}</span
        ><span class="ar-timeline-n">${plural(list.length, word(ctx))}</span>
      </h2>
      ${
        list.length
          ? html`<ul class="ar-timeline-events">
              ${list.map(
                (x) =>
                  html`<li>
                    <button
                      type="button"
                      class="ar-timeline-event"
                      ${attrs({ 'data-id': x.r.id, 'aria-current': String(ctx.selected === x.r.id) })}
                    >
                      <span class="ar-timeline-type"
                        >${AR.EventIcon({ type: x.e.type })}${x.e.type}</span
                      >
                      <span
                        ><code class="ar-timeline-rid">${x.r.id}</code>
                        <span class="ar-shell-muted">${md(x.e.why)}</span></span
                      >
                    </button>
                  </li>`,
              )}
            </ul>`
          : html`<p class="ar-timeline-none">Nothing in this cell.</p>`
      }
    </section>`;
  }

  /** One event, as a mark's tooltip shows it: its icon and type, rule, date, ref and why. */
  function eventTip(ctx, x) {
    const why = String(x.e.why || '').split('\n')[0];
    return html`<div class="ar-timeline-tip">
      <div class="ar-timeline-tip-head">
        ${AR.EventIcon({ type: x.e.type })}<span>${ctx.eventLabel(x.e.type)}</span>
      </div>
      <div><code>${x.r.id}</code></div>
      <div class="ar-timeline-tip-meta">
        ${ctx.fmtLong(x.d)}${x.e.ref ? html` · ${ctx.refLabel(x.e.ref)}` : ''}
      </div>
      ${why ? html`<div class="ar-timeline-tip-why">${md(why)}</div>` : ''}
    </div>`;
  }
  /** A "+n" row's tooltip: the events it hides, one line each, then "and n more". */
  function hiddenTip(ctx, box) {
    const hidden = [...box.querySelectorAll('.ar-timeline-mark[hidden]')]
      .map((m) => shownEvents[Number(m.getAttribute('data-ev'))])
      .filter(Boolean);
    if (!hidden.length) return null;
    const rest = hidden.length - TIP_LIST;
    return html`<ul class="ar-timeline-tip-list">
      ${hidden.slice(0, TIP_LIST).map(
        (x) =>
          html`<li>
            ${AR.EventIcon({ type: x.e.type })}<code>${x.r.id}</code>
            <span>${ctx.eventLabel(x.e.type)}</span>
          </li>`,
      )}
      ${rest > 0 ? html`<li class="ar-timeline-tip-meta">and ${rest} more</li>` : ''}
    </ul>`;
  }
  /** What a mark, a "+n" row or a cell with hidden marks shows in the tooltip, or null. */
  function tipFor(ctx, target) {
    const mark = target.closest('.ar-timeline-mark');
    if (mark) {
      const x = shownEvents[Number(mark.getAttribute('data-ev'))];
      return x ? { el: mark, content: eventTip(ctx, x) } : null;
    }
    const more = target.closest('.ar-timeline-more');
    const cellBtn = more ? null : target.closest('.ar-timeline-cell');
    const box = more
      ? more.closest('.ar-timeline-marks')
      : cellBtn?.closest('.ar-timeline-slot')?.querySelector('.ar-timeline-marks');
    const content = box ? hiddenTip(ctx, box) : null;
    return content ? { el: more || cellBtn, content } : null;
  }
  /** Shows the tooltip on hover (beside the pointer) and on keyboard focus (under the element). */
  function wireTips(ctx, scroll) {
    let described = null;
    let tipContent = null;
    const hide = () => {
      AR.tooltip.hide();
      described?.removeAttribute('aria-describedby');
      described = null;
    };
    scroll.addEventListener('pointermove', (e) => {
      const t = e.target instanceof Element ? tipFor(ctx, e.target) : null;
      if (!t) return hide();
      AR.tooltip.show(t.content, e.clientX, e.clientY);
    });
    scroll.addEventListener('pointerleave', hide);
    // Keyboard focus only: a click focuses a mark too, and the pointer has its own tooltip.
    scroll.addEventListener('focusin', (e) => {
      const t =
        e.target instanceof Element && e.target.matches(':focus-visible')
          ? tipFor(ctx, e.target)
          : null;
      if (!t) return hide();
      AR.tooltip.showAt(t.content, t.el.getBoundingClientRect());
      tipContent = t.content;
      described?.removeAttribute('aria-describedby');
      described = t.el;
      described.setAttribute('aria-describedby', 'ar-tooltip');
    });
    scroll.addEventListener('focusout', hide);
    // Scrolling moves the marks: a pointer's tooltip goes, a focused mark's follows it
    // (focusing a mark off screen scrolls it into view).
    scroll.addEventListener(
      'scroll',
      () => {
        if (described && described === document.activeElement && tipContent)
          AR.tooltip.showAt(tipContent, described.getBoundingClientRect());
        else hide();
      },
      { passive: true },
    );
    // Escape dismisses the tooltip first; the next Escape does what the page does.
    scroll.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape' || !AR.tooltip.shown) return;
      hide();
      e.stopPropagation();
    });
  }

  /**
   * Fit each cell's marks to its width: at most MARK_ROWS rows, as many per row as
   * the cell holds, and "+n" on a row of its own for the rest. The selected rule's
   * marks move to the front of a cell where they would be hidden.
   */
  function fit(scroll, selected) {
    const boxes = scroll.querySelectorAll('.ar-timeline-marks');
    if (boxes.length === 0) return;
    // The days share the width equally, so every cell has the same columns.
    const cols = getComputedStyle(boxes[0]).gridTemplateColumns.split(' ').filter(Boolean).length;
    const cap = MARK_ROWS * Math.max(1, cols);
    for (const box of boxes) {
      let marks = [...box.querySelectorAll('.ar-timeline-mark')];
      const over = marks.length > cap;
      if (over && selected) {
        const mine = marks.filter((m) => m.dataset.id === selected);
        if (mine.some((m) => marks.indexOf(m) >= cap)) {
          for (const m of mine.reverse()) box.prepend(m);
          marks = [...box.querySelectorAll('.ar-timeline-mark')];
        }
      }
      marks.forEach((m, i) => (m.hidden = over && i >= cap));
      const more = box.querySelector('.ar-timeline-more');
      if (more) {
        more.hidden = !over;
        more.textContent = over ? `+${marks.length - cap}` : '';
      }
    }
  }

  /**
   * Show in timeline: scrolls the grid so every cell holding the rule's events is in view
   * past the pinned day row and label column, centred on them; when they don't fit, the
   * most recent (the right and bottom end) stays in view.
   */
  function frame(scroll, id) {
    const cells = [...scroll.querySelectorAll(`.ar-timeline-mark[data-id="${CSS.escape(id)}"]`)]
      .map((m) => m.closest('td'))
      .filter(Boolean);
    if (cells.length === 0) return;
    const box = scroll.getBoundingClientRect();
    const head = scroll.querySelector('thead')?.getBoundingClientRect().height || 0;
    const label = scroll.querySelector('tbody th')?.getBoundingClientRect().width || 0;
    const rects = cells.map((c) => c.getBoundingClientRect());
    // Where to scroll on one axis: [a, b] is the span in the grid's own coordinates.
    const at = (lo, hi, from, pinned, size, pos) => {
      const a = Math.min(...rects.map(lo)) - from + pos;
      const b = Math.max(...rects.map(hi)) - from + pos;
      const room = size - pinned;
      return b - a <= room ? (a + b) / 2 - pinned - room / 2 : b - size;
    };
    scroll.scrollLeft = at(
      (r) => r.left,
      (r) => r.right,
      box.left,
      label,
      scroll.clientWidth,
      scroll.scrollLeft,
    );
    scroll.scrollTop = at(
      (r) => r.top,
      (r) => r.bottom,
      box.top,
      head,
      scroll.clientHeight,
      scroll.scrollTop,
    );
  }

  /** Move the focus to the cell (li, di) of the grid, if there is one. */
  function moveTo(li, di) {
    const next = document.querySelector(`.ar-timeline-cell[data-li="${li}"][data-di="${di}"]`);
    if (!(next instanceof HTMLElement)) return false;
    for (const b of document.querySelectorAll('.ar-timeline-cell[tabindex="0"]'))
      b.setAttribute('tabindex', '-1');
    next.setAttribute('tabindex', '0');
    next.focus();
    next.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    return true;
  }

  Rules.view({
    id: 'timeline',
    label: 'Timeline',
    key: '3',
    order: 30, // literal-ok: tab order
    group: 'time',
    fill: true,
    head(ctx) {
      const dayList = shownDays(ctx);
      const { total } = cellsOf(ctx, dayList);
      const hasRelease = Boolean(latestRelease(ctx));
      return {
        sub: `${plural(total, word(ctx))} · ${plural(dayList.length, 'day')} · ${plural(lanesOf(ctx).length, 'concept')}`,
        controls: html`${AR.Tabs({
          role: 'radio',
          key: 'tl-mode',
          label: 'What the cells show',
          selected: modeOf(ctx),
          items: [
            { id: 'events', label: 'Events' },
            { id: 'churn', label: 'Churn' },
          ],
        })}${AR.Tabs({
          role: 'radio',
          key: 'tl-range',
          label: 'Set the range',
          selected: presetNow(ctx),
          items: [
            { id: 'all', label: 'All' },
            { id: 'd14', label: '14 days' },
            { id: 'd7', label: '7 days' },
            ...(hasRelease
              ? [
                  {
                    id: 'release',
                    label: 'Around ' + ctx.refLabel(allDays(ctx).releases.get(latestRelease(ctx))),
                  },
                ]
              : []),
          ],
        })}${asTable ? '' : legend(ctx)}${AR.Button({
          label: asTable ? 'Grid' : 'Table',
          attrs: { 'data-act': 'tl-table', 'aria-pressed': String(asTable), title: 'Key: t' },
        })}`,
      };
    },
    render(ctx) {
      const dayList = shownDays(ctx);
      const { cells, max } = cellsOf(ctx, dayList);
      // A selected cell goes when its day or its lane is no longer shown.
      if (cell) {
        const [cid, d] = cell.split('|');
        if (!dayList.includes(d) || !lanesOf(ctx).some((c) => c.id === cid)) cell = null;
      }
      if (asTable)
        return html`<div class="ar-timeline-table">${tableOf(ctx, dayList, cells)}</div>`;
      return html`${gridOf(ctx, dayList, cells, max)}${cellInfo(ctx, cells)}`;
    },
    mount(ctx) {
      AR.tooltip.hide();
      const scroll = document.getElementById('timeline-scroll');
      if (!scroll) return;
      wireTips(ctx, scroll);
      watch?.disconnect();
      watch = new ResizeObserver(() => fit(scroll, ctx.selected));
      watch.observe(scroll);
      fit(scroll, ctx.selected);
      // Hovering or focusing a mark lights that rule's marks across the grid, and
      // the CSS fades the rest while no rule is selected.
      const light = (e, on) => {
        const m = e.target instanceof Element ? e.target.closest('.ar-timeline-mark') : null;
        if (!m) return;
        for (const x of scroll.querySelectorAll(
          `.ar-timeline-mark[data-id="${CSS.escape(m.dataset.id)}"]`,
        ))
          x.toggleAttribute('data-lit', on);
      };
      scroll.addEventListener('pointerover', (e) => light(e, true));
      scroll.addEventListener('pointerout', (e) => light(e, false));
      scroll.addEventListener('focusin', (e) => light(e, true));
      scroll.addEventListener('focusout', (e) => light(e, false));
      if (!cell) scroll.scrollLeft = scroll.scrollWidth;
      if (cell && focusCell) {
        const b = document.querySelector(`.ar-timeline-cell[data-cell="${CSS.escape(cell)}"]`);
        if (b instanceof HTMLElement) {
          b.focus();
          b.scrollIntoView({ block: 'nearest', inline: 'nearest' });
        }
      }
      focusCell = false;
      if (reveal) {
        frame(scroll, reveal);
        reveal = null;
      }
    },
    /**
     * Show in timeline, from the rule panel: the grid in Events mode (only it draws the
     * rule's marks) and its marks scrolled into view once the tab renders. The shell
     * widens the range first when it holds none of the rule's events.
     */
    reveal(id, ctx) {
      const r = ctx.allRules.find((x) => x.id === id);
      if (!r) return;
      mode = 'events';
      asTable = false;
      cell = null;
      reveal = id;
    },
    onSelect(id) {
      const scroll = document.getElementById('timeline-scroll');
      if (scroll) fit(scroll, id);
    },
    onClick(e, ctx) {
      const m = e.target.closest('[data-tl-mode]');
      if (m) {
        if (mode !== m.dataset.tlMode) cell = null;
        mode = m.dataset.tlMode;
        ctx.save('ar-timeline-mode', mode);
        ctx.render();
        return true;
      }
      const r = e.target.closest('[data-tl-range]');
      if (r) {
        const p = presetRange(ctx, r.dataset.tlRange);
        ctx.range.set(p.from, p.to);
        return true;
      }
      if (e.target.closest('[data-act="tl-table"]')) {
        asTable = !asTable;
        ctx.render();
        return true;
      }
      const c = e.target.closest('[data-cell]');
      if (c) {
        cell = cell === c.dataset.cell ? null : c.dataset.cell;
        focusCell = true;
        ctx.render();
        if (cell) ctx.announce(c.getAttribute('aria-label') || '');
        return true;
      }
      return false;
    },
    onKey(e, ctx) {
      if (e.key === 't') {
        asTable = !asTable;
        ctx.render();
        return true;
      }
      // Arrow keys move between cells from a cell or from one of its marks.
      const slot = e.target instanceof Element ? e.target.closest('.ar-timeline-slot') : null;
      const b = slot ? slot.querySelector('.ar-timeline-cell') : null;
      if (!(b instanceof HTMLElement)) return false;
      const step = { ArrowRight: [0, 1], ArrowLeft: [0, -1], ArrowDown: [1, 0], ArrowUp: [-1, 0] }[
        e.key
      ];
      if (!step) return false;
      moveTo(Number(b.dataset.li) + step[0], Number(b.dataset.di) + step[1]);
      return true;
    },
  });
})();
