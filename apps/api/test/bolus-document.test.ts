import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  BOLUS_ARROWS,
  BOLUS_NO_ROW_TEXT,
  BOLUS_RULES,
  bolusAdvice,
  bolusGlucoseRows,
  bolusSpeed,
  isBolusDrink,
  MAX_BOLUS_LEAD_MIN,
  N,
  type BolusGlucose,
  type BolusItem,
  type BolusKind,
} from '@ft/shared';

/**
 * `docs/bolus-regeln.md` leads, the newest version in `bolus.ts` follows: every key of its tables is compared with
 * the code, every value of the code must have a key, and the texts are the ones of the rows. A key this file does
 * not know fails too, so a new rule cannot be overlooked.
 */

const doc = readFileSync(join(import.meta.dirname, '../../../docs/bolus-regeln.md'), 'utf8');
const rules = BOLUS_RULES.at(-1)!;

type Line = Record<string, string>;
/** The table under the heading `## title`, one record per row by the column names. */
function table(title: string): Line[] {
  const start = doc.indexOf(`\n## ${title}\n`);
  if (start < 0) throw new Error(`no section "${title}"`);
  const section = doc.slice(start + 4).split('\n## ')[0]!;
  const lines = section.split('\n').filter((l) => l.startsWith('|'));
  const cells = (l: string) =>
    l
      .split('|')
      .slice(1, -1)
      .map((c) => c.trim());
  const head = cells(lines[0]!);
  return lines.slice(2).map((l) => Object.fromEntries(cells(l).map((c, i) => [head[i]!, c])));
}
const headLine = (name: string) => {
  const m = new RegExp(`^\\| ${name} +\\| (.+?) +\\|$`, 'm').exec(doc);
  if (!m) throw new Error(`no line "${name}"`);
  return m[1]!;
};

const VALUE_TABLES = [
  'Allgemein',
  'Klassen: Bedingungen',
  'Klassen: Vorlauf und Aufteilung',
  'Zeilen nach Glukose',
  'Hinweise',
  'Version 8: Zeile aus Wert und Trend vorwählen',
];
const values = new Map(
  VALUE_TABLES.flatMap(table).map((l) => [l['Schlüssel']!, { value: l.Wert!, unit: l.Einheit! }]),
);
const lists = new Map(
  table('Listen für Schnell, Langsam und Getränke').map((l) => [l['Schlüssel']!, l.Wert!]),
);

const num = (s: string) => {
  if (!/^\d+(,\d+)?$/.test(s)) throw new Error(`no number: ${s}`);
  return Number(s.replace(',', '.'));
};
const ROW: Record<string, BolusGlucose> = {
  Niedrig: 'low',
  Fallend: 'falling',
  Hoch: 'high',
  Gleich: 'steady',
};

/** Every path to a value in an object, functions of the document's dotted keys. */
function leaves(o: object, path = ''): [string, unknown][] {
  return Object.entries(o).flatMap(([k, v]): [string, unknown][] =>
    v && typeof v === 'object' && !Array.isArray(v) && !(v instanceof RegExp)
      ? leaves(v as object, `${path}${k}.`)
      : [[path + k, v]],
  );
}

/** Values the document writes as words or in another unit: what each word means in the code. */
const WORDS: Record<string, (value: string) => unknown> = {
  'fatty.proteinG': (v) => (v === 'nein' ? null : num(v)),
  speedShare: (v) => num(v) / 100,
  drinkShare: (v) => num(v) / 100,
  niedrig_nicht_fallend: (v) => v === 'ja',
  steigend_verlaengert: (v) => v !== 'nein',
  wechselsperre: (v) => v !== 'nein',
  bolus_gerade_gegeben: (v) => (v === 'keine' ? null : v),
  hoch_obergrenze: (v) => (v === 'keine' ? null : num(v)),
  kh_nach_erst_essen: (v) => v.replace(/^wie `(.+)`$/, '$1'),
  trend_unbekannt: (v) => v,
  grenzwerte: (v) => v,
  verzoegerte_klassen: (v) => v,
  vorrang: (v) => v.split(', ').map((w) => ROW[w]),
};
/** The unit each number of the suggested row is computed in; another unit in the document needs other code. */
const UNITS: Record<string, string> = {
  vorausschau_min: 'Min.',
  vorausschau_unter: 'mmol/l',
  fallend_ab: 'mmol/l in 30 Min.',
  trend_fenster_min: 'Min.',
  trend_mindestwerte: 'Werte',
  trend_mindestspanne_min: 'Min.',
  knick_ab: 'mg/dl pro Min.',
  hoechstalter_min: 'Min.',
  rundung: 'Nachkommastelle in mmol/l',
};

