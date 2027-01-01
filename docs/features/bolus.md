# Bolus advice for a diary meal

For accounts with type 1 diabetes the diary can show, per meal, how long before eating to give the insulin bolus
and whether to split it, based on fixed rules over the meal's carbs, fat and protein. The rules are versioned code,
never editable in the UI, and the app never names insulin units. The feature is invisible to every other account.

Paths are relative to `apps/web/src` unless they start with `packages/`, `tools/` or `docs/`. Plan:
[`../plans/2026-12-bolus-empfehlung.md`](../plans/2026-12-bolus-empfehlung.md) (its mockup is local only).

**Medical notes never go into git.** The research files (`docs/research/medizinisch/`, the whole folder, ignored by
`.gitignore`) and the bolus mockup (`docs/plans/2026-12-bolus-empfehlung-mockup.html`, listed in the local
`.git/info/exclude`) hold doctor's notes: never commit them, never quote them in tracked files.

## Who sees it

Only the accounts in the server env `BOLUS_ACCOUNTS`: `GET /api/auth/me` answers `features.bolus`, and `useFeatures()`
in `app/session.tsx` keeps the last answer in `ft.features` for offline starts. Without it nothing of the feature is
visible.

## Rules (shared `bolus.ts`)

- Fixed with a version (`BOLUS_RULES`, `currentBolusRules(date)`); a change is a new version, never an edit.
- Version 2 (from 2026-12-17, classes as v1) adds `glucose.lowBolusFromMmol` (the low row says when to bolus after
  eating first) and `lateBolus` (note rows for a forgotten bolus: all carbs, half, correction only). Versions 3 and 4
  (also from 2026-12-17) are spreads of v2 (`RULES_V2`): v3 fatty protein 40 g; v4 also fatty fat 30 g and
  `glucose.lowMmol` 4.3. Version 5 (from 2026-12-22): `protein` (above 40 g protein, at most 30 g fat) is a class of its
  own, direct and all at once; `fatty.proteinG` is null (fatty only by fat, `bolusKindLabel` then says "Fettig"); and
  `activity` adds the last note row (sport within 2 hours after the meal: bolus 25 % smaller). The studies behind that
  row looked at 45 to 60 minutes of moderate exercise; the row names no duration on purpose. Version 6 (also from
  2026-12-22, so 5 never applies to a day): `protein` gets 10 minutes of lead; `glucose.highFromMmol` 8.0 adds the row
  `high` (`highLeadMin` 15; fatty and pizza stay direct); sport within 2 hours 33 %. Version 7 (also from 2026-12-22,
  so 6 never applies to a day) is version 6 with a shorter forgotten bolus: `lateBolus` 15 and 40 minutes, an own stricter setting (versions 2 to 6 follow CUH with 30 and 60).
  Version 8 (from 2026-12-28) adds `vorwahl`, the rules of the suggested glucose row, and the low row names the look
  ahead ("unter 4,3 oder bald unter 3,9", "sofort essen, Bolus ab 5,6 oder steigend"). It also counts "Baguette" as fast,
  as the list always said: `searchKey` folds it to "bagutte", which the versions before never matched.
- The source of every value and text is [`../bolus-regeln.md`](../bolus-regeln.md) (how they get there:
  [`../bolus-regeln-workflow.md`](../bolus-regeln-workflow.md)). `apps/api/test/bolus-document.test.ts` compares its
  tables with the newest version key by key and fails when either side changes alone; `apps/web/test/bolus-ui.test.tsx`
  compares its texts with the panel.
- `bolusPreselect(readings, now, rules)` (`bolusPreselect.ts`) gives the row that fits the readings (`low`, `falling`,
  `high`, `steady`), or none with the reason: last reading too old, or trend unknown (then only `low` is possible). Pure,
  without memory. The trend is the regression line over the window of the rules, never the phone's arrow. Rules without
  `vorwahl` (up to version 7) suggest nothing.
