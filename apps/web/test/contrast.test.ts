import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { BANDS } from '../src/features/desktop/trainingPlan/loads';

/**
 * Contrast of the colour tokens (design system E36), computed from `src/index.css` itself: every pair
 * of text and ground the app uses reaches 4.5:1, every border of a control 3:1 (WCAG 1.4.3, 1.4.11),
 * in both themes. The colour maths (OKLCH → OKLab → linear sRGB) stands here, no dependency.
 */

const css = readFileSync(join(__dirname, '../src/index.css'), 'utf8');

/** The custom properties of the first block that starts with `selector {`. */
function block(selector: string): Record<string, string> {
  const start = css.indexOf(`${selector} {`);
  if (start < 0) throw new Error(`no block ${selector}`);
  const body = css.slice(start + selector.length + 2, css.indexOf('\n}', start));
  const out: Record<string, string> = {};
  for (const m of body.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/--([\w-]+):\s*([^;]+);/g))
    out[m[1]!] = m[2]!.trim();
  return out;
}

const LIGHT = block(':root');
const THEMES = { light: LIGHT, dark: { ...LIGHT, ...block(':root.dark') } };
type Theme = Record<string, string>;

/** Linear sRGB with alpha. */
type Rgba = [number, number, number, number];

function oklchToLinear(l: number, c: number, hDeg: number): [number, number, number] {
  const h = (hDeg * Math.PI) / 180;
  const a = c * Math.cos(h);
  const b = c * Math.sin(h);
  const l_ = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m_ = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s_ = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const clamp = (v: number) => Math.min(1, Math.max(0, v));
  return [
    clamp(4.0767416621 * l_ - 3.3077115913 * m_ + 0.2309699292 * s_),
    clamp(-1.2684380046 * l_ + 2.6097574011 * m_ - 0.3413193965 * s_),
    clamp(-0.0041960863 * l_ - 0.7034186147 * m_ + 1.707614701 * s_),
  ];
}

const toGamma = (v: number) => (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055);
const toLinear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);

/** Resolves a token (or a colour) to linear sRGB with alpha. */
function color(value: string, theme: Theme): Rgba {
  const v = value.trim();
  const ref = /^var\(--([\w-]+)\)$/.exec(v);
  if (ref) return token(ref[1]!, theme);
  const ok = /^oklch\(([\d.]+)\s+([\d.]+)\s+([\d.]+)(?:\s*\/\s*([\d.]+))?\)$/.exec(v);
  if (ok) return [...oklchToLinear(Number(ok[1]), Number(ok[2]), Number(ok[3])), ok[4] ? Number(ok[4]) : 1];
  throw new Error(`cannot read colour ${v}`);
}

function token(name: string, theme: Theme): Rgba {
  const v = theme[name];
  if (v === undefined) throw new Error(`no token --${name}`);
  return color(v, theme);
}

/** `top` at `alpha` over an opaque `ground`, composited in gamma sRGB like the browser. */
function over(top: Rgba, ground: Rgba, alpha = top[3]): Rgba {
  const mix = (t: number, g: number) => toLinear(toGamma(t) * alpha + toGamma(g) * (1 - alpha));
  return [mix(top[0], ground[0]), mix(top[1], ground[1]), mix(top[2], ground[2]), 1];
}

const luminance = ([r, g, b]: Rgba) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
function ratio(a: Rgba, b: Rgba): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

/**
 * A week strip field or the head of a group over `below`: the tokens are `color-mix(in oklch, var(--x) N%, transparent)`,
 * which is `--x` at N % opacity.
 */
function stripField(name: string, below: string, theme: Theme): Rgba {
  const m = /^color-mix\(in oklch, var\(--([\w-]+)\) ([\d.]+)%, transparent\)$/.exec(theme[name] ?? '');
  if (!m) throw new Error(`--${name} is no tint over transparent: ${theme[name]}`);
  return over(token(m[1]!, theme), token(below, theme), Number(m[2]) / 100);
}

