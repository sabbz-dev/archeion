// The Sources tab (ADR 0008, Q29): three views of the whole registry, switched in
// the column's heading. Keywords: the keyword map, keywords that tag the same
// rules placed close together. ADRs: which ADRs feed which concepts (a Sankey).
// Code: which files hold the most rules (a treemap). Each follows the filters,
// the search and As of, has a keyboard path (arrow keys between the chart's
// marks, Enter picks one) and a table (`t`). Picking a mark lists its rules under
// the chart; a rule opens in the shared panel. The flows, paths and keyword
// layout come from the model built with the page; this file only lays them out.
(() => {
  const C = AR.chart;
  const { html, md, attrs } = AR;
  const SAVED = 'ar-sources';
  const MODES = [
    { id: 'keywords', label: 'Keywords', title: 'Which keywords cut across which concepts' },
    { id: 'adrs', label: 'ADRs', title: 'Which ADRs feed which concepts' },
    { id: 'code', label: 'Code', title: 'Which files hold the most rules' },
  ];
  const ARROWS = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'];
  /**
   * The view's own state: the sub-view, table or chart, what a click or Enter
   * picked ({ kind: 'flow' | 'node' | 'path', ... }), the keyword shown in the
   * keyword map's side list, the keyboard cursor (a mark's key), and the marks the
   * cursor can move between ({ key, x, y }), from the last render.
   */
  const local = {
    mode: null,
    table: false,
    pick: null,
    kw: null,
    cursor: null,
    points: [],
    refocus: false,
    /** The data the chart was last drawn from, for its marks' tooltips. */
    data: null,
  };
  /** The chart's width in CSS pixels, so the SVG draws at 1:1 and text keeps its token size. */
  let width = C.px('sources-start-width');
  let observer = null;

  const modeOf = (ctx) => {
    if (!local.mode) {
      const saved = ctx.load(SAVED);
      local.mode = MODES.some((m) => m.id === saved) ? saved : 'keywords';
    }
    return local.mode;
  };
  const narrow = () => width < C.px('sources-narrow');
  const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
  /** Cut a label to about the characters that fit in `px` at the chart label size, or '' when none do. */
  const fit = (label, px) => {
    const max = Math.floor((px - C.px('sources-label-pad')) / C.px('sources-glyph'));
    if (max < 3) return ''; // literal-ok: too few characters to be worth showing
    return label.length <= max ? label : label.slice(0, max - 1) + '…';
  };
  /** A rule as it stood on the As of day, falling back to today's. */
  const ruleNow = (ctx, id) => ctx.asOf.ruleAt(id) || ctx.byId[id];
  /** The ids every sub-view counts: the rules that pass the filters, the search and As of. */
  const shownIds = (ctx) => new Set(ctx.rules.map((r) => r.id));

  /**
   * The mark nearest the cursor in an arrow's direction: the closest along the
   * arrow, with distance off its line counting double. Stays put at an edge.
   */
  function nearest(points, from, key) {
    const here = points.find((p) => p.key === from);
    if (!here) return points.length ? points[0].key : null;
    const [ax, ay] = {
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0],
      ArrowUp: [0, -1],
      ArrowDown: [0, 1],
    }[key];
    let best = from;
    let bestScore = Infinity;
    for (const p of points) {
      if (p.key === from) continue;
      const dx = p.x - here.x;
      const dy = p.y - here.y;
      const along = dx * ax + dy * ay;
      if (along <= 0) continue;
      const score = along + 2 * Math.abs(dx * ay - dy * ax);
      if (score < bestScore) {
        bestScore = score;
        best = p.key;
      }
    }
    return best;
  }

  /** The rules behind a pick, as buttons that open the panel. Sets j and k's order. */
  function ruleList(ctx, ids, title, extra) {
    const rules = ids.map((id) => ruleNow(ctx, id)).filter(Boolean);
    ctx.setOrder(rules.map((r) => r.id));
    return html`<section class="ar-src-picked" aria-live="polite">
      <h2 class="ar-src-picked-title">${title} · ${plural(rules.length, 'rule')}</h2>
      ${extra || ''}
      <div class="ar-src-list">
        ${rules.map(
          (r) =>
            html`<button type="button" class="ar-src-rule" data-id="${r.id}" aria-current="false">
              ${ctx.statusMark(r.status)}
              <span class="ar-src-rule-id">${r.id}</span>
              <span class="ar-src-rule-text">${md(r.statement)}</span>
            </button>`,
        )}
      </div>
    </section>`;
  }

  /** An SVG that draws at its own size (1:1, so text keeps its token size) and only shrinks to fit. */
  const svgAt = ({ width: w, height: h, label, body, attrs: a }) =>
    C.svg({
      width: w,
      height: h,
      label,
      body,
      attrs: { width: Math.round(w), height: Math.round(h), ...a },
    });

  /** The focusable box a chart sits in, with its keyboard instructions. */
  const plot = (label, body) =>
    html`<div
      class="ar-src-plot"
      id="ar-src-plot"
      tabindex="0"
      role="application"
      aria-label="${label}. Arrow keys move between its marks, Enter picks one, t shows a table."
    >
      ${body}
    </div>`;

  // --- Keywords: the keyword map ------------------------------------------------

  /** Which keywords tag which shown rules (the keyword filter left out), and their colours. */
  function keywordData(ctx) {
    const g = ctx.model.keywordGraph || { width: 0, height: 0, nodes: [], edges: [] };
    const ids = new Set(
      ctx.rulesUnfiltered.filter((r) => ctx.matches(r, { ignoreKeyword: true })).map((r) => r.id),
    );
    const byKw = ctx.model.keywordRules || {};
    const rulesOf = (k) => (byKw[k] || []).filter((id) => ids.has(id));
    const conceptOf = (id) => (ctx.byId[id] ? ctx.byId[id].concept : null);
    const tally = (list) => {
      const n = new Map();
      for (const id of list) n.set(conceptOf(id), (n.get(conceptOf(id)) || 0) + 1);
      return n;
    };
    const total = new Map();
    for (const nd of g.nodes)
      for (const [c, n] of tally(rulesOf(nd.id))) total.set(c, (total.get(c) || 0) + n);
    const slots = C.slots(
      ctx.concepts
        .filter((c) => total.has(c.id))
        .map((c) => ({ key: c.id, label: c.name, count: total.get(c.id) })),
    );
    /** The concept a keyword tags most, by shown rules. */
    const dominant = (k) =>
      [...tally(rulesOf(k))].sort(
        (a, b) => b[1] - a[1] || String(a[0]).localeCompare(b[0]),
      )[0]?.[0];
    const ties = new Map();
    for (const e of g.edges) {
      if (!ties.has(e.a)) ties.set(e.a, []);
      if (!ties.has(e.b)) ties.set(e.b, []);
      ties.get(e.a).push({ id: e.b, edge: e });
      ties.get(e.b).push({ id: e.a, edge: e });
    }
    for (const list of ties.values()) list.sort((p, q) => q.edge.weight - p.edge.weight);
    const concepts = (k) => tally(rulesOf(k)).size;
    return { g, rulesOf, slots, dominant, ties, concepts };
  }

  const strength = (w) => (w >= 0.5 ? 3 : w >= 0.25 ? 2 : 1); // literal-ok: a tie's weight to its line step

  /** The side list for the keyword picked on the map: its definition, ties and rules. */
  function keywordPicked(ctx, d) {
    const k = ctx.keywords.find((x) => x.id === local.kw);
    if (!k) return '';
    const ids = d.rulesOf(k.id);
    const near = (d.ties.get(k.id) || []).slice(0, 6); // literal-ok: a list length
    const filtered = ctx.state.keyword === k.id;
    const extra = html`<p class="ar-src-def">${k.definition}</p>
      ${
        k.aliases && k.aliases.length
          ? html`<p class="ar-src-muted">
              Also:
              ${AR.join(
                k.aliases.map((a) => html`<code>${a}</code>`),
                ', ',
              )}
            </p>`
          : ''
      }
      <div class="ar-cluster ar-src-actions">
        ${AR.Button({
          label: filtered ? 'Stop filtering by it' : 'Filter every tab by it',
          attrs: { 'data-kw': k.id, 'aria-pressed': String(filtered) },
        })}
        ${near.map(
          // A near keyword is a link to it, not a toggle (Q25): no chip's dot or ring.
          (t) =>
            html`<button
              type="button"
              class="ar-src-cell-btn ar-src-near"
              ${AR.attrs({
                'data-src-kw': t.id,
                'data-tip': `${plural(t.edge.shared, 'shared rule')} with ${k.label}`,
              })}
            >
              ${ctx.kwLabel[t.id] || t.id}<span class="ar-src-near-n">${t.edge.shared}</span>
            </button>`,
        )}
      </div>`;
    return ruleList(ctx, ids, k.label, extra);
  }

  function keywordMap(ctx, d) {
    const { g } = d;
    if (!g.nodes.length)
      return AR.EmptyState({
        size: 'l',
        text: `No rule has keywords yet. Add a "keywords" list to rules in ${ctx.config.rulesDir}, using ids from keywords.json.`,
      });
    const s = Math.min(1, width / g.width);
    const drop = C.px('keywords-label-drop');
    const sel = local.kw;
    const near = new Set(sel ? [sel, ...(d.ties.get(sel) || []).map((t) => t.id)] : []);
    const at = new Map(g.nodes.map((nd) => [nd.id, nd]));
    local.points = g.nodes.map((nd) => ({ key: nd.id, x: nd.x * s, y: nd.y * s }));
    if (local.cursor && !at.has(local.cursor)) local.cursor = null;
    const edges = g.edges.map((e) => {
      const a = at.get(e.a);
      const b = at.get(e.b);
      return C.line({
        x1: a.x * s,
        y1: a.y * s,
        x2: b.x * s,
        y2: b.y * s,
        cls: 'ar-src-edge',
        attrs: {
          'data-strength': strength(e.weight),
          'data-on': !!sel && (e.a === sel || e.b === sel),
        },
      });
    });
    const nodes = g.nodes.map((nd) => {
      const count = d.rulesOf(nd.id).length;
      const label = ctx.kwLabel[nd.id] || nd.id;
      const showLabel = !narrow() || nd.id === sel || near.has(nd.id) || nd.id === local.cursor;
      return html`<g
        class="ar-src-kw"
        ${attrs({
          'data-src-kw': nd.id,
          'data-faded': count === 0 || (!!sel && !near.has(nd.id)),
          'data-on': nd.id === sel,
          'data-cursor': nd.id === local.cursor,
        })}
      >
        ${C.circle({
          cx: nd.x * s,
          cy: nd.y * s,
          r: nd.r * s,
          slot: d.slots.slotOf(d.dominant(nd.id)),
          cls: 'ar-chart-mark ar-src-kw-dot',
        })}
        ${
          showLabel
            ? C.text({
                x: nd.x * s,
                y: (nd.y + nd.r) * s + drop,
                value: label,
                anchor: 'middle',
                cls: 'ar-chart-label ar-src-kw-label',
              })
            : ''
        }
      </g>`;
    });
    const used = g.nodes.filter((nd) => d.rulesOf(nd.id).length).length;
    return html`${AR.ChartFrame({
      title: 'Keyword map',
      sub: 'Keywords that tag the same rules sit close together, joined by a line. Bigger circles tag more rules; the colour is the concept a keyword tags most. Pick one to list its rules.',
      legend: C.legendFor(d.slots.groups, 'Concept a keyword tags most'),
      body: plot(
        'Keyword map',
        svgAt({
          width: g.width * s,
          height: g.height * s + 2 * drop,
          label: `Keyword map: ${used} keywords in use`,
          body: html`<g class="ar-src-edges">${edges}</g><g>${nodes}</g>`,
          attrs: { 'data-focus': !!sel },
        }),
      ),
      note: `${used} of ${g.nodes.length} keywords tag a shown rule; each keeps its 4 strongest ties.`,
    })}${keywordPicked(ctx, d)}`;
  }

  function keywordTable(ctx, d) {
    const rows = d.g.nodes
      .map((nd) => ({
        id: nd.id,
        rules: d.rulesOf(nd.id).length,
        concepts: d.concepts(nd.id),
        ties: (d.ties.get(nd.id) || []).slice(0, 3).map((t) => ctx.kwLabel[t.id] || t.id), // literal-ok: a list length
      }))
      .sort((a, b) => b.concepts - a.concepts || b.rules - a.rules || a.id.localeCompare(b.id));
    return html`${AR.Table({
      caption: 'Keywords, by how many concepts they cut across',
      columns: [
        { key: 'kw', label: 'Keyword' },
        { key: 'concepts', label: 'Concepts', align: 'end' },
        { key: 'rules', label: 'Rules', align: 'end' },
        { key: 'ties', label: 'Strongest ties' },
      ],
      rows: rows.map((r) => ({
        kw: html`<button type="button" class="ar-src-cell-btn" data-src-kw="${r.id}">
          ${ctx.kwLabel[r.id] || r.id}
        </button>`,
        concepts: r.concepts,
        rules: r.rules,
        ties: r.ties.join(', '),
      })),
    })}${keywordPicked(ctx, d)}`;
  }

  // --- ADRs: which ADRs feed which concepts ---------------------------------------

  function flowData(ctx) {
    const ids = shownIds(ctx);
    const flows = ((ctx.model.sources && ctx.model.sources.flows) || [])
      .map((f, i) => {
        const list = f.rules.filter((id) => ids.has(id));
        return { i, from: f.adr, to: f.concept, type: f.type, rules: list, value: list.length };
      })
      .filter((f) => f.value > 0);
    const adrName = (a) => (a ? `ADR ${a}` : 'No ADR');
    return { flows, adrName };
  }

  /** The rules and title behind the ADR view's pick, or null. */
  function flowPick(ctx, d) {
    const p = local.pick;
    if (p && p.kind === 'flow') {
      const f = d.flows.find((x) => x.i === p.i);
      return f
        ? { ids: f.rules, title: `${d.adrName(f.from)} → ${ctx.cName[f.to] || f.to} (${f.type})` }
        : null;
    }
    if (p && p.kind === 'node') {
      const ids = d.flows
        .filter((f) => (p.side === 'left' ? f.from : f.to) === p.key)
        .flatMap((f) => f.rules);
      return ids.length
        ? { ids, title: p.side === 'left' ? d.adrName(p.key) : ctx.cName[p.key] || p.key }
        : null;
    }
    return null;
  }

  function adrSankey(ctx, d) {
    const { flows } = d;
    if (!flows.length) return AR.EmptyState({ text: 'No shown rule cites an ADR.' });
    const adrs = [...new Set(flows.map((f) => f.from))].sort((a, b) =>
      a === '' ? 1 : b === '' ? -1 : a.localeCompare(b),
    );
    const left = adrs.map((a) => ({
      key: a,
      label: a ? (narrow() ? a : `ADR ${a}`) : narrow() ? '—' : 'No ADR',
    }));
    const right = ctx.concepts.map((c) => ({ key: c.id, label: narrow() ? c.prefix : c.name }));
    const byType = new Map();
    for (const f of flows) byType.set(f.type, (byType.get(f.type) || 0) + f.value);
    const s = C.slots([...byType].map(([key, count]) => ({ key, label: key, count })));
    const labelL = C.px(narrow() ? 'sources-label-left-narrow' : 'sources-label-left');
    const labelR = C.px(narrow() ? 'sources-label-right-narrow' : 'sources-label-right');
    const inner = Math.max(C.px('sources-sankey-min'), width - labelL - labelR);
    const row = C.px(narrow() ? 'sources-row-narrow' : 'sources-row');
    const height = Math.max(
      C.px('sources-sankey-min-height'),
      Math.max(left.length, right.length) * row,
    );
    const nodeW = C.px('chart-sankey-node');
    const labelGap = C.px('chart-sankey-label-gap');
    const centre = C.px('chart-label-centre');
    const apart = C.px('sources-label-apart');
    const pad = C.px('chart-sankey-pad');
    const lay = C.sankey({ left, right, flows, width: inner, height });
    const p = local.pick;
    const touches = (f) =>
      p && p.kind === 'flow'
        ? f.i === p.i
        : p && p.kind === 'node'
          ? (p.side === 'left' ? f.from : f.to) === p.key
          : null;
    const nodeKey = (side, key) => `${side}:${key}`;
    local.points = [
      ...lay.left.map((nd) => ({ key: nodeKey('left', nd.key), x: 0, y: nd.y + nd.h / 2 })),
      ...lay.right.map((nd) => ({ key: nodeKey('right', nd.key), x: inner, y: nd.y + nd.h / 2 })),
    ];
    if (local.cursor && !local.points.some((q) => q.key === local.cursor)) local.cursor = null;
    const ribbons = lay.flows.map((f) => {
      const on = touches(f);
      return html`<g>
        ${C.path({
          d: f.d,
          slot: s.slotOf(f.type),
          cls: 'ar-chart-ribbon',
          attrs: { 'data-src-flow': f.i, 'data-on': on === true, 'data-off': on === false },
        })}
      </g>`;
    });
    const nodes = (list, side) => {
      let last = -Infinity;
      return list.map((nd) => {
        const y = nd.y + nd.h / 2 + centre;
        const here = local.cursor === nodeKey(side, nd.key);
        const show = y - last >= apart || here;
        if (show) last = y;
        return html`<g
          class="ar-src-node"
          ${attrs({ 'data-src-node': side, 'data-key': nd.key, 'data-cursor': here })}
        >
          ${C.rect({ x: nd.x, y: nd.y, width: nodeW, height: Math.max(1, nd.h), cls: 'ar-chart-node' })}
          ${
            show
              ? C.text({
                  x: side === 'left' ? -labelGap : nd.x + nodeW + labelGap,
                  y,
                  // At narrow widths the left side shows the ADR number alone; the count is in the tooltip and the table.
                  value: side === 'left' && narrow() ? nd.label : `${nd.label} ${nd.value}`,
                  anchor: side === 'left' ? 'end' : 'start',
                  cls: 'ar-chart-label ar-src-node-label',
                })
              : ''
          }
        </g>`;
      });
    };
    const picked = flowPick(ctx, d);
    return html`${AR.ChartFrame({
      title: 'Where the rules come from',
      sub: 'Each band is the rules one ADR gives one concept, coloured by the first event that cites the ADR. Pick a band or a name to list its rules.',
      legend: C.legendFor(s.groups, 'First event'),
      body: plot(
        'ADRs into concepts',
        svgAt({
          width: inner + labelL + labelR,
          height: height + 2 * pad,
          label: 'Rules flowing from each ADR into each concept',
          body: html`<g transform="translate(${labelL} ${pad})"
            >${ribbons}${nodes(lay.left, 'left')}${nodes(lay.right, 'right')}</g
          >`,
        }),
      ),
    })}${picked ? ruleList(ctx, picked.ids, picked.title) : ''}`;
  }

  function adrTable(ctx, d) {
    const picked = flowPick(ctx, d);
    return html`${AR.Table({
      caption: 'Rules each ADR gives each concept, by the first event that cites the ADR',
      columns: [
        { key: 'adr', label: 'ADR' },
        { key: 'concept', label: 'Concept' },
        { key: 'type', label: 'First event' },
        { key: 'n', label: 'Rules', align: 'end' },
      ],
      rows: d.flows.map((f) => ({
        adr: html`<button type="button" class="ar-src-cell-btn" data-src-flow="${f.i}">
          ${d.adrName(f.from)}
        </button>`,
        concept: ctx.cName[f.to] || f.to,
        type: f.type,
        n: f.value,
      })),
    })}${picked ? ruleList(ctx, picked.ids, picked.title) : ''}`;
  }

  // --- Code: where the rules live -------------------------------------------------

  /** A path's group: its first two folders when it has three or more parts, else its first part. */
  const groupOf = (p) => {
    const parts = p.replace(/\/$/, '').split('/');
    if (parts.length === 1) return '(root)';
    return parts.length >= 3 ? parts.slice(0, 2).join('/') : parts[0]; // literal-ok: path parts
  };
  const baseOf = (p) => {
    const parts = p.replace(/\/$/, '').split('/');
    return parts[parts.length - 1] + (p.endsWith('/') ? '/' : '');
  };

  function codeData(ctx) {
    const ids = shownIds(ctx);
    const paths = ((ctx.model.sources && ctx.model.sources.code) || [])
      .map((c) => {
        const list = c.rules.filter((id) => ids.has(id));
        return { path: c.path, rules: list, value: list.length };
      })
      .filter((c) => c.value > 0);
    // Each path takes the colour of the concept that cites it most; 8 slots, the rest grouped.
    const perConcept = new Map();
    for (const p of paths) {
      const n = new Map();
      for (const id of p.rules) {
        const c = ctx.byId[id] ? ctx.byId[id].concept : '';
        n.set(c, (n.get(c) || 0) + 1);
      }
      p.concept = [...n].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0][0];
      perConcept.set(p.concept, (perConcept.get(p.concept) || 0) + p.value);
    }
    const slots = C.slots(
      ctx.concepts
        .filter((c) => perConcept.has(c.id))
        .map((c) => ({ key: c.id, label: c.name, count: perConcept.get(c.id) })),
    );
    const cited = new Set(paths.flatMap((p) => p.rules)).size;
    return { paths, slots, cited };
  }

  const codePick = (d) => {
    const p = local.pick;
    if (!p || p.kind !== 'path') return null;
    const c = d.paths.find((x) => x.path === p.path);
    return c ? { ids: c.rules, title: c.path } : null;
  };

  function codeTreemap(ctx, d) {
    const { paths, slots } = d;
    if (!paths.length) return AR.EmptyState({ text: 'No shown rule names a code path.' });
    const groups = new Map();
    for (const p of paths) {
      const g = groupOf(p.path);
      if (!groups.has(g)) groups.set(g, { key: g, value: 0, paths: [] });
      const grp = groups.get(g);
      grp.value += p.value;
      grp.paths.push(p);
    }
    const tall = width * 0.6; // literal-ok: the treemap's height as a share of its width
    const height = Math.round(
      Math.min(C.px('sources-treemap-max'), Math.max(C.px('sources-treemap-min'), tall)),
    );
    const head = C.px('sources-group-head');
    const groupMin = C.px('sources-group-min');
    const bodyMin = C.px('sources-group-body-min');
    const inset = C.px('chart-cell-inset');
    const groupBaseline = C.px('sources-group-baseline');
    const cellLabelMin = C.px('sources-cell-label-min');
    const cellBaseline = C.px('chart-cell-baseline');
    const cells = [];
    const heads = [];
    const points = [];
    for (const g of C.squarify([...groups.values()], { width, height })) {
      const show = g.width > groupMin && g.height > head + bodyMin;
      if (show)
        heads.push(
          C.text({
            x: g.x + inset,
            y: g.y + groupBaseline,
            value: fit(`${g.key} ${g.value}`, g.width),
            cls: 'ar-chart-label ar-src-group',
          }),
        );
      const box = show
        ? { x: g.x, y: g.y + head, width: g.width, height: g.height - head }
        : { x: g.x, y: g.y, width: g.width, height: g.height };
      for (const c of C.squarify(g.paths, box)) {
        const on = local.pick && local.pick.kind === 'path' && local.pick.path === c.path;
        const here = local.cursor === c.path;
        points.push({ key: c.path, x: c.x + c.width / 2, y: c.y + c.height / 2 });
        const label = fit(`${baseOf(c.path)} ${c.value}`, c.width);
        cells.push(
          html`<g ${attrs({ 'data-src-path': c.path, 'data-cursor': here, class: 'ar-src-cellg' })}>
            ${C.rect({
              x: c.x,
              y: c.y,
              width: c.width,
              height: c.height,
              slot: slots.slotOf(c.concept),
              cls: 'ar-chart-cell',
              attrs: { 'data-on': on },
            })}
            ${
              c.height > cellLabelMin && label
                ? C.text({
                    x: c.x + inset,
                    y: c.y + cellBaseline,
                    value: label,
                    cls: 'ar-chart-label ar-src-cell-label',
                  })
                : ''
            }
          </g>`,
        );
      }
    }
    local.points = points;
    if (local.cursor && !points.some((q) => q.key === local.cursor)) local.cursor = null;
    const picked = codePick(d);
    return html`${AR.ChartFrame({
      title: 'Where the rules live in the code',
      sub: `Each cell is a path, sized by the rules that cite it and coloured by the concept that cites it most. Pick one to list its rules.`,
      legend: C.legendFor(slots.groups, 'Concept'),
      body: plot(
        'Code paths',
        svgAt({
          width,
          height,
          label: 'Code paths sized by the rules that cite them',
          body: html`${cells}${heads}`,
        }),
      ),
    })}${picked ? ruleList(ctx, picked.ids, picked.title) : ''}`;
  }

  function codeTable(ctx, d) {
    const picked = codePick(d);
    return html`${AR.Table({
      caption: 'Code paths, most cited first',
      columns: [
        { key: 'path', label: 'Path' },
        { key: 'concept', label: 'Cited most by' },
        { key: 'n', label: 'Rules', align: 'end' },
      ],
      rows: d.paths.map((p) => ({
        path: html`<button type="button" class="ar-src-cell-btn" data-src-path="${p.path}">
          <code>${p.path}</code>
        </button>`,
        concept: ctx.cName[p.concept] || p.concept,
        n: p.value,
      })),
    })}${picked ? ruleList(ctx, picked.ids, picked.title) : ''}`;
  }

  // --- The view --------------------------------------------------------------------

  /** Measures the column so the charts draw at 1:1. */
  function measure() {
    const el = document.getElementById('view');
    if (!el || !el.clientWidth) return;
    const pad = C.px('space-6');
    width = Math.max(C.px('sources-sankey-min'), Math.floor(el.clientWidth - 2 * pad));
  }

  /** Re-renders from the top: a new sub-view, or a chart swapped for its table, starts at its beginning. */
  function fresh(ctx) {
    ctx.render();
    const view = document.getElementById('view');
    if (view) view.scrollTop = 0;
  }

  /** Picks the mark under the keyboard cursor, as a click on it would. */
  function pickCursor() {
    const key = local.cursor;
    if (!key) return;
    const m = local.mode;
    if (m === 'keywords') local.kw = local.kw === key ? null : key;
    else if (m === 'code')
      local.pick = local.pick && local.pick.path === key ? null : { kind: 'path', path: key };
    else {
      const [side, ...rest] = key.split(':');
      const p = { kind: 'node', side, key: rest.join(':') };
      const same =
        local.pick &&
        local.pick.kind === 'node' &&
        local.pick.side === side &&
        local.pick.key === p.key;
      local.pick = same ? null : p;
    }
  }

  /**
   * A mark's tooltip (the shared one): what it is (a keyword, an ADR's flow into a
   * concept, an ADR or a concept, a file) and its counts, from the data last drawn.
   */
  function markTip(ctx, el) {
    const d = local.data;
    if (!d || !el) return null;
    const kw = el.closest('[data-src-kw]');
    if (kw && d.rulesOf) {
      const id = kw.getAttribute('data-src-kw');
      return AR.Tip({
        head: ctx.kwLabel[id] || id,
        meta: `Keyword · ${plural(d.rulesOf(id).length, 'rule')} · ${plural(d.concepts(id), 'concept')}`,
      });
    }
    const flow = el.closest('[data-src-flow]');
    if (flow && d.flows) {
      const f = d.flows.find((x) => String(x.i) === flow.getAttribute('data-src-flow'));
      return f
        ? AR.Tip({
            head: `${d.adrName(f.from)} → ${ctx.cName[f.to] || f.to}`,
            meta: `${f.type} · ${plural(f.value, 'rule')}`,
          })
        : null;
    }
    const node = el.closest('[data-src-node]');
    if (node && d.flows) {
      const left = node.getAttribute('data-src-node') === 'left';
      const key = node.getAttribute('data-key');
      const mine = d.flows.filter((f) => (left ? f.from : f.to) === key);
      const rules = new Set(mine.flatMap((f) => f.rules)).size;
      const other = new Set(mine.map((f) => (left ? f.to : f.from))).size;
      return AR.Tip({
        head: left ? d.adrName(key) : ctx.cName[key] || key,
        meta: left
          ? `ADR · ${plural(rules, 'rule')} · ${plural(other, 'concept')}`
          : `Concept · ${plural(rules, 'rule')} · ${plural(other, 'source')}`,
      });
    }
    const cell = el.closest('[data-src-path]');
    if (cell && d.paths) {
      const c = d.paths.find((x) => x.path === cell.getAttribute('data-src-path'));
      return c
        ? AR.Tip({
            head: html`<code>${c.path}</code>`,
            meta: `File · ${plural(c.value, 'rule')} · mostly ${ctx.cName[c.concept] || c.concept}`,
          })
        : null;
    }
    return null;
  }
  const MARKS = '[data-src-kw], [data-src-flow], [data-src-node], [data-src-path]';

  Rules.view({
    id: 'sources',
    label: 'Sources',
    key: '6',
    order: 60, // literal-ok: tab order
    group: 'sources',
    head(ctx) {
      const m = modeOf(ctx);
      let sub;
      if (m === 'keywords') {
        const d = keywordData(ctx);
        const used = d.g.nodes.filter((nd) => d.rulesOf(nd.id).length).length;
        sub = `${used} keywords tag the shown rules`;
      } else if (m === 'adrs') {
        const d = flowData(ctx);
        const adrs = new Set(d.flows.filter((f) => f.from).map((f) => f.from)).size;
        const concepts = new Set(d.flows.map((f) => f.to)).size;
        sub = `${plural(adrs, 'ADR')} feed ${plural(concepts, 'concept')}`;
      } else {
        const d = codeData(ctx);
        sub = `${plural(d.paths.length, 'path')} cited by ${plural(d.cited, 'rule')}`;
      }
      return {
        sub,
        controls: html`${AR.Tabs({
          items: MODES,
          selected: m,
          role: 'radio',
          key: 'srcview',
          label: 'Sources view',
        })}
        ${AR.Button({
          label: local.table ? 'Chart' : 'Table',
          attrs: {
            'data-src-table': '',
            'aria-pressed': String(local.table),
            'data-tip': 'Show as a table (t)',
          },
        })}`,
      };
    },
    render(ctx) {
      measure();
      const m = modeOf(ctx);
      local.points = [];
      let body;
      if (m === 'keywords') {
        const d = (local.data = keywordData(ctx));
        body = local.table ? keywordTable(ctx, d) : keywordMap(ctx, d);
      } else if (m === 'adrs') {
        const d = (local.data = flowData(ctx));
        body = local.table ? adrTable(ctx, d) : adrSankey(ctx, d);
      } else {
        const d = (local.data = codeData(ctx));
        body = local.table ? codeTable(ctx, d) : codeTreemap(ctx, d);
      }
      return html`<div class="ar-src" data-src-mode="${m}">${body}</div>`;
    },
    mount(ctx) {
      if (observer) observer.disconnect();
      const view = document.getElementById('view');
      if (view && typeof ResizeObserver === 'function') {
        let last = view.clientWidth;
        observer = new ResizeObserver(() => {
          if (!document.querySelector('.ar-src')) return observer.disconnect();
          if (Math.abs(view.clientWidth - last) <= C.px('sources-resize-slack')) return;
          last = view.clientWidth;
          ctx.render();
        });
        observer.observe(view);
      }
      const plot = document.getElementById('ar-src-plot');
      // A keyword's dot is small: a pointer within half of --ar-hit-min of it acts on it (Q35).
      if (plot) AR.hits(plot.querySelector('svg'), '.ar-src-kw-dot');
      AR.tooltip.wire(plot, (t) => {
        // Marks in the plot only: the side list's keyword chips are buttons with their own names.
        const el = t.closest(MARKS);
        return el && el.closest('svg') ? { el, content: markTip(ctx, el) } : null;
      });
      if (local.refocus) {
        local.refocus = false;
        plot?.focus();
      }
      // The keyboard cursor's mark carries the tooltip while the plot has the focus.
      const here = plot?.querySelector('svg [data-cursor]');
      if (plot && here && plot === document.activeElement) AR.tooltip.pin(here, markTip(ctx, here));
    },
    onClick(e, ctx) {
      const t = e.target;
      const m = t.closest('[data-srcview]');
      if (m) {
        local.mode = m.dataset.srcview;
        local.pick = null;
        local.cursor = null;
        ctx.save(SAVED, local.mode);
        fresh(ctx);
        return true;
      }
      if (t.closest('[data-src-table]')) {
        local.table = !local.table;
        fresh(ctx);
        return true;
      }
      const kw = t.closest('[data-src-kw]');
      if (kw) {
        local.kw = local.kw === kw.dataset.srcKw ? null : kw.dataset.srcKw;
        local.cursor = kw.dataset.srcKw;
        ctx.render();
        return true;
      }
      const flow = t.closest('[data-src-flow]');
      if (flow) {
        const i = Number(flow.dataset.srcFlow);
        local.pick =
          local.pick && local.pick.kind === 'flow' && local.pick.i === i
            ? null
            : { kind: 'flow', i };
        ctx.render();
        return true;
      }
      const node = t.closest('[data-src-node]');
      if (node) {
        local.cursor = `${node.dataset.srcNode}:${node.dataset.key}`;
        pickCursor();
        ctx.render();
        return true;
      }
      const path = t.closest('[data-src-path]');
      if (path) {
        const p = path.dataset.srcPath;
        local.cursor = p;
        local.pick = local.pick && local.pick.path === p ? null : { kind: 'path', path: p };
        ctx.render();
        return true;
      }
      return false;
    },
    onKey(e, ctx) {
      if (e.key === 't') {
        local.table = !local.table;
        local.refocus = !local.table;
        fresh(ctx);
        return true;
      }
      const inPlot = e.target.closest && e.target.closest('#ar-src-plot');
      if (!inPlot || !local.points.length) return false;
      if (ARROWS.includes(e.key)) {
        local.cursor = local.cursor
          ? nearest(local.points, local.cursor, e.key)
          : local.points[0].key;
        local.refocus = true;
        ctx.render();
        const name = local.cursor.replace(/^(left|right):/, '');
        ctx.announce(local.mode === 'keywords' ? ctx.kwLabel[name] || name : name);
        return true;
      }
      if (e.key === 'Enter' && local.cursor) {
        pickCursor();
        local.refocus = true;
        ctx.render();
        return true;
      }
      return false;
    },
  });
})();
