// The theme (the redesign's Q12–Q21, amended 2026-12-01): the archeion and neutral
// themes built in, picked by "theme" in archeion.json; theme.json read, validated and
// merged over the archeion theme for "custom"; the palettes derived for light and
// dark; the CSS the page gets; and the contrast warnings `build` and `check` give.
import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { boardTokens } from './build.ts';
import { run } from './cli.ts';
import { parseConfig } from './config.ts';
import {
  ARCHEION_THEME,
  CHIP_TINT,
  contrast,
  contrastResults,
  contrastWarnings,
  COUNT_FILL,
  DEFAULT_THEME,
  derive,
  loadTheme,
  NEUTRAL_THEME,
  parseTheme,
  sizes,
  themeCss,
  themeSummary,
} from './theme.ts';

const KNOWN = boardTokens();
const parse = (raw: unknown) => parseTheme(raw, KNOWN);
const BUILT_IN = [
  ['archeion', ARCHEION_THEME],
  ['neutral', NEUTRAL_THEME],
] as const;

describe('the built-in themes', () => {
  it('makes archeion the default', () => {
    expect(DEFAULT_THEME).toBe(ARCHEION_THEME);
    expect(parseConfig({}).theme).toBe('archeion');
  });

  it("gives both the same accent and status colours, and sets archeion's dark colours", () => {
    for (const k of ['accent', 'accentText', 'success', 'warning', 'danger'] as const)
      expect(NEUTRAL_THEME.brand[k]).toBe(ARCHEION_THEME.brand[k]);
    expect(NEUTRAL_THEME.dark).toEqual({ accent: '#8b7cf0', accentText: '#171b26' });
    expect(derive(ARCHEION_THEME, 'dark')['bg']).toBe('#171b26');
    expect(derive(NEUTRAL_THEME, 'light')['bg']).toBe('#f3f4f7');
  });

  for (const [name, theme] of BUILT_IN)
    it(`gives no contrast warnings for ${name}, light and dark`, () => {
      expect(contrastWarnings(theme)).toEqual([]);
      expect(contrastResults(theme).map((c) => c.mode)).toContain('dark');
    });

  it('picks the theme archeion.json names, and refuses an unknown one', () => {
    expect(parseConfig({ theme: 'neutral' }).theme).toBe('neutral');
    expect(parseConfig({ theme: 'custom' }).theme).toBe('custom');
    expect(() => parseConfig({ theme: 'sabbz' })).toThrow(
      /"theme" must be "archeion", "neutral", "custom"/,
    );
    expect(parseConfig({ mark: false }).mark).toBe(false);
    expect(parseConfig({}).mark).toBe(true);
    expect(() => parseConfig({ mark: 'no' })).toThrow(/"mark" must be true or false/);
  });

  it('reads theme.json only for custom, and says when it ignores one', () => {
    const home = mkdtempSync(join(tmpdir(), 'archeion-look-'));
    expect(loadTheme(home, KNOWN, 'neutral')).toEqual({
      theme: NEUTRAL_THEME,
      problems: [],
      notes: [],
    });
    expect(loadTheme(home, KNOWN, 'custom').problems).toEqual([
      'missing: archeion.json sets "theme": "custom", which reads this file',
    ]);
    writeFileSync(join(home, 'theme.json'), JSON.stringify({ brand: { accent: '#0a7d5a' } }));
    const ignored = loadTheme(home, KNOWN, 'archeion');
    expect(ignored.theme).toBe(ARCHEION_THEME);
    expect(ignored.notes).toEqual([
      'theme.json is ignored: archeion.json\'s "theme" is "archeion"; set "theme": "custom" to use the file',
    ]);
    const custom = loadTheme(home, KNOWN, 'custom');
    expect(custom.problems).toEqual([]);
    expect(custom.theme.name).toBe('custom');
    expect(custom.theme.brand.accent).toBe('#0a7d5a');
  });
});