const GROUNDS = ['background', 'card', 'muted'];
/** [foreground, ground, minimum, themes] */
type Pair = [string, string | ((t: Theme) => Rgba), number, ('light' | 'dark')[]?];
const PAIRS: Pair[] = [
  ...['foreground', 'muted-foreground'].flatMap((f) => [...GROUNDS, 'accent'].map((g): Pair => [f, g, 4.5])),
  ['primary-foreground', 'primary', 4.5],
  // A disabled filled button (`ui/button.tsx`) is grey: `muted-foreground` on `muted` (also above).
  ['muted-foreground', 'muted', 4.5],
  ['destructive-foreground', 'destructive', 4.5, ['light']],
  // Dark buttons dim the red: `dark:bg-destructive/60` over the card.
  ['destructive-foreground', (t) => over(token('destructive', t), token('card', t), 0.6), 4.5, ['dark']],
  ['bolus-foreground', 'bolus', 4.5],
  ...[
    'primary',
    'destructive',
    'good-text',
    'warn-text',
    'over',
    'over-good',
    'exercise-text',
    'strip-over-num',
    // The current glucose value (`GlucoseValue`) and the time of a meal with a bolus.
    'bolus',
  ].flatMap((f) => GROUNDS.map((g): Pair => [f, g, 4.5])),
  ...['on-photo', 'on-photo-muted'].flatMap((f) =>
    ['photo-bg', 'photo-surface'].map((g): Pair => [f, g, 4.5]),
  ),
  // `Button variant="on-photo"` and `ShutterButton` (scrim 55 %) and `PhotoBadge` (60 %) over the brightest photo (white).
  ...[0.55, 0.6].map((a): Pair => ['on-photo', (t) => over(token('scrim', t), token('on-photo', t), a), 4.5]),
  // Badge variants (`ui/badge.tsx`) on a card and on a muted ground. The tinted ones bring their own
  // ground (15 % of the colour mixed into the card in sRGB), so they read the same on both; `outline`
  // and the text of `default`, `secondary`, `muted` sit on their own fill or on the ground.
  ...(['card', 'muted'] as const).flatMap((below): Pair[] => [
    ...(
      [
        ['exercise-text', 'exercise'],
        ['good-text', 'good'],
        ['warn-text', 'warn'],
        ['bolus', 'bolus'],
      ] as const
    ).map(([f, tint]): Pair => [
      f,
      (t) => over(over(token(tint, t), token('card', t), 0.15), token(below, t), 1),
      4.5,
    ]),
    ['primary-foreground', (t) => over(token('primary', t), token(below, t), 1), 4.5],
    ['secondary-foreground', (t) => over(token('secondary', t), token(below, t), 1), 4.5],
    ['muted-foreground', (t) => over(token('secondary', t), token(below, t), 1), 4.5],
    ['foreground', below, 4.5],
  ]),
  // `on-photo` on the scrim itself (a button over a dark picture) besides over white (above).
  ['on-photo', 'scrim', 4.5],
  // `Button variant="on-photo-destructive"` (the red trash of the big photo view): on the dark grounds, and
  // at rest (scrim 55 %) and hovered (scrim 70 %) over the photo surface of the side panel.
  ['on-photo-destructive', 'photo-bg', 4.5],
  ['on-photo-destructive', 'photo-surface', 4.5],
  ...[0.55, 0.7].map((a): Pair => [
    'on-photo-destructive',
    (t) => over(token('scrim', t), token('photo-surface', t), a),
    4.5,
  ]),
  // Week strip (`StripDay`, colours K5) on the page ground (diary) and in a card (example weeks):
  // weekday and number in the text colour on every field, the red number on the two lighter reds,
  // today's red text only on the ground (a field turns it to the text colour).
  ...(['background', 'card'] as const).flatMap((below): Pair[] => [
    ...(['strip-ok', 'strip-under', 'strip-over-1', 'strip-over-2', 'strip-over-3'] as const).map(
      (field): Pair => ['foreground', (t) => stripField(field, below, t), 4.5],
    ),
    ...(['strip-over-1', 'strip-over-2'] as const).map((field): Pair => [
      'strip-over-num',
      (t) => stripField(field, below, t),
      4.5,
    ]),
    ['primary', below, 4.5],
    // The filled part of a ring under the target on its track (a graphic).
    ['muted-foreground', 'strip-track', 3],
  ]),
  // The head of a group (`SectionToggle onPage`) where its red is strongest, on the page ground and lifted (card).
  ...(['background', 'card'] as const).map((below): Pair => [
    'foreground',
    (t) => stripField('group-head', below, t),
    4.5,
  ]),
  // `RowButton suggested`: its text at rest (15 %) and under the pointer (20 %), its round check (a graphic) on the tint.
  ...[0.15, 0.2].flatMap((alpha): Pair[] => {
    const ground = (t: Theme) => over(token('bolus', t), token('card', t), alpha);
    return [
      ['foreground', ground, 4.5],
      ['bolus', ground, 3],
    ];
  }),
  ['muted-foreground', 'secondary', 4.5],
  // `Callout` (`components/Callout.tsx`) brings a tint over the ground it sits on: the page ground
  // (login) and a card. `error`: red text on `bg-destructive/10`; `warn`: the text colour on
  // `bg-warn/10`, its icon (a graphic, 3:1) in `warn-text`; `neutral` is `muted` and covered above.
  ...(['background', 'card'] as const).flatMap((below): Pair[] => [
    ['destructive', (t) => over(token('destructive', t), token(below, t), 0.1), 4.5],
    ['foreground', (t) => over(token('warn', t), token(below, t), 0.1), 4.5],
    ['warn-text', (t) => over(token('warn', t), token(below, t), 0.1), 3],
  ]),
  // The assistant's tab (`AssistantTab`): the microphone and the light line on its fill, the line on the ground beside it.
  ['ai-icon', 'ai-face', 4.5],
  ['ai-icon', 'ai-face-hi', 3],
  ['muted-foreground', (t) => stripField('group-head', 'background', t), 3],
  // Borders and marks of controls: 3:1.
  ...GROUNDS.map((g): Pair => ['input', g, 3]),
  ['ring', 'card', 3],
  ['primary', 'card', 3],
  // The chosen option of `RangeSwitch` (`ui/toggle.tsx`): `bg-accent` with a 2 px inset ring in
  // `--primary`; the ring stands 3:1 against its own fill and against the unchosen neighbours (card,
  // page ground, muted: `primary` on GROUNDS above).
  ['primary', 'accent', 3],
  // Keyboard focus (`--focus-ring`, the one strength of every focus mark; test/focus-ring.test.ts keeps
  // it unweakened): the 3 px ring of buttons, fields and tiles lies outside the control on the ground it
  // stands on (page, card, dialog, a muted box, a hovered or chosen `bg-accent`), the 2 px inset ring of a
  // row (`rowClass`, `rowWithLinkClass` in `tappable.tsx`) on `bg-accent`, on a pressed `SuggestionTile`
  // on `bg-exercise/15`, and while the pointer still rests on a row on `bg-accent/60`. A filled button
  // (`primary`, `destructive`) gets its ring outside on the ground as well; against the fill itself the
  // ring reaches only 1.3 to 1.5:1, which WCAG does not ask of a ring that changes the ground around it.
  ...['background', 'card', 'popover', 'muted', 'secondary', 'accent'].map((g): Pair => ['focus-ring', g, 3]),
  ['focus-ring', (t) => over(token('accent', t), token('card', t), 0.6), 3],
  ['focus-ring', (t) => over(token('exercise', t), token('card', t), 0.15), 3],
  // On photos and camera pictures (`Button variant="on-photo"`, `ShutterButton`, `PhotoButton onPhoto`, the
  // divider of `PhotoCompare`, `InlineTarget onPhoto`): `--focus-ring-on-photo` on the dark grounds, the
  // scrim, and the scrim of an on-photo button (55 %) over a dark picture.
  ...['photo-bg', 'photo-surface', 'photo-surface-2', 'scrim'].map((g): Pair => [
    'focus-ring-on-photo',
    g,
    3,
  ]),
  ['focus-ring-on-photo', (t) => over(token('scrim', t), token('photo-surface', t), 0.55), 3],
  // The lines of the weight model (`FORECAST_COLOR`) in a chart on a card (a graphic).
  ['forecast', 'card', 3],
  // The red action behind a swiped row (`SwipeToDelete`): its inset focus ring in the ink of its icon.
  ['destructive-foreground', 'destructive', 3],
  // Not checked, on purpose: `border` and `input-fill` (a divider and a fill, not the edge of a control),
  // `carbs`, `warn`, `good` as areas (graphics with their number next to them).
];

