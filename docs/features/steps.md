# Steps from Apple Health and Health Connect

The phone sends the daily step counts to the server: on the iPhone an iOS shortcut posts the last seven days of
Apple Health, on Android the app HC Webhook posts from Health Connect. The server writes one training entry per day
(id `s:<date>`), which syncs to every device like any other record and can be credited to the calorie budget.

Paths are relative to `apps/web/src` unless they start with `apps/`, `packages/` or `docs/`. Plan:
[`../plans/2026-11-schritte-apple-health.md`](../plans/2026-11-schritte-apple-health.md), mockup
[`../plans/2026-11-schritte-apple-health-mockup.html`](../plans/2026-11-schritte-apple-health-mockup.html) (v3).

## Import (server)

- An iOS shortcut sends the last 7 days of steps and walking distance (grouped by day, dates `yyyy-MM-dd`) with a
  personal token to `POST /api/steps/import` (`apps/api/src/routes/steps.ts`). Tokens: `apps/api/src/auth/apiToken.ts`,
  shared with the shopping lists ([`shopping-api.md`](shopping-api.md)); table `api_tokens` (server only, sha256 like
  sessions), kind `steps`, one per account. A session is refused there; the token is refused everywhere else.
- Parsing is pure and tolerant (`steps/parse.ts`: text or arrays, day-first dates, decimal commas, units;
  `steps/import.ts`: today and the six days before, `stepsRecord`).
- The server writes one `exerciseEntries` record per day, id `s:<date>` (`dayId.steps`, enforced by `requiredId` for
  `typeKey: 'steps'`), through `serverWrite` (`apps/api/src/sync/serverWrite.ts`):
  - new days only from `settings.stepsMinimum` (null means `DEFAULT_STEPS_MINIMUM`, 1 000);
  - existing days always updated, tombstones never revived;
  - typed kcal and notes kept (`isAutoTrainingKcal`); unchanged days not written.
- Values via shared `stepsValues` (distance at 4,8 km/h, else 100 steps a minute; MET 3,5).
- Every call with a valid token lands in `api_tokens.recent` (the last `STEPS_LOG_SIZE`: days, written, with
  distance, error, warnings), shown as "Letzte Abrufe".
- The import answers `warnings` (`stepsWarnings`: no distance at all, or a distance that does not fit the steps). A
  day whose entry would be invalid is left out with a warning, the others are written. A phone `now` more than a day
  off the server date is replaced by it. The server logs refused and too large calls.

## Android (Health Connect)

- The app HC Webhook (Play Store; Health Connect has no web API) posts to `POST /api/steps/health-connect` with the
  same personal token (`steps/healthConnect.ts` turns the sync into the lists of the import).
- Only rows that cover a day count (midnight to midnight, or midnight up to the sync): the oldest day of its 48 hour
  window is cut and would make a correct value smaller. Its test button (`test: true`) writes nothing.
- `StepsSettingsPage` shows address, `Bearer` value and setup on Android (`isAndroid`); there is no ↻ there.

## In the app

- `isStepsEntry` keeps steps out of suggestions, clipboard, "Wie gestern", the week strip dot and the report minutes.
- `settings.addStepsCalories` (null means on; switch under Mehr) credits them apart from trainings (`creditOf`,
  `creditedTrainingKcal`, `DaySummary.creditedKcal`, `dayBudget(r, exercise, steps)`). The expenditure estimate
  subtracts steps only while they are credited.
- Diary: `StepsRow` first in the training card (blue like the trainings, `--exercise`; swipe left deletes, no copy;
  `StepsRowBody` also in the day image): steps, distance and the kcal burned, no mark whether they count (the calorie
  card's row "Training" adds only what is credited).
- Page `/steps/$date` (`features/steps/StepsPage.tsx`): data, kcal via `TrainingKcal`; the trash deletes at once with
  undo; kcal changed elsewhere while it is open: `useStoredEntry` ([`navigation.md`](navigation.md)); changed kcal say "Schritte von 320 auf 300 kcal geändert" with undo (`notifyChanged`). `/exercise-entry` of a steps entry redirects there. Trash section "Schritte" (`trashedSteps`). Daily CSV
  columns "Schritte", "Distanz (m)" and, last, "Schritte kcal", which "Training kcal" does not contain.
- The status this device remembers (`useStepsStatus`) is null while the server never answered: unknown, never "nicht
  eingerichtet". Settings then show a `Skeleton`, or "Nur online verfügbar" when the request failed (asked again once
  online and when the app comes back to the foreground); the row on `/more` has no hint.
- "Zugang erstellen" asks the server first (`fetchStepsStatus`): an account has one access and a new one ends it. One made
  on another device leads to the question "Zugang ersetzen?"; without an answer nothing is created.
- Mehr → Schritte (`StepsSettingsPage`): the access is the building block `AccessSetup`, shared with Mehr → Blutzucker
  ([design system](../design-system/pages-and-heads.md)): the token shown once; replace and delete with a dialog; the
  shortcut's actions as numbered steps under "Einrichten". Only here: "Jetzt abrufen" (iPhone), "Letzte Abrufe" and
  "Eintragen ab" (saved when the field is left and when leaving the page,
  with "Eintragen ab geändert" and "Rückgängig"; follows the record while untouched).

## Fetching on the iPhone

- `lib/steps.ts` `runStepsShortcut`, only on an iPhone with a configured access; status cached in `kv`
  `steps.status`. Ways: the blue footprints in the training card header (pulsing while it waits), ↻ on the steps page
  (the `Spinner` takes its place while it waits), "Jetzt abrufen" in the settings (`Button busy` while it waits). The
  steps row has no button.
- It opens `shortcuts://run-shortcut?name=Fleisch-Teufel%20Schritte` and polls `GET /api/steps/status` every 2 s, up
  to 30 s after the app is visible again, until `lastUsedAt` is after the tap; then it syncs once. It returns
  `received` / `timeout` / `unavailable` (already running); `fetchSteps` toasts "Keine neuen Schritte empfangen" on a
  timeout.
