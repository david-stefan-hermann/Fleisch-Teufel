/**
 * Bolus advice for a whole diary meal (plan `docs/plans/2026-12-bolus-empfehlung.md`): how to give the
 * meal bolus, never how much insulin. The rules are fixed here and carry a version; a change is a new
 * entry in `BOLUS_RULES`, never an edit of an old one (frozen advice and the evaluation name the version).
 * Pure: no clock, no database, no Intl.
 */
import type { ISODate } from './dates.js';
import { N, type NutrientMap } from './nutrients.js';
import { BOLUS_GLUCOSE, BOLUS_KINDS, type DiaryMealBolus, type EntrySource } from './schemas.js';
import { searchKey } from './search.js';

export type BolusKind = (typeof BOLUS_KINDS)[number];
export type BolusGlucose = (typeof BOLUS_GLUCOSE)[number];

export interface BolusClassRule {
  /** Minutes between bolus and the first bite; never above `MAX_BOLUS_LEAD_MIN`. */
  leadMin: number;
  /** Share given at once (percent); the rest runs over `extendedMin`. */
  nowPct: number;
  /** 0 = nothing extended. */
  extendedMin: number;
}

export interface BolusRules {
  version: number;
  /** First day (the app's day) the version applies to. */
  validFrom: ISODate;
  /** Below this many grams of carbs in the meal there is no advice (Control-IQ catches small amounts). */
  minCarbsG: number;
  /** Pizza type: fat above `fatG` and protein above `proteinG` (both). */
  pizza: { fatG: number; proteinG: number };
  /** Fatty or protein rich: fat above `fatG` or protein above `proteinG` (null: protein does not count here). */
  fatty: { fatG: number; proteinG: number | null };
  /** Protein rich (from version 5): protein above `proteinG`, checked after pizza and fatty. */
  protein?: { proteinG: number };
  /** Fast or slow once more than this share of the meal's carbs comes from such foods. */
  speedShare: number;
  /** A drink meal once more than this share of the carbs comes from drinks. */
  drinkShare: number;
  /** Sweets (BLS S) count as fast only with at most this much fat per gram of carbs (chocolate, ice cream do not). */
  sweetMaxFatPerCarb: number;
  /** Folded names (`searchKey`) of sugary drinks: fast, and a drink. Checked first. */
  drinkNames: RegExp;
  /** Folded names of slow foods; checked before `fastNames` ("Vollkorntoast" is slow). */
  slowNames: RegExp;
  /** Folded names of fast foods. */
  fastNames: RegExp;
  /** BLS fruit (F) that is not slow: grapes, watermelon, dried fruit, juice. */
  fruitNotSlow: RegExp;
  classes: Record<BolusKind, BolusClassRule>;
  /**
   * Rows by glucose (mmol/l): below `lowMmol` eat first; up to `steadyFromMmol` or falling at most `cappedLeadMin`.
   * `lowBolusFromMmol` (from version 2): after eating first, bolus once rising or above this value.
   * `highFromMmol` (from version 6): above it and not falling a row of its own (`high`) with the lead `highLeadMin`;
   * without it there is no such row.
   */
  glucose: {
    lowMmol: number;
    steadyFromMmol: number;
    cappedLeadMin: number;
    lowBolusFromMmol?: number;
    highFromMmol?: number;
    highLeadMin?: number;
  };
  /**
   * Forgotten bolus (from version 2), minutes after the first bite: up to `allMaxMin` all carbs, up to
   * `halfMaxMin` half of them, later a correction only. Versions 2 to 6 follow CUH (Control-IQ+ supplement,
   * section 3.1: 30 and 60 min); version 7 is an own, stricter setting.
   */
  lateBolus?: { allMaxMin: number; halfMaxMin: number };
  /**
   * Sport within `withinMin` after the meal: bolus `reducePct` percent smaller (from version 5; Moser 2025).
   */
  activity?: { withinMin: number; reducePct: number };
  /** Which glucose row the app suggests (from version 8, `bolusPreselect`); without it none. */
  vorwahl?: BolusVorwahlRules;
}

