# Amounts, units and portions

Every food amount in the app is set with one component, `AmountEditor`: two picker wheels (amount and unit) with a
field below them. A whole meal is scaled with `TotalAmount`. Which units a food offers (grams, pieces, household
measures, package servings, own portions) is decided in one shared function, `portionsFor`.

Paths are relative to `apps/web/src` unless they start with `packages/`.

## `AmountEditor` (`components/AmountEditor.tsx`)

- Used on the food page, in AI review rows, in `MealItemCard` of the meal and diary group editors
  (`features/meals/IngredientCard.tsx` on the frame `components/IngredientCard.tsx`).
- Two wheels (`components/Wheel.tsx`, scroll-snap, three rows): the amount as `role=slider` (prop `values`), the unit
  as `listbox`. Below them the field and "= X g" for portions. No slider, no minus/plus buttons.
- Keyboard: the amount wheel steps with the arrow keys (Up increases), each a final step; on the unit wheel the arrows
  move and Enter, Space or leaving take it.
- The amount wheel runs on a raster (`wheelValues` in `lib/amounts.ts`: 5 g up to 1 000 g, half portions up to 10).
  The field takes any amount up to `MAX_AMOUNT`; an amount off the raster (137 g, 1,25 portions) gets its own row on
  the wheel and keeps it while the wheel turns (`extra` in the editor).
- `onChange` is live (turning), `onCommit` final (wheel stopped, typed, unit switched): drafts are written on commit.
- "Eigene Portion" is a button next to the label (food page). The food page logs on one day only.

### Wheel behaviour (`components/Wheel.tsx`)

- The wheel reports its stop through state and an effect, never straight from its timer (a stale closure once
  overwrote newer state).
- Only input turns the wheel: a scroll event counts as a turn after `pointerdown`/`touchstart`/`wheel` on it. Scrolls
  from outside (a new `index`, rows swapped, clamping) are set in a layout effect and their events ignored
  (`pending`).
- What the wheel shows is the value. A turn ends only when no finger lies on the wheel (`held`, touch events only,
  because iOS fires `pointercancel` once it scrolls), no scroll event came for `SETTLE_MS`, and the wheel sits on a
  row (at most 1 s of waiting for the snap). A finger that rests and turns on is the same turn (reporting the pause as
  the stop dropped everything after it).
- A scroll nobody turned that leaves the wheel on another row is undone after `SETTLE_MS`: the wheel follows the
  value, never the other way.
- The amount wheel is keyed by the kind of unit (`key={kind}`), so a unit switch builds it anew instead of swapping
  200 gram rows against 20 portion rows (that once logged the row the old position landed on: 2 portions became 20 g).

### Switching the unit

- An amount the person set by hand (`setBy`: wheel turned or typed, compared with the amount shown, so a change from
  outside makes it stale) keeps its number in the new unit ("2", then "EL", is 2 EL).
- Any other amount keeps its grams on the raster of the new unit (`convertToRaster`: 5 g steps, quarter portions);
  switching straight back after such a conversion restores the old amount exactly (`converted`).
- A typed amount above the maximum (`pending.typed`, also a kept number that ends up above it) is never converted:
  the field is empty in the new unit.

## `TotalAmount` (`components/TotalAmount.tsx`)

"Gesamtmenge" of the AI review, the meal editor, the diary group editor and logging a saved meal (`MealLogView`):
percentage, quick factors and a field in grams ("Gegessen gesamt"; in the meal editor "Menge gesamt"; for a recipe
"Gegessen (gekocht)"; 1 to 9 999 g against the sum of the reference grams, ml count as g) that sets any factor. No
slider. The component holds no draft: `onCommit` is for the page's write.

## Units offered for a food

`portionsFor` (shared `foods.ts`), in this order:

1. the person's own portions;
2. the food's own (OFF serving, custom food);
3. the pieces a BLS food is counted in (shared `portions.ts` `piecePortionsFor`: a curated table by name words and BLS
   group, "Stück (120 g)" for a banana, "Scheibe (45 g)" for bread, "Zehe (3 g)", "Portion (350 g)" for dishes of
   group Y; none for dried, powdered, juiced or canned forms, `PROCESSED`; only `source: 'bls'`);
4. the base units;
5. the household measures that fit (`householdPortionsFor`: name words first, then the BLS group letter, drinks by
   unit ml; no cup for toast).

- Labels carry the grams. `defaultPortion` picks the first before the base units (never a package or a household
  measure) for the food page and the search rows, else 100 g.
- OFF servings get their label from the serving text (`servingLabel`: "1 Riegel (45g)" becomes "Riegel (45 g)",
  English words translated, a bare weight stays "Portion (30 g)").
- Pass the food's `name`, `source` and `sourceId` when there is no full `Food`.
- Grams, the food's own and the person's portions are always offered, and `editorPortions` keeps the current portion
  of an older entry. Packages (`isPackagePortion`) sit at the end of the unit wheel, behind the household measures
  (`editorPortions`).
- AI review rows keep grams plus an optional `portion` that `aiMealItems` logs with its count.

### One portion per name

- A portion is its name and its weight (`samePortion`), compared as stored, never as shown. A food offers one portion
  per name (`ownPortions`): the latest the person gave it (`latestPortions`, also over doubles older versions
  stored), the person's before the food's. Adding a name again changes its weight (`saveUserPortion`, `putPortion`).
- What is logged keeps its portion: an entry or ingredient whose "Bonbon" had 100 g stays so when the food's
  "Bonbon" is 2,35 g by now. Both stand on the wheel, one behind the other; switching between them keeps the count.
- A new entry starts with the last used portion at its weight of today (`currentPortion`: food page, search rows).
- "Eigene Portion" writes `foodPortions`, for own foods too. While such a portion is chosen, the ⋯ of the food page
  and the entry has „„<Name>“ bearbeiten“ (`PortionDialog`, the red trash in its head with undo). The own food editor
  lists them together with the food's and takes them over on "Speichern" (`saveCustomFood`).
- Weights of foods and portions show with up to two decimals below 100 g (`fmtWeight`: "2,35 g", "7,05 g").

## Body weight entry

- `TapeMeasure` (`role=slider`): raster and visible range are personal settings (`settings.weightStepKg` 0,01 / 0,05
  / 0,1 and `weightRangeKg` ±0,5 / 1 / 2 / 5; null means 0,05 and ±0,5; Profil → "Gewichtseingabe";
  `WEIGHT_STEPS`/`WEIGHT_RANGES` in shared).
- The value sits on the raster also while dragging. Marks never crowd closer than 7 px (`MIN_MARK_PX`: 0,01 over
  ±0,5 kg draws marks every 0,05); labels per kg, and at the half kilograms when less than 1,5 kg is visible.
- Weights display with up to two decimals.
- The weight dialog shows the value as `Stat size="xl"`. A weight being edited keeps its day (a read-only
  `KeyValueRow`, no `DateField`) and is deleted by the red trash in the dialog head (`DialogHeader action`), at once
  with undo. The creatine dialog works the same way.
