// The Agenda tab (ADR 0008, decision 7): every event in the page's range of the rules
// that pass the filters, newest first, grouped by day or by release, in pages. By
// release lists only the releases with events in the range, and marks one whose
// events run past either end of the range "partly in range".
// Each group is an accordion, collapsed by default; its header counts its events by
// type and in all. The open groups are remembered, per grouping, like the Board's
// open concepts. Each row opens its rule in the panel; j and k step through the rules
// of the open groups in the order their first event is listed.
(() => {
  /** Groups shown before "Show more", and how many each press adds. */
  const PAGE = 60; // literal-ok: a list length, not a size
  let group = null;
  let limit = PAGE;
  /** What the list was last drawn for; a change starts again at the first page. */
  let drawnFor = '';
  /** Set when the list starts again at its first page, so mount() scrolls back to the top. */
  let restarted = false;
  /** The open groups, by grouping; kept in memory, and remembered where the browser allows. */
  const opened = {};
  const storeKey = (g) => `ar-agenda-open-${g}`;
  const openSet = (ctx, g) =>
    (opened[g] ??= new Set((ctx.load(storeKey(g)) || '').split(',').filter(Boolean)));
  const remember = (ctx, g) => ctx.save(storeKey(g), [...openSet(ctx, g)].join(','));
  // Releases, from the shipped events: an event belongs to the first release dated on or after it.
  let releases = null;
  const releasesOf = (rules) =>
    (releases ??= [
      ...new Map(
        rules.flatMap((r) =>
          r.events.filter((e) => e.type === 'shipped').map((e) => [e.ref, e.date]),
        ),
      ).entries(),
    ]
      .map(([tag, date]) => ({ tag, date }))
      .sort((a, b) => a.date.localeCompare(b.date) || a.tag.localeCompare(b.tag)));
  const groupOf = (ctx) =>
    (group ??= ctx.load('ar-agenda-group') === 'release' ? 'release' : 'day');
  const UNRELEASED = 'unreleased';

  /** Every event of the filtered rules, newest first. */
  function eventsOf(ctx) {
    const evs = [];
    for (const r of ctx.rules)
      for (const e of r.events) if (ctx.range.has(e.date)) evs.push({ r, e });
    evs.sort((a, b) => b.e.date.localeCompare(a.e.date) || a.r.id.localeCompare(b.r.id));
    return evs;
  }

  /** The events in groups, newest group first: [{ k, rows }]. */
  function groupsOf(ctx, g, evs) {
    const RELEASES = releasesOf(ctx.allRules);
    const keyOf = (e) => {
      if (g === 'day') return e.date;
      if (e.type === 'shipped') return e.ref;
      const rel = RELEASES.find((x) => x.date >= e.date);
      return rel ? rel.tag : UNRELEASED;
    };
    const groups = [];
    const at = new Map();
    for (const x of evs) {
      const k = keyOf(x.e);
      if (!at.has(k)) {
        at.set(k, groups.length);
        groups.push({ k, rows: [] });
      }
      groups[at.get(k)].rows.push(x);
    }
    return groups;
  }

  Rules.view({
    id: 'agenda',
    label: 'Agenda',
    key: '2',
    order: 20, // literal-ok: tab order
    head(ctx) {
      const g = groupOf(ctx);
      const n = eventsOf(ctx).length;
      return {
        sub: `${n} event${n === 1 ? '' : 's'}`,
        controls: AR.html`${AR.Tabs({
          items: [
            { id: 'day', label: 'By day' },
            { id: 'release', label: 'By release' },
          ],
          selected: g,
          role: 'radio',
          key: 'g',
          label: 'Group the events',
        })}${AR.Button({
          label: openSet(ctx, g).size ? 'Collapse all' : 'Expand all',
          attrs: { 'data-act': 'agenda-collapse-all' },
        })}`,
      };
    },
    render(ctx) {
      const { html, md } = AR;
      const g = groupOf(ctx);
      const opens = openSet(ctx, g);
      const evs = eventsOf(ctx);
      const key = [g, ctx.state.query, ctx.range.from, ctx.range.to, evs.length].join('|');
      if (key !== drawnFor) {
        restarted = drawnFor !== '';
        drawnFor = key;
        limit = PAGE;
      }
      if (!evs.length) {
        ctx.setOrder([]);
        return html`<div class="ar-shell-empty">
          ${AR.EmptyState({ text: 'No events match.' })}
        </div>`;
      }
      const RELEASES = releasesOf(ctx.allRules);
      const all = groupsOf(ctx, g, evs);
      const shown = all.slice(0, limit);
      const order = [];
      const seen = new Set();
      for (const { k, rows } of shown)
        if (opens.has(k))
          for (const { r } of rows)
            if (!seen.has(r.id)) {
              seen.add(r.id);
              order.push(r.id);
            }
      ctx.setOrder(order);
      // A release's events run from the day after the release before it to its own day;
      // when that stretch reaches past either end of the range, the group is partly in it.
      const partly = (k) => {
        if (g === 'day' || !ctx.range.on) return false;
        const i = k === UNRELEASED ? RELEASES.length : RELEASES.findIndex((x) => x.tag === k);
        const lo = i > 0 ? AR.range.addDays(RELEASES[i - 1].date, 1) : ctx.range.first;
        const hi = i < RELEASES.length ? RELEASES[i].date : ctx.range.last;
        return lo < ctx.range.from || hi > ctx.range.to;
      };
      const title = (k) => {
        if (g === 'day') return html`<b class="ar-agenda-title">${ctx.fmtLong(k)}</b>`;
        const part = partly(k) ? html`<span class="ar-agenda-partly">partly in range</span>` : '';
        if (k === UNRELEASED) return html`<b class="ar-agenda-title">Not released yet</b>${part}`;
        const rel = RELEASES.find((x) => x.tag === k);
        return html`<b class="ar-agenda-title">${ctx.refLabel(k)}</b
          >${rel ? html`<span class="ar-agenda-when">${ctx.fmtLong(rel.date)}</span>` : ''}${part}`;
      };
      /** A group's events counted by type: an icon and a count for each type present. */
      const byType = (rows) => {
        const n = new Map();
        for (const { e } of rows) n.set(e.type, (n.get(e.type) || 0) + 1);
        const types = [
          ...AR.events.ORDER.filter((t) => n.has(t)),
          ...[...n.keys()].filter((t) => !AR.events.ORDER.includes(t)),
        ];
        return html`<span class="ar-agenda-counts"
          >${types.map(
            (t) =>
              html`<span class="ar-agenda-count" title="${n.get(t)} ${t}"
                >${AR.EventIcon({ type: t })}${n.get(t)}</span
              >`,
          )}</span
        >`;
      };
      const row = ({ r, e }) =>
        html`<button
          type="button"
          class="ar-agenda-row"
          data-id="${r.id}"
          aria-current="${String(ctx.selected === r.id)}"
        >
          <span class="ar-agenda-type"
            >${AR.EventIcon({ type: e.type })}${ctx.eventLabel(e.type)}</span
          >
          <span class="ar-agenda-what">
            <span class="ar-agenda-line"
              ><span class="ar-agenda-id">${r.id}</span
              ><span class="ar-agenda-concept">${ctx.cName[r.concept] || r.concept}</span
              ><span class="ar-agenda-src"
                >${g === 'release' ? ctx.fmtDate(e.date) + ' · ' : ''}${ctx.refLabel(e.ref)}</span
              ></span
            >
            <span class="ar-agenda-why">${md(e.why)}</span>
          </span>
        </button>`;
      const left = all.length - shown.length;
      const unit = g === 'day' ? 'days' : 'releases';
      return html`<div class="ar-agenda">
        ${shown.map(({ k, rows }) => {
          const open = opens.has(k);
          const name = g === 'day' ? ctx.fmtLong(k) : k === UNRELEASED ? 'Not released yet' : k;
          return html`<section class="ar-agenda-group" aria-label="${name}">
            <h3 class="ar-agenda-head">
              <button
                type="button"
                class="ar-agenda-toggle"
                data-agenda-open="${k}"
                aria-expanded="${String(open)}"
              >
                ${AR.Disclose()}<span class="ar-agenda-name">${title(k)}</span
                >${byType(rows)}${AR.Pill({
                  text: String(rows.length),
                  tone: 'accent',
                  variant: 'count',
                })}
              </button>
            </h3>
            ${open ? rows.map(row) : ''}
          </section>`;
        })}
        ${
          left > 0
            ? html`<button type="button" class="ar-agenda-more" data-act="agenda-more">
                Show ${Math.min(PAGE, left)} more of ${left} ${unit}
              </button>`
            : ''
        }
      </div>`;
    },
    mount() {
      if (!restarted) return;
      restarted = false;
      const body = document.getElementById('view');
      if (body) body.scrollTop = 0;
    },
    onClick(e, ctx) {
      const b = e.target.closest('[data-g]');
      if (b) {
        group = b.dataset.g;
        ctx.save('ar-agenda-group', group);
        ctx.render();
        return true;
      }
      const head = e.target.closest('[data-agenda-open]');
      if (head) {
        const g = groupOf(ctx);
        const set = openSet(ctx, g);
        const k = head.dataset.agendaOpen;
        set.has(k) ? set.delete(k) : set.add(k);
        remember(ctx, g);
        ctx.render();
        const again = document.querySelector(`[data-agenda-open="${CSS.escape(k)}"]`);
        again?.setAttribute('data-turned', '');
        again?.focus();
        return true;
      }
      if (e.target.closest('[data-act="agenda-collapse-all"]')) {
        const g = groupOf(ctx);
        const set = openSet(ctx, g);
        const keys = set.size ? [] : groupsOf(ctx, g, eventsOf(ctx)).map((x) => x.k);
        set.clear();
        for (const k of keys) set.add(k);
        remember(ctx, g);
        return true;
      }
      if (e.target.closest('[data-act="agenda-more"]')) {
        limit += PAGE;
        return true;
      }
      return false;
    },
  });
})();
