// The Hive tab (ADR 0008, decisions 8, 10 and 13): one axis per concept, a dot per
// rule from its first event (centre) to its newest (tip), its status by shape and
// colour, and links between rules of different concepts drawn as curves. Related
// and same-ADR-section links start on; shared symbols and code paths start off.
// Hovering a dot or an axis traces its links; the selected rule's links stay
// traced. Clicking a dot, or Enter on the keyboard cursor, opens the rule panel.
// `t` shows the same links as a table. The plot is drawn in mount() at its box's
// size, so at zoom 1 (everything fitted) one SVG unit is one pixel; nothing outside
// the SVG changes on hover, so the plot never moves under the pointer. Pan and zoom
// are the design system's (AR.zoom): the world group moves, and the marks keep their
// size (non-scaling strokes, dots sized by CSS from the zoom, labels placed outside
// the world), so zooming in spreads a crowded axis out rather than enlarging it.
(() => {
  /** The link kinds, in the shell's order, each with its chart slot. */
  const kindsList = (ctx) => ctx.LINK_KINDS.map((k, i) => ({ ...k, slot: i + 1 }));
  const DEFAULT_KINDS = ['related', 'section', 'symbol'];
  const SAVED = 'ar-hive-links-2'; // a new key when the defaults change, so an old choice doesn't hide them
  const MARK = {
    active: 'solid',
    decided: 'ring',
    proposed: 'dashed',
    rejected: 'struck',
    withdrawn: 'struck',
    superseded: 'square',
  };

  // What the reader chose: the link kinds, the table, and the keyboard cursor.
  let kinds = null;
  let table = false;
  let cursor = null;
  /** The drawn plot, for hover, selection, the keyboard and the zoom: set by mount(). */
  let drawn = null;
  let observer = null;
  /** The axes the view was fitted to: when a filter changes them, the view fits again. */
  let fittedAxes = null;
  /** The box size and outer radius the view was last drawn at, to carry it over a resize. */
  let frame = null;
  /** A rule to bring into view once a pending redraw (the box changed size) is done. */
  let pendingKeep = null;
  /** Keys too common to draw that the reader asked to see anyway ("kind key"); not saved. */
  const drawKeys = new Set();
  /** Whether the list of keys too common to draw is open, and the box last ticked (to refocus). */
  let noteOpen = false;
  let lastKey = null;
  const keyId = (t) => `${t.kind} ${t.key}`;
  /** A count with thousands grouped, as the page writes counts in prose. */
  const num = (n) => n.toLocaleString('en');

  /**
   * A dot's radius on screen at zoom k (1 is the fitted plot): it grows with the room its axis
   * gives it, up to its normal size at the fit, and past it as the reader zooms in, up to
   * AR.markGrow's cap (3 times, from 9 times the fit), so zoomed far in a dot isn't a speck.
   */
  const dotAt = (g, c, k) =>
    Math.max(g.dotMin, Math.min(g.dotMax * AR.markGrow(k), g.slot[c] * k * 0.42)); // literal-ok: a dot's share of its slot
  /** The pan and zoom, for the whole time the page is open; zoom 1 is the fitted plot. */
  const Z = AR.zoom({
    fit: (w, h) => ({ k: 1, tx: w / 2, ty: h / 2 }),
    read: () => {
      if (!drawn) return 1;
      const slots = Object.values(drawn.g.slot);
      return slots.length ? AR.chart.px('hive-min-gap') / Math.min(...slots) : 1;
    },
    apply: (view) => drawn && place(view),
    // The view is in the drawn frame's pixels: between the box changing size (the panel
    // opening) and the redraw a frame later, the SVG already has the new size, so a zoom or
    // a Centre on rule in that gap must still measure in the frame the redraw maps from.
    box: () => frame && [frame.w, frame.h],
  });

  const kindsOf = (ctx) => {
    if (kinds) return kinds;
    const saved = ctx.load(SAVED);
    kinds = new Set(saved === null ? DEFAULT_KINDS : saved.split(',').filter(Boolean));
    return kinds;
  };
  const firstDate = (r) => r.events.reduce((m, e) => (e.date < m ? e.date : m), '9999-12-31');

  /**
   * The links among the rules in view. `links` are the build's; a key that more than `cap`
   * rules share is left out of them and listed in `tooCommon` with its rules, so it is
   * judged again here on the rules in view (`shown`): under the cap, its links count and
   * draw like any other; over it, it goes in `common` with its count in view and `pairs`
   * (the links it would add), and its links are added only when `asked` has it ("kind
   * key"), marked `asked`. A key over the cap whose rules in view are all in one concept
   * is skipped: the Hive draws nothing for it. Returns `across` (links between concepts)
   * and `inside` (per kind, how many links in view stay inside one concept). Pure, for
   * the tests.
   */
  function linksInView({ links, tooCommon, kinds, shown, conceptOf, cap, asked }) {
    const across = [];
    const inside = {};
    const within = (kind) => {
      inside[kind] = (inside[kind] || 0) + 1;
    };
    for (const l of links)
      if (shown.has(l.a) && shown.has(l.b))
        conceptOf(l.a) === conceptOf(l.b) ? within(l.kind) : across.push(l);
    const known = new Set(links.map((l) => `${l.kind} ${l.a} ${l.b}`));
    const common = [];
    for (const t of tooCommon) {
      if (!kinds.includes(t.kind)) continue;
      const ids = (t.ids || []).filter((id) => shown.has(id)).sort();
      const over = ids.length > cap;
      if (over && new Set(ids.map(conceptOf)).size < 2) continue;
      const on = asked.has(keyId(t));
      const add = [];
      for (let i = 0; i < ids.length; i++)
        for (let j = i + 1; j < ids.length; j++) {
          const [a, b] = [ids[i], ids[j]];
          const id = `${t.kind} ${a} ${b}`;
          if (known.has(id)) continue;
          known.add(id);
          if (conceptOf(a) !== conceptOf(b))
            add.push({ a, b, kind: t.kind, weight: 0, keys: [t.key], asked: on });
          else if (!over) within(t.kind);
        }
      if (over) common.push({ ...t, inView: ids.length, pairs: add.length, asked: on });
      if (!over || on) across.push(...add);
    }
    common.sort((x, y) => y.inView - x.inView || x.key.localeCompare(y.key));
    return { across, common, inside };
  }

  /**
   * The visible rules, their axes, and the links across concepts of the kinds turned on,
   * ticked too-common keys included (linksInView). Each kind's count is its links across
   * concepts in view, the ticked keys' too, whether the kind is on or off.
   */
  function model(ctx) {
    const visible = ctx.rules;
    const shown = new Set(visible.map((r) => r.id));
    const axes = ctx.concepts.filter((c) => visible.some((r) => r.concept === c.id));
    const cap = (ctx.config.links && ctx.config.links.cap) || 12; // literal-ok: the config's default links.cap
    const { across, common, inside } = linksInView({
      links: ctx.links,
      tooCommon: ctx.model.tooCommon || [],
      kinds: ctx.LINK_KINDS.map((k) => k.id),
      shown,
      conceptOf: (id) => ctx.byId[id].concept,
      cap,
      asked: drawKeys,
    });
    const on = kindsOf(ctx);
    const links = across.filter((l) => on.has(l.kind));
    const counts = {};
    for (const l of across) counts[l.kind] = (counts[l.kind] || 0) + 1;
    const onAxis = {};
    for (const c of axes)
      onAxis[c.id] = visible
        .filter((r) => r.concept === c.id)
        .sort((a, b) => firstDate(a).localeCompare(firstDate(b)) || a.id.localeCompare(b.id))
        .map((r) => r.id);
    return { visible, axes, links, counts, inside, onAxis, common, cap, on };
  }

  /** Geometry for a box `width` by `height`: each axis's angle, each dot's place and size. */
  function layout(m, width, height) {
    const { px, polar } = AR.chart;
    const size = Math.max(px('space-10'), Math.min(width, height, px('plot-max')));
    const narrow = width < 2 * px('col-min');
    const text = px('text-xs');
    const line = text * 1.4; // literal-ok: a line's height as a share of its font size
    const gap = px('space-5');
    const longest = Math.max(...m.axes.map((c) => (narrow ? c.prefix : `${c.name} 000`).length), 1);
    const labelW = longest * text * 0.62; // literal-ok: a glyph's mean width as a share of the font size
    const r1 = Math.max(
      px('space-10'),
      Math.min(size / 2 - 2 * line - gap, width / 2 - labelW - gap),
    );
    const r0 = r1 * 0.16; // literal-ok: the empty centre, a share of the radius
    const angle = {};
    m.axes.forEach((c, i) => (angle[c.id] = -Math.PI / 2 + (2 * Math.PI * i) / m.axes.length));
    const pos = {};
    const slot = {};
    const dotMax = px('dot') / 2 + px('space-1');
    const dotMin = px('hairline') * 1.5; // literal-ok: a share of the hairline
    for (const c of m.axes) {
      const list = m.onAxis[c.id];
      slot[c.id] = (r1 - r0) / list.length;
      const dot = Math.max(dotMin, Math.min(dotMax, slot[c.id] * 0.42)); // literal-ok: a dot's share of its slot
      list.forEach((id, k) => {
        const rad = r0 + ((k + 0.5) / list.length) * (r1 - r0); // literal-ok: the middle of a slot
        pos[id] = { r: rad, a: angle[c.id], xy: polar(rad, angle[c.id]), size: dot, c: c.id, k };
      });
    }
    return { width, height, r0, r1, angle, pos, slot, dotMin, dotMax, narrow, line, gap };
  }

  /** A curve from p to q that bends around the centre. */
  function curve(p, q) {
    const { polar } = AR.chart;
    let d = q.a - p.a;
    while (d > Math.PI) d -= 2 * Math.PI;
    while (d < -Math.PI) d += 2 * Math.PI;
    const c1 = polar(p.r, p.a + d / 3); // literal-ok: curve tension, a share of the angle
    const c2 = polar(q.r, q.a - d / 3); // literal-ok: curve tension, a share of the angle
    return `M${p.xy[0]},${p.xy[1]}C${c1[0]},${c1[1]} ${c2[0]},${c2[1]} ${q.xy[0]},${q.xy[1]}`;
  }

  /** Where an axis's label goes: past its end, in screen px from the world's centre at zoom 1. */
  function labelPlace(g, a) {
    const cos = Math.cos(a);
    const sin = Math.sin(a);
    const anchor = cos > 0.25 ? 'start' : cos < -0.25 ? 'end' : 'middle'; // literal-ok: angle thresholds
    const dy = sin > 0.6 ? g.line * 0.7 : sin < -0.6 ? 0 : g.line * 0.3; // literal-ok: angle thresholds and shares of a line
    return { anchor, dy };
  }

  /**
   * The SVG for model `m` at geometry `g`, in a box `w` by `h`: the world (links, axes,
   * dots and the cursor), which the zoom moves, and the axis labels over it, which it
   * places. Dots sit in one group per axis, which carries their radius on screen.
   */
  function plot(ctx, m, g, w, h) {
    const { html } = AR;
    const ch = AR.chart;
    const slot = Object.fromEntries(kindsList(ctx).map((k) => [k.id, k.slot]));
    const axes = m.axes.map((c) => {
      const a = g.angle[c.id];
      const [x0, y0] = ch.polar(g.r0 - g.gap, a);
      const [x1, y1] = ch.polar(g.r1 + g.gap / 2, a);
      return html`<g class="ar-hive-axis-g" data-c="${c.id}">
        ${ch.line({ x1: x0, y1: y0, x2: x1, y2: y1, cls: 'ar-hive-axis' })}
        ${ch.line({ x1: x0, y1: y0, x2: x1, y2: y1, cls: 'ar-hive-axis-hit' })}
      </g>`;
    });
    const labels = m.axes.map((c) => {
      const { anchor } = labelPlace(g, g.angle[c.id]);
      return ch.text({
        x: 0,
        y: 0,
        anchor,
        cls: 'ar-hive-label',
        value: g.narrow
          ? html`${c.prefix}`
          : html`${c.name} <tspan class="ar-hive-count">${m.onAxis[c.id].length}</tspan>`,
        attrs: { 'data-c': c.id },
      });
    });
    const links = m.links.map((l, k) =>
      ch.path({
        d: curve(g.pos[l.a], g.pos[l.b]),
        slot: slot[l.kind],
        cls: 'ar-hive-link',
        attrs: { 'data-k': k },
      }),
    );
    const dot = (r) => {
      const p = g.pos[r.id];
      const changed = ctx.range.changed(r.id)
        ? ch.circle({
            cx: p.xy[0],
            cy: p.xy[1],
            r: p.size + AR.chart.px('space-1'),
            cls: 'ar-hive-changed',
          })
        : '';
      return html`${changed}<circle
          class="ar-hive-dot"
          cx="${p.xy[0]}"
          cy="${p.xy[1]}"
          r="${p.size}"
          ${AR.attrs({ 'data-id': r.id, 'data-mark': MARK[r.status] || 'ring' })}
        ></circle>`;
    };
    const dots = m.axes.map(
      (c) =>
        html`<g class="ar-hive-dots" data-c="${c.id}">
          ${m.onAxis[c.id].map((id) => dot(ctx.byId[id]))}
        </g>`,
    );
    return ch.svg({
      width: w,
      height: h,
      label: `Hive plot: ${m.axes.length} concepts as axes, ${m.visible.length} rules as dots, ${m.links.length} links across concepts. Arrow keys move a cursor, Enter opens the rule, plus and minus zoom, 0 fits, t shows a table.`,
      body: html`<g class="ar-hive-world">
          <g>${links}</g>
          <g>${axes}</g>
          ${dots}
          <circle class="ar-hive-cursor" r="0" hidden></circle>
        </g>
        <g class="ar-hive-labels">${labels}</g>`,
    });
  }

  /**
   * Writes view { k, tx, ty } to the drawn plot: the world's transform, the zoom and each
   * axis's dot radius for CSS, the cursor's radius, and each label just past its axis's end.
   */
  function place(view) {
    const { svg, g, m, axisDots, labels, ring } = drawn;
    const { k, tx, ty } = view;
    const n = (v) => v.toFixed(2);
    svg
      .querySelector('.ar-hive-world')
      .setAttribute('transform', `translate(${n(tx)} ${n(ty)}) scale(${k.toFixed(4)})`); // literal-ok: decimal places
    svg.style.setProperty('--ar-hive-k', k.toFixed(4)); // literal-ok: decimal places
    drawn.r = {};
    for (const c of m.axes) {
      drawn.r[c.id] = dotAt(g, c.id, k);
      axisDots.get(c.id)?.style.setProperty('--ar-hive-r', `${n(drawn.r[c.id])}px`);
    }
    if (cursor && g.pos[cursor])
      ring.style.setProperty('--ar-hive-r', `${n(drawn.r[g.pos[cursor].c])}px`);
    for (const t of labels) {
      const a = g.angle[t.dataset.c];
      const { dy } = labelPlace(g, a);
      const [ex, ey] = AR.chart.polar(g.r1 + g.gap / 2, a);
      const [ox, oy] = AR.chart.polar(g.gap, a);
      t.setAttribute('x', n(ex * k + tx + ox));
      t.setAttribute('y', n(ey * k + ty + oy + dy));
    }
  }

  /** The same links as a table: the selected rule's, or the counts between concepts. */
  function linksTable(ctx, m) {
    const { html, md } = AR;
    const name = Object.fromEntries(kindsList(ctx).map((k) => [k.id, k.label]));
    const sel = ctx.selected;
    if (sel && m.onAxis[ctx.byId[sel].concept]?.includes(sel)) {
      const rows = m.links
        .filter((l) => l.a === sel || l.b === sel)
        .map((l) => {
          const other = l.a === sel ? l.b : l.a;
          const r = ctx.asOf.ruleAt(other) || ctx.byId[other];
          return {
            id: other,
            rule: html`<code>${other}</code>`,
            concept: ctx.cName[r.concept],
            kind: name[l.kind],
            statement: md(r.statement),
          };
        });
      return AR.Table({
        caption: html`Links of <code>${sel}</code> to other concepts: ${rows.length}`,
        columns: [
          { key: 'rule', label: 'Rule' },
          { key: 'concept', label: 'Concept' },
          { key: 'kind', label: 'Through' },
          { key: 'statement', label: 'Statement' },
        ],
        rows,
        rowAttrs: (r) => ({ 'data-id': r.id, class: 'ar-hive-row', 'aria-current': 'false' }),
      });
    }
    const pair = {};
    for (const l of m.links) {
      const a = ctx.byId[l.a].concept;
      const b = ctx.byId[l.b].concept;
      const k = a < b ? `${a}|${b}` : `${b}|${a}`;
      pair[k] = (pair[k] || 0) + 1;
    }
    const rows = Object.entries(pair)
      .sort((x, y) => y[1] - x[1])
      .map(([k, n]) => {
        const [a, b] = k.split('|');
        return { a: ctx.cName[a], b: ctx.cName[b], n };
      });
    return AR.Table({
      caption: 'Links between concepts. Select a rule to list its own links.',
      columns: [
        { key: 'a', label: 'Concept' },
        { key: 'b', label: 'Concept' },
        { key: 'n', label: 'Links', align: 'end' },
      ],
      rows,
    });
  }

  /** Mark the links of a rule or a concept as traced; with nothing given, the selected rule's. */
  function trace(ctx, what) {
    if (!drawn) return;
    const { svg, m, adj, paths, dots, labels } = drawn;
    svg.querySelectorAll('[data-hot]').forEach((el) => el.removeAttribute('data-hot'));
    svg.querySelectorAll('[data-sel]').forEach((el) => el.removeAttribute('data-sel'));
    if (ctx.selected) dots.get(ctx.selected)?.setAttribute('data-sel', '');
    const hot = (el) => el && el.setAttribute('data-hot', '');
    const target = what || (ctx.selected && dots.has(ctx.selected) ? { rule: ctx.selected } : null);
    svg.toggleAttribute('data-focus', !!target);
    if (!target) return;
    if (target.rule) {
      const r = ctx.byId[target.rule];
      hot(dots.get(target.rule));
      for (const { other, k } of adj.get(target.rule) || []) {
        hot(paths[k]);
        hot(dots.get(other));
      }
      labels.forEach((t) => t.dataset.c === r.concept && hot(t));
    } else {
      m.links.forEach((l, k) => {
        const ca = ctx.byId[l.a].concept;
        const cb = ctx.byId[l.b].concept;
        if (ca !== target.concept && cb !== target.concept) return;
        hot(paths[k]);
        hot(dots.get(l.a));
        hot(dots.get(l.b));
      });
      labels.forEach((t) => t.dataset.c === target.concept && hot(t));
    }
  }

  /** A rule's tooltip on the Hive: AR.RuleTip, with its links drawn across concepts. */
  function ruleTip(ctx, id) {
    const r = ctx.byId[id];
    if (!r) return null;
    const now = ctx.asOf.ruleAt(id) || r;
    return AR.RuleTip({
      id,
      status: now.status,
      concept: ctx.cName[r.concept] || r.concept,
      statement: now.statement,
      links: (drawn?.adj.get(id) || []).length,
    });
  }
  /** What the pointer or the focus is on, for the shared tooltip: a dot or an axis's name. */
  function tipFor(ctx, target) {
    if (!drawn || drawn.svg.hasAttribute('data-dragging')) return null;
    const dot = target.closest('.ar-hive-dot');
    if (dot) return { el: dot, content: ruleTip(ctx, dot.dataset.id) };
    const label = target.closest('.ar-hive-label');
    const c = label && ctx.concepts.find((x) => x.id === label.dataset.c);
    return c
      ? {
          el: label,
          content: AR.Tip({
            head: c.name,
            meta: `${drawn.m.onAxis[c.id].length} rule${drawn.m.onAxis[c.id].length === 1 ? '' : 's'}`,
          }),
        }
      : null;
  }

  /**
   * Put the keyboard cursor's ring on rule `id`, or hide it. `tip`: the cursor moved, so
   * its tooltip shows (a redraw keeps the ring without bringing the tooltip back).
   */
  function placeCursor(id, tip = false) {
    if (!drawn) return;
    const ring = drawn.svg.querySelector('.ar-hive-cursor');
    const p = id && drawn.g.pos[id];
    if (!ring) return;
    ring.toggleAttribute('hidden', !p);
    if (!p) {
      if (AR.tooltip.described && drawn.svg.contains(AR.tooltip.described)) AR.tooltip.hide();
      return;
    }
    if (tip && drawn.ctx) AR.tooltip.pin(drawn.dots.get(id), ruleTip(drawn.ctx, id));
    ring.setAttribute('cx', String(p.xy[0]));
    ring.setAttribute('cy', String(p.xy[1]));
    ring.setAttribute('r', String(p.size + AR.chart.px('space-2')));
    if (drawn.r) ring.style.setProperty('--ar-hive-r', `${drawn.r[p.c].toFixed(2)}px`);
  }

  /**
   * Pans the plot so rule `id`'s dot is in view, if it is near or past an edge. When the
   * box has just changed size (the panel opened or closed), the plot is about to be redrawn
   * for it, so this waits for that.
   */
  function keepInView(id) {
    const p = drawn && drawn.g.pos[id];
    if (!p) return;
    const box = drawn.svg.parentElement;
    if (
      !frame ||
      Math.floor(box.clientWidth) !== frame.w ||
      Math.floor(box.clientHeight) !== frame.h
    )
      pendingKeep = id;
    else Z.keep(p.xy[0], p.xy[1]);
  }
  /** Shows the centre button only while a rule on the plot is selected. */
  function centreButton(ctx) {
    document
      .querySelector('.ar-hive-wrap [data-zoom="centre"]')
      ?.toggleAttribute('hidden', !(ctx.selected && drawn && drawn.g.pos[ctx.selected]));
  }

  /** The keyboard path: Up and Down along an axis, Left and Right to the next axis, Enter opens. */
  function move(ctx, key) {
    const { m, g } = drawn;
    if (!m.axes.length) return false;
    // The first key puts the cursor on the selected rule, or the first rule, without moving it.
    const placed = !!(cursor && g.pos[cursor]);
    let id = placed
      ? cursor
      : ctx.selected && g.pos[ctx.selected]
        ? ctx.selected
        : m.onAxis[m.axes[0].id][0];
    if (key === 'Enter') {
      ctx.select(id);
      return true;
    }
    if (placed) {
      const p = g.pos[id];
      const list = m.onAxis[p.c];
      if (key === 'ArrowUp') id = list[Math.min(list.length - 1, p.k + 1)];
      if (key === 'ArrowDown') id = list[Math.max(0, p.k - 1)];
      if (key === 'ArrowLeft' || key === 'ArrowRight') {
        const ai = m.axes.findIndex((c) => c.id === p.c);
        const step = key === 'ArrowRight' ? 1 : m.axes.length - 1;
        const next = m.onAxis[m.axes[(ai + step) % m.axes.length].id];
        const share = p.k / Math.max(1, list.length - 1);
        id = next[Math.min(next.length - 1, Math.round(share * (next.length - 1)))];
      }
    }
    cursor = id;
    // Pan first, so the tooltip opens where the dot ends up.
    keepInView(id);
    placeCursor(id, true);
    trace(ctx, { rule: id });
    const r = ctx.asOf.ruleAt(id) || ctx.byId[id];
    ctx.announce(`${id}, ${r.status}, ${ctx.cName[r.concept]}. ${r.statement}`);
    return true;
  }

  Rules.view({
    id: 'hive',
    label: 'Hive',
    key: '4',
    order: 40, // literal-ok: tab order
    group: 'links',
    fill: true,
    linksInView,
    head(ctx) {
      const { html } = AR;
      const m = model(ctx);
      const on = kindsOf(ctx);
      return {
        sub: `${m.visible.length} rules on ${m.axes.length} concept axes · ${m.links.length} links across concepts`,
        controls: html`<div class="ar-cluster ar-hive-kinds" role="group" aria-label="Link kinds">
            ${kindsList(ctx).map((k) => {
              const n = m.counts[k.id] || 0;
              // A kind whose only links across concepts are keys too common to draw stays
              // usable, so a key can be ticked; with none at all, it can't be turned on.
              const keys = m.common.some((t) => t.kind === k.id);
              const name = `${k.label[0].toLowerCase()}${k.label.slice(1)}`;
              return AR.Chip({
                label: k.label,
                pressed: on.has(k.id) && (n > 0 || keys),
                count: m.counts[k.id] || 0,
                slot: k.slot,
                attrs: {
                  'data-hive-kind': k.id,
                  // With nothing to draw across concepts, the chip stays, with its 0, but can't
                  // be turned on; its tooltip says where that kind's links are.
                  'aria-disabled': n > 0 || keys ? null : 'true',
                  'data-tip':
                    n > 0
                      ? `${k.label}: links across concepts`
                      : keys
                        ? `No ${name} links across concepts in view but the keys too common to draw; tick one below`
                        : `No ${name} links across concepts in view (${num(m.inside[k.id] || 0)} inside concepts)`,
                },
              });
            })}
          </div>
          ${AR.Button({
            label: table ? 'Graph' : 'Table',
            attrs: {
              'data-hive-table': '',
              'aria-pressed': String(table),
              'data-tip': 'Show as a table (t)',
            },
          })}`,
      };
    },
    render(ctx) {
      const { html } = AR;
      const m = model(ctx);
      ctx.setOrder(m.axes.flatMap((c) => m.onAxis[c.id]));
      if (table) return html`<div class="ar-hive-table">${linksTable(ctx, m)}</div>`;
      const label = Object.fromEntries(ctx.LINK_KINDS.map((k) => [k.id, k.label]));
      const slot = Object.fromEntries(kindsList(ctx).map((k) => [k.id, k.slot]));
      return html`<div class="ar-hive-wrap">
          ${AR.ZoomControls({ label: 'Hive zoom', centre: !!(ctx.selected && m.onAxis[ctx.byId[ctx.selected]?.concept]?.includes(ctx.selected)) })}
          <div
            class="ar-hive-plot"
            id="ar-hive-plot"
            tabindex="0"
            role="application"
            aria-label="Hive plot. Arrow keys move a cursor between rules, Enter opens the rule, plus and minus zoom, 0 fits, t shows a table."
          ></div>
        </div>
        ${
          m.common.length
            ? html`<details class="ar-hive-note" ${AR.attrs({ open: noteOpen })}>
                <summary data-hive-note>
                  ${m.common.length} ${m.common.length === 1 ? 'key' : 'keys'} too common to draw
                  (each shared by more than ${m.cap} rules in view); tick one to draw its links
                </summary>
                <ul class="ar-hive-keys">
                  ${m.common.map(
                    (t) =>
                      html`<li>
                        ${AR.Check({
                          checked: t.asked,
                          label: html`<span
                              class="ar-legend-swatch"
                              ${AR.attrs({ 'data-slot': slot[t.kind] })}
                            ></span
                            ><code>${t.key}</code>
                            <span class="ar-hive-key-meta"
                              >${label[t.kind]}, ${num(t.inView)} rules, ${num(t.pairs)}
                              ${t.pairs === 1 ? 'link' : 'links'}</span
                            >`,
                          // A ticked key draws with its kind, so it waits while the kind is off.
                          disabled: !m.on.has(t.kind),
                          title: m.on.has(t.kind)
                            ? null
                            : `Turn on ${label[t.kind]} to draw this key's links`,
                          attrs: { 'data-hive-key': keyId(t) },
                        })}
                      </li>`,
                  )}
                </ul>
              </details>`
            : ''
        }`;
    },
    mount(ctx) {
      if (lastKey) {
        document.querySelector(`input[data-hive-key="${CSS.escape(lastKey)}"]`)?.focus();
        lastKey = null;
      }
      drawn = null;
      if (observer) observer.disconnect();
      const box = document.getElementById('ar-hive-plot');
      if (!box) return;
      const m = model(ctx);
      const axesKey = m.axes.map((c) => c.id).join();
      if (axesKey !== fittedAxes) {
        fittedAxes = axesKey;
        if (Z.view) Z.set({ ...Z.view, user: false });
      }
      let size = '';
      const draw = () => {
        const width = Math.floor(box.clientWidth);
        const height = Math.floor(box.clientHeight);
        if (!width || !height || `${width}x${height}` === size) return;
        size = `${width}x${height}`;
        const padX = AR.chart.px('space-6');
        const padY = AR.chart.px('space-4');
        const g = layout(m, Math.max(1, width - 2 * padX), Math.max(1, height - 2 * padY));
        box.innerHTML = String(plot(ctx, m, g, width, height));
        const svg = box.querySelector('svg');
        // No viewBox: one SVG unit stays one pixel at any box size, so the view's numbers
        // always mean the same thing.
        svg.removeAttribute('viewBox');
        const adj = new Map();
        m.links.forEach((l, k) => {
          for (const [x, y] of [
            [l.a, l.b],
            [l.b, l.a],
          ]) {
            if (!adj.has(x)) adj.set(x, []);
            adj.get(x).push({ other: y, k });
          }
        });
        drawn = {
          svg,
          m,
          g,
          adj,
          paths: svg.querySelectorAll('.ar-hive-link'),
          dots: new Map([...svg.querySelectorAll('.ar-hive-dot')].map((d) => [d.dataset.id, d])),
          labels: svg.querySelectorAll('.ar-hive-label'),
          axisDots: new Map(
            [...svg.querySelectorAll('.ar-hive-dots')].map((d) => [d.dataset.c, d]),
          ),
          ring: svg.querySelector('.ar-hive-cursor'),
          ctx,
        };
        Z.attach(svg);
        AR.hits(svg, '.ar-hive-dot', '.ar-hive-world');
        const v = Z.view;
        const was = frame;
        // The new frame first: the view is measured in it from here on (Z's `box`).
        frame = { w: width, h: height, r1: g.r1 };
        if (!v || !v.user || !was) Z.reset();
        else {
          // A new size scales the plot: keep the zoom, and the offset from the centre in proportion.
          const f = g.r1 / was.r1;
          Z.set({
            ...v,
            tx: width / 2 + (v.tx - was.w / 2) * f,
            ty: height / 2 + (v.ty - was.h / 2) * f,
          });
        }
        if (pendingKeep) {
          const id = pendingKeep;
          pendingKeep = null;
          keepInView(id);
        }
        if (cursor && !g.pos[cursor]) cursor = null;
        placeCursor(box.contains(document.activeElement) ? cursor : null);
        trace(ctx);
        centreButton(ctx);
        svg.addEventListener('pointerover', (e) => {
          if (svg.hasAttribute('data-dragging')) return;
          const d = e.target.closest('.ar-hive-dot');
          if (d) return trace(ctx, { rule: d.dataset.id });
          const a = e.target.closest('.ar-hive-axis-g, .ar-hive-label');
          // Off a dot or an axis, the trace goes back to the selection.
          trace(ctx, a ? { concept: a.dataset.c } : undefined);
        });
        svg.addEventListener('pointerleave', () => trace(ctx));
      };
      draw();
      AR.tooltip.wire(box, (t) => tipFor(ctx, t));
      box.addEventListener('blur', () => placeCursor(null));
      box.addEventListener('focus', () => cursor && placeCursor(cursor));
      if (typeof ResizeObserver === 'function') {
        observer = new ResizeObserver(draw);
        observer.observe(box);
      }
    },
    onSelect(id, ctx) {
      if (table) return ctx.render();
      trace(ctx);
      centreButton(ctx);
      if (id) keepInView(id);
    },
    onClick(e, ctx) {
      if (e.target.closest('[data-hive-note]')) {
        noteOpen = !e.target.closest('details').open;
        return true;
      }
      const box = e.target.closest('input[data-hive-key]');
      if (box) {
        box.checked ? drawKeys.add(box.dataset.hiveKey) : drawKeys.delete(box.dataset.hiveKey);
        noteOpen = true;
        lastKey = box.dataset.hiveKey;
        ctx.render();
        return true;
      }
      if (e.target.closest('.ar-hive-keys')) return true;
      const k = e.target.closest('[data-hive-kind]');
      if (k && k.getAttribute('aria-disabled') === 'true') return true;
      if (k) {
        const on = kindsOf(ctx);
        const id = k.dataset.hiveKind;
        on.has(id) ? on.delete(id) : on.add(id);
        ctx.save(SAVED, [...on].join(','));
        ctx.render();
        return true;
      }
      if (e.target.closest('[data-hive-table]')) {
        table = !table;
        ctx.render();
        return true;
      }
      if (
        drawn &&
        AR.zoomPress(e, Z, () => {
          const p = ctx.selected && drawn.g.pos[ctx.selected];
          if (p) Z.centre(p.xy[0], p.xy[1]);
        })
      )
        return true;
      return false;
    },
    onKey(e, ctx) {
      if (e.key === 't') {
        table = !table;
        ctx.render();
        if (!table) document.getElementById('ar-hive-plot')?.focus();
        return true;
      }
      if (!table && drawn && AR.zoomKey(e, Z)) return true;
      const inPlot = e.target.closest && e.target.closest('#ar-hive-plot');
      if (!inPlot || !drawn) return false;
      if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Enter'].includes(e.key))
        return false;
      return move(ctx, e.key);
    },
  });
})();
