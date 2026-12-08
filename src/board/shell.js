// The rules page's shell (ADR 0005 and the redesign): one main column at a time,
// with a two-row top bar (title, search and colour mode; then the tabs and As
// of), a filter drawer on the left that minimises to a rail, and one rule panel
// on the right shared by every tab. Each tab is a view module that registers
// itself with `Rules.view({...})` from views/; `Rules.start()` runs last.
// Views get everything through `ctx`.
//
// A view is {
//   id, label, key ('1'–'9', its shortcut), order, group (tabs that share one sit
//   together, with a divider before each new group),
//   render(ctx) → SafeHtml        the column's body
//   head?(ctx) → { title?, sub?, controls? }   the column's heading row
//   fill?: true                   the body doesn't scroll (a chart sizes itself)
//   mount?(ctx)                   after its HTML is in the page
//   onClick?(event, ctx) → true when handled
//   onKey?(event, ctx) → true when handled (chart keyboard paths, `t` for a table)
//   onChange?(event, ctx) → true when handled (a select in the view changed)
//   onSelect?(id, ctx)            the selected rule changed; repaint what shows it
//   panel?(rule, ctx) → { facts?: [[term, value]], sections?: [{ heading, body }] }
//                                 added to the rule panel, whichever tab is open
// }
// A view that lists rules calls ctx.setOrder(ids) in render(), so j and k step
// through them in the order they're shown.
const Rules = (() => {
  const { html, md, attrs } = AR;
  const DATA = /*RULES_DATA*/ null || {
    config: { title: 'Archeion', rulesDir: 'docs/rules', modes: ['light', 'dark'] },
    concepts: [],
    rules: [],
    refs: {},
    keywords: [],
    model: { symbols: {}, links: [], history: {}, points: [], sources: { health: [] } },
  };
  const CONCEPTS = DATA.concepts;
  const RULES = DATA.rules;
  const REFS = DATA.refs;
  const MODEL = DATA.model;
  const STATUS = {
    active: 'Active',
    decided: 'Decided',
    proposed: 'Proposed',
    rejected: 'Rejected',
    superseded: 'Superseded',
    withdrawn: 'Withdrawn',
  };
  const STATUSES = Object.keys(STATUS);
  const DEFAULT_ON = ['active', 'decided', 'proposed'];
  /** The tone each status and each event type is shown in. */
  const STATUS_TONE = {
    active: 'ok',
    decided: 'info',
    proposed: 'warn',
    withdrawn: 'off',
    rejected: 'off',
    superseded: 'gone',
  };
  const EVENT_TONE = {
    decided: 'info',
    amended: 'info',
    clarified: 'info',
    corrected: 'info',
    built: 'off',
    shipped: 'ok',
    proposed: 'warn',
    reopened: 'warn',
    rejected: 'danger',
    withdrawn: 'danger',
    removed: 'danger',
    superseded: 'danger',
  };
  const DIM = ['withdrawn', 'rejected', 'superseded'];
  /** The kinds of link between rules (src/model.ts), in the order the panel lists them. */
  const LINK_KINDS = [
    { id: 'related', label: 'Related' },
    { id: 'section', label: 'Same ADR section' },
    { id: 'symbol', label: 'Same symbol' },
    { id: 'code', label: 'Same code file' },
  ];
  /** The most rules the panel lists per kind of link. */
  const CONNECTED_CAP = 24; // literal-ok: a list length, not a size
  /** Below these widths the panel, then the drawer too, cover the page (shell.css matches them). */
  const PANEL_COVERS = '(max-width: 1180px)';
  const DRAWER_COVERS = '(max-width: 760px)';

  const byId = Object.fromEntries(
    RULES.flatMap((r) => [[r.id, r], ...(r.aliases || []).map((a) => [a, r])]),
  );
  const cName = Object.fromEntries(CONCEPTS.map((c) => [c.id, c.name]));
  const KEYWORDS = DATA.keywords || [];
  const kwById = Object.fromEntries(KEYWORDS.map((k) => [k.id, k]));
  const kwLabel = Object.fromEntries(KEYWORDS.map((k) => [k.id, k.label]));
  const linksOf = {};
  for (const l of MODEL.links || []) {
    if (!byId[l.a] || !byId[l.b]) continue;
    (linksOf[l.a] ||= []).push({ other: l.b, link: l });
    (linksOf[l.b] ||= []).push({ other: l.a, link: l });
  }
  const healthOf = {};
  const HEALTH = (MODEL.sources && MODEL.sources.health) || [];
  /** The rules each rule-listing health check names, for the drawer's Health filter. */
  const healthRules = {};
  for (const h of HEALTH) {
    if (h.rules) healthRules[h.id] = new Set(h.rules);
    for (const id of h.rules || []) (healthOf[id] ||= []).push(h);
  }

  const fmtDate = (d) =>
    new Date(d + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
  const fmtLong = (d) =>
    new Date(d + 'T00:00:00').toLocaleDateString('en-GB', {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  const refLabel = (ref) => (REFS[ref] ? REFS[ref].label : ref);
  const refHtml = (ref) => {
    const r = REFS[ref];
    return r && r.url
      ? html`<a class="ar-shell-ref" href="${r.url}" target="_blank" rel="noopener">${r.label}</a>`
      : html`<span class="ar-shell-ref">${refLabel(ref)}</span>`;
  };
  /** A ref to a document heading (an ADR, an RFC, a plan), as opposed to a PR, an issue or a tag. */
  const isDocRef = (ref) => /^[a-z][a-z0-9-]*\/[^#]+#./.test(ref) && !/#\d+$/.test(ref);
  const inForce = (r) => (r.repo ? r.events.find((e) => e.type === 'built') : undefined);
  const currentWhy = (r) => {
    for (let i = r.events.length - 1; i >= 0; i--) {
      const t = r.events[i].type;
      if (t === 'decided' || t === 'amended' || t === 'clarified') return r.events[i];
    }
    return undefined;
  };
  const statusMark = (status, label = false) => AR.Mark({ status, label });
  /** A withdrawn rule taken out after it held shows "Removed": `build` derives `removed` (ADR 0011, decision 6). */
  const statusPill = (r) =>
    AR.Pill({ text: r.removed ? 'Removed' : STATUS[r.status], tone: STATUS_TONE[r.status] });
  const eventLabel = (type) =>
    html`<span class="ar-shell-event" ${attrs({ 'data-tone': EVENT_TONE[type] })}>${type}</span>`;
  const load = (k) => {
    try {
      return localStorage.getItem(k);
    } catch (e) {
      return null;
    }
  };
  const save = (k, v) => {
    try {
      localStorage.setItem(k, v);
    } catch (e) {}
  };

  /** The drawer's open sections: Status and Concepts until the reader changes them, then remembered. */
  const SECTIONS_OPEN = ['status', 'concepts'];
  let openSections = null;
  const sectionsOpen = () => {
    if (openSections) return openSections;
    const saved = load('ar-filters-open');
    openSections = new Set(saved === null ? SECTIONS_OPEN : saved.split(',').filter(Boolean));
    return openSections;
  };

  // --- State -------------------------------------------------------------------
  // Every filter applies to every tab: the statuses, the concepts, one keyword, one
  // health check and the search. As of applies to every tab too.
  const state = {
    query: '',
    on: new Set(DEFAULT_ON),
    concepts: null,
    keyword: null,
    health: null,
    kwQuery: '',
    selected: null,
    /** The What changed list is open in the column, in place of the tab (As of only). */
    changes: false,
  };
  /**
   * The active filter items in each drawer section: the statuses turned on, the concepts
   * picked, the keyword, the Health check. The section badges show these, and every filter
   * count (the rail, the phone's Filters button) shows their total, so they can't drift.
   */
  const filterCounts = () => ({
    status: state.on.size,
    concepts: state.concepts ? state.concepts.size : 0,
    keywords: state.keyword ? 1 : 0,
    health: state.health ? 1 : 0,
  });
  const filterTotal = () => Object.values(filterCounts()).reduce((a, b) => a + b, 0);
  /** Whether any filter differs from the defaults: what "Clear every filter" would undo. */
  const filtersChanged = () =>
    !!(state.concepts || state.keyword || state.health) ||
    STATUSES.some((s) => state.on.has(s) !== DEFAULT_ON.includes(s));

  // --- The range (As of, amended 2026-11-30) -------------------------------------
  // One slider with a start and an end handle over the history, from the first day
  // with an event to the last (the model's points; the last is "today"). Each tab
  // shows the rules as they stood at the end, limited to those with an event in the
  // range; Agenda and Timeline show only the events in it. Each rule's snapshots come
  // from the build (model.history), so a day is a lookup: earlier wording comes from
  // `prev`, and only the statement and the status have a history. `range.from` and
  // `range.to` are null at their defaults (the first and the last day), and live in the
  // URL's query, never in local storage.
  const POINTS = MODEL.points || [];
  const HISTORY = MODEL.history || {};
  const TODAY = POINTS.length ? POINTS[POINTS.length - 1] : { id: 'today', date: '9999-12-31' };
  const FIRST = POINTS.length ? POINTS[0].date : TODAY.date;
  const LAST = TODAY.date;
  const AXIS = POINTS.length
    ? AR.range.axis({
        first: FIRST,
        last: LAST,
        dates: RULES.flatMap((r) => r.events.map((e) => e.date)),
        releases: POINTS.filter((p) => p.tag).map((p) => ({
          date: p.date,
          label: refLabel(p.tag),
        })),
      })
    : null;
  const range = { from: null, to: null };
  const FROM = () => range.from || FIRST;
  const TO = () => range.to || LAST;
  /** Whether either handle is off its default. */
  const rangeOn = () => !!(range.from || range.to);
  /** Whether the end is off the last day: the tabs then show the rules as they stood at the end. */
  const asOfOn = () => !!range.to;
  const inRange = (d) => d >= FROM() && d <= TO();
  /** A short name for the range: "17–23 Nov". */
  const spanText = () => AR.range.span(FROM(), TO());
  const edgeLabel = (edge, d) => AR.range.label(AXIS, d, edge === 'from' ? 'start' : 'end');
  /** The readout: "All time" at the default, else "17 Nov 2026 → today". */
  const rangeText = () =>
    rangeOn()
      ? `${edgeLabel('from', FROM())} → ${range.to ? edgeLabel('to', TO()) : 'today'}`
      : 'All time';
  const handleText = (edge, d) =>
    `${edge === 'from' ? 'Start' : 'End'}, ${edge === 'to' && d === LAST ? 'today' : edgeLabel(edge, d)}`;
  // The As of API views read: the end of the range, as the day the rules stood on.
  const point = () => (range.to ? { id: range.to, date: range.to } : TODAY);
  const pointLabel = (p) => (p.id === 'today' ? 'today' : edgeLabel('to', p.date));
  const snapshotAt = (id, date) => {
    let found;
    for (const s of HISTORY[id] || []) {
      if (s.date > date) break;
      found = s;
    }
    return found;
  };
  /**
   * The rule `r` as it stood at the end of `date`, or undefined if it didn't exist yet.
   * `changedSince` is true when its status or statement differs from today's.
   */
  function ruleOn(r, date) {
    if (date >= LAST) return r;
    const s = snapshotAt(r.id, date);
    if (!s) return undefined;
    const out = Object.assign({}, r, {
      status: s.status,
      statement: s.statement,
      events: r.events.filter((e) => e.date <= date),
      changedSince: s.status !== r.status || s.statement !== r.statement,
    });
    if (s.since) out.since = s.since;
    else {
      delete out.since;
      if (!r.target && r.since && (s.status === 'decided' || s.status === 'proposed'))
        out.target = r.since;
    }
    return out;
  }
  const ruleAt = (r, p) => ruleOn(r, p.date);
  const atCache = new Map();
  function rulesAt(date) {
    if (!atCache.has(date)) atCache.set(date, RULES.map((r) => ruleOn(r, date)).filter(Boolean));
    return atCache.get(date);
  }
  /** Whether a rule has an event in the range. */
  const touched = (r) => r.events.some((e) => inRange(e.date));
  let nowCache = { key: '', rules: RULES };
  /** The rules as they stood at the end of the range, with an event in it; every rule at the default. */
  function rulesNow() {
    if (!rangeOn()) return RULES;
    const key = FROM() + '|' + TO();
    if (nowCache.key !== key) {
      const base = range.to ? rulesAt(range.to) : RULES;
      nowCache = { key, rules: base.filter((r) => touched(byId[r.id] || r)) };
    }
    return nowCache.rules;
  }
  /**
   * The search's rules with no event in the range, so a rule asked for by name is never
   * hidden: each as it stood at the end, or as it is today when it didn't exist yet then.
   */
  function outsideRange() {
    if (!rangeOn() || !state.query) return [];
    return RULES.filter((r) => !touched(r))
      .map((r) => (range.to && ruleOn(r, range.to)) || r)
      .filter((r) => matches(r));
  }

  /**
   * Whether a rule passes the filters and the search. `ignoreKeyword` leaves the
   * keyword filter out, for a view that lays out every keyword (the keyword map);
   * `anyStatus` leaves the status filter out, for What changed and the drawer's status
   * counts; `anyConcept` leaves the concept filter out, for the drawer's concept counts.
   */
  function matches(r, opts) {
    if (!(opts && opts.anyStatus) && !state.on.has(r.status)) return false;
    if (state.concepts && !(opts && opts.anyConcept) && !state.concepts.has(r.concept))
      return false;
    if (
      state.keyword &&
      !(opts && opts.ignoreKeyword) &&
      !(r.keywords || []).includes(state.keyword)
    )
      return false;
    if (state.health && !(healthRules[state.health] && healthRules[state.health].has(r.id)))
      return false;
    if (!state.query) return true;
    const hay = [
      r.id,
      r.statement,
      r.knob,
      ...(r.code || []),
      ...(r.errors || []),
      ...(r.values || []),
      ...(r.aliases || []),
      ...(r.keywords || []).map((k) => kwLabel[k] || k),
      ...((MODEL.symbols || {})[r.id] || []),
      ...r.events.map((e) => e.ref + ' ' + refLabel(e.ref) + ' ' + e.why),
    ]
      .filter(Boolean)
      .join(' ')
      .toLowerCase();
    return state.query.split(/\s+/).every((w) => hay.includes(w));
  }
  const visible = () => rulesNow().filter((r) => matches(r));

  // --- What changed --------------------------------------------------------------
  // The net difference between the rules as they stood before the range and at its
  // end: rules new in the range, rules that ended in it (withdrawn, rejected or
  // superseded at the end but not before), other status changes, and wording changes.
  // A rule changed and changed back counts for nothing. With only the end moved, the
  // start is the first day itself, as the single As of slider compared before. The
  // rules at the end go through the concept, keyword, health and search filters but
  // not the status filter, which would hide every rule that ended. At the default
  // range there's nothing to compare, so it's hidden.
  const CHANGE_GROUPS = [
    { id: 'added', label: 'New in the range' },
    { id: 'ended', label: 'Ended in the range' },
    { id: 'status', label: 'Status changed' },
    { id: 'wording', label: 'Wording changed' },
  ];
  /** The day the range's changes are counted from: the day before the start, or the first day. */
  const baseline = () => (range.from ? AR.range.addDays(range.from, -1) : FIRST);
  /**
   * The net difference for each rule between `before` (its state on the baseline, or
   * undefined) and `after` (its state at the end): the group it falls in, or null.
   */
  function changeOf(before, after) {
    if (!after) return null;
    if (!before) return 'added';
    if (before.status !== after.status) return DIM.includes(after.status) ? 'ended' : 'status';
    if (before.statement !== after.statement) return 'wording';
    return null;
  }
  const changesCache = new Map();
  function changes() {
    const key =
      baseline() +
      '|' +
      TO() +
      '|' +
      JSON.stringify([state.query, state.keyword, state.health, [...(state.concepts || [])]]);
    if (changesCache.has(key)) return changesCache.get(key);
    const out = { added: [], ended: [], status: [], wording: [], total: 0 };
    if (rangeOn())
      for (const r of RULES) {
        const now = ruleOn(r, TO());
        if (!now || !matches(now, { anyStatus: true })) continue;
        const then = ruleOn(r, baseline());
        const group = changeOf(then, now);
        if (!group) continue;
        out[group].push({ r: now, then });
        out.total++;
      }
    changesCache.clear();
    changesCache.set(key, out);
    return out;
  }
  const changesOpen = () => state.changes && rangeOn();

  // --- Views -------------------------------------------------------------------
  const views = [];
  let current = null;
  let order = [];
  function view(def) {
    if (!def || !def.id || !def.label || typeof def.render !== 'function')
      throw new Error('Rules.view needs an id, a label and render()');
    if (views.some((v) => v.id === def.id))
      throw new Error(`Rules.view: "${def.id}" is used twice`);
    views.push(def);
    views.sort((a, b) => (a.order ?? 100) - (b.order ?? 100)); // literal-ok: tab order
  }

  /**
   * What views read. `rules` is every rule that passes the filters, as it stood at
   * the As of day (status, statement, `since`, the events up to then and
   * `changedSince`), leaving out rules that didn't exist yet. `allRules` is
   * today's registry, unfiltered. `asOf` is the API:
   *   asOf.on            true while a day other than today is shown
   *   asOf.point         the day shown: { id, date, tag? }
   *   asOf.points        every day, oldest first; the last is today
   *   asOf.label(point)  "v0.1.0 · 23 Nov", "today" or "5 Nov 2026"
   *   asOf.ruleAt(id)    a rule as it stood on the shown day
   *   asOf.set(index)    show another day and re-render
   */
  const ctx = {
    data: DATA,
    config: DATA.config,
    concepts: CONCEPTS,
    get rules() {
      return visible();
    },
    get rulesUnfiltered() {
      return rulesNow();
    },
    allRules: RULES,
    refs: REFS,
    keywords: KEYWORDS,
    kwLabel,
    model: MODEL,
    links: MODEL.links || [],
    linksOf: (id) => linksOf[id] || [],
    LINK_KINDS,
    STATUS,
    STATUSES,
    STATUS_TONE,
    EVENT_TONE,
    DIM,
    byId,
    cName,
    fmtDate,
    fmtLong,
    refLabel,
    refHtml,
    inForce,
    currentWhy,
    statusMark,
    statusPill,
    eventLabel,
    load,
    save,
    state,
    matches,
    render: () => render(),
    select: (id) => select(id),
    get selected() {
      return state.selected;
    },
    setOrder: (ids) => (order = ids),
    announce: (t) => announce(t),
    asOf: {
      get on() {
        return asOfOn();
      },
      get point() {
        return point();
      },
      points: POINTS,
      label: pointLabel,
      ruleAt: (id) => {
        const r = byId[id];
        return r && ruleAt(r, point());
      },
    },
    /**
     * The range: `from` and `to` (the dates in force), `on` (off the default), `has(date)`,
     * `first` and `last` (the history's span), `span()` ("17–23 Nov"), `set(from, to)` (a
     * null end is its default) and `reset()`.
     */
    range: {
      get from() {
        return FROM();
      },
      get to() {
        return TO();
      },
      get on() {
        return rangeOn();
      },
      get toSet() {
        return !!range.to;
      },
      first: FIRST,
      last: LAST,
      has: (d) => inRange(d),
      span: () => spanText(),
      /** Whether a rule differs between the range's start and its end, by What changed's test; never at the default. */
      changed: (id) => {
        const r = byId[id];
        return !!(r && rangeOn() && changeOf(ruleOn(r, baseline()), ruleOn(r, TO())));
      },
      set: (from, to) => setRange(from, to, true),
      reset: () => setRange(null, null, true),
    },
    show: (id) => show(id, true),
    /** Filters every tab to one keyword. */
    filterKeyword: (id) => {
      state.keyword = id;
      render();
    },
  };

  // --- The frame ---------------------------------------------------------------
  const $ = (id) => document.getElementById(id);
  const singleMode = () => {
    const m = DATA.config.modes;
    return Array.isArray(m) && m.length === 1 ? m[0] : null;
  };
  function frame() {
    const keys = [
      [
        views
          .map((v) => v.key)
          .filter(Boolean)
          .join(' '),
        views.map((v) => v.label).join(', '),
      ],
      ['/', 'Search'],
      ['j k', 'Next and previous rule; opens it in the panel'],
      ['f', 'Open or minimise the filters'],
      ['t', 'On a chart: show it as a table'],
      ['← → ↑ ↓', 'On a focused chart: move between rules or cells'],
      ['Enter', 'On a chart: open what the cursor is on'],
      ['+ − 0', 'On the Hive and the Map: zoom in, zoom out, fit everything'],
      ['[ ]', 'The range: move its end a step earlier or later'],
      [', .', 'On the Agenda: the earlier or later page (a month, or a set of releases)'],
      [
        '← → Home End',
        'On a range handle: a step, Shift for the next release, the first or last day',
      ],
      ['c', 'The range: open or close the list of what changed in it'],
      ['Esc', 'Close the panel, a dialog, or the search'],
      ['?', 'This list'],
    ];
    $('ar-app').innerHTML = String(
      html`<div class="ar-shell">
          <header class="ar-shell-top">
            <div class="ar-shell-row">
              <div class="ar-shell-brand">
                ${
                  DATA.config.mark === false
                    ? ''
                    : html`<a
                        class="ar-shell-mark"
                        href="https://github.com/sabbz-dev/archeion"
                        target="_blank"
                        rel="noopener"
                        aria-label="Built with Archeion"
                        data-tip="Built with Archeion"
                      >
                        <!-- Drawn 2 pixels above the box's centre, so it centres on the title's capitals. -->
                        <svg viewBox="0 0 24 24" aria-hidden="true" shape-rendering="crispEdges">
                          <path
                            class="ar-shell-mark-bracket"
                            d="M1 2h4v2H3v12h2v2H1zM19 2h4v16h-4v-2h2V4h-2z"
                          />
                          <path
                            class="ar-shell-mark-glyph"
                            fill-rule="evenodd"
                            d="M6 5h9v5H6zM8 6h5v1H8zM8 8h4v1H8zM15 6h1v4h-1zM7 11h9v2H7zM16 9h1v4h-1zM8 14h9v2H8zM17 12h1v4h-1z"
                          />
                        </svg>
                      </a>`
                }
                <b id="title"
                  >${
                    DATA.config.project
                      ? html`${DATA.config.project}
                          <span class="ar-shell-title-tool">Archeion</span>`
                      : 'Archeion'
                  }</b
                >
                <span id="subtitle">${RULES.length} rules · ${CONCEPTS.length} concepts</span>
              </div>
              <div class="ar-shell-search">
                <span class="ar-shell-slash" aria-hidden="true">/</span>
                <input
                  id="q"
                  type="search"
                  placeholder="Search ids, statements, values, keywords"
                  autocomplete="off"
                  aria-label="Search rules"
                />
              </div>
              <div class="ar-shell-tools">
                ${AR.Button({
                  label: html`Filters
                    <span
                      class="ar-pill ar-shell-count"
                      data-variant="count"
                      data-tone="accent"
                      data-count
                    ></span>`,
                  attrs: { id: 'filters-btn', 'aria-label': 'Filters' },
                })}
                ${
                  singleMode()
                    ? ''
                    : AR.Tabs({
                        items: [
                          { id: 'auto', label: 'Auto', title: 'Follow the system' },
                          { id: 'light', label: 'Light' },
                          { id: 'dark', label: 'Dark' },
                        ],
                        selected: 'auto',
                        role: 'radio',
                        key: 'mode',
                        label: 'Colour mode',
                      })
                }
                ${AR.Button({
                  label: html`<svg class="ar-shell-icon" viewBox="0 0 16 16" aria-hidden="true">
                      <circle cx="8" cy="8" r="6" />
                      <path d="M8 2v12M8 2a6 6 0 0 1 0 12" class="ar-shell-icon-fill" />
                    </svg>
                    <span class="ar-shell-btn-text">Theme</span>`,
                  attrs: {
                    id: 'theme-btn',
                    'aria-label': 'Theme',
                    'aria-expanded': 'false',
                    'aria-controls': 'theme',
                    'data-tip': 'The theme in use and its contrast',
                  },
                })}
                ${AR.Button({
                  label: '?',
                  icon: true,
                  attrs: {
                    id: 'keys-btn',
                    'aria-label': 'Keyboard shortcuts',
                    'aria-expanded': 'false',
                    'aria-controls': 'keys',
                    'data-tip': 'Keyboard shortcuts (?)',
                  },
                })}
              </div>
            </div>
            <div class="ar-shell-row" data-row="2">
              <nav id="tabs" aria-label="Views"></nav>
              ${
                AXIS
                  ? html`<div class="ar-shell-asof" role="group" aria-label="Range">
                      <div class="ar-shell-asof-acts">
                        ${AR.Button({
                          label: html`<span id="range-n"></span> changed`,
                          attrs: {
                            id: 'range-changes',
                            hidden: true,
                            'aria-pressed': 'false',
                            'data-tip': 'What changed in the range (c)',
                          },
                        })}
                        ${AR.Button({ label: 'Reset', attrs: { id: 'range-reset', hidden: true, 'data-tip': 'The whole history' } })}
                      </div>
                      <output id="range-v" aria-live="polite"></output>
                      ${AR.RangeSlider({
                        id: 'range',
                        label: 'Range: the start and the end',
                        ax: AXIS,
                        from: FROM(),
                        to: TO(),
                        text: handleText,
                      })}
                    </div>`
                  : ''
              }
            </div>
          </header>
          <div class="ar-shell-body" id="body" data-drawer="open">
            <aside class="ar-shell-drawer" id="drawer" aria-label="Filters">
              <div class="ar-shell-drawer-full">
                <div class="ar-shell-bar">
                  <div class="ar-shell-title">
                    <h2 class="ar-shell-label">Filters</h2>
                    <span class="ar-shell-shown" id="shown"></span>
                  </div>
                  ${AR.Button({ label: AR.Chevron({ double: true }), icon: true, variant: 'quiet', attrs: { id: 'drawer-min', 'aria-label': 'Minimise filters', 'data-tip': 'Minimise filters (f)' } })}
                </div>
                <div class="ar-shell-scroll"><div class="ar-shell-filters" id="filters"></div></div>
              </div>
              <div class="ar-shell-rail">
                <button
                  type="button"
                  id="drawer-open"
                  aria-label="Open filters"
                  data-tip="Open filters (f)"
                >
                  <svg class="ar-shell-icon" viewBox="0 0 16 16" aria-hidden="true">
                    <path d="M2 3h12M4.5 8h7M7 13h2" />
                  </svg>
                  <span
                    class="ar-pill ar-shell-count"
                    data-variant="count"
                    data-tone="accent"
                    data-count
                  ></span>
                  <span class="ar-shell-vertical">Filters</span>
                </button>
              </div>
            </aside>
            <main class="ar-shell-col" id="col" role="tabpanel">
              <div class="ar-shell-bar" id="col-head"></div>
              <div class="ar-shell-outside" id="outside" hidden></div>
              <div class="ar-shell-col-body" id="view"></div>
            </main>
            <aside class="ar-shell-panel" id="panel" hidden aria-label="Selected rule">
              <div class="ar-shell-bar">
                <h2 class="ar-shell-label">Rule</h2>
                ${AR.Button({ label: 'Close', attrs: { id: 'panel-close', 'data-tip': 'Close (Esc)' } })}
              </div>
              <div class="ar-shell-scroll" id="detail"></div>
            </aside>
          </div>
          <p class="ar-sr" id="announce" aria-live="polite"></p>
        </div>
        <div class="ar-shell-scrim" id="scrim" hidden></div>
        <div class="ar-shell-dialog" id="keys" hidden role="dialog" aria-label="Keyboard shortcuts">
          <h2>Keyboard</h2>
          <dl class="ar-shell-keys">
            ${keys.map(
              ([k, what]) =>
                html`<dt>
                    ${AR.join(
                      k.split(' ').map((x) => AR.Kbd({ key: x })),
                      ' ',
                    )}
                  </dt>
                  <dd>${what}</dd>`,
            )}
          </dl>
        </div>
        <div class="ar-shell-dialog" id="theme" hidden role="dialog" aria-label="Theme"></div>`,
    );
  }

  // --- Rendering ----------------------------------------------------------------
  /**
   * The drawer's Health section: one line per check. A check that names rules is a
   * filter, counted over the rules that pass the statuses, concepts and keyword. A
   * check that names other things (ADR files, concepts) lists them; a concept in
   * that list is a concept filter.
   */
  function healthItems(item, inScope, base) {
    return HEALTH.map((h) => {
      if (h.rules) {
        const ids = healthRules[h.id];
        const n = base.filter((r) => ids.has(r.id) && state.on.has(r.status) && inScope(r)).length;
        return item(
          { 'data-health': h.id, disabled: n === 0 && state.health !== h.id },
          state.health === h.id,
          AR.Dot({ tone: n ? 'warn' : 'ok' }),
          h.title,
          n,
          h.hint,
        );
      }
      const items = h.items || [];
      const head = html`${AR.Dot({ tone: items.length ? 'warn' : 'ok' })}<span>${h.title}</span
        ><span class="ar-shell-n">${items.length}</span>`;
      if (!items.length)
        return html`<div class="ar-shell-fitem" data-static data-tip="${h.hint}">${head}</div>`;
      const list = items.map((x) =>
        h.id === 'concept-unlinked' && cName[x]
          ? html`<li>
              <button
                type="button"
                class="ar-shell-link"
                data-concept="${x}"
                aria-pressed="${String(!!(state.concepts && state.concepts.has(x)))}"
              >
                ${cName[x]}
              </button>
            </li>`
          : html`<li><code>${x}</code></li>`,
      );
      return html`<details class="ar-shell-fdetails">
        <summary class="ar-shell-fitem" data-tip="${h.hint}">${head}</summary>
        <ul>
          ${list}
        </ul>
      </details>`;
    });
  }

  function renderFilters(shown) {
    const base = rulesNow();
    const count = (pred) => base.filter(pred).length;
    const inScope = (r) =>
      (!state.concepts || state.concepts.has(r.concept)) &&
      (!state.keyword || (r.keywords || []).includes(state.keyword));
    const kwCount = {};
    for (const r of base)
      if (state.on.has(r.status) && (!state.concepts || state.concepts.has(r.concept)))
        for (const k of r.keywords || []) kwCount[k] = (kwCount[k] || 0) + 1;
    const kq = state.kwQuery.toLowerCase();
    const kws = KEYWORDS.filter(
      (k) =>
        (kwCount[k.id] || state.keyword === k.id) && (!kq || k.label.toLowerCase().includes(kq)),
    ).sort((a, b) => (kwCount[b.id] || 0) - (kwCount[a.id] || 0));
    const item = (a, pressed, mark, label, n, title) =>
      html`<button
        type="button"
        class="ar-shell-fitem"
        ${attrs({ ...a, 'aria-pressed': String(pressed), 'data-tip': title || null })}
      >
        ${mark}<span>${label}</span><span class="ar-shell-n">${n}</span>
      </button>`;
    // Each section is an accordion with the Board's header pattern: the chevron, the name and
    // a count badge of the section's active filters (hidden at 0); its action link sits
    // outside the toggle button.
    const open = sectionsOpen();
    const counts = filterCounts();
    const group = (id, heading, action, body) => {
      const on = open.has(id);
      const active = counts[id];
      return html`<section class="ar-shell-fgroup">
        <div class="ar-shell-fhead">
          <h3>
            <button
              type="button"
              class="ar-shell-ftoggle"
              data-fsec="${id}"
              aria-expanded="${String(on)}"
              aria-controls="fsec-${id}"
            >
              ${AR.Disclose()}<span>${heading}</span>${
                active ? AR.Pill({ text: String(active), tone: 'accent', variant: 'count' }) : ''
              }
            </button>
          </h3>
          ${action}
        </div>
        <div class="ar-shell-fbody" id="fsec-${id}" ${on ? '' : 'hidden'}>${body}</div>
      </section>`;
    };
    const link = (label, act) => AR.Button({ label, variant: 'quiet', attrs: { 'data-act': act } });
    $('filters').innerHTML = String(
      html`${group(
        'status',
        'Status',
        link(state.on.size === STATUSES.length ? 'default' : 'all', 'all-status'),
        STATUSES.map((s) =>
          item(
            { 'data-status': s },
            state.on.has(s),
            statusMark(s),
            s,
            count((r) => r.status === s && matches(r, { anyStatus: true })),
          ),
        ),
      )}
      ${group(
        'concepts',
        'Concepts',
        state.concepts ? link('all', 'all-concepts') : '',
        CONCEPTS.map((c) => {
          // What picking the concept would give: its rules that pass every other filter.
          const n = count((r) => r.concept === c.id && matches(r, { anyConcept: true }));
          return item(
            { 'data-concept': c.id, 'data-empty': n === 0 },
            !!(state.concepts && state.concepts.has(c.id)),
            html`<span class="ar-shell-box" aria-hidden="true"></span>`,
            c.name,
            n,
            c.description,
          );
        }),
      )}
      ${
        KEYWORDS.length
          ? group(
              'keywords',
              'Keywords',
              state.keyword ? link('clear', 'kw-clear') : '',
              html`<input
                  class="ar-shell-kwq"
                  id="kwq"
                  type="search"
                  placeholder="Find a keyword"
                  aria-label="Find a keyword"
                  value="${state.kwQuery}"
                />
                <div class="ar-cluster ar-shell-kws">
                  ${
                    kws.length
                      ? kws.map((k) =>
                          AR.Chip({
                            label: k.label,
                            pressed: state.keyword === k.id,
                            count: kwCount[k.id] || 0,
                            attrs: { 'data-kw': k.id, 'data-tip': k.definition },
                          }),
                        )
                      : html`<span class="ar-shell-muted">No keyword matches.</span>`
                  }
                </div>`,
            )
          : ''
      }
      ${HEALTH.length ? group('health', 'Health', state.health ? link('clear', 'health-clear') : '', healthItems(item, inScope, base)) : ''}
      ${filtersChanged() ? AR.Button({ label: 'Clear every filter', attrs: { 'data-act': 'clear-all' } }) : ''}`,
    );
    $('shown').textContent = `${shown.length} of ${base.length}`;
    const n = filterTotal();
    for (const el of document.querySelectorAll('[data-count]')) {
      el.textContent = String(n);
      el.toggleAttribute('data-zero', n === 0);
    }
    $('drawer-open').setAttribute('aria-label', `Open filters, ${n} active`);
  }

  function renderTabs() {
    $('tabs').innerHTML = String(
      AR.Tabs({
        items: views.map((v) => ({
          id: v.id,
          label: v.label,
          key: v.key,
          group: v.group,
          controls: 'col',
        })),
        selected: current.id,
        label: 'Views',
        idPrefix: 'tab-',
        variant: 'line',
      }),
    );
    $('col').setAttribute('aria-labelledby', 'tab-' + current.id);
    // The tab row scrolls sideways when it's narrower than its tabs: keep the open one in view.
    const on = $('tabs').querySelector('[aria-selected="true"]');
    if (on) on.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  function renderRange() {
    const el = $('range');
    if (!el) return;
    AR.range.update(el, AXIS, FROM(), TO(), handleText);
    $('range-v').textContent = rangeText();
    $('range-v').dataset.tip = rangeText();
    $('range-reset').hidden = !rangeOn();
    const c = $('range-changes');
    c.hidden = !rangeOn();
    if (rangeOn()) {
      const n = changes().total;
      $('range-n').textContent = String(n);
      c.setAttribute('aria-pressed', String(changesOpen()));
      c.setAttribute('aria-label', `${n} rules changed in ${spanText()}`);
    }
  }

  /** The search's rules with no event in the range: listed after the tab's, faded (none without a search). */
  function renderOutside() {
    const box = $('outside');
    const out = outsideRange();
    box.hidden = out.length === 0;
    box.innerHTML = String(
      out.length
        ? html`<span class="ar-shell-muted">${out.length} more outside the range:</span> ${out
              .slice(0, CONNECTED_CAP)
              .map(
                (r) =>
                  html`<button
                    type="button"
                    class="ar-shell-link"
                    data-id="${r.id}"
                    aria-current="false"
                    data-tip="${r.statement}"
                  >
                    ${r.id}
                  </button>`,
              )}${out.length > CONNECTED_CAP ? html`<span class="ar-shell-muted">+${out.length - CONNECTED_CAP}</span>` : ''}`
        : '',
    );
  }

  /** The What changed list, in the column in place of the tab. */
  function renderChanges() {
    const ch = changes();
    order = CHANGE_GROUPS.flatMap((g) => ch[g.id].map((x) => x.r.id));
    $('col-head').innerHTML = String(
      html`<div class="ar-shell-title">
          <h1 class="ar-shell-h1">What changed</h1>
          <span class="ar-shell-muted">${ch.total} rules changed in ${spanText()}</span>
        </div>
        <span class="ar-shell-grow"></span>
        ${AR.Button({
          label: `Back to ${current.label}`,
          attrs: { id: 'changes-close', 'data-tip': 'Back to the tab (Esc or c)' },
        })}`,
    );
    const row = ({ r, then }) => {
      const notes = [];
      if (then && then.status !== r.status)
        notes.push(
          html`<span class="ar-shell-change-note"
            >${STATUS[then.status]} → ${STATUS[r.status]}</span
          >`,
        );
      if (then && then.statement !== r.statement)
        notes.push(
          html`<span class="ar-shell-change-then"
            ><span class="ar-shell-muted">Then:</span> ${md(then.statement)}</span
          >`,
        );
      return html`<li>
        <button type="button" class="ar-shell-change" data-id="${r.id}" aria-current="false">
          <span class="ar-shell-change-top"
            >${statusMark(r.status)}<code>${r.id}</code
            ><span class="ar-shell-muted">${cName[r.concept] || r.concept}</span></span
          >
          <span class="ar-shell-change-now">${md(r.statement)}</span>
          ${notes}
        </button>
      </li>`;
    };
    const body = $('view');
    body.toggleAttribute('data-fill', false);
    body.innerHTML = String(
      ch.total
        ? html`<div class="ar-shell-changes">
            ${CHANGE_GROUPS.filter((g) => ch[g.id].length).map(
              (g) =>
                html`<section>
                  <h2 class="ar-shell-label">
                    ${g.label} <span class="ar-shell-muted">${ch[g.id].length}</span>
                  </h2>
                  <ul>
                    ${ch[g.id].map(row)}
                  </ul>
                </section>`,
            )}
          </div>`
        : html`<div class="ar-shell-empty">
            <b>Nothing changed.</b>
            <span
              >No rule that passes the concept, keyword and search filters changed in
              ${spanText()}.</span
            >
          </div>`,
    );
    body.scrollTop = 0;
    lastView = null;
    markSelected();
    renderPanel();
  }

  /** The Theme dialog: each brand token and where it comes from, the dark colours, and the contrast results. */
  function renderTheme() {
    const t = DATA.config.theme;
    const swatch = (v) =>
      /^#[0-9a-f]{3,8}$/i.test(v)
        ? html`<span class="ar-shell-swatch" style="--ar-swatch: ${v}" aria-hidden="true"></span>`
        : '';
    const tokenRows = (list) =>
      list.map(
        (x) =>
          html`<tr>
            <th scope="row"><code>${x.key}</code></th>
            <td>${swatch(x.value)}<code>${x.value}</code></td>
            <td class="ar-shell-muted">${x.from}</td>
          </tr>`,
      );
    const table = (caption, list) =>
      html`<table class="ar-shell-theme-table">
        <caption>
          ${caption}
        </caption>
        <thead>
          <tr>
            <th scope="col">Token</th>
            <th scope="col">Value</th>
            <th scope="col">From</th>
          </tr>
        </thead>
        <tbody>
          ${tokenRows(list)}
        </tbody>
      </table>`;
    const contrastTable = (mode) => {
      const rows = t.contrast.filter((c) => c.mode === mode);
      const fails = rows.filter((c) => !c.pass).length;
      return html`<table class="ar-shell-theme-table">
        <caption>
          Contrast in ${mode} mode:
          ${fails ? `${fails} of ${rows.length} below WCAG AA` : `all ${rows.length} pass WCAG AA`}
        </caption>
        <thead>
          <tr>
            <th scope="col">Pair</th>
            <th scope="col">Ratio</th>
            <th scope="col">AA</th>
          </tr>
        </thead>
        <tbody>
          ${rows.map(
            (c) =>
              html`<tr ${attrs({ 'data-fail': !c.pass })}>
                <th scope="row">${swatch(c.fg)}${swatch(c.bg)}${c.label}</th>
                <td><code>${c.ratio.toFixed(2)}:1</code></td>
                <td>${c.pass ? 'pass' : html`<b>below ${c.need}:1</b>`}</td>
              </tr>`,
          )}
        </tbody>
      </table>`;
    };
    $('theme').innerHTML = String(
      t
        ? html`<h2>Theme</h2>
            <p class="ar-shell-muted">
              ${
                t.name === 'custom'
                  ? html`Custom, from <code>theme.json</code> in the Archeion folder, over Archeion.`
                  : t.name === 'neutral'
                    ? html`Neutral, built in. Set <code>"theme"</code> in
                        <code>archeion.json</code> to change it.`
                    : html`Archeion, the default. Set <code>"theme"</code> in
                        <code>archeion.json</code> to <code>"neutral"</code>, or to
                        <code>"custom"</code> to read <code>theme.json</code>.`
              }
              Read-only: edit the file and rebuild.
            </p>
            ${table('Brand', t.brand)} ${t.dark.length ? table('Dark mode', t.dark) : ''}
            ${
              t.tokens.length
                ? html`<p>
                    Token overrides:
                    ${AR.join(
                      t.tokens.map((k) => html`<code>${k}</code>`),
                      ', ',
                    )}
                  </p>`
                : ''
            }
            ${t.modes.map(contrastTable)}`
        : html`<h2>Theme</h2>
            <p class="ar-shell-muted">This page was built without the theme's details.</p>`,
    );
  }
  const emptyState = () =>
    rangeOn() && rulesNow().length === 0
      ? html`<div class="ar-shell-empty" data-empty="range">
          <b>Nothing happened between ${fmtDate(FROM())} and ${fmtDate(TO())}.</b>
          <span>No rule has an event in the range.</span>
          ${AR.Button({ label: 'Reset the range', attrs: { 'data-act': 'range-reset' } })}
        </div>`
      : html`<div class="ar-shell-empty">
          <b>No rules match.</b>
          <span>Clear the search, turn a status back on, or widen the range.</span>
          ${AR.Button({ label: 'Clear every filter', attrs: { 'data-act': 'clear-all' } })}
        </div>`;

  let lastView = null;
  function render() {
    if (!current) return;
    const shown = visible();
    renderTabs();
    renderFilters(shown);
    renderRange();
    renderOutside();
    if (changesOpen()) return renderChanges();
    state.changes = false;
    const body = $('view');
    const keep = lastView === current.id ? body.scrollTop : 0;
    order = shown.map((r) => r.id);
    const h = current.head ? current.head(ctx) || {} : {};
    const concepts = new Set(shown.map((r) => r.concept)).size;
    // Off the default, each summary names the range; a tab's own summary gets it after.
    const sub =
      h.sub ??
      (rangeOn()
        ? `${shown.length} rules with events ${spanText()} · ${concepts} concepts`
        : `${shown.length} rules in ${concepts} concepts`);
    $('col-head').innerHTML = String(
      html`<div class="ar-shell-title">
          <h1 class="ar-shell-h1">${h.title || current.label}</h1>
          <span class="ar-shell-muted">${sub}</span>
          ${h.sub && rangeOn() ? html`<span class="ar-shell-range-note">${spanText()}</span>` : ''}
        </div>
        <span class="ar-shell-grow"></span>
        ${h.controls || ''}`,
    );
    body.toggleAttribute('data-fill', !!current.fill);
    body.innerHTML = String(
      shown.length || current.allowEmpty ? current.render(ctx) : emptyState(),
    );
    if (keep) body.scrollTop = keep;
    lastView = current.id;
    if (current.mount) current.mount(ctx);
    markSelected();
    renderPanel();
  }

  function markSelected() {
    for (const el of $('view').querySelectorAll('[aria-current="true"]'))
      el.setAttribute('aria-current', 'false');
    if (!state.selected) return;
    for (const el of $('view').querySelectorAll(`[data-id="${CSS.escape(state.selected)}"]`))
      if (el.hasAttribute('aria-current')) el.setAttribute('aria-current', 'true');
  }

  // --- The rule panel -----------------------------------------------------------
  function sources(r) {
    const docs = new Map();
    for (const e of r.events) {
      if (!isDocRef(e.ref)) continue;
      const doc = e.ref.split('#')[0];
      if (!docs.has(doc)) docs.set(doc, new Set());
      docs.get(doc).add(e.ref);
    }
    const decided = [...docs].map(([doc, refs]) => {
      const first = REFS[[...refs][0]] || { label: doc };
      const [name] = first.label.split(' · ');
      const url = first.url ? first.url.split('#')[0] : null;
      const parts = [...refs].map((ref) => {
        // The section's title; a heading the build couldn't find shows as its anchor, never the raw ref.
        const lab = refLabel(ref).split(' · ').slice(1).join(' · ') || ref.split('#')[1] || ref;
        const r2 = REFS[ref];
        return r2 && r2.url
          ? html`<a href="${r2.url}" target="_blank" rel="noopener">${lab}</a>`
          : html`${lab}`;
      });
      return html`<li>
        ${url ? html`<a href="${url}" target="_blank" rel="noopener">${name}</a>` : name}:
        ${AR.join(parts, '; ')}
      </li>`;
    });
    const health = healthOf[r.id] || [];
    return html`<div class="ar-shell-sources">
      ${
        decided.length
          ? html`<div>
              <b>Decided in</b>
              <ul>
                ${decided}
              </ul>
            </div>`
          : ''
      }
      <div>
        <b>Code</b>
        ${
          r.code && r.code.length
            ? html`<ul>
                ${r.code.map((c) => html`<li><code>${c}</code></li>`)}
              </ul>`
            : html` <span class="ar-shell-muted">none named</span>`
        }
      </div>
      <div>
        <b>Health</b>
        ${
          health.length
            ? html`<ul>
                ${health.map(
                  (h) => html`<li class="ar-shell-health" data-tip="${h.hint}">${h.title}</li>`,
                )}
              </ul>`
            : html` <span class="ar-shell-muted">no warnings</span>`
        }
      </div>
    </div>`;
  }

  function renderPanel() {
    const r = state.selected && byId[state.selected];
    const panel = $('panel');
    panel.hidden = !r;
    const narrowDrawer =
      window.matchMedia(DRAWER_COVERS).matches && $('body').dataset.drawer === 'open';
    $('scrim').hidden = !(r && window.matchMedia(PANEL_COVERS).matches) && !narrowDrawer;
    if (!r) return;
    const then = asOfOn() ? ruleAt(r, point()) : r;
    const status = then ? then.status : r.status;
    const statement = then ? then.statement : r.statement;
    const cut = point().date;
    const quiet = rangeOn() && !touched(r);
    const code = (list) =>
      AR.join(
        list.map((x) => html`<code>${typeof x === 'string' ? x : JSON.stringify(x)}</code>`),
        ', ',
      );
    const relBtn = (id) =>
      html`<button
        type="button"
        class="ar-shell-link"
        data-id="${id}"
        data-tip="${byId[id] ? byId[id].statement : ''}"
      >
        ${id}
      </button>`;
    const facts = [
      [
        'Status',
        html`<span class="ar-shell-status"
          >${statusMark(status, true)}${!then && r.removed ? AR.Pill({ text: 'removed', tone: 'off', variant: 'outline' }) : ''}${r.experimental ? AR.Pill({ text: 'experimental', tone: 'warn', variant: 'outline' }) : ''}${r.repo ? AR.Pill({ text: 'repo', variant: 'code' }) : ''}</span
        >`,
      ],
      ['Concept', cName[r.concept] || r.concept],
      inForce(r) && ['In force since', refHtml(inForce(r).ref)],
      r.since && ['Since', html`<code>${r.since}</code>`],
      r.target && ['Target', html`<code>${r.target}</code>`],
      r.values && r.values.length && ['Values', code(r.values)],
      r.knob && ['Change it', md(typeof r.knob === 'string' ? r.knob : JSON.stringify(r.knob))],
      r.errors && r.errors.length && ['Errors and events', code(r.errors)],
      r.supersededBy && ['Superseded by', relBtn(r.supersededBy)],
      r.aliases && r.aliases.length && ['Old ids', code(r.aliases)],
    ].filter(Boolean);
    const extra = views.map((v) => (v.panel ? v.panel(r, ctx) || {} : {}));
    facts.push(...extra.flatMap((x) => x.facts || []));
    const history = html`<ol class="ar-shell-history">
      ${r.events.map(
        (e) =>
          html`<li
            class="ar-shell-history-item"
            ${attrs({ 'data-out': rangeOn() && !inRange(e.date) })}
          >
            <div class="ar-shell-history-head">
              <span class="ar-shell-history-mark">${AR.EventIcon({ type: e.type })}</span
              ><b>${e.type}</b
              ><span class="ar-shell-date">${fmtLong(e.date)}</span>${refHtml(e.ref)}
            </div>
            <p>${md(e.why)}</p>
            ${e.prev ? html`<p class="ar-shell-prev"><b>Before:</b> ${md(e.prev)}</p>` : ''}
            ${
              e.corrects
                ? html`<p class="ar-shell-prev"><b>Corrects:</b> ${md(e.corrects)}</p>`
                : ''
            }
          </li>`,
      )}
    </ol>`;
    const related = (r.related || []).filter((id) => byId[id]);
    const connected = {};
    for (const { other, link } of linksOf[r.id] || [])
      if (link.kind !== 'related') (connected[link.kind] ||= new Set()).add(other);
    const section = (heading, body, action = '') =>
      html`<section class="ar-shell-section">
        <div class="ar-shell-section-head">
          <h3 class="ar-shell-label">${heading}</h3>
          ${action}
        </div>
        ${body}
      </section>`;
    // Below the last event, in the events' text column: the Timeline with this rule selected.
    const showIn = views.some((v) => v.id === 'timeline')
      ? html`<p class="ar-shell-history-more">
          ${AR.Button({
            label: html`Show in timeline <span aria-hidden="true">→</span>`,
            variant: 'quiet',
            attrs: {
              'data-act': 'show-timeline',
              'data-tip': `This rule's events on the Timeline (${views.find((v) => v.id === 'timeline')?.key || ''})`,
            },
          })}
        </p>`
      : '';
    const kw = (r.keywords || []).map((k) =>
      AR.Chip({
        label: kwById[k] ? kwById[k].label : k,
        pressed: state.keyword === k,
        attrs: { 'data-kw': k, 'data-tip': kwById[k] ? kwById[k].definition : null },
      }),
    );
    $('detail').innerHTML = String(
      html`<div class="ar-shell-detail">
        <h1 class="ar-shell-rule-id">${r.id}</h1>
        ${
          quiet || asOfOn()
            ? html`<p
                class="ar-shell-asof-note"
                ${attrs({ 'data-note': quiet ? 'outside' : null })}
              >
                ${quiet ? `No events in ${spanText()}. ` : ''}${
                  !asOfOn()
                    ? ''
                    : then
                      ? `As it stood on ${fmtLong(cut)}${then.changedSince ? '; it has changed since.' : '.'}`
                      : `It didn't exist yet on ${fmtLong(cut)}.`
                }
              </p>`
            : ''
        }
        <p class="ar-shell-lead">${md(statement)}</p>
        <dl class="ar-shell-facts">
          ${facts.map(
            ([t, v]) =>
              html`<dt>${t}</dt>
                <dd>${v}</dd>`,
          )}
        </dl>
        ${section(`History · ${r.events.length}`, html`${history}${showIn}`)}
        ${related.length ? section(`Related · ${related.length}`, html`<div class="ar-cluster ar-shell-links">${related.map(relBtn)}</div>`) : ''}
        ${
          Object.keys(connected).length
            ? section(
                'Connected',
                LINK_KINDS.filter((k) => connected[k.id]).map((k) => {
                  const ids = [...connected[k.id]];
                  return html`<p class="ar-shell-kind">${k.label} · ${ids.length}</p>
                    <div class="ar-cluster ar-shell-links">
                      ${ids.slice(0, CONNECTED_CAP).map(relBtn)}${ids.length > CONNECTED_CAP ? html`<span class="ar-shell-muted">+${ids.length - CONNECTED_CAP}</span>` : ''}
                    </div>`;
                }),
              )
            : ''
        }
        ${kw.length ? section('Keywords', html`<div class="ar-cluster ar-shell-links">${kw}</div>`) : ''}
        ${section('Sources', sources(r))}
        ${extra.flatMap((x) => x.sections || []).map((s) => section(s.heading, s.body))}
      </div>`,
    );
  }

  function announce(t) {
    const a = $('announce');
    if (a) a.textContent = t;
  }

  function select(id, from) {
    // Opening or closing the panel moves the page under the tooltip: it goes.
    AR.tooltip.hide();
    state.selected = id && byId[id] ? byId[id].id : null;
    markSelected();
    renderPanel();
    if (current && current.onSelect) current.onSelect(state.selected, ctx);
    if (state.selected && from === 'key') {
      const el = $('view').querySelector(`[data-id="${CSS.escape(state.selected)}"]`);
      if (el) el.scrollIntoView({ block: 'nearest' });
    }
    if (state.selected) announce(`${state.selected} opened in the panel`);
  }
  function closePanel() {
    const id = state.selected;
    select(null);
    if (id)
      $('view')
        .querySelector(`[data-id="${CSS.escape(id)}"]`)
        ?.focus();
  }

  /**
   * Sets the range (a date on its default becomes null) and re-renders when it changed.
   * `final` writes the URL; a drag writes it once, when the handle is let go.
   */
  function setRange(from, to, final = true) {
    if (!AXIS) return;
    const f = from && from > FIRST ? (from > LAST ? LAST : from) : null;
    let t = to && to < LAST ? (to < FIRST ? FIRST : to) : null;
    if (f && t && f > t) t = f;
    const changed = f !== range.from || t !== range.to;
    range.from = f;
    range.to = t;
    if (!rangeOn()) state.changes = false;
    if (changed) render();
    if (final) {
      try {
        const q = AR.range.serialise(location.search, range);
        if (q !== location.search)
          history.replaceState(null, '', location.pathname + q + location.hash);
      } catch (e) {}
    }
  }
  /** `[` and `]`: the end a step earlier or later. */
  const stepEnd = (dir) => {
    if (!AXIS) return;
    const to = AR.range.step(AXIS, TO(), 'end', dir);
    setRange(range.from, to < FROM() ? FROM() : to);
  };
  function setDrawer(open) {
    $('body').dataset.drawer = open ? 'open' : 'min';
    save('ar-drawer', open ? 'open' : 'min');
    renderPanel();
    if (open) setTimeout(() => $('filters').querySelector('button')?.focus());
    if (current && current.onResize) setTimeout(() => current.onResize(ctx));
  }
  function setMode(m) {
    const root = document.documentElement;
    const only = singleMode();
    if (only) {
      root.setAttribute('data-theme', only);
      return;
    }
    if (m === 'auto') root.removeAttribute('data-theme');
    else root.setAttribute('data-theme', m);
    document
      .querySelectorAll('[data-mode]')
      .forEach((b) => b.setAttribute('aria-selected', String(b.dataset.mode === m)));
    save('ar-mode', m);
  }
  /**
   * Show in timeline: the tab, the rule selected (its marks lit, the rest faded, its
   * concept's row banded) and the panel kept open on it. The Timeline widens its range
   * when the current one hides every event of the rule, and frames its events.
   */
  function showInTimeline(id) {
    const tl = views.find((v) => v.id === 'timeline');
    if (!tl || !id) return;
    state.changes = false;
    state.selected = id;
    // A range that holds none of the rule's events widens just enough to cover them, to
    // whole buckets; one that holds any stays as it is. It never goes back to the default.
    const r = byId[id];
    if (AXIS && r && r.events.length && rangeOn() && !touched(r)) {
      const dates = r.events.map((e) => e.date).sort();
      const lo = AR.range.bucketStart(dates[0], AXIS.kind);
      const hi = AR.range.bucketEnd(dates[dates.length - 1], AXIS.kind);
      setRange(
        FROM() < lo ? range.from : lo < FIRST ? FIRST : lo,
        TO() > hi ? range.to : hi > LAST ? LAST : hi,
      );
    }
    if (tl.reveal) tl.reveal(id, ctx);
    show('timeline', true);
    announce(`${id} shown on the Timeline`);
  }
  function show(id, remember) {
    const v = views.find((x) => x.id === id) || views[0];
    if (!v) return;
    // The one tooltip belongs to the tab that showed it; a new tab starts without it.
    if (v !== current) AR.tooltip.hide();
    current = v;
    if (remember) save('ar-view', v.id);
    try {
      if (location.hash.slice(1) !== v.id) history.replaceState(null, '', '#' + v.id);
    } catch (e) {}
    render();
  }
  const dialogOpen = () => !$('keys').hidden || !$('theme').hidden;
  function toggleKeys(open = $('keys').hidden) {
    if (open) toggleTheme(false);
    $('keys').hidden = !open;
    $('keys-btn').setAttribute('aria-expanded', String(open));
  }
  function toggleTheme(open = $('theme').hidden) {
    if (open) {
      toggleKeys(false);
      renderTheme();
    }
    $('theme').hidden = !open;
    $('theme-btn').setAttribute('aria-expanded', String(open));
  }
  function closeDialogs() {
    toggleKeys(false);
    toggleTheme(false);
  }
  function setChanges(open) {
    state.changes = open && rangeOn();
    render();
    if (!state.changes) $('range-changes')?.focus();
  }

  // --- Events -------------------------------------------------------------------
  function onClick(e) {
    const t = e.target;
    if (t.closest('a')) return;
    if (t.closest('[data-act="show-timeline"]')) return showInTimeline(state.selected);
    const sec = t.closest('[data-fsec]');
    if (sec) {
      const id = sec.dataset.fsec;
      const set = sectionsOpen();
      set.has(id) ? set.delete(id) : set.add(id);
      save('ar-filters-open', [...set].join(','));
      renderFilters(visible());
      const head = document.querySelector(`[data-fsec="${CSS.escape(id)}"]`);
      head?.setAttribute('data-turned', '');
      head?.focus();
      return;
    }
    const tab = t.closest('[data-view]');
    if (tab) {
      state.changes = false;
      return show(tab.dataset.view, true);
    }
    const mode = t.closest('[data-mode]');
    if (mode) return setMode(mode.dataset.mode);
    const st = t.closest('[data-status]');
    if (st) {
      const s = st.dataset.status;
      state.on.has(s) ? state.on.delete(s) : state.on.add(s);
      return render();
    }
    const cc = t.closest('[data-concept]');
    if (cc) {
      const id = cc.dataset.concept;
      if (!state.concepts) state.concepts = new Set([id]);
      else if (state.concepts.has(id)) {
        state.concepts.delete(id);
        if (!state.concepts.size) state.concepts = null;
      } else state.concepts.add(id);
      return render();
    }
    const kw = t.closest('[data-kw]');
    if (kw) {
      state.keyword = state.keyword === kw.dataset.kw ? null : kw.dataset.kw;
      return render();
    }
    const hc = t.closest('[data-health]');
    if (hc) {
      state.health = state.health === hc.dataset.health ? null : hc.dataset.health;
      return render();
    }
    const act = t.closest('[data-act]');
    if (act) {
      const a = act.dataset.act;
      if (a === 'all-status')
        state.on = new Set(state.on.size === STATUSES.length ? DEFAULT_ON : STATUSES);
      else if (a === 'all-concepts') state.concepts = null;
      else if (a === 'kw-clear') state.keyword = null;
      else if (a === 'health-clear') state.health = null;
      else if (a === 'range-reset') return setRange(null, null);
      else if (a === 'clear-all') {
        state.concepts = null;
        state.keyword = null;
        state.health = null;
        state.on = new Set(DEFAULT_ON);
        state.query = '';
        $('q').value = '';
      } else if (changesOpen() || !(current && current.onClick && current.onClick(e, ctx))) return;
      return render();
    }
    if (t.closest('#panel-close')) return closePanel();
    if (t.closest('#scrim')) {
      if (window.matchMedia(DRAWER_COVERS).matches && $('body').dataset.drawer === 'open')
        return setDrawer(false);
      return closePanel();
    }
    if (t.closest('#drawer-min')) return setDrawer(false);
    if (t.closest('#drawer-open')) return setDrawer(true);
    if (t.closest('#filters-btn')) return setDrawer($('body').dataset.drawer !== 'open');
    if (t.closest('#keys-btn')) return toggleKeys();
    if (t.closest('#theme-btn')) return toggleTheme();
    if (t.closest('#range-changes')) return setChanges(!state.changes);
    if (t.closest('#changes-close')) return setChanges(false);
    if (t.closest('#range-reset')) return setRange(null, null);
    if (t.closest('#range')) return;
    if (!changesOpen() && current && current.onClick && current.onClick(e, ctx)) return;
    const id = t.closest('[data-id]');
    if (id) select(id.dataset.id, 'click');
  }

  function onKey(e) {
    const inField = e.target.matches('input:not([type="range"]), textarea, select');
    if (e.key === 'Escape') {
      // A tooltip beside the pointer goes with any Escape (a keyboard one took the key first).
      AR.tooltip.hide();
      if (dialogOpen()) return closeDialogs();
      if (inField && e.target.id === 'q' && e.target.value) {
        e.target.value = '';
        state.query = '';
        return render();
      }
      if (inField) return e.target.blur();
      if (state.selected) return closePanel();
      if (window.matchMedia(DRAWER_COVERS).matches && $('body').dataset.drawer === 'open')
        return setDrawer(false);
      if (changesOpen()) return setChanges(false);
      return;
    }
    if (inField || e.metaKey || e.ctrlKey || e.altKey) return;
    if (!changesOpen() && current && current.onKey && current.onKey(e, ctx)) {
      e.preventDefault();
      return;
    }
    if (e.key === '/') {
      e.preventDefault();
      return $('q').focus();
    }
    if (e.key === '?') return toggleKeys();
    const v = views.find((x) => x.key === e.key);
    if (v) {
      state.changes = false;
      return show(v.id, true);
    }
    if (e.key === 'f') return setDrawer($('body').dataset.drawer !== 'open');
    if (e.key === '[') return stepEnd(-1);
    if (e.key === ']') return stepEnd(1);
    if (e.key === 'c' && rangeOn()) return setChanges(!state.changes);
    if (e.key === 'j' || e.key === 'k') {
      if (!order.length) return;
      const i = order.indexOf(state.selected);
      const n = i < 0 ? 0 : e.key === 'j' ? Math.min(order.length - 1, i + 1) : Math.max(0, i - 1);
      select(order[n], 'key');
    }
  }

  function start() {
    document.title = DATA.config.title;
    frame();
    let qt;
    $('q').addEventListener('input', (e) => {
      clearTimeout(qt);
      qt = setTimeout(() => {
        state.query = e.target.value.trim().toLowerCase();
        render();
      }, 90); // literal-ok: a pause in typing, in ms
    });
    if (AXIS) {
      const r = AR.range.parse(location.search, AXIS);
      range.from = r.from;
      range.to = r.to;
      AR.range.attach(
        $('range'),
        AXIS,
        () => ({ from: FROM(), to: TO() }),
        (from, to, final) => setRange(from, to, final !== false),
      );
    }
    document.addEventListener('input', (e) => {
      if (e.target.id === 'kwq') {
        state.kwQuery = e.target.value;
        const pos = e.target.selectionStart;
        renderFilters(visible());
        const f = $('kwq');
        f.focus();
        f.setSelectionRange(pos, pos);
      }
    });
    document.addEventListener('change', (e) => {
      if (!changesOpen() && current && current.onChange) current.onChange(e, ctx);
    });
    document.addEventListener('click', onClick);
    document.addEventListener('keydown', onKey);
    // Every control's and label's `data-tip` shows in the one tooltip, never a native title.
    AR.tooltip.wireTips(document);
    window.addEventListener('hashchange', () => show(location.hash.slice(1), true));
    window.addEventListener('resize', () => {
      renderPanel();
      if (current && current.onResize) current.onResize(ctx);
    });
    setMode(load('ar-mode') || 'auto');
    if (load('ar-drawer') === 'min' || window.matchMedia(DRAWER_COVERS).matches)
      $('body').dataset.drawer = 'min';
    show(location.hash.slice(1) || load('ar-view') || '', false);
  }

  return { view, start, ctx, changeOf };
})();