- `bolusAdvice` reads the whole diary meal (sums rounded to whole grams; no advice below `minCarbsG`, 10). Classes:
  pizza, fatty, protein, fast, slow, normal (the first match; fast and slow by BLS group and folded names, never by sugar).
  Lead at most `MAX_BOLUS_LEAD_MIN` (15), carbs always 100 %, never insulin units.

## In the diary (`features/diary/bolus`, `useBolusAdvice`)

- The syringe before ⋯ in the meal header opens the panel under the entries (also on `/diary-meal`); it reports
  `aria-expanded`. It is a sign (`data-head-indicator`) and stays visible beside the one ⋯ (`HeadMenu`), never an
  item of it.
- Figures: Kohlenhydrate, Aufteilung and, while the rows can be tapped, Blutzucker.
- The panel has four glucose rows (`bolusGlucoseRows`), highest glucose first: `high` (only under rules with
  `glucose.highFromMmol`, else three rows), `steady`, `falling`, `low`. Each is a row with the round check that marks the meal's start at the first bite (today only, `confirmBolus` in
  `db/bolus.ts`). It freezes the advice with the tapped row (`bolus.glucose`, its lead via `bolusGlucoseLead`) into the
  synced `diaryMeals.bolus` and sets `eatenAt` to that moment with `timeEdited` (a meal without a record is written
  under its `dm:` id). `MealStamp marked` shows that time in `--bolus` (indigo) with a syringe pill.
- The note row on sport and the forgotten-bolus row "halbe KH" name their carbs of the meal as shown (frozen carbs
  for a frozen bolus) in whole grams, `Math.round(carbsG * (100 - reducePct) / 100)` ("33 % kleiner: 34 g KH") and
  `Math.round(carbsG / 2)` ("halbe KH: 25 g"), never insulin units (a no-break space joins number and unit); text from existing values, not rule values.
- The bolus row is not a diary entry: never dragged or copied; not in the day image, CSV or reports (the JSON backup
  carries the field). It shows `bolusShort` (the lead of the marked row) and "geändert" when `bolusChanged`. A swipe
  left or the panel's last row "Bolus entfernen" (`removeBolus`; the time stays) removes it, with undo.

## Current glucose value and suggested row (`lib/glucose.ts`, `useLiveGlucose`)

- The third figure "Blutzucker" (`GlucoseValue` in a `Stat`: value in `--bolus`, trend arrow with its name and the unit for
  screen readers, "vor 2 Min." below) stands only while the rows can be tapped (`BolusState.canConfirm`: a meal of today, no
  frozen bolus that still fits) and the rules have `vorwahl`. After the tap and on other days the panel has two figures.
- The row that fits is highlighted (`RowButton suggested`; its label ends with ", passt zum aktuellen Wert"). It is a
  suggestion: nothing is saved before a tap, any row can be tapped, and the suggested one is not stored.
- Without a row the line under the figures says why (`BOLUS_NO_ROW_TEXT`); without a value the figure is `NO_VALUE`. Until
  the first answer (or failure) it says nothing. The line always has its place, so the rows never move under the finger.
- The arrow never contradicts the row (`shownTrend`): the phone's arrow, but `↘` when the computed trend falls and the phone's
  does not, `→` when the phone's falls and the computed one does not, none without a computed trend.
- `useLiveGlucose(rules)` asks `GET /api/glucose/recent` when the panel opens, every minute while the app is visible,
  when it comes back to the foreground and when the device is online again. A new question cancels the one before.
- A failed request keeps what is held; value and row are computed anew every second and leave when the last reading is
  older than the rules allow. 401 and 403 take them away at once.
- Time is the server's clock (`db.clockOffset`), and the time since the answer the longer one of wall clock and
  `performance.now()`: neither a clock set back nor a phone that slept makes a reading younger. A reading more than a
  minute in the future is left out (the server takes at most 5 minutes).
- The readings live in memory only (this hook, the history of the desktop page): never in Dexie, `localStorage`, the
  frozen bolus or a synced record.