const item = (name: string, code: string | null, carbs: number, fat = 0, protein = 0): BolusItem => ({
  name,
  source: code ? 'bls' : 'quick',
  foodId: code && `bls:${code}`,
  nutrients: { [N.carbs]: carbs, [N.fat]: fat, [N.protein]: protein },
});

describe('docs/bolus-regeln.md and bolus.ts', () => {
  it('are the same version, valid from the same day', () => {
    expect(headLine('Version')).toBe(String(rules.version));
    expect(headLine('Gilt ab')).toBe(rules.validFrom);
    expect(headLine('Im Code')).toBe(`Version ${rules.version}, seit ${rules.validFrom}`);
  });

  /** Not a field of a version: a constant, or how the code works. */
  const elsewhere = ['MAX_BOLUS_LEAD_MIN', 'carbsPct'];
  const code = new Map(
    leaves({ ...rules, ...rules.vorwahl, vorwahl: {} }).filter(
      ([k, v]) => !['version', 'validFrom', 'sweetMaxFatPerCarb'].includes(k) && !(v instanceof RegExp),
    ),
  );

  it('have the same keys', () => {
    expect([...values.keys()].filter((k) => !elsewhere.includes(k)).sort()).toEqual([...code.keys()].sort());
  });

  it.each([...values].filter(([k]) => !elsewhere.includes(k)))('%s', (key, { value, unit }) => {
    expect((WORDS[key] ?? num)(value)).toEqual(code.get(key));
    if (UNITS[key]) expect(unit).toBe(UNITS[key]);
  });

  it('the constants and the whole carbs', () => {
    expect(num(values.get('MAX_BOLUS_LEAD_MIN')!.value)).toBe(MAX_BOLUS_LEAD_MIN);
    const share = num(values.get('carbsPct')!.value) / 100;
    expect(bolusAdvice([item('Gericht', null, 60)], rules)!.carbsG).toBe(60 * share);
  });

  it('checks the classes in the same order', () => {
    const order = /\(`order\.class`\): ([^.]+)\./.exec(doc)![1]!.replace(/\s+/g, ' ').split(', ');
    // Each meal fits its class and every later one that can apply beside it.
    const meals: [string, BolusKind, BolusItem][] = [
      ['Pizza-Typ', 'pizza', item('Toast', null, 50, 41, 41)],
      ['Fettig', 'fatty', item('Toast', null, 50, 41, 25)],
      ['Eiweißreich', 'protein', item('Toast', null, 50, 30, 41)],
      ['Schnell', 'fast', item('Toast', null, 50)],
      ['Langsam', 'slow', item('Vollkorn', null, 50)],
      ['Normal', 'normal', item('Gericht', null, 50)],
    ];
    expect(order).toEqual(meals.map((m) => m[0]));
    for (const [, kind, food] of meals) expect(bolusAdvice([food], rules)!.kind).toBe(kind);
  });
});

