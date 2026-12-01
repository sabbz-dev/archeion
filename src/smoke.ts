// `pnpm smoke`: builds the page and the specimen for a repo, then opens every tab in
// headless Chromium. It fails on a console error, a page error, a sideways scroll or
// an empty view. On the page it also opens a rule in the panel and closes it with
// Escape, minimises and opens the filter drawer, drags the range and reads it back
// from the URL, pages the Agenda, drives the Hive (hover, keyboard cursor, table),
// pans and zooms the Hive and the Map, and drives the Sources tab and the drawer's Health filter. No pixel snapshots.
//
// With no argument it runs two passes: the demo fixture at every width in both colour
// modes, then the large fixture (src/fixture.ts: 2,000 rules, written to a temp
// folder) at the widest and narrowest widths in one mode, where the Agenda's paging
// checks must run rather than skip. With a repo as the first argument it runs only
// that repo, as the demo pass.
/* oxlint-disable no-await-in-loop -- one page at a time, so each run sees a fresh browser page and failures read in order */
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium, type Browser, type Page } from 'playwright';
import { boardData, boardTokens, readBoardSources, renderBoard, withTheme } from './build.ts';
import { loadConfig, useWorkspace } from './config.ts';
import { writeLargeFixture } from './fixture.ts';
import { readAdrs, readRegistry, readSources } from './registry.ts';
import { ARCHEION_THEME, DEFAULT_THEME, derive, NEUTRAL_THEME, parseTheme } from './theme.ts';

/**
 * The widths the page is checked at (ADR 0008, the supported widths): the designed
 * layout, a small laptop or split screen, and the 400px floor.
 */
export const WIDTHS = [1280, 1024, 400] as const;
export const THEMES = ['light', 'dark'] as const;

interface Pass {
  name: string;
  repoRoot: string;
  widths: readonly number[];
  themes: readonly (typeof THEMES)[number][];
  /** Also open the specimen (it shows the design system, not the repo's data). */
  specimen: boolean;
  /** The large fixture: checks that skip on small data must run. */
  large: boolean;
}

