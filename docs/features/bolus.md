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
- `bolusAdvice` reads the whole diary meal (sums rounded to whole grams; no advice below `minCarbsG`, 10). Classes:
  pizza, fatty, protein, fast, slow, normal (the first match; fast and slow by BLS group and folded names, never by sugar).
  Lead at most `MAX_BOLUS_LEAD_MIN` (15), carbs always 100 %, never insulin units.

## In the diary (`features/diary/bolus`, `useBolusAdvice`)

- The syringe before ⋯ in the meal header opens the panel under the entries (also on `/diary-meal`); it reports
  `aria-expanded`. It is a sign (`data-head-indicator`) and stays visible beside the one ⋯ (`HeadMenu`), never an
  item of it.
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

## Current glucose value (`lib/glucose.ts`, `useLiveGlucose`)

- The heading "Zucker in mmol/l und Trend" over the glucose rows carries the latest reading at its right end
  (`GlucoseValue`: value in `--bolus`, trend arrow with its name for screen readers, "vor 2 Min."), only while its rows
  can be tapped (`BolusState.canConfirm`: a meal of today, no frozen bolus that still fits). Without a fresh reading the
  panel looks as if there were no sensor: no placeholder, no message, no toast.
- `useLiveGlucose(enabled)` asks `GET /api/glucose/latest` when the panel opens, every minute while the app is visible,
  when it comes back to the foreground and when the device is online again. A new question cancels the one before.
- A failed request keeps what is held; the age counts on (checked every second) and the value leaves after
  `GLUCOSE_STALE_MS`. 401 and 403 take it away at once.
- The age is measured by the server's clock (`db.clockOffset`), and the time since the answer by the longer one of wall
  clock and `performance.now()`: neither a clock set back nor a phone that slept makes a reading younger. A reading more
  than a minute in the future is not shown (the server takes at most 5 minutes).
- The reading lives in the hook only: never in Dexie, `localStorage`, the frozen bolus or a synced record.
- The value chooses and highlights no row, and `bolus.ts` does not read it.

## Access for Zukka (`features/glucose/GlucoseSettingsPage.tsx`, `/settings/glucose`)

- Mehr → "Blutzucker", only with `features.bolus` (another account gets no row, and `NotFoundPage` on the address). The twin
  of Mehr → Schritte (`StepsSettingsPage`): a change of one belongs into the other.
- Creating shows the password once with the address (the origin, without a path); it is never stored on the device. One made on
  another device leads to the question "Zugang ersetzen?"; without an answer of the server nothing is created. Replacing and
  deleting ask first.
- The device remembers only the status (`kv` `glucose.status`: configured, created, last used). The page asks anew when the app
  comes back to the foreground, the row on `/more` whenever it is shown.
- "Zuletzt empfangen" is the last call of the program, also its connection test: it does not prove that a reading came.

## Glucose readings (server)

The iPhone app Zukka (based on xDrip4iOS) uploads the CGM readings by the Nightscout API; the app reads the latest
one. Code: `apps/api/src/routes/nightscout.ts` (receiving), `routes/glucose.ts` (session), `glucose/readings.ts`
(parsing), shared `glucose.ts`.

- Only accounts in `BOLUS_ACCOUNTS`, checked on every request: removing an account ends its token at once.
- Session: `GET /api/glucose/latest` (`GlucoseLatest`), `GET /api/glucose/status`, `POST` and `DELETE /api/glucose/token`.
  The token is in the answer of the `POST` only; one per account, a new one ends the old.
- The server names the time of a reading; the app decides whether to show it (`GLUCOSE_STALE_MS`, 10 minutes).
- Token kind `glucose`: the program sends the hex SHA-1 of the token in `api-secret`, the server stores the SHA-256 of that.
  It opens `/api/v1` only, and nothing else opens `/api/v1`. The field "Token" in Zukka stays empty (it would be in the URL
  and so in proxy logs).
- `POST /api/v1/entries`: only `type: sgv`, 39 to 600 mg/dl, at most 5 minutes in the future. A bad entry is left out and
  never refuses the batch: the program would send the same batch again forever. The same time again replaces the value.
- `DELETE /api/v1/entries.json`: a time range or a list of times, answer `{ n }`. An unknown condition is a 400, never ignored.
- Treatments, device status and profile: always `[]`, nothing is stored. Never answer a treatment with an id: the program
  would then miss it in the next list and delete it on the phone.
- Table `glucose_readings`: health data, server only, not synced, in no export, kept 24 hours (`GLUCOSE_KEEP_MS`).
  Readings, their times and tokens never go into a log (`logGlucoseFailure`).

## Evaluation

`tools/bolus-report` evaluates the advice against the pump data (block 6 of the plan).