/**
 * The rules of the suggested row, under the very keys of `docs/bolus-regeln.md` ("Version 8"), which explains each.
 * `null` and `false`: decided that there is no such rule. The fields typed as a literal describe what
 * `bolusPreselect` and `bolusGlucoseLead` do; a change of one needs code, not only another value.
 */
export interface BolusVorwahlRules {
  vorausschau_min: number;
  /** mmol/l. */
  vorausschau_unter: number;
  niedrig_nicht_fallend: true;
  /** mmol/l in 30 minutes. */
  fallend_ab: number;
  steigend_verlaengert: false;
  bolus_gerade_gegeben: null;
  kh_nach_erst_essen: 'lateBolus';
  trend_unbekannt: 'keine Vorwahl';
  hoch_obergrenze: null;
  trend_fenster_min: number;
  trend_mindestwerte: number;
  trend_mindestspanne_min: number;
  /** mg/dl per minute. */
  knick_ab: number;
  hoechstalter_min: number;
  /** Decimals in mmol/l. */
  rundung: 1;
  grenzwerte: 'fest';
  /** The first row that fits. */
  vorrang: readonly BolusGlucose[];
  verzoegerte_klassen: 'fest';
  wechselsperre: false;
}

/** The lead never goes above this, whatever the glucose (the user's rule: 20 min led to lows). */
export const MAX_BOLUS_LEAD_MIN = 15;

const RULES_V2: BolusRules = {
  // Version 2: classes unchanged. New: when to bolus after eating first, and what to do with a
  // forgotten bolus.
  version: 2,
  validFrom: '2026-12-17',
  minCarbsG: 10,
  pizza: { fatG: 40, proteinG: 25 },
  fatty: { fatG: 25, proteinG: 25 },
  speedShare: 0.5,
  drinkShare: 0.5,
  sweetMaxFatPerCarb: 0.1,
  drinkNames: /saft\b|nektar|limo|cola\b|eistee|energy|energie ?drink|schorle|softdrink/,
  slowNames:
    /vollkorn|korner|pumpernickel|porridge|hafer ?flocken grob|grobe hafer|\blinsen?|bohnen?\b|kichererbsen?/,
  fastNames:
    /weiss ?brot|weizenbrot|toast|weizenbrotchen|baguette|bagel|cornflakes|puffreis|reiswaffel|kartoffel ?puree|^reis\b(?!.*(basmati|unpoliert|vollkorn|natur))/,
  fruitNotSlow: /traube|wassermelone|getrocknet|trocken|rosine|saft|nektar|chips/,
  classes: {
    pizza: { leadMin: 0, nowPct: 70, extendedMin: 180 },
    fatty: { leadMin: 0, nowPct: 70, extendedMin: 120 },
    fast: { leadMin: 15, nowPct: 100, extendedMin: 0 },
    slow: { leadMin: 5, nowPct: 100, extendedMin: 0 },
    normal: { leadMin: 10, nowPct: 100, extendedMin: 0 },
    // Never reached before version 5 (no `protein` threshold).
    protein: { leadMin: 0, nowPct: 100, extendedMin: 0 },
  },
  glucose: { lowMmol: 3.9, steadyFromMmol: 5.6, cappedLeadMin: 5, lowBolusFromMmol: 5.6 },
  lateBolus: { allMaxMin: 30, halfMaxMin: 60 },
};

const RULES_V5: BolusRules = {
  // Version 5: protein rich meals (protein above 40 g, fat at most 30 g) get their own class, given at once
  // without lead (Phillip 2023: extended bolus of limited use under AID; no pre-bolus for high protein/fat
  // meals). Fatty only by fat. One note for sport after the meal (Moser 2025).
  ...RULES_V2,
  version: 5,
  validFrom: '2026-12-22',
  fatty: { fatG: 30, proteinG: null },
  protein: { proteinG: 40 },
  glucose: { ...RULES_V2.glucose, lowMmol: 4.3 },
  activity: { withinMin: 120, reducePct: 25 },
};

