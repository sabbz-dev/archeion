// Components (ADR 0026, amended 2026-11-28): plain functions returning SafeHtml,
// plus the layout primitives and the one tooltip. They take token names, never
// values: a gap is a space step ('4'), a width is a token ('col-min').
(function (AR) {
  const { html, attrs, raw, md } = AR;
  const TOKEN = /^[a-z0-9-]+$/;
  const token = (name, what) => {
    if (!TOKEN.test(String(name))) throw new Error(`${what}: "${name}" isn't a token name`);
    return String(name);
  };
  const vars = (pairs) =>
    pairs
      .filter(([, v]) => v !== undefined && v !== null)
      .map(([k, v]) => `--ar-${k}: ${v}`)
      .join('; ');

  // --- Layout primitives ------------------------------------------------------

  const gapVar = (gap) => (gap === undefined ? undefined : `var(--ar-space-${token(gap, 'gap')})`);
  const layout = (cls, style, opts) => {
    const tag = opts.as || 'div';
    if (!/^[a-z]+$/.test(tag)) throw new Error(`layout: bad tag "${tag}"`);
    return html`<${raw(tag)} class="${cls}" ${attrs({ style: style || null, ...opts.attrs })}
      >${opts.children}</${raw(tag)}
    >`;
  };
  /** A column with `gap` (a space step) between its children. */
  const Stack = (o = {}) => layout('ar-stack', vars([['gap', gapVar(o.gap)]]), o);
  /** A wrapping row. `align` and `justify` take CSS keywords. */
  const Cluster = (o = {}) =>
    layout(
      'ar-cluster',
      vars([
        ['gap', gapVar(o.gap)],
        ['align', o.align && token(o.align, 'align')],
        ['justify', o.justify && token(o.justify, 'justify')],
      ]),
      o,
    );
  /** Columns at least `min` wide (a token, e.g. 'col-min'). */
  const Grid = (o = {}) =>
    layout(
      'ar-grid',
      vars([
        ['gap', gapVar(o.gap)],
        ['min', o.min && `var(--ar-${token(o.min, 'min')})`],
      ]),
      o,
    );
  /**
   * A fixed side (a token, e.g. 'date-col') and the rest; stacks when narrow.
   * The side comes first unless `end` is set, which puts it after the rest.
   */
  const Split = (o = {}) =>
    layout(
      'ar-split',
      vars([
        ['gap', gapVar(o.gap)],
        ['side', o.side && `var(--ar-${token(o.side, 'side')})`],
      ]),
      { ...o, attrs: { 'data-end': Boolean(o.end), ...o.attrs } },
    );

  // --- Components -------------------------------------------------------------

  /**
   * Tabs: { items: [{ id, label, key?, controls?, title? }], selected, label,
   * role: 'tab' | 'radio', key: the data attribute that carries each id (default
   * 'view'), idPrefix, variant: 'line' for a tab bar underlined like the page's own }.
   * An item's `key` is its keyboard shortcut: not drawn beside the label, but named in
   * its tooltip ("Board (1)") and in `aria-keyshortcuts`. Items with a `group` sit with
   * the others of their group, and a divider is drawn before each group after the first
   * (on the item itself, so the tab list holds only tabs).
   */
  function Tabs({ items, selected, label, role = 'tab', key = 'view', idPrefix, variant }) {
    return html`<div
      class="ar-tabs"
      ${attrs({
        role: role === 'tab' ? 'tablist' : 'radiogroup',
        'aria-label': label,
        'data-variant': variant,
      })}
    >
      ${items.map(
        (it, i) =>
          html`<button
            class="ar-tabs-item"
            ${attrs({
              role,
              'data-group-start': i > 0 && Boolean(it.group) && it.group !== items[i - 1].group,
              id: idPrefix ? idPrefix + it.id : null,
              ['data-' + key]: it.id,
              'aria-selected': String(it.id === selected),
              'aria-controls': it.controls || null,
              'data-tip': it.title || (it.key ? `${it.label} (${it.key})` : null),
              'aria-keyshortcuts': it.key || null,
            })}
          >
            ${it.label}
          </button>`,
      )}
    </div>`;
  }

  /** Pill: { text, tone: ok|info|warn|off|gone|danger|accent, variant: soft|outline|code|count }. */
  const Pill = ({ text, tone, variant }) =>
    html`<span class="ar-pill" ${attrs({ 'data-tone': tone, 'data-variant': variant })}
      >${text}</span
    >`;

  /** The shape each status takes, so a mark reads without its colour. */
  const MARK = {
    active: 'solid',
    decided: 'ring',
    proposed: 'dashed',
    rejected: 'struck',
    withdrawn: 'struck',
    superseded: 'square',
  };
  /**
   * Mark: a rule's status by shape and colour together: solid for active, a ring for
   * decided, a dashed ring for proposed, struck for rejected and withdrawn, a square
   * for superseded. { status, label: true to show the status's name beside it }.
   */
  const Mark = ({ status, label = false }) => {
    const m = html`<span
      class="ar-mark"
      ${attrs({ 'data-mark': MARK[status] || 'ring', 'data-status': status, 'aria-hidden': 'true' })}
    ></span>`;
    return label
      ? html`<span class="ar-mark-label">${m}${status}</span>`
      : html`${m}<span class="ar-sr">${status}</span>`;
  };

  /**
   * Button: { label, attrs, variant: 'primary' | 'quiet', icon: true for a square
   * button that holds one symbol (give it `attrs['aria-label']`) }.
   */
  const Button = ({ label, attrs: a, variant, icon = false }) =>
    html`<button
      type="button"
      class="ar-button"
      ${attrs({ 'data-variant': variant, 'data-icon': icon, ...a })}
    >
      ${label}
    </button>`;

  /**
   * Chevron: a stroked line chevron, one drawing for every disclosure and collapse
   * control. { double: true for two (the drawer's minimise, pointing left) }; a single
   * one points right, and CSS turns it (down when open).
   */
  const Chevron = ({ double = false } = {}) =>
    html`<svg class="ar-chevron" viewBox="0 0 16 16" aria-hidden="true">
      <path d="${double ? 'M8 3.5 3.5 8 8 12.5M12.5 3.5 8 8l4.5 4.5' : 'M6 3.5 10.5 8 6 12.5'}" />
    </svg>`;

  /**
   * Disclose: the chevron of a disclosure header, placed as the first child of a button
   * with aria-expanded. It points right when closed and down when open, sits on the
   * header's baseline centred on its capitals, and turns when the button has data-turned.
   */
  const Disclose = () => html`<span class="ar-disclose" aria-hidden="true">${Chevron()}</span>`;

  /** The slots a pager's numbers take: wide, and `compact` (narrow screens). */
  const PAGE_SLOTS = 9; // literal-ok: a count of slots, not a size
  const PAGE_SLOTS_COMPACT = 5; // literal-ok: a count of slots, not a size

  /**
   * The page numbers a pager lists, 0-based, with null for a gap ("…"), always in the same
   * number of slots so the pager never changes width: every page when they fit, else the
   * first and the last page, the current page with its neighbours (two each side; none
   * when `compact`), and a gap on each side that hides pages. Near either end the run
   * of pages reaches that end, so only one gap shows ("1 2 3 4 5 6 7 … 34").
   */
  const pageList = (current, total, compact = false) => {
    const slots = compact ? PAGE_SLOTS_COMPACT : PAGE_SLOTS;
    const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);
    if (total <= slots) return range(0, total - 1);
    const side = (slots - PAGE_SLOTS_COMPACT) / 2; // neighbours each side of the current page
    const run = slots - 2; // pages in the run beside one end, after the gap and the far end
    if (current <= run - 1 - side) return [...range(0, run - 1), null, total - 1];
    if (current >= total - run + side) return [0, null, ...range(total - run, total - 1)];
    return [0, null, ...range(current - side, current + side), null, total - 1];
  };

  /**
   * Pager: steps through pages. { label (the group's name), text (what the page shows,
   * e.g. "November 2026" or "1–25 of 844"), title?, prev and next: the attributes of each
   * button (null for none, which disables it), keys? (its shortcuts, e.g. ', .'),
   * pages?: { current, total, attrs: (n) => the attributes of page n's button } (0-based),
   * which lists numbered page buttons at the start, the current one marked, and with a
   * single page drops the numbers and the steps; sizes?: { options, current, label, unit?,
   * attrs } (a native select of page sizes before the page's name, named `label`, with
   * `unit` ("per page") beside it on wide screens) }. Two icon Buttons around the page's
   * name, at the one control size; the numbers are a segmented group like Tabs, and
   * narrow screens keep only the first, current and last.
   */
  const Pager = ({ label, text, title, prev, next, keys, pages, sizes }) => {
    const [kp, kn] = (keys || '').split(' ');
    const step = (dir, a, name, key) =>
      html`<button
        type="button"
        class="ar-button ar-pager-step"
        data-icon
        data-dir="${dir}"
        ${attrs({
          ...(a || {}),
          disabled: !a,
          'aria-label': name,
          'data-tip': key ? `${name} (${key})` : name,
          'aria-keyshortcuts': key || null,
        })}
      >
        ${Chevron()}
      </button>`;
    const numbers = (fit, compact) =>
      html`<span
        class="ar-tabs ar-pager-pages"
        data-fit="${fit}"
        style="--ar-pager-digits: ${String(pages.total).length}"
        >${pageList(pages.current, pages.total, compact).map((n) =>
          n === null
            ? html`<span class="ar-pager-gap" aria-hidden="true">…</span>`
            : html`<button
                type="button"
                class="ar-tabs-item ar-pager-num"
                ${attrs({
                  ...pages.attrs(n),
                  'aria-current': n === pages.current ? 'page' : null,
                  'aria-label': `Page ${n + 1}`,
                })}
              >
                ${n + 1}
              </button>`,
        )}</span
      >`;
    const single = pages && pages.total <= 1;
    const list = pages
      ? html`${single ? '' : html`${numbers('wide', false)}${numbers('narrow', true)}`}<span
            class="ar-pager-grow"
          ></span>`
      : '';
    const size = sizes
      ? html`<span class="ar-pager-size"
          ><select class="ar-pager-select" ${attrs({ 'aria-label': sizes.label, ...sizes.attrs })}>
            ${sizes.options.map(
              (n) =>
                html`<option ${attrs({ value: String(n), selected: n === sizes.current })}>
                  ${n}
                </option>`,
            )}</select
          >${sizes.unit ? html`<span class="ar-pager-unit">${sizes.unit}</span>` : ''}</span
        >`
      : '';
    return html`<div class="ar-pager" role="group" aria-label="${label}">
      ${list}${size}${single ? '' : step('prev', prev, 'Previous page', kp)}<span
        class="ar-pager-text"
        aria-live="polite"
        ${attrs({ 'data-tip': title || null })}
        >${text}</span
      >${single ? '' : step('next', next, 'Next page', kn)}
    </div>`;
  };

  /**
   * Check: a checkbox with its label, the whole row clickable. { label (text or SafeHtml),
   * checked, disabled, title (on the row, so it shows while disabled too), attrs (on the
   * input) }.
   */
  const Check = ({ label, checked = false, disabled = false, title, attrs: a }) =>
    html`<label class="ar-check" ${attrs({ 'data-tip': title, 'data-disabled': disabled })}
      ><input type="checkbox" class="ar-check-box" ${attrs({ checked, disabled, ...a })} /><span
        class="ar-check-label"
        >${label}</span
      ></label
    >`;

  /** Kbd: a key, as shown in shortcut lists. */
  const Kbd = ({ key }) => html`<kbd class="ar-kbd">${key}</kbd>`;

  /** Dot: a small marker in a tone. */
  const Dot = ({ tone }) => html`<span class="ar-dot" ${attrs({ 'data-tone': tone })}></span>`;

  /**
   * Chip: a toggle. { label, pressed, count, tone or slot (its colour: a tone or a chart
   * slot; the accent without either), icon (SafeHtml, beside the mark), attrs }. On, its
   * mark is a filled dot and the chip is tinted and bordered in its colour; off, the mark
   * is an empty ring on no background, so the two read apart by shape, not only colour.
   */
  const Chip = ({ label, pressed = false, count, tone, slot, icon, attrs: a }) =>
    html`<button
      class="ar-chip"
      ${attrs({ 'aria-pressed': String(pressed), 'data-tone': tone, 'data-slot': slot, ...a })}
    >
      <span class="ar-chip-mark" aria-hidden="true"></span>${icon || ''}${label}${
        count === undefined ? '' : html`<span class="ar-chip-count">${count}</span>`
      }
    </button>`;

  /**
   * Card: { as: 'button' | 'div', attrs, dim, top: [start, end], body, foot: [start, end] }.
   * `top` and `foot` are rows with their parts pushed apart.
   */
  function Card({ as = 'div', attrs: a, dim = false, top, body, foot }) {
    const row = (cls, parts) =>
      parts ? html`<div class="${cls}">${parts.map((p) => html`<span>${p}</span>`)}</div>` : '';
    const inner = html`${row('ar-card-top', top)}${body}${row('ar-card-foot', foot)}`;
    const at = attrs({ 'data-dim': dim, ...a });
    return as === 'button'
      ? html`<button class="ar-card" ${at}>${inner}</button>`
      : html`<div class="ar-card" ${at}>${inner}</div>`;
  }

  /**
   * Drawer: { labelId, title, lead, facts: [[term, value]], sections: [{ heading, body }] }.
   * Anything marked `data-close` closes it.
   */
  function Drawer({ labelId = 'ar-drawer-title', title, lead, facts = [], sections = [] }) {
    return html`<div class="ar-drawer-scrim" data-close></div>
      <aside
        class="ar-drawer"
        role="dialog"
        aria-modal="true"
        ${attrs({ 'aria-labelledby': labelId })}
      >
        <div class="ar-drawer-head">
          <div class="ar-stack" id="${labelId}">${title}${lead || ''}</div>
          <button class="ar-drawer-close" data-close aria-label="Close">×</button>
        </div>
        ${
          facts.length
            ? html`<dl class="ar-drawer-facts">
                ${facts.map(
                  ([k, v]) =>
                    html`<dt>${k}</dt>
                      <dd>${v}</dd>`,
                )}
              </dl>`
            : ''
        }
        ${sections.map(
          (s) =>
            html`<section class="ar-stack">
              <h3 class="ar-drawer-h">${s.heading}</h3>
              ${s.body}
            </section>`,
        )}
      </aside>`;
  }

  /** Table: { caption, columns: [{ key, label, align: 'start' | 'end' }], rows, rowAttrs(row) }. */
  function Table({ caption, columns, rows, rowAttrs }) {
    return html`<div class="ar-table-wrap">
      <table class="ar-table">
        ${
          caption
            ? html`<caption>
                ${caption}
              </caption>`
            : ''
        }
        <thead>
          <tr>
            ${columns.map((c) => html`<th scope="col" ${attrs({ 'data-align': c.align })}>${c.label}</th>`)}
          </tr>
        </thead>
        <tbody>
          ${rows.map(
            (r) =>
              html`<tr ${attrs(rowAttrs ? rowAttrs(r) : {})}>
                ${columns.map(
                  (c) => html`<td ${attrs({ 'data-align': c.align })}>${r[c.key]}</td>`,
                )}
              </tr>`,
          )}
        </tbody>
      </table>
    </div>`;
  }

  /** Legend: { items: [{ label, slot: 1-8 | 'other', or tone: ok|info|…, value }], label }. */
  const Legend = ({ items, label }) =>
    html`<ul class="ar-legend" ${attrs({ 'aria-label': label })}>
      ${items.map(
        (it) =>
          html`<li class="ar-legend-item">
            <span
              class="ar-legend-swatch"
              ${attrs({ 'data-slot': it.tone ? null : it.slot, 'data-tone': it.tone })}
            ></span
            >${it.label}${
              it.value === undefined ? '' : html` <span class="ar-legend-value">${it.value}</span>`
            }
          </li>`,
      )}
    </ul>`;

  /** EmptyState: { text, size: 'm' | 'l' }. */
  const EmptyState = ({ text, size }) =>
    html`<p class="ar-empty" ${attrs({ 'data-size': size === 'l' ? 'l' : null })}>${text}</p>`;

  /** Field: { id, label, type, placeholder, value, hideLabel, list: a <datalist> id to pick from }. */
  const Field = ({ id, label, type = 'text', placeholder, value, hideLabel = false, list }) =>
    html`<label class="ar-field" ${attrs({ for: id })}
      ><span class="ar-field-label" ${attrs({ 'data-hidden': hideLabel })}>${label}</span
      ><input
        class="ar-field-input"
        ${attrs({ id, type, placeholder, value, list, autocomplete: list ? 'off' : null })}
    /></label>`;

  /**
   * Select: { id, label, options: [{ id, label }], selected, hideLabel }. A
   * native select, so the keyboard and screen readers work as everywhere.
   */
  const Select = ({ id, label, options, selected, hideLabel = false }) =>
    html`<label class="ar-field" ${attrs({ for: id })}
      ><span class="ar-field-label" ${attrs({ 'data-hidden': hideLabel })}>${label}</span
      ><select class="ar-field-input ar-select" ${attrs({ id })}>
        ${options.map(
          (o) =>
            html`<option ${attrs({ value: o.id, selected: o.id === selected })}>
              ${o.label}
            </option>`,
        )}
      </select></label
    >`;

  /**
   * Stepper: a range over ordered items with previous and next buttons.
   * { id, label, items: [{ id, label }], selected }. The range's value is the
   * index; the buttons carry `data-stepper` (the id) and `data-step` (−1 or 1),
   * and are disabled at the ends. The current item's label is in an <output>.
   */
  function Stepper({ id, label, items, selected }) {
    const i = Math.max(
      0,
      items.findIndex((it) => it.id === selected),
    );
    const last = items.length - 1;
    const step = (dir, text, name, off) =>
      html`<button
        class="ar-stepper-step"
        type="button"
        ${attrs({ 'data-stepper': id, 'data-step': dir, 'aria-label': name, disabled: off })}
      >
        ${text}
      </button>`;
    return html`<div class="ar-stepper" role="group" ${attrs({ 'aria-label': label })}>
      ${step('-1', '‹', 'Earlier', i <= 0)}
      <input
        class="ar-stepper-range"
        type="range"
        ${attrs({
          id,
          min: 0,
          max: last,
          step: 1,
          value: i,
          'aria-label': label,
          'aria-valuetext': items[i] ? items[i].label : '',
        })}
      />
      ${step('1', '›', 'Later', i >= last)}
      <output class="ar-stepper-value" ${attrs({ for: id })}
        >${items[i] ? items[i].label : ''}</output
      >
    </div>`;
  }

  /** Badge: a small marker that a thing has a state worth noticing. { text, tone }. */
  const Badge = ({ text, tone = 'accent' }) =>
    html`<span class="ar-badge" ${attrs({ 'data-tone': tone })}>${text}</span>`;

  /** BeforeAfter: two versions side by side. { before, after, labels: [before, after] }. */
  const BeforeAfter = ({ before, after, labels = ['Before', 'After'] }) =>
    html`<div class="ar-compare">
      <div class="ar-compare-side" data-side="before">
        <span class="ar-compare-label">${labels[0]}</span>
        <p class="ar-compare-text">${before}</p>
      </div>
      <div class="ar-compare-side" data-side="after">
        <span class="ar-compare-label">${labels[1]}</span>
        <p class="ar-compare-text">${after}</p>
      </div>
    </div>`;

  /**
   * ShareBar: one bar split into parts by value, each in a chart slot.
   * { label, parts: [{ key, label, value, slot }] }. Each part's title names it.
   */
  const ShareBar = ({ label, parts }) => {
    const total = parts.reduce((n, p) => n + (p.value || 0), 0);
    return html`<div class="ar-sharebar" role="img" ${attrs({ 'aria-label': label })}>
      ${parts
        .filter((p) => p.value > 0)
        .map(
          (p) =>
            html`<span
              class="ar-sharebar-part"
              ${attrs({
                'data-slot': p.slot,
                style: `--ar-share: ${Number(p.value)}`,
                'data-tip': `${p.label}: ${p.value} of ${total}`,
              })}
            ></span>`,
        )}
    </div>`;
  };

  /** Toolbar: { label, children }. */
  const Toolbar = ({ label, children, attrs: a }) =>
    html`<div class="ar-toolbar" role="toolbar" ${attrs({ 'aria-label': label, ...a })}>
      ${children}
    </div>`;

  /** ChartFrame: { title, sub, legend, body, note, attrs }. */
  const ChartFrame = ({ title, sub, legend, body, note, attrs: a }) =>
    html`<figure class="ar-chart" ${attrs(a)}>
      ${
        title || sub
          ? html`<div class="ar-stack">
              ${title ? html`<h3 class="ar-chart-title">${title}</h3>` : ''}${
                sub ? html`<p class="ar-chart-sub">${sub}</p>` : ''
              }
            </div>`
          : ''
      }${legend || ''}
      <div class="ar-chart-body">${body}</div>
      ${note ? html`<figcaption class="ar-chart-note">${note}</figcaption>` : ''}
    </figure>`;

  /**
   * The one tooltip, reused by every view: show(content, clientX, clientY) beside the
   * pointer, showAt(content, rect) under (or over) an element, for keyboard focus, and
   * hide(). It never covers the pointer, never runs off the window, and has the id
   * `ar-tooltip`, so a focused element can name it in `aria-describedby`.
   */
  const tooltip = {
    el: null,
    open() {
      if (!this.el) {
        this.el = document.createElement('div');
        this.el.className = 'ar-tooltip';
        this.el.id = 'ar-tooltip';
        this.el.setAttribute('role', 'tooltip');
        document.body.appendChild(this.el);
      }
      return this.el;
    },
    get shown() {
      return Boolean(this.el && !this.el.hidden);
    },
    showAt(content, rect) {
      if (typeof document === 'undefined') return;
      const el = this.open();
      el.innerHTML = String(content);
      el.hidden = false;
      const box = el.getBoundingClientRect();
      const px = AR.chart.px;
      const gap = px('tooltip-gap');
      const edge = px('tooltip-edge');
      const left = Math.min(rect.left, window.innerWidth - box.width - edge);
      const below = rect.bottom + gap;
      const top = below + box.height > window.innerHeight ? rect.top - gap - box.height : below;
      el.style.left = Math.max(edge, left) + 'px';
      el.style.top = Math.max(edge, top) + 'px';
    },
    show(content, x, y) {
      if (typeof document === 'undefined') return;
      // The pointer takes over from a keyboard pin.
      this.described?.removeAttribute('aria-describedby');
      this.described = null;
      this.pinned = null;
      this.tip = null;
      this.open();
      this.el.innerHTML = String(content);
      this.el.hidden = false;
      const box = this.el.getBoundingClientRect();
      const px = AR.chart.px;
      const beside = px('tooltip-beside');
      const below = px('tooltip-below');
      const edge = px('tooltip-edge');
      const left = Math.min(x + beside, window.innerWidth - box.width - edge);
      const top = y + below + box.height > window.innerHeight ? y - box.height - beside : y + below;
      this.el.style.left = Math.max(edge, left) + 'px';
      this.el.style.top = Math.max(edge, top) + 'px';
    },
    hide() {
      if (this.el) this.el.hidden = true;
      this.described?.removeAttribute('aria-describedby');
      this.described = null;
      this.pinned = null;
      this.tip = null;
    },
    /** The `data-tip` element whose text the tooltip shows, if that's what it shows. */
    tip: null,
    /** The element the tooltip describes while keyboard focus or a cursor is on it. */
    described: null,
    /** What it shows for that element, so a scroll can move it along. */
    pinned: null,
    /**
     * Shows `content` under `el` for the keyboard (focus or a view's own cursor), and has
     * `el` name the tooltip in `aria-describedby` while it shows.
     */
    pin(el, content) {
      if (!el || !content) return this.hide();
      this.tip = null;
      this.described?.removeAttribute('aria-describedby');
      this.showAt(content, el.getBoundingClientRect());
      this.described = el;
      this.pinned = content;
      el.setAttribute('aria-describedby', 'ar-tooltip');
    },
    /**
     * Wires the tooltip to a view's root: `tipFor(target)` gives `{ el, content }` for
     * whatever the pointer or the keyboard focus is on, or null. Hover shows it beside the
     * pointer; `:focus-visible` focus (not a click) under the element; Escape hides it
     * (a keyboard one before anything else handles the key); a scroll moves a pinned one
     * along with its element and hides one that follows the pointer.
     */
    wire(root, tipFor) {
      if (!root) return;
      const find = (t) => (t instanceof Element ? tipFor(t) : null);
      root.addEventListener('pointermove', (e) => {
        const t = find(e.target);
        if (!t) return this.pinned ? undefined : this.hide();
        this.show(t.content, e.clientX, e.clientY);
      });
      root.addEventListener('pointerleave', () => {
        if (!this.pinned) this.hide();
      });
      root.addEventListener('focusin', (e) => {
        const t =
          e.target instanceof Element && e.target.matches(':focus-visible') ? find(e.target) : null;
        if (t) this.pin(t.el, t.content);
        else this.hide();
      });
      root.addEventListener('focusout', (e) => {
        if (!(e.relatedTarget instanceof Node && root.contains(e.relatedTarget))) this.hide();
      });
      root.addEventListener(
        'scroll',
        () => {
          if (this.described && this.pinned && this.described.isConnected)
            this.showAt(this.pinned, this.described.getBoundingClientRect());
          else this.hide();
        },
        { passive: true, capture: true },
      );
      // Escape hides it. A keyboard one (focus or a cursor) takes the key, so the next Escape
      // does what the page does; one beside the pointer just goes, and the key goes on
      // (closing the panel the click under the pointer opened, say).
      root.addEventListener('keydown', (e) => {
        if (e.key !== 'Escape' || !this.shown) return;
        const keyboard = Boolean(this.pinned);
        this.hide();
        if (keyboard) e.stopPropagation();
      });
    },
    /**
     * Wires `data-tip="…"` on any control or label under `root` (the page, once): its text
     * shows beside the pointer on hover and under the element on `:focus-visible` focus,
     * with the Escape and scroll rules of wire(). A view's own tooltip (wire()) wins over
     * it: this only hides what it showed itself.
     */
    wireTips(root) {
      if (!root) return;
      const tipOf = (t) => {
        const el = t instanceof Element ? t.closest('[data-tip]') : null;
        return el && el.getAttribute('data-tip') ? el : null;
      };
      const text = (el) => html`${el.getAttribute('data-tip')}`;
      root.addEventListener('pointermove', (e) => {
        const el = tipOf(e.target);
        if (el) {
          this.show(text(el), e.clientX, e.clientY);
          this.tip = el;
        } else if (this.tip && !this.pinned) this.hide();
      });
      root.addEventListener('pointerout', (e) => {
        if (!e.relatedTarget && this.tip && !this.pinned) this.hide();
      });
      root.addEventListener('focusin', (e) => {
        const el =
          e.target instanceof Element && e.target.matches(':focus-visible[data-tip]')
            ? tipOf(e.target)
            : null;
        if (el) {
          this.pin(el, text(el));
          this.tip = el;
        } else if (this.tip) this.hide();
      });
      root.addEventListener('focusout', (e) => {
        if (this.tip && this.tip === e.target) this.hide();
      });
      root.addEventListener(
        'scroll',
        () => {
          if (!this.tip) return;
          if (this.pinned && this.described?.isConnected)
            this.showAt(this.pinned, this.described.getBoundingClientRect());
          else this.hide();
        },
        { passive: true, capture: true },
      );
      // The Escape rule of wire(), for a tip on a control: a keyboard one takes the key.
      root.addEventListener(
        'keydown',
        (e) => {
          if (e.key !== 'Escape' || !this.tip || !this.shown) return;
          const keyboard = Boolean(this.pinned);
          this.hide();
          if (keyboard) e.stopPropagation();
        },
        { capture: true },
      );
    },
  };
  /** Markup for a tooltip placed in flow, for the specimen. */
  const Tooltip = ({ content }) =>
    html`<div class="ar-tooltip" role="tooltip" data-static>${content}</div>`;
  /**
   * Tip: a tooltip's content, compact and the same everywhere: { head, meta, line, list }.
   * `head` names the thing (a rule id, a keyword, a file); `meta` is one muted line of
   * facts and counts; `line` is one line of prose, cut short; `list` is short rows.
   */
  const Tip = ({ head, meta, line, list }) =>
    html`<div class="ar-tip">
      ${head ? html`<div class="ar-tip-head">${head}</div>` : ''}
      ${meta ? html`<div class="ar-tip-meta">${meta}</div>` : ''}
      ${line ? html`<div class="ar-tip-line">${line}</div>` : ''}
      ${
        list && list.length
          ? html`<ul class="ar-tip-list">
              ${list.map((x) => html`<li>${x}</li>`)}
            </ul>`
          : ''
      }
    </div>`;
  /**
   * RuleTip: a rule's tooltip on a chart: its id, its status (mark and name), concept and
   * link count, and the first line of its statement. { id, status, concept, statement, links }.
   */
  const RuleTip = ({ id, status, concept, statement, links }) =>
    Tip({
      head: html`<code>${id}</code>`,
      meta: html`${Mark({ status, label: true })} ·
      ${concept}${links === undefined ? '' : html` · ${links} link${links === 1 ? '' : 's'}`}`,
      line: statement ? md(String(statement).split('\n')[0]) : '',
    });

  Object.assign(AR, {
    Stack,
    Cluster,
    Grid,
    Split,
    Tabs,
    Tip,
    RuleTip,
    Pill,
    Dot,
    Mark,
    Button,
    Chevron,
    Disclose,
    Pager,
    pageList,
    Kbd,
    Check,
    Chip,
    Card,
    Drawer,
    Table,
    Legend,
    EmptyState,
    Field,
    Select,
    Stepper,
    Badge,
    BeforeAfter,
    ShareBar,
    Toolbar,
    ChartFrame,
    Tooltip,
    tooltip,
  });
})((globalThis.AR ??= {}));
