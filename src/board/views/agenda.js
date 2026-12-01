// The Agenda tab (ADR 0008, decision 7): every event in the page's range of the rules
// that pass the filters, newest first, grouped by day or by release, in pages. By
// release lists only the releases with events in the range, and marks one whose
// events run past either end of the range "partly in range".
// Pages: By day shows one calendar month at a time (the newest by default); By release
// shows up to MAX_GROUPS releases at a time. A pager in the head steps through them
// (`,` and `.` too). Each group is an accordion, collapsed by default; its header counts
// its events by type and in all, and an open group with more than the smallest page size
// of events shows them a page at a time with a pager of its own, whose page size (one
// for the whole Agenda, remembered) can be changed. The open groups are remembered, per grouping, like the
// Board's open concepts. Each row opens its rule in the panel; j and k step through the
// rules of the events shown, in the order their first event is listed.
(() => {
  /** The most groups a page holds: a month's days, or as many releases. */
  const MAX_GROUPS = 31; // literal-ok: a list length, not a size
  /** The page sizes an open group offers, and the default: list lengths, not sizes. */
  const SIZES = [10, 25, 50, 100]; // literal-ok: list lengths, not sizes
  const DEFAULT_SIZE = 25; // literal-ok: a list length, not a size
  /** The events an open group shows at a time; one for the whole Agenda, remembered. */
  let size = null;
  const sizeOf = (ctx) => {
    if (size === null) {
      const n = Number(ctx.load('ar-agenda-size'));
      size = SIZES.includes(n) ? n : DEFAULT_SIZE;
    }
    return size;
  };
  let group = null;
  /** The page shown: a month ('2026-11') by day, a page index by release. */
  const page = { day: null, release: 0 };
  /** Each open group's own page of events, by group key; forgotten when the list changes. */
  let groupPage = new Map();
  /** What the list was last drawn for; a change forgets the groups' own pages. */
  let drawnFor = '';
  /** Set when the page changes, so mount() scrolls back to the top. */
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
  const monthOf = (day) => day.slice(0, 7); // literal-ok: 'YYYY-MM' of an ISO date
  const monthName = (m) =>
    new Date(m + '-01T00:00:00').toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });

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

  /**
   * The pages of the grouped events, newest first: [{ id, groups }]. By day, one per
   * month with events; by release, MAX_GROUPS releases each.
   */
  function pagesOf(g, groups) {
    const pages = [];
    if (g === 'day') {
      for (const x of groups) {
        const id = monthOf(x.k);
        if (!pages.length || pages[pages.length - 1].id !== id) pages.push({ id, groups: [] });
        pages[pages.length - 1].groups.push(x);
      }
    } else
      for (let i = 0; i < groups.length; i += MAX_GROUPS)
        pages.push({ id: pages.length, groups: groups.slice(i, i + MAX_GROUPS) });
    return pages;
  }

  /** The page shown, falling back to the newest when the one shown has gone. */
  function current(ctx) {
    const g = groupOf(ctx);
    const pages = pagesOf(g, groupsOf(ctx, g, eventsOf(ctx)));
    let i = pages.findIndex((p) => p.id === page[g]);
    if (i < 0) {
      i = 0;
      page[g] = pages.length ? pages[0].id : null;
    }
    return { g, pages, i };
  }

  /** Moves to the page `by` steps older (1) or newer (-1); false at either end. */
  function step(ctx, by) {
    const { g, pages, i } = current(ctx);
    const to = pages[i + by];
    if (!to) return false;
    page[g] = to.id;
    restarted = true;
    return true;
  }

  const groupName = (ctx, g, k) =>
    g === 'day' ? ctx.fmtLong(k) : k === UNRELEASED ? 'Not released yet' : ctx.refLabel(k);

  Rules.view({
    id: 'agenda',
    label: 'Agenda',
    key: '2',
    order: 20, // literal-ok: tab order
    group: 'time',
    head(ctx) {
      const { g, pages, i } = current(ctx);
      const n = eventsOf(ctx).length;
      const p = pages[i];
      // Newest pages come first, so "previous" (older) goes forward through the list.
      const text = !p
        ? 'No events'
        : g === 'day'
          ? monthName(p.id)
          : p.groups.length === 1
            ? groupName(ctx, g, p.groups[0].k)
            : `${groupName(ctx, g, p.groups[0].k)} – ${groupName(ctx, g, p.groups[p.groups.length - 1].k)}`;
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
        })}${AR.Pager({
          label: g === 'day' ? 'Month' : 'Releases',
          text,
          'data-tip': pages.length ? `Page ${i + 1} of ${pages.length}` : null,
          prev: pages[i + 1] ? { 'data-act': 'agenda-older' } : null,
          next: i > 0 ? { 'data-act': 'agenda-newer' } : null,
          keys: ', .',
        })}${AR.Button({
          label: openSet(ctx, g).size ? 'Collapse all' : 'Expand all',
          attrs: { 'data-act': 'agenda-collapse-all' },
        })}`,
      };
    },
    render(ctx) {
      const { html, md } = AR;
      const { g, pages, i } = current(ctx);
      const opens = openSet(ctx, g);
      const evs = eventsOf(ctx);
      const key = [g, ctx.state.query, ctx.range.from, ctx.range.to, evs.length].join('|');
      if (key !== drawnFor) {
        drawnFor = key;
        groupPage = new Map();
      }
      if (!evs.length) {
        ctx.setOrder([]);
        return html`<div class="ar-shell-empty">
          ${AR.EmptyState({ text: 'No events match.' })}
        </div>`;
      }
      const RELEASES = releasesOf(ctx.allRules);
      const per = sizeOf(ctx);
      const shown = pages[i].groups.map(({ k, rows }) => {
        const last = Math.max(0, Math.ceil(rows.length / per) - 1);
        const at = Math.min(groupPage.get(k) || 0, last);
        return { k, rows, at, last, visible: rows.slice(at * per, (at + 1) * per) };
      });
      const order = [];
      const seen = new Set();
      for (const { k, visible } of shown)
        if (opens.has(k))
          for (const { r } of visible)
            if (!seen.has(r.id)) {
              seen.add(r.id);
              order.push(r.id);
            }
      ctx.setOrder(order);
      // A release's events run from the day after the release before it to its own day;
      // when that stretch reaches past either end of the range, the group is partly in it.
      const partly = (k) => {
        if (g === 'day' || !ctx.range.on) return false;
        const j = k === UNRELEASED ? RELEASES.length : RELEASES.findIndex((x) => x.tag === k);
        const lo = j > 0 ? AR.range.addDays(RELEASES[j - 1].date, 1) : ctx.range.first;
        const hi = j < RELEASES.length ? RELEASES[j].date : ctx.range.last;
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
              html`<span class="ar-agenda-count" data-tip="${n.get(t)} ${t}"
                >${AR.EventIcon({ type: t })}${n.get(t)}</span
              >`,
          )}</span
        >`;
      };
      const row = ({ r, e }, n) =>
        html`<button
          type="button"
          class="ar-agenda-row"
          data-id="${r.id}"
          data-n="${n}"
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
      /** An open group's own pager, under its events, when they run past the smallest page. */
      const groupPager = ({ k, rows, at, last }) =>
        rows.length > SIZES[0]
          ? html`<div class="ar-agenda-pager">
              ${AR.Pager({
                label: `Events of ${groupName(ctx, g, k)}`,
                text: `${at * per + 1}–${Math.min(rows.length, (at + 1) * per)} of ${rows.length}`,
                prev: at > 0 ? { 'data-agenda-page': k, 'data-to': at - 1 } : null,
                next: at < last ? { 'data-agenda-page': k, 'data-to': at + 1 } : null,
                pages: {
                  current: at,
                  total: last + 1,
                  attrs: (n) => ({ 'data-agenda-page': k, 'data-to': n }),
                },
                sizes: {
                  options: SIZES,
                  current: per,
                  label: 'Events per page',
                  unit: 'per page',
                  attrs: { 'data-agenda-size': k },
                },
              })}
            </div>`
          : '';
      return html`<div class="ar-agenda">
        ${shown.map((x) => {
          const open = opens.has(x.k);
          return html`<section
            class="ar-agenda-group"
            data-group="${x.k}"
            aria-label="${groupName(ctx, g, x.k)}"
          >
            <h3 class="ar-agenda-head">
              <button
                type="button"
                class="ar-agenda-toggle"
                data-agenda-open="${x.k}"
                aria-expanded="${String(open)}"
              >
                ${AR.Disclose()}<span class="ar-agenda-name">${title(x.k)}</span
                >${byType(x.rows)}${AR.Pill({
                  text: String(x.rows.length),
                  tone: 'accent',
                  variant: 'count',
                })}
              </button>
            </h3>
            ${open ? html`${x.visible.map((v, j) => row(v, x.at * per + j))}${groupPager(x)}` : ''}
          </section>`;
        })}
      </div>`;
    },
    mount() {
      if (!restarted) return;
      restarted = false;
      const body = document.getElementById('view');
      if (body) body.scrollTop = 0;
    },
    onChange(e, ctx) {
      const sel = e.target.closest('[data-agenda-size]');
      if (!sel) return false;
      const k = sel.dataset.agendaSize;
      const was = sizeOf(ctx);
      const to = Number(sel.value);
      if (!SIZES.includes(to) || to === was) return true;
      // Each group lands on the page holding the first event it showed.
      const first = (groupPage.get(k) || 0) * was;
      for (const [key, at] of groupPage) groupPage.set(key, Math.floor((at * was) / to));
      size = to;
      ctx.save('ar-agenda-size', String(to));
      ctx.render();
      const box = document.querySelector(`[data-group="${CSS.escape(k)}"]`);
      const shownRow = box?.querySelector(`.ar-agenda-row[data-n="${first}"]`);
      const view = document.getElementById('view');
      if (shownRow && view) {
        const r = shownRow.getBoundingClientRect();
        const v = view.getBoundingClientRect();
        if (r.top < v.top || r.bottom > v.bottom) shownRow.scrollIntoView({ block: 'center' });
      }
      box?.querySelector('[data-agenda-size]')?.focus({ preventScroll: true });
      return true;
    },
    onKey(e, ctx) {
      if (e.key !== ',' && e.key !== '.') return false;
      if (step(ctx, e.key === ',' ? 1 : -1)) ctx.render();
      return true;
    },
    onClick(e, ctx) {
      const b = e.target.closest('[data-g]');
      if (b) {
        group = b.dataset.g;
        ctx.save('ar-agenda-group', group);
        restarted = true;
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
      const gp = e.target.closest('[data-agenda-page]');
      if (gp) {
        const k = gp.dataset.agendaPage;
        groupPage.set(k, Number(gp.dataset.to));
        ctx.render();
        // Keep the group's header in view, so its next page starts where the reader is.
        const again = document.querySelector(`[data-agenda-open="${CSS.escape(k)}"]`);
        again?.scrollIntoView({ block: 'nearest' });
        // Focus stays on the step pressed, or on the page's number when a number was.
        const mine = `[data-agenda-page="${CSS.escape(k)}"]`;
        const btn = [
          ...document.querySelectorAll(
            gp.dataset.dir
              ? `${mine}[data-dir="${gp.dataset.dir}"]:not(:disabled)`
              : `${mine}[aria-current="page"]`,
          ),
        ].find((b) => b.offsetParent !== null);
        (btn || again)?.focus({ preventScroll: true });
        return true;
      }
      if (e.target.closest('[data-act="agenda-collapse-all"]')) {
        // Expand all opens the groups on the page shown; Collapse all closes every group.
        const { g, pages, i } = current(ctx);
        const set = openSet(ctx, g);
        const keys = set.size || !pages[i] ? [] : pages[i].groups.map((x) => x.k);
        set.clear();
        for (const k of keys) set.add(k);
        remember(ctx, g);
        return true;
      }
      if (e.target.closest('[data-act="agenda-older"]')) return step(ctx, 1);
      if (e.target.closest('[data-act="agenda-newer"]')) return step(ctx, -1);
      return false;
    },
  });
})();