const RULES_V6: BolusRules = {
  // Version 6: protein rich meals get the normal lead; a row of its own for a high start (ÖDG 4.20, Scheiner
  // 2010); sport within two hours 33 % (Moser 2025).
  ...RULES_V5,
  version: 6,
  classes: { ...RULES_V5.classes, protein: { leadMin: 10, nowPct: 100, extendedMin: 0 } },
  glucose: { ...RULES_V5.glucose, highFromMmol: 8, highLeadMin: 15 },
  activity: { withinMin: 120, reducePct: 33 },
};

const RULES_V7: BolusRules = {
  // Version 7: forgotten bolus with shorter windows (all carbs up to 15 min, half up to 40 min), an own setting
  // stricter than the CUH source of versions 2 to 6 (30 and 60 min), so more cautious about lows.
  ...RULES_V6,
  version: 7,
  validFrom: '2026-12-22',
  lateBolus: { allMaxMin: 15, halfMaxMin: 40 },
};

export const BOLUS_RULES: readonly BolusRules[] = [
  {
    version: 1,
    validFrom: '2026-12-07',
    minCarbsG: 10,
    pizza: { fatG: 40, proteinG: 25 },
    fatty: { fatG: 25, proteinG: 25 },
    speedShare: 0.5,
    drinkShare: 0.5,
    sweetMaxFatPerCarb: 0.1,
    drinkNames: /saft\b|nektar|limo|cola\b|eistee|energy|energie ?drink|schorle|softdrink/,
    slowNames:
      /vollkorn|korner|pumpernickel|porridge|hafer ?flocken grob|grobe hafer|\blinsen?|bohnen?\b|kichererbsen?/,
    fastNames:
      /weiss ?brot|weizenbrot|toast|weizenbrotchen|baguette|bagel|cornflakes|puffreis|reiswaffel|kartoffel ?puree|^reis\b(?!.*(basmati|unpoliert|vollkorn|natur))/,
    fruitNotSlow: /traube|wassermelone|getrocknet|trocken|rosine|saft|nektar|chips/,
    classes: {
      pizza: { leadMin: 0, nowPct: 70, extendedMin: 180 },
      fatty: { leadMin: 0, nowPct: 70, extendedMin: 120 },
      fast: { leadMin: 15, nowPct: 100, extendedMin: 0 },
      slow: { leadMin: 5, nowPct: 100, extendedMin: 0 },
      normal: { leadMin: 10, nowPct: 100, extendedMin: 0 },
      protein: { leadMin: 0, nowPct: 100, extendedMin: 0 },
    },
    glucose: { lowMmol: 3.9, steadyFromMmol: 5.6, cappedLeadMin: 5 },
  },
  RULES_V2,
  // Version 3: the protein threshold of the fatty class rises from 25 g to 40 g (UCLH and other clinic
  // leaflets: more than 40 g protein); fat and the pizza class stay.
  { ...RULES_V2, version: 3, validFrom: '2026-12-17', fatty: { fatG: 25, proteinG: 40 } },
  // Version 4: fat threshold of the fatty class 30 g (UCLH; Aotearoa Control-IQ adult guide: ~30 g fat), and no
  // lead below 4.3 mmol/l (Aotearoa: "Do not pre-bolus if blood glucose is less than 4.3 mmol/L").
  {
    ...RULES_V2,
    version: 4,
    validFrom: '2026-12-17',
    fatty: { fatG: 30, proteinG: 40 },
    glucose: { ...RULES_V2.glucose, lowMmol: 4.3 },
  },
  RULES_V5,
  RULES_V6,
  RULES_V7,
  // Version 8 (`docs/bolus-regeln.md`): the app suggests the glucose row from the readings of the sensor, and the
  // low row also counts for a value that is about to fall below `vorausschau_unter`.
  {
    ...RULES_V7,
    version: 8,
    validFrom: '2026-12-28',
    // "Baguette" is on the document's list, but `searchKey` folds it to "bagutte", which versions 1 to 7 never match.
    fastNames: new RegExp(`${RULES_V7.fastNames.source}|bagutte`),
    vorwahl: {
      vorausschau_min: 20,
      vorausschau_unter: 3.9,
      niedrig_nicht_fallend: true,
      fallend_ab: 1.7,
      steigend_verlaengert: false,
      bolus_gerade_gegeben: null,
      kh_nach_erst_essen: 'lateBolus',
      trend_unbekannt: 'keine Vorwahl',
      hoch_obergrenze: null,
      trend_fenster_min: 15,
      trend_mindestwerte: 3,
      trend_mindestspanne_min: 9.5,
      knick_ab: 2,
      hoechstalter_min: 10,
      rundung: 1,
      grenzwerte: 'fest',
      vorrang: ['low', 'falling', 'high', 'steady'],
      verzoegerte_klassen: 'fest',
      wechselsperre: false,
    },
  },
];

