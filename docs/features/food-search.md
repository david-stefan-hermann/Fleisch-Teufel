# Food search and barcodes

The food search finds foods from the German food database BLS (offline on the device), the person's own foods and
saved meals, and branded products from the server's own copy of Open Food Facts (OFF). The same search code runs on
the device, on the server and in the AI's `search_foods` tool. This document also covers the `/add` page and what
happens when a barcode is not found.

Paths are relative to `apps/web/src` unless they start with `apps/`, `packages/` or `docs/`. Plan:
[`../plans/2026-11-lebensmittelsuche.md`](../plans/2026-11-lebensmittelsuche.md).

## Matching (`packages/shared/src/search.ts`)

- Folded keys (`searchKey`: "kase" = "käse"), light stemming.
- Compound heads: "brot" finds "Vollkornbrot" as bread; in hyphenated names the last part is the head; words after
  "mit" count as ingredients.
- Typos in names and brands (`typoBudget`: one from 4 letters, two from 9). `typoDistance` also takes letters doubled
  or not ("barrila"). From `TYPO_START_MIN` (5) letters also the start of a longer word, and `suggestQuery` for
  "Meintest du"; `fuzzy` hits. Typos count only for a word that matches nothing properly, unless
  `search(…, { allTypos: true })` is called for a list already picked for the query.
- "&", "und", "u", "and" and "n" are the same (stop words). Synonyms for words BLS spells differently
  (`synonyms.ts`).
- Ranking: basic foods before dishes (BLS X/Y), dry products down, OFF products by `popularity` (scans).
- Ranking quality is pinned by `apps/api/test/search-quality.test.ts` (real BLS): add a line whenever a real query
  ranks badly.

## Branded products: the server's catalog

- Table `off_catalog` (server only, about 335 000 products sold in Germany, Austria and Switzerland, `pg_trgm` index
  on `search_key`), filled by `off/import.ts` from OFF's data export: streamed, upserts under a run number, older rows
  deleted only after a run that found at least 80 %.
- Runs weekly from `maintenance.ts` (in production by default; `OFF_IMPORT` on/off, `OFF_DUMP_URL`). By hand:
  `pnpm --filter @ft/api off:import [file or URL]`. `/api/info` has `offProducts` and `offImportedAt`.
- `FoodCatalog.searchOff` asks the catalog once it is imported (`searchCatalogHits`): SQL picks up to 300 candidates
  that contain every word; with fewer than `TYPO_BELOW` (5) it also asks for what each word may be a typo of
  (`CatalogWords.corrections` in `foods/typos.ts`, over the catalog's words kept in memory, same rule as the
  ranking); then the shared ranking runs together with the products in use, German ones first on equal points.
- Before the import, OFF's live search is used (`searchLive`: stop words removed via `queryTerms`, the three
  countries as filter, single words when the whole query finds too little).
- A catalog product somebody opens or scans is copied into `foods`. Brands are cleaned by `cleanBrand` ("xx:"
  prefixes, bare tags).
- The assistant's `search_foods` always includes the catalog.

## The search page `/add`

- `searchLocal` and `mergeOnline` (`foods/foodService.ts`): BLS, own and cached foods and saved meals form one list.
  The server's branded products are asked with the same text (from 2 characters, 150 ms; no status line while
  loading) and sorted into it when they arrive, but only below the rows that are on the screen at that moment
  (`keptRows`, counted by `rowsOnScreen` when the answer comes): what the person is about to tap never jumps away.
- Rows show the last logged amount, else a serving (never the whole package), and "N× eingetragen" at the start of
  the subline (`UsageSubtitle`; a saved meal too, before its ingredients: `mealUsage`, one per logging). A saved meal is
  recognised by its photo (named "Meal" for screen readers).
- The "+" of a tab row waits for the server when the food needs its full nutrients: the pressed one shows the spinner,
  the others are disabled until it is done (`run(fn, row.id)`, `test/food-quick-add.test.tsx`).
- Tabs "Häufig" / "Kürzlich" / "Eigene": typing (2 characters) searches everything and no tab is active. A tap on a
  tab keeps the text and searches only there (search param `scope`, `filterRecent`/`filterOwn`, no online search;
  the active tab carries a small X); a tap on that active tab searches everything again (`scope: 'all'`). Typing on
  "Eigene" filters right away.
- "Eigene" without text: the section "Meals (N)" (`SavedSection`, open state per device) with "Neues Meal" (not
  while adding to a meal, review or group), then the own foods under their heading with "Eigenes Lebensmittel
  anlegen". Own foods show "N× eingetragen" and the last amount with its kcal like every food row, and the swipe
  copies that amount. Foods and meals are ordered by name the German way (`compareByName`). The training search is
  built the same way.
- Pins (plan `../plans/2026-12-anpinnen-wischen-suche.md`, D12): "Häufig" shows every pinned food and saved
  meal first (also never logged ones), ordered by `comparePinned` (uses in 90 days, then the last logging, then
  the name), then the frequent foods without them (`frequentRows`). A pinned food keeps the "+" of the tab (its
  last amount, or `rowFoodAmount` when it was not logged in the period); a pinned meal shows its picture and "+"
  logs it at 1× as one group (into a target: its ingredients). "Eigene" puts the pinned own foods and pinned meals
  first in their sections (`pinnedFirst`); nothing else pinned joins. "Kürzlich" shows a food exactly when it
  would without a pin, at the same place: the pin gives no priority there and removes nothing, the row still shows
  `PinMark` before the name (`recentRows`). Row names are one line (`RowTitle`): a long food name runs on its first
  appearance instead of wrapping. Typed text shows the pinned matches first, above
  foods logged often, among themselves by match (`pinnedMatchesFirst` in `searchLocal` and `mergeOnline`, the twin
  of the training search); a pinned one that matches only through a typo leads only while nothing matches properly
  (else it gets `PIN_BOOST`), and a pinned product that arrives from the server stands first below the `keptRows`.
  Typed text filtered to a tab follows the tab (`filterTabRows`). A pinned catalog product not on the device yet shows the
  pin's name with the `Spinner` while `ensurePinnedFoods` fetches it, else `NO_VALUE`; pinning one from a row
  puts it into `foodCache`.
