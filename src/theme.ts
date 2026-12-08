// The page's theme (the redesign's Q12–Q21, amended 2026-12-01): `"theme"` in
// archeion.json picks one of two built-in looks, `archeion` (the default) or
// `neutral`, or `custom`, which reads `.archeion/theme.json`, JSON only, merged
// key by key over the archeion theme. A repo sets a dozen brand tokens so the page
// matches its own docs; everything else is derived here, at build time, as plain
// values the page and the contrast check can both read.
//
//   { "brand":  { "accent": "#0a7d5a", "fontSans": "Inter, sans-serif", ... },
//     "dark":   { "background": "#101418" },      colours for dark mode; the rest derived
//     "modes":  ["light"],                        a light-only (or dark-only) page
//     "tokens": { "chart-slot-3": "#c2410c" } }   any token by name, the escape hatch
//
// Colour maths is OKLab and OKLCH (Björn Ottosson's matrices), owned here so the
// page needs no colour library and no browser support for relative colours.
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { readText, type ThemeName } from './config.ts';
import type { CheckId } from './ids.ts';

export { isThemeName, THEME_NAMES, type ThemeName } from './config.ts';

/** The theme file, in the Archeion folder; read only when archeion.json sets `"theme": "custom"`. */
export const THEME_FILE = 'theme.json';

/** The colour tokens a theme's `brand` (and `dark`) section may set. */
export const COLOUR_KEYS = [
  'background',
  'surface',
  'text',
  'muted',
  'border',
  'accent',
  'accentText',
  'success',
  'warning',
  'danger',
] as const;
export type ColourKey = (typeof COLOUR_KEYS)[number];

export type Density = 'compact' | 'roomy';
export type Mode = 'light' | 'dark';

export interface Brand extends Record<ColourKey, string> {
  fontSans: string;
  fontMono: string;
  /** The base text size, in px. */
  fontSize: number;
  /** The base corner radius, in px. */
  radius: number;
  density: Density;
}

export interface Theme {
  /** Which theme this is; a theme built in code without one counts as custom. */
  name?: ThemeName;
  brand: Brand;
  /** Dark-mode colours the theme sets; the rest are derived from `brand`. */
  dark: Partial<Record<ColourKey, string>>;
  modes: Mode[];
  /** Token overrides by name, without the `--ar-` prefix. */
  tokens: Record<string, string>;
  /** The keys theme.json set, by section; everything else comes from the default. */
  set?: { brand: string[]; dark: string[] };
}

const SYSTEM_SANS = "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";
const SYSTEM_MONO = "ui-monospace, SFMono-Regular, Menlo, Consolas, 'Liberation Mono', monospace";

/** The default theme's families: Geist, embedded in the page (src/board/ds/fonts/), then the system's. */
export const GEIST_SANS = `'Geist', ${SYSTEM_SANS}`;
export const GEIST_MONO = `'Geist Mono', ${SYSTEM_MONO}`;

/**
 * The status colours both built-in themes share: each at the accent's OKLCH
 * lightness (0.50), at the most vivid chroma its hue allows in sRGB.
 */
const STATUS = { success: '#0b7643', warning: '#8a5601', danger: '#b4291f' } as const;

/**
 * The archeion theme, the default: Archeion's own look (the sabbz identity), in
 * Geist, embedded so the page needs no network. Its dark colours are set, not derived.
 */
export const ARCHEION_THEME: Theme = {
  name: 'archeion',
  brand: {
    background: '#f4f4f8',
    surface: '#ffffff',
    text: '#171b26',
    muted: '#585e70',
    border: '#dcdce6',
    accent: '#5b4bc4',
    accentText: '#ffffff',
    ...STATUS,
    fontSans: GEIST_SANS,
    fontMono: GEIST_MONO,
    fontSize: 14,
    radius: 4,
    density: 'roomy',
  },
  dark: {
    background: '#171b26',
    surface: '#1e2331',
    text: '#f2f2f7',
    muted: '#9ca1b3',
    border: '#2d3346',
    accent: '#8b7cf0',
    accentText: '#171b26',
  },
  modes: ['light', 'dark'],
  tokens: {},
};