describe('reading theme.json', () => {
  it('merges a partial theme over the archeion theme, key by key', () => {
    const { theme, problems } = parse({
      brand: { accent: '#0a7d5a', fontSans: 'Inter, sans-serif' },
    });
    expect(problems).toEqual([]);
    expect(theme.brand).toEqual({
      ...DEFAULT_THEME.brand,
      accent: '#0a7d5a',
      fontSans: 'Inter, sans-serif',
    });
    expect(theme.modes).toEqual(['light', 'dark']);
  });

  it('takes dark colours, modes and token overrides', () => {
    const { theme, problems } = parse({
      dark: { background: '#101418' },
      modes: ['light'],
      tokens: { 'cat-3': '#c2410c', '--ar-panel-w': '28rem' },
    });
    expect(problems).toEqual([]);
    expect(theme.dark).toEqual({ ...ARCHEION_THEME.dark, background: '#101418' });
    expect(theme.modes).toEqual(['light']);
    expect(theme.tokens).toEqual({ 'cat-3': '#c2410c', 'panel-w': '28rem' });
  });

  it('derives the whole dark palette once the file sets any light colour', () => {
    const { theme } = parse({ brand: { background: '#fafaf7' } });
    // Not one of archeion's hand-picked dark colours survives: all derived from the light brand.
    expect(theme.dark).toEqual({});
    expect(derive(theme, 'dark')['surface']).not.toBe(ARCHEION_THEME.dark.surface);
    const summary = themeSummary(theme, true);
    expect(new Set(summary.dark.map((d) => d.from))).toEqual(new Set(['derived']));
  });

  it("keeps the file's own dark colours over the derived ones", () => {
    const { theme } = parse({ brand: { accent: '#0a7d5a' }, dark: { accent: '#5eead4' } });
    expect(theme.dark).toEqual({ accent: '#5eead4' });
    expect(derive(theme, 'dark')['accent']).toBe('#5eead4');
    const summary = themeSummary(theme, true);
    expect(summary.dark.find((d) => d.key === 'accent')?.from).toBe('theme.json');
    expect(summary.dark.find((d) => d.key === 'background')?.from).toBe('derived');
  });

  it("keeps archeion's own dark colours when the file sets no light colour", () => {
    const { theme } = parse({ brand: { radius: 8 }, dark: { accent: '#5eead4' } });
    expect(theme.dark).toEqual({ ...ARCHEION_THEME.dark, accent: '#5eead4' });
    const summary = themeSummary(theme, true);
    expect(summary.dark.find((d) => d.key === 'background')?.from).toBe('archeion');
    expect(summary.dark.find((d) => d.key === 'accent')?.from).toBe('theme.json');
    expect(summary.dark.find((d) => d.key === 'success')?.from).toBe('derived');
  });

  it('names every problem, and keeps what parsed', () => {
    const { theme, problems, notes } = parse({
      brand: {
        accent: 'blue',
        fontSize: 40,
        density: 'airy',
        logo: 'x.png',
        fontMono: 'x; } body { color: red',
        surface: '#fafafa',
      },
      dark: { fontSans: 'Inter', text: '#zzz' },
      modes: ['light', 'light'],
      tokens: { nope: '1px', 'cat-1': 'red; }' },
      colours: {},
    });
    expect(problems).toEqual([
      'unknown section "colours"; a theme has brand, dark, modes and tokens',
      'brand.accent: must be a hex colour such as "#3050c8"',
      'brand.fontSize: must be a number of px from 10 to 24',
      'brand.density: must be "compact" or "roomy"',
      expect.stringMatching(/^brand\.logo: unknown brand token/),
      'brand.fontMono: must be a font-family list, such as "Inter, sans-serif"',
      expect.stringMatching(/^dark\.fontSans: only colours can differ in dark mode/),
      'dark.text: must be a hex colour such as "#101418"',
      '"modes" must be ["light"], ["dark"] or ["light", "dark"]',
      'tokens.cat-1: must be a CSS value, without ; { } < or >',
    ]);
    // ADR 0011, amended (Q130): an unknown token is a notice, never a problem.
    expect(notes).toEqual([
      "theme.json: tokens.nope: no such token, so it's ignored [theme.unknown-token]",
    ]);
    expect(theme.brand.surface).toBe('#fafafa');
    expect(theme.brand.accent).toBe(DEFAULT_THEME.brand.accent);
  });

  it('refuses a theme that is not an object', () => {
    expect(parse([]).problems).toEqual(['must be a JSON object']);
  });
});

