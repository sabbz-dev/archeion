// The Agenda tab (ADR 0008, decision 7): every event in the page's range of the rules
// that pass the filters, newest first, grouped by day or by release, in pages. By
// release lists only the releases with events in the range, and marks one whose
// events run past either end of the range "partly in range".
// Each row opens its rule in the panel; j and k step through the rules in the
// order their first event is listed.
(() => {
  /** Events shown before "Show more", and how many each press adds. */
  const PAGE = 200; // literal-ok: a list length, not a size
  let group = null;
  let limit = PAGE;
  /** What the list was last drawn for; a change starts again at the first page. */
  let drawnFor = '';
  /** Set when the list starts again at its first page, so mount() scrolls back to the top. */
  let restarted = false;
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

  Rules.view({
    id: 'agenda',
    label: 'Agenda',
    key: '2',
    order: 20, // literal-ok: tab order
    head(ctx) {
      const n = eventsOf(ctx).length;
      return {
        sub: `${n} event${n === 1 ? '' : 's'}`,
        controls: AR.Tabs({
          items: [
            { id: 'day', label: 'By day' },
            { id: 'release', label: 'By release' },
          ],
          selected: groupOf(ctx),
          role: 'radio',
          key: 'g',
          label: 'Group the events',
        }),
      };
    },
    render(ctx) {
      const { html, md } = AR;
      const g = groupOf(ctx);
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
      const groupKey = (e) => {
        if (g === 'day') return e.date;
        if (e.type === 'shipped') return e.ref;
        const rel = RELEASES.find((x) => x.date >= e.date);
        return rel ? rel.tag : UNRELEASED;
      };
      const counts = new Map();
      for (const x of evs) {
        const k = groupKey(x.e);
        counts.set(k, (counts.get(k) || 0) + 1);
      }
      const shown = evs.slice(0, limit);
      const order = [];
      const seen = new Set();
      const groups = [];
      for (const x of shown) {
        const k = groupKey(x.e);
        if (!groups.length || groups[groups.length - 1].k !== k) groups.push({ k, rows: [] });
        groups[groups.length - 1].rows.push(x);
        if (!seen.has(x.r.id)) {
          seen.add(x.r.id);
          order.push(x.r.id);
        }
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
        if (g === 'day') return ctx.fmtLong(k);
        const part = partly(k) ? html`<span class="ar-agenda-partly">partly in range</span>` : '';
        if (k === UNRELEASED) return html`Not released yet${part}`;
        const rel = RELEASES.find((x) => x.tag === k);
        return html`${ctx.refLabel(k)}${rel ? html`<span class="ar-agenda-when">${ctx.fmtLong(rel.date)}</span>` : ''}${part}`;
      };
      const row = ({ r, e }) =>
        html`<button
          type="button"
          class="ar-agenda-row"
          data-id="${r.id}"
          aria-current="${String(ctx.selected === r.id)}"
        >
          <span class="ar-agenda-type"
            ><span
              class="ar-agenda-fam"
              data-tone="${ctx.EVENT_TONE[e.type] || 'off'}"
              aria-hidden="true"
            ></span
            >${ctx.eventLabel(e.type)}</span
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
      const left = evs.length - shown.length;
      return html`<div class="ar-agenda">
        ${groups.map(
          ({ k, rows }) =>
            html`<section class="ar-agenda-group" aria-label="${g === 'day' ? ctx.fmtLong(k) : k}">
              <h3 class="ar-agenda-head">
                <span>${title(k)}</span
                ><span class="ar-agenda-n"
                  >${counts.get(k)} event${counts.get(k) === 1 ? '' : 's'}</span
                >
              </h3>
              ${rows.map(row)}
            </section>`,
        )}
        ${
          left > 0
            ? html`<button type="button" class="ar-agenda-more" data-act="agenda-more">
                Show ${Math.min(PAGE, left)} more of ${left}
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
      if (e.target.closest('[data-act="agenda-more"]')) {
        limit += PAGE;
        ctx.render();
        return true;
      }
      return false;
    },
  });
})();