/** The neutral theme: plain cool greys with the archeion accent and status colours; dark derived but for the accent. */
export const NEUTRAL_THEME: Theme = {
  name: 'neutral',
  brand: {
    ...ARCHEION_THEME.brand,
    background: '#f3f4f7',
    surface: '#ffffff',
    text: '#151821',
    muted: '#566070',
    border: '#d9dde5',
    radius: 6,
  },
  dark: { accent: '#8b7cf0', accentText: '#171b26' },
  modes: ['light', 'dark'],
  tokens: {},
};

/** The default theme: archeion. */
export const DEFAULT_THEME: Theme = ARCHEION_THEME;

/** The built-in themes by name. */
export const BUILT_IN_THEMES: Readonly<Record<Exclude<ThemeName, 'custom'>, Theme>> = {
  archeion: ARCHEION_THEME,
  neutral: NEUTRAL_THEME,
};

// --- Reading and validating -----------------------------------------------------

const isRec = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
export const HEX = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;
/** A CSS value that can't close a declaration or a rule, or open markup. */
export const SAFE_VALUE = /^[^;{}<>]+$/;
export const TOKEN_NAME = /^[a-z][a-z0-9-]*$/;
/** The id an unknown `tokens` key's notice carries (src/ids.ts). */
const UNKNOWN_TOKEN: CheckId = 'theme.unknown-token';
export const SIZE_RANGE = { fontSize: [10, 24], radius: [0, 24] } as const;
export const DENSITIES: readonly Density[] = ['compact', 'roomy'];
export const MODES: readonly Mode[] = ['light', 'dark'];
export const THEME_SECTIONS = new Set(['$schema', 'brand', 'dark', 'modes', 'tokens']);
const isColourKey = (k: string): k is ColourKey => COLOUR_KEYS.some((c) => c === k);
const isMode = (m: unknown): m is Mode => MODES.some((x) => x === m);

/**
 * A parsed theme file merged over the archeion theme, or the problems that stop it.
 * `known` names every token a `tokens` entry may set. A file that sets any `brand`
 * colour gets its whole dark palette derived from its light one; with none, it keeps
 * the archeion theme's own dark colours. The file's `dark` wins either way.
 */