describe('lists for fast, slow and drinks', () => {
  const names = (key: string) =>
    lists
      .get(key)!
      .replace(/ \(.*\)$/, '')
      .split(', ');
  const speed = (name: string, foodCode: string | null = null, fat = 0) =>
    bolusSpeed(item(name, foodCode, 50, fat), rules);

  it('are all known here', () => {
    expect([...lists.keys()].sort()).toEqual(
      [
        'bls.fast',
        'bls.slow',
        'drink',
        'drinkNames',
        'fastNames',
        'fruitNotSlow',
        'order.food',
        'slowNames',
        'sweetMaxFatPerCarb',
      ].sort(),
    );
  });

  it('every name counts as written', () => {
    for (const n of names('drinkNames')) {
      expect(speed(n), n).toBe('fast');
      expect(isBolusDrink(item(n, null, 50), rules), n).toBe(true);
    }
    for (const n of names('slowNames')) expect(speed(n), n).toBe('slow');
    for (const n of names('fastNames')) expect(speed(n), n).toBe('fast');
    const except = /Reis \(außer (.+)\)$/.exec(lists.get('fastNames')!)![1]!.split(', ');
    for (const n of except) expect(speed(`Reis, ${n}`), n).not.toBe('fast');
    for (const n of names('fruitNotSlow')) expect(speed(n, 'F100000'), n).not.toBe('slow');
    expect(speed('Apfel', 'F100000')).toBe('slow');
  });

  it('every BLS group counts as written, and no other', () => {
    const groups = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
    const of = (want: string) => groups.filter((g) => speed('Irgendwas', `${g}100000`) === want);
    expect(of('fast')).toEqual([...names('bls.fast')].sort());
    expect(of('slow')).toEqual([...names('bls.slow')].sort());
  });

  it('the fat of sweets, what a drink is, and the order for one food', () => {
    const max = num(/^([\d,]+) g Fett je g KH$/.exec(lists.get('sweetMaxFatPerCarb')!)![1]!);
    expect(rules.sweetMaxFatPerCarb).toBe(max);
    expect(lists.get('drink')).toBe('Getränkename, BLS-Gruppe N oder in ml gemessen');
    expect(isBolusDrink(item('Irgendwas', 'N100000', 50), rules)).toBe(true);
    expect(isBolusDrink({ ...item('Irgendwas', null, 50), unit: 'ml' }, rules)).toBe(true);
    expect(isBolusDrink(item('Irgendwas', null, 50), rules)).toBe(false);
    expect(lists.get('order.food')).toBe('Getränkename, langsamer Name, schneller Name, BLS-Gruppe');
    expect(speed('Vollkorn Limo')).toBe('fast');
    expect(speed('Vollkorntoast')).toBe('slow');
    expect(speed('Toast', 'H100000')).toBe('fast');
  });
});

describe('texts in the app', () => {
  /** The lines that apply to the newest version ("8", "4", but not "4 bis 7"). */
  const lines = table('Texte in der App').filter((l) => !l['Ab Version']!.includes('bis'));
  const text = (r: { condition: string; arrows: keyof typeof BOLUS_ARROWS | null }) =>
    r.arrows ? `${r.condition} ${BOLUS_ARROWS[r.arrows]}` : r.condition;
  /** A text of the document as a pattern: "…" stands for a number of the meal. */
  const pattern = (s: string) =>
    new RegExp(
      `^${s
        .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
        .replace(/…/g, '\\d+')
        .replace(/ /g, '[ \\u00a0]')}$`,
    );
  const drink = { leadMin: 10, extendedMin: 60, drink: true, carbsG: 50 };

  it('every row says what the document says, in both directions', () => {
    const rows = bolusGlucoseRows({ ...rules.classes.normal, drink: false, carbsG: 50 }, rules);
    // The notes on a split bolus and a drink stand only there.
    const all = [
      ...rows,
      ...bolusGlucoseRows(drink, rules).filter((r) => !rows.some((x) => text(x) === text(r))),
    ];
    const said = lines.filter((l) => l.Bedingung !== 'statt einer Vorwahl');
    expect(all.map(text).sort()).toEqual(said.map((l) => l.Bedingung!).sort());
    for (const l of said) {
      const action = all.find((r) => text(r) === l.Bedingung)!.action;
      const example = /^Vorlauf der Klasse, etwa „(.+)“$/.exec(l.Aktion!)?.[1];
      expect(action).toMatch(pattern(example ?? l.Aktion!.replace(/ \(Fettig, Pizza-Typ: direkt\)$/, '')));
    }
  });

  it('fatty and pizza stay direct in the falling and the high row', () => {
    expect(lines.find((l) => l['Schlüssel'] === 'glucose.falling')!.Aktion).toContain(
      'Fettig, Pizza-Typ: direkt',
    );
    for (const kind of ['fatty', 'pizza'] as const) {
      const rows = bolusGlucoseRows({ ...rules.classes[kind], drink: false, carbsG: 50 }, rules);
      for (const r of rows.filter((x) => x.glucose && x.glucose !== 'low')) expect(r.action).toBe('direkt');
    }
  });

  it('what stands in place of a suggestion', () => {
    const said = lines.filter((l) => l.Bedingung === 'statt einer Vorwahl');
    expect(Object.fromEntries(said.map((l) => [l['Schlüssel'], l.Aktion]))).toEqual(BOLUS_NO_ROW_TEXT);
  });
});