## Access for Zukka (`features/glucose/GlucoseSettingsPage.tsx`, `/settings/glucose`)

- Mehr → "Blutzucker", only with `features.bolus` (another account gets no row, and `NotFoundPage` on the address). The
  access is the building block `AccessSetup`, shared with Mehr → Schritte: what both do is changed there.
- Creating shows the password once with the address (the origin, without a path); it is never stored on the device. One made on
  another device leads to the question "Zugang ersetzen?"; without an answer of the server nothing is created. Replacing and
  deleting ask first.
- The device remembers only the status (`kv` `glucose.status`: configured, created, last used). The page asks anew when the app
  comes back to the foreground, the row on `/more` whenever it is shown.
- "Zuletzt empfangen" is the last call of the program, also its connection test: it does not prove that a reading came.

## Glucose readings (server)

The iPhone app Zukka (based on xDrip4iOS) uploads the CGM readings by the Nightscout API; the app reads the last
ones. Code: `apps/api/src/routes/nightscout.ts` (receiving), `routes/glucose.ts` (session), `glucose/readings.ts`
(parsing), shared `glucose.ts`.

- Only accounts in `BOLUS_ACCOUNTS`, checked on every request: removing an account ends its token at once.
- The range of the desktop page (`settings.glucoseLowMmol`, `glucoseHighMmol`, [`desktop.md`](desktop.md)) is for showing only:
  neither the rules nor the panel read it.
- Session: `GET /api/glucose/recent` (`GlucoseRecent`), `GET /api/glucose/status`, `POST` and `DELETE /api/glucose/token`.
  The token is in the answer of the `POST` only; one per account, a new one ends the old.
- `GET /api/glucose/history?from=&to=` (epoch ms, `to` excluded, at most `GLUCOSE_HISTORY_MAX_MS`, 370 days): all readings
  of the time, oldest first, times as differences (`GlucoseHistory`), with the time of the very first one. A year with a
  value every 5 minutes is about 105 000 readings, about 340 KB compressed. Above `GLUCOSE_HISTORY_MAX_READINGS` (a sensor
  with a value every minute) the lowest and the highest reading of each stretch of time stay. Only the desktop page
  "Blutzucker" asks for it ([`desktop.md`](desktop.md)).
- `DELETE /api/glucose/readings` deletes all readings of the account, also for an account that no longer has the feature.
  The access stays, so new ones arrive.
- `/recent` answers the readings of the last `GLUCOSE_RECENT_MS` (25 minutes: trend window plus maximum age, computed from
  the rules), oldest first; the app decides what they say.
- Token kind `glucose`: the program sends the hex SHA-1 of the token in `api-secret`, the server stores the SHA-256 of that.
  It opens `/api/v1` only, and nothing else opens `/api/v1`. The field "Token" in Zukka stays empty (it would be in the URL
  and so in proxy logs).
- `POST /api/v1/entries`: only `type: sgv`, 39 to 600 mg/dl, at most 5 minutes in the future. A bad entry is left out and
  never refuses the batch: the program would send the same batch again forever. The same time again replaces the value.
- `DELETE /api/v1/entries.json`: a time range or a list of times, answer `{ n }`. An unknown condition is a 400, never ignored.
- Treatments, device status and profile: always `[]`, nothing is stored. Never answer a treatment with an id: the program
  would then miss it in the next list and delete it on the phone.
- Table `glucose_readings`: health data, server only, not synced, kept for good (upload of any age from
  `GLUCOSE_OLDEST_AT` on). They end with "Alle Werte löschen" on the desktop page, a `DELETE` of the program or the
  account. Not in the JSON backup of the device, which holds only what the device has: the database snapshot covers them,
  and the desktop page writes the shown period as CSV. The bolus panel still sees `/recent` alone.
  Readings, their times and tokens never go into a log (`logGlucoseFailure`).

## Evaluation

`tools/bolus-report` evaluates the advice against the pump data (block 6 of the plan).