/** The version that applies on `date` (the oldest for days before it). */
export function currentBolusRules(date: ISODate): BolusRules {
  let found = BOLUS_RULES[0]!;
  for (const r of BOLUS_RULES) if (r.validFrom <= date) found = r;
  return found;
}

export function bolusRulesVersion(version: number): BolusRules | null {
  return BOLUS_RULES.find((r) => r.version === version) ?? null;
}

/** One entry of the meal, as much as the advice needs. */
export interface BolusItem {
  name: string;
  source: EntrySource;
  /** `bls:<code>` gives the BLS group; other ids count by name only. */
  foodId: string | null;
  /** "250 ml", "Glas (200 ml)": a portion in ml marks a drink. */
  portionLabel?: string | null;
  /** The food's unit when known. */
  unit?: 'g' | 'ml' | null;
  /** Absolute nutrients of the entry. */
  nutrients: NutrientMap;
}

export type BolusSpeed = 'fast' | 'slow' | null;

export interface BolusAdvice {
  rules: number;
  kind: BolusKind;
  drink: boolean;
  carbsG: number;
  fatG: number;
  proteinG: number;
  leadMin: number;
  nowPct: number;
  extendedMin: number;
  /** What decided the class, as data for the panel. */
  trigger: BolusTrigger;
}

export type BolusTrigger =
  | { by: 'fatProtein'; fatG: number; proteinG: number }
  | { by: 'drink'; fatG: number }
  | { by: 'foods'; names: string[]; fatG: number };

function blsCode(foodId: string | null): string | null {
  return foodId?.startsWith('bls:') ? foodId.slice(4) : null;
}

const value = (m: NutrientMap, k: string) => m[k] ?? 0;

/** Whether an item's carbs count as a drink: a sugary drink name, BLS group N, or a food measured in ml. */
export function isBolusDrink(item: BolusItem, rules: BolusRules): boolean {
  if (value(item.nutrients, N.carbs) <= 0) return false;
  const code = blsCode(item.foodId);
  if (code?.startsWith('N')) return true;
  if (item.unit === 'ml' || /\bml\b/.test(item.portionLabel ?? '')) return true;
  return rules.drinkNames.test(searchKey(item.name));
}

/** Fast, slow or neither, by name and BLS group (never by the share of sugar: an apple is slow). */
export function bolusSpeed(item: BolusItem, rules: BolusRules): BolusSpeed {
  const key = searchKey(item.name);
  if (rules.drinkNames.test(key)) return 'fast';
  if (rules.slowNames.test(key)) return 'slow';
  if (rules.fastNames.test(key)) return 'fast';
  const code = blsCode(item.foodId);
  if (!code) return null;
  const carbs = value(item.nutrients, N.carbs);
  switch (code.charAt(0)) {
    case 'N':
      return carbs > 0 ? 'fast' : null;
    case 'S':
      return carbs > 0 && value(item.nutrients, N.fat) <= carbs * rules.sweetMaxFatPerCarb ? 'fast' : null;
    case 'H':
    case 'E':
    case 'M':
      return 'slow';
    case 'F':
      return rules.fruitNotSlow.test(key) ? null : 'slow';
    default:
      return null;
  }
}

/**
 * The advice for a whole meal, or null below the carb threshold. Sums are rounded to whole grams and
 * the classes compare the rounded sums, so the frozen values always reproduce their class.
 */