- The order uses the pins as the list was shown (`usePinSnapshot`, taken when the page opens or the tab, scope or
  debounced text changes); the pin mark and the gesture follow the live pins. A row pinned or unpinned stays where
  it is and moves the next time the list opens.
- Every row (typed results, online products, the tabs, "Eigene") copies with a right swipe and pins after a rest
  (`useRowSwipe`, `hooks/useRowSwipe.ts`: a food at the row's amount, a history row as last logged, a meal at 1×);
  there is no left swipe. The food page `/food/$foodId` (logging and editing an entry) pins with the item "Anpinnen" of
  its head's ⋯; an entry without food (an AI estimate) saves an own food first.
- A row of the history shows the food as it is now (name, brand, values; `withCurrentFood` in `db/currentFood.ts`,
  read once per list in `recentAndFrequent`) at the last logged amount; "+", the copy and the text filter of a tab
  take the same. The entries in the diary keep what was logged. A deleted own food stays in the history with the
  name it was logged with last. `test/current-food.test.tsx`.
- The tabs run on `onClick` alone (no `onValueChange`: Radix changes on mouse down, and the click after it would
  switch the filter twice).
- Without `into` the title is "Suchen" and the right end of the head is `HeaderMealPicker` (as on the camera page,
  `/photo`): it shows the diary meal of the URL (from "Essen eintragen" of a diary meal that meal) and a pick goes into the
  URL with `replace` (shown on every way in: the add sheet and "Mahlzeit hinzufügen" through `/photo`, a meal
  card's "Essen eintragen", `dm=new`, a meal id, an id of a deleted meal or another day, none; `test/log-target-twin.test.tsx`;
  it is absent only for the instant the device read takes), so every row (food page, "Meal eintragen", the scanner, "Eigenes Lebensmittel anlegen") and
  every "+" logs into it. The pages behind it (`/food`, "Meal eintragen") start with that meal in their own
  `HeaderMealPicker` (left of the ⋯); a pick there goes into their URL (`useMealPickInUrl`) and changes where this log
  lands. `/entry` and `/quick-add` show the entry's meal; a pick moves the entry there on "Änderungen übernehmen"
  (`placeMovedEntry`, as the diary's drag). Never a "Mahlzeit" field. With `into` the title is "Zutat hinzufügen"
  and there is no picker, on the pages behind it neither (no diary meal involved). Reached from the camera page (pushed; back returns to the
  camera); `test/log-target-twin.test.tsx`, `e2e/log-target.spec.ts`.
- With `into` a row of other ways to add stands under the head, above the results, as under the camera of `/photo`
  (equal columns, one below the other where the words do not fit; outline, `lg`, labelled): "Barcode scannen" (`/scan`, pushed, keeps `into`), then "Foto aufnehmen" (a sheet over the
  page, [`ai-analysis.md`](ai-analysis.md#ingredients-from-a-photo)): disabled offline, missing while the AI is off on
  the server and for "Selbst suchen" of a review row (that search replaces one food, a photo only adds). None without a
  target or for a shopping list (`test/add-scan-button.test.tsx`, `test/add-photo-button.test.tsx`).
- For a shopping list (`into=shopping:<id>`, only on `/add`) the title is "Eintrag hinzufügen": a tap puts the name on the
  list; no picker, no amounts, no "+", no swipe, no Meals, no way to another page ([`shopping.md`](shopping.md)).
- Search and online results hide the OFF twin of an own barcode (`ownBarcodes`, `shadowedByOwn` in
  `foods/foodService.ts`); the barcode lookup prefers own foods anyway.

## Scanning (`ScanPage`, `BarcodeScanSheet`)

- Both take the live camera or a picture (`BarcodeCamera`): the library button on the camera picture, without a camera
  (none, no permission) the "Aus Mediathek" tile.
- A picture is read on the device (`detectBarcodeInImage`, the same as on `/photo`): never uploaded or stored, works
  offline. Of several barcodes the first valid one the detector reports counts. The code goes the way of a scanned one;
  without a barcode the toast "Kein Barcode im Bild erkannt", and the camera scans on.
- The code field is only on `/scan`, not in the sheet.

## Barcode without a hit (`ScanPage`)

- Always the panel with the code (no jump, no toast).
- With the AI on: "Etikett fotografieren" (`/custom-food/new?barcode=&label=1`, label camera open), "Selbst anlegen",
  "Weiter scannen". Without the AI: "Produkt anlegen", "Weiter scannen".
- Offline, timeout (`TimeoutError`) and errors have their own panels with "Erneut versuchen" (offline also "Selbst
  anlegen").
- A label reading takes up to `MAX_LABEL_PHOTOS` (5, shared `schemas.ts`, the same limit in the API).
- An Open Food Facts food has the item "Werte korrigieren" in the ⋯ of its food page (not on an entry):
  `/custom-food/new?copy=<foodId>` prefills an own food with the same barcode.