async function main(): Promise<void> {
  const demo = process.argv[2] ?? join(import.meta.dirname, '../fixtures/demo');
  const passes: Pass[] = [
    { name: 'demo', repoRoot: demo, widths: WIDTHS, themes: THEMES, specimen: true, large: false },
  ];
  if (process.argv[2] === undefined) {
    const large = mkdtempSync(join(tmpdir(), 'rules-smoke-large-'));
    writeLargeFixture(large);
    passes.push({
      name: 'large',
      repoRoot: large,
      widths: [WIDTHS[0], WIDTHS[2]],
      themes: ['light'],
      specimen: false,
      large: true,
    });
  }
  const failures: string[] = [];
  let runs = 0;
  const browser = await chromium.launch();
  try {
    for (const pass of passes) {
      const started = Date.now();
      const n = await runPass(browser, pass, (f) => failures.push(f));
      runs += n;
      const secs = ((Date.now() - started) / 1000).toFixed(1);
      console.log(`${pass.name}: ${n} view runs in ${secs}s`);
    }
    await themeChoices(browser, demo, (f) => failures.push(`themes: ${f}`));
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

/**
 * The looks `"theme"` picks, on the demo's data: archeion (with `"mark": false`, so no
 * mark), neutral, and a custom theme.json. Each page wears its own colours in light and
 * dark, and its Theme dialog names it.
 */
async function themeChoices(
  browser: Browser,
  repoRoot: string,
  report: (f: string) => void,
): Promise<void> {
  const home = join(repoRoot, '.archeion');
  useWorkspace({ repoRoot, home, config: loadConfig(home) });
  const custom = parseTheme({ brand: { accent: '#0a7d5a' } }, boardTokens()).theme;
  const looks = [
    { name: 'archeion', theme: ARCHEION_THEME, says: 'Archeion, the default', mark: false },
    { name: 'neutral', theme: NEUTRAL_THEME, says: 'Neutral, built in', mark: true },
    { name: 'custom', theme: custom, says: 'Custom, from theme.json', mark: true },
  ];
  const dir = mkdtempSync(join(tmpdir(), 'rules-smoke-themes-'));
  for (const look of looks) {
    const data = boardData(readRegistry(repoRoot), readAdrs(repoRoot), readSources(repoRoot));
    withTheme(data, look.theme, look.name === 'custom');
    const config: unknown =
      typeof data === 'object' && data !== null ? Reflect.get(data, 'config') : undefined;
    if (typeof config === 'object' && config !== null) Reflect.set(config, 'mark', look.mark);
    const path = join(dir, `${look.name}.html`);
    writeFileSync(path, renderBoard(readBoardSources({ theme: look.theme }), data));
    for (const mode of THEMES) {
      const tab = await browser.newPage({
        viewport: { width: 1280, height: 900 },
        colorScheme: mode,
      });
      const where = `${look.name}, ${mode}`;
      await tab.goto(`file://${path}`);
      const got = await tab.evaluate(() => {
        const s = getComputedStyle(document.documentElement);
        return {
          bg: s.getPropertyValue('--ar-bg').trim(),
          accent: s.getPropertyValue('--ar-accent').trim(),
        };
      });
      const want = derive(look.theme, mode);
      if (got.bg !== want['bg'] || got.accent !== want['accent'])
        report(
          `${where}: the page wears ${got.bg}/${got.accent}, not ${want['bg']}/${want['accent']}`,
        );
      if ((await tab.locator('.ar-shell-mark').count()) !== (look.mark ? 1 : 0))
        report(`${where}: the mark is ${look.mark ? 'missing' : 'shown with "mark": false'}`);
      await tab.click('#theme-btn');
      const text = await tab.locator('#theme').innerText();
      if (!text.includes(look.says))
        report(`${where}: the Theme dialog doesn't say "${look.says}"`);
      if (/below \d/.test(text)) report(`${where}: a contrast pair falls below AA`);
      await tab.close();
    }
  }
  if (derive(NEUTRAL_THEME, 'dark')['bg'] === derive(ARCHEION_THEME, 'dark')['bg'])
    report("neutral's dark background is archeion's, not derived");
}

/** One repo: build its page (and the specimen), then every tab at each width and mode. */
async function runPass(browser: Browser, pass: Pass, report: (f: string) => void): Promise<number> {
  const dir = mkdtempSync(join(tmpdir(), 'rules-smoke-'));
  const { repoRoot } = pass;
  const home = join(repoRoot, '.archeion');
  useWorkspace({ repoRoot, home, config: loadConfig(home) });
  const data = boardData(readRegistry(repoRoot), readAdrs(repoRoot), readSources(repoRoot));
  withTheme(data, DEFAULT_THEME, false);
  const pages = [{ name: 'board', path: join(dir, 'index.html'), specimen: false }];
  if (pass.specimen)
    pages.push({ name: 'specimen', path: join(dir, 'specimen.html'), specimen: true });
  for (const p of pages)
    writeFileSync(p.path, renderBoard(readBoardSources({ specimen: p.specimen }), data));

  let runs = 0;
  for (const page of pages)
    for (const width of pass.widths)
      for (const theme of pass.themes) {
        const tab = await browser.newPage({
          viewport: { width, height: 900 },
          colorScheme: theme,
        });
        const errors: string[] = [];
        tab.on('pageerror', (e) => errors.push(String(e)));
        tab.on('console', (m) => {
          if (m.type() === 'error') errors.push(m.text());
        });
        const name = `${pass.name} ${page.name}`;
        await tab.goto(`file://${page.path}`);
        const views = await tab.$$eval('[data-view]', (bs) =>
          bs.map((b) => (b instanceof HTMLElement ? (b.dataset['view'] ?? '') : '')),
        );
        if (views.length === 0) report(`${name}: no tabs`);
        for (const v of views) {
          const where = `${name} #${v} at ${width}px, ${theme}`;
          await tab.click(`[data-view="${v}"]`);
          const overflow = await tab.evaluate(
            () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
          );
          if (overflow > 0) report(`${where}: scrolls sideways by ${overflow}px`);
          const children = await tab.$eval('#view', (el) => el.childElementCount);
          if (children === 0) report(`${where}: the view is empty`);
          runs++;
        }
        if (!page.specimen) {
          const fail = (f: string) => report(`${name} at ${width}px, ${theme}: ${f}`);
          await shellRuns(tab, width, fail);
          await controlRuns(tab, fail);
          await themeRuns(tab, fail);
          if (pass.name === 'demo') await brandRuns(tab, fail);
          await changesRuns(tab, fail);
          await rangeRuns(tab, page.path, fail);
          await agendaRuns(tab, pass.large, fail);
          await timelineRuns(tab, fail);
          await timelineRows(tab, fail);
          await timelineTips(tab, fail);
          await chartTips(tab, fail);
          await hiveRuns(tab, width, pass.large, fail);
          await mapRuns(tab, width, fail);
          await hitAreas(tab, fail);
          await sourcesRuns(tab, width, fail);
          await keywordHits(tab, fail);
          await nearKeywords(tab, fail);
          await controlTips(tab, fail);
          await jumpRuns(tab, fail);
          await noPageScroll(tab, fail);
        }
        for (const e of errors) report(`${name} at ${width}px, ${theme}: ${e}`);
        await tab.close();
      }
  return runs;
}

/** The shell's own parts: the rule panel, the filter drawer and As of. */
/**
 * One control size: every tab's toolbar controls (Tabs, Buttons, Chips) are as tall as
 * the top bar's colour mode selector (or, where it's hidden, as each other), so the
 * toolbars line up.
 */
async function controlRuns(tab: Page, fail: (f: string) => void): Promise<void> {
  let size = await tab.evaluate(
    () => document.querySelector('.ar-shell-tools .ar-tabs')?.getBoundingClientRect().height || 0,
  );
  if (!size) {
    await tab.click('[data-view="board"]');
    size = await tab.$eval('#col-head .ar-button', (el) => el.getBoundingClientRect().height);
  }
  for (const v of await tab.$$eval('[data-view]', (els) => els.map((e) => e.dataset.view))) {
    await tab.click(`[data-view="${v}"]`);
    const off = await tab.$$eval(
      '#col-head .ar-tabs, #col-head .ar-button, #col-head .ar-chip',
      (els, h) =>
        els
          .map((e) => [e.className, e.getBoundingClientRect().height] as const)
          .filter(([, x]) => Math.abs(x - h) > 0.5)
          .map(([c, x]) => `${c} ${x}px`),
      size,
    );
    if (off.length) fail(`#${v}'s toolbar controls aren't ${size}px tall: ${off.join(', ')}`);
  }
}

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
  if (!(await first.getAttribute('data-tip'))?.endsWith('(1)'))
    fail("the first tab's tooltip doesn't name its shortcut");
  if (/\d/.test((await first.innerText()).trim()))
    fail('a tab still shows its key beside its label');

  // The tabs come in groups (Board │ Agenda, Timeline │ Hive, Map │ Sources), keyed 1–6
  // in that order, with a divider drawn before each group after the first.
  const strip = await tab.$$eval('#tabs [role="tab"]', (els) =>
    els.map((el) => ({
      id: el.getAttribute('data-view'),
      key: el.getAttribute('aria-keyshortcuts'),
      start: el.hasAttribute('data-group-start'),
      divider: getComputedStyle(el, '::before').borderLeftStyle,
    })),
  );
  const ORDER = ['board', 'agenda', 'timeline', 'hive', 'map', 'sources'];
  const STARTS = new Set(['agenda', 'hive', 'sources']);
  const shown = strip.map((t) => t.id).join(' ');
  if (shown !== ORDER.join(' ')) fail(`the tabs run "${shown}", not "${ORDER.join(' ')}"`);
  strip.forEach((t, i) => {
    if (t.key !== String(i + 1)) fail(`the ${t.id} tab's shortcut is ${t.key}, not ${i + 1}`);
    const want = STARTS.has(t.id ?? '');
    if (t.start !== want || (t.divider === 'solid') !== want)
      fail(`the ${t.id} tab ${want ? 'lacks' : 'has'} a group divider before it`);
  });
  // The divider is in the colour of every other border (decorative, like them), and
  // about as tall as a tab's text.
  const look = await tab.evaluate(() => {
    const el = document.querySelector('#tabs [data-group-start]');
    if (!el) return null;
    const before = getComputedStyle(el, '::before');
    const probe = document.createElement('i');
    probe.style.color = getComputedStyle(document.documentElement).getPropertyValue('--ar-line');
    document.body.append(probe);
    const line = getComputedStyle(probe).color;
    probe.remove();
    return {
      colour: before.borderLeftColor,
      line,
      height: parseFloat(before.height),
      text:
        parseFloat(getComputedStyle(el).lineHeight) || parseFloat(getComputedStyle(el).fontSize),
    };
  });
  if (look) {
    if (look.colour !== look.line)
      fail(`the tab-group divider is ${look.colour}, not the borders' ${look.line}`);
    if (look.height < look.text)
      fail(`the tab-group divider is ${look.height}px tall, shorter than a tab's text`);
  }
  await tab.locator('body').focus();
  await tab.keyboard.press('3');
  if ((await tab.locator('[data-view="timeline"][aria-selected="true"]').count()) !== 1)
    fail("key 3 didn't open the Timeline tab");
  await tab.keyboard.press('1');

  // The tab strip scrolls, so a rounded corner on it would clip the end tabs' underlines.
  if ((await tab.$eval('#tabs .ar-tabs', (el) => getComputedStyle(el).borderRadius)) !== '0px')
    fail("the tab strip has rounded corners, which clip the end tabs' underlines");

  if ((await tab.locator('#range').count()) === 1) {
    // On a wide screen the slider ends the row flush with the top row's last control.
    const ragged = await tab.evaluate(() => {
      if (window.innerWidth <= 760) return 0; // literal-ok: the phone breakpoint
      const s = document.querySelector('#range')?.getBoundingClientRect();
      const last = document
        .querySelector('.ar-shell-row')
        ?.lastElementChild?.getBoundingClientRect();
      return s && last ? Math.abs(s.right - last.right) : 0;
    });
    if (ragged > 1) fail(`the range slider's right edge is ${ragged}px off the top row's`);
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

/**
 * The range (ADR 0008, amended 2026-11-30): a clean URL at the default; dragging the start
 * and the end changes the counts, fades the other handle and writes the URL, which reads
 * back the same; the slider never moves; Timeline's presets set the handles; an empty
 * range shows its own empty state; a rule outside the range still opens with a note; and
 * Show in timeline widens a range that misses the rule but keeps one that holds it.
 */
async function rangeRuns(tab: Page, path: string, fail: (f: string) => void): Promise<void> {
  if ((await tab.locator('#range').count()) === 0) return;
  const plain = `file://${path}`;
  try {
    await rangeChecks(tab, plain, fail);
  } finally {
    // The later runs start from the default range and no search.
    await tab.goto(plain);
  }
}
/** The day after a YYYY-MM-DD date. */
function next(d: string): string {
  const x = new Date(d + 'T00:00:00Z');
  x.setUTCDate(x.getUTCDate() + 1);
  return x.toISOString().slice(0, 10); // literal-ok: the YYYY-MM-DD prefix
}
async function rangeChecks(tab: Page, plain: string, fail: (f: string) => void): Promise<void> {
  await tab.goto(plain);
  const search = () => tab.evaluate(() => location.search);
  const readout = () => tab.locator('#range-v').innerText();
  if ((await search()) !== '') fail(`the default range writes "${await search()}" in the URL`);
  if ((await readout()) !== 'All time') fail(`the default range reads "${await readout()}"`);
  if (await tab.locator('#range-reset').isVisible()) fail('Reset shows at the default range');
  const boxOf = async () => {
    const r = await tab.locator('#range').boundingBox();
    return r ? `${Math.round(r.x)},${Math.round(r.y)},${Math.round(r.width)}` : '';
  };
  const box = await boxOf();
  const shown = await tab.locator('#shown').innerText();
  const track = await tab.locator('#range .ar-range-track').boundingBox();
  if (!track) return fail('the range slider has no track');
  const y = track.y + track.height / 2;
  const drag = async (h: string, x: number) => {
    const b = await tab.locator(`#range-${h}`).boundingBox();
    if (!b) return;
    await tab.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    await tab.mouse.down();
    await tab.mouse.move(track.x + track.width * x, y, { steps: 4 }); // literal-ok: pointer steps
    const other = h === 'from' ? 'to' : 'from';
    const faded = await tab.$eval(`#range-${other}`, (el) => Number(getComputedStyle(el).opacity));
    if (!(faded < 1)) fail(`dragging the ${h} handle didn't fade the other`);
    await tab.mouse.up();
  };
  await drag('from', 0.3); // literal-ok: a share of the track
  await drag('to', 0.7); // literal-ok: a share of the track
  const q = await search();
  if (!/from=\d{4}-\d{2}-\d{2}/.test(q) || !/to=\d{4}-\d{2}-\d{2}/.test(q))
    fail(`dragging both handles wrote "${q}" in the URL`);
  if ((await tab.locator('#shown').innerText()) === shown)
    fail(`the drawer's count stayed "${shown}" with the range narrowed`);
  if ((await boxOf()) !== box) fail('the range slider moved when the range changed');
  const text = await readout();
  await tab.goto(plain + q);
  if ((await readout()) !== text)
    fail(`the URL's range reads back as "${await readout()}", not "${text}"`);

  // Timeline's presets set the handles; All goes back to the default.
  await tab.goto(plain);
  await tab.click('[data-view="timeline"]');
  const start = () => tab.getAttribute('#range-from', 'aria-valuenow');
  const before = await start();
  await tab.click('[data-tl-range="d7"]');
  if ((await start()) === before) fail("Timeline's 7 days didn't move the start handle");
  const picked = await tab.$eval('[data-tl-range="d7"]', (el) =>
    [el.getAttribute('aria-checked'), el.getAttribute('aria-selected')].includes('true'),
  );
  if (!picked) fail("Timeline's 7 days isn't shown as the chosen preset");
  await tab.click('[data-tl-range="all"]');
  if ((await search()) !== '') fail("Timeline's All didn't return the range to its default");

  // A range with no events, a rule outside it, and Show in timeline widening it.
  // The shell's `Rules` is a script-level binding, so it's read by an expression.
  const data: unknown = await tab.evaluate(
    "Rules.ctx.allRules.map((r) => [r.id, r.events.map((e) => e.date), ['active', 'decided', 'proposed'].includes(r.status)])",
  );
  const rules = Array.isArray(data)
    ? data.filter(
        (x): x is [string, string[], boolean] =>
          Array.isArray(x) && typeof x[0] === 'string' && Array.isArray(x[1]),
      )
    : [];
  const days = [...new Set(rules.flatMap(([, d]) => d))].toSorted();
  let plan: { gap: string; id: string } | null = null;
  for (let i = 0; i + 1 < days.length && !plan; i++) {
    const gap = next(days[i] ?? '');
    if (gap < (days[i + 1] ?? '')) plan = { gap, id: rules.find((r) => r[2])?.[0] ?? '' };
  }
  if (!plan || !plan.id) return;
  await tab.goto(`${plain}?from=${plan.gap}&to=${plan.gap}#board`);
  if ((await tab.locator('[data-empty="range"]').count()) !== 1)
    fail(`a range with no events (${plan.gap}) shows no empty state of its own`);
  await tab.fill('#q', plan.id);
  await tab.waitForTimeout(250); // literal-ok: the search's pause, in ms
  const more = tab.locator(`#outside [data-id="${plan.id}"]`);
  if ((await more.count()) !== 1) return fail(`${plan.id} isn't listed outside the range`);
  await more.click();
  if ((await tab.locator('#detail [data-note="outside"]').count()) !== 1)
    fail('a rule outside the range opens with no note saying so');
  await tab.click('[data-act="show-timeline"]');
  if ((await tab.locator('.ar-timeline-mark[aria-current="true"]').count()) === 0)
    fail("Show in timeline didn't widen a range that missed the rule");
  if ((await search()) === '') fail('Show in timeline reset the range to its default');
  const kept = await search();
  await tab.click('[data-act="show-timeline"]');
  if ((await search()) !== kept) fail('Show in timeline changed a range that holds the rule');

  // The slider's width comes from the window's alone: wider on a wider screen, and the same
  // box at each width whether the range is the default or set (buttons and a long readout).
  const size = tab.viewportSize();
  const widths: number[] = [];
  for (const w of [1280, 1920]) {
    await tab.setViewportSize({ width: w, height: size?.height ?? 900 }); // literal-ok: a window, not a size on the page
    await tab.goto(plain);
    const atDefault = await boxOf();
    await tab.goto(`${plain}${q}`);
    if ((await boxOf()) !== atDefault)
      fail(`at ${w}px the range slider's box moved when the range was set`);
    widths.push((await tab.locator('#range').boundingBox())?.width ?? 0);
  }
  if (!((widths[1] ?? 0) > (widths[0] ?? 0)))
    fail(`the range slider is no wider at 1920px (${widths[1]}) than at 1280px (${widths[0]})`);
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

/**
 * The top bar's brand: the Archeion mark (a link to Archeion's repo, named, with the
 * shared tooltip rather than a native title), and the title's two words in one weight
 * and size, "Archeion" in the muted colour.
 */
async function brandRuns(tab: Page, fail: (f: string) => void): Promise<void> {
  const mark = await tab.evaluate(() => {
    const a = document.querySelector('.ar-shell-mark');
    if (!(a instanceof HTMLAnchorElement)) return null;
    const r = a.getBoundingClientRect();
    return {
      href: a.href,
      label: a.getAttribute('aria-label'),
      tip: a.dataset['tip'],
      title: a.hasAttribute('title'),
      size: [r.width, r.height],
      inside: r.left >= 0 && r.right <= document.documentElement.clientWidth && r.height > 0,
    };
  });
  if (!mark) return fail('the top bar has no Archeion mark');
  if (mark.href !== 'https://github.com/sabbz-dev/archeion') fail(`the mark links to ${mark.href}`);
  if (mark.label !== 'Built with Archeion' || mark.tip !== 'Built with Archeion' || mark.title)
    fail('the mark is not named "Built with Archeion" with a data-tip and no title');
  if (!mark.inside) fail(`the mark isn't on screen (${mark.size.join('×')})`);
  const title = await tab.evaluate(() => {
    const b = document.getElementById('title');
    if (!b) return null;
    const tool = b.querySelector('.ar-shell-title-tool');
    // A repo with no project name: the title is just "Archeion".
    if (!(tool instanceof HTMLElement))
      return b.textContent?.trim() === 'Archeion'
        ? { weights: ['', ''], sizes: ['', ''], colour: true, text: ' Archeion' }
        : null;
    const [sb, st] = [getComputedStyle(b), getComputedStyle(tool)];
    const muted = getComputedStyle(document.documentElement).getPropertyValue('--ar-muted').trim();
    const probe = document.createElement('i');
    probe.style.color = muted;
    document.body.append(probe);
    const want = getComputedStyle(probe).color;
    probe.remove();
    return {
      weights: [sb.fontWeight, st.fontWeight],
      sizes: [sb.fontSize, st.fontSize],
      colour: st.color === want,
      text: b.textContent?.replace(/\s+/g, ' ').trim(),
    };
  });
  if (!title) return fail("the title has no muted 'Archeion' after the project's name");
  if (title.weights[0] !== title.weights[1] || title.sizes[0] !== title.sizes[1])
    fail(
      `the title's words differ: weights ${title.weights.join('/')}, sizes ${title.sizes.join('/')}`,
    );
  if (!title.colour) fail("the title's 'Archeion' isn't in the muted colour");
  if (!title.text?.endsWith(' Archeion')) fail(`the title reads "${title.text}"`);
}

/** The range's What changed list: the count, the list, a row opening the panel, and Escape back to the tab. */
async function changesRuns(tab: Page, fail: (f: string) => void): Promise<void> {
  if ((await tab.locator('#range').count()) === 0) return;
  await tab.click('[data-view="board"]');
  await tab.locator('#range-to').focus();
  await tab.keyboard.press('Home');
  const btn = tab.locator('#range-changes');
  if (await btn.isHidden()) return fail('a range off its default shows no "changed" count');
  const n = Number(await tab.locator('#range-n').innerText());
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
  await tab.click('#range-reset');
  if (await tab.locator('#range-reset').isVisible())
    fail("Reset didn't return the range to its default");
}

/**
 * The Agenda: the list fills its column, groups start collapsed, a group's header opens
 * and closes it (remembered across groupings), grouping by release, a row opening the
 * panel, and j stepping to a rule.
 */
async function agendaRuns(tab: Page, large: boolean, fail: (f: string) => void): Promise<void> {
  await tab.click('[data-view="agenda"]');
  const heads = tab.locator('.ar-agenda-toggle');
  const rows = tab.locator('.ar-agenda-row');
  if ((await heads.count()) === 0) return fail('the Agenda has no groups');
  if ((await rows.count()) !== 0) fail('an Agenda group starts expanded');
  const narrow = await tab.evaluate(() => {
    const list = document.querySelector('.ar-agenda');
    const view = document.getElementById('view');
    return list && view ? view.clientWidth - list.getBoundingClientRect().width : 0;
  });
  if (narrow > 1) fail(`the Agenda is ${narrow}px narrower than its column`);
  await heads.first().click();
  if ((await heads.first().getAttribute('aria-expanded')) !== 'true')
    fail("an Agenda group's header didn't open it");
  if ((await rows.count()) === 0) return fail('an open Agenda group shows no events');
  await tab.click('[data-g="release"]');
  if ((await heads.count()) === 0) fail('the Agenda has no release groups');
  await tab.click('[data-g="day"]');
  if ((await rows.count()) === 0) fail('the Agenda forgot its open group');
  await rows.first().click();
  if (await tab.locator('#panel').isHidden()) fail("an Agenda row didn't open the rule panel");
  await tab.keyboard.press('Escape');
  await tab.keyboard.press('j');
  if ((await tab.locator('.ar-agenda-row[aria-current="true"]').count()) === 0)
    fail("j didn't select a rule in the Agenda");
  await tab.keyboard.press('Escape');
  await heads.first().click();
  if ((await rows.count()) !== 0) fail("an Agenda group's header didn't close it");
  await agendaPages(tab, large, fail);
}

/**
 * The most groups an Agenda page holds, the events an open group shows at a time by
 * default, and the smallest page size (a group with no more has no pager bar).
 */
const AGENDA_GROUPS = 31;
const AGENDA_GROUP_PAGE = 25;
const AGENDA_MIN_SIZE = 10;

/**
 * The Agenda's pages: by day a page is one month (at most 31 days), by release at most 31
 * releases; with every group open, none shows more than a page of events, and a group's
 * own pager steps to its next events; `,` and `.` step the head's pager.
 */
async function agendaPages(tab: Page, large: boolean, fail: (f: string) => void): Promise<void> {
  const groups = tab.locator('.ar-agenda-group');
  for (const g of ['day', 'release']) {
    await tab.click(`[data-g="${g}"]`);
    const n = await groups.count();
    if (n > AGENDA_GROUPS) fail(`an Agenda page by ${g} has ${n} groups`);
    if (g === 'day') {
      const months = await tab.$$eval('[data-agenda-open]', (els) => [
        ...new Set(els.map((e) => e.getAttribute('data-agenda-open')?.slice(0, 7))),
      ]);
      if (months.length !== 1) fail(`an Agenda page by day spans ${months.join(', ')}`);
    }
    await tab.click('[data-act="agenda-collapse-all"]');
    const per = await tab.$$eval('.ar-agenda-group', (els) =>
      els.map((e) => e.querySelectorAll('.ar-agenda-row').length),
    );
    if (per.some((x) => x === 0)) fail(`Expand all left an Agenda group by ${g} closed`);
    if (per.some((x) => x > AGENDA_GROUP_PAGE))
      fail(`an open Agenda group by ${g} shows ${Math.max(...per)} events`);
    const step = tab.locator('.ar-agenda-pager [data-dir="next"]:not(:disabled)').first();
    if (large && !(await step.count())) fail(`no open Agenda group by ${g} has a second page`);
    if (await step.count()) {
      const key = (await step.getAttribute('data-agenda-page')) ?? '';
      const text = tab
        .locator('.ar-agenda-pager', { has: tab.locator(`[data-agenda-page="${key}"]`) })
        .locator('.ar-pager-text');
      const before = await text.innerText();
      await step.click();
      if ((await text.innerText()) === before) fail(`an Agenda group's pager by ${g} didn't move`);
      const rowsNow = await tab.$$eval('.ar-agenda-group', (els) =>
        Math.max(...els.map((e) => e.querySelectorAll('.ar-agenda-row').length)),
      );
      if (rowsNow > AGENDA_GROUP_PAGE) fail(`an Agenda group's next page shows ${rowsNow} events`);
      // The numbered pages: the current one is marked, and the last one jumps there.
      const nums = tab.locator(`.ar-pager-num[data-agenda-page="${key}"]:visible`);
      if ((await nums.count()) === 0)
        fail(`an Agenda group by ${g} with pages has no page numbers`);
      else {
        const lastNum = nums.last();
        const to = await lastNum.innerText();
        await lastNum.click();
        const now = await tab
          .locator(`.ar-pager-num[data-agenda-page="${key}"][aria-current="page"]:visible`)
          .innerText();
        if (now !== to) fail(`page ${to} of an Agenda group by ${g} showed page ${now}`);
        await pagerSteady(tab, key, g, fail);
      }
    }
    // A pager bar exactly when a group has more events than the smallest page size.
    const wrong = await tab.$$eval(
      '.ar-agenda-group',
      (els, min) =>
        els.filter(
          (e) =>
            Number(e.querySelector('.ar-agenda-toggle .ar-pill')?.textContent) > min !==
            Boolean(e.querySelector('.ar-agenda-pager')),
        ).length,
      AGENDA_MIN_SIZE,
    );
    if (wrong)
      fail(`${wrong} Agenda group(s) by ${g} have a pager bar they shouldn't, or lack one`);
    const label = () => tab.locator('#col-head .ar-pager-text').innerText();
    const was = await label();
    const older = await tab.locator('#col-head [data-act="agenda-older"]').count();
    const canStep = await tab.locator('#col-head [data-act="agenda-older"]:not(:disabled)').count();
    if (large && !canStep) fail(`the Agenda by ${g} has no second page`);
    await tab.locator('#col-head').click({ position: { x: 1, y: 1 } });
    await tab.keyboard.press(',');
    if (older && (await label()) === was) fail(`, didn't step the Agenda by ${g} to an older page`);
    if (older) await tab.keyboard.press('.');
    if ((await label()) !== was) fail(`. didn't step the Agenda by ${g} back`);
    await tab.click('[data-act="agenda-collapse-all"]');
  }
  await tab.click('[data-g="day"]');
  await agendaSizes(tab, large, fail);
}

/**
 * A group's numbered pages keep their slot count and width while paging: from the
 * first page, step forward up to 8 pages, then jump to the last; every page shows the
 * same slots ("…" included) at the same width.
 */
async function pagerSteady(
  tab: Page,
  key: string,
  g: string,
  fail: (f: string) => void,
): Promise<void> {
  const pages = tab.locator(`.ar-pager-pages:visible:has([data-agenda-page="${key}"])`);
  const measure = (): Promise<string> =>
    pages.evaluate(
      (el) => `${el.children.length} slots, ${Math.round(el.getBoundingClientRect().width)}px`,
    );
  await pages.locator('.ar-pager-num').first().click();
  const want = await measure();
  const seen = [want];
  for (let i = 0; i < 8; i++) {
    const forward = tab.locator(`[data-agenda-page="${key}"][data-dir="next"]:not(:disabled)`);
    if ((await forward.count()) === 0) break;
    await forward.click();
    seen.push(await measure());
  }
  await pages.locator('.ar-pager-num').last().click();
  seen.push(await measure());
  const odd = seen.filter((s) => s !== want);
  if (odd.length) fail(`an Agenda group's pager by ${g} changed from ${want} to ${odd[0]}`);
}

/**
 * The Agenda's page size: in a group with more than two pages of 10, on its second page,
 * choosing 10 shows 10 events and lands on the page holding the first event shown, which
 * stays in view; the choice survives a reload. Data without such a group skips it.
 */
async function agendaSizes(tab: Page, large: boolean, fail: (f: string) => void): Promise<void> {
  const pick = async (): Promise<string | null> => {
    for (const g of ['release', 'day']) {
      await tab.click(`[data-g="${g}"]`);
      await tab.click('[data-act="agenda-collapse-all"]');
      const key = await tab.$$eval(
        '.ar-agenda-group',
        (els, need) =>
          els
            .find((e) => Number(e.querySelector('.ar-agenda-toggle .ar-pill')?.textContent) > need)
            ?.getAttribute('data-group') ?? null,
        AGENDA_GROUP_PAGE + AGENDA_MIN_SIZE,
      );
      if (key) return key;
      await tab.click('[data-act="agenda-collapse-all"]');
    }
    return null;
  };
  const key = await pick();
  if (!key) {
    if (large) fail('no Agenda group is big enough to try the page size');
    return;
  }
  const group = tab.locator(`.ar-agenda-group[data-group="${key}"]`);
  const select = group.locator('[data-agenda-size]');
  await group.locator('[data-dir="next"]').click();
  const first = AGENDA_GROUP_PAGE; // the second page of 25 starts at event 25
  await select.selectOption(String(AGENDA_MIN_SIZE));
  const rows = await group.locator('.ar-agenda-row').count();
  if (rows !== AGENDA_MIN_SIZE) fail(`a page size of 10 shows ${rows} events`);
  const row = group.locator(`.ar-agenda-row[data-n="${first}"]`);
  if ((await row.count()) === 0) fail('a new page size lost the first event shown');
  else if (!(await row.isVisible()) || !(await row.evaluate(inView)))
    fail('a new page size scrolled the first event shown out of view');
  await tab.reload();
  await tab.click('[data-view="agenda"]');
  const kept = await tab.locator('[data-agenda-size]').first().inputValue();
  if (kept !== String(AGENDA_MIN_SIZE)) fail(`the Agenda's page size came back as ${kept}`);
  await tab.locator('[data-agenda-size]').first().selectOption(String(AGENDA_GROUP_PAGE));
  await tab.click('[data-act="agenda-collapse-all"]');
  await tab.click('[data-g="day"]');
}

/** Whether an element lies inside the view's scrolled box. */
function inView(el: Element): boolean {
  const view = document.getElementById('view');
  if (!view) return false;
  const r = el.getBoundingClientRect();
  const v = view.getBoundingClientRect();
  return r.bottom > v.top && r.top < v.bottom;
}

/**
 * The Timeline's rows: a divider runs under each row's label as well as its lanes, the
 * row under the pointer is lit across, and marks in a row sit as far apart as their rows.
 */
async function timelineRows(tab: Page, fail: (f: string) => void): Promise<void> {
  await tab.click('[data-view="timeline"]');
  const row = tab.locator('.ar-timeline-grid tbody tr').first();
  if ((await row.count()) === 0) return;
  const label = await row.locator('th').evaluate((th) => getComputedStyle(th).borderBottomStyle);
  if (label !== 'solid') fail("a Timeline row's label has no divider under it");
  // The first row has a divider above it as well, in the label column and the lanes.
  const tops = await row.evaluate((tr) =>
    [...tr.children].map((c) => getComputedStyle(c).borderTopStyle),
  );
  if (tops.some((t) => t !== 'solid')) fail("the Timeline's first row has no divider above it");
  const before = await row.evaluate((tr) => getComputedStyle(tr).backgroundColor);
  await row.locator('th').hover();
  const lit = await row.evaluate((tr) => getComputedStyle(tr).backgroundColor);
  if (lit === before) fail("hovering a Timeline row's label doesn't light the row");
  const gaps = await tab.evaluate(() => {
    const box = document.querySelector('.ar-timeline-marks');
    if (!box) return null;
    const st = getComputedStyle(box);
    return { row: parseFloat(st.rowGap), col: parseFloat(st.columnGap) };
  });
  if (gaps && !(gaps.col > 0 && gaps.col === gaps.row))
    fail(`a Timeline cell's marks are ${gaps.col}px apart in a row and ${gaps.row}px between rows`);
  await tab.mouse.move(0, 0);
}

/**
 * The Timeline's tooltips (AR.tooltip, no native title): a mark's shows on hover and on
 * keyboard focus, names its rule, hides on Escape (which leaves the panel alone), and stays
 * inside the window; a "+n" row's lists the events it hides.
 */
async function timelineTips(tab: Page, fail: (f: string) => void): Promise<void> {
  await tab.click('[data-view="timeline"]');
  await tab.click('[data-tl-range="all"]');
  const mark = tab.locator('.ar-timeline-mark:not([hidden])').first();
  if ((await mark.count()) === 0) return;
  if ((await tab.locator('.ar-timeline-mark[title]').count()) > 0)
    fail('a Timeline mark still has a native title');
  const tip = tab.locator('#ar-tooltip');
  const id = (await mark.getAttribute('data-id')) ?? '';
  const inside = () =>
    tip.evaluate((el) => {
      const r = el.getBoundingClientRect();
      return r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight;
    });
  // Scroll first: a scroll hides a pointer's tooltip, and hover() would scroll after it showed.
  await mark.scrollIntoViewIfNeeded();
  await tab.evaluate(() => new Promise((done) => requestAnimationFrame(() => done(null))));
  await mark.hover();
  if (!(await tip.isVisible())) return fail('hovering a Timeline mark shows no tooltip');
  if (!(await tip.innerText()).includes(id)) fail(`a Timeline mark's tooltip doesn't name ${id}`);
  // Its background is the theme's surface, so it's dark in dark mode and light in light mode.
  const shade = await tip.evaluate((el) => {
    const page = document.documentElement;
    const mode =
      page.dataset['theme'] === 'dark' ||
      (page.dataset['theme'] !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches)
        ? 'dark'
        : 'light';
    const [r = 0, g = 0, b = 0] = (getComputedStyle(el).backgroundColor.match(/[\d.]+/g) ?? [])
      .slice(0, 3)
      .map(Number);
    return { mode, lum: (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255 };
  });
  if (shade.mode === 'dark' ? shade.lum > 0.35 : shade.lum < 0.65)
    fail(
      `the tooltip's background is ${shade.mode === 'dark' ? 'light' : 'dark'} in ${shade.mode} mode`,
    );
  if (!(await inside())) fail("a Timeline mark's tooltip runs off the window on hover");
  await tab.mouse.move(0, 0);
  if (await tip.isVisible()) fail('the Timeline tooltip stays after the pointer leaves');
  // Keyboard focus shows it too: Enter lists a busy cell, Tab reaches its first mark.
  const busy = tab.locator('.ar-timeline-slot:has(.ar-timeline-mark) .ar-timeline-cell').last();
  await busy.focus();
  await tab.keyboard.press('Enter');
  await tab.keyboard.press('Tab');
  const focused = tab.locator('.ar-timeline-mark:focus');
  if ((await focused.count()) === 0) return fail("Tab didn't reach a listed cell's marks");
  if (!(await tip.isVisible())) return fail('focusing a Timeline mark shows no tooltip');
  if (!(await inside())) fail("a Timeline mark's tooltip runs off the window on focus");
  if ((await focused.getAttribute('aria-describedby')) !== 'ar-tooltip')
    fail("a focused Timeline mark isn't described by its tooltip");
  // The first Escape only hides the tooltip; the mark keeps the focus.
  await tab.keyboard.press('Escape');
  if (await tip.isVisible()) fail("Escape doesn't hide a Timeline mark's tooltip");
  if ((await focused.count()) === 0) fail('the Escape that hid the tooltip also moved the focus');
  await tab.locator('body').focus();
  const more = tab.locator('.ar-timeline-more:not([hidden])').first();
  if ((await more.count()) > 0) {
    await more.scrollIntoViewIfNeeded();
    await tab.evaluate(() => new Promise((done) => requestAnimationFrame(() => done(null))));
    await more.hover();
    if (!(await tip.isVisible()) || (await tip.locator('li').count()) === 0)
      fail('hovering "+n" shows no list of the events it hides');
    await tab.mouse.move(0, 0);
  }
  // Changing the tab hides it, even with the pointer still where it was.
  await mark.scrollIntoViewIfNeeded();
  await tab.evaluate(() => new Promise((done) => requestAnimationFrame(() => done(null))));
  await mark.hover();
  await tab.keyboard.press('1');
  if (await tip.isVisible()) fail('the tooltip stays after the tab changes');
  await tab.mouse.move(0, 0);
}

/**
 * The charts' marks use the shared tooltip, not a native one: on the Hive, the Map and
 * each Sources view, no data mark has a `title` (attribute or SVG element), and hovering
 * one shows the shared tooltip, inside the window.
 */
async function chartTips(tab: Page, fail: (f: string) => void): Promise<void> {
  const charts = [
    { view: 'hive', sub: '', mark: '.ar-hive-dot' },
    { view: 'map', sub: '', mark: '.ar-map-dot' },
    { view: 'sources', sub: 'keywords', mark: '.ar-src-kw' },
    { view: 'sources', sub: 'adrs', mark: '.ar-chart-ribbon' },
    { view: 'sources', sub: 'code', mark: '.ar-src-cellg' },
  ];
  const tip = tab.locator('#ar-tooltip');
  for (const c of charts) {
    if ((await tab.locator(`[data-view="${c.view}"]`).count()) === 0) continue;
    await tab.click(`[data-view="${c.view}"]`);
    if (c.sub) await tab.click(`[data-srcview="${c.sub}"]`);
    const where = c.sub ? `${c.view} (${c.sub})` : c.view;
    const native = await tab
      .locator(`${c.mark}[title], ${c.mark} title, .ar-chart-node title, .ar-src-node title`)
      .count();
    if (native > 0) fail(`${native} ${where} marks still have a native title`);
    // A mark inside the window that the pointer can reach (a zoomed or large chart has
    // some outside it, and the panel or a label may cover others).
    const i = await tab.$$eval(c.mark, (els) =>
      els.findIndex((el) => {
        const r = el.getBoundingClientRect();
        const [x, y] = [r.left + r.width / 2, r.top + r.height / 2];
        // On top at its centre too: not under the rule panel, a label or another mark.
        const top = r.width > 0 && x > 0 && y > 0 && x < innerWidth && y < innerHeight;
        const hit = top ? document.elementFromPoint(x, y) : null;
        return !!hit && (hit === el || el.contains(hit));
      }),
    );
    if (i < 0) continue;
    await tab.locator(c.mark).nth(i).hover({ force: true });
    if (!(await tip.isVisible())) {
      fail(`hovering a ${where} mark shows no tooltip`);
      continue;
    }
    const inside = await tip.evaluate((el) => {
      const r = el.getBoundingClientRect();
      return r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight;
    });
    if (!inside) fail(`a ${where} mark's tooltip runs off the window`);
    await tab.mouse.move(0, 0);
  }
  if ((await tab.locator('[data-srcview="keywords"]').count()) > 0)
    await tab.click('[data-srcview="keywords"]');
}

/**
 * The Timeline (ADR 0008, decision 11): the grid fills its column, the arrow keys
 * move between cells, Enter lists a cell's events, picking one opens the rule
 * panel, a single mark opens its own rule, Churn shows the heat ramp and `t`
 * swaps the grid for a table.
 */
async function timelineRuns(tab: Page, fail: (f: string) => void): Promise<void> {
  await tab.click('[data-view="timeline"]');
  // A mark is a --ar-timeline-mark square holding a --ar-timeline-icon icon, and its rows
  // of marks are --ar-timeline-mark-gap apart (Q29: 14px, 12px, one spacing step).
  const sized = await tab.evaluate(() => {
    const m = document.querySelector<HTMLElement>('.ar-timeline-mark');
    const box = m?.closest<HTMLElement>('.ar-timeline-marks');
    if (!m || !box) return null;
    const root = getComputedStyle(document.documentElement);
    const [wantMark = 0, wantIcon = 0, wantGap = 0] = [
      '--ar-timeline-mark',
      '--ar-timeline-icon',
      '--ar-timeline-mark-gap',
    ].map((name) => {
      const probe = document.createElement('div');
      probe.style.width = `var(${name})`;
      document.body.append(probe);
      const w = probe.getBoundingClientRect().width;
      probe.remove();
      return w;
    });
    const icon = m.querySelector('.ar-symbol-icon')?.getBoundingClientRect();
    return {
      mark: m.getBoundingClientRect().height,
      icon: icon ? icon.width : 0,
      gap: parseFloat(getComputedStyle(box).rowGap) || 0,
      wantMark,
      wantIcon,
      wantGap,
      token: root.getPropertyValue('--ar-timeline-mark').trim(),
    };
  });
  if (sized) {
    if (sized.token !== '14px') fail(`--ar-timeline-mark is ${sized.token}, not 14px`);
    if (Math.abs(sized.mark - sized.wantMark) > 0.5)
      fail(`a Timeline mark is ${sized.mark}px high, not ${sized.wantMark}px`);
    if (Math.abs(sized.icon - sized.wantIcon) > 0.5)
      fail(`a Timeline mark's icon is ${sized.icon}px, not ${sized.wantIcon}px`);
    if (!(sized.gap > 0) || Math.abs(sized.gap - sized.wantGap) > 0.5)
      fail(`a Timeline cell's rows of marks are ${sized.gap}px apart, not ${sized.wantGap}px`);
  }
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
async function hiveRuns(
  tab: Page,
  width: number,
  large: boolean,
  fail: (f: string) => void,
): Promise<void> {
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
  // The default kinds are on, except those disabled for having nothing to draw (Q16).
  const kinds = await tab.$$eval('[data-hive-kind]', (els) =>
    els
      .filter(
        (e) =>
          e.getAttribute('aria-pressed') === 'true' || e.getAttribute('aria-disabled') === 'true',
      )
      .map((e) => (e instanceof HTMLElement ? (e.dataset['hiveKind'] ?? '') : ''))
      .toSorted(),
  );
  const off = await tab.$$eval('[data-hive-kind][aria-disabled="true"]', (els) =>
    els.map((e) => (e instanceof HTMLElement ? (e.dataset['hiveKind'] ?? '') : '')),
  );
  const want = ['related', 'section', 'symbol', ...off.filter((k) => k === 'code')].toSorted();
  if (kinds.join() !== want.join())
    fail(`the Hive's default link kinds are ${kinds.join(', ')}, not related, section and symbol`);
  // A chip's number counts its kind's links across concepts whether the chip is on or off.
  const chipCounts = (): Promise<string[]> =>
    tab.$$eval('[data-hive-kind]', (els) =>
      els.map((e) => (e.textContent ?? '').replace(/\s+/g, ' ').trim()),
    );
  const counted = await chipCounts();
  const usable = await tab.$$eval('[data-hive-kind]:not([aria-disabled="true"])', (els) =>
    els.map((e) => e.getAttribute('data-hive-kind') ?? ''),
  );
  for (const k of usable) await tab.click(`[data-hive-kind="${k}"]`);
  if ((await chipCounts()).join('|') !== counted.join('|'))
    fail(`turning a Hive link kind on or off changed the chips' counts (${counted.join(', ')})`);
  for (const k of usable) await tab.click(`[data-hive-kind="${k}"]`);
  await hiveEmptyKinds(tab, fail);
  await linkColours(tab, 'hive', fail);
  await hiveKeys(tab, large, fail);
  await hiveSelection(tab, fail);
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
  await zoomRuns(tab, 'hive', width, fail);
  await hiveCentreBeforeRedraw(tab, fail);
  await markSizes(tab, 'hive', fail);
}

/**
 * The link kinds' colours read on everything they sit on (grill Q12, Q22): each chip's
 * mark against what the chip paints over, its own tint when on and the bar behind it when
 * off, and each drawn link against the plot, at 3:1 or more. The chips tell on from off by
 * shape: on, the mark is filled and the chip tinted; off, the mark is an empty ring and the
 * chip has no background.
 */
async function linkColours(
  tab: Page,
  view: 'hive' | 'map',
  fail: (f: string) => void,
): Promise<void> {
  const sel =
    view === 'hive'
      ? { chip: '[data-hive-kind]', plot: '#ar-hive-plot', link: '.ar-hive-link' }
      : { chip: '[data-act="map-kind"]', plot: '#ar-map', link: '.ar-map-edge' };
  const low = await tab.evaluate((at) => {
    // oxlint-disable-next-line unicorn/consistent-function-scoping -- it runs in the page, so it must be defined there
    const rgba = (s: string): number[] | null => {
      const m = /rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?\)/.exec(s);
      if (m)
        return [Number(m[1]), Number(m[2]), Number(m[3]), m[4] === undefined ? 1 : Number(m[4])];
      // A color-mix() result, which the browser gives as color(srgb r g b / a), each 0–1.
      const c = /color\(srgb ([\d.e-]+) ([\d.e-]+) ([\d.e-]+)(?: \/ ([\d.e-]+))?\)/.exec(s);
      if (!c) return null;
      return [Number(c[1]) * 255, Number(c[2]) * 255, Number(c[3]) * 255, Number(c[4] ?? 1)];
    };
    const rgb = (s: string): number[] | null => {
      const c = rgba(s);
      return c && c[3]! > 0 ? c.slice(0, 3) : null;
    };
    // oxlint-disable-next-line unicorn/consistent-function-scoping -- it runs in the page, so it must be defined there
    const lum = (c: number[]) => {
      const [r, g, b] = c.map((v) => {
        const x = v / 255;
        return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
    };
    const ratio = (a: number[], b: number[]) => {
      const [x, y] = [lum(a), lum(b)].toSorted((p, q) => q - p);
      return (x! + 0.05) / (y! + 0.05);
    };
    /** What shows at `el`: its background and those under it, see-through ones blended in. */
    const behind = (el: Element | null): number[] | null => {
      const layers: number[][] = [];
      for (let e = el; e; e = e.parentElement) {
        const c = rgba(getComputedStyle(e).backgroundColor);
        if (!c || c[3] === 0) continue;
        layers.push(c);
        if (c[3] === 1) break;
      }
      if (!layers.length || layers[layers.length - 1]![3] !== 1) return null;
      return layers.reduceRight<number[]>(
        (under, top) => [0, 1, 2].map((i) => top[i]! * top[3]! + under[i]! * (1 - top[3]!)),
        layers[layers.length - 1]!.slice(0, 3),
      );
    };
    const out: string[] = [];
    for (const chip of document.querySelectorAll(at.chip)) {
      const name = chip.getAttribute('data-hive-kind') ?? chip.getAttribute('data-kind');
      const on = chip.getAttribute('aria-pressed') === 'true';
      const mark = chip.querySelector('.ar-chip-mark');
      if (!mark) {
        out.push(`the ${name} chip has no mark`);
        continue;
      }
      const ms = getComputedStyle(mark);
      const fill = rgb(ms.backgroundColor);
      const tint = rgb(getComputedStyle(chip).backgroundColor);
      if (on && (!fill || !tint)) out.push(`the ${name} chip is on but its dot isn't filled`);
      if (!on && (fill || tint)) out.push(`the ${name} chip is off but isn't an empty ring`);
      const c = rgb(ms.borderTopColor);
      const bg = behind(chip);
      if (c && bg && ratio(c, bg) < 3)
        out.push(`the ${name} chip's mark is ${ratio(c, bg).toFixed(2)}:1`);
    }
    const plot = behind(document.querySelector(at.plot));
    for (const l of [...document.querySelectorAll(at.link)].slice(0, 50)) {
      const c = rgb(getComputedStyle(l).stroke);
      if (c && plot && ratio(c, plot) < 3) out.push(`a link is ${ratio(c, plot).toFixed(2)}:1`);
    }
    return [...new Set(out)];
  }, sel);
  for (const l of low) fail(`${view === 'hive' ? 'the Hive' : 'the map'}'s link colours: ${l}`);
}

/**
 * A link kind with no links across concepts in view (grill Q16): its chip keeps its 0, is
 * disabled with a tooltip giving the count inside concepts, and a click doesn't turn it on.
 */
async function hiveEmptyKinds(tab: Page, fail: (f: string) => void): Promise<void> {
  const chips = await tab.$$eval('[data-hive-kind]', (els) =>
    els.map((e) => ({
      kind: e.getAttribute('data-hive-kind') ?? '',
      count: e.querySelector('.ar-chip-count')?.textContent?.trim() ?? '',
      disabled: e.getAttribute('aria-disabled') === 'true',
      pressed: e.getAttribute('aria-pressed') === 'true',
      title: e.getAttribute('data-tip') ?? '',
    })),
  );
  for (const c of chips) {
    const keys = await tab.locator(`input[data-hive-key^="${c.kind} "]`).count();
    if ((c.count === '0' && keys === 0) !== c.disabled)
      fail(`the Hive's ${c.kind} chip shows ${c.count} but is ${c.disabled ? '' : 'not '}disabled`);
    if (!c.disabled) continue;
    if (c.pressed) fail(`the Hive's disabled ${c.kind} chip shows as on`);
    if (!/^No .+ links across concepts in view \([\d,]+ inside concepts\)$/.test(c.title))
      fail(`the Hive's disabled ${c.kind} chip has no tooltip saying why: "${c.title}"`);
    await tab.click(`[data-hive-kind="${c.kind}"]`, { force: true });
    if ((await tab.getAttribute(`[data-hive-kind="${c.kind}"]`, 'aria-pressed')) === 'true')
      fail(`clicking the Hive's disabled ${c.kind} chip turned it on`);
  }
}

/**
 * Keys too common to draw (grill Q13, Q14, Q18, Q20), on the large repo where some are:
 * each listed key is over the cap among the rules in view and says what ticking it costs;
 * ticking one draws its links while its kind's chip is on, its chip counts them, turning
 * the chip off takes them away and makes the box unavailable, and unticking removes them.
 */
async function hiveKeys(tab: Page, large: boolean, fail: (f: string) => void): Promise<void> {
  const boxes = tab.locator('input[data-hive-key]');
  if ((await boxes.count()) === 0) {
    if (large) fail('the large repo lists no keys too common to draw on the Hive');
    return;
  }
  const shown = await tab.locator('.ar-hive-dot').count();
  const metas = await tab.$$eval('.ar-hive-key-meta', (els) =>
    els.map((e) => (e.textContent ?? '').replace(/\s+/g, ' ').trim()),
  );
  for (const m of metas)
    if (!/, [\d,]+ rules, [\d,]+ links?$/.test(m))
      fail(`a too-common key doesn't say its rules and links in view: "${m}"`);
  const over = metas.map((m) => Number((/([\d,]+) rules/.exec(m)?.[1] ?? '').replaceAll(',', '')));
  const cap = Number(
    /more than (\d+)/.exec((await tab.locator('.ar-hive-note summary').textContent()) ?? '')?.[1],
  );
  if (over.some((n) => !(n > cap && n <= shown)))
    fail(
      `a key listed as too common has a count that isn't over the cap in view: ${over.join(', ')}`,
    );
  const kind = ((await boxes.first().getAttribute('data-hive-key')) ?? '').split(' ')[0]!;
  const chip = `[data-hive-kind="${kind}"]`;
  const isOn = async () => (await tab.getAttribute(chip, 'aria-pressed')) === 'true';
  const count = async () =>
    Number(((await tab.locator(`${chip} .ar-chip-count`).textContent()) ?? '').trim());
  await tab.click('.ar-hive-note summary');
  const wasOn = await isOn();
  // While the kind is off, the key's box is unavailable and says why.
  if (wasOn) await tab.click(chip);
  if (!(await boxes.first().isDisabled()))
    fail(`a too-common ${kind} key can be ticked while its kind is off`);
  if (
    !((await tab.locator('.ar-check').first().getAttribute('data-tip')) ?? '').startsWith(
      'Turn on ',
    )
  )
    fail(`a too-common ${kind} key's box doesn't say why it is unavailable`);
  await tab.click(chip);
  const before = await tab.locator('.ar-hive-link').count();
  const counted = await count();
  await boxes.first().check();
  const after = await tab.locator('.ar-hive-link').count();
  if (!(after > before)) fail(`ticking a too-common key drew no links (${before} → ${after})`);
  if ((await count()) - counted !== after - before)
    fail(`the ${kind} chip doesn't count a ticked key's links (${counted} → ${await count()})`);
  await tab.click(chip);
  if ((await tab.locator('.ar-hive-link').count()) >= after)
    fail(`turning the ${kind} chip off kept a ticked key's links`);
  await tab.click(chip);
  await boxes.first().uncheck();
  if ((await tab.locator('.ar-hive-link').count()) !== before)
    fail("unticking a too-common key didn't take its links away");
  if (!wasOn) await tab.click(chip);
  await tab.click('.ar-hive-note summary');
}

/**
 * Selection (grill Q15): a picked dot keeps itself, its links and the rules it links to at
 * full strength and everything else fades; Escape brings it all back.
 */
async function hiveSelection(tab: Page, fail: (f: string) => void): Promise<void> {
  const dots = tab.locator('.ar-hive-dot');
  if ((await dots.count()) < 2) return;
  // The step before closes the note under the plot, so the plot's box grows and the Hive
  // is redrawn for it a frame later, every dot moving (13px on the 2,000-rule repo at
  // 400px). Picking a dot before that redraw and clicking it during it missed the dot, or
  // hit one already replaced. Wait until the drawing has held still for a frame.
  await tab.evaluate(
    () =>
      new Promise((done) => {
        const until = performance.now() + 2000; // literal-ok: a timeout, not a size
        let last: Element | null = null;
        const step = () => {
          const now = document.querySelector('#ar-hive-plot svg');
          if ((now && now === last) || performance.now() > until) return done(null);
          last = now;
          requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      }),
  );
  // A dot the pointer can reach: on the 2,000-rule repo the first dot sits on a crowded
  // axis, drawn too small (by the room it has) to be clicked reliably.
  const id = await tab.$$eval('.ar-hive-dot', (els) => {
    const el = els.find((d) => {
      const r = d.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) return false;
      return document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) === d;
    });
    return el ? el.getAttribute('data-id') : null;
  });
  if (!id) return fail('no Hive dot is big enough to click');
  await tab.locator(`.ar-hive-dot[data-id="${id}"]`).click({ force: true });
  const seen = await tab.evaluate(() => {
    const all = [...document.querySelectorAll('.ar-hive-dot')];
    // oxlint-disable-next-line unicorn/consistent-function-scoping -- it runs in the page, so it must be defined there
    const op = (e: Element) => Number(getComputedStyle(e).opacity);
    return {
      hotFull: all.filter((d) => d.hasAttribute('data-hot')).every((d) => op(d) === 1),
      restFaded: all.filter((d) => !d.hasAttribute('data-hot')).every((d) => op(d) < 1),
      selected: all.filter((d) => d.hasAttribute('data-sel')).length,
    };
  });
  if (seen.selected !== 1 || !seen.hotFull || !seen.restFaded)
    fail(`selecting a Hive dot didn't fade everything else (${JSON.stringify(seen)})`);
  // The pointer leaves the plot, so no dot under it is being previewed.
  await tab.mouse.move(0, 0);
  await tab.keyboard.press('Escape');
  const faded = await tab.evaluate(
    () =>
      [...document.querySelectorAll('.ar-hive-dot')].filter(
        (d) => Number(getComputedStyle(d).opacity) < 1,
      ).length,
  );
  if (faded > 0) fail(`after Escape, ${faded} Hive dots stayed faded`);
}

/**
 * Hit areas (Q35, WCAG 2.2 2.5.8): on the Hive and the Map, a click at the centre of the
 * smallest mark selects that rule, and a click beside a small, lone mark, off its drawn
 * shape but within half of --ar-hit-min (24px) of its centre, selects it too.
 */
async function hitAreas(tab: Page, fail: (f: string) => void): Promise<void> {
  const charts = [
    { view: 'hive', mark: '.ar-hive-dot' },
    { view: 'map', mark: '#ar-map .ar-map-dot' },
  ];
  const picked = () =>
    tab.evaluate(() => {
      const p = document.getElementById('panel');
      return p && !p.hidden ? p.innerText : '';
    });
  for (const c of charts) {
    if ((await tab.locator(`[data-view="${c.view}"]`).count()) === 0) continue;
    await tab.click(`[data-view="${c.view}"]`);
    await tab.mouse.move(0, 0);
    // Measured afresh before each click: opening and closing the panel can redraw the chart.
    const measure = () =>
      tab.$$eval(c.mark, (els) => {
        const hitMin = parseFloat(
          getComputedStyle(document.documentElement).getPropertyValue('--ar-hit-min'),
        );
        const svg = els[0]?.closest('svg');
        const box = svg ? svg.getBoundingClientRect() : null;
        const ms = els
          .map((el) => {
            const r = el.getBoundingClientRect();
            return {
              id: el.getAttribute('data-id') ?? '',
              x: r.left + r.width / 2,
              y: r.top + r.height / 2,
              w: Math.max(r.width, r.height),
            };
          })
          .filter(
            (m) =>
              box &&
              m.w > 0 &&
              m.x > box.left + hitMin &&
              m.x < box.right - hitMin &&
              m.y > box.top + hitMin &&
              m.y < box.bottom - hitMin,
          );
        // Over the plot, not under the panel or the zoom controls.
        const onPlot = (x: number, y: number) => {
          const hit = document.elementFromPoint(x, y);
          return !!hit && !!svg && svg.contains(hit);
        };
        const nearestTo = (x: number, y: number) =>
          ms.reduce((a, b) =>
            (b.x - x) ** 2 + (b.y - y) ** 2 < (a.x - x) ** 2 + (a.y - y) ** 2 ? b : a,
          );
        const smallest = ms
          .filter((m) => onPlot(m.x, m.y) && nearestTo(m.x, m.y) === m)
          .toSorted((a, b) => a.w - b.w)[0];
        // A lone mark drawn smaller than the hit area, and a point beside it off its shape.
        const off = hitMin / 2 - 2;
        const lone = ms.find(
          (m) =>
            m.w / 2 < off - 2 &&
            onPlot(m.x + off, m.y) &&
            !document.elementFromPoint(m.x + off, m.y)?.matches('[data-id]') &&
            ms.every((o) => o === m || (o.x - m.x) ** 2 + (o.y - m.y) ** 2 > (hitMin + off) ** 2),
        );
        return { hitMin, smallest, lone: lone ? { ...lone, x: lone.x + off } : null };
      });
    const probe = await measure();
    if (!(probe.hitMin >= 24)) fail(`--ar-hit-min is ${probe.hitMin}px, under 24px`);
    if (probe.smallest) {
      await tab.mouse.click(probe.smallest.x, probe.smallest.y);
      if (!(await picked()).includes(probe.smallest.id))
        fail(
          `clicking the centre of the smallest ${c.view} mark (${probe.smallest.w.toFixed(1)}px) didn't select ${probe.smallest.id}`,
        );
      await tab.mouse.move(0, 0);
      await tab.keyboard.press('Escape');
    }
    // The panel closing resizes the plot, and the chart redraws on the next frames.
    await tab.waitForFunction(() => document.getElementById('panel')?.hidden !== false);
    await tab.waitForTimeout(200);
    const { lone } = await measure();
    if (lone) {
      // Pointing beside it gives it the hover look (Q46): data-hit-hover, and on the Hive its
      // trace (data-hot), as on the dot itself.
      await tab.mouse.move(lone.x, lone.y);
      const look = await tab.$$eval('[data-hit-hover]', (els) =>
        els.map((el) => ({ id: el.getAttribute('data-id'), hot: el.hasAttribute('data-hot') })),
      );
      if (look.length !== 1 || look[0]?.id !== lone.id)
        fail(`pointing beside a small ${c.view} mark doesn't give it the hover look`);
      else if (c.view === 'hive' && !look[0]?.hot)
        fail("pointing beside a small Hive dot doesn't trace it");
      await tab.mouse.click(lone.x, lone.y);
      if (!(await picked()).includes(lone.id))
        fail(`a click beside a small ${c.view} mark, within its hit area, didn't select it`);
      await tab.mouse.move(0, 0);
      await tab.keyboard.press('Escape');
    }
  }
}

/**
 * The keyword map's dots have the same hit area (Q35): a click just off a keyword's small
 * dot, within half of --ar-hit-min of its centre, picks that keyword. (On the isoloop copy
 * at 1024px a click at a keyword's box centre fell between its dot and its label and picked
 * nothing.)
 */
async function keywordHits(tab: Page, fail: (f: string) => void): Promise<void> {
  if ((await tab.locator('[data-view="sources"]').count()) === 0) return;
  await tab.click('[data-view="sources"]');
  await tab.click('[data-srcview="keywords"]');
  await tab.mouse.move(0, 0);
  const spot = await tab.$$eval('#ar-src-plot .ar-src-kw-dot', (els) => {
    const hitMin = parseFloat(
      getComputedStyle(document.documentElement).getPropertyValue('--ar-hit-min'),
    );
    for (const el of els) {
      // One not picked already: a click picks a keyword, and a second click unpicks it.
      if (el.closest('[data-src-kw]')?.hasAttribute('data-on')) continue;
      const r = el.getBoundingClientRect();
      const [x, y] = [r.left + r.width / 2, r.top + r.height / 2 + r.height / 2 + 2];
      const under = document.elementFromPoint(x, y);
      const others = els.every((o) => {
        if (o === el) return true;
        const q = o.getBoundingClientRect();
        return Math.hypot(q.left + q.width / 2 - x, q.top + q.height / 2 - y) > hitMin;
      });
      if (r.height / 2 + 2 < hitMin / 2 && under?.tagName === 'svg' && others)
        return { x, y, id: el.closest('[data-src-kw]')?.getAttribute('data-src-kw') ?? '' };
    }
    return null;
  });
  if (!spot) return;
  await tab.mouse.move(spot.x, spot.y);
  const hovered = await tab.$$eval('#ar-src-plot [data-hit-hover]', (els) =>
    els.map((el) => el.closest('[data-src-kw]')?.getAttribute('data-src-kw')),
  );
  if (hovered.length !== 1 || hovered[0] !== spot.id)
    fail(`pointing just below the keyword ${spot.id}'s dot doesn't give it the hover look`);
  await tab.mouse.click(spot.x, spot.y);
  const on = await tab.locator(`#ar-src-plot [data-src-kw="${spot.id}"][data-on]`).count();
  if (on === 0) fail(`a click just below the keyword ${spot.id}'s dot didn't pick it`);
  else await tab.mouse.click(spot.x, spot.y);
  await tab.mouse.move(0, 0);
}

/**
 * Near keywords (Q25): a picked keyword's near keywords are link-style buttons, not toggle
 * chips, and Enter on one picks that keyword.
 */
async function nearKeywords(tab: Page, fail: (f: string) => void): Promise<void> {
  if ((await tab.locator('[data-view="sources"]').count()) === 0) return;
  await tab.click('[data-view="sources"]');
  await tab.click('[data-srcview="keywords"]');
  // The table lists every keyword, each a plain button, so the pick doesn't depend on layout.
  await tab.locator('#ar-src-plot').focus();
  await tab.keyboard.press('t');
  const first = tab.locator('.ar-src table [data-src-kw]').first();
  if ((await first.count()) === 0) {
    await tab.keyboard.press('t');
    return;
  }
  await first.click();
  if ((await tab.locator('.ar-src-actions .ar-chip').count()) > 0)
    fail('near keywords still show as toggle chips');
  const near = tab.locator('.ar-src-actions .ar-src-near').first();
  if ((await near.count()) > 0) {
    const label = ((await near.innerText()).split('\n')[0] ?? '').trim();
    await near.focus();
    await tab.keyboard.press('Enter');
    const title = (await tab.locator('.ar-src-picked-title').innerText()).trim();
    if (!title.startsWith(label)) fail(`Enter on the near keyword "${label}" picked "${title}"`);
  }
  await tab.keyboard.press('Escape');
  await tab.locator('#ar-src-plot, .ar-src table').first().focus();
  if ((await tab.locator('.ar-src table').count()) > 0) await tab.keyboard.press('t');
}

/**
 * No native `title` anywhere on the page's tabs (Q36): controls and labels name themselves
 * in `data-tip`, which shows in the shared tooltip on hover.
 */
async function controlTips(tab: Page, fail: (f: string) => void): Promise<void> {
  const views = await tab.$$eval('#tabs [data-view]', (els) =>
    els.map((el) => el.getAttribute('data-view') ?? ''),
  );
  for (const v of views) {
    await tab.click(`#tabs [data-view="${v}"]`);
    const titled = await tab.$$eval('[title]', (els) =>
      els.map((el) => `${el.tagName.toLowerCase()}${el.id ? '#' + el.id : ''}.${el.className}`),
    );
    if (titled.length)
      fail(
        `on ${v}, ${titled.length} elements have a native title: ${titled.slice(0, 3).join(', ')}`,
      );
  }
  const control = tab.locator('#tabs [data-view]').first();
  // Scrolled into view first: a scroll hides a tooltip that follows the pointer.
  await control.scrollIntoViewIfNeeded();
  await tab.evaluate(
    () =>
      new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done(null)))),
  );
  await control.hover();
  const tip = tab.locator('#ar-tooltip');
  const want = await control.getAttribute('data-tip');
  if (!(await tip.isVisible()) || (await tip.innerText()).trim() !== want)
    fail(`hovering a tab doesn't show its data-tip "${want}" in the shared tooltip`);
  await tab.mouse.move(0, 0);
  if (await tip.isVisible()) fail("a control's tooltip stays after the pointer leaves");
}

/** The Map tab: points drawn, the keyboard path into the panel, and the table in its place. */
async function mapRuns(tab: Page, width: number, fail: (f: string) => void): Promise<void> {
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
  await zoomRuns(tab, 'map', width, fail);
  await mapChips(tab, fail);
  await linkColours(tab, 'map', fail);
  await mapZoomMarks(tab, fail);
  await mapSelection(tab, fail);
  await tab.keyboard.press('t');
  if ((await tab.locator('.ar-map-table tr[data-id]').count()) !== dots)
    fail("the table doesn't list every point on the map");
  await tab.keyboard.press('t');
  if ((await tab.locator('#ar-map').count()) !== 1) fail("t didn't bring the map back");
}

/**
 * The map's link chips are its legend (Q23): each has its kind's mark and a count of that
 * kind's links between the rules in view, which turning a kind on or off doesn't change.
 */
async function mapChips(tab: Page, fail: (f: string) => void): Promise<void> {
  const chips = '[data-act="map-kind"]';
  const counts = (): Promise<string[]> =>
    tab.$$eval(chips, (els) =>
      els.map((e) => e.querySelector('.ar-chip-count')?.textContent?.trim() ?? ''),
    );
  const before = await counts();
  if (!before.length) return fail('the map has no link chips');
  if (before.some((c) => !/^\d+$/.test(c)))
    fail(`a map link chip has no count: ${before.join(', ')}`);
  const slots = await tab.$$eval(chips, (els) => els.map((e) => e.getAttribute('data-slot')));
  if (slots.some((s) => !s)) fail("a map link chip isn't in its kind's colour");
  // A kind with no links in view (Q24): its chip keeps its 0, is disabled and shown as off,
  // says why in its tooltip, and a click doesn't turn it on.
  const state = await tab.$$eval(chips, (els) =>
    els.map((e) => ({
      kind: e.getAttribute('data-kind') ?? '',
      count: e.querySelector('.ar-chip-count')?.textContent?.trim() ?? '',
      disabled: e.getAttribute('aria-disabled') === 'true',
      pressed: e.getAttribute('aria-pressed') === 'true',
      title: e.getAttribute('data-tip') ?? '',
    })),
  );
  for (const c of state) {
    if ((c.count === '0') !== c.disabled)
      fail(`the map's ${c.kind} chip shows ${c.count} but is ${c.disabled ? '' : 'not '}disabled`);
    if (!c.disabled) continue;
    if (c.pressed) fail(`the map's disabled ${c.kind} chip shows as on`);
    if (!/^No .* links between the rules in view$/.test(c.title))
      fail(`the map's disabled ${c.kind} chip has no tooltip saying why: "${c.title}"`);
    await tab.click(`${chips}[data-kind="${c.kind}"]`, { force: true });
    if ((await tab.getAttribute(`${chips}[data-kind="${c.kind}"]`, 'aria-pressed')) === 'true')
      fail(`clicking the map's disabled ${c.kind} chip turned it on`);
  }
  const live = state.find((c) => !c.disabled);
  if (!live) return;
  const one = `${chips}[data-kind="${live.kind}"]`;
  await tab.click(one);
  if ((await counts()).join('|') !== before.join('|'))
    fail(`turning a map link kind on or off changed the chips' counts (${before.join(', ')})`);
  await tab.click(one);
}

/**
 * The map's marks as it zooms (Q27, Q10): their size (markSizes); a wheel zoom leaves the
 * links out while it runs and draws them again once it stops; Fit all brings every point
 * inside the map at any width.
 */
async function mapZoomMarks(tab: Page, fail: (f: string) => void): Promise<void> {
  const svg = '#ar-map';
  await tab.keyboard.press('0');
  // Every point inside the map once it's fitted.
  const out = await tab.$eval(svg, (s) => {
    const b = s.getBoundingClientRect();
    return [...s.querySelectorAll('.ar-map-dot')].filter((d) => {
      const r = d.getBoundingClientRect();
      return r.left < b.left || r.top < b.top || r.right > b.right || r.bottom > b.bottom;
    }).length;
  });
  if (out > 0) fail(`after Fit all, ${out} points on the map lie outside it`);
  await markSizes(tab, 'map', fail);
  await tab.keyboard.press('0');
  if ((await tab.locator(`${svg} .ar-map-edge`).count()) > 0) {
    const box = await tab.locator(svg).boundingBox();
    if (box) {
      await tab.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await tab.mouse.wheel(0, -120);
      const hidden = await tab.$eval(
        `${svg} .ar-map-edges`,
        (g) => getComputedStyle(g).display === 'none',
      );
      if (!hidden) fail("the map's links stayed drawn during a wheel zoom");
      await tab.waitForTimeout(400);
      const back = await tab.$eval(
        `${svg} .ar-map-edges`,
        (g) => getComputedStyle(g).display !== 'none',
      );
      if (!back) fail("the map's links didn't come back after a wheel zoom");
      await tab.mouse.move(0, 0);
    }
  }
  await tab.keyboard.press('0');
}

/** A selection on the map fades the rest to the design system's --ar-faded, as the Hive does. */
async function mapSelection(tab: Page, fail: (f: string) => void): Promise<void> {
  const dots = tab.locator('#ar-map .ar-map-dot');
  if ((await dots.count()) < 2) return;
  await dots.last().click({ force: true });
  const { faded, want } = await tab.$eval('#ar-map', (s) => {
    const token = Number(getComputedStyle(s).getPropertyValue('--ar-faded'));
    const d = s.querySelector('.ar-map-dot:not([data-on])');
    return { faded: d ? Number(getComputedStyle(d).opacity) : token, want: token };
  });
  if (Math.abs(faded - want) > 1e-3)
    fail(`a map point outside the selection fades to ${faded}, not --ar-faded (${want})`);
  await tab.keyboard.press('Escape');
}

/**
 * A mark's size as the plot zooms (Q26, Q27): at the fit it's no bigger than its normal size
 * (the Hive's dot, the Map's point at zoom 1, shrunk with a map fitted below 1); zoomed as far
 * in as the controls go, it's bigger than normal and at most --ar-zoom-mark-max (3) times it.
 */
async function markSizes(
  tab: Page,
  view: 'hive' | 'map',
  fail: (f: string) => void,
): Promise<void> {
  const svg = view === 'hive' ? '#ar-hive-plot svg' : '#ar-map';
  const dot =
    view === 'hive' ? `${svg} .ar-hive-dot[data-mark='solid']` : `${svg} circle.ar-map-dot`;
  if ((await tab.locator(dot).count()) === 0) return;
  const name = view === 'hive' ? 'the Hive' : 'the map';
  /** The first such mark's radius on screen, its normal radius, the zoom and the cap's factor. */
  const measure = () =>
    tab.$eval(
      dot,
      (d, v) => {
        const root = getComputedStyle(document.documentElement);
        const len = (n: string) => parseFloat(root.getPropertyValue(n));
        const normal =
          v === 'hive'
            ? len('--ar-dot') / 2 + len('--ar-space-1')
            : parseFloat(getComputedStyle(d).getPropertyValue('--ar-map-r'));
        const world = d
          .closest('svg')
          ?.querySelector(v === 'hive' ? '.ar-hive-world' : '.ar-map-world');
        const m = /scale\(([\d.]+)\)/.exec(world?.getAttribute('transform') ?? '');
        return {
          r: d.getBoundingClientRect().width / 2,
          normal,
          k: m ? Number(m[1]) : Number.NaN,
          max: Number(root.getPropertyValue('--ar-zoom-mark-max')),
        };
      },
      view,
    );
  await tab.keyboard.press('0');
  const fit = await measure();
  const atFit = view === 'hive' ? fit.normal : fit.normal * Math.min(fit.k, 1);
  if (fit.r > atFit + 0.5)
    fail(`at the fit, ${name}'s marks are ${fit.r.toFixed(1)}px, not ${atFit.toFixed(1)}px`);
  for (let i = 0; i < 40; i++) await tab.keyboard.press('+');
  const far = await measure();
  if (!(far.r > far.normal + 0.25))
    fail(
      `zoomed far in, ${name}'s marks stay ${far.r.toFixed(1)}px (normal ${far.normal.toFixed(1)}px)`,
    );
  if (far.r > far.normal * far.max + 0.5)
    fail(
      `zoomed far in, ${name}'s marks grow past ${far.max} times normal (${far.r.toFixed(1)}px)`,
    );
  await tab.keyboard.press('0');
}

/**
 * Centre on rule in the frame between the box changing size and the Hive's redraw for it.
 * Where the rule panel sits beside the plot (1180px and wider), opening it narrows the
 * plot's box at once, but the plot is redrawn for the new size by a ResizeObserver a frame
 * later. A zoom or a Centre on rule in that gap once measured in the new size while the
 * redraw mapped the view from the old one, leaving the dot off centre (by 154px for the
 * demo's api.versioned-paths at 1280px, the CI failure). The click, the zooms and the
 * centre run here in one task, before any frame, so the gap is hit every time.
 */
async function hiveCentreBeforeRedraw(tab: Page, fail: (f: string) => void): Promise<void> {
  const svg = '#ar-hive-plot svg';
  const dot = `${svg} .ar-hive-dot`;
  if ((await tab.locator(dot).count()) === 0) return;
  await tab.keyboard.press('0');
  const id = await tab.locator(dot).last().getAttribute('data-id');
  const centre = '.ar-hive-wrap [data-zoom="centre"]';
  await tab.evaluate(
    ([d, c]) => {
      const dots = document.querySelectorAll(d ?? '');
      dots[dots.length - 1]?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
      const view = document.getElementById('view');
      for (let i = 0; i < 4; i++)
        view?.dispatchEvent(new KeyboardEvent('keydown', { key: '+', bubbles: true }));
      const b = document.querySelector(c ?? '');
      if (b instanceof HTMLElement) b.click();
    },
    [dot, centre],
  );
  // Two frames: the ResizeObserver's redraw, then the paint after it.
  await tab.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
  );
  const area = await tab.locator(svg).boundingBox();
  const d = await tab
    .locator(`${svg} [data-id="${id ?? ''}"]`)
    .first()
    .boundingBox();
  if (area && d) {
    const off = Math.hypot(
      d.x + d.width / 2 - (area.x + area.width / 2),
      d.y + d.height / 2 - (area.y + area.height / 2),
    );
    if (off > 4)
      fail(
        `Centre on rule before the Hive's redraw left ${id} ${Math.round(off)}px from its centre`,
      );
  }
  await tab.keyboard.press('Escape');
  await tab.keyboard.press('0');
}

/** Two zoom scales that are the same, to rounding. */
const near = (a: number, b: number): boolean => Math.abs(a - b) < 1e-3;

/**
 * Pan and zoom on the Hive or the Map (AR.zoom): the controls sit in the plot's top-left
 * corner, clear of the open rule panel where the panel leaves the plot showing (wider than
 * 760px); the buttons and the keys + − change the zoom, 0 and Fit all fit everything
 * again; Centre on rule shows only while a rule is selected and puts its dot in the
 * middle of the plot. Leaves the plot fitted and the panel closed.
 */
async function zoomRuns(
  tab: Page,
  view: 'hive' | 'map',
  width: number,
  fail: (f: string) => void,
): Promise<void> {
  const wrap = `.ar-${view}-wrap`;
  const svg = view === 'hive' ? '#ar-hive-plot svg' : '#ar-map';
  const dot = `${svg} .ar-${view}-dot`;
  const btn = (z: string) => `${wrap} [data-zoom="${z}"]`;
  const scale = (): Promise<number> =>
    tab.$eval(`${svg} .ar-${view}-world`, (el) => {
      const m = /scale\(([\d.]+)\)/.exec(el.getAttribute('transform') ?? '');
      return m ? Number(m[1]) : Number.NaN;
    });
  const name = view === 'hive' ? 'the Hive' : 'the map';
  if ((await tab.locator(`${wrap} .ar-zoom`).count()) !== 1)
    return fail(`${name} has no zoom controls`);
  const box = await tab.locator(wrap).boundingBox();
  const ctl = await tab.locator(`${wrap} .ar-zoom`).boundingBox();
  if (box && ctl && (ctl.x - box.x > box.width / 2 || ctl.y - box.y > box.height / 2))
    fail(`${name}'s zoom controls aren't in its top-left corner`);
  if (await tab.locator(btn('centre')).isVisible())
    fail(`${name}'s Centre on rule shows with no rule selected`);
  await tab.keyboard.press('0');
  const fit = await scale();
  await tab.click(btn('in'));
  if (!((await scale()) > fit)) fail(`${name}'s Zoom in didn't zoom in`);
  await tab.click(btn('out'));
  await tab.click(btn('out'));
  if (!((await scale()) < fit)) fail(`${name}'s Zoom out didn't zoom out`);
  await tab.click(btn('fit'));
  if (!near(await scale(), fit)) fail(`${name}'s Fit all didn't fit it again`);
  await tab.keyboard.press('+');
  if (!((await scale()) > fit)) fail(`+ didn't zoom ${name} in`);
  await tab.keyboard.press('0');
  if (!near(await scale(), fit)) fail(`0 didn't fit ${name} again`);
  await tab.keyboard.press('-');
  if (!((await scale()) < fit)) fail(`- didn't zoom ${name} out`);
  await tab.keyboard.press('0');
  if ((await tab.locator(dot).count()) === 0) return;
  // A rule picked on the plot: the panel opens, and Centre on rule shows and centres it.
  const id = await tab.locator(dot).last().getAttribute('data-id');
  await tab.locator(dot).last().click({ force: true });
  if (await tab.locator('#panel').isHidden())
    return fail(`clicking a dot on ${name} didn't open the panel`);
  if (!(await tab.locator(btn('centre')).isVisible({ timeout: 1000 })))
    fail(`${name}'s Centre on rule doesn't show with a rule selected`);
  const panel = await tab.locator('#panel').boundingBox();
  const ctl2 = await tab.locator(`${wrap} .ar-zoom`).boundingBox();
  if (width > 760 && panel && ctl2 && ctl2.x + ctl2.width > panel.x)
    fail(`the open rule panel covers ${name}'s zoom controls`);
  for (let i = 0; i < 4; i++) await tab.keyboard.press('+');
  await tab.$eval(btn('centre'), (b) => b instanceof HTMLElement && b.click());
  // The view may still be moving: wait until the dot is where it was a frame ago (or 2s).
  await tab.evaluate(
    ([sel]) =>
      new Promise((done) => {
        const until = performance.now() + 2000; // literal-ok: a timeout, not a size
        let last = '';
        const step = () => {
          const r = document.querySelector(sel ?? '')?.getBoundingClientRect();
          const now = r ? `${Math.round(r.x * 2)},${Math.round(r.y * 2)}` : '';
          if ((now && now === last) || performance.now() > until) return done(null);
          last = now;
          requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      }),
    [`${svg} [data-id="${id ?? ''}"]`],
  );
  const area = await tab.locator(svg).boundingBox();
  const d = await tab
    .locator(`${svg} [data-id="${id ?? ''}"]`)
    .first()
    .boundingBox();
  if (area && d) {
    const dx = d.x + d.width / 2 - (area.x + area.width / 2);
    const dy = d.y + d.height / 2 - (area.y + area.height / 2);
    if (Math.hypot(dx, dy) > 4)
      fail(`Centre on rule left ${id} ${Math.round(Math.hypot(dx, dy))}px from ${name}'s centre`);
  }
  await tab.keyboard.press('Escape');
  await tab.keyboard.press('0');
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