describe('deriving the palette', () => {
  it('uses the brand as given in light mode', () => {
    const t = derive(DEFAULT_THEME, 'light');
    expect(t['bg']).toBe('#f4f4f8');
    expect(t['accent']).toBe('#5b4bc4');
    expect(t['on-accent']).toBe('#ffffff');
  });

  it('derives a dark palette that keeps the brand readable', () => {
    // The neutral theme's dark greys are derived (archeion sets its own).
    const t = derive(NEUTRAL_THEME, 'dark');
    expect(contrast(t['fg']!, t['bg']!)).toBeGreaterThan(10);
    expect(contrast(t['accent']!, t['surface']!)).toBeGreaterThan(4.5);
    // A near-grey surface takes the accent's hue, not the arbitrary hue of white.
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(t['surface']!.slice(i, i + 2), 16));
    expect(b).toBeGreaterThanOrEqual(r!);
    expect(b).toBeGreaterThanOrEqual(g!);
  });

  it("lets the theme's dark colours win over the derived ones", () => {
    const { theme } = parse({ dark: { background: '#101418' } });
    expect(derive(theme, 'dark')['bg']).toBe('#101418');
  });

  it('spaces 8 chart slots around the accent, each readable on the surface', () => {
    for (const mode of ['light', 'dark'] as const) {
      const t = derive(DEFAULT_THEME, mode);
      const slots = [1, 2, 3, 4, 5, 6, 7, 8].map((i) => t[`cat-${i}`]!);
      expect(new Set(slots).size).toBe(8);
      for (const s of slots) expect(contrast(s, t['surface']!)).toBeGreaterThanOrEqual(3);
    }
  });

  it("keeps the link kinds' colours at 3:1 on a chip on or off and on the plot, for several brands", () => {
    // The default theme and themes derived from other accents and backgrounds. A chip off
    // has no background (its ring sits on the surface or the background); a chip on is
    // tinted by its own colour, and its dot and text must still read on that tint.
    const brands = [
      {},
      { brand: { accent: '#0f766e' } },
      { brand: { accent: '#b45309', background: '#fafaf7' } },
      { brand: { accent: '#7c3aed', surface: '#fdfcff' } },
    ];
    for (const b of brands) {
      const { theme } = parse(b);
      for (const mode of ['light', 'dark'] as const) {
        const t = derive(theme, mode);
        for (const i of [1, 2, 3, 4])
          for (const on of ['surface', 'bg'])
            expect(
              contrast(t[`cat-${i}`]!, t[on]!),
              `${JSON.stringify(b)} ${mode} cat-${i} on ${on}`,
            ).toBeGreaterThanOrEqual(3);
      }
      const chips = contrastResults(theme).filter((c) => c.label.includes('chip'));
      expect(chips.length).toBeGreaterThan(0);
      for (const c of chips) expect(c.pass, `${JSON.stringify(b)} ${c.mode} ${c.label}`).toBe(true);
    }
  });

  it("measures a count's number and a tinted pill's text on their fills, built-in and custom", () => {
    const custom = parse({ brand: { accent: '#0f766e', background: '#fafaf7' } }).theme;
    for (const [name, theme] of [...BUILT_IN, ['custom', custom] as const]) {
      const rows = contrastResults(theme).filter(
        (c) => c.label.includes('count') || c.label.includes('tinted'),
      );
      // 2 counts and 6 tinted pills, in each of the 2 modes.
      expect(rows.length, name).toBe(16);
      for (const c of rows) expect(c.pass, `${name} ${c.mode} ${c.label} ${c.ratio}`).toBe(true);
    }
  });

  it("writes a tinted pill's text in the text colour, and keeps the accent as it is", () => {
    const css = readFileSync(join(import.meta.dirname, 'board/ds/components.css'), 'utf8');
    expect(css).toContain(
      "[data-tone='info'] {\n    --ar-tone: var(--ar-info);\n    --ar-tone-soft: var(--ar-info-soft);\n    --ar-pill-fg: var(--ar-fg);",
    );
    for (const mode of ['light', 'dark'] as const)
      expect(derive(ARCHEION_THEME, mode)['info']).toBe(derive(ARCHEION_THEME, mode)['accent']);
  });

  it("measures a count's fill with the share tokens.css paints it at", () => {
    const css = readFileSync(join(import.meta.dirname, 'board/ds/tokens.css'), 'utf8');
    const m = /--ar-count-fill:[^;]*?\)\s*([\d.]+)%/.exec(css);
    expect(m && Number(m[1]) / 100).toBe(COUNT_FILL);
  });

  it("measures a chip's tint with the share tokens.css paints it at", () => {
    const css = readFileSync(join(import.meta.dirname, 'board/ds/tokens.css'), 'utf8');
    const m = /--ar-chip-tint:\s*([\d.]+)%/.exec(css);
    expect(m && Number(m[1]) / 100).toBe(CHIP_TINT);
  });

  it('sets the size primitives from density, base size and radius', () => {
    expect(sizes({ ...DEFAULT_THEME.brand, density: 'compact' })['space-4']).toBe('8px');
    expect(sizes({ ...DEFAULT_THEME.brand, density: 'roomy' })['space-4']).toBe('10.4px');
    expect(sizes({ ...DEFAULT_THEME.brand, fontSize: 16 })['text-m']).toBe('16px');
    expect(sizes({ ...DEFAULT_THEME.brand, radius: 10 })['radius-m']).toBe('10px');
  });
});

