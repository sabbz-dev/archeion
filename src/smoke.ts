// `pnpm smoke`: builds the page and the specimen for a repo (the demo fixture
// by default, or the repo given as the first argument), then opens every tab
// in headless Chromium at 2 widths in both colour modes. It fails on a console
// error, a page error, a sideways scroll or an empty view. On the page it also
// opens a rule in the panel and closes it with Escape, minimises and opens the
// filter drawer, moves As of back and to today, drives the Hive (hover,
// keyboard cursor, table), and drives the Sources tab and the drawer's Health
// filter. No pixel snapshots.
/* oxlint-disable no-await-in-loop -- one page at a time, so each run sees a fresh browser page and failures read in order */
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, type Page } from 'playwright';
import { boardData, readBoardSources, renderBoard, withTheme } from './build.ts';
import { loadConfig, useWorkspace } from './config.ts';
import { readAdrs, readRegistry, readSources } from './registry.ts';
import { DEFAULT_THEME } from './theme.ts';

export const WIDTHS = [1280, 400] as const;
export const THEMES = ['light', 'dark'] as const;

async function main(): Promise<void> {
  const dir = mkdtempSync(join(tmpdir(), 'rules-smoke-'));
  const repoRoot = process.argv[2] ?? join(import.meta.dirname, '../fixtures/demo');
  const home = join(repoRoot, '.archeion');
  useWorkspace({ repoRoot, home, config: loadConfig(home) });
  const data = boardData(readRegistry(repoRoot), readAdrs(repoRoot), readSources(repoRoot));
  withTheme(data, DEFAULT_THEME, false);
  const pages = [
    { name: 'board', path: join(dir, 'index.html'), specimen: false },
    { name: 'specimen', path: join(dir, 'specimen.html'), specimen: true },
  ];
  for (const p of pages)
    writeFileSync(p.path, renderBoard(readBoardSources({ specimen: p.specimen }), data));

  const failures: string[] = [];
  let runs = 0;
  const browser = await chromium.launch();
  try {
    for (const page of pages)
      for (const width of WIDTHS)
        for (const theme of THEMES) {
          const tab = await browser.newPage({
            viewport: { width, height: 900 },
            colorScheme: theme,
          });
          const errors: string[] = [];
          tab.on('pageerror', (e) => errors.push(String(e)));
          tab.on('console', (m) => {
            if (m.type() === 'error') errors.push(m.text());
          });
          await tab.goto(`file://${page.path}`);
          const views = await tab.$$eval('[data-view]', (bs) =>
            bs.map((b) => (b instanceof HTMLElement ? (b.dataset['view'] ?? '') : '')),
          );
          if (views.length === 0) failures.push(`${page.name}: no tabs`);
          for (const v of views) {
            const where = `${page.name} #${v} at ${width}px, ${theme}`;
            await tab.click(`[data-view="${v}"]`);
            const overflow = await tab.evaluate(
              () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
            );
            if (overflow > 0) failures.push(`${where}: scrolls sideways by ${overflow}px`);
            const children = await tab.$eval('#view', (el) => el.childElementCount);
            if (children === 0) failures.push(`${where}: the view is empty`);
            runs++;
          }
          if (!page.specimen) {
            const fail = (f: string) => failures.push(`${page.name} at ${width}px, ${theme}: ${f}`);
            await shellRuns(tab, width, fail);
            await themeRuns(tab, fail);
            await changesRuns(tab, fail);
            await agendaRuns(tab, fail);
            await timelineRuns(tab, fail);
            await hiveRuns(tab, fail);
            await mapRuns(tab, fail);
            await sourcesRuns(tab, width, fail);
            await jumpRuns(tab, fail);
            await noPageScroll(tab, fail);
          }
          for (const e of errors) failures.push(`${page.name} at ${width}px, ${theme}: ${e}`);
          await tab.close();
        }
  } finally {
    await browser.close();
  }
  for (const f of failures) console.log(`error   ${f}`);
  console.log(
    failures.length === 0
      ? `smoke passed: ${runs} view runs`
      : `rules:smoke: ${failures.length} problem(s)`,
  );
  if (failures.length > 0) process.exitCode = 1;
}