export function parseTheme(
  raw: unknown,
  known: ReadonlySet<string>,
): { theme: Theme; problems: string[]; notes: string[] } {
  const problems: string[] = [];
  const notes: string[] = [];
  const base = ARCHEION_THEME;
  const theme: Theme = {
    name: 'custom',
    brand: { ...base.brand },
    dark: {},
    modes: [...base.modes],
    tokens: {},
    set: { brand: [], dark: [] },
  };
  if (!isRec(raw)) return { theme, problems: ['must be a JSON object'], notes };
  for (const k of Object.keys(raw))
    if (!THEME_SECTIONS.has(k))
      problems.push(`unknown section "${k}"; a theme has brand, dark, modes and tokens`);

  const brand = raw['brand'];
  if (brand !== undefined) {
    if (!isRec(brand)) problems.push('"brand" must be an object');
    else
      for (const [k, v] of Object.entries(brand)) {
        const bad = brandProblem(k, v);
        if (bad) problems.push(`brand.${k}: ${bad}`);
        else {
          Reflect.set(theme.brand, k, v);
          theme.set!.brand.push(k);
        }
      }
  }
  const dark = raw['dark'];
  if (dark !== undefined) {
    if (!isRec(dark)) problems.push('"dark" must be an object');
    else
      for (const [k, v] of Object.entries(dark)) {
        if (!isColourKey(k))
          problems.push(
            `dark.${k}: only colours can differ in dark mode (${COLOUR_KEYS.join(', ')})`,
          );
        else if (typeof v !== 'string' || !HEX.test(v))
          problems.push(`dark.${k}: must be a hex colour such as "#101418"`);
        else {
          theme.dark[k] = v;
          theme.set!.dark.push(k);
        }
      }
  }
  // A file that sets no light colour keeps the archeion theme's own dark colours; one that
  // sets any gets its whole dark palette derived from its light one, as neutral does.
  if (!theme.set!.brand.some(isColourKey))
    for (const k of COLOUR_KEYS) {
      const v = base.dark[k];
      if (v !== undefined && !theme.set!.dark.includes(k)) theme.dark[k] = v;
    }
  const modes = raw['modes'];
  if (modes !== undefined) {
    const list: unknown[] = Array.isArray(modes) ? modes : [];
    const ok = list.filter(isMode);
    if (ok.length === 0 || ok.length !== list.length || new Set(ok).size !== ok.length)
      problems.push('"modes" must be ["light"], ["dark"] or ["light", "dark"]');
    else theme.modes = ok;
  }
  const tokens = raw['tokens'];
  if (tokens !== undefined) {
    if (!isRec(tokens)) problems.push('"tokens" must be an object of token name to value');
    else
      for (const [k, v] of Object.entries(tokens)) {
        const name = k.replace(/^--ar-/, '');
        // Not a token the page defines: a notice, not a problem (ADR 0011, amended: Q130),
        // so renaming a token in the design system never changes the format.
        if (!TOKEN_NAME.test(name) || !known.has(name))
          notes.push(
            `${THEME_FILE}: tokens.${k}: no such token, so it's ignored [${UNKNOWN_TOKEN}]`,
          );
        else if (typeof v !== 'string' || !SAFE_VALUE.test(v))
          problems.push(`tokens.${k}: must be a CSS value, without ; { } < or >`);
        else theme.tokens[name] = v;
      }
  }
  return { theme, problems, notes };
}

function brandProblem(k: string, v: unknown): string | undefined {
  if (isColourKey(k))
    return typeof v === 'string' && HEX.test(v)
      ? undefined
      : 'must be a hex colour such as "#3050c8"';
  if (k === 'fontSans' || k === 'fontMono')
    return typeof v === 'string' && v.trim() !== '' && SAFE_VALUE.test(v)
      ? undefined
      : 'must be a font-family list, such as "Inter, sans-serif"';
  if (k === 'fontSize' || k === 'radius') {
    const [lo, hi] = SIZE_RANGE[k];
    return typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi
      ? undefined
      : `must be a number of px from ${lo} to ${hi}`;
  }
  if (k === 'density')
    return DENSITIES.some((d) => d === v) ? undefined : 'must be "compact" or "roomy"';
  return `unknown brand token; the brand has ${[...COLOUR_KEYS, 'fontSans', 'fontMono', 'fontSize', 'radius', 'density'].join(', ')}`;
}

/** Every token name tokens.css defines, plus the ones derived here. */
export function knownTokens(tokensCss: string): Set<string> {
  const out = new Set(Object.keys(derive(DEFAULT_THEME, 'light')));
  for (const k of Object.keys(sizes(DEFAULT_THEME.brand))) out.add(k);
  for (const m of tokensCss.matchAll(/--ar-([a-z0-9-]+)\s*:/g)) out.add(m[1]!);
  return out;
}

/** The check id for one of `loadTheme`'s problems (src/ids.ts). */
export function themeProblemId(message: string): CheckId {
  if (message.startsWith('missing:') || message.startsWith("isn't valid JSON"))
    return 'theme.unreadable';
  return 'theme.field';
}

/**
 * The theme `choice` names for `home`. A built-in theme ignores theme.json, with a
 * note when one is there; `custom` reads theme.json over the archeion theme, and its
 * problems (a missing file among them) fail `check`, the page falling back to what parsed.
 */
