// Pan and zoom (ADR 0008, the Hive and Map controls): one controller for a chart
// whose marks sit in one SVG group, the "world". The view is a scale k and an
// offset (tx, ty): a world point (x, y) shows at (x·k + tx, y·k + ty) in the SVG.
// Only the world's transform changes as the reader pans and zooms; the chart
// keeps its marks at their size with non-scaling strokes and its own `apply`.
// Inputs: the ZoomControls buttons, the wheel (around the pointer), a drag, a
// pinch, and the keys + − 0 (the view passes them on). The controller lives as
// long as the page, so the view survives tab switches; attach() binds it to each
// newly drawn SVG.
(function (AR) {
  const { html, attrs } = AR;

  /** A button press or a key: one zoom step. */
  const STEP = 1.25; // literal-ok: a zoom factor
  /** A wheel notch's share of a zoom step, per unit of wheel delta. */
  const WHEEL = 0.0015; // literal-ok: zoom per wheel delta unit
  /** How far out and in the zoom goes, from the fitted and the readable zoom. */
  const OUT = 0.5; // literal-ok: a zoom factor
  const IN = 8; // literal-ok: a zoom factor
  /** A wheel zoom counts as over once no notch has come for this long, in ms. */
  const SETTLE = 160; // literal-ok: a duration, not a size

  /**
   * How much bigger than normal a chart's marks may grow at zoom `z`, the zoom relative to
   * the fitted one (Q26, Q27): 1 at the fit and below, then the square root of `z`, so a
   * mark is twice its size at 4 times the fit, up to --ar-zoom-mark-max (3) from 9 times.
   * Room still limits a mark; this only lifts its cap as the reader zooms in.
   */
  function markGrow(z) {
    return Math.max(1, Math.min(markMax(), Math.sqrt(Math.max(z, 0))));
  }
  /** --ar-zoom-mark-max, read once: it's a size rule, not a colour, so no theme changes it. */
  let markMaxRead = null;
  function markMax() {
    if (markMaxRead !== null) return markMaxRead;
    if (typeof document === 'undefined' || typeof getComputedStyle !== 'function') return 1;
    const v = getComputedStyle(document.documentElement)
      .getPropertyValue('--ar-zoom-mark-max')
      .trim();
    const max = Number(v);
    if (!v || !Number.isFinite(max)) throw new Error(`AR.markGrow: --ar-zoom-mark-max is "${v}"`);
    return (markMaxRead = max);
  }

  /** The view after zooming by `f` around the point (x, y), its scale kept within [lo, hi]. */
  function zoomAround(view, f, x, y, [lo, hi]) {
    const k = Math.max(lo, Math.min(hi, view.k * f));
    const g = k / view.k;
    return { k, tx: x - (x - view.tx) * g, ty: y - (y - view.ty) * g, user: true };
  }

  /** The zoom range: from half the smaller of the fitted and readable zooms to 8 times the larger. */
  const zoomLimits = (fit, read) => [Math.min(fit, read) * OUT, Math.max(fit, read) * IN];

  /**
   * The view that puts world point (x, y) at screen point (cx, cy), keeping the zoom; or,
   * with `margin`, only when (x, y) is less than `margin` from an edge of the w × h box
   * (null when it is already in view).
   */
  function panTo(view, x, y, w, h, margin) {
    const sx = x * view.k + view.tx;
    const sy = y * view.k + view.ty;
    if (
      margin !== undefined &&
      sx >= margin &&
      sy >= margin &&
      sx <= w - margin &&
      sy <= h - margin
    )
      return null;
    return { ...view, tx: view.tx + w / 2 - sx, ty: view.ty + h / 2 - sy, user: true };
  }

  /**
   * A pan and zoom controller. { fit(w, h) → { k, tx, ty }: everything fitted in a w × h box;
   * read?(w, h) → the zoom at which the marks are readable (the zoom range reaches 8 times
   * past it); apply(view): writes the view to the drawing; gesture?(on): told when a wheel
   * or pinch zoom starts (true) and once it has stopped (false), so a chart can leave out
   * costly marks while it runs; box?() → [w, h]: the size the view's numbers are measured
   * in, when that isn't the SVG's live size (a chart that redraws for a new size a frame
   * after its box changed, and maps the view across, measures in the size it drew; null
   * falls back to the live size) }. Returns { view, attach(svg), fit(), zoom(f, x?, y?),
   * centre(x, y), keep(x, y), set(view), reset(), limits() }.
   */
  function zoom({ fit, read, apply, gesture, box }) {
    let svg = null;
    let view = null;
    const size = () => {
      const drawn = box && box();
      if (drawn) return drawn;
      const b = svg.getBoundingClientRect();
      return [b.width, b.height];
    };
    const limits = () => {
      const [w, h] = size();
      const f = fit(w, h).k;
      return zoomLimits(f, read ? read(w, h) : f);
    };
    const set = (v) => {
      view = v;
      if (svg && view) apply(view);
    };
    let zooming = false;
    const c = {
      get view() {
        return view;
      },
      /** A wheel or pinch zoom runs (true) or has stopped (false); passed on to `gesture`. */
      zooming(on) {
        if (on === zooming) return;
        zooming = on;
        if (gesture) gesture(on);
      },
      limits,
      set,
      /** Everything fitted, as on opening; `user` stays false until the reader moves it. */
      reset() {
        if (!svg) return;
        const [w, h] = size();
        set({ ...fit(w, h), user: false });
      },
      fit() {
        if (!svg) return;
        const [w, h] = size();
        set({ ...fit(w, h), user: true });
      },
      zoom(f, x, y) {
        if (!svg || !view) return;
        const [w, h] = size();
        set(zoomAround(view, f, x ?? w / 2, y ?? h / 2, limits()));
      },
      in: () => c.zoom(STEP),
      out: () => c.zoom(1 / STEP),
      /** Pans so world point (x, y) is at the centre, keeping the zoom. */
      centre(x, y) {
        if (!svg || !view) return;
        const [w, h] = size();
        set(panTo(view, x, y, w, h));
      },
      /** Pans so world point (x, y) is at the centre only when it is near or past an edge. */
      keep(x, y) {
        if (!svg || !view) return;
        const [w, h] = size();
        const v = panTo(view, x, y, w, h, AR.chart.px('zoom-keep'));
        if (v) set(v);
      },
      /** Binds the inputs to a newly drawn SVG; the view itself carries over. */
      attach(el) {
        svg = el;
        bind(el, c);
      },
    };
    return c;
  }

  /** Drag to pan, wheel and pinch to zoom; a click that ends a drag doesn't reach the page. */
  function bind(svg, c) {
    const pointers = new Map();
    let start = null;
    let dragged = false;
    const threshold = AR.chart.px('zoom-drag');
    const local = (e) => {
      const b = svg.getBoundingClientRect();
      return [e.clientX - b.left, e.clientY - b.top];
    };
    /** Where the gesture began: its pointers' midpoint and spread, and the view then. */
    const begin = () => {
      const ps = [...pointers.values()];
      const mx = ps.reduce((s, p) => s + p[0], 0) / ps.length;
      const my = ps.reduce((s, p) => s + p[1], 0) / ps.length;
      const spread = ps.length > 1 ? Math.hypot(ps[0][0] - ps[1][0], ps[0][1] - ps[1][1]) : 0;
      start = { mx, my, spread, view: c.view, moved: start ? start.moved : false };
    };
    svg.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || !c.view) return;
      pointers.set(e.pointerId, local(e));
      begin();
    });
    svg.addEventListener('pointermove', (e) => {
      if (!pointers.has(e.pointerId) || !start) return;
      pointers.set(e.pointerId, local(e));
      const ps = [...pointers.values()];
      const mx = ps.reduce((s, p) => s + p[0], 0) / ps.length;
      const my = ps.reduce((s, p) => s + p[1], 0) / ps.length;
      const dx = mx - start.mx;
      const dy = my - start.my;
      if (!start.moved && Math.abs(dx) + Math.abs(dy) <= threshold && ps.length < 2) return;
      if (!start.moved) {
        start.moved = true;
        svg.setAttribute('data-dragging', 'true');
        AR.tooltip.hide();
      }
      if (!svg.hasPointerCapture(e.pointerId))
        try {
          svg.setPointerCapture(e.pointerId);
        } catch {
          // A pointer the browser no longer tracks: the drag goes on without capture.
        }
      let v = { ...start.view, tx: start.view.tx + dx, ty: start.view.ty + dy, user: true };
      if (ps.length > 1 && start.spread) {
        const spread = Math.hypot(ps[0][0] - ps[1][0], ps[0][1] - ps[1][1]);
        c.zooming(true);
        v = zoomAround(v, spread / start.spread, mx, my, c.limits());
      }
      c.set(v);
    });
    const end = (e) => {
      if (!pointers.delete(e.pointerId)) return;
      if (start && start.moved) dragged = true;
      if (pointers.size < 2) c.zooming(false);
      if (pointers.size) return begin();
      start = null;
      svg.removeAttribute('data-dragging');
    };
    let settle = 0;
    svg.addEventListener('pointerup', end);
    svg.addEventListener('pointercancel', end);
    svg.addEventListener(
      'click',
      (e) => {
        if (!dragged) return;
        dragged = false;
        e.stopPropagation();
        e.preventDefault();
      },
      true,
    );
    svg.addEventListener(
      'wheel',
      (e) => {
        if (!c.view) return;
        e.preventDefault();
        const [x, y] = local(e);
        c.zooming(true);
        clearTimeout(settle);
        settle = setTimeout(() => c.zooming(false), SETTLE);
        c.zoom(Math.exp(-e.deltaY * WHEEL), x, y);
      },
      { passive: false },
    );
  }

  /**
   * Gives every mark `sel` in a zoomable `svg` a hit area at least --ar-hit-min across
   * (WCAG 2.2, 2.5.8), however small it's drawn: a pointer on the SVG within half that of a
   * mark's centre acts on the nearest such mark, as if it were on it (hover, the tooltip, a
   * click). A pointer on a mark itself, a drag and a press in progress are left alone. The
   * marks' centres are measured once per view (`world`'s transform and the SVG's box).
   */
  function hits(svg, sel, world) {
    if (!svg) return;
    const w = world ? svg.querySelector(world) : null;
    let sig = '';
    let marks = [];
    let over = null;
    const centres = () => {
      const b = svg.getBoundingClientRect();
      const s = `${w ? w.getAttribute('transform') : ''} ${b.left} ${b.top} ${b.width} ${b.height}`;
      if (s !== sig) {
        sig = s;
        marks = [];
        for (const el of svg.querySelectorAll(sel)) {
          const r = el.getBoundingClientRect();
          if (r.width) marks.push({ el, x: r.left + r.width / 2, y: r.top + r.height / 2 });
        }
      }
      return marks;
    };
    /** The mark the pointer acts on when that isn't the element under it, or null. */
    const nearest = (e) => {
      if (!e.isTrusted || e.buttons || svg.hasAttribute('data-dragging')) return null;
      const on = e.target instanceof Element ? e.target.closest(sel) : null;
      const reach = AR.chart.px('hit-min') / 2;
      let best = null;
      let bd = reach * reach;
      for (const m of centres()) {
        const d = (m.x - e.clientX) ** 2 + (m.y - e.clientY) ** 2;
        if (d < bd || (d === bd && m.el === on)) {
          bd = d;
          best = m.el;
        }
      }
      // On a mark, it keeps the pointer unless another mark's centre is nearer.
      return best === on ? null : best;
    };
    const fire = (el, type, e) =>
      el.dispatchEvent(
        new (type === 'click' ? MouseEvent : PointerEvent)(type, {
          bubbles: true,
          cancelable: true,
          clientX: e.clientX,
          clientY: e.clientY,
          pointerId: e.pointerId,
          pointerType: e.pointerType,
        }),
      );
    /** The mark the pointer acts on without being on it carries data-hit-hover (Q46). */
    const mark = (el) => {
      if (over === el) return;
      over?.removeAttribute('data-hit-hover');
      over = el;
      el?.setAttribute('data-hit-hover', '');
    };
    const move = (e) => {
      if (!e.isTrusted) return;
      const el = nearest(e);
      svg.toggleAttribute('data-hit', Boolean(el));
      if (!el) {
        // Leaving a mark's hit area for bare SVG reads as entering the bare SVG.
        const was = over;
        mark(null);
        if (was && e.type === 'pointermove' && e.target instanceof Element)
          fire(e.target, 'pointerover', e);
        return;
      }
      e.stopPropagation();
      if (el !== over) {
        mark(el);
        fire(el, 'pointerover', e);
      }
      if (e.type === 'pointermove') fire(el, 'pointermove', e);
    };
    svg.addEventListener('pointerover', move, true);
    svg.addEventListener('pointermove', move, true);
    svg.addEventListener('pointerleave', () => {
      mark(null);
      svg.removeAttribute('data-hit');
    });
    svg.addEventListener(
      'click',
      (e) => {
        if (e.defaultPrevented) return;
        const el = nearest(e);
        if (!el) return;
        e.stopPropagation();
        e.preventDefault();
        fire(el, 'click', e);
      },
      true,
    );
  }

  /** The controls' line icons, drawn on the chevron's 16-unit grid. */
  const ICON = {
    in: 'M8 3.5v9M3.5 8h9',
    out: 'M3.5 8h9',
    fit: 'M3 6.5V3h3.5M9.5 3H13v3.5M13 9.5V13H9.5M6.5 13H3V9.5',
    centre: 'M8 1.5v3M8 11.5v3M1.5 8h3M11.5 8h3M10.5 8a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0z',
  };
  const BUTTONS = [
    { id: 'in', name: 'Zoom in', key: '+' },
    { id: 'out', name: 'Zoom out', key: '-' },
    { id: 'fit', name: 'Fit all', key: '0' },
    { id: 'centre', name: 'Centre on the selected rule' },
  ];

  /**
   * ZoomControls: the zoom in, zoom out, fit all and centre on rule icon Buttons, floating
   * in a chart's top-left corner. { label (names the group), centre: whether a rule is
   * selected (the centre button is hidden without one) }. Each button has data-zoom set to
   * its action; its tooltip names its key.
   */
  const ZoomControls = ({ label, centre = false }) =>
    html`<div class="ar-zoom" role="group" aria-label="${label}">
      ${BUTTONS.map(
        (b) =>
          html`<button
            type="button"
            class="ar-button ar-zoom-button"
            data-icon
            ${attrs({
              'data-zoom': b.id,
              'aria-label': b.name,
              'data-tip': b.key ? `${b.name} (${b.key})` : b.name,
              'aria-keyshortcuts': b.key || null,
              hidden: b.id === 'centre' && !centre,
            })}
          >
            <svg class="ar-zoom-icon" viewBox="0 0 16 16" aria-hidden="true">
              <path d="${ICON[b.id]}" />
            </svg>
          </button>`,
      )}
    </div>`;

  /**
   * The keys a zoomable chart takes, wherever the focus is on its tab: + and = zoom in,
   * - and − zoom out, 0 fits. Returns true when it handled `e`.
   */
  function zoomKey(e, c) {
    if (e.key === '+' || e.key === '=') c.in();
    else if (e.key === '-' || e.key === '−') c.out();
    else if (e.key === '0') c.fit();
    else return false;
    return true;
  }

  /** A press on one of the ZoomControls; `centre` is called for the centre button. */
  function zoomPress(e, c, centre) {
    const b = e.target.closest('[data-zoom]');
    if (!b) return false;
    const a = b.dataset.zoom;
    if (a === 'centre') centre();
    else c[a]();
    return true;
  }

  Object.assign(AR, {
    zoom,
    markGrow,
    hits,
    zoomAround,
    zoomLimits,
    panTo,
    ZoomControls,
    zoomKey,
    zoomPress,
  });
})((globalThis.AR ??= {}));