/** The shell's own parts: the rule panel, the filter drawer and As of. */
async function shellRuns(tab: Page, width: number, fail: (f: string) => void): Promise<void> {
  await tab.click('[data-view="board"]');
  if ((await tab.locator('.ar-card[data-id]').count()) !== 0)
    fail('the Board starts with a column open');
  await tab.locator('.ar-board-head').first().click();
  const card = tab.locator('.ar-card[data-id]').first();
  if ((await card.count()) === 0) return fail('the Board has no cards');
  await card.click();
  if (await tab.locator('#panel').isHidden()) fail("the rule panel didn't open");
  if ((await tab.locator('#detail .ar-shell-rule-id').count()) !== 1) fail('the panel has no rule');
  const decided = await tab.locator('#detail .ar-shell-sources').innerText();
  if (/\b[a-z][a-z0-9-]*\/[^\s#]+#\S/.test(decided))
    fail(`the panel's sources show a raw ref: ${decided.slice(0, 80)}`);
  await tab.keyboard.press('Escape');
  if (await tab.locator('#panel').isVisible()) fail("Escape didn't close the panel");

  const zeros = await tab.$$eval('[data-count]', (els) =>
    els.filter((e) => e instanceof HTMLElement && e.offsetParent !== null && e.textContent === '0'),
  );
  if (zeros.length) fail('a filter count shows "0" with no filters set');

  const drawer = () =>
    tab.$eval('#body', (el) => (el instanceof HTMLElement ? el.dataset['drawer'] : ''));
  const railCount = () => tab.locator('#drawer-open [data-count]').textContent();
  if (width > DRAWER_COVERS) {
    await tab.click('#drawer-min');
    if ((await drawer()) !== 'min') fail("the drawer didn't minimise");
    const n = await railCount();
    if (n !== '3') fail(`the rail counts ${n} filters by default, not 3 (the default statuses)`);
    await tab.click('#drawer-open');
    await tab.locator('[data-concept]').first().click();
    await tab.click('#drawer-min');
    if ((await railCount()) !== '4')
      fail(`the rail counts ${await railCount()} after one concept, not 4`);
    await tab.click('#drawer-open');
    await tab.locator('[data-concept][aria-pressed="true"]').first().click();
    await tab.click('#drawer-min');
    await tab.click('#drawer-open');
    if ((await drawer()) !== 'open') fail("the drawer didn't open from its rail");
  } else {
    const n = await tab.locator('#filters-btn [data-count]').textContent();
    if (n !== '3') fail(`the Filters button counts ${n} filters by default, not 3`);
    await tab.click('#filters-btn');
    if ((await drawer()) !== 'open') fail("the Filters button didn't open the drawer");
    await tab.keyboard.press('Escape');
    if ((await drawer()) !== 'min') fail("Escape didn't close the drawer");
  }

  // A tab names its shortcut in its tooltip and aria-keyshortcuts, not beside its label.
  const first = tab.locator('#tabs [role="tab"]').first();
  if ((await first.getAttribute('aria-keyshortcuts')) !== '1')
    fail("the first tab doesn't declare its shortcut, 1");
  if (!(await first.getAttribute('title'))?.endsWith('(1)'))
    fail("the first tab's tooltip doesn't name its shortcut");
  if (/\d/.test((await first.innerText()).trim()))
    fail('a tab still shows its key beside its label');

  // The tab strip scrolls, so a rounded corner on it would clip the end tabs' underlines.
  if ((await tab.$eval('#tabs .ar-tabs', (el) => getComputedStyle(el).borderRadius)) !== '0px')
    fail("the tab strip has rounded corners, which clip the end tabs' underlines");

  if ((await tab.locator('#asof').count()) === 1) {
    // The slider stays put while As of moves: the buttons that appear sit in front of it.
    const sliderBox = async () => {
      const r = await tab.locator('#asof').boundingBox();
      return r ? `${Math.round(r.x)},${Math.round(r.width)}` : '';
    };
    const atToday = await sliderBox();
    // On a wide screen the slider ends the row flush with the top row's last control.
    const ragged = await tab.evaluate(() => {
      if (window.innerWidth <= 760) return 0; // literal-ok: the phone breakpoint
      const s = document.querySelector('#asof')?.getBoundingClientRect();
      const last = document
        .querySelector('.ar-shell-row')
        ?.lastElementChild?.getBoundingClientRect();
      return s && last ? Math.abs(s.right - last.right) : 0;
    });
    if (ragged > 1) fail(`the As of slider's right edge is ${ragged}px off the top row's`);
    await tab.$eval('#asof', (el) => {
      if (!(el instanceof HTMLInputElement)) return;
      el.value = '0';
      el.dispatchEvent(new Event('input', { bubbles: true }));
    });
    if ((await sliderBox()) !== atToday) fail('the As of slider moved when As of left today');
    if (await tab.locator('#asof-today').isHidden()) fail('As of shows no way back to today');
    if ((await tab.$eval('#view', (el) => el.childElementCount)) === 0)
      fail('the Board is empty with As of moved back');
    await tab.click('#asof-today');
    if (await tab.locator('#asof-today').isVisible()) fail("Back to today didn't return to today");
  }
}

/**
 * The rule panel's History draws each event with the Timeline's own mark for its type,
 * and Show in timeline, below the last event, shows the Timeline tab with the rule
 * selected there and its concept's row banded.
 */
async function jumpRuns(tab: Page, fail: (f: string) => void): Promise<void> {
  await tab.keyboard.press('Escape');
  await tab.keyboard.press('1');
  const head = tab.locator('.ar-board-head[aria-expanded="false"]').first();
  if ((await head.count()) > 0) await head.click();
  const card = tab.locator('.ar-card[data-id]').first();
  if ((await card.count()) === 0) return;
  const id = await card.getAttribute('data-id');
  await card.click();
  const marks = await tab.$$eval('#detail .ar-shell-history-item', (items) =>
    items.map((li) => {
      const svg = li.querySelector('.ar-shell-history-mark svg');
      const type = li.querySelector('.ar-shell-history-head b')?.textContent ?? '';
      return { type, mark: svg?.getAttribute('data-type') ?? '', html: svg?.innerHTML ?? '' };
    }),
  );
  if (marks.length === 0) fail('the panel has no history');
  for (const m of marks)
    if (m.mark !== m.type) fail(`a ${m.type} event in the panel is drawn as "${m.mark}"`);
  // Show in timeline sits below the last event, not in the section's header.
  const link = tab.locator(
    '#detail .ar-shell-history + .ar-shell-history-more [data-act="show-timeline"]',
  );
  if ((await link.count()) !== 1)
    return fail('the History has no "Show in timeline" below its events');
  if (!(await link.textContent())?.includes('Show in timeline'))
    fail(`the History's link reads "${await link.textContent()}"`);
  await link.click();
  const active = await tab.getAttribute('[data-view="timeline"]', 'aria-selected');
  if (active !== 'true') return fail("Show in timeline didn't open the Timeline tab");
  if ((await tab.locator('#detail .ar-shell-rule-id').textContent()) !== id)
    fail("Show in timeline didn't keep the panel on the rule");
  const lit = tab.locator(`.ar-timeline-mark[data-id="${id}"][aria-current="true"]`);
  if ((await lit.count()) === 0) fail("Show in timeline didn't select the rule's marks");
  const band = tab.locator(
    '.ar-timeline-grid tbody tr:has(.ar-timeline-mark[aria-current="true"])',
  );
  if ((await band.count()) !== 1) fail("the selected rule's concept row isn't the one banded row");
  for (const m of marks) {
    const legend = await tab
      .locator(`.ar-timeline-legend svg[data-type="${m.type}"]`)
      .first()
      .innerHTML()
      .catch(() => null);
    if (legend !== null && legend !== m.html)
      fail(`the panel's ${m.type} mark differs from the Timeline legend's`);
  }
  await tab.keyboard.press('Escape');
}

/**
 * The shell fills the viewport and only its panes scroll: with every concept open, the rule
 * panel open and each pane scrolled to its end, the document is never taller than the
 * window, on any tab.
 */
async function noPageScroll(tab: Page, fail: (f: string) => void): Promise<void> {
  // A short window, so even the small test registry overflows its panes.
  const size = tab.viewportSize();
  if (size) await tab.setViewportSize({ width: size.width, height: 480 }); // literal-ok: a short window
  await tab.keyboard.press('Escape');
  await tab.keyboard.press('1');
  const all = tab.locator('[data-act="board-collapse-all"]');
  if ((await all.textContent())?.includes('Expand')) await all.click();
  await tab.locator('.ar-card[data-id]').last().click();
  const views = await tab.$$eval('[data-view]', (bs) =>
    bs.map((b) => (b instanceof HTMLElement ? (b.dataset['view'] ?? '') : '')),
  );
  for (const [i, v] of views.entries()) {
    await tab.keyboard.press(String(i + 1));
    const over = await tab.evaluate(() => {
      for (const el of document.querySelectorAll('#view, .ar-shell-scroll'))
        el.scrollTop = el.scrollHeight;
      const doc = document.scrollingElement ?? document.documentElement;
      return doc.scrollHeight - window.innerHeight;
    });
    if (over > 0) fail(`the page itself scrolls by ${over}px on #${v} (only the panes should)`);
  }
  await tab.keyboard.press('Escape');
  if (size) await tab.setViewportSize(size);
}

/** The Theme dialog: opens from the top bar, shows the brand and the contrast, closes with Escape; the default fonts load. */
async function themeRuns(tab: Page, fail: (f: string) => void): Promise<void> {
  await tab.click('#theme-btn');
  const dialog = tab.locator('#theme');
  if (await dialog.isHidden()) return fail("the Theme button didn't open the dialog");
  const text = await dialog.innerText();
  for (const want of ['accent', 'fontSans', 'Contrast in light mode', 'Contrast in dark mode'])
    if (!text.includes(want)) fail(`the Theme dialog doesn't show "${want}"`);
  if (/below \d/.test(text)) fail("the default theme's contrast fails in the Theme dialog");
  await tab.keyboard.press('Escape');
  if (await dialog.isVisible()) fail("Escape didn't close the Theme dialog");
  const fonts = await tab.evaluate(async () => {
    await document.fonts.ready;
    return [document.fonts.check('16px Geist'), document.fonts.check('16px "Geist Mono"')];
  });
  if (!fonts.every(Boolean)) fail("the embedded Geist fonts didn't load");
}

/** As of's What changed list: the count, the list, a row opening the panel, and Escape back to the tab. */
async function changesRuns(tab: Page, fail: (f: string) => void): Promise<void> {
  if ((await tab.locator('#asof').count()) === 0) return;
  await tab.click('[data-view="board"]');
  await tab.$eval('#asof', (el) => {
    if (!(el instanceof HTMLInputElement)) return;
    el.value = '0';
    el.dispatchEvent(new Event('input', { bubbles: true }));
  });
  const btn = tab.locator('#asof-changes');
  if (await btn.isHidden()) return fail('As of in the past shows no "changed" count');
  const n = Number(await tab.locator('#asof-n').innerText());
  await btn.click();
  if ((await tab.locator('#col-head h1').innerText()) !== 'What changed')
    return fail("the changed count didn't open What changed");
  const rows = tab.locator('.ar-shell-change');
  if ((await rows.count()) !== n)
    fail(`What changed lists ${await rows.count()} rules, the count says ${n}`);
  if (n > 0) {
    await rows.first().click();
    if (await tab.locator('#panel').isHidden()) fail("a What changed row didn't open the rule");
    await tab.keyboard.press('Escape');
  }
  await tab.keyboard.press('Escape');
  if ((await tab.locator('#col-head h1').innerText()) === 'What changed')
    fail("Escape didn't return from What changed to the tab");
  await tab.keyboard.press('c');
  if ((await tab.locator('#col-head h1').innerText()) !== 'What changed')
    fail("c didn't open What changed");
  await tab.click('#changes-close');
  if ((await tab.locator('#col-head h1').innerText()) === 'What changed')
    fail("Back to the tab didn't close What changed");
  await tab.click('#asof-today');
}

/** The Agenda: rows, grouping by release, a row opening the panel, and j stepping to a rule. */
async function agendaRuns(tab: Page, fail: (f: string) => void): Promise<void> {
  await tab.click('[data-view="agenda"]');
  const rows = tab.locator('.ar-agenda-row');
  if ((await rows.count()) === 0) return fail('the Agenda has no events');
  await tab.click('[data-g="release"]');
  if ((await tab.locator('.ar-agenda-head').count()) === 0)
    fail('the Agenda has no release groups');
  await tab.click('[data-g="day"]');
  await rows.first().click();
  if (await tab.locator('#panel').isHidden()) fail("an Agenda row didn't open the rule panel");
  await tab.keyboard.press('Escape');
  await tab.keyboard.press('j');
  if ((await tab.locator('.ar-agenda-row[aria-current="true"]').count()) === 0)
    fail("j didn't select a rule in the Agenda");
  await tab.keyboard.press('Escape');
}

/**
 * The Timeline (ADR 0008, decision 11): the grid fills its column, the arrow keys
 * move between cells, Enter lists a cell's events, picking one opens the rule
 * panel, a single mark opens its own rule, Churn shows the heat ramp and `t`
 * swaps the grid for a table.
 */
async function timelineRuns(tab: Page, fail: (f: string) => void): Promise<void> {
  await tab.click('[data-view="timeline"]');
  // At 2000px the grid is never narrower than its column: with few days it fills
  // the column exactly; with many it is wider and scrolls.
  const size = tab.viewportSize();
  if (size) {
    await tab.setViewportSize({ width: 2000, height: size.height }); // literal-ok: a wide screen
    const gap = () =>
      tab.evaluate(() => {
        const scroll = document.getElementById('timeline-scroll');
        const grid = scroll?.querySelector('table');
        if (!scroll || !grid) return Number.NaN;
        const pad = parseFloat(getComputedStyle(scroll).paddingRight) || 0;
        return Math.round(scroll.clientWidth - pad - grid.getBoundingClientRect().width);
      });
    const all = await gap();
    if (!(all <= 0)) fail(`the Timeline grid leaves ${all}px empty at 2000px`);
    await tab.click('[data-tl-range="d7"]');
    const week = await gap();
    if (week !== 0) fail(`the 7-day Timeline grid doesn't fill its column at 2000px (${week}px)`);
    await tab.click('[data-tl-range="all"]');
    await tab.setViewportSize(size);
  }
  // The cells refit their marks after a resize; wait for that before picking one.
  await tab.evaluate(
    () =>
      new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done(null)))),
  );
  const handle = await tab.locator('.ar-timeline-mark:not([hidden])').last().elementHandle();
  if (!handle) return fail('the Timeline has no events');
  const markId = await handle.getAttribute('data-id');
  await handle.click();
  if (await tab.locator('#panel').isHidden()) fail("a Timeline mark didn't open the rule panel");
  else if (!(await tab.locator('#panel').innerText()).includes(markId ?? ' '))
    fail(`a Timeline mark didn't open its own rule, ${markId}`);
  // A selected rule keeps its marks and fades every other one, with no ring.
  const look = await tab.evaluate((id) => {
    const marks = [...document.querySelectorAll<HTMLElement>('.ar-timeline-mark:not([hidden])')];
    const mine = marks.find((m) => m.dataset['id'] === id);
    const other = marks.find((m) => m.dataset['id'] !== id);
    const s = mine ? getComputedStyle(mine) : null;
    return {
      mine: s ? Number(s.opacity) : Number.NaN,
      ring: s
        ? s.boxShadow !== 'none' || (s.outlineStyle !== 'none' && s.outlineWidth !== '0px')
        : true,
      other: other ? Number(getComputedStyle(other).opacity) : Number.NaN,
    };
  }, markId);
  if (look.mine !== 1) fail(`the selected rule's Timeline mark is faded (${look.mine})`);
  if (look.ring) fail("the selected rule's Timeline mark has a ring");
  if (!(look.other < 1))
    fail(`a selected rule didn't fade the other Timeline marks (${look.other})`);
  await tab.keyboard.press('Escape');
  // A crowded cell shows three rows of marks and "+n" on a fourth row of its own.
  const rows = await tab.evaluate(() => {
    const more = document.querySelector<HTMLElement>('.ar-timeline-more:not([hidden])');
    const box = more?.parentElement;
    if (!more || !box) return null;
    const tops = new Set(
      [...box.querySelectorAll<HTMLElement>('.ar-timeline-mark:not([hidden])')].map((m) =>
        Math.round(m.getBoundingClientRect().top),
      ),
    );
    const lowest = Math.max(...tops);
    return { rows: tops.size, below: more.getBoundingClientRect().top >= lowest + 1 };
  });
  if (rows && (rows.rows !== 3 || !rows.below))
    fail(
      `a crowded Timeline cell shows ${rows.rows} rows of marks, "+n" below them: ${rows.below}`,
    );
  const busy = tab.locator('.ar-timeline-slot:has(.ar-timeline-mark) .ar-timeline-cell').last();
  await busy.focus();
  const cellOf = () =>
    tab.evaluate(() =>
      document.activeElement instanceof HTMLElement ? document.activeElement.dataset['cell'] : '',
    );
  const before = await cellOf();
  await tab.keyboard.press('ArrowLeft');
  if ((await cellOf()) === before) fail("the Timeline's arrow keys didn't move");
  await busy.focus();
  await tab.keyboard.press('Enter');
  const event = tab.locator('.ar-timeline-event').first();
  if ((await event.count()) === 0) return fail("Enter didn't list the cell's events");
  await tab.keyboard.press('Tab');
  const onMark = await tab.evaluate(
    () => document.activeElement?.classList.contains('ar-timeline-mark') ?? false,
  );
  if (!onMark) fail("Tab didn't reach the listed cell's marks");
  await event.click();
  if (await tab.locator('#panel').isHidden()) fail("a Timeline event didn't open the rule panel");
  await tab.keyboard.press('Escape');
  await tab.click('[data-tl-mode="churn"]');
  if ((await tab.locator('.ar-timeline-cell[data-heat]').count()) === 0)
    fail('Churn shows no heat');
  await tab.locator('.ar-timeline-cell').first().focus();
  await tab.keyboard.press('t');
  if ((await tab.locator('.ar-timeline-table table').count()) !== 1)
    fail("t didn't show the Timeline as a table");
  await tab.keyboard.press('t');
  await tab.click('[data-tl-mode="events"]');
}