export function loadTheme(
  home: string,
  known: ReadonlySet<string>,
  choice: ThemeName = 'archeion',
): { theme: Theme; problems: string[]; notes: string[] } {
  const path = join(home, THEME_FILE);
  const exists = existsSync(path);
  if (choice !== 'custom')
    return {
      theme: BUILT_IN_THEMES[choice],
      problems: [],
      notes: exists
        ? [
            `${THEME_FILE} is ignored: archeion.json's "theme" is "${choice}"; set "theme": "custom" to use the file`,
          ]
        : [],
    };
  if (!exists)
    return {
      theme: { ...ARCHEION_THEME, name: 'custom' },
      problems: [`missing: archeion.json sets "theme": "custom", which reads this file`],
      notes: [],
    };
  let raw: unknown;
  try {
    raw = JSON.parse(readText(path));
  } catch (e) {
    return {
      theme: { ...ARCHEION_THEME, name: 'custom' },
      problems: [`isn't valid JSON: ${e instanceof Error ? e.message : String(e)}`],
      notes: [],
    };
  }
  return parseTheme(raw, known);
}

// --- Colour maths ----------------------------------------------------------------

type Rgb = [number, number, number];
type Lab = [number, number, number];
interface Lch {
  l: number;
  c: number;
  h: number;
}

const hexToRgb = (hex: string): Rgb => {
  let h = hex.slice(1);
  if (h.length === 3) h = h.replace(/./g, (x) => x + x);
  const at = (i: number) => parseInt(h.slice(i, i + 2), 16) / 255;
  return [at(0), at(2), at(4)];
};
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const rgbToHex = (rgb: Rgb): string =>
  '#' +
  rgb
    .map((x) =>
      Math.round(clamp01(x) * 255)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('');
const toLinear = (x: number) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4);
const fromLinear = (x: number) => (x <= 0.0031308 ? x * 12.92 : 1.055 * x ** (1 / 2.4) - 0.055);

function rgbToLab([r, g, b]: Rgb): Lab {
  const [lr, lg, lb] = [toLinear(r), toLinear(g), toLinear(b)];
  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}
function labToRgb([L, a, b]: Lab): Rgb {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    fromLinear(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
    fromLinear(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
    fromLinear(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s),
  ];
}
const labToLch = ([l, a, b]: Lab): Lch => ({
  l,
  c: Math.hypot(a, b),
  h: ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360,
});
const lchToLab = ({ l, c, h }: Lch): Lab => [
  l,
  c * Math.cos((h * Math.PI) / 180),
  c * Math.sin((h * Math.PI) / 180),
];
const inGamut = (rgb: Rgb) => rgb.every((x) => x >= -1e-4 && x <= 1 + 1e-4);

/** An OKLCH colour as hex, with chroma lowered until it fits sRGB. */
function lchHex(c: Lch): string {
  const l = clamp01(c.l);
  let lo = 0;
  let hi = c.c;
  if (inGamut(labToRgb(lchToLab({ l, c: hi, h: c.h }))))
    return rgbToHex(labToRgb(lchToLab({ l, c: hi, h: c.h })));
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2;
    if (inGamut(labToRgb(lchToLab({ l, c: mid, h: c.h })))) lo = mid;
    else hi = mid;
  }
  return rgbToHex(labToRgb(lchToLab({ l, c: lo, h: c.h })));
}
const lch = (hex: string): Lch => labToLch(rgbToLab(hexToRgb(hex)));
/** `share` of `a` mixed with the rest `b`, in OKLab, as CSS `color-mix(in oklab, a share, b)` does. */
function mix(a: string, share: number, b: string): string {
  const [x, y] = [rgbToLab(hexToRgb(a)), rgbToLab(hexToRgb(b))];
  const at = (i: 0 | 1 | 2) => x[i] * share + y[i] * (1 - share);
  return rgbToHex(labToRgb([at(0), at(1), at(2)]));
}
/** `hex` with an alpha channel, as #rrggbbaa. */
const alpha = (hex: string, a: number) =>
  rgbToHex(hexToRgb(hex)) +
  Math.round(clamp01(a) * 255)
    .toString(16)
    .padStart(2, '0');

