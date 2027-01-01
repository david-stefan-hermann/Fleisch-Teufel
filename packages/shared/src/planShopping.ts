/**
 * From planned dishes to lines of a shopping list: the same food is added up, written as a person writes it ("8 Bananen",
 * "1,2 kg Reis, gekocht"), put into a department and compared with what is on the list. Pure; names and departments come
 * from the name and the BLS code alone, so a food nothing is known of keeps its own name and has no department.
 */
import type { ISODate } from './dates.js';
import { QUICK_ENTRY_DEFAULT_NAMES } from './diary.js';
import { blsUnit } from './foods.js';
import { piecePortionsFor } from './portions.js';
import { MAX_SHOPPING_ORIGIN, type MealItem } from './schemas.js';

export const PLAN_SHOP_GROUPS = [
  'Obst und Gemüse',
  'Kühlregal',
  'Backwaren',
  'Vorrat',
  'Tiefkühlregal',
  'Getränke',
] as const;
export type PlanShopGroup = (typeof PLAN_SHOP_GROUPS)[number];

/** A planned dish: `items` are one portion of it. */
export interface PlannedDish {
  name: string;
  date: ISODate;
  portions: number;
  items: readonly MealItem[];
}

export interface PlanShoppingLine {
  /** The same for the same food, whatever is chosen: for the ticks of a dialog. */
  key: string;
  name: string;
  /** Null: no department is known. */
  group: string | null;
  /** Null: at least one amount has no weight (a quick entry). */
  grams: number | null;
  /** "8", "500 g", "3 Riegel"; null without a weight. */
  amount: string | null;
  /** The line of the list: "8 Bananen". */
  text: string;
  /** The dishes it is for, each with its days. */
  dishes: { name: string; days: ISODate[] }[];
  /** For `shoppingItems.origin`. */
  origin: string;
}

// ---------------------------------------------------------------- names

/** Fresh food by the first word of its BLS name: what it is called in the shop, one of it, and whether it is counted. */
const FRESH: Record<string, { many: string; one?: string; counted?: true }> = {
  apfel: { many: 'Äpfel', one: 'Apfel', counted: true },
  aprikose: { many: 'Aprikosen', one: 'Aprikose', counted: true },
  aubergine: { many: 'Auberginen', one: 'Aubergine', counted: true },
  avocado: { many: 'Avocados', one: 'Avocado', counted: true },
  banane: { many: 'Bananen', one: 'Banane', counted: true },
  birne: { many: 'Birnen', one: 'Birne', counted: true },
  brombeere: { many: 'Brombeeren' },
  champignon: { many: 'Champignons' },
  clementine: { many: 'Clementinen', one: 'Clementine', counted: true },
  erdbeere: { many: 'Erdbeeren' },
  gemüsepaprika: { many: 'Paprika', one: 'Paprika', counted: true },
  gurke: { many: 'Gurken', one: 'Gurke', counted: true },
  heidelbeere: { many: 'Heidelbeeren' },
  himbeere: { many: 'Himbeeren' },
  hühnerei: { many: 'Eier', one: 'Ei', counted: true },
  johannisbeere: { many: 'Johannisbeeren' },
  karotte: { many: 'Karotten' },
  kartoffel: { many: 'Kartoffeln' },
  kiwi: { many: 'Kiwis', one: 'Kiwi', counted: true },
  kohlrabi: { many: 'Kohlrabi', one: 'Kohlrabi', counted: true },
  mandarine: { many: 'Mandarinen', one: 'Mandarine', counted: true },
  möhre: { many: 'Möhren' },
  nektarine: { many: 'Nektarinen', one: 'Nektarine', counted: true },
  orange: { many: 'Orangen', one: 'Orange', counted: true },
  paprika: { many: 'Paprika', one: 'Paprika', counted: true },
  pfirsich: { many: 'Pfirsiche', one: 'Pfirsich', counted: true },
  pflaume: { many: 'Pflaumen', one: 'Pflaume', counted: true },
  sauerkirsche: { many: 'Sauerkirschen' },
  speisezwiebel: { many: 'Zwiebeln', one: 'Zwiebel', counted: true },
  süßkartoffel: { many: 'Süßkartoffeln' },
  süßkirsche: { many: 'Süßkirschen' },
  tomate: { many: 'Tomaten', one: 'Tomate', counted: true },
  weintraube: { many: 'Weintrauben' },
  zucchini: { many: 'Zucchini', one: 'Zucchini', counted: true },
  zwiebel: { many: 'Zwiebeln', one: 'Zwiebel', counted: true },
};
const PART_OF_EGG = /^hühnerei (eigelb|eiklar)\b/i;
/** "Hafer Flocken" is one word everywhere else. */
const MILLED = /^(Hafer|Dinkel|Weizen|Roggen|Gersten?|Reis|Mais) (Flocken|Mehl|Grieß|Kleie|Schrot|Stärke)\b/;