describe('the theme as CSS', () => {
  it('writes light on :root, and dark for the system setting and for data-theme', () => {
    const css = themeCss(DEFAULT_THEME);
    expect(css).toContain('--ar-accent: #5b4bc4;');
    expect(css).toContain('--ar-accent: #8b7cf0;');
    expect(css).toContain('@media (prefers-color-scheme: dark)');
    expect(css).toContain(":root[data-theme='dark']");
    expect(css).toContain("--ar-font-sans: 'Geist', system-ui");
  });

  it('writes one palette for a single-mode theme', () => {
    const { theme } = parse({ modes: ['dark'] });
    const css = themeCss(theme);
    expect(css).not.toContain('prefers-color-scheme');
    expect(css).toContain('color-scheme: dark;');
    expect(css).toContain(`--ar-bg: ${derive(theme, 'dark')['bg']};`);
  });

  it('puts token overrides in every mode', () => {
    const { theme } = parse({ tokens: { 'cat-3': '#c2410c' } });
    expect(themeCss(theme).match(/--ar-cat-3: #c2410c;/g)).toHaveLength(3);
  });
});

describe('contrast warnings', () => {
  it('gives none for the default theme', () => {
    expect(contrastWarnings(DEFAULT_THEME)).toEqual([]);
  });

  it('names each pair below AA, with its mode and ratio', () => {
    const { theme } = parse({ brand: { muted: '#b0b0b0' }, modes: ['light'] });
    expect(contrastWarnings(theme)).toEqual([
      expect.stringMatching(
        /^theme\.json: muted text on surface in light mode is 2\.\d\d:1, below the 4\.5:1/,
      ),
      expect.stringMatching(/^theme\.json: muted text on background in light mode is/),
      // A tooltip's muted lines sit on its background, the surface.
      expect.stringMatching(/^theme\.json: muted text in a tooltip in light mode is 2\.\d\d:1/),
    ]);
  });
});

describe('theme.json in a repo', () => {
  const FIXTURE = join(import.meta.dirname, '../fixtures/demo');
  /** The demo repo, with `config` merged into its archeion.json. */
  const demo = (config: Record<string, unknown> = {}): string => {
    const root = mkdtempSync(join(tmpdir(), 'archeion-theme-'));
    cpSync(FIXTURE, root, { recursive: true });
    const path = join(root, '.archeion/archeion.json');
    const raw: unknown = JSON.parse(readFileSync(path, 'utf8'));
    const base = typeof raw === 'object' && raw !== null ? raw : {};
    writeFileSync(path, JSON.stringify({ ...base, ...config }));
    execFileSync('git', ['init', '-q'], { cwd: root });
    return root;
  };
  const cwd = process.cwd();
  // Plain output, as on a terminal: on GitHub Actions `check` prints annotations instead.
  beforeEach(() => vi.stubEnv('GITHUB_ACTIONS', ''));
  afterEach(() => {
    process.chdir(cwd);
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it('styles the page and tells it the modes; check passes and warns on contrast', async () => {
    const root = demo({ theme: 'custom' });
    writeFileSync(
      join(root, '.archeion/theme.json'),
      JSON.stringify({ brand: { accent: '#0a7d5a', muted: '#b0b0b0' }, modes: ['light'] }),
    );
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    process.chdir(root);
    expect(await run(['build'])).toBe(0);
    const page = readFileSync(join(root, '.archeion/web/index.html'), 'utf8');
    expect(page).toContain('--ar-accent: #0a7d5a;');
    expect(page).not.toContain('prefers-color-scheme: dark');
    const data: unknown = JSON.parse(readFileSync(join(root, '.archeion/web/rules.json'), 'utf8'));
    expect(data).toMatchObject({ config: { modes: ['light'] } });
    expect(warn.mock.calls.flat().join('\n')).toMatch(/muted text on surface in light mode/);
    expect(await run(['check'])).toBe(0);
    expect(log.mock.calls.flat().join('\n')).toMatch(/note {4}theme\.json: muted text/);
  });

  it('fails check on a theme.json with problems', async () => {
    const root = demo({ theme: 'custom' });
    writeFileSync(
      join(root, '.archeion/theme.json'),
      JSON.stringify({ brand: { accent: 'teal' } }),
    );
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    process.chdir(root);
    expect(await run(['check'])).toBe(1);
    expect(log.mock.calls.flat().join('\n')).toContain(
      'error   .archeion/theme.json: brand.accent: must be a hex colour such as "#3050c8"',
    );
  });

  it('fails check on "custom" without a theme.json', async () => {
    const root = demo({ theme: 'custom' });
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    process.chdir(root);
    expect(await run(['check'])).toBe(1);
    expect(log.mock.calls.flat().join('\n')).toContain(
      'error   .archeion/theme.json: missing: archeion.json sets "theme": "custom", which reads this file',
    );
  });

  it('builds the neutral theme, and notes a theme.json it ignores', async () => {
    const root = demo({ theme: 'neutral', mark: false });
    writeFileSync(
      join(root, '.archeion/theme.json'),
      JSON.stringify({ brand: { accent: '#0a7d5a' } }),
    );
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    process.chdir(root);
    expect(await run(['build'])).toBe(0);
    const page = readFileSync(join(root, '.archeion/web/index.html'), 'utf8');
    expect(page).toContain('--ar-bg: #f3f4f7;');
    expect(page).not.toContain('--ar-accent: #0a7d5a;');
    const data: unknown = JSON.parse(readFileSync(join(root, '.archeion/web/rules.json'), 'utf8'));
    expect(data).toMatchObject({
      config: { mark: false, theme: { name: 'neutral', file: false } },
    });
    expect(warn.mock.calls.flat().join('\n')).toContain('theme.json is ignored');
    expect(await run(['check'])).toBe(0);
    expect(log.mock.calls.flat().join('\n')).toMatch(/note {4}theme\.json is ignored/);
  });
});