/**
 * The Hive: hovering dots never moves the plot (it once did, when a side panel
 * set the page's height), the keyboard cursor opens a rule, and `t` swaps the
 * plot for its table and back.
 */
async function hiveRuns(tab: Page, fail: (f: string) => void): Promise<void> {
  if ((await tab.locator('[data-view="hive"]').count()) === 0) return;
  await tab.click('[data-view="hive"]');
  const plot = tab.locator('#ar-hive-plot svg');
  if ((await plot.count()) === 0) return fail('the Hive drew no plot');
  const where = async () => {
    const b = await plot.boundingBox();
    const y = await tab.evaluate(() => window.scrollY);
    return b ? `${Math.round(b.x)},${Math.round(b.y)},${y}` : 'none';
  };
  const before = await where();
  const dots = tab.locator('.ar-hive-dot');
  const n = Math.min(await dots.count(), 30);
  for (let i = 0; i < n; i++) {
    await dots.nth(i).hover({ force: true });
    if ((await where()) !== before) return fail(`hovering Hive dot ${i} moved the plot`);
  }
  const kinds = await tab.$$eval('[data-hive-kind][aria-pressed="true"]', (els) =>
    els.map((e) => (e instanceof HTMLElement ? (e.dataset['hiveKind'] ?? '') : '')).toSorted(),
  );
  if (kinds.join() !== 'related,section,symbol')
    fail(`the Hive's default link kinds are ${kinds.join(', ')}, not related, section and symbol`);
  await tab.locator('#ar-hive-plot').focus();
  await tab.keyboard.press('ArrowRight');
  if ((await tab.locator('.ar-hive-cursor:not([hidden])').count()) !== 1)
    fail("the Hive's keyboard cursor didn't show");
  await tab.keyboard.press('Enter');
  if (await tab.locator('#panel').isHidden())
    fail("Enter on the Hive's cursor didn't open the rule");
  await tab.keyboard.press('Escape');
  await tab.keyboard.press('t');
  if ((await tab.locator('.ar-hive-table table').count()) !== 1)
    fail("t didn't show the Hive's table");
  await tab.keyboard.press('t');
  if ((await plot.count()) !== 1) fail("t didn't bring the Hive's plot back");
}