describe('contrast of the colour tokens', () => {
  for (const [theme, values] of Object.entries(THEMES)) {
    it(`${theme}: text 4.5:1, controls 3:1`, () => {
      const failures: string[] = [];
      for (const [fg, ground, min, only] of PAIRS) {
        if (only && !only.includes(theme as 'light' | 'dark')) continue;
        const g = typeof ground === 'string' ? token(ground, values) : ground(values);
        const r = ratio(over(token(fg, values), g), g);
        if (r < min)
          failures.push(`${fg} on ${typeof ground === 'string' ? ground : 'mix'}: ${r.toFixed(2)}`);
      }
      expect(failures).toEqual([]);
    });
  }
});

/** Machado, Oliveira, Fernandes (2009), severity 1, on linear sRGB: red blind and green blind. */
const VISION = {
  full: [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ],
  protan: [
    [0.152286, 1.052583, -0.204868],
    [0.114503, 0.786281, 0.099216],
    [-0.003882, -0.048116, 1.051998],
  ],
  deutan: [
    [0.367322, 0.860646, -0.227968],
    [0.280085, 0.672501, 0.047413],
    [-0.01182, 0.04294, 0.968881],
  ],
} as const;

/** Distance of two colours in OKLab (x 100), as this vision sees them. */
function distance(a: Rgba, b: Rgba, vision: keyof typeof VISION): number {
  const lab = (c: Rgba) => {
    const [r, g, bl] = VISION[vision].map((m) =>
      Math.min(1, Math.max(0, m[0] * c[0] + m[1] * c[1] + m[2] * c[2])),
    ) as [number, number, number];
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * bl);
    const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * bl);
    const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * bl);
    return [
      0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
      1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
      0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
    ];
  };
  const [x, y] = [lab(a), lab(b)];
  return 100 * Math.hypot(...x.map((v, i) => v - y[i]!));
}