/** `a` at opacity `share` over `b`, blended in sRGB as the browser paints it. */
function over(a: string, share: number, b: string): string {
  const [x, y] = [hexToRgb(a.slice(0, 7)), hexToRgb(b.slice(0, 7))];
  const at = (i: 0 | 1 | 2) => x[i] * share + y[i] * (1 - share);
  return rgbToHex([at(0), at(1), at(2)]);
}
/** A chip on is tinted by this share of its colour: --ar-chip-tint in tokens.css. */
export const CHIP_TINT = 0.16;
/** A count's fill is this share of its tone over the surface: --ar-count-fill in tokens.css. */
export const COUNT_FILL = 0.2;

/** The WCAG 2 contrast ratio of two hex colours. */
const lum = (hex: string) => {
  const [r, g, bl] = hexToRgb(hex.slice(0, 7));
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(bl);
};
export function contrast(a: string, b: string): number {
  const [la, lb] = [lum(a), lum(b)];
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

// --- Deriving the palette ------------------------------------------------------

/** The dark colours derived from the light brand, for those the theme's `dark` leaves out. */
function darkBrand(b: Brand): Record<ColourKey, string> {
  const accent = lch(b.accent);
  // A near-grey colour has no meaningful hue (white's is arbitrary), so its dark
  // form takes the accent's, and greys stay quietly in the brand's family.
  const at = (hex: string, f: (c: Lch) => Lch) => {
    const c = lch(hex);
    return lchHex(f(c.c < 0.01 ? { ...c, h: accent.h } : c));
  };
  return {
    background: at(b.background, (c) => ({ l: 0.99 - c.l * 0.79, c: c.c * 0.8, h: c.h })),
    surface: at(b.surface, (c) => ({ l: 1.04 - c.l * 0.79, c: c.c * 0.8 + 0.004, h: c.h })),
    text: at(b.text, (c) => ({ l: 1.1 - c.l * 0.85, c: c.c, h: c.h })),
    muted: at(b.muted, (c) => ({ l: 1.16 - c.l * 0.8, c: c.c, h: c.h })),
    border: at(b.border, (c) => ({ l: 1.08 - c.l * 0.78, c: c.c, h: c.h })),
    accent: at(b.accent, (c) => ({ l: Math.max(c.l, 0.75), c: c.c, h: c.h })),
    accentText: lchHex({ l: 0.2, c: 0.04, h: accent.h }),
    success: at(b.success, (c) => ({ l: Math.max(c.l, 0.77), c: c.c, h: c.h })),
    warning: at(b.warning, (c) => ({ l: Math.max(c.l, 0.8), c: c.c, h: c.h })),
    danger: at(b.danger, (c) => ({ l: Math.max(c.l, 0.75), c: c.c, h: c.h })),
  };
}

/** The 8 chart slots: hues 45° apart around the accent, at one lightness per mode. */
const SLOT = { light: { l: 0.55, c: 0.14 }, dark: { l: 0.76, c: 0.12 } } as const;

/** Every semantic colour token for one mode, by name without the `--ar-` prefix. */
export function derive(theme: Theme, mode: Mode): Record<string, string> {
  const c: Record<ColourKey, string> =
    mode === 'light' ? theme.brand : { ...darkBrand(theme.brand), ...theme.dark };
  const accentHue = lch(c.accent).h;
  const out: Record<string, string> = {
    bg: c.background,
    surface: c.surface,
    fg: c.text,
    muted: c.muted,
    border: c.border,
    accent: c.accent,
    'on-accent': c.accentText,
    ok: c.success,
    warn: c.warning,
    danger: c.danger,
    sunk: mix(c.background, 0.65, c.border),
    line: mix(c.border, 0.65, c.surface),
    hover: mix(c.accent, 0.07, c.surface),
    selected: mix(c.accent, 0.14, c.surface),
    faint: mix(c.muted, 0.6, c.surface),
    focus: mix(c.accent, 0.75, c.text),
    'accent-soft': mix(c.accent, 0.12, c.surface),
    info: c.accent,
    'info-soft': mix(c.accent, 0.1, c.surface),
    'ok-soft': mix(c.success, 0.1, c.surface),
    'warn-soft': mix(c.warning, 0.1, c.surface),
    'danger-soft': mix(c.danger, 0.1, c.surface),
    off: c.muted,
    gone: c.muted,
    // A tooltip is a raised surface like a card, in the theme's own colours, light or dark.
    'tooltip-bg': c.surface,
    'tooltip-fg': c.text,
    'tooltip-border': c.border,
    grid: mix(c.border, 0.65, c.surface),
    axis: c.muted,
    'event-decision': c.accent,
    'event-change': c.warning,
    'event-delivery': c.success,
    'event-ending': c.muted,
    'event-correction': c.danger,
    shadow: `0 12px 40px ${alpha(mode === 'light' ? c.text : '#000000', mode === 'light' ? 0.16 : 0.5)}`,
    scrim: alpha(mode === 'light' ? c.text : '#000000', mode === 'light' ? 0.35 : 0.55),
  };
  out['off-soft'] = out['sunk']!;
  out['gone-soft'] = out['sunk']!;
  for (let i = 0; i < 8; i++)
    out[`cat-${i + 1}`] = lchHex({ ...SLOT[mode], h: (accentHue + 45 * i) % 360 });
  out['cat-other'] = c.muted;
  return out;
}

const px = (n: number) => `${Math.round(n * 10) / 10}px`;
const decls = (o: Record<string, string>) =>
  Object.entries(o)
    .map(([k, v]) => `    --ar-${k}: ${v};`)
    .join('\n');

/** The size primitives the brand sets: space from the density, type from the base size, radii from the radius. */
export function sizes(b: Brand): Record<string, string> {
  const u = 4 * (b.density === 'roomy' ? 1.3 : 1);
  const steps = [0, 0.5, 1, 1.5, 2, 3, 4, 5, 6, 8, 12];
  const out: Record<string, string> = {};
  steps.forEach((s, i) => (out[`space-${i}`] = s === 0 ? '0' : px(s * u)));
  const fs = b.fontSize;
  Object.assign(out, {
    'text-xs': px(fs * 0.79),
    'text-s': px(fs * 0.86),
    'text-m': px(fs),
    'text-l': px(fs * 1.2),
    'text-xl': px(fs * 1.6),
    'radius-s': px(b.radius * 0.67),
    'radius-m': px(b.radius),
    'radius-l': px(b.radius * 1.4),
    'font-sans': b.fontSans,
    'font-mono': b.fontMono,
    density: b.density === 'roomy' ? '1.3' : '1',
  });
  return out;
}

/** The theme as CSS: sizes and the light palette on :root, dark for the system setting and for data-theme="dark". */
export function themeCss(theme: Theme): string {
  const size = sizes(theme.brand);
  const palette = (m: Mode) => ({ ...derive(theme, m), ...theme.tokens });
  const header = '/* The theme, derived by archeion build from theme.json (src/theme.ts). */';
  if (theme.modes.length === 1) {
    const m = theme.modes[0]!;
    return `${header}\n@layer tokens {\n  :root {\n${decls({ ...size, ...palette(m) })}\n    color-scheme: ${m};\n  }\n}\n`;
  }
  const dark = decls(palette('dark'));
  return [
    header,
    '@layer tokens {',
    `  :root {\n${decls({ ...size, ...palette('light') })}\n    color-scheme: light;\n  }`,
    `  @media (prefers-color-scheme: dark) {\n    :root:not([data-theme='light']) {\n${dark.replace(/^/gm, '  ')}\n      color-scheme: dark;\n    }\n  }`,
    `  :root[data-theme='dark'] {\n${dark}\n    color-scheme: dark;\n  }`,
    `  :root[data-theme='light'] {\n    color-scheme: light;\n  }`,
    '}',
    '',
  ].join('\n');
}

// --- Contrast warnings ----------------------------------------------------------

/** The pairs `build` and `check` measure in each mode: [label, foreground, background, the ratio AA needs]. */
export const CONTRAST_PAIRS: readonly [string, string, string, number][] = [
  ['text on background', 'fg', 'bg', 4.5],
  ['text on surface', 'fg', 'surface', 4.5],
  ['muted text on surface', 'muted', 'surface', 4.5],
  ['muted text on background', 'muted', 'bg', 4.5],
  ['accent on surface', 'accent', 'surface', 4.5],
  ['accent text on accent', 'on-accent', 'accent', 4.5],
  ['success on surface', 'ok', 'surface', 3],
  ['warning on surface', 'warn', 'surface', 4.5],
  ['danger on surface', 'danger', 'surface', 4.5],
  // A pill tinted by a tone writes in the text colour, on that tone's soft fill.
  ...(['ok', 'info', 'warn', 'danger', 'accent', 'off'] as const).map(
    (t): [string, string, string, number] => [`text on a tinted ${t} pill`, 'fg', `${t}-soft`, 4.5],
  ),
  ['chart slot 1 on surface', 'cat-1', 'surface', 3],
  ['chart slot 3 on surface', 'cat-3', 'surface', 3],
  ['chart slot 5 on surface', 'cat-5', 'surface', 3],
  ['chart slot 7 on surface', 'cat-7', 'surface', 3],
  // The link kinds' colours (slots 1–4) on everything they sit on: a chip off has no
  // background, so its ring sits on the surface or the background; a chip on is tinted by
  // its own colour (`tint:<colour>:<under>`); the Hive's and Map's plots are the background.
  ['chart slot 2 on surface', 'cat-2', 'surface', 3],
  ['chart slot 4 on surface', 'cat-4', 'surface', 3],
  ['chart slot 1 on background', 'cat-1', 'bg', 3],
  ['chart slot 2 on background', 'cat-2', 'bg', 3],
  ['chart slot 3 on background', 'cat-3', 'bg', 3],
  ['chart slot 4 on background', 'cat-4', 'bg', 3],
  // A tooltip's text, and the muted lines inside it, on its background.
  ['text in a tooltip', 'tooltip-fg', 'tooltip-bg', 4.5],
  ['muted text in a tooltip', 'muted', 'tooltip-bg', 4.5],
  // A count's number, in the text colour, on its fill (`count:<tone>`): the accent's
  // and the muted default tone's.
  ['text on an accent count', 'fg', 'count:accent', 4.5],
  ['text on a plain count', 'fg', 'count:muted', 4.5],
  ...(['cat-1', 'cat-2', 'cat-3', 'cat-4', 'accent'] as const).flatMap(
    (c): [string, string, string, number][] => {
      const name = c === 'accent' ? 'the accent' : `chart slot ${c.slice(4)}`;
      return (['bg', 'surface'] as const).flatMap((u): [string, string, string, number][] => [
        [
          `${name}'s dot on its chip, on, over the ${u === 'bg' ? 'background' : 'surface'}`,
          c,
          `tint:${c}:${u}`,
          3,
        ],
        [
          `text on a chip on in ${name}, over the ${u === 'bg' ? 'background' : 'surface'}`,
          'fg',
          `tint:${c}:${u}`,
          4.5,
        ],
      ]);
    },
  ),
];

export interface ContrastResult {
  mode: Mode;
  label: string;
  fg: string;
  bg: string;
  /** The ratio, to 2 decimals. */
  ratio: number;
  need: number;
  pass: boolean;
}

/** Every pair in CONTRAST_PAIRS, measured in each mode the theme has. */
export function contrastResults(theme: Theme): ContrastResult[] {
  const out: ContrastResult[] = [];
  for (const mode of theme.modes) {
    const t = { ...derive(theme, mode), ...theme.tokens };
    // `tint:<colour>:<under>`: a chip on, its colour at CHIP_TINT over what it sits on;
    // `count:<tone>`: a count's fill, its tone at COUNT_FILL over the surface.
    const colour = (name: string): string | undefined => {
      const [kind, c, under] = name.split(':');
      if (kind === 'count') {
        const [top, bottom] = [t[c!], t['surface']];
        return top && bottom && HEX.test(top.slice(0, 7)) && HEX.test(bottom.slice(0, 7))
          ? over(top, COUNT_FILL, bottom)
          : undefined;
      }
      if (kind !== 'tint') return t[name];
      const [top, bottom] = [t[c!], t[under!]];
      return top && bottom && HEX.test(top.slice(0, 7)) && HEX.test(bottom.slice(0, 7))
        ? over(top, CHIP_TINT, bottom)
        : undefined;
    };
    for (const [label, fgName, bgName, need] of CONTRAST_PAIRS) {
      const [fg, bg] = [colour(fgName), colour(bgName)];
      if (!fg || !bg || !HEX.test(fg.slice(0, 7)) || !HEX.test(bg.slice(0, 7))) continue;
      const ratio = Math.round(contrast(fg, bg) * 100) / 100;
      out.push({ mode, label, fg, bg, ratio, need, pass: ratio >= need });
    }
  }
  return out;
}

/** Where a theme comes from, for messages: theme.json, or the built-in theme's name. */
const themeSource = (theme: Theme): string =>
  !theme.name || theme.name === 'custom' ? THEME_FILE : `the ${theme.name} theme`;

/** One line per pair below WCAG AA, in each mode the theme has. Warnings, never failures. */
export function contrastWarnings(theme: Theme): string[] {
  return contrastResults(theme)
    .filter((c) => !c.pass)
    .map(
      (c) =>
        `${themeSource(theme)}: ${c.label} in ${c.mode} mode is ${c.ratio.toFixed(2)}:1, below the ${c.need}:1 WCAG AA needs`,
    );
}

/** The families of the default theme the page embeds: a theme.json that names its own font drops that one. */
export function embeddedFonts(theme: Theme): ('sans' | 'mono')[] {
  const out: ('sans' | 'mono')[] = [];
  if (theme.brand.fontSans === GEIST_SANS) out.push('sans');
  if (theme.brand.fontMono === GEIST_MONO) out.push('mono');
  return out;
}

/**
 * What the page's Theme dialog shows: which theme, each brand token with where it
 * comes from, the modes and the contrast results. `file` is whether theme.json was read.
 */
export interface ThemeSummary {
  name: ThemeName;
  file: boolean;
  modes: Mode[];
  brand: { key: string; value: string; from: string }[];
  dark: { key: string; value: string; from: string }[];
  tokens: string[];
  contrast: ContrastResult[];
}

export function themeSummary(theme: Theme, file: boolean): ThemeSummary {
  const set = theme.set ?? { brand: [], dark: [] };
  const name: ThemeName = theme.name ?? 'custom';
  const keys = [...COLOUR_KEYS, 'fontSans', 'fontMono', 'fontSize', 'radius', 'density'] as const;
  const derivedDark = theme.modes.includes('dark') ? darkBrand(theme.brand) : undefined;
  // A value not from theme.json comes from the theme itself: its own name for a
  // built-in theme, archeion under a custom one.
  const own = name === 'custom' ? 'archeion' : name;
  return {
    name,
    file,
    modes: theme.modes,
    brand: keys.map((k) => ({
      key: k,
      value: String(theme.brand[k]),
      from: set.brand.includes(k) ? THEME_FILE : own,
    })),
    dark: derivedDark
      ? COLOUR_KEYS.map((k) => ({
          key: k,
          value: theme.dark[k] ?? derivedDark[k],
          from: set.dark.includes(k) ? THEME_FILE : theme.dark[k] !== undefined ? own : 'derived',
        }))
      : [],
    tokens: Object.keys(theme.tokens),
    contrast: contrastResults(theme),
  };
}
