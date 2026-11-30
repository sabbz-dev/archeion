// The Board tab: concepts as columns, rules as cards (ADR 0005, decision 2, and the
// redesign). Each concept's column collapses. Cards show the status by shape and
// colour, "changed since" while As of shows an earlier day, the values as code, and
// the latest event. Selecting a card opens the rule panel. Every column starts
// collapsed; the header counts the shown rules by status.
(() => {
  /** The concepts whose columns are open; kept in memory, and remembered where the browser allows. */
  let opened = null;
  const openSet = (ctx) =>
    (opened ??= new Set((ctx.load('ar-board-open') || '').split(',').filter(Boolean)));
  const remember = (ctx) => ctx.save('ar-board-open', [...openSet(ctx)].join(','));

  /**
   * Lays the concepts out as masonry: as many lanes as fit `--ar-board-col`, each concept,
   * in order, going to the shortest lane. CSS columns balanced the lanes around one open
   * concept and left the others empty.
   */
  let watch = null;
  let laneCount = 0;
  const layout = (board) => {
    if (!board.isConnected) return;
    const style = getComputedStyle(board);
    const gap = parseFloat(style.columnGap) || 0;
    const inner =
      board.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    const probe = document.createElement('div');
    probe.className = 'ar-board-probe';
    board.append(probe);
    const col = probe.getBoundingClientRect().width;
    probe.remove();
    if (!board.isConnected || !col) return; // hidden, or another tab replaced it
    const n = Math.max(1, Math.floor((inner + gap) / (col + gap)));
    if (n === laneCount && board.querySelector('.ar-board-lane')) return;
    laneCount = n;
    const view = board.parentElement;
    const top = view ? view.scrollTop : 0;
    const concepts = [...board.querySelectorAll('.ar-board-concept')];
    board.replaceChildren();
    const lanes = Array.from({ length: n }, () => {
      const lane = document.createElement('div');
      lane.className = 'ar-board-lane';
      board.append(lane);
      return lane;
    });
    for (const c of concepts)
      lanes.reduce((a, b) => (b.offsetHeight < a.offsetHeight ? b : a)).append(c);
    if (view) view.scrollTop = top;
  };

  Rules.view({
    id: 'board',
    label: 'Board',
    key: '1',
    order: 10, // literal-ok: tab order
    head(ctx) {
      const { html } = AR;
      const open = openSet(ctx);
      const rules = ctx.rules;
      const total = ctx.asOf.on
        ? `${rules.length} rules as of ${ctx.fmtLong(ctx.asOf.point.date)}`
        : `${rules.length} rules in ${new Set(rules.map((r) => r.concept)).size} concepts`;
      const counts = ctx.STATUSES.map((s) => [
        s,
        rules.filter((r) => r.status === s).length,
      ]).filter(([, n]) => n);
      return {
        sub: html`${total}<span class="ar-board-counts"
            >${counts.map(
              ([s, n]) =>
                html`<span class="ar-board-count" title="${ctx.STATUS[s]}"
                  >${ctx.statusMark(s, true)}<b>${n}</b></span
                >`,
            )}</span
          >`,
        controls: AR.Button({
          label: open.size ? 'Collapse all' : 'Expand all',
          attrs: { 'data-act': 'board-collapse-all' },
        }),
      };
    },
    render(ctx) {
      const { html, md } = AR;
      const opens = openSet(ctx);
      const rules = ctx.rules;
      const order = [];
      const card = (r) => {
        const last = r.events[r.events.length - 1];
        const built = ctx.inForce(r);
        const ver = built
          ? 'in force since ' + ctx.refLabel(built.ref)
          : r.since
            ? 'since ' + r.since
            : r.target
              ? 'target ' + r.target
              : '';
        return AR.Card({
          as: 'button',
          dim: ctx.DIM.includes(r.status),
          attrs: { 'data-id': r.id, 'aria-current': String(ctx.selected === r.id) },
          top: [
            html`${ctx.statusMark(r.status)}<span class="ar-board-id" title="${r.id}"
                >${r.id}</span
              >`,
            html`<span class="ar-board-tags">
              ${r.changedSince ? AR.Badge({ text: 'changed since' }) : ''}${r.experimental ? AR.Pill({ text: 'experimental', tone: 'warn', variant: 'outline' }) : ''}${r.repo ? AR.Pill({ text: 'repo', variant: 'code' }) : ''}
            </span>`,
          ],
          body: html`<p class="ar-board-statement">${md(r.statement)}</p>
            ${
              r.values && r.values.length
                ? AR.Cluster({
                    gap: '2',
                    children: r.values.map((f) => AR.Pill({ text: f, variant: 'code' })),
                  })
                : ''
            }`,
          foot: [
            last
              ? `${r.events.length} event${r.events.length === 1 ? '' : 's'} · ${last.type} ${ctx.fmtDate(last.date)}`
              : '',
            ver,
          ],
        });
      };
      const columns = ctx.concepts
        .map((c) => ({ c, rs: rules.filter((r) => r.concept === c.id) }))
        .filter((x) => x.rs.length);
      for (const { c, rs } of columns) if (opens.has(c.id)) order.push(...rs.map((r) => r.id));
      ctx.setOrder(order);
      return html`<div class="ar-board">
        ${columns.map(({ c, rs }) => {
          const open = opens.has(c.id);
          return html`<section class="ar-board-concept" aria-label="${c.name}">
            <button
              type="button"
              class="ar-board-head"
              data-collapse="${c.id}"
              aria-expanded="${String(open)}"
            >
              <span class="ar-board-chev" aria-hidden="true">▸</span><b>${c.name}</b
              ><span class="ar-board-n">${rs.length}</span>
              <span class="ar-board-desc">${c.description}</span>
            </button>
            ${open ? html`<div class="ar-board-cards">${rs.map(card)}</div>` : ''}
          </section>`;
        })}
      </div>`;
    },
    mount() {
      watch?.disconnect();
      const board = document.querySelector('.ar-board');
      if (!board) return;
      laneCount = 0;
      layout(board);
      if (typeof ResizeObserver === 'function') {
        watch = new ResizeObserver(() => layout(board));
        watch.observe(board);
      }
    },
    onClick(e, ctx) {
      const col = e.target.closest('[data-collapse]');
      if (col) {
        const set = openSet(ctx);
        const id = col.dataset.collapse;
        set.has(id) ? set.delete(id) : set.add(id);
        remember(ctx);
        ctx.render();
        document.querySelector(`[data-collapse="${CSS.escape(id)}"]`)?.focus();
        return true;
      }
      if (e.target.closest('[data-act="board-collapse-all"]')) {
        const set = openSet(ctx);
        const all = set.size ? [] : ctx.concepts.map((c) => c.id);
        set.clear();
        for (const id of all) set.add(id);
        remember(ctx);
        return true;
      }
      return false;
    },
  });
})();