export function bolusAdvice(items: readonly BolusItem[], rules: BolusRules): BolusAdvice | null {
  let carbs = 0;
  let fat = 0;
  let protein = 0;
  let drinkCarbs = 0;
  const speedCarbs = { fast: 0, slow: 0 };
  const byFood = { fast: new Map<string, number>(), slow: new Map<string, number>() };
  for (const item of items) {
    const c = value(item.nutrients, N.carbs);
    carbs += c;
    fat += value(item.nutrients, N.fat);
    protein += value(item.nutrients, N.protein);
    if (isBolusDrink(item, rules)) drinkCarbs += c;
    const speed = bolusSpeed(item, rules);
    if (speed && c > 0) {
      speedCarbs[speed] += c;
      byFood[speed].set(item.name, (byFood[speed].get(item.name) ?? 0) + c);
    }
  }
  const carbsG = Math.round(carbs);
  const fatG = Math.round(fat);
  const proteinG = Math.round(protein);
  if (carbsG < rules.minCarbsG) return null;

  let kind: BolusKind;
  let trigger: BolusTrigger;
  const drink = drinkCarbs > carbs * rules.drinkShare;
  if (fatG > rules.pizza.fatG && proteinG > rules.pizza.proteinG) {
    kind = 'pizza';
    trigger = { by: 'fatProtein', fatG, proteinG };
  } else if (fatG > rules.fatty.fatG || (rules.fatty.proteinG !== null && proteinG > rules.fatty.proteinG)) {
    kind = 'fatty';
    trigger = { by: 'fatProtein', fatG, proteinG };
  } else if (rules.protein && proteinG > rules.protein.proteinG) {
    kind = 'protein';
    trigger = { by: 'fatProtein', fatG, proteinG };
  } else if (speedCarbs.fast > carbs * rules.speedShare) {
    kind = 'fast';
    trigger = drink ? { by: 'drink', fatG } : { by: 'foods', names: topNames(byFood.fast), fatG };
  } else if (speedCarbs.slow > carbs * rules.speedShare) {
    kind = 'slow';
    trigger = { by: 'foods', names: topNames(byFood.slow), fatG };
  } else {
    kind = 'normal';
    trigger = { by: 'fatProtein', fatG, proteinG };
  }
  const c = rules.classes[kind];
  return {
    rules: rules.version,
    kind,
    drink,
    carbsG,
    fatG,
    proteinG,
    leadMin: Math.min(c.leadMin, MAX_BOLUS_LEAD_MIN),
    nowPct: c.nowPct,
    extendedMin: c.extendedMin,
    trigger,
  };
}

/** The foods with the most carbs of a speed, at most two, most first. */
function topNames(carbsByName: Map<string, number>): string[] {
  return [...carbsByName.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 2)
    .map(([name]) => name);
}

/** What a frozen bolus keeps (`diaryMeals.bolus`); `bolusChanged` compares it with fresh advice. */
export type FrozenBolus = DiaryMealBolus;

/** The meal now gives other advice: carbs at least 1 g off, another class, or none at all. */
export function bolusChanged(
  frozen: Pick<FrozenBolus, 'carbsG' | 'kind'>,
  advice: BolusAdvice | null,
): boolean {
  if (!advice) return true;
  return Math.abs(advice.carbsG - frozen.carbsG) >= 1 || advice.kind !== frozen.kind;
}

/** The values to store when the person marks the meal's start at `now` with the glucose row `glucose`. */
export function freezeBolus(advice: BolusAdvice, now: number, glucose: BolusGlucose): FrozenBolus {
  return {
    rules: advice.rules,
    kind: advice.kind,
    drink: advice.drink,
    carbsG: advice.carbsG,
    fatG: advice.fatG,
    proteinG: advice.proteinG,
    leadMin: advice.leadMin,
    nowPct: advice.nowPct,
    extendedMin: advice.extendedMin,
    confirmedAt: now,
    glucose,
  };
}

// Texts. Whole numbers only, so no Intl is needed.

const BOLUS_KIND_LABEL: Record<BolusKind, string> = {
  pizza: 'Pizza-Typ',
  fatty: 'Fettig oder eiweißreich',
  fast: 'Schnell',
  slow: 'Langsam',
  normal: 'Normal',
  protein: 'Eiweißreich',
};