const blsCode = (item: Pick<MealItem, 'foodId'>) =>
  item.foodId?.startsWith('bls:') ? item.foodId.slice(4) : null;

/** What stays of a BLS name in a shop: without the raw state, what is in brackets and the fat in dry matter. */
function plainBlsName(name: string): string {
  const kept = name
    .replace(/\s*\([^)]*\)/g, '')
    .split(/,\s+/)
    .map((part) =>
      part
        .replace(/(^|\s)(roh|frisch|pasteurisiert)(?=\s|$)/g, '')
        .replace(/\s*(mind\. |< |höchstens )?\d+([.,]\d+)?\s*% Fett i\. Tr\./, '')
        .trim(),
    )
    .filter((part, i) => i === 0 || (part !== '' && part !== 'Frischkäse'));
  return kept.join(', ').replace(MILLED, (_, grain: string, part: string) => grain + part.toLowerCase());
}

/** The name in the shop, of one and of several. */
function shopName(item: Pick<MealItem, 'foodId' | 'name'>): { many: string; one: string; counted: boolean } {
  const name = item.name.trim();
  if (blsCode(item) === null) return { many: name, one: name, counted: false };
  const plain = plainBlsName(name) || name;
  const part = PART_OF_EGG.exec(plain)?.[1];
  if (part) return { many: part, one: part, counted: false };
  // Only the bare food: "Tomate, geschält, Konserve" keeps its own words.
  const fresh = Object.hasOwn(FRESH, plain.toLowerCase()) ? FRESH[plain.toLowerCase()] : undefined;
  return fresh
    ? { many: fresh.many, one: fresh.one ?? fresh.many, counted: !!fresh.counted }
    : { many: plain, one: plain, counted: false };
}

// ---------------------------------------------------------------- departments

const KEEPS = /konserve|getrocknet|pulver|instant|trockenprodukt|chips|stärke|mark\b|püree|passiert/;
const CHILLED =
  /milch|joghurt|quark|skyr|käse|feta|mozzarella|parmesan|gouda|butter|margarine|sahne|schmand|tofu|tempeh|schinken|salami|wurst|würstchen|hähnchen|pute|hack|rind|schwein|lachs|forelle|garnele|\beier\b|\bei\b|eiklar|eiweiß flüssig|hummus/;
const SHELF_ANYWAY =
  /pulver|protein|riegel|erdnussbutter|kokosmilch|schokolade|nuss|konserve|dose|kondensmilch|keks|haltbar/;
const BAKED = /brot\b|brötchen|toast|semmel|baguette|brezel|croissant/;
const PRODUCE = new RegExp(
  `^(${Object.keys(FRESH)
    .filter((k) => k !== 'hühnerei')
    .join('|')}|brokkoli|broccoli|spinat|blattspinat|salat|eisbergsalat|zitrone|limette|mango|ananas|melone)`,
);
const DRINK = /saft\b|wasser\b|limonade|cola\b|bier\b|wein\b|schorle|kaffee|tee\b/;

/** Where the shop has it, by the BLS code and the words of the name; null: unknown. */
export function planShopGroup(item: Pick<MealItem, 'foodId' | 'name'>): PlanShopGroup | null {
  const name = item.name.toLowerCase();
  if (/tiefgefroren|tiefgekühlt|\btk\b/.test(name)) return 'Tiefkühlregal';
  switch (blsCode(item)?.charAt(0)) {
    case 'B':
    case 'D':
      return 'Backwaren';
    case 'E':
      return /^hühnerei|\bei\b/.test(name) && !KEEPS.test(name) ? 'Kühlregal' : 'Vorrat';
    case 'F':
    case 'G':
    case 'K':
      return KEEPS.test(name) ? 'Vorrat' : /saft|nektar/.test(name) ? 'Getränke' : 'Obst und Gemüse';
    case 'H':
      return /tofu|tempeh/.test(name) ? 'Kühlregal' : 'Vorrat';
    case 'M':
      return KEEPS.test(name) ? 'Vorrat' : 'Kühlregal';
    case 'N':
    case 'P':
      return 'Getränke';
    case 'Q':
      return /butter|margarine/.test(name) ? 'Kühlregal' : 'Vorrat';
    case 'C':
    case 'R':
    case 'S':
      return 'Vorrat';
    case 'T':
    case 'U':
    case 'V':
    case 'W':
      return /konserve/.test(name) ? 'Vorrat' : 'Kühlregal';
    default:
      if (SHELF_ANYWAY.test(name)) return 'Vorrat';
      if (PRODUCE.test(name) && !/salat (mit|nach)|suppe|eintopf|auflauf/.test(name))
        return KEEPS.test(name) ? 'Vorrat' : 'Obst und Gemüse';
      if (/suppe|eintopf|auflauf|gericht|pizza/.test(name)) return null;
      if (BAKED.test(name)) return 'Backwaren';
      if (CHILLED.test(name)) return 'Kühlregal';
      if (DRINK.test(name)) return 'Getränke';
      return null;
  }
}

