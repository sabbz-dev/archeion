// The date range (ADR 0008, amended 2026-11-30): one slider with a start and an end
// handle over a registry's history. `AR.range` is the date arithmetic, with no DOM:
// the axis (from the first event day to the last, in day, week or month buckets by
// the span), picking a date from a point on the track (a whole bucket, snapped to a
// release within half a bucket), stepping a bucket or a release at a time, the
// readout's labels, and the URL's `from` and `to`. `AR.RangeSlider` draws the
// slider; `AR.range.update` moves its handles and `AR.range.attach` drives it with
// the pointer and the keyboard. Positions are fractions of the track, written as
// custom properties; sizes come from tokens.
(function (AR) {
  const { html, attrs } = AR;

  const DAY_MS = 86400000; // literal-ok: milliseconds in a day
  /** The longest spans that still step by days, then by weeks (ADR 0008, amended 2026-11-30). */
  const DAY_SPAN = 92; // literal-ok: days
  const WEEK_SPAN = 730; // literal-ok: days, two years
  const WEEK = 7; // literal-ok: days in a week
  const MONTHS = [
    'Jan',
    'Feb',
    'Mar',
    'Apr',
    'May',
    'Jun',
    'Jul',
    'Aug',
    'Sep',
    'Oct',
    'Nov',
    'Dec',
  ];
  const ISO = /^\d{4}-\d{2}-\d{2}$/;

  /** Days since 1970-01-01 for a YYYY-MM-DD date. */
  const dayNum = (d) => Math.round(Date.parse(d + 'T00:00:00Z') / DAY_MS);
  const fromNum = (n) => new Date(n * DAY_MS).toISOString().slice(0, 10); // literal-ok: the YYYY-MM-DD prefix
  const addDays = (d, n) => fromNum(dayNum(d) + n);
  const valid = (d) => typeof d === 'string' && ISO.test(d) && !Number.isNaN(Date.parse(d));
  const parts = (d) => d.split('-').map(Number);

  /** The bucket size for a span of days: day steps, then week steps, then month steps. */
  const kindFor = (span) => (span <= DAY_SPAN ? 'day' : span <= WEEK_SPAN ? 'week' : 'month');

  /** The first day of `d`'s bucket: the day itself, its week's Monday, or its month's first. */
  function bucketStart(d, kind) {
    if (kind === 'week') {
      const dow = new Date(d + 'T00:00:00Z').getUTCDay();
      return addDays(d, -((dow + WEEK - 1) % WEEK));
    }
    if (kind === 'month') return d.slice(0, 8) + '01'; // literal-ok: "YYYY-MM-", then the first
    return d;
  }
  /** The last day of `d`'s bucket. */
  function bucketEnd(d, kind) {
    if (kind === 'week') return addDays(bucketStart(d, kind), WEEK - 1);
    if (kind === 'month') {
      const [y, m] = parts(d);
      return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10); // literal-ok: the YYYY-MM-DD prefix
    }
    return d;
  }

  /**
   * The axis for a history: `first` and `last` (YYYY-MM-DD), the event `dates` (for the
   * histogram) and the `releases` ({ date, label }). Buckets are clamped to the span, so the
   * first starts on `first` and the last ends on `last`.
   */
  function axis({ first, last, dates = [], releases = [] }) {
    const span = dayNum(last) - dayNum(first);
    const kind = kindFor(span);
    const buckets = [];
    for (let d = first; d <= last; d = addDays(bucketEnd(d, kind), 1)) {
      const end = bucketEnd(d, kind);
      buckets.push({ start: d, end: end > last ? last : end, n: 0 });
    }
    const at = (d) => {
      let lo = 0;
      let hi = buckets.length - 1;
      while (lo < hi) {
        const mid = (lo + hi + 1) >> 1;
        if (buckets[mid].start <= d) lo = mid;
        else hi = mid - 1;
      }
      return lo;
    };
    for (const d of dates) if (d >= first && d <= last) buckets[at(d)].n++;
    const rel = releases
      .filter((r) => r.date >= first && r.date <= last)
      .sort((a, b) => a.date.localeCompare(b.date));
    return { first, last, kind, days: span + 1, buckets, releases: rel, bucketAt: at };
  }

  /** Where a date sits on the track, 0 to 1: a start at its day's left edge, an end at its right. */
  const pos = (ax, d, edge) => (dayNum(d) - dayNum(ax.first) + (edge === 'end' ? 1 : 0)) / ax.days;
  const clampDate = (ax, d) => (d < ax.first ? ax.first : d > ax.last ? ax.last : d);

  /**
   * The date a handle takes at `x` (0 to 1 along the track): the start or the end of the
   * bucket under it, or a release's own day when one is within half a bucket of `x`.
   */
  function pick(ax, x, edge) {
    const at = Math.max(0, Math.min(1, x)) * ax.days;
    const day = Math.max(
      0,
      Math.min(ax.days - 1, edge === 'end' ? Math.ceil(at) - 1 : Math.floor(at)),
    );
    const b = ax.buckets[ax.bucketAt(fromNum(dayNum(ax.first) + day))];
    const half = (dayNum(b.end) - dayNum(b.start) + 1) / 2;
    let best = null;
    for (const r of ax.releases) {
      const mid = dayNum(r.date) - dayNum(ax.first) + 1 / 2;
      const off = Math.abs(mid - at);
      if (off <= half && (!best || off < best.off)) best = { off, date: r.date };
    }
    if (best) return best.date;
    return edge === 'end' ? b.end : b.start;
  }

  /** One bucket on from `d` (dir -1 or 1): the next bucket's start for a start handle, its end for an end. */
  function step(ax, d, edge, dir) {
    const i = ax.bucketAt(d);
    const b = ax.buckets[i];
    const key = edge === 'end' ? 'end' : 'start';
    if (d !== b[key] && ((dir < 0 && edge !== 'end') || (dir > 0 && edge === 'end'))) return b[key];
    const j = Math.max(0, Math.min(ax.buckets.length - 1, i + dir));
    return ax.buckets[j][key];
  }

  /** The next release day after `d` (dir 1) or before it (dir -1), or `d` when there's none. */
  function release(ax, d, dir) {
    const list = dir > 0 ? ax.releases : [...ax.releases].reverse();
    const r = list.find((x) => (dir > 0 ? x.date > d : x.date < d));
    return r ? r.date : d;
  }

  const dayLabel = (d) => {
    const [y, m, day] = parts(d);
    return `${day} ${MONTHS[m - 1]} ${y}`;
  };
  /**
   * A handle's readout: a release's own label on a release day; "Week of 16 Nov 2026" or
   * "Nov 2026" on a whole week or month bucket's edge; otherwise the day.
   */
  function label(ax, d, edge) {
    const rel = ax.releases.find((r) => r.date === d);
    if (rel) return `${rel.label} · ${dayLabel(d).replace(/ \d+$/, '')}`;
    if (ax.kind !== 'day') {
      const b = ax.buckets[ax.bucketAt(d)];
      const whole = edge === 'end' ? d === b.end : d === b.start;
      if (whole && ax.kind === 'week') return `Week of ${dayLabel(bucketStart(d, 'week'))}`;
      if (whole && ax.kind === 'month') {
        const [y, m] = parts(d);
        return `${MONTHS[m - 1]} ${y}`;
      }
    }
    return dayLabel(d);
  }

  /** A short span for summaries: "17–23 Nov", "28 Nov – 3 Dec", "28 Dec 2026 – 3 Jan 2027". */
  function span(from, to) {
    const [y1, m1, d1] = parts(from);
    const [y2, m2, d2] = parts(to);
    if (from === to) return `${d1} ${MONTHS[m1 - 1]}`;
    if (y1 === y2 && m1 === m2) return `${d1}–${d2} ${MONTHS[m2 - 1]}`;
    if (y1 === y2) return `${d1} ${MONTHS[m1 - 1]} – ${d2} ${MONTHS[m2 - 1]}`;
    return `${dayLabel(from)} – ${dayLabel(to)}`;
  }

  /**
   * The range in a URL's query: `from` and `to` as YYYY-MM-DD, each left out at its default
   * (the first and the last day). Invalid or out-of-span dates are dropped or clamped; a
   * start after the end is dropped.
   */
  function parse(search, ax) {
    const q = new URLSearchParams(search || '');
    const read = (k) => {
      const v = q.get(k);
      return valid(v) ? clampDate(ax, v) : null;
    };
    let from = read('from');
    let to = read('to');
    if (from === ax.first) from = null;
    if (to === ax.last) to = null;
    if (from && to && from > to) from = null;
    return { from, to };
  }
  /** The query string for a range, keeping any other parameters; '' when the range is the default. */
  function serialise(search, r) {
    const q = new URLSearchParams(search || '');
    for (const k of ['from', 'to']) {
      if (r[k]) q.set(k, r[k]);
      else q.delete(k);
    }
    const s = q.toString();
    return s ? '?' + s : '';
  }

  // --- The slider -----------------------------------------------------------------
  const pct = (x) => `${(x * 100).toFixed(3)}%`; // literal-ok: a fraction as a percentage
  const frac = (x) => x.toFixed(3); // literal-ok: decimal places, not a size

  /**
   * The two-handle slider. Each handle is its own role="slider" (start, then end); the
   * filled span between them, the release ticks and a histogram of events per bucket sit
   * on the track, inside a rail inset by half a handle and its focus ring, so neither
   * reaches past the slider's box at either end. The bars' heights are square roots of their share of the busiest bucket,
   * so a quiet day still shows beside a release day. `from` and `to` are dates on the axis.
   */
  function RangeSlider({ id, label: name, ax, from, to, text }) {
    const max = Math.max(...ax.buckets.map((b) => b.n), 1);
    const handle = (edge, d) =>
      html`<span
        class="ar-range-handle"
        role="slider"
        tabindex="0"
        ${attrs({
          id: `${id}-${edge}`,
          'data-h': edge,
          'aria-label': edge === 'from' ? 'Start' : 'End',
          'aria-valuemin': '0',
          'aria-valuemax': String(ax.days - 1),
          'aria-valuenow': String(dayNum(d) - dayNum(ax.first)),
          'aria-valuetext': text(edge, d),
        })}
      ></span>`;
    return html`<div
      class="ar-range"
      role="group"
      ${attrs({
        id,
        'aria-label': name,
        style: `--ar-range-a: ${pct(pos(ax, from, 'start'))}; --ar-range-b: ${pct(pos(ax, to, 'end'))}`,
      })}
    >
      <div class="ar-range-rail">
        <div class="ar-range-hist" aria-hidden="true">
          ${ax.buckets.map((b) =>
            b.n
              ? html`<i
                  style="${`--ar-range-l: ${pct(pos(ax, b.start, 'start'))}; --ar-range-w: ${pct(pos(ax, b.end, 'end') - pos(ax, b.start, 'start'))}; --ar-range-v: ${frac(Math.sqrt(b.n / max))}`}"
                ></i>`
              : '',
          )}
        </div>
        <div class="ar-range-track" aria-hidden="true">
          <span class="ar-range-fill"></span>
          ${ax.releases.map(
            (r) =>
              html`<i
                class="ar-range-tick"
                data-tip="${r.label}"
                style="${`--ar-range-at: ${pct((pos(ax, r.date, 'start') + pos(ax, r.date, 'end')) / 2)}`}"
              ></i>`,
          )}
        </div>
        ${handle('from', from)}${handle('to', to)}
      </div>
    </div>`;
  }

  /** Moves a drawn slider's handles to `from` and `to`, and updates what assistive tech reads. */
  function update(el, ax, from, to, text) {
    el.style.setProperty('--ar-range-a', pct(pos(ax, from, 'start')));
    el.style.setProperty('--ar-range-b', pct(pos(ax, to, 'end')));
    for (const [edge, d] of [
      ['from', from],
      ['to', to],
    ]) {
      const h = el.querySelector(`[data-h="${edge}"]`);
      if (!h) continue;
      h.setAttribute('aria-valuenow', String(dayNum(d) - dayNum(ax.first)));
      h.setAttribute('aria-valuetext', text(edge, d));
    }
  }

  /**
   * Drives a drawn slider. `get()` returns { from, to } (dates); `set(from, to, final)` is
   * called with the new range, `final` false while a handle is dragged and true when it's
   * let go or moved by a key. Dragging one handle fades the other (data-drag on the slider);
   * a press on the track moves the nearer handle. The handles can meet but never cross.
   * Keys: arrows a bucket, Shift+arrow the next release, Home and End the first and last day.
   */
  function attach(el, ax, get, set) {
    const place = (edge, d) => {
      const r = get();
      if (edge === 'from') set(d > r.to ? r.to : d, r.to);
      else set(r.from, d < r.from ? r.from : d);
    };
    let drag = null;
    const xOf = (ev) => {
      const t = el.querySelector('.ar-range-track').getBoundingClientRect();
      return (ev.clientX - t.left) / (t.width || 1);
    };
    const move = (ev, final) => {
      const r = get();
      const d = pick(ax, xOf(ev), drag === 'from' ? 'start' : 'end');
      const next =
        drag === 'from' ? [d > r.to ? r.to : d, r.to] : [r.from, d < r.from ? r.from : d];
      set(next[0], next[1], final);
    };
    el.addEventListener('pointerdown', (ev) => {
      if (ev.button !== 0) return;
      const h = ev.target.closest('[data-h]');
      if (h) drag = h.dataset.h;
      else {
        const x = xOf(ev);
        const r = get();
        drag =
          Math.abs(x - pos(ax, r.from, 'start')) <= Math.abs(x - pos(ax, r.to, 'end'))
            ? 'from'
            : 'to';
      }
      el.dataset.drag = drag;
      el.setPointerCapture(ev.pointerId);
      el.querySelector(`[data-h="${drag}"]`)?.focus();
      ev.preventDefault();
      move(ev, false);
    });
    el.addEventListener('pointermove', (ev) => {
      if (drag) move(ev, false);
    });
    const end = (ev) => {
      if (!drag) return;
      move(ev, true);
      drag = null;
      delete el.dataset.drag;
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', () => {
      drag = null;
      delete el.dataset.drag;
    });
    el.addEventListener('keydown', (ev) => {
      const h = ev.target.closest('[data-h]');
      if (!h) return;
      const edge = h.dataset.h;
      const r = get();
      const d = edge === 'from' ? r.from : r.to;
      const side = edge === 'from' ? 'start' : 'end';
      let next = null;
      if (ev.key === 'Home') next = ax.first;
      else if (ev.key === 'End') next = ax.last;
      else if (ev.key === 'ArrowLeft' || ev.key === 'ArrowDown')
        next = ev.shiftKey ? release(ax, d, -1) : step(ax, d, side, -1);
      else if (ev.key === 'ArrowRight' || ev.key === 'ArrowUp')
        next = ev.shiftKey ? release(ax, d, 1) : step(ax, d, side, 1);
      if (next === null) return;
      ev.preventDefault();
      ev.stopPropagation();
      place(edge, next);
    });
  }

  AR.range = {
    dayNum,
    addDays,
    kindFor,
    bucketStart,
    bucketEnd,
    axis,
    pos,
    pick,
    step,
    release,
    label,
    span,
    parse,
    serialise,
    update,
    attach,
  };
  AR.RangeSlider = RangeSlider;
})((globalThis.AR ??= {}));