/** The class name under the rules the advice came from: where only fat makes a meal fatty, it says "Fettig". */
export function bolusKindLabel(b: Pick<FrozenBolus, 'kind' | 'rules'>): string {
  if (b.kind === 'fatty' && bolusRulesVersion(b.rules)?.fatty.proteinG === null) return 'Fettig';
  return BOLUS_KIND_LABEL[b.kind];
}

type BolusTiming = Pick<FrozenBolus, 'leadMin' | 'nowPct' | 'extendedMin'>;

/** "1 Std.", "1,5 Std.", "45 Min.". */
export function bolusDuration(min: number): string {
  if (min < 60) return `${min} Min.`;
  const h = Math.round((min / 60) * 10) / 10;
  return `${String(h).replace('.', ',')} Std.`;
}

/** "direkt" or "10 Min." */
export function bolusLead(leadMin: number): string {
  return leadMin === 0 ? 'direkt' : `${leadMin} Min.`;
}

/** "70 / 30" or "100 %". */
export function bolusSplit(b: BolusTiming): string {
  return b.extendedMin > 0 ? `${b.nowPct} / ${100 - b.nowPct}` : '100 %';
}

/** "30 % über 2 Std." or "sofort". */
export function bolusSplitDetail(b: BolusTiming): string {
  return b.extendedMin > 0 ? `${100 - b.nowPct} % über ${bolusDuration(b.extendedMin)}` : 'sofort';
}

/**
 * The lead of a glucose row for a class: null = eat first, then bolus; "falling" at most `cappedLeadMin`;
 * "steady" the class value; "high" `highLeadMin`, but the class value for an extended bolus (and under rules
 * without that row). Never above `MAX_BOLUS_LEAD_MIN`.
 */
export function bolusGlucoseLead(
  glucose: BolusGlucose,
  b: Pick<FrozenBolus, 'leadMin' | 'extendedMin'>,
  rules: BolusRules,
): number | null {
  const lead = Math.min(b.leadMin, MAX_BOLUS_LEAD_MIN);
  switch (glucose) {
    case 'low':
      return null;
    case 'falling':
      return Math.min(rules.glucose.cappedLeadMin, lead);
    case 'steady':
      return lead;
    case 'high':
      return b.extendedMin > 0 ? lead : Math.min(rules.glucose.highLeadMin ?? lead, MAX_BOLUS_LEAD_MIN);
  }
}

/**
 * "65 g KH · direkt vorher · 70/30 über 2 Std." / "40 g KH · 10 Min. vorher · sofort"; with a marked
 * glucose row its lead ("5 Min. vorher", "erst essen").
 */
export function bolusShort(
  b: BolusTiming & Pick<FrozenBolus, 'carbsG'> & Partial<Pick<FrozenBolus, 'glucose' | 'rules'>>,
): string {
  const rules = b.glucose ? (b.rules && bolusRulesVersion(b.rules)) || BOLUS_RULES[0]! : null;
  const lead = b.glucose && rules ? bolusGlucoseLead(b.glucose, b, rules) : b.leadMin;
  const when = lead === null ? 'erst essen' : `${bolusLead(lead)} vorher`;
  const split =
    b.extendedMin > 0 ? `${b.nowPct}/${100 - b.nowPct} über ${bolusDuration(b.extendedMin)}` : 'sofort';
  return `${b.carbsG} g KH · ${when} · ${split}`;
}

/** "Fett 36 g · Eiweiß 35 g", "Zuckergetränk · Fett 0 g", "Toastbrot, Konfitüre · Fett 3 g". */
export function bolusTriggerText(t: BolusTrigger): string {
  switch (t.by) {
    case 'fatProtein':
      return `Fett ${t.fatG} g · Eiweiß ${t.proteinG} g`;
    case 'drink':
      return `Zuckergetränk · Fett ${t.fatG} g`;
    case 'foods':
      return `${t.names.join(', ')} · Fett ${t.fatG} g`;
  }
}

/** Always one decimal: "5,6", "8,0". */
function mmol(v: number): string {
  return v.toFixed(1).replace('.', ',');
}