// ---------------------------------------------------------------- amounts

const decimal = (n: number) => String(Math.round(n * 100) / 100).replace('.', ',');
/** Never less than needed: to 5 g, from a kilogram on to 50 g. */
function weightText(grams: number, unit: 'g' | 'ml'): string {
  const small = Math.max(5, Math.ceil(Math.round(grams * 100) / 100 / 5) * 5);
  if (small < 1000) return `${small} ${unit}`;
  return `${decimal(Math.ceil(small / 50) / 20)} ${unit === 'g' ? 'kg' : 'l'}`;
}

/** Portions a thing is bought in, as `portionLabel` names them. */
const BOUGHT_IN = /^(Stück|Riegel|Packung|Dose|Flasche|Beutel|Glas(?! \(\d[\d.,]* ?ml\)))\b/;
const MANY: Record<string, string> = {
  Packung: 'Packungen',
  Dose: 'Dosen',
  Flasche: 'Flaschen',
  Glas: 'Gläser',
};
/** A twentieth of a piece more is no reason to buy one more. */
const wholePieces = (n: number) => Math.max(1, Math.ceil(n - 0.05));

function amountOf(sum: Sum, unit: 'g' | 'ml'): { amount: string; name: string } {
  const { many, one, counted } = shopName(sum.item);
  const code = blsCode(sum.item);
  const piece = counted
    ? piecePortionsFor({ name: sum.item.name, source: 'bls', sourceId: code!, unit }).find((p) =>
        p.label.startsWith('Stück'),
      )
    : undefined;
  if (piece) {
    const n = wholePieces(sum.grams / piece.grams);
    return { amount: String(n), name: n === 1 ? one : many };
  }
  // Everywhere the same piece of a product: "3 Riegel".
  const label = sum.piece && BOUGHT_IN.exec(sum.piece.label)?.[1];
  if (label && sum.piece!.grams > 0) {
    const n = wholePieces(sum.grams / sum.piece!.grams);
    return { amount: `${n} ${n === 1 ? label : (MANY[label] ?? label)}`, name: many };
  }
  return { amount: weightText(sum.grams, unit), name: many };
}

// ---------------------------------------------------------------- adding up

interface Sum {
  item: MealItem;
  grams: number;
  /** A quick entry among them: how much it is nobody knows. */
  weightless: boolean;
  /** The portion all of them were counted in; null: different ones. */
  piece: { label: string; grams: number } | null;
  dishes: Map<string, Set<ISODate>>;
}

const foodKey = (item: Pick<MealItem, 'foodId' | 'name'>) =>
  item.foodId ?? `name:${item.name.trim().toLocaleLowerCase('de')}`;

const pieceOf = (i: MealItem) =>
  i.portionLabel && i.portionGrams ? { label: i.portionLabel, grams: i.portionGrams } : null;

/** The names of the dishes an entry is for, as many as fit. */
export function shoppingOrigin(names: readonly string[]): string {
  let out = '';
  for (const name of new Set(names)) {
    const next = out ? `${out}, ${name}` : name;
    if (next.length > MAX_SHOPPING_ORIGIN - 3) return out ? `${out} …` : name.slice(0, MAX_SHOPPING_ORIGIN);
    out = next;
  }
  return out;
}

/**
 * The ingredients of the dishes, one line per food, in the order of the departments and then by name. `units`: which foods
 * without a BLS code are drinks.
 */