/** The Map tab: points drawn, the keyboard path into the panel, and the table in its place. */
async function mapRuns(tab: Page, fail: (f: string) => void): Promise<void> {
  if ((await tab.locator('[data-view="map"]').count()) === 0) return;
  await tab.click('[data-view="map"]');
  const dots = await tab.locator('#ar-map .ar-map-dot').count();
  if (dots === 0) return fail('the map has no points');
  await tab.focus('#ar-map');
  await tab.keyboard.press('ArrowRight');
  if ((await tab.locator('#ar-map .ar-map-dot[data-kbd]').count()) !== 1)
    fail("an arrow key didn't put the cursor on a point");
  await tab.keyboard.press('Enter');
  if (await tab.locator('#panel').isHidden()) fail("Enter didn't open the rule in the panel");
  await tab.keyboard.press('Escape');
  await tab.click('[data-map-zoom="fit"]');
  await tab.keyboard.press('t');
  if ((await tab.locator('.ar-map-table tr[data-id]').count()) !== dots)
    fail("the table doesn't list every point on the map");
  await tab.keyboard.press('t');
  if ((await tab.locator('#ar-map').count()) !== 1) fail("t didn't bring the map back");
}

/**
 * The Sources tab and the drawer's Health filter (Q29): key 6 opens the tab; on
 * each sub-view a pick lists rules and a listed rule opens the panel; the
 * keyboard cursor moves and Enter picks; `t` swaps a chart for its table and
 * back. A Health check filters every tab and counts as a filter.
 */