/** The trend arrows behind the condition of a row (`docs/bolus-regeln.md`, "Texte in der App"). */
export const BOLUS_ARROWS = { steady: '→↗', falling: '↘' } as const;

/** One row of the list by glucose and trend. */
export interface BolusGlucoseRow {
  /** The row's band, for the rows the meal's start can be marked with; null for notes below them. */
  glucose: BolusGlucose | null;
  condition: string;
  /** Trend arrows after the condition (`BOLUS_ARROWS`). */
  arrows: keyof typeof BOLUS_ARROWS | null;
  action: string;
}

/**
 * The rows by glucose (mmol/l) and trend for a class: the bands first, the highest glucose on top
 * (high from version 6, steady, falling, low; an order of display, not a rule value), then notes. Everything else is keyed by
 * `glucose`, never by the position.
 */
export function bolusGlucoseRows(
  b: Pick<FrozenBolus, 'leadMin' | 'extendedMin' | 'drink' | 'carbsG'>,
  rules: BolusRules,
): BolusGlucoseRow[] {
  const g = rules.glucose;
  const falling = bolusGlucoseLead('falling', b, rules);
  const soon = rules.vorwahl;
  const rows: BolusGlucoseRow[] = [];
  if (g.highFromMmol !== undefined)
    rows.push({
      glucose: 'high',
      condition: `über ${mmol(g.highFromMmol)} und`,
      arrows: 'steady',
      action: bolusLead(bolusGlucoseLead('high', b, rules)!),
    });
  rows.push(
    {
      glucose: 'steady',
      condition:
        g.highFromMmol === undefined
          ? `über ${mmol(g.steadyFromMmol)} und`
          : `${mmol(g.steadyFromMmol)} bis ${mmol(g.highFromMmol)} und`,
      arrows: 'steady',
      action: bolusLead(bolusGlucoseLead('steady', b, rules)!),
    },
    {
      glucose: 'falling',
      condition: `${mmol(g.lowMmol)} bis ${mmol(g.steadyFromMmol)} oder`,
      arrows: 'falling',
      action: falling === 0 ? 'direkt' : `höchstens ${falling} Min.`,
    },
    {
      glucose: 'low',
      condition: `unter ${mmol(g.lowMmol)}${soon ? ` oder bald unter ${mmol(soon.vorausschau_unter)}` : ''}`,
      arrows: null,
      action:
        g.lowBolusFromMmol === undefined
          ? 'erst essen, dann bolen'
          : soon
            ? `sofort essen, Bolus ab ${mmol(g.lowBolusFromMmol)} oder steigend`
            : `erst essen, bolen ab ${mmol(g.lowBolusFromMmol)} oder steigend`,
    },
  );
  if (b.extendedMin > 0)
    rows.push({
      glucose: null,
      condition: 'fällt während der Verzögerung',
      arrows: null,
      action: 'Verzögerung abbrechen',
    });
  if (b.drink)
    rows.push({
      glucose: null,
      condition: 'über längere Zeit getrunken',
      arrows: null,
      action: 'über die Trinkdauer verzögern',
    });
  const late = rules.lateBolus;
  if (late)
    rows.push(
      {
        glucose: null,
        condition: `vergessen, bis ${late.allMaxMin} Min.`,
        arrows: null,
        action: 'alle KH',
      },
      {
        glucose: null,
        condition: `vergessen, ${late.allMaxMin} bis ${late.halfMaxMin} Min.`,
        arrows: null,
        action: `halbe KH: ${Math.round(b.carbsG / 2)}\u00a0g`,
      },
      {
        glucose: null,
        condition: `vergessen, über ${late.halfMaxMin} Min.`,
        arrows: null,
        action: 'nur Korrektur',
      },
    );
  const sport = rules.activity;
  if (sport)
    rows.push({
      glucose: null,
      condition: `Sport bis ${bolusDuration(sport.withinMin)} danach`,
      arrows: null,
      action: `${sport.reducePct} % kleiner: ${Math.round((b.carbsG * (100 - sport.reducePct)) / 100)}\u00a0g KH`,
    });
  return rows;
}