export function planShoppingLines(
  dishes: readonly PlannedDish[],
  units: ReadonlyMap<string, 'g' | 'ml'> = new Map(),
): PlanShoppingLine[] {
  const sums = new Map<string, Sum>();
  for (const dish of dishes)
    for (const item of dish.items) {
      if (item.foodId === null && QUICK_ENTRY_DEFAULT_NAMES.includes(item.name)) continue;
      const key = foodKey(item);
      const piece = pieceOf(item);
      const sum = sums.get(key) ?? { item, grams: 0, weightless: false, piece, dishes: new Map() };
      sums.set(key, sum);
      if (item.grams === null) sum.weightless = true;
      sum.grams += (item.grams ?? 0) * dish.portions;
      if (sum.piece && (piece?.label !== sum.piece.label || piece.grams !== sum.piece.grams))
        sum.piece = null;
      sum.dishes.set(dish.name, (sum.dishes.get(dish.name) ?? new Set()).add(dish.date));
    }
  const lines = [...sums].map(([key, sum]): PlanShoppingLine => {
    const code = blsCode(sum.item);
    const unit = code ? blsUnit(code) : (units.get(sum.item.foodId ?? '') ?? 'g');
    const known = !sum.weightless && sum.grams > 0;
    const { amount, name } = known ? amountOf(sum, unit) : { amount: null, name: shopName(sum.item).many };
    return {
      key,
      name,
      group: planShopGroup(sum.item),
      grams: known ? sum.grams : null,
      amount,
      text: amount === null ? name : `${amount} ${name}`,
      dishes: [...sum.dishes].map(([dish, days]) => ({ name: dish, days: [...days].sort() })),
      origin: shoppingOrigin([...sum.dishes.keys()]),
    };
  });
  return lines.sort(
    (a, b) =>
      groupRank(a.group) - groupRank(b.group) ||
      a.name.localeCompare(b.name, 'de') ||
      (a.key < b.key ? -1 : 1),
  );
}

const groupRank = (group: string | null) => {
  const i = PLAN_SHOP_GROUPS.indexOf(group as PlanShopGroup);
  return i < 0 ? PLAN_SHOP_GROUPS.length : i;
};

/** Lines under their department, in the order of the lines; those without one come last. */
export function groupPlanLines<T extends { group: string | null }>(
  lines: readonly T[],
): { group: string | null; lines: T[] }[] {
  const by = new Map<string | null, T[]>();
  for (const line of lines) by.set(line.group, [...(by.get(line.group) ?? []), line]);
  return [...by]
    .map(([group, own]) => ({ group, lines: own }))
    .sort((a, b) => Number(a.group === null) - Number(b.group === null));
}

// ---------------------------------------------------------------- on the list already?

const UNIT_WORDS = new Set(
  'kg g gr gramm mg ml cl l liter stück stk packung packungen pck pkg päckchen dose dosen flasche flaschen beutel becher glas gläser bund riegel ca x bio'.split(
    ' ',
  ),
);
const stem = (word: string) => {
  const plain = word.replace(/ä/g, 'a').replace(/ö/g, 'o').replace(/ü/g, 'u').replace(/ß/g, 'ss');
  return plain.length >= 4 ? plain.replace(/(en|er|n|e)$/, '') : plain;
};

/** The words that name the thing: without amounts and units, singular and plural alike. */
export const shoppingWords = (text: string): string[] =>
  text
    .toLocaleLowerCase('de')
    .split(/[^\p{L}]+/u)
    .filter((w) => w && !UNIT_WORDS.has(w))
    .map(stem);

/** Words that say how a food is, not which one it is. */
const ADDITIONS = new Set(
  shoppingWords(
    'roh rohe gekocht gekochte poliert polierter frisch frische reif reife groß große klein kleine mittel mittelgroß tk tiefkühl tiefgekühlt gefroren regional',
  ),
);

/**
 * Whether two entries may be for the same food, whatever their amounts: the name of one is all in the other ("Reis" and
 * "500 g Reis, gekocht"), and with it the first word of `name`. Good enough for the group the food had.
 */
export function likeShoppingFood(name: string, text: string): boolean {
  const a = shoppingWords(name);
  const b = shoppingWords(text);
  if (a.length === 0 || !b.includes(a[0]!)) return false;
  return b.every((w) => a.includes(w)) || a.every((w) => b.includes(w));
}

/**
 * Whether they surely are: the words only one of them has all say how, never which ("Butter" is not "Butter Kekse").
 * In doubt they are not: the ingredient is then bought once more rather than missing.
 */
export function sameShoppingFood(name: string, text: string): boolean {
  if (!likeShoppingFood(name, text)) return false;
  const a = shoppingWords(name);
  const b = shoppingWords(text);
  return [...a.filter((w) => !b.includes(w)), ...b.filter((w) => !a.includes(w))].every((w) =>
    ADDITIONS.has(w),
  );
}
