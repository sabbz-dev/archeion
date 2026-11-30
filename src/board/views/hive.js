// The Hive tab (ADR 0008, decisions 8, 10 and 13): one axis per concept, a dot per
// rule from its first event (centre) to its newest (tip), its status by shape and
// colour, and links between rules of different concepts drawn as curves. Related
// and same-ADR-section links start on; shared symbols and code paths start off.
// Hovering a dot or an axis traces its links; the selected rule's links stay
// traced. Clicking a dot, or Enter on the keyboard cursor, opens the rule panel.
// `t` shows the same links as a table. The plot is drawn in mount() at its box's
// size, so one SVG unit is one pixel; nothing outside the SVG changes on hover,
// so the plot never moves under the pointer.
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
  /** The drawn plot, for hover, selection and the keyboard: set by mount(). */
  let drawn = null;
  let observer = null;

  const kindsOf = (ctx) => {
    if (kinds) return kinds;
    const saved = ctx.load(SAVED);
    kinds = new Set(saved === null ? DEFAULT_KINDS : saved.split(',').filter(Boolean));
    return kinds;
  };
  const firstDate = (r) => r.events.reduce((m, e) => (e.date < m ? e.date : m), '9999-12-31');

  /** The visible rules, their axes, and the links across concepts of the kinds turned on. */
  function model(ctx) {
    const visible = ctx.rules;
    const shown = new Set(visible.map((r) => r.id));
    const axes = ctx.concepts.filter((c) => visible.some((r) => r.concept === c.id));
    const conceptOf = (id) => ctx.byId[id].concept;
    const across = ctx.links.filter(
      (l) => shown.has(l.a) && shown.has(l.b) && conceptOf(l.a) !== conceptOf(l.b),
    );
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
    return { visible, axes, links, counts, onAxis };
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
    const dotMax = px('dot') / 2 + px('space-1');
    const dotMin = px('hairline') * 1.5; // literal-ok: a share of the hairline
    for (const c of m.axes) {
      const list = m.onAxis[c.id];
      const dot = Math.max(dotMin, Math.min(dotMax, ((r1 - r0) / list.length) * 0.42)); // literal-ok: a dot's share of its slot
      list.forEach((id, k) => {
        const rad = r0 + ((k + 0.5) / list.length) * (r1 - r0); // literal-ok: the middle of a slot
        pos[id] = { r: rad, a: angle[c.id], xy: polar(rad, angle[c.id]), size: dot, c: c.id, k };
      });
    }
    return { width, height: size, r0, r1, angle, pos, narrow, line, gap };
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

  /** The SVG for model `m` at geometry `g`. */
  function plot(ctx, m, g) {
    const { html } = AR;
    const ch = AR.chart;
    const slot = Object.fromEntries(kindsList(ctx).map((k) => [k.id, k.slot]));
    const axes = m.axes.map((c) => {
      const a = g.angle[c.id];
      const [x0, y0] = ch.polar(g.r0 - g.gap, a);
      const [x1, y1] = ch.polar(g.r1 + g.gap / 2, a);
      const [lx, ly] = ch.polar(g.r1 + g.gap * 1.5, a); // literal-ok: a share of the gap
      const cos = Math.cos(a);
      const sin = Math.sin(a);
      const anchor = cos > 0.25 ? 'start' : cos < -0.25 ? 'end' : 'middle'; // literal-ok: angle thresholds
      const dy = sin > 0.6 ? g.line * 0.7 : sin < -0.6 ? 0 : g.line * 0.3; // literal-ok: angle thresholds and shares of a line
      return html`<g class="ar-hive-axis-g" data-c="${c.id}">
        ${ch.line({ x1: x0, y1: y0, x2: x1, y2: y1, cls: 'ar-hive-axis' })}
        ${ch.line({ x1: x0, y1: y0, x2: x1, y2: y1, cls: 'ar-hive-axis-hit' })}
        ${ch.text({
          x: lx,
          y: ly + dy,
          anchor,
          cls: 'ar-hive-label',
          value: g.narrow
            ? html`${c.prefix}<title>${c.name}</title>`
            : html`${c.name} <tspan class="ar-hive-count">${m.onAxis[c.id].length}</tspan>`,
          attrs: { 'data-c': c.id },
        })}
      </g>`;
    });
    const links = m.links.map((l, k) =>
      ch.path({
        d: curve(g.pos[l.a], g.pos[l.b]),
        slot: slot[l.kind],
        cls: 'ar-hive-link',
        attrs: { 'data-k': k },
      }),
    );
    const dots = m.visible.map((r) => {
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
        >
          <title>${r.id} (${r.status}): ${r.statement}</title>
        </circle>`;
    });
    return ch.svg({
      width: g.width,
      height: g.height,
      label: `Hive plot: ${m.axes.length} concepts as axes, ${m.visible.length} rules as dots, ${m.links.length} links across concepts. Arrow keys move a cursor, Enter opens the rule, t shows a table.`,
      body: html`<g transform="translate(${g.width / 2} ${g.height / 2})">
        <g>${links}</g>
        <g>${axes}</g>
        <g>${dots}</g>
        <circle class="ar-hive-cursor" r="0" hidden></circle>
      </g>`,
    });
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

  /** Put the keyboard cursor's ring on rule `id`, or hide it. */
  function placeCursor(id) {
    if (!drawn) return;
    const ring = drawn.svg.querySelector('.ar-hive-cursor');
    const p = id && drawn.g.pos[id];
    if (!ring) return;
    ring.toggleAttribute('hidden', !p);
    if (!p) return;
    ring.setAttribute('cx', String(p.xy[0]));
    ring.setAttribute('cy', String(p.xy[1]));
    ring.setAttribute('r', String(p.size + AR.chart.px('space-2')));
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
    placeCursor(id);
    trace(ctx, { rule: id });
    const r = ctx.asOf.ruleAt(id) || ctx.byId[id];
    ctx.announce(`${id}, ${r.status}, ${ctx.cName[r.concept]}. ${r.statement}`);
    return true;
  }

  Rules.view({
    id: 'hive',
    label: 'Hive',
    key: '3',
    order: 30, // literal-ok: tab order
    fill: true,
    head(ctx) {
      const { html } = AR;
      const m = model(ctx);
      const on = kindsOf(ctx);
      return {
        sub: `${m.visible.length} rules on ${m.axes.length} concept axes · ${m.links.length} links across concepts`,
        controls: html`<div class="ar-cluster ar-hive-kinds" role="group" aria-label="Link kinds">
            ${kindsList(ctx).map((k) =>
              AR.Chip({
                label: k.label,
                pressed: on.has(k.id),
                count: m.counts[k.id] || 0,
                slot: k.slot,
                attrs: { 'data-hive-kind': k.id, title: `${k.label}: links across concepts` },
              }),
            )}
          </div>
          ${AR.Button({
            label: table ? 'Graph' : 'Table',
            attrs: {
              'data-hive-table': '',
              'aria-pressed': String(table),
              title: 'Show as a table (t)',
            },
          })}`,
      };
    },
    render(ctx) {
      const { html } = AR;
      const m = model(ctx);
      ctx.setOrder(m.axes.flatMap((c) => m.onAxis[c.id]));
      if (table) return html`<div class="ar-hive-table">${linksTable(ctx, m)}</div>`;
      const tooCommon = (ctx.model.tooCommon || []).filter((t) =>
        ctx.LINK_KINDS.some((k) => k.id === t.kind),
      );
      const cap = (ctx.config.links && ctx.config.links.cap) || 12; // literal-ok: the config's default links.cap
      const label = Object.fromEntries(ctx.LINK_KINDS.map((k) => [k.id, k.label]));
      return html`<div
          class="ar-hive-plot"
          id="ar-hive-plot"
          tabindex="0"
          role="application"
          aria-label="Hive plot. Arrow keys move a cursor between rules, Enter opens the rule, t shows a table."
        ></div>
        ${
          tooCommon.length
            ? html`<details class="ar-hive-note">
                <summary>
                  ${tooCommon.length} keys too common to draw (each shared by more than ${cap}
                  rules)
                </summary>
                <p>
                  ${AR.join(
                    tooCommon.map(
                      (t) => html`<code>${t.key}</code> (${label[t.kind]}, ${t.rules})`,
                    ),
                    ', ',
                  )}
                </p>
              </details>`
            : ''
        }`;
    },
    mount(ctx) {
      drawn = null;
      if (observer) observer.disconnect();
      const box = document.getElementById('ar-hive-plot');
      if (!box) return;
      const m = model(ctx);
      let size = '';
      const draw = () => {
        const width = Math.floor(box.clientWidth);
        const height = Math.floor(box.clientHeight);
        if (!width || !height || `${width}x${height}` === size) return;
        size = `${width}x${height}`;
        const g = layout(m, width, height);
        box.innerHTML = String(plot(ctx, m, g));
        const svg = box.querySelector('svg');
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
        };
        if (cursor && !g.pos[cursor]) cursor = null;
        placeCursor(box.contains(document.activeElement) ? cursor : null);
        trace(ctx);
        svg.addEventListener('pointerover', (e) => {
          const d = e.target.closest('.ar-hive-dot');
          if (d) return trace(ctx, { rule: d.dataset.id });
          const a = e.target.closest('.ar-hive-axis-g');
          if (a) trace(ctx, { concept: a.dataset.c });
        });
        svg.addEventListener('pointerleave', () => trace(ctx));
      };
      draw();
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
    },
    onClick(e, ctx) {
      const k = e.target.closest('[data-hive-kind]');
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
      return false;
    },
    onKey(e, ctx) {
      if (e.key === 't') {
        table = !table;
        ctx.render();
        if (!table) document.getElementById('ar-hive-plot')?.focus();
        return true;
      }
      const inPlot = e.target.closest && e.target.closest('#ar-hive-plot');
      if (!inPlot || !drawn) return false;
      if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Enter'].includes(e.key))
        return false;
      return move(ctx, e.key);
    },
  });
})();
