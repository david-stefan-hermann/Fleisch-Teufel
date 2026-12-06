# Kreatin-Phasen: Wassergewicht aus Bedarf, Trend und Prognose herausrechnen (Umsetzungsplan)

Stand: 2026-12-06. **Umgesetzt** am 2026-12-06 (Statusblock am Ende), nicht gepusht. Mockup: `docs/plans/2026-12-kreatin-phasen-mockup.html` (v3). Der
Nutzer hat v1 am 2026-12-06 angenommen ("gefällt mir") und danach zweierlei verlangt. Erstens die Knöpfe im Fuß
des Dialogs und das Wasser einer Phase von Hand (Punkt 5 unten, seit v2). Zweitens, am selben Tag: jedes Element
des Features sieht aus und verhält sich wie das, was die App für dieselbe Aufgabe schon hat ("ähnliche
Funktionalität, gleiches Aussehen", sein Beispiel: "Berechneten Wert verwenden"). Das steht als verbindliche Regel
mit einer Tabelle der Vorbilder im Abschnitt "Oberfläche" und ist in v3 gezeichnet. v3 und die offenen Punkte A8
und A9 hat der Nutzer am 2026-12-06 angenommen. Der Plan ist für die
Umsetzung durch eine Opus-Sitzung geschrieben.

## Worum es geht

Die Karte "Bedarf aus deinen Daten" rechnet den Bedarf aus dem Gegessenen und dem Gewichtstrend der letzten 28
Tage (`estimateExpenditure`) und schlägt daraus ein Kalorienziel vor. Der Nutzer macht seit 2026-12-05 eine
Kreatin-Ladephase (rund 20 g am Tag, 7 Tage, danach 5 g am Tag). Das bindet Wasser im Muskel, erwartet werden
rund 1,2 kg mehr auf der Waage. Für die Rechnung sieht das aus wie 1,2 kg weniger abgenommen: der Bedarf käme
zu niedrig heraus, der Vorschlag würde das Ziel senken, obwohl sich am Fett nichts geändert hat.

Der Nutzer will dem Vorschlag der App vertrauen können. Vereinbart ist:

1. Eine Phase wird mit Startdatum eingetragen, auch rückwirkend. Standard 7 Tage plus 3 Tage Puffer, beides
   änderbar, synchronisiert.
2. Während Phase und Puffer und in der Woche danach gibt es **keinen neuen Vorschlag**. Die Karte zeigt den
   Bedarf vom Tag vor dem Beginn und sagt, ab wann es wieder einen Vorschlag gibt.
3. Danach rechnet die App wieder, und zwar so, dass der Sprung keine Rolle spielt: der Trend kommt aus den Tagen
   vor und nach der Phase, der Höhenunterschied dazwischen wird aus den Daten geschätzt und zählt nicht als
   Kalorien.
4. "Kreatin abgesetzt" läuft genauso in die andere Richtung.
5. Die kg-Zahl einer Phase (der herausgerechnete Sprung) lässt sich im Dialog von Hand setzen und wieder auf den
   berechneten Wert zurückstellen. Mit einer eigenen Zahl rechnen Bedarf, Trends und Prognose mit ihr statt mit
   der Schätzung.

Für den Nutzer heißt das mit seinen Daten: 5.12. bis 11.12. Ladephase, 12.12. bis 14.12. Puffer, 15.12. bis
21.12. sammelt die App Wiegungen auf dem neuen Niveau, ab 22.12. gibt es wieder einen Vorschlag (sobald er an dem
Tag gewogen hat und seit dem 15.12. sechs Wiegungstage beisammen sind).

### Eine Abweichung von dem, was im Gespräch gesagt wurde

Im Gespräch hieß es, das Essen der Phasentage zähle normal weiter. Der Plan nimmt die Tage von Phase und Puffer
**ganz** aus der Bedarfsrechnung, also Wiegungen und Essen. Grund: Wenn der Sprung frei geschätzt wird, tragen
die Phasentage zum Trend nichts bei. Ihr Essen in den Durchschnitt zu nehmen, ohne dass ihr Gewicht zählt, würde
den Bedarf verschieben, sobald man in der Phase anders isst als davor. Im Tagebuch, in den Berichten und im
Budget ändert sich an diesen Tagen nichts.

## Vor dem Start lesen

- `CLAUDE.md` (keine Erklärtexte im UI, keine Gedankenstriche, `useSubmitting`, `saveSettings`, Bedienelemente
  aus `components/tappable.tsx`, Diagramm-Regeln).
- `.claude/skills/offline-sync/SKILL.md` und `docs/sync.md` (ein neues Feld in `settings`).
- Das Mockup `docs/plans/2026-12-kreatin-phasen-mockup.html` im Browser, hell und dunkel, alle Szenen in
  Abschnitt 4. Unter jedem Bild steht, welchem Element der App es folgt ("Wie: ...").
- Die Vorbilder der Oberfläche (Tabelle im Abschnitt "Oberfläche"), jeweils die ganze Komponente:
  `features/exercise/TrainingFields.tsx` (`TrainingKcal`), `features/exercise/TrainingRow.tsx`,
  `features/meals/MealsPage.tsx`, `features/diary/MealTimeDialog.tsx`, `features/more/ProfilePage.tsx`,
  `components/tappable.tsx`, `components/Page.tsx`, `components/NumberField.tsx`, `components/SwipeToDelete.tsx`;
  dazu der Plan `docs/plans/2026-11-bedienelemente.md` und die Lint-Regel `no-restricted-syntax` in
  `eslint.config.js`.
- Code: `packages/shared/src/expenditure.ts`, `forecast.ts` (`linearTrend`), `reports.ts` (`weightTrend`,
  `periodStats`), `weightModel.ts` (ganz), `schemas.ts` (`settingsSchema`);
  `apps/web/src/hooks/useExpenditure.ts`, `hooks/useWeightModel.ts`, `features/progress/ExpenditureCard.tsx`,
  `ProgressPage.tsx` (Kennzahlen, `WeightDialog` als Muster für den Dialog), `ForecastChart.tsx`,
  `forecastChart.ts`, `components/Chart.tsx`, `features/more/MorePage.tsx`, `DayStartPage.tsx` (Muster für eine
  Einstellungsseite mit Zeile unter Mehr), `features/diary/WeekReviewCard.tsx`, `features/reports/ReportsPage.tsx`,
  `db/settings.ts`.
- Tests als Muster: `packages/shared/test/expenditure.test.ts`, `weight-model.test.ts` (Helfer `rng`,
  `simulate`, `FIXED`), `forecast.test.ts`, `apps/api/test/sync.test.ts`.

## Was sich ändert

| Stelle                                              | Heute                             | Neu                                                                                                                           |
| --------------------------------------------------- | --------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Einstellungen                                       | kein Feld                         | `settings.waterPhases` (Liste, synchronisiert)                                                                                |
| Mehr                                                | keine Zeile                       | Zeile "Kreatin", Seite `/settings/creatine` mit Liste und Dialog                                                              |
| Bedarf aus eigenen Daten                            | 28 Kalendertage, eine Gerade      | 28 gewertete Tage, Trend je Abschnitt mit gemeinsamer Steigung, Sprung frei geschätzt                                         |
| Karte "Bedarf aus deinen Daten"                     | immer Schätzung und Vorschlag     | während Phase, Puffer und Einpendeln: Stand von vorher, kein Vorschlag, Zeile zur Phase                                       |
| Onboarding, "Neue Bedarfsrechnung", Tag abschließen | `useExpenditure`                  | bekommen über denselben Hook den gehaltenen Stand                                                                             |
| "Trend / Woche" (Fortschritt)                       | Gerade über 30 Tage               | gemeinsame Steigung ohne die Phase, Unterzeile sagt es                                                                        |
| "Trend" der Wochenkarte und der Berichte            | `weightTrend`                     | dieselbe bereinigte Steigung, kein Wert für einen Zeitraum ganz in der Phase                                                  |
| Gewichtsmodell (Prognose)                           | Sprung landet im gelernten Bedarf | erlaubter Sprung des Niveaus an den Phasentagen, Rückrechnung überspringt die Phase                                           |
| Sprung einer Phase                                  | gibt es nicht                     | aus den Wiegungen geschätzt, oder die Zahl aus dem Feld "Wasser" des Dialogs (`offsetKg`); die gilt dann in allen Zeilen oben |
| Gewichtsverlauf und Prognose-Diagramm               | nichts                            | graue Fläche über den nicht gewerteten Tagen, Eintrag "Kreatin-Phase" in der Legende                                          |

Unverändert bleiben: "Trend" (exponentiell geglättet), "Bis zum Ziel" und "30 Tage" auf der Fortschritt-Seite,
das 7-Tage-Mittel, BMI, Eiweißziel (2 g je kg: 1,2 kg Wasser wären 2 bis 3 g, und gerechnet wird es nur, wenn ein
Ziel gespeichert wird), Tagebuch, Budget, CSV.

## Daten

`packages/shared/src/schemas.ts`, in `settingsSchema` hinter `dayStartHour`:

```ts
export const WATER_PHASE_KINDS = ['creatine_load', 'creatine_stop'] as const;
export const MAX_WATER_PHASES = 20;
export const MAX_PHASE_OFFSET_KG = 5;
export const waterPhaseSchema = z.object({
  kind: z.enum(WATER_PHASE_KINDS),
  /** First day of the phase (loading: first day with the loading dose; stop: first day without creatine). */
  start: isoDateSchema,
  /** Days the water moves. */
  days: z.number().int().min(1).max(60),
  /** Days after that which are left out as well. */
  bufferDays: z.number().int().min(0).max(30),
  /** Water in kg set by hand (signed: loading up, stopping down); null = estimated from the weigh-ins. */
  offsetKg: z.number().min(-MAX_PHASE_OFFSET_KG).max(MAX_PHASE_OFFSET_KG).nullable().default(null),
});
// in settingsSchema:
waterPhases: z.array(waterPhaseSchema).max(MAX_WATER_PHASES).nullable().default(null),
```

- Kein eigenes `id`: der Schlüssel einer Phase ist ihr `start`. Die nicht gewerteten Spannen zweier Phasen dürfen
  sich nicht überschneiden (prüft der Dialog mit `phaseConflict`, nicht das Schema, damit ein Datensatz von einem
  anderen Gerät nie abgelehnt wird; die Rechnung nimmt bei Überschneidung die Vereinigung der Spannen).
- Die Liste wird nach `start` sortiert geschrieben, eine leere Liste als `null`.
- `offsetKg` hat eine Nachkommastelle und das Vorzeichen der Art (Ladephase 0 bis 5, Abgesetzt −5 bis 0; das
  setzt der Dialog, das Schema prüft nur den Bereich). `null` heißt: die App schätzt. Es gibt kein zweites Feld
  für den berechneten Wert: der wird bei jedem Lesen neu gerechnet, "zurück zum berechneten" ist `offsetKg: null`.
- Geschrieben wird nur mit `saveSettings(db, { waterPhases })`. `DEFAULT_SETTINGS` (`apps/web/src/db/settings.ts`)
  bekommt `waterPhases: null`.
- Server: `apps/api/src/db/schema.ts`, `userSettings`: `waterPhases: jsonb().$type<WaterPhase[]>()` (Muster
  `customMealNames`), dann `pnpm --filter @ft/api db:generate --name water-phases` (wird `0023_...`).
- `docs/sync.md`, Absatz "Neue Felder kommen immer mit Standardwert (`null`)": das Feld ergänzen.

Warum ein Feld in den Einstellungen und keine eigene Tabelle: höchstens eine Handvoll Einträge im Leben eines
Kontos, eine Spalte und eine Migration, keine neue Dexie-Version, im JSON-Backup von selbst dabei. Ältere
App-Versionen kennen das Feld nicht, behalten es aber: der Pull prüft mit `safeParse` und speichert dann den
Datensatz, wie er kam (`syncEngine.ts`, `t.put(data)`), `saveSettings` schreibt auf den gespeicherten Datensatz,
und `writeRecord` prüft nur, ohne unbekannte Felder zu entfernen (`write.ts`, `validate`; am 2026-12-06 im Code
nachgelesen, nicht mit einer alten App-Version ausprobiert). Wie bei jedem Feld der Einstellungen gilt LWW für den
ganzen Datensatz.

Namen: Im Code heißt es `waterPhases` (die Rechnung kennt nur "Spanne, in der sich Wasser verschiebt"), im UI
immer "Kreatin". Andere Arten von Phasen sind nicht Teil dieses Plans.

## Rechnung (shared)

### Neues Modul `packages/shared/src/waterPhases.ts`

Rein, ohne Zugriff auf Dexie, aus `index.ts` exportiert.

```ts
export type WaterPhase = z.infer<typeof waterPhaseSchema>;

/** Start values of the form and the jump the weight model allows (kg in total, spread over `days`). */
export const WATER_PHASE_DEFAULTS = {
  creatine_load: { days: 7, bufferDays: 3, jumpKg: 1.0, jumpSdKg: 0.7 },
  creatine_stop: { days: 28, bufferDays: 7, jumpKg: -1.0, jumpSdKg: 0.7 },
} as const;
/** Weigh-ins on the new level before the estimate runs again, and the days they must span. */
export const PHASE_SETTLE_WEIGH_INS = 6;
export const PHASE_SETTLE_SPAN_DAYS = 7;
/** What the weight model still allows around a jump set by hand (kg in total). */
export const FIXED_JUMP_SD_KG = 0.2;
```

| Funktion                                            | Ergebnis                                                                                                                                                                                                                                                                                                                                              |
| --------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `phaseSpan(p)`                                      | `{ from: p.start, lastDay: start + days − 1, to: start + days + bufferDays − 1 }`: `from` bis `to` wird nicht gewertet                                                                                                                                                                                                                                |
| `isBlocked(phases, date)`                           | liegt `date` in der Spanne irgendeiner Phase                                                                                                                                                                                                                                                                                                          |
| `phaseConflict(phases, candidate, replacingStart?)` | die Phase, deren Spanne sich mit der des Kandidaten überschneidet (die mit `replacingStart` zählt nicht), sonst `null`                                                                                                                                                                                                                                |
| `splitAtPhases(points, phases)`                     | `WeightPoint[][]`: nicht gewertete Wiegungen fallen weg, Abschnittsnummer einer Wiegung = Zahl der Phasen mit `start <= date`. Ohne Phasen genau ein Abschnitt                                                                                                                                                                                        |
| `phaseSettle(p, phases, weights, date)`             | `{ settled, weighIns, missing, earliest }`: gewertete Wiegungstage von `span.to + 1` bis `date` (höchstens bis zum Tag vor der nächsten Phase). `settled` ab 6 Wiegungstagen, deren erster und letzter mindestens 7 Tage auseinander liegen. `missing = max(0, 6 − weighIns)`. `earliest = max(erster Wiegungstag danach oder date, span.to + 1) + 7` |
| `phaseStage(p, phases, weights, date)`              | `'upcoming'` (vor `start`), `'running'` (bis `lastDay`), `'buffer'` (bis `span.to`), `'settling'` (danach, bis `settled`), `'done'`                                                                                                                                                                                                                   |
| `phaseOffsetKg(p, phases, weights, date)`           | der geschätzte Sprung in kg (eine Nachkommastelle): `segmentedTrend` über die gewerteten Wiegungen der 28 Tage vor `start` und der 28 Tage nach `span.to` (bis `date`), `offsets[1]`. `null` solange nicht `settled` oder mit weniger als 3 Wiegungen davor                                                                                           |
| `phaseJump(p, phases, weights, date)`               | `{ kg, computedKg, edited }`: `computedKg = phaseOffsetKg(...)`, `edited = p.offsetKg !== null`, `kg = p.offsetKg ?? computedKg`. Die eine Stelle, die sagt, welche Zahl gilt (Liste, Dialog, Karte)                                                                                                                                                  |
| `fixedJumps(phases)`                                | `(number \| null)[]` passend zu den Abschnitten von `splitAtPhases`: `[null, ...Phasen nach start sortiert → offsetKg]`                                                                                                                                                                                                                               |

`phaseOffsetKg` bleibt die freie Schätzung und sieht das `offsetKg` der Phase selbst nicht an: es ist der Wert
hinter "Berechneten Wert verwenden".

Für den Nutzer: `phaseSpan` = 5.12. bis 14.12., `earliest` = 22.12., wenn er am 15.12. wiegt.

### `segmentedTrend` in `forecast.ts`

Eine Gerade je Abschnitt mit **gemeinsamer Steigung** und freier Höhe je Abschnitt (Regression innerhalb der
Abschnitte):

```ts
export function segmentedTrend(
  segments: readonly (readonly WeightPoint[])[],
  /** fixed[k]: the jump between segment k − 1 and k when it is set by hand, else null or missing. */
  fixed?: readonly (number | null)[],
): {
  slopePerDay: number;
  slopeSePerDay: number;
  /** offsets[k]: jump between segment k − 1 and k in kg; null for k = 0 or when one of the two is empty. */
  offsets: (number | null)[];
} | null;
```

- x in Tagen ab dem frühesten Punkt aller Abschnitte. Je Abschnitt Mittelwerte `x̄`, `ȳ`.
- `slope = Σ_Abschnitte Σ (x − x̄)(y − ȳ) / Σ_Abschnitte Σ (x − x̄)²`. `null` mit weniger als 2 Punkten oder Nenner 0.
- `sse` = Summe der Quadrate von `(y − ȳ) − slope × (x − x̄)`. Freiheitsgrade `n − S − 1` (S = Abschnitte mit
  mindestens einem Punkt). `slopeSePerDay = sqrt(sse / df / Nenner)`, 0 bei `df <= 0`.
- `offsets[k] = (ȳ_k − ȳ_(k−1)) − slope × (x̄_k − x̄_(k−1))`.
- Mit einem Abschnitt ist das Ergebnis rechnerisch gleich `linearTrend` (Test mit `toBeCloseTo`; die letzte
  Stelle kann abweichen, weil anders summiert wird). Ein Abschnitt mit einem Punkt trägt nichts zur Steigung bei
  und kostet einen Freiheitsgrad.

Mit `fixed` (ein von Hand gesetzter Sprung wird nicht geschätzt, sondern abgezogen):

- Abschnitte, zwischen denen der Sprung fest ist, bilden eine **Gruppe** mit gemeinsamer Höhe: `g(0) = 0`,
  `g(k) = g(k − 1)`, wenn `fixed[k]` gesetzt ist, sonst `g(k − 1) + 1`.
- Verschiebung je Abschnitt: `s(k) = 0` am Anfang einer Gruppe, sonst `s(k − 1) + fixed[k]`. Gerechnet wird mit
  `y' = y − s(k)`.
- Danach dieselbe Rechnung wie oben, mit Gruppen statt Abschnitten: Mittelwerte je Gruppe, Freiheitsgrade
  `n − G − 1` (G = Gruppen mit mindestens einem Punkt).
- `offsets[k] = fixed[k]`, wo gesetzt; sonst `(ȳ'_B − ȳ'_A) − slope × (x̄_B − x̄_A) − s(k − 1)` mit A = Gruppe von
  `k − 1`, B = Gruppe von `k` (`null`, wenn eine der beiden leer ist).
- Sind alle Sprünge fest, ist das Ergebnis gleich `linearTrend` der verschobenen Punkte. Ohne `fixed` oder mit
  lauter `null` ändert sich nichts.

### Fenster und Halten: `expenditureWindow` in `expenditure.ts`

```ts
export interface ExpenditureHold {
  phase: WaterPhase;
  settle: PhaseSettle;
}
export function expenditureWindow(params: {
  date: ISODate;
  phases: readonly WaterPhase[];
  weights: readonly WeightPoint[];
  windowDays?: number; // EXPENDITURE_WINDOW_DAYS
}): { from: ISODate; to: ISODate; hold: ExpenditureHold | null };
```

Regel, von `to = date` aus:

1. Nimm die jüngste Phase mit `start <= to`. Gibt es keine: fertig.
2. Liegen nach ihrer Spanne bis `to` schon `windowDays` Tage, spielt sie keine Rolle mehr: fertig.
3. Ist sie `settled` (`phaseSettle` zum Tag `to`): fertig, das Fenster reicht über sie hinweg.
4. Sonst wird gehalten: `to = start − 1`, `hold` ist diese Phase (die erste, die hält, bleibt in `hold`), weiter
   bei 1 (eine ältere, nie eingependelte Phase hält dann noch weiter zurück).

`from`: von `to` rückwärts zählen, bis `windowDays` gewertete Tage beisammen sind. Das Fenster hat also immer 28
**gewertete** Tage, nicht gewertete verlängern es nach hinten. (Simuliert: am ersten Tag nach dem Halten streut
der Bedarf damit um rund ±90 kcal statt um ±210 kcal mit 28 Kalendertagen.)

Ein Halten endet auch ohne Wiegungen von selbst: nach 28 Tagen hinter der Spanne greift Regel 2, dann gelten die
gewöhnlichen Mindestmengen ("zu wenig Daten").

### `estimateExpenditure` mit Phasen

Neuer optionaler Parameter `phases?: readonly WaterPhase[]`. Ohne Phasen (oder ohne eine, die das Fenster
berührt) bleibt jedes Ergebnis genau wie heute: gibt es nur einen Abschnitt, rechnet die Funktion weiter mit
`linearTrend` und nimmt `segmentedTrend` erst ab zwei Abschnitten (dasselbe gilt für `weightTrend` und "Trend /
Woche"). Die bestehenden Tests laufen unverändert.

- `window = rows.filter(nicht gewertet raus).slice(-windowDays)`.
- Vollständige Tage wie bisher, Mindestzahl unverändert 14.
- Wiegungen: die gewerteten zwischen `from` und `to`, mindestens 6. Abschnitte mit `splitAtPhases`. Statt "erste
  und letzte 14 Tage auseinander" gilt: die Summe der Spannen der Abschnitte ist mindestens 14 Tage.
- Steigung und ihr Fehler aus `segmentedTrend(abschnitte, fixedJumps(phases))`. Plausibilitätsprüfungen
  unverändert auf dieser Steigung. Mit festen Sprüngen zählt für die 14 Tage die Summe der Spannen der
  **Gruppen** (eine Gruppe reicht über die Phase hinweg).
- Eine eigene Zahl verkürzt das Halten nicht (`expenditureWindow` sieht `offsetKg` nicht an): Phase, Puffer und
  Einpendeln bleiben, weil sich das Wasser in dieser Zeit noch bewegt. Sie wirkt ab dem Tag, an dem wieder
  gerechnet wird.
- Essen und Training: Durchschnitt über die gewerteten vollständigen Tage, Formel der Unsicherheit unverändert.
- `ExpenditureEstimate` bleibt in der Form gleich (`from` = erster gewerteter Tag, `to`, `weeklyTrendKg` die
  gemeinsame Steigung).

Der Aufrufer übergibt die Zeilen von `expenditureWindow().from` bis `.to`.

### Was die Simulation dazu sagt

In dieser Sitzung gerechnet und am 2026-12-06 noch einmal nachgerechnet (Monte Carlo, 4 000 Läufe je Zeile,
tägliche Wiegung, Waagenrauschen 0,3 kg, wahrer Bedarf 2 500 kcal, gegessen 1 750 ± 150 kcal, 1,2 kg Wasser, die
über die ersten 6 Tage der Phase dazukommen; Tag 1 ist der erste Tag der Ladephase). Das Skript lag nur im
Scratch-Verzeichnis und rechnet die Formeln nach, nicht den Code der App; die Zahlen sind Richtwerte für die
Tests, keine feste Erwartung.

| Rechnung                                        | Fehler des Bedarfs (Mittel ± Streuung)                                   |
| ----------------------------------------------- | ------------------------------------------------------------------------ |
| heute, Tag 7 (Ende der Ladewoche)               | −260 ± 55 kcal                                                           |
| heute, Tag 14 und Tag 18                        | −474 und −483 kcal                                                       |
| heute, Tag 21 und Tag 25                        | −438 und −306 kcal                                                       |
| heute, Tag 32                                   | −11 kcal (die Ladewoche ist fast aus dem Fenster)                        |
| neu, Tag 18 (erster Tag nach dem Halten)        | 1 ± 90 kcal (± 61 bei Rauschen 0,2 kg)                                   |
| neu, Tag 21 und Tag 25                          | 3 ± 102 und 0 ± 107 kcal (weniger Tage vor der Phase im Fenster)         |
| neu, Tag 32                                     | 2 ± 78 kcal                                                              |
| neu, Tag 39 (Phase aus dem Fenster gewandert)   | 1 ± 55 kcal, wie ohne Phase                                              |
| neu, ab Beginn der Phase 160 kcal mehr gegessen | Mittel +35 bis −31 kcal, der geschätzte Sprung liest dann 1,2 bis 1,5 kg |

Der geschätzte Sprung lag im Mittel bei 1,20 kg, Streuung ±0,3 bis ±0,4 kg.

Mit einem Sprung von Hand (am 2026-12-06 aus den Formeln gerechnet, nicht simuliert; dieselben Annahmen): Die
Steigung ändert sich je kg Sprung um `−Σ_danach (x − x̄) / Σ (x − x̄)²` über die gewerteten Tage des Fensters. Je
0,1 kg mehr Wasser sind das 26 kcal mehr Bedarf an Tag 18, 28 bis 29 kcal an Tag 21 und 25, 24 kcal an Tag 32 und
8 kcal an Tag 37. Die Spanne der Karte wird kleiner (rund ±45 kcal statt ±90 an Tag 18), weil ein Wert weniger
geschätzt wird; der Fehler der eigenen Zahl steckt nicht darin (A7).

### Trends: `weightTrend`, `weekSummary`, `periodStats`

- `weightTrend(weights, from, to, phases?)`: mit Phasen gewertete Wiegungen, `segmentedTrend(splitAtPhases(...))`
  mit `fixedJumps(phases)` als zweitem Argument, Ergebnis Steigung × Tage zwischen erster und letzter gewerteter Wiegung. `null` mit weniger als zwei gewerteten
  Wiegungen (zum Beispiel eine Woche ganz in der Phase). Ohne Phasen wie heute.
- `weekSummary(rows, weights, opts)` (liegt in `expenditure.ts`) und `PeriodOptions` bekommen `phases` und reichen
  es durch.
  `WeekReviewCard` und `ReportsPage` übergeben `settings.waterPhases ?? []`. Beide zeigen bei `null` schon
  `NO_VALUE`.
- `ProgressPage`, "Trend / Woche": `segmentedTrend(abschnitte, fixedJumps(phases))` × 7, die Abschnitte aus
  `splitAtPhases(Wiegungen der letzten 30 Tage, phases)`. Die Unterzeile heißt "30 Tage, ohne Kreatin-Phase", solange ein nicht gewerteter Tag in den 30 Tagen liegt,
  sonst wie heute "letzte 30 Tage".

### Gewichtsmodell (`weightModel.ts`)

`buildWeightModel` bekommt `phases?: readonly WaterPhase[]`; `useWeightModel` übergibt `settings.waterPhases`
an beide Modelle. Ohne Phasen ändert sich nichts.

Für jeden Tag `d` mit `start <= d <= start + days − 1` bekommt das Niveau beim Übergang von `d` auf `d + 1` einen
erlaubten Sprung: Mittelwert `jumpKg / days`, zusätzliche Varianz `jumpSdKg² / days` (Werte aus
`WATER_PHASE_DEFAULTS[kind]`). Drei Stellen, in dieser Sitzung als Prototyp gegen eine Kopie des Moduls
geprüft:

```ts
// 1. step(): after the predict of day i (both modes; wrap the present body)
const j = jumpOn(dates[i]!);
if (j) {
  x[0]! += j.kg;
  P[0]! += j.var;
}

// 2. forecastAt(): in the loop over k, after the predict, before push(k); by date, so future days work
const j = jumpOn(addDays(dates[i]!, k - 1));
if (j) {
  x[0]! += j.kg;
  P[0]! += j.var;
}

// 3. back-test: skip a pair whose forecast day lies before the end of a blocked span and whose weigh-in lies
//    on or after its start
if (crossesPhase(dates[i]!, dates[i + h]!)) continue; // a <= span.to && b >= span.from
```

Ergebnis des Prototyps (12 Zufallsreihen, 1,2 kg Wasser, Rauschen 0,3 kg): Der gelernte Bedarf liegt vom letzten
Tag der Phase bis vier Wochen danach im Mittel −7 bis +3 kcal neben dem wahren (Streuung rund ±20 kcal), ohne den
Sprung −138 bis −310 kcal. Mit einem wahren Sprung von 0,3 oder 2,0 kg bleibt das Mittel bei −15 bis +11 kcal
(Streuung bis ±46 kcal); die Variante "nur Varianz, Mittelwert 0" war gleich gut. Der Faktor des äußeren Bandes
bleibt bei 1,28 bis 1,33 statt bis 1,44 (bei 2,0 kg Wasser bis 1,52).

Hat die Phase ein `offsetKg`, nimmt `jumpOn` statt der Standardwerte Mittelwert `offsetKg / days` und Varianz
`FIXED_JUMP_SD_KG² / days`: das Modell folgt der eigenen Zahl und lässt den Wiegungen nur wenig Raum. Das gilt
für beide Modi und auch für Prognosen über eine künftige Phase. Diese Variante ist nicht als Prototyp gerechnet
(A7).

`jumpKg` 1,0 und `jumpSdKg` 0,7 sind eine Annahme für dieses Modell. Anhalt: "about 1 to 2 kg in the first week
of loading" (ISSN-Positionspapier 2007, PMC2048496), kurzfristig 0,5 bis 1,0 l Wasser (ISSN 2017, PMC5469049). Die
Karte "Bedarf aus deinen Daten" braucht die Werte nicht, dort wird der Sprung frei geschätzt.

## Oberfläche

Maßgeblich ist das Mockup (v3). Alle Texte unten stehen dort; nichts davon ist ein Erklärtext, es sind Zustände
und berechnete Werte. Daten mit `fmtDayMonthShort` ("5. Dez."), Zahlen mit `fmt1` (das Minus kommt von `Intl`).

### Regel: nichts Eigenes bauen (Nutzer, 2026-12-06)

Jedes Element dieses Features ist die Komponente, die die App für dieselbe Aufgabe schon hat, mit denselben
Klassen und demselben Verhalten. "So ähnlich" gilt nicht: wo es das Vorbild als Komponente gibt, wird sie
verwendet; wo es bisher nur an einer Stelle im Code steht und hier ein zweites Mal gebraucht wird, wird es
herausgezogen und von beiden Stellen benutzt (so beim Feld "Wasser"). Kein neues `className`-Gebilde für eine
Zeile, einen Aufklapper, einen Pfeil, einen Link, ein Badge, einen Kasten oder einen Knopf. Fehlt ein Vorbild
wirklich, wird das nicht still entschieden: im Statusblock notieren und dem Nutzer nennen.

| Element                                | Vorbild (Datei, Komponente)                                                     | Was genau übernommen wird                                                                                                                                          |
| -------------------------------------- | ------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Zeile unter Mehr                       | `Row` in `features/more/MorePage.tsx`                                           | unverändert: Icon, Titel, `hint` als Unterzeile, Pfeil                                                                                                             |
| Seite                                  | `Page` (`components/Page.tsx`) wie `MealsPage`                                  | Kopf mit Zurück und Titel, keine Icons im Kopf, kein `Section` um die Liste                                                                                        |
| Knopf "Neue Phase"                     | "Neues Meal" in `features/meals/MealsPage.tsx`                                  | `<Button variant="outline" className="mb-3 w-full"><Plus aria-hidden /> Neue Phase</Button>`                                                                       |
| leere Liste                            | `EmptyState` wie "Noch keine Meals"                                             | `icon={<Droplet />}`, `title="Noch keine Phasen"`, kein Knopf darin                                                                                                |
| Liste                                  | die `ul` in `MealsPage.tsx`                                                     | `-mx-4 divide-y divide-border/70`, je Zeile `SwipeToDelete contentClassName="bg-background"` mit Toast "Rückgängig"                                                |
| Zeile einer Phase                      | die Wiegungen in `ProgressPage.tsx` (ein `button` mit `rowClass` öffnet Dialog) | `cn(rowClass, 'w-full text-left')`; Titel `truncate font-medium`, Unterzeile `truncate text-xs text-muted-foreground`, Wert rechts `tabular font-semibold`         |
| Badge "geändert"                       | `features/exercise/TrainingRow.tsx`                                             | `<Badge variant="secondary" className="shrink-0 px-1.5 py-0 text-[11px] font-normal">` neben dem Titel, dasselbe Wort                                              |
| Dialog                                 | `WeightDialog` in `ProgressPage.tsx`                                            | `DialogContent`, `DialogHeader` mit `DialogTitle`, `DialogBody`, `DialogFooter`, nichts davon mit eigenen Klassen                                                  |
| Umschalter der Art                     | `ToggleGroup` in `features/diary/MealTimeDialog.tsx`                            | `type="single" variant="outline" className="w-full rounded-lg"`, Einträge `className="h-10 flex-1"`                                                                |
| Datum                                  | "Datum" im `WeightDialog`                                                       | `grid gap-1.5` mit `Label` und `Input type="date"`                                                                                                                 |
| Meldung unter dem Datum                | Fehlertext unter dem Namen in `features/foods/CustomFoodPage.tsx`               | `<p className="text-xs text-destructive">`                                                                                                                         |
| "Dauer", "Puffer danach"               | `NumberField` mit `label`, `unit`, `integer`, `hint`, `error`                   | der berechnete Tag steht in `hint` (wie "34 Jahre" unter dem Geburtsdatum in `ProfilePage`, dort als `text-xs text-muted-foreground`)                              |
| Feld "Wasser"                          | `TrainingKcal` in `features/exercise/TrainingFields.tsx`                        | dasselbe Element über eine gemeinsame Komponente (unten): Kasten, Feld, Markierung der eigenen Zahl, Link "Berechneten Wert verwenden (...)", graue Zeile darunter |
| Fuß des Dialogs                        | `DialogFooter` im `WeightDialog`                                                | Reihenfolge und Varianten der Knöpfe                                                                                                                               |
| Karte: Zeile "Neuer Vorschlag ..."     | "Dein Ziel (N kcal) passt dazu." in `ExpenditureCard.tsx`                       | dieselbe Stelle, `<p className="text-xs text-muted-foreground">`                                                                                                   |
| Karte: Zeile zur Phase                 | `FooterRow` am Fuß von `features/diary/WeekReviewCard.tsx`                      | `<FooterRow icon="right" className="border-t border-border/70 px-4" asChild>` mit `Link`, eine Zeile Text                                                          |
| Kennzahl "Trend / Woche"               | die Unterzeile in `ProgressPage.tsx`                                            | nur der Text der vorhandenen `dd` (`text-[11px] text-muted-foreground`) ändert sich                                                                                |
| Legende Gewichtsverlauf                | Legende von `components/Chart.tsx` (uPlot)                                      | ein weiterer Eintrag über eine Reihe `kind: 'legend'`, kein eigenes Legenden-Markup                                                                                |
| Legende Prognose                       | `LegendRow` und `Band` in `ForecastChart.tsx`                                   | eine weitere `LegendRow`, Muster wie `Band`                                                                                                                        |
| graue Fläche in den Diagrammen         | keines (am nächsten: die Bänder der Prognose)                                   | das eine neue Element des Features, ohne Text in der Zeichenfläche; die Legenden benennen es (A9)                                                                  |
| Speichern, Löschen, Toasts, Validieren | `useSubmitting`, `saveSettings`, `SwipeToDelete`, `toast` wie überall           | nichts Eigenes                                                                                                                                                     |

### Mehr und die Seite "Kreatin"

- `MorePage`: Zeile "Kreatin" (Icon `Droplet`) nach "Tagesbeginn", Ziel `/settings/creatine`. Unterzeile nur
  solange eine Phase wirkt, rein nach Datum: in der Phase "Ladephase bis 11. Dez." oder "Abgesetzt seit 2. März",
  danach bis `span.to + 7` "Vorschlag ab 22. Dez.", sonst keine.
- Route `creatine` in `app/router.tsx`, Seite `features/more/CreatinePage.tsx`, die reine Logik (Texte der
  Zustände, Unterzeile für Mehr, Prüfung des Formulars) in `features/more/creatine.ts` mit eigenem Test.
- Aufbau wie `MealsPage`: oben der Knopf "Neue Phase" (öffnet den Dialog mit Startwerten; bei
  `MAX_WATER_PHASES` Phasen `disabled`), darunter bei leerer Liste `EmptyState` (Icon `Droplet`, "Noch keine
  Phasen"), sonst die Liste. Kein "+" in der Kopfzeile.
- Liste, neueste zuerst, direkt auf dem Seitengrund. Jede Zeile ist ein `button` mit `rowClass`, der den Dialog
  zum Bearbeiten öffnet:
  - Titel "Ladephase" oder "Abgesetzt"; daneben das Badge "geändert", solange `phaseJump().edited`.
  - Unterzeile: die Tage der Phase, "5. Dez. bis 11. Dez." (`start` bis `lastDay`), dann nach " · " der Stand
    aus der Tabelle. Liegt `start` nicht im laufenden Jahr, stehen beide Daten mit `fmtDate` ("05.12.2025 bis
    11.12.2025", A8).
  - Rechts der Sprung mit Vorzeichen, sobald die Phase `done` ist und es einen Wert gibt (`phaseJump().kg`):
    "+1,2 kg", "−0,9 kg". Vorher steht rechts nichts.

  | `phaseStage` | Unterzeile nach den Daten                                                                                                      | rechts            |
  | ------------ | ------------------------------------------------------------------------------------------------------------------------------ | ----------------- |
  | `upcoming`   | nichts (die Daten sagen es)                                                                                                    | nichts            |
  | `running`    | "Tag 2 von 7"                                                                                                                  | nichts            |
  | `buffer`     | "Puffer bis 14. Dez."                                                                                                          | nichts            |
  | `settling`   | "Vorschlag ab 22. Dez." (`earliest`); ist der Tag erreicht: "noch 2 Wiegungen" oder "noch 1 Wiegung" (`weighInsNeeded`, unten) | nichts            |
  | `done`       | "3 Tage Puffer" ("1 Tag Puffer"; ohne Puffer nichts)                                                                           | "+1,2 kg" (s. o.) |

- `weighInsNeeded(settle)` in `creatine.ts`: `max(settle.missing, 1)`, gefragt nur in `settling` ab `earliest`.
  Der Fall "6 Wiegungstage beisammen, aber heute noch nicht gewogen" (jeden Morgen des 22.12. so) braucht noch
  genau die Wiegung von heute: `missing` ist dann 0, gezeigt wird 1.
- Nach links wischen löscht mit Toast "Rückgängig" (`SwipeToDelete`; Rückgängig fügt die Phase der dann aktuellen
  Liste wieder hinzu, statt die alte Liste zurückzuschreiben).

### Dialog "Kreatin-Phase"

Aufbau wie `WeightDialog`: `DialogTitle` "Kreatin-Phase", alles zwischen Kopf und Fuß in
`DialogBody className="grid gap-4"`.

- `ToggleGroup` "Ladephase | Abgesetzt" in der Form von `MealTimeDialog`. Ein Wechsel setzt Dauer und Puffer auf
  die Standardwerte der Art (7 und 3, 28 und 7), solange die Felder nicht von Hand geändert wurden.
- Datum: `Label` "Beginn" oder "Abgesetzt am" über `Input type="date"`, Startwert heute, Zukunft erlaubt.
  Überschneidung: darunter "Überschneidet sich mit der Phase vom 5. Dez." (`text-xs text-destructive`), der
  Hauptknopf ist aus.
- "Dauer" und "Puffer danach": zwei `NumberField` nebeneinander (`grid grid-cols-2 items-start gap-3`), Einheit
  "Tage", `integer`, 1 bis 60 und 0 bis 30 (außerhalb `error`, Hauptknopf aus). Der berechnete Tag steht als
  `hint` unter dem Feld und ändert sich beim Tippen: "bis 11. Dez." (`lastDay`) und "bis 14. Dez." (`span.to`;
  bei Puffer 0 kein `hint`). Es gibt keinen eigenen Kasten mit berechneten Zeilen.
- "Wasser": das Element von `TrainingKcal`, über die gemeinsame Komponente (nächster Abschnitt). Beschriftung
  "Wasser" für beide Arten, Einheit "kg", eine Nachkommastelle, Ton `neutral`.
  - Die Zahl im Feld hat **kein Vorzeichen**, 0 bis 5 (`MAX_PHASE_OFFSET_KG`), sonst Fehler "0 bis 5 kg." und der
    Hauptknopf ist aus. Die Richtung gibt die Art: `dir` = +1 für die Ladephase, −1 für "Abgesetzt". Gespeichert
    wird `offsetKg = dir × Zahl`, ohne eigene Zahl `null`. Beim Öffnen einer Phase mit `offsetKg` ist die eigene
    Zahl `Math.abs(offsetKg)`. Ein Wechsel der Art behält die eigene Zahl.
  - Der gezeigte berechnete Wert ist `dir × phaseJump().computedKg` für die Phase, wie sie im Formular steht,
    gewöhnlich also positiv. Laufen die Wiegungen gegen die Art (Ladephase, Gewicht fällt), ist er negativ und
    steht mit seinem Minus im Feld und im Link; eine getippte Zahl ist trotzdem immer positiv.
  - Graue Zeile unter dem Feld, solange nichts getippt ist (dort, wo beim Training die Formel steht):
    - es gibt einen berechneten Wert: "aus den Wiegungen vor dem 5. Dez. und nach dem 14. Dez." (`start` und
      `span.to`);
    - noch keiner: "wird ab 22. Dez. berechnet" (für eine neue Phase `span.to + 1 + 7`, sonst
      `phaseSettle().earliest`); ist der Tag erreicht: "wird nach 2 weiteren Wiegungen berechnet" oder "wird
      nach der nächsten Wiegung berechnet" (`weighInsNeeded`).
  - Mit eigener Zahl: das Feld ist markiert, darunter der Link "Berechneten Wert verwenden (1,2 kg)" (geschütztes
    Leerzeichen vor "kg"; ohne Klammer, solange nichts berechnet ist). Er nimmt die eigene Zahl zurück.
  - Die Übersetzung zwischen Formular und Datensatz (`dir`, eigene Zahl ↔ `offsetKg`, gültig oder nicht, Texte
    der grauen Zeile) liegt rein in `creatine.ts`. Zahlen mit Vorzeichen gibt es nur als Text (Zeile der Liste,
    Satz der Karte), nie im Feld.
- Fuß: der unveränderte `DialogFooter` wie im `WeightDialog` (`ProgressPage.tsx`). Kinder in dieser Reihenfolge:
  beim Bearbeiten "Löschen" (`variant="ghost"`, `className="text-destructive sm:mr-auto"`), "Abbrechen"
  (`outline`), dann der Hauptknopf "Eintragen" oder "Änderungen übernehmen". Auf dem Telefon stehen sie damit
  untereinander in voller Breite: Hauptknopf oben, "Abbrechen", "Löschen" ganz unten (so zeigt es das Mockup).
  Speichern über `useSubmitting().run` und `saveSettings`. Beim Bearbeiten ersetzt die neue Phase die mit dem
  alten `start`.

### Gemeinsame Komponente für "berechnet oder eigene Zahl"

`TrainingKcal` ist heute die einzige Stelle mit diesem Element (Kasten, Feld mit dem berechneten Wert, Markierung
der eigenen Zahl, Link zurück, graue Zeile). Das Feld "Wasser" ist dasselbe Element. Es wird deshalb nicht
nachgebaut: der Rumpf von `TrainingKcal` zieht nach `components/ComputedValueField.tsx`, und `TrainingKcal` bleibt
mit seinen heutigen Eigenschaften als dünne Hülle darüber bestehen.

```tsx
export function ComputedValueField(props: {
  label: string;
  /** Short states next to the label ("Standardgewicht", "nicht angerechnet"). */
  marks?: string[];
  /** The computed value; null while there is none yet. */
  computed: number | null;
  /** null = the computed value counts, NaN = the field was emptied, else the typed number. */
  own?: number | null;
  /** Without it the value is only shown (the editor of a saved training). */
  onOwnChange?: (own: number | null) => void;
  unit: string;
  decimals?: 0 | 1;
  /** Blue for trainings, green for steps, ink for everything else. */
  tone: 'exercise' | 'steps' | 'neutral';
  /** The grey line while nothing is typed: the formula, or where the value comes from. */
  note: ReactNode;
  error?: string | null;
});
```

- Markup und Klassen bleiben Zeichen für Zeichen die von heute: der Kasten, das `NumberField` mit seiner Breite
  und Schrift, die Badges, der `TextLink`, die graue Zeile. Der Code wird verschoben, nicht neu geschrieben.
- Neu sind nur: die Einheit und die Nachkommastellen als Eigenschaft (`integer` bei 0, `maxDecimals={1}` bei 1;
  Anzeige mit `fmt0` oder `fmt1`), `note` statt der fest eingebauten Formel, `computed: null` und der Ton
  `neutral`: Schrift `text-foreground`, eigene Zahl mit `border-foreground` und `ring-foreground/25` (dieselbe
  Ringbreite wie bei den anderen Tönen). Die Klassen je Ton stehen ausgeschrieben in einer Tabelle, Tailwind
  findet keine zusammengesetzten Namen.
- Verhalten wie heute: `value={typed ? own : computed}`; eine Eingabe gleich dem berechneten Wert bleibt "nicht
  getippt"; ein geleertes Feld ist `NaN` (Fehler, Link sichtbar). Neu nur für `computed === null`: ein geleertes
  Feld ist dann "nicht getippt" (`null`), und der Link heißt "Berechneten Wert verwenden" ohne Klammer.
- `TrainingKcal` reicht durch: `unit="kcal"`, `decimals={0}`, `tone`, `note` = die Formel, `error` aus
  `validOwnKcal`. Seine drei Aufrufer (`SportPage.tsx`, `TrainingLogView.tsx`, `StepsPage.tsx`) und
  `validOwnKcal`/`MAX_TRAINING_KCAL` bleiben unverändert, ebenso jedes Pixel: die bestehenden Tests und
  `e2e/diary-training.spec.ts` laufen ohne Änderung grün, dazu ein Bildvergleich der Sportseite vor und nach dem
  Herausziehen (Feld leer, getippt, Fehler).

### Karte "Bedarf aus deinen Daten"

`useExpenditure(date)` liest zuerst Einstellungen und Wiegungen, rechnet `expenditureWindow`, lädt dann die Tage
von `from` bis `to` und gibt zusätzlich zurück:

```ts
export interface ExpenditureState {
  // estimate, reason, completeDays, weighIns as today
  /** Set while the estimate is held. */
  hold: ExpenditureHold | null;
  /** `window.to`: the day before the phase while held, else `date`. */
  asOf: ISODate;
  /** Phases with blocked days inside from..to; `offsetKg` is the jump in use (`phaseJump().kg`). */
  excluded: { phase: WaterPhase; offsetKg: number | null; edited: boolean }[];
}
```

`completeDays` und `weighIns` des Hooks zählen die gewerteten Tage des Fensters (in `ExpenditureEstimate` heißen
dieselben Zahlen `days` und `weighIns`).

| Zustand                           | Karte                                                                                                                                                                                                                                                                                                        |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| kein `hold`, nichts in `excluded` | wie heute                                                                                                                                                                                                                                                                                                    |
| `hold`                            | Zahl und Datensatz vom Stand vor der Phase, der Satz beginnt mit "Stand 4. Dez.: ". **Kein** Vorschlag. An der Stelle von "Dein Ziel (N kcal) passt dazu." steht im selben Stil "Neuer Vorschlag ab 22. Dez." (Tabelle unten). Am Fuß der Karte eine `FooterRow` zur Seite "Kreatin" wie in `WeekReviewCard` |
| `hold` ohne Schätzung             | der bisherige Text für zu wenig Daten oder "Daten nicht schlüssig", darunter dieselben zwei Zeilen                                                                                                                                                                                                           |
| kein `hold`, Phase in `excluded`  | gewöhnliche Schätzung mit Vorschlag. Der Satz endet mit "Kreatin-Ladephase 5. Dez. bis 14. Dez. nicht gewertet, +1,2 kg herausgerechnet." (die Zahl ist der Sprung, mit dem gerechnet wurde, also die eigene, wenn es eine gibt; ohne Wert nur der erste Teil; "Kreatin abgesetzt 2. März bis 5. Apr. ...")  |

Die zwei Zeilen im Halten. Die `FooterRow` hat **einen** Text ohne Unterzeile, so kurz, dass er bei 390 px in
eine Zeile passt (rund 39 Zeichen; die Texte unten halten das mit "Dez." ein), und beginnt mit
"Kreatin-Ladephase" oder "Kreatin abgesetzt":

| Stand                                 | Zeile im Text der Karte                     | `FooterRow`                               |
| ------------------------------------- | ------------------------------------------- | ----------------------------------------- |
| `running`                             | "Neuer Vorschlag ab 22. Dez."               | "Kreatin-Ladephase · Tag 2 von 7"         |
| `buffer`                              | "Neuer Vorschlag ab 22. Dez."               | "Kreatin-Ladephase · Puffer bis 14. Dez." |
| `settling`, vor `earliest`            | "Neuer Vorschlag ab 22. Dez."               | "Kreatin-Ladephase · 4 von 6 Wiegungen"   |
| `settling`, `earliest` erreicht       | "Neuer Vorschlag nach 2 weiteren Wiegungen" | "Kreatin-Ladephase · 4 von 6 Wiegungen"   |
| ebenso, es fehlt nur die von heute    | "Neuer Vorschlag nach der nächsten Wiegung" | "Kreatin-Ladephase"                       |
| "Abgesetzt", `running` (zum Beispiel) | "Neuer Vorschlag ab 13. Apr."               | "Kreatin abgesetzt · Tag 9 von 28"        |

"Neuer Vorschlag ab" nennt in `running` und `buffer` den frühesten Tag `span.to + 1 + 7`, in `settling`
`earliest`. Die Zahl der Wiegungen in der `FooterRow` ist `min(weighIns, 6)`; sind es schon 6 und fehlt nur die
Spanne von 7 Tagen, steht nach `earliest` nur der Name (vorletzte Zeile der Tabelle), damit nicht "6 von 6" neben
"nach der nächsten Wiegung" steht.

Die anderen Nutzer des Hooks (`OnboardingPage`, `RecalcGoalCard`, `CompleteDayPage`) brauchen keine Änderung: sie
lesen `estimate` und bekommen im Halten den Stand von vor der Phase.

### Diagramme

- `components/Chart.tsx`: neue Eigenschaft `regions?: { from: number; to: number }[]` (x-Werte wie die Daten).
  Gezeichnet in einem uPlot-Hook hinter den Reihen: Rechteck über die volle Höhe der Zeichenfläche, Füllung
  `--muted-foreground` mit 15 % Deckkraft (wie im Mockup), **kein Text in der Zeichenfläche**. Die Flächen liegen
  in einem Ref und lösen nur `redraw` aus, keinen Neuaufbau (Regel in `CLAUDE.md`). `ProgressPage` übergibt je
  Phase `xOf(span.from)` bis `xOf(span.to)`, nur was im gezeigten Zeitraum liegt (am Rand abgeschnitten).
- Benannt wird die Fläche in der Legende, die das Diagramm schon hat. Gewichtsverlauf: eine weitere Reihe
  `kind: 'legend'` (gibt es für die Summe der gestapelten Balken: keine Linie, kein Cursorpunkt, nur Eintrag und
  Wert), Name "Kreatin-Phase", Daten 1 an nicht gewerteten Tagen, sonst `null`, `format: () => 'nicht gewertet'`;
  an den anderen Tagen zeigt die Legende von selbst `NO_VALUE`. Die Reihe gibt es nur, solange eine Fläche im
  gezeigten Zeitraum liegt (sie ändert die Struktur der Reihen, das Diagramm wird dann einmal neu aufgebaut). Ihr
  Marker in der Legende ist in der Farbe der Fläche **gefüllt**, die Marker von "Gewicht" und "7-Tage-Mittel"
  bleiben wie sie sind. Dafür bekommt `ChartSeries` eine kleine Erweiterung (zum Beispiel `swatch?: string`, eine
  Füllfarbe für den Marker einer `legend`-Reihe); die Füllung ist derselbe Farbwert wie die Fläche, an einer
  Stelle festgelegt. Die Tabelle für Screenreader bekommt die Spalte über dieselbe Reihe.
- `ForecastChart`: dieselbe Fläche als `rect` im oberen Diagramm (im Clip der Zeichenfläche), `forecastChartModel`
  bekommt `phases` und liefert die Flächen in seinen x-Koordinaten. In der Legende eine weitere `LegendRow`,
  Muster wie `Band` in der Farbe der Fläche, Name "Kreatin-Phase", Wert "nicht gewertet" am gewählten Tag in der
  Fläche, sonst `NO_VALUE`; nur solange eine Fläche im Zeitraum liegt.
- Keine neue Farbe: grau heißt "nicht gewertet". Blau ist Training.

## Annahmen und offene Punkte

- A1: Standard 7 Tage plus 3 Tage Puffer für die Ladephase (der Nutzer war beim Puffer unsicher, deshalb ist er
  ein Feld; das ISSN-Papier nennt 5 bis 7 Tage Laden). 28 plus 7 Tage für "Abgesetzt" sind eine Annahme: laut ISSN
  2017 dauert es 4 bis 6 Wochen, bis die Speicher wieder am Ausgangswert sind; wie schnell das Wasser dabei geht,
  steht dort nicht. Damit ruht der Vorschlag nach dem Absetzen rund sechs Wochen.
- A2: `jumpKg`/`jumpSdKg` des Gewichtsmodells, siehe oben. Nur an simulierten Reihen geprüft.
- A3: Kreatin ohne Ladephase sättigt über etwa vier Wochen (ISSN: 3 g am Tag über 28 Tage); dafür gibt es keine
  eigene Art. Wer das abbilden will, trägt eine Ladephase mit 28 Tagen ein.
- A4: Ort und Name der Zeile unter Mehr ("Kreatin").
- A5: Das Mockup ist v3. v1 hat der Nutzer am 2026-12-06 angenommen, v3 (mit den Änderungen aus v2 und allem nach
  den Vorbildern der App) ebenfalls am 2026-12-06 ("passt alles"). Die Knöpfe stehen wie in den anderen Dialogen
  der App untereinander, Hauptknopf oben.
- A6: Eine eigene Zahl verkürzt das Halten nicht und nimmt die Tage von Phase und Puffer nicht wieder in die
  Rechnung. Vor `done` wirkt sie nur im Gewichtsmodell (Prognose), danach überall.
- A7: Die Spanne "± N" der Karte enthält den Fehler einer eigenen Zahl nicht (sie wird sogar kleiner, weil der
  Sprung nicht mehr geschätzt wird). `FIXED_JUMP_SD_KG` 0,2 ist gesetzt, nicht hergeleitet, und im Gewichtsmodell
  nicht als Prototyp geprüft.
- A8: Drei Entscheidungen aus der Angleichung an die Vorbilder, vom Nutzer am 2026-12-06 bestätigt:
  - Das Feld "Wasser" hat keine Farbe (`neutral`). Blau und Grün bedeuten in der App Training und Schritte, Rot
    liest sich als Fehler; die Markierung der eigenen Zahl ist deshalb Rahmen und Ring in der Textfarbe.
  - Das Feld heißt für beide Arten "Wasser" und nimmt eine Zahl ohne Vorzeichen (die iOS-Tastatur hat kein Minus,
    und `TrainingKcal` kennt keinen Text vor dem Feld). Die Richtung kommt aus der Art.
  - Daten eines anderen Jahres stehen in der Liste mit `fmtDate`.
- A9: Die graue Fläche in den Diagrammen ist das einzige Element ohne Vorbild in der App (vom Nutzer am 2026-12-06
  bestätigt). Sie trägt keinen Text;
  benannt wird sie über die vorhandenen Legenden. Der gefüllte Marker in der uPlot-Legende braucht die kleine
  Erweiterung von `ChartSeries`.

Nicht Teil des Plans: andere Wasserphasen (Krankheit, Reise, Zyklus), die Karte auf das Gewichtsmodell umstellen,
Zielgewicht oder BMI um das Wasser bereinigen, Kreatin als Lebensmittel oder Erinnerung.

## Tests

Shared (`packages/shared/test`):

- `forecast.test.ts`: `segmentedTrend([punkte])` gleich `linearTrend(punkte)` (Steigung und Fehler); zwei
  Abschnitte mit gleicher Steigung und 1,2 kg Versatz ergeben die Steigung und `offsets[1]` = 1,2; ein Abschnitt
  mit einem Punkt ändert die Steigung nicht; leere Abschnitte; weniger als 2 Punkte `null`. Mit `fixed`: ein
  fester Sprung ergibt Steigung und Fehler wie `linearTrend` der um den Sprung verschobenen Punkte und
  `offsets[1]` gleich der festen Zahl; drei Abschnitte mit einem festen und einem freien Sprung (der freie wird
  richtig geschätzt, auch wenn der feste davor liegt); lauter `null` gleich ohne `fixed`.
- Neue `water-phases.test.ts`: `phaseSpan`, `isBlocked`, `phaseConflict` (auch beim Ersetzen, Phasen direkt
  hintereinander sind erlaubt), `splitAtPhases`, `phaseSettle` (5 Wiegungen; 6 Wiegungen in 5 Tagen; 6 über 7
  Tage; `earliest` bei spätem ersten Wiegen; zwei Wiegungen am selben Tag zählen einmal), `phaseStage` für jeden
  Tag der Zeitleiste des Nutzers (5.12. `running`, 12.12. `buffer`, 15.12. `settling`, 22.12. `done` bei
  täglicher Wiegung ab 15.12., ohne die Wiegung vom 22.12. weiter `settling`),
  `phaseOffsetKg` (auch: bleibt gleich, wenn die Phase ein `offsetKg` hat), `phaseJump` (ohne und mit eigener
  Zahl, eigene Zahl vor `done`), `fixedJumps` (Reihenfolge nach `start`, Länge Phasen + 1).
- `expenditure.test.ts`: ohne Phasen identisch (bestehende Tests unverändert grün); künstliche Reihe mit Sprung
  von 1,2 kg und kleinem Rauschen (0,1 kg, fester Zufallsgenerator wie `rng` in `weight-model.test.ts`): mit Phase
  liegt der Bedarf am ersten Tag nach dem Halten näher als 150 kcal am wahren und der Sprung zwischen 0,9 und
  1,5 kg, ohne Phase liegt der Bedarf an Tag 14 bis 21 mehr als 300 kcal zu niedrig. Die Grenzen an der Reihe des
  Tests festlegen: bei Rauschen 0,3 kg streut der Bedarf um ±90 kcal und der Sprung um ±0,3 kg, eine einzelne
  Reihe kann also deutlich daneben liegen. `expenditureWindow`: Halten in Phase, Puffer und Einpendeln (`to` = Tag vor dem
  Beginn, `hold.settle`), Ende des Haltens am 22.12., Fenster mit 28 gewerteten Tagen, Phase vor allen Daten
  (gehalten und "zu wenig", später Schätzung nur aus den Tagen danach), Phase aus dem Fenster gewandert =
  Ergebnis wie ohne Phasen, nie gewogen: Halten endet nach 28 Tagen, zwei Phasen (auch direkt hintereinander).
  `weightTrend` und `weekSummary` mit Phasen (Woche ganz in der Phase `null`, Woche halb in der Phase aus den
  gewerteten Tagen). Eigene Zahl: dieselbe Reihe mit `offsetKg` 1,2 und 1,5, der Bedarf am ersten Tag nach dem
  Halten liegt mit 1,5 um 70 bis 90 kcal höher (gerechnet 79), und `expenditureWindow` hält mit und ohne
  `offsetKg` gleich lange.
- `weight-model.test.ts`: eine Reihe aus `simulate`, auf deren `kg` der Test danach den Sprung legt (über die
  ersten 6 Tage der Phase auf 1,2 kg; die Option `water` des Helfers ist das Rauschen der Waage, kein Sprung): mit
  `phases` bleibt `b` nach der Phase innerhalb von rund ±60 kcal am wahren Bedarf, ohne weicht es um mehr als 100
  kcal ab; die Rückrechnung
  zählt kein Paar über die Phase; ohne `phases` identische Ausgabe wie vorher; eine Prognose von einem Tag vor
  einer künftigen Phase enthält den Sprung. Mit `offsetKg` 2,0 auf der Phase liegt das Niveau nach der Phase
  näher an "Niveau davor + 2,0" als ohne, und eine Prognose über die künftige Phase steigt um rund 2,0 kg.

API: `apps/api/test/sync.test.ts`: `waterPhases` geht mit den Einstellungen hin und zurück; ein Datensatz ohne
das Feld bekommt `null`; eine Phase ohne `offsetKg` bekommt `null`, eine mit 1,5 behält es; ungültige Werte
(Dauer 0, 21 Phasen, `offsetKg` 6) werden abgelehnt.

Web: `apps/web/test/creatine.test.ts` (Unterzeile je Zustand, auch `upcoming` ohne Zusatz, "noch 1 Wiegung" bei
`missing` 0, Daten eines anderen Jahres; rechter Wert und "geändert"; Texte der Karte und der `FooterRow` je
Zustand; Unterzeile für Mehr; Formularprüfung; Feld "Wasser": eigene Zahl ↔
`offsetKg` für beide Arten, `Math.abs` beim Öffnen, berechneter Wert gegen die Art negativ, 0 bis 5, Texte der
grauen Zeile), `saveSettings` mit dem Feld (die Tests der Web-App liegen in `apps/web/test`, nicht neben dem
Code). `ComputedValueField`: ein Komponententest nach dem Muster der vorhandenen Tests in `apps/web/test`, falls es
dort schon welche mit gerenderten Komponenten gibt (leer mit und ohne berechneten Wert, gleich dem berechneten
Wert bleibt "nicht getippt", Link setzt zurück, Link ohne Klammer bei `computed: null`); sonst deckt das E2E es ab.
E2E `apps/web/e2e/creatine.spec.ts` (Projekt `chromium-iphone`): Mehr → Kreatin → "Neue Phase" → Datum vor 2
Tagen → die Hinweise unter "Dauer" und "Puffer danach" nennen die richtigen Tage → "Eintragen" → Zeile mit "Tag 3
von 7"; Bearbeiten ändert die Dauer; "Wasser" 1,5 tippen zeigt den Link "Berechneten Wert verwenden", der Link
nimmt die eigene Zahl zurück; 6 tippen zeigt "0 bis 5 kg." und sperrt den Hauptknopf; Wischen löscht,
"Rückgängig" holt sie zurück; Fortschritt zeigt "Neuer Vorschlag ab ..." und die Zeile "Kreatin-Ladephase · Tag
3 von 7" und keinen Knopf "Ziel auf ... setzen" (dafür Gewichte und vollständige Tage über die bestehenden Helfer
der Specs anlegen; wenn das zu aufwendig ist, diesen letzten Schritt als Komponententest der Karte).
`e2e/diary-training.spec.ts` (benutzt "Berechneten Wert verwenden") bleibt unverändert und grün: der Beleg, dass
das Herausziehen nichts am Training ändert.

## Blöcke (je ein Commit)

1. **Daten und Rechnung**: Schema (mit `offsetKg`), `waterPhases.ts` (mit `phaseJump`, `fixedJumps`),
   `segmentedTrend` (mit `fixed`), `DEFAULT_SETTINGS`, Spalte und Migration, `docs/sync.md`, Tests shared und API.
2. **Seite "Kreatin"**: zuerst `ComputedValueField` aus `TrainingKcal` herausziehen (eigener Commit, ohne
   sichtbare Änderung, `pnpm e2e` grün), dann Route, `CreatinePage`, Dialog (mit Feld "Wasser"), `creatine.ts`,
   Zeile unter Mehr, Tests, E2E bis zur Liste.
3. **Bedarf**: `expenditureWindow`, `estimateExpenditure` mit Phasen und festen Sprüngen, `useExpenditure`,
   Zustände der Karte, Tests.
4. **Trends**: `weightTrend`, `weekSummary`, `periodStats`, "Trend / Woche", Wochenkarte, Berichte (alle mit
   `fixedJumps`), Tests.
5. **Gewichtsmodell**: Sprung (Standardwerte oder `offsetKg`), Rückrechnung, `useWeightModel`, Tests.
6. **Diagramme**: `regions` in `Chart` mit der Legenden-Reihe, Fläche und `LegendRow` in `ForecastChart`.
7. **Abschluss**: E2E vollständig, Absatz in `CLAUDE.md` (Daten, Module, Regeln des Haltens, Seite, Zustände der
   Karte, `ComputedValueField` als das eine Element für "berechnet oder eigene Zahl"), Statusblock in diesem Plan.

## Ablauf für Opus 5.5

1. Erst lesen (Abschnitt "Vor dem Start lesen"), dann das Mockup im Browser ansehen. `git fetch` und
   `git status -sb` prüfen; arbeitet eine PC-Sitzung am selben Projekt, den Nutzer fragen.
2. Die Blöcke in der Reihenfolge oben, nach jedem Block `pnpm lint`, `pnpm typecheck`, `pnpm test`, dann ein
   Commit (englische Nachricht, ohne Gedankenstriche). Nach dem Herausziehen in Block 2, nach Block 2 und nach Block 7 zusätzlich `pnpm e2e`.
3. Vor Block 3 die bestehenden Tests von `expenditure.test.ts` nicht anfassen: sie müssen ohne Änderung grün
   bleiben, das ist der Beleg für "ohne Phase identisch". Dasselbe gilt für `weight-model.test.ts` in Block 5.
4. Oberfläche mit echten Touch-Ereignissen prüfen (iPhone-Viewport, Playwright): Dialog öffnen, Felder tippen,
   Art wechseln, "Wasser" tippen und zurückstellen, Zeile wischen, Zeile der Karte antippen. Screenshots hell und
   dunkel von Seite, Dialog, Karte in den Zuständen `running`, `settling` und "danach", vom Gewichtsverlauf mit
   Fläche und Legende.
5. Abgleich mit den Vorbildern, vor dem Commit von Block 2, 3 und 6: jedes Bild neben das seines Vorbilds aus der
   Tabelle im Abschnitt "Oberfläche" legen (Seite "Kreatin" neben "Meals", Zeile neben den Wiegungen, Dialog
   neben "Gewicht eintragen", Feld "Wasser" neben "Verbrauch" der Sportseite leer und getippt, `FooterRow` neben
   der Wochenkarte) und Abstände, Schriftgrößen, Farben und Zustände (gedrückt, Fokus, aus) vergleichen. Im Diff
   prüfen: kein neues `className` für etwas, das die Tabelle abdeckt; `pnpm lint` (die Regel gegen
   `hover:bg-accent` und `underline`) ist grün, ohne dass eine Ausnahme dazukommt.
6. Zum Prüfen mit echten Zahlen: Phase `creatine_load`, Start 2026-12-05, 7 und 3 Tage. Erwartet: nicht gewertet
   bis 14.12., Vorschlag ab 22.12., die Karte zeigt bis dahin den Stand vom 4.12. Mit den Daten des Nutzers sind
   das 2 380 ± 60 kcal (Ø 1 615 kcal gegessen, Trend −0,69 kg pro Woche, 28 Tage seit 7.11.; Training und Schritte
   rechnet er nicht an). Am 5.12. zeigte die Karte 2 420 kcal und schlug 1 870 kcal vor. Beides am 2026-12-06 aus
   dem Produktivbestand nachgerechnet (nur gelesen, Formel von `estimateExpenditure` in einem Skript, nicht in der
   App). Im Dev-Bestand kommen andere Zahlen heraus.
7. Abweichungen vom Plan nicht still entscheiden: im Statusblock notieren und dem Nutzer nennen. Gilt besonders
   für Texte der Oberfläche (Regel: keine Erklärtexte), für jedes Element, das von seinem Vorbild abweicht, und für
   die Konstanten in A1 und A2.
8. Nicht pushen und nicht deployen, solange der Nutzer es nicht sagt. Vor einem Deploy mit Migration macht der
   Nutzer einen Snapshot.

## Statusblock (Umsetzung 2026-12-06, Opus 5.5)

Alle sieben Blöcke umgesetzt, je ein Commit (b71a115 Daten und Rechnung, d0ff352 NumberField-Fehler, dfebaf0
`ComputedValueField`, b153018 Seite, df4ec4e Bedarf, 5c54e4a Trends, bcdaeda Gewichtsmodell, ded7bcc Diagramme,
dann Abschluss). `pnpm lint`, `pnpm typecheck`, `pnpm test` grün; die bestehenden Tests von `expenditure.test.ts`
und `weight-model.test.ts` sind unverändert grün (neue Tests in `expenditure-phases.test.ts`,
`weight-model-phases.test.ts`). `pnpm e2e` grün mit zwei Workern (mit vier stürzen im Container Browser ab, auch
ohne diese Änderungen). Das Markup von `TrainingKcal` ist vor und nach dem Herausziehen in allen Zuständen Zeichen
für Zeichen gleich (per gerendertem HTML verglichen statt Bildvergleich). Screenshots hell und dunkel von Seite,
Dialog, Karte (läuft, pendelt ein, danach), Gewichtsverlauf und Prognose mit Touch-Scrubben geprüft.

Abweichungen und Ergänzungen (dem Nutzer genannt):

- Fehler gefunden und behoben: ein geleertes Feld "Verbrauch" (eigene kcal) ließ `NumberField` endlos neu rendern
  (`NaN !== NaN`), die Seite brach ab. Jetzt `Object.is`.
- Link "Berechneten Wert verwenden (1,2 kg)" mit normalem Leerzeichen statt geschütztem: so bleibt das Training
  unverändert und `e2e/diary-training.spec.ts` ohne Änderung grün.
- Graue Zeile unter "Wasser" für eine neue Phase: `phaseSettle().earliest` wie bei gespeicherten Phasen (gleich
  `span.to + 8`, solange nach der Spanne noch nicht gewogen wurde). Neu ist der Fall "eingependelt, aber vor der
  Phase weniger als 3 Wiegungen": dort steht "zu wenige Wiegungen vor dem 5. Dez." (der Plan hatte dafür keinen Text).
- Fehlertexte "1 bis 60 Tage." und "0 bis 30 Tage." (der Plan nannte keinen Wortlaut).
- Kein Toast nach "Eintragen"/"Änderungen übernehmen" (die Liste zeigt die Phase); Löschen hat den Toast mit "Rückgängig".
- Die graue Fläche deckt ganze Tage (einen halben Tag vor dem ersten bis einen halben nach dem letzten), sonst wäre
  ein einzelner Tag unsichtbar. `ChartSeries.swatch` ist `'region'` statt einer freien Farbe: Farbe und Deckkraft
  stehen an einer Stelle (`CHART_REGION`).
- Das Minus negativer Sprünge ist das von `Intl` ("-0,9 kg"), wie überall in der App.
- Offen: `phaseStage` bleibt "settling" ("noch N Wiegungen"), wenn nach einer Phase nie gewogen wird, obwohl die
  Karte nach 28 Tagen von selbst wieder rechnet (so im Plan). Die Prüfung mit den echten Zahlen (Ablauf Punkt 6)
  ist nicht im Produktivbestand gelaufen, nur mit simulierten Reihen.

Nachprüfung 2026-12-06 (unabhängiger Abgleich Plan gegen Code), behoben:

- Der E2E-Test prüfte die Fortschrittskarte nicht, obwohl der Commit das sagte. Jetzt: ohne Phase "Ziel auf …
  setzen", mit Phase "Neuer Vorschlag ab …", kein Knopf, die Zeile "Kreatin-Ladephase · Tag 3 von 5" führt zur Seite.
- Der Satz der Karte nannte `phaseJump().kg` (eigene Rechnung über 28 Tage vor und nach der Phase), die Schätzung
  zog aber ihren eigenen Sprung aus dem Fenster ab. `ExpenditureEstimate.jumps` gibt jetzt den abgezogenen Sprung je
  Phase heraus, die Karte nennt genau diesen ("der Sprung, mit dem gerechnet wurde").
- "Rückgängig" nach dem Löschen prüft auf Überschneidung (`restoreWaterPhase`): kam inzwischen eine überlappende
  Phase dazu, wird nichts geschrieben und ein Fehler-Toast sagt es.

Bewusst so gelassen:

- Bei einer gespeicherten Phase setzt der Wechsel der Art Dauer und Puffer nicht zurück (sie gelten als von Hand
  gesetzt), nur bei einer neuen.
- Ist "Dauer" oder "Puffer" ungültig, verschwinden alle grauen Zeilen des Dialogs zusammen, bis beide wieder gültig sind.