describe('the forecast colour says nothing about a target', () => {
  // Everything else drawn in the charts with a forecast: verdicts, trend and budget, weigh-ins, the chosen day.
  const BESIDE = ['good', 'over', 'foreground', 'muted-foreground', 'bar-neutral', 'primary'];
  for (const [theme, values] of Object.entries(THEMES))
    for (const vision of ['full', 'protan', 'deutan'] as const)
      it(`${theme}, ${vision}: apart from every colour beside it`, () => {
        const near = BESIDE.map(
          (name) => [name, distance(token('forecast', values), token(name, values), vision)] as const,
        ).filter(([, d]) => d < (vision === 'full' ? 15 : 8));
        expect(near).toEqual([]);
      });
});

/** The dot of a rubber band (`BandDot`): its colour says nothing on its own, its ring stands against every ground. */
describe('band dots', () => {
  const desktop = readFileSync(join(__dirname, '../src/desktop.css'), 'utf8');
  const grid = readFileSync(join(__dirname, '../src/components/desktop/SheetGrid.tsx'), 'utf8');

  it('have a colour for every name that completes', () => {
    for (const name of BANDS) expect(desktop).toContain(`[data-band='${name}']`);
    for (const name of [
      'rot',
      'blau',
      'grün',
      'gelb',
      'orange',
      'schwarz',
      'weiß',
      'grau',
      'lila',
      'violett',
    ])
      expect(BANDS).toContain(name);
    for (const name of ['rosa', 'braun', 'noir']) expect(BANDS).toContain(name);
  });

  it.each(Object.entries(THEMES))('%s: the ring stands 3:1 against card and hovered cell', (_, theme) => {
    // The ring is this token at full strength: black on dark and white or yellow on light would vanish without it.
    expect(grid).toContain("rounded-full ring-1 ring-muted-foreground'");
    for (const ground of ['card', 'muted'])
      expect(ratio(token('muted-foreground', theme), token(ground, theme))).toBeGreaterThanOrEqual(3);
  });
});
