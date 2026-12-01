// The Map tab (ADR 0008, decisions 9, 10 and 13): every rule a point and every
// concept a region, placed near the concepts it links to most. Pan and zoom are
// the design system's (AR.zoom): drag to pan, scroll, pinch, + − 0 or the
// controls in the top-left corner to zoom; click a region's name to go there.
// Arrow keys move to the nearest rule in that direction and Enter opens it in
// the panel; `t` swaps the map for a table. The layout is computed once from every
// rule, so filters and As of hide points without moving the others, and the
// same registry always gives the same map.
(() => {
  const { html } = AR;
  const px = (name) => AR.chart.px(name);

  /** Link kinds shown when the page opens (decision 10). */
  const DEFAULT_KINDS = ['related', 'section'];
  /** Each link kind's chart slot, in the shell's order, as the Hive colours them. */
  const slotOf = (ctx) => Object.fromEntries(ctx.LINK_KINDS.map((k, i) => [k.id, i + 1]));
  /** The golden angle: successive points in a region turn by it, so they spread evenly. */
  const GOLDEN = Math.PI * (3 - Math.sqrt(5)); // literal-ok: the golden angle's formula
  /** Spiral search for a region's place: the turn per step, in radians. */
  const SPIRAL_TURN = 0.5; // literal-ok: an angle, not a size
  /** Regions are placed on a slightly wide spiral, to suit a landscape column. */
  const SPIRAL_ASPECT = 1.35; // literal-ok: a ratio of width to height
  /** How far a link between concepts bows out from the straight line, as a share of its length. */
  const BOW = 0.18; // literal-ok: a share of a length
  /** A dot stops growing at this many links. */
  const DEGREE_CAP = 30; // literal-ok: a count of links
  /** A cross-concept move by arrow key prefers rules close to the line of travel. */
  const OFF_AXIS = 2.2; // literal-ok: a weight, not a size

  /**
   * The layout: regions as discs sized by their rule count, placed in order of
   * how strongly each links to those already placed, each as near the weighted
   * centre of its links as it fits; rules inside a region on a sunflower
   * spiral, the most connected at the centre. Pure and deterministic: ties are
   * broken by id. `opts` gives the lengths in px (pitch between dots, region
   * padding, the gap between regions, and the band above a region for its name).
   */
  function layout({ rules, concepts, links, pitch, pad, gap, labelBand }) {
    const degree = Object.fromEntries(rules.map((r) => [r.id, 0]));
    const conceptOf = Object.fromEntries(rules.map((r) => [r.id, r.concept]));
    for (const l of links)
      if (l.a in degree && l.b in degree) {
        degree[l.a]++;
        degree[l.b]++;
      }
    const groups = new Map(concepts.map((c) => [c.id, []]));
    for (const r of rules) {
      if (!groups.has(r.concept)) groups.set(r.concept, []);
      groups.get(r.concept).push(r.id);
    }
    const byDegree = (a, b) => degree[b] - degree[a] || (a < b ? -1 : a > b ? 1 : 0);
    const cs = [...groups.entries()]
      .filter(([, list]) => list.length)
      .map(([id, list]) => ({
        id,
        list: list.slice().sort(byDegree),
        r: pad + pitch * Math.sqrt(list.length),
        x: 0,
        y: 0,
      }));
    const ci = new Map(cs.map((c, n) => [c.id, n]));
    const W = cs.map(() => cs.map(() => 0));
    for (const l of links) {
      const A = ci.get(conceptOf[l.a]);
      const B = ci.get(conceptOf[l.b]);
      if (A === undefined || B === undefined || A === B) continue;
      W[A][B]++;
      W[B][A]++;
    }
    // Order: the largest region first, then whichever links most to those placed.
    const order = [];
    const left = new Set(cs.map((_, n) => n));
    if (cs.length) {
      let first = 0;
      cs.forEach((c, n) => {
        if (c.list.length > cs[first].list.length) first = n;
      });
      order.push(first);
      left.delete(first);
    }
    while (left.size) {
      let best = -1;
      let bw = -1;
      for (const n of left) {
        const w = order.reduce((s, m) => s + W[n][m], 0);
        if (w > bw || (w === bw && cs[n].list.length > cs[best].list.length)) {
          bw = w;
          best = n;
        }
      }
      order.push(best);
      left.delete(best);
    }
    const placed = [];
    const step = pitch / 2;
    for (const n of order) {
      const c = cs[n];
      if (placed.length) {
        let tx = 0;
        let ty = 0;
        let tw = 0;
        for (const p of placed) {
          const w = W[n][ci.get(p.id)];
          tx += p.x * w;
          ty += p.y * w;
          tw += w;
        }
        const x0 = tw ? tx / tw : 0;
        const y0 = tw ? ty / tw : 0;
        for (let s = 0; ; s++) {
          const a = s * SPIRAL_TURN;
          const x = x0 + Math.cos(a) * s * step * SPIRAL_ASPECT;
          const y = y0 + Math.sin(a) * s * step;
          if (placed.every((p) => Math.hypot(p.x - x, p.y - y) > p.r + c.r + gap + labelBand)) {
            c.x = x;
            c.y = y;
            break;
          }
        }
      }
      placed.push(c);
    }
    const pos = {};
    for (const c of cs)
      c.list.forEach((id, k) => {
        const rr = pitch * Math.sqrt(k + SPIRAL_TURN);
        const a = k * GOLDEN;
        pos[id] = [c.x + Math.cos(a) * rr, c.y + Math.sin(a) * rr];
      });
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (const c of cs) {
      x0 = Math.min(x0, c.x - c.r);
      y0 = Math.min(y0, c.y - c.r - labelBand);
      x1 = Math.max(x1, c.x + c.r);
      y1 = Math.max(y1, c.y + c.r);
    }
    if (!cs.length) x0 = y0 = x1 = y1 = 0;
    const regions = cs.map(({ id, x, y, r, list }) => ({ id, x, y, r, count: list.length }));
    return { pos, regions, degree, bounds: [x0, y0, x1 - x0, y1 - y0] };
  }

  // --- State, kept across renders -------------------------------------------------
  const S = {
    kinds: new Set(DEFAULT_KINDS),
    table: false,
    /** The rule the keyboard cursor is on. */
    kbd: null,
    M: null,
    ro: null,
  };

  const $map = () => document.getElementById('ar-map');
  const n1 = (v) => v.toFixed(1);

  function geometry() {
    return {
      pitch: px('map-pitch'),
      pad: px('map-region-pad'),
      gap: px('map-region-gap'),
      labelBand: px('map-label-band'),
    };
  }
  function model(ctx) {
    if (!S.M)
      S.M = layout({
        rules: ctx.allRules,
        concepts: ctx.concepts,
        links: ctx.links,
        ...geometry(),
      });
    return S.M;
  }

  /** Everything fitted in a w × h box. */
  function fitView(w, h) {
    const pad = px('map-fit-pad');
    const [x0, y0, bw, bh] = S.M.bounds;
    const k = Math.min((w - pad * 2) / (bw || 1), (h - pad * 2) / (bh || 1));
    return { k, tx: w / 2 - (x0 + bw / 2) * k, ty: h / 2 - (y0 + bh / 2) * k };
  }
  /** The zoom at which neighbouring points are far enough apart to tell apart. */
  const readK = () => px('map-min-gap') / px('map-pitch');
  /** The pan and zoom (`user` once the reader pans or zooms); it lasts while the page is open. */
  const Z = AR.zoom({
    fit: fitView,
    read: readK,
    apply(view) {
      const svg = $map();
      const world = svg && svg.querySelector('.ar-map-world');
      if (!world) return;
      const k = view.k.toFixed(4); // literal-ok: decimal places
      const dots = svg.querySelector('.ar-map-dots');
      // A pan keeps the zoom, so only the zoom's change restyles the labels and points (the
      // links keep their width with non-scaling strokes); the box is read before anything
      // is written, so the read doesn't force a layout.
      const zoomed = dots && dots.style.getPropertyValue('--ar-map-k') !== k;
      const box = zoomed ? svg.getBoundingClientRect() : null;
      world.setAttribute('transform', `translate(${n1(view.tx)} ${n1(view.ty)}) scale(${k})`);
      if (!zoomed) return;
      svg.querySelector('.ar-map-labels')?.style.setProperty('--ar-map-k', k);
      // A point's cap rises from its normal size at the fit (or at zoom 1, when the fit is
      // closer than that) up to AR.markGrow's 3 times, zoomed far in (Q27).
      const ref = Math.max(1, fitView(box.width, box.height).k);
      dots.style.setProperty('--ar-map-k', k);
      dots.style.setProperty('--ar-map-grow', AR.markGrow(view.k / ref).toFixed(4)); // literal-ok: decimal places
    },
    // While a wheel or pinch zoom runs, the links hide and come back once it stops: redrawing
    // thousands of them at every step is what slows a zoom down (Q10).
    gesture(on) {
      $map()?.toggleAttribute('data-zooming', on);
    },
  });

  /** The starting view: everything fitted, unless that's too small to read; then the largest region, readable. */
  function initialView(svg) {
    const M = S.M;
    const { width, height } = svg.getBoundingClientRect();
    const fit = fitView(width, height);
    const k = readK();
    if (fit.k >= k || !M.regions.length) return { ...fit, user: false };
    const big = M.regions.reduce((m, c) => (c.count > m.count ? c : m), M.regions[0]);
    return { k, tx: width / 2 - big.x * k, ty: height / 2 - big.y * k, user: false };
  }
  /** Pans so `id` is inside the column, keeping the zoom. */
  function keepInView(id) {
    const p = S.M && S.M.pos[id];
    if (p) Z.keep(p[0], p[1]);
  }
  /** Shows the centre button only while a rule is selected. */
  function centreButton(ctx) {
    document
      .querySelector('.ar-map-wrap [data-zoom="centre"]')
      ?.toggleAttribute('hidden', !(ctx.selected && S.M && S.M.pos[ctx.selected]));
  }

  /** Lights the selected rule, its neighbours by the kinds shown, and its links. */
  function paint(ctx) {
    const svg = $map();
    if (!svg) return;
    for (const el of svg.querySelectorAll('[data-on]')) el.removeAttribute('data-on');
    const sel = ctx.selected;
    const dot = sel && svg.querySelector(`.ar-map-dot[data-id="${CSS.escape(sel)}"]`);
    svg.toggleAttribute('data-sel', !!dot);
    if (!dot) return;
    dot.setAttribute('data-on', 'self');
    for (const { other, link } of ctx.linksOf(sel))
      if (S.kinds.has(link.kind))
        svg
          .querySelector(`.ar-map-dot[data-id="${CSS.escape(other)}"]`)
          ?.setAttribute('data-on', 'near');
    const edges = svg.querySelector('.ar-map-edges');
    for (const e of svg.querySelectorAll(
      `.ar-map-edge[data-a="${CSS.escape(sel)}"], .ar-map-edge[data-b="${CSS.escape(sel)}"]`,
    )) {
      e.setAttribute('data-on', 'true');
      edges.appendChild(e);
    }
  }
  function setKbd(id, ctx) {
    const svg = $map();
    if (!svg) return;
    svg.querySelector('.ar-map-dot[data-kbd]')?.removeAttribute('data-kbd');
    S.kbd = id;
    const dot = svg.querySelector(`.ar-map-dot[data-id="${CSS.escape(id)}"]`);
    if (!dot) return;
    dot.setAttribute('data-kbd', 'true');
    keepInView(id);
    AR.tooltip.pin(dot, ruleTip(ctx, id));
    const r = ctx.byId[id];
    const now = ctx.asOf.ruleAt(id) || r;
    ctx.announce(`${id}, ${now.status}, ${ctx.cName[r.concept]}. Enter opens it.`);
  }

  const status = (r) => r.status;
  /**
   * One point: its shape follows the status mark (solid, ring, dashed, struck, square).
   * Its size, --ar-map-r, is what it shows at zoom 1; map.css divides it by the zoom past
   * 1, so zooming in spreads the points without growing them (Q9). The attributes give
   * the same size for anything that doesn't read the CSS.
   */
  function dot(r, M) {
    const [x, y] = M.pos[r.id];
    const lo = px('map-dot-min');
    const hi = px('map-dot-max');
    const rad = lo + ((hi - lo) * Math.min(M.degree[r.id] || 0, DEGREE_CAP)) / DEGREE_CAP;
    const a = { class: 'ar-map-dot', 'data-id': r.id, 'data-rule-status': status(r) };
    return status(r) === 'superseded'
      ? html`<rect
          ${AR.attrs(a)}
          style="--ar-map-r:${rad.toFixed(2)}px;--ar-map-x:${n1(x)}px;--ar-map-y:${n1(y)}px"
          x="${n1(x - rad)}"
          y="${n1(y - rad)}"
          width="${n1(rad * 2)}"
          height="${n1(rad * 2)}"
        />`
      : html`<circle
          ${AR.attrs(a)}
          style="--ar-map-r:${rad.toFixed(2)}px"
          cx="${n1(x)}"
          cy="${n1(y)}"
          r="${rad.toFixed(2)}"
        />`;
  }
  function edge(l, M, conceptOf, slot) {
    const [x1, y1] = M.pos[l.a];
    const [x2, y2] = M.pos[l.b];
    const d =
      conceptOf[l.a] === conceptOf[l.b]
        ? `M${n1(x1)},${n1(y1)}L${n1(x2)},${n1(y2)}`
        : `M${n1(x1)},${n1(y1)}Q${n1((x1 + x2) / 2 - (y2 - y1) * BOW)},${n1((y1 + y2) / 2 + (x2 - x1) * BOW)} ${n1(x2)},${n1(y2)}`;
    return html`<path
      class="ar-map-edge"
      data-a="${l.a}"
      data-b="${l.b}"
      data-kind="${l.kind}"
      data-slot="${slot[l.kind] || 'other'}"
      d="${d}"
    />`;
  }

  function table(ctx, rules, M) {
    const conceptOrder = Object.fromEntries(ctx.concepts.map((c, i) => [c.id, i]));
    const rows = rules
      .slice()
      .sort(
        (a, b) =>
          conceptOrder[a.concept] - conceptOrder[b.concept] ||
          (M.degree[b.id] || 0) - (M.degree[a.id] || 0) ||
          (a.id < b.id ? -1 : 1),
      );
    ctx.setOrder(rows.map((r) => r.id));
    return html`<div class="ar-map-table">
      ${AR.Table({
        caption: 'Every rule on the map, by concept, most connected first',
        columns: [
          { key: 'rule', label: 'Rule' },
          { key: 'concept', label: 'Concept' },
          { key: 'status', label: 'Status' },
          { key: 'links', label: 'Links', align: 'end' },
        ],
        rows: rows.map((r) => ({
          r,
          rule: html`<code>${r.id}</code
            ><span class="ar-map-statement">${AR.md(r.statement)}</span>`,
          concept: ctx.cName[r.concept],
          status: ctx.statusMark(r.status),
          links: String(M.degree[r.id] || 0),
        })),
        rowAttrs: (row) => ({
          'data-id': row.r.id,
          tabindex: '0',
          'aria-current': String(ctx.selected === row.r.id),
        }),
      })}
    </div>`;
  }

  Rules.view({
    id: 'map',
    label: 'Map',
    key: '5',
    order: 50, // literal-ok: tab order
    group: 'links',
    fill: true,
    layout,
    head(ctx) {
      model(ctx);
      const shown = new Set(ctx.rules.map((r) => r.id));
      // Each kind's links between the rules in view, whether its chip is on or off: the
      // chips are the map's legend, in the colours its lines are drawn in.
      const count = {};
      for (const l of ctx.links)
        if (shown.has(l.a) && shown.has(l.b)) count[l.kind] = (count[l.kind] || 0) + 1;
      const n = ctx.LINK_KINDS.reduce((s, k) => s + (S.kinds.has(k.id) ? count[k.id] || 0 : 0), 0);
      const slot = slotOf(ctx);
      return {
        sub: `${shown.size} rules · ${n} links`,
        controls: html`${AR.Cluster({
          gap: '2',
          // A kind with no links between the rules in view keeps its chip and its 0, but can't
          // be turned on (Q24, as the Hive's Q16); its tooltip says why. The map has no keys
          // too common to draw, so nothing else can bring that kind's links in.
          children: ctx.LINK_KINDS.map((k) => {
            const has = (count[k.id] || 0) > 0;
            const name = `${k.label[0].toLowerCase()}${k.label.slice(1)}`;
            return AR.Chip({
              label: k.label,
              pressed: has && S.kinds.has(k.id),
              count: count[k.id] || 0,
              slot: slot[k.id],
              attrs: {
                'data-act': 'map-kind',
                'data-kind': k.id,
                'aria-disabled': has ? null : 'true',
                'data-tip': has
                  ? `${k.label}: links between the rules in view`
                  : `No ${name} links between the rules in view`,
              },
            });
          }),
        })}${AR.Button({
          label: S.table ? 'Map' : 'Table',
          attrs: {
            'data-act': 'map-table',
            'aria-pressed': String(S.table),
            'data-tip': 'Swap the map and a table (t)',
          },
        })}`,
      };
    },
    render(ctx) {
      const M = model(ctx);
      const rules = ctx.rules.filter((r) => M.pos[r.id]);
      if (S.table) return table(ctx, rules, M);
      const conceptOf = Object.fromEntries(ctx.allRules.map((r) => [r.id, r.concept]));
      const shown = new Set(rules.map((r) => r.id));
      const links = ctx.links.filter(
        (l) => S.kinds.has(l.kind) && shown.has(l.a) && shown.has(l.b),
      );
      const slot = slotOf(ctx);
      const count = {};
      for (const r of rules) count[r.concept] = (count[r.concept] || 0) + 1;
      const order = M.regions.flatMap((c) =>
        rules.filter((r) => r.concept === c.id).map((r) => r.id),
      );
      ctx.setOrder(order);
      const lg = px('map-label-gap');
      return html`<div class="ar-map-wrap">
        <svg
          id="ar-map"
          class="ar-map"
          role="application"
          tabindex="0"
          aria-roledescription="map"
          aria-label="Map of ${rules.length} rules: each concept is a region and each rule a point. Arrow keys move to the nearest rule in that direction, Enter opens it, plus and minus zoom, 0 fits the map, t shows a table."
        >
          <g class="ar-map-world">
            <g>
              ${M.regions.map(
                (c) =>
                  html`<circle
                    class="ar-map-region"
                    data-empty="${String(!count[c.id])}"
                    cx="${n1(c.x)}"
                    cy="${n1(c.y)}"
                    r="${n1(c.r)}"
                  />`,
              )}
            </g>
            <g class="ar-map-edges">${links.map((l) => edge(l, M, conceptOf, slot))}</g>
            <g class="ar-map-dots">${rules.map((r) => dot(r, M))}</g>
            <g class="ar-map-labels">
              ${M.regions.map(
                (c) =>
                  html`<text
                    class="ar-map-label"
                    data-map-region="${c.id}"
                    x="${n1(c.x)}"
                    y="${n1(c.y - c.r - lg)}"
                    text-anchor="middle"
                  >
                    ${ctx.cName[c.id]} <tspan class="ar-map-n">${count[c.id] || 0}</tspan>
                  </text>`,
              )}
            </g>
          </g>
        </svg>
        ${AR.ZoomControls({ label: 'Map zoom', centre: !!(ctx.selected && M.pos[ctx.selected]) })}
      </div>`;
    },
    mount(ctx) {
      if (S.ro) S.ro.disconnect();
      S.ro = null;
      const svg = $map();
      if (!svg) return;
      Z.attach(svg);
      AR.hits(svg, '.ar-map-dot', '.ar-map-world');
      Z.set(Z.view && Z.view.user ? Z.view : initialView(svg));
      paint(ctx);
      if (S.kbd)
        svg
          .querySelector(`.ar-map-dot[data-id="${CSS.escape(S.kbd)}"]`)
          ?.setAttribute('data-kbd', 'true');
      bind(svg, ctx);
      S.ro = new ResizeObserver(() => {
        if (!$map()) return;
        if (!Z.view.user) Z.set(initialView(svg));
        else if (ctx.selected) keepInView(ctx.selected);
      });
      S.ro.observe(svg);
    },
    onSelect(id, ctx) {
      paint(ctx);
      centreButton(ctx);
      if (id) keepInView(id);
    },
    onClick(e, ctx) {
      const t = e.target;
      const kind = t.closest('[data-act="map-kind"]');
      if (kind && kind.getAttribute('aria-disabled') === 'true') return true;
      if (kind) {
        const k = kind.dataset.kind;
        S.kinds.has(k) ? S.kinds.delete(k) : S.kinds.add(k);
        return true;
      }
      if (t.closest('[data-act="map-table"]')) {
        S.table = !S.table;
        return true;
      }
      const svg = $map();
      if (
        AR.zoomPress(e, Z, () => {
          const p = ctx.selected && S.M.pos[ctx.selected];
          if (p) Z.centre(p[0], p[1]);
        })
      )
        return true;
      const label = t.closest('[data-map-region]');
      if (label && svg) {
        const c = S.M.regions.find((x) => x.id === label.dataset.mapRegion);
        const { width, height } = svg.getBoundingClientRect();
        const pad = px('map-fit-pad');
        const k = Math.min(width - pad * 2, height - pad * 2) / (c.r * 2 + px('map-label-band'));
        const [lo, hi] = Z.limits();
        const kk = Math.max(lo, Math.min(hi, k));
        Z.set({ k: kk, tx: width / 2 - c.x * kk, ty: height / 2 - c.y * kk, user: true });
        return true;
      }
      return false;
    },
    onKey(e, ctx) {
      if (e.key === 't') {
        S.table = !S.table;
        ctx.render();
        if (!S.table) $map()?.focus();
        return true;
      }
      const svg = $map();
      if (svg && AR.zoomKey(e, Z)) return true;
      if (!svg || document.activeElement !== svg) return false;
      const dirs = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] };
      const ids = [...svg.querySelectorAll('.ar-map-dot')].map((d) => d.dataset.id);
      if (!ids.length) return false;
      const P = S.M.pos;
      if (dirs[e.key]) {
        const from =
          S.kbd && ids.includes(S.kbd)
            ? S.kbd
            : ctx.selected && ids.includes(ctx.selected)
              ? ctx.selected
              : null;
        if (!from) {
          setKbd(
            ids.reduce((m, id) => ((S.M.degree[id] || 0) > (S.M.degree[m] || 0) ? id : m), ids[0]),
            ctx,
          );
          return true;
        }
        const [ux, uy] = dirs[e.key];
        const [fx, fy] = P[from];
        let best = null;
        let score = Infinity;
        for (const id of ids) {
          if (id === from) continue;
          const dx = P[id][0] - fx;
          const dy = P[id][1] - fy;
          const along = dx * ux + dy * uy;
          if (along <= 0) continue;
          const s = along + Math.abs(dx * uy - dy * ux) * OFF_AXIS;
          if (s < score) {
            score = s;
            best = id;
          }
        }
        if (best) setKbd(best, ctx);
        return true;
      }
      if ((e.key === 'Enter' || e.key === ' ') && S.kbd) {
        const k = S.kbd;
        ctx.select(k);
        $map()?.focus();
        return true;
      }
      return false;
    },
  });

  /** A rule's tooltip on the Map: AR.RuleTip, with its links drawn on the map. */
  function ruleTip(ctx, id) {
    const r = ctx.byId[id];
    if (!r) return null;
    const now = ctx.asOf.ruleAt(id) || r;
    return AR.RuleTip({
      id,
      status: now.status,
      concept: ctx.cName[r.concept] || r.concept,
      statement: now.statement,
      links: (S.M && S.M.degree[id]) || 0,
    });
  }
  /** The points' tooltips (the shared one) and the keyboard cursor; pan and zoom are AR.zoom's. */
  function bind(svg, ctx) {
    AR.tooltip.wire(svg, (t) => {
      if (svg.hasAttribute('data-dragging')) return null;
      const d = t.closest('.ar-map-dot');
      return d ? { el: d, content: ruleTip(ctx, d.dataset.id) } : null;
    });
    svg.addEventListener('blur', () => {
      svg.querySelector('.ar-map-dot[data-kbd]')?.removeAttribute('data-kbd');
      S.kbd = null;
    });
  }
})();