async function sourcesRuns(tab: Page, width: number, fail: (f: string) => void): Promise<void> {
  if ((await tab.locator('[data-view="sources"]').count()) === 0) return;
  await tab.click('[data-view="board"]');
  await tab.locator('body').focus();
  await tab.keyboard.press('6');
  if ((await tab.locator('[data-view="sources"][aria-selected="true"]').count()) !== 1)
    return fail("key 6 didn't open the Sources tab");
  const picked = () => tab.locator('.ar-src-picked .ar-src-rule').count();
  const subviews = [
    { id: 'keywords', mark: '.ar-src-kw' },
    { id: 'adrs', mark: '.ar-chart-ribbon' },
    { id: 'code', mark: '.ar-src-cellg' },
  ];
  for (const s of subviews) {
    await tab.click(`[data-srcview="${s.id}"]`);
    const marks = tab.locator(`#ar-src-plot ${s.mark}`);
    if ((await marks.count()) === 0) {
      // A registry with nothing to show (the demo names no code paths) says so instead.
      if ((await tab.locator('.ar-src .ar-empty').count()) !== 1)
        fail(`Sources › ${s.id} drew nothing and says nothing`);
      continue;
    }
    await marks.first().click({ force: true });
    if ((await picked()) === 0) fail(`picking a mark in Sources › ${s.id} listed no rules`);
    else {
      await tab.locator('.ar-src-picked .ar-src-rule').first().click();
      if (await tab.locator('#panel').isHidden())
        fail(`a rule listed in Sources › ${s.id} didn't open the panel`);
      await tab.keyboard.press('Escape');
    }
    await tab.locator('#ar-src-plot').focus();
    await tab.keyboard.press('ArrowRight');
    await tab.keyboard.press('ArrowDown');
    if ((await tab.locator('#ar-src-plot [data-cursor]').count()) !== 1)
      fail(`the keyboard cursor didn't show in Sources › ${s.id}`);
    await tab.keyboard.press('t');
    if ((await tab.locator('.ar-src table').count()) !== 1)
      fail(`t didn't show Sources › ${s.id} as a table`);
    await tab.keyboard.press('t');
    if ((await tab.locator('#ar-src-plot').count()) !== 1)
      fail(`t didn't bring Sources › ${s.id}'s chart back`);
  }

  const covers = width <= DRAWER_COVERS;
  if (covers) await tab.click('#filters-btn');
  const sections = await tab.$$eval('[data-fsec]', (els) =>
    els.map((e) => `${e.getAttribute('data-fsec')}:${e.getAttribute('aria-expanded')}`).join(','),
  );
  if (!/status:true/.test(sections) || !/concepts:true/.test(sections))
    fail(`Status and Concepts don't start open: ${sections}`);
  if (/keywords:true|health:true/.test(sections))
    fail(`Keywords or Health starts open: ${sections}`);
  const badge = await tab.locator('[data-fsec="status"] .ar-pill').textContent();
  if (badge !== '3') fail(`the Status section's badge shows ${badge}, not 3`);
  const health = tab.locator('[data-fsec="health"]');
  if ((await health.count()) === 0) {
    if (covers) await tab.keyboard.press('Escape');
    return;
  }
  await health.click();
  if ((await health.getAttribute('aria-expanded')) !== 'true') fail("Health didn't open");
  const check = tab.locator('[data-health]:not([disabled])').first();
  if ((await check.count()) === 0) {
    if (covers) await tab.keyboard.press('Escape');
    return;
  }
  const shown = async () => tab.$eval('#shown', (el) => el.textContent ?? '');
  const before = await shown();
  await check.click();
  if ((await tab.locator('[data-health][aria-pressed="true"]').count()) !== 1)
    fail("a Health check didn't turn on");
  if ((await shown()) === before) fail("a Health check didn't narrow the shown rules");
  const count = await tab.locator('[data-count]').first().textContent();
  if (count !== '4') fail(`a Health check makes ${count} filters, not 4 (the 3 statuses and it)`);
  if ((await tab.locator('[data-fsec="health"] .ar-pill').textContent()) !== '1')
    fail("Health's badge doesn't show its one filter");
  await tab.locator('[data-health][aria-pressed="true"]').click();
  if ((await shown()) !== before) fail("turning a Health check off didn't restore the rules");
  if (covers) await tab.keyboard.press('Escape');
}

/** The widest window in which the drawer covers the page (shell.css and shell.js match it). */
const DRAWER_COVERS = 760;

if (import.meta.main) await main();
