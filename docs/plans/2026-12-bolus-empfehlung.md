# Bolus-Empfehlung pro Tagesmahlzeit: Umsetzungsplan

Stand 2026-12-07. Mockup: `docs/plans/2026-12-bolus-empfehlung-mockup.html` v6 (lokal, von Git ausgeschlossen;
Vorschau `http://truenas.local:25591/fleisch-teufel-mockups/bolus-empfehlung.html`). Hintergrund und Quellen liegen nur
lokal: `docs/research/medizinisch/2026-11-bolus-mahlzeiten.md`, `docs/research/medizinisch/2026-12-bolus-faustregeln-aufteilung.md`,
`docs/research/medizinisch/2026-12-bolus-faustregeln-vorlauf.md`. **Diese drei Dateien nie committen** (Arztnotizen). Der Plan
selbst und der Code dürfen ins öffentliche Repo (Entscheidung des Nutzers 2026-12-07).

**Status 2026-12-07:** Blöcke 1 bis 6 umgesetzt (nicht gepusht). Abweichungen und offene Punkte im Abschnitt
„Umsetzung“ am Ende.

## Ziel

Ein Nutzer (Typ 1, t:slim X2 mit Control-IQ, Dexcom G7, NovoRapid, Zucker in **mmol/l**) sieht an jeder Tagesmahlzeit,
wie er den Bolus abgeben soll: Kohlenhydrate, Minuten vorher, Aufteilung sofort/verzögert und Dauer. Die Regeln stehen
fest im Code, es gibt **kein UI, um Regeln zu bearbeiten**; Änderungen sagt der Nutzer Claude, sie werden eine neue
Regelversion. Ein Haken „Ich esse jetzt“ hält die Essenszeit fest. Ein Skript im Container wertet später Tandem- und
G7-Daten gegen die bestätigten Mahlzeiten aus, damit die Regeln geprüft und nachjustiert werden können.

## Entschieden

- Gilt nur für die **ganze Tagesmahlzeit** (Summe ihrer Einträge), nicht pro Lebensmittel.
- **Nur für freigeschaltete Konten** (MDR: Eigennutzung). Server-Env `BOLUS_ACCOUNTS` (kommagetrennte E-Mails);
  `GET /api/auth/me` liefert `features: { bolus: boolean }`. Ohne Freischaltung ist nichts davon sichtbar.
- Kohlenhydrate immer **100 %** der Mahlzeit in Gramm, kein Zuschlag für Fett oder Eiweiß, **keine Insulin-Einheiten**.
- **Regeln v1** (erste passende Klasse gilt, Reihenfolge so):

  | Klasse                            | Erkannt an                                             | Vorlauf    | Aufteilung                    |
  | --------------------------------- | ------------------------------------------------------ | ---------- | ----------------------------- |
  | Pizza-Typ (`pizza`)               | Fett > 40 g und Eiweiß > 25 g                          | direkt (0) | 70 % sofort, 30 % über 3 Std. |
  | Fettig oder eiweißreich (`fatty`) | Fett > 25 g oder Eiweiß > 25 g                         | direkt (0) | 70 % sofort, 30 % über 2 Std. |
  | Schnell (`fast`)                  | mehr als die Hälfte der KH aus schnellen Lebensmitteln | 15 Min.    | 100 % sofort                  |
  | Langsam (`slow`)                  | mehr als die Hälfte der KH aus langsamen Lebensmitteln | 5 Min.     | 100 % sofort                  |
  | Normal (`normal`)                 | alles andere                                           | 10 Min.    | 100 % sofort                  |

  **Vorlauf nie über 15 Min.**, auch bei hohem Zucker (Nutzer: 20 Min. führen bei ihm zur Unterzuckerung).

- **Wann die Spritze erscheint** (Nutzer: „sobald man einen Bolus abgeben sollte“): Regel v1 = ab **10 g KH** in der
  Mahlzeit. Darunter fängt Control-IQ kleine Mengen ab; reine Fett- oder Eiweißmahlzeiten bekommen keine Spritze (unter
  AID raten die Quellen von FPE-Insulin ab). Als Teil der Regelversion geführt, damit es später änderbar ist.
- **Zeilen nach Zucker und Trend** im offenen Panel (mmol/l, Dexcom-Pfeile), keine hervorgehoben (kein Live-Zucker):
  - unter 3,9: erst essen, dann bolen
  - 3,9 bis 5,6 oder ↓ ↘: höchstens 5 Min. (bei `fatty`/`pizza`: direkt)
  - über 5,6 und → ↗ ↑: der Wert der Klasse
  - `fatty`/`pizza` zusätzlich: fällt während der Verzögerung: Verzögerung abbrechen
  - Zuckergetränk (`drink`) zusätzlich: über längere Zeit getrunken: über die Trinkdauer verzögern
- **Bedienung** (Mockup A bis H):
  - Spritze (lucide `Syringe`) im Kopf der Tagesmahlzeit vor ⋯, nur solange die Mahlzeit **keinen** Bolus hat und die
    Spritzen-Schwelle erreicht. Tipp klappt das Panel unter den Einträgen auf (über „Zuletzt hier“), noch ein Tipp zu.
  - Panel: Klasse mit Auslöser als Daten („Fett 36 g · Eiweiß 35 g“), drei Zahlen (Kohlenhydrate, Spritzen,
    Aufteilung) im Muster der Karte „Letzte Woche“, darunter die Zucker-Zeilen, rechts oben der runde Haken.
  - **Haken** „Ich esse jetzt“ (aria-label; seit 2026-12-08 ersetzt durch die Zucker-Zeilen, Abschnitt
    „Überarbeitung“ am Ende): 32 px Kreis in `--bolus`, 44 px Tippfläche über `after:` (Muster
    `InlineTarget`), nur auf dem **heutigen Tag der App** (`today()`); an anderen Tagen ist das Panel nur zum Ansehen.
  - Der Haken wird **beim ersten Bissen** getippt, nicht beim Bolus (Ablauf: Spritze antippen, Empfehlung lesen, an der
    Pumpe bolen, Vorlauf abwarten, beim Essbeginn Haken). Nur so ist Haken-Zeit minus Pumpen-Bolus der echte Vorlauf.
  - Der Haken **friert die Empfehlung ein** und setzt die **Uhrzeit der Tagesmahlzeit** auf diesen Moment (immer, auch
    über eine von Hand gesetzte Zeit; `timeEdited: true`). Toast „Bolus eingetragen, 12:34“ mit Rückgängig.
  - Danach eine **Bolus-Zeile** unter den Einträgen in Größe einer Lebensmittelzeile: Symbol links, Titel „Bolus“,
    Unterzeile Kurzform „65 g KH · direkt vorher · 70/30 über 2 Std.“. Die Spritze im Kopf verschwindet.
  - Tipp auf die Zeile klappt das Panel auf: unverändert mit den eingefrorenen Werten ohne Haken; hat sich die Mahlzeit
    so geändert, dass eine andere Empfehlung herauskäme (KH-Unterschied ab 1 g oder andere Klasse), trägt die Zeile das
    Badge „geändert“, und das Panel zeigt die neue Empfehlung mit neuem Haken (setzt Uhrzeit und Einfrieren neu).
  - Wischen nach links löscht den Bolus (`SwipeToDelete`, Toast mit Rückgängig); die Uhrzeit bleibt, nur die Markierung
    geht. Keine Notiz, kein Dialog (gestrichen in v3).
  - **Markierte Essenszeit**: `MealStamp` zeigt bei einem Bolus die Zeit in `--bolus` mit einer kleinen Spritzen-Pille,
    wie der Mond bei „Nacht auf“. Korrigieren über den vorhandenen `MealTimeDialog`; die Markierung bleibt dabei.
- **Farbe** `--bolus` Indigo: hell `oklch(0.52 0.15 285)` mit weißem Haken, dunkel `oklch(0.72 0.13 285)` mit dunklem
  Haken (Mockup Farbvergleich C).
- **Schritte werden blau**: `--steps` entfällt zugunsten von `--exercise`/`--exercise-text` (StepsRow, Schritte-Seite,
  `TrainingKcal tone="steps"`, Tagesbild, Fußspuren-Knopf der Trainingskarte). Das Grün bleibt `--good` vorbehalten.
- Nicht im geteilten Tagesbild, nicht in CSV/Berichten der App, nicht in Vorschlägen oder der Zwischenablage. Die
  JSON-Sicherung enthält das Feld automatisch (Teil des Datensatzes).
- **Auswertung**: nur über ein Skript im Container (Abschnitt Block 6), kein Bericht in der App. Zeitanker ist der
  Bolus der Pumpe; der echte Vorlauf ist Haken-Zeit minus Pumpen-Bolus. Vorher wird die Pumpenuhr gegen die App geprüft
  (t:slim stellt Sommerzeit nicht selbst um); bei Versatz wird der Vorlauf für diese Zeit ausgelassen, nie still umgerechnet.

## Daten

Neues synchronisiertes Feld an `diaryMeals` (`packages/shared/src/schemas.ts`), vor dem Ändern
`.claude/skills/offline-sync/SKILL.md` und `docs/sync.md` lesen:

```ts
bolus: z.object({
  rules: z.number().int().positive(), // Regelversion (1)
  kind: z.enum(['pizza', 'fatty', 'fast', 'slow', 'normal']),
  drink: z.boolean(),
  carbsG: z.number().nonnegative(), // Summe beim Haken, gerundet auf 1 g
  fatG: z.number().nonnegative(),
  proteinG: z.number().nonnegative(),
  leadMin: z.number().int().min(0).max(15),
  nowPct: z.number().int().min(1).max(100),
  extendedMin: z.number().int().min(0).max(480), // 0 = nicht verzögert
  confirmedAt: z.number().int().nonnegative(), // Moment des Hakens (= eatenAt beim Setzen)
})
  .nullable()
  .default(null);
```

- Drizzle-Spalte `bolus jsonb` (nullable) in `apps/api/src/db/schema.ts`, Migration mit `db:generate --name diary-meal-bolus`.
- Ältere App-Versionen: prüfen, dass ein Pull und ein `patchRecord` einer älteren Version das unbekannte Feld nicht
  verlieren (wie bei `settings` in `docs/sync.md` beschrieben). Falls doch: in `docs/sync.md` als bekannte Grenze
  festhalten (ein Nutzer, alle Geräte aktualisieren sich), nicht aufwendig lösen.
- Virtuelle Mahlzeiten (`dm:<date>:<slot>`): der Haken schreibt den Datensatz unter dieser ID, wie
  `setDiaryMealTime` es für eine Uhrzeit tut.
- Eine Mahlzeit **ohne** Bolus-Feld ist der Normalfall; `bolus: null` nach dem Löschen.

## Blöcke

Ein Commit pro Block, nach jedem Block `pnpm lint`, `pnpm typecheck`, die betroffenen Tests.

### Block 1: Regeln in shared (rein, getestet)

`packages/shared/src/bolus.ts`:

- `BOLUS_RULES`: Liste der Versionen (`version`, `validFrom` ISO-Datum, Schwellen, Werte je Klasse, Mindest-KH). v1
  gilt ab dem Tag des Deploys. `currentBolusRules(date)`.
- `bolusAdvice(items, rules)`: `items` sind Name, Menge, Nährwerte, `source`/`sourceId` (BLS-Gruppe über `blsGroup`),
  Einheit. Liefert `null` unter der KH-Schwelle, sonst `{ kind, drink, carbsG, fatG, proteinG, leadMin, nowPct,
extendedMin, trigger }`. Rundung der Summen auf ganze Gramm.
- Erkennung schnell/langsam nach `docs/research/medizinisch/2026-12-bolus-faustregeln-vorlauf.md` Abschnitt 4: Anteil an den KH
  der Mahlzeit, gewichtet nach Lebensmittel. Schnell: BLS-Gruppe N mit KH (Saft, Limonade, Energy Drink, Eistee), S bei
  wenig Fett (Schokolade und Eis nicht), Namenslisten (Weißbrot, Toast, Weizenbrötchen, Baguette, Bagel, Cornflakes,
  Puffreis, Reiswaffel, Kartoffelpüree, weißer Reis außer Basmati). Langsam: H (Hülsenfrüchte), E (Teigwaren), M
  (Milch, Joghurt), F ganze Früchte außer Trauben, Wassermelone, Trockenobst, Saft; Namen „Vollkorn“, „Körner“,
  „Pumpernickel“, grobe Haferflocken, Porridge. Namen über `searchKey` falten. Nicht-BLS-Lebensmittel (OFF, eigene,
  Schnelleingaben, KI-Schätzungen) nur über Namen, sonst neutral. **Nie** über den Zuckeranteil (Apfel).
- `drink`: mehr als die Hälfte der KH aus Getränken (Gruppe N oder Einheit ml mit KH).
- `bolusChanged(frozen, advice)`: KH-Unterschied ab 1 g oder andere Klasse.
- `bolusShort(b)`: „65 g KH · direkt vorher · 70/30 über 2 Std.“ (Formatierung in shared ohne Intl-Abhängigkeit oder
  in `apps/web/src/lib/format.ts`, wie es dort üblich ist).
- Tests als Tabelle mit echten BLS-Werten (über den Katalog wie in `search-quality.test.ts` oder feste Zahlen):
  Brot mit Käse → normal; Schnitzel mit Pommes → fatty; Pizza Salami 350 g → pizza; Energy Drink 500 ml → fast + drink;
  Linsensuppe → slow; Apfel → slow; Toast mit Marmelade → fast; Croissant mit Butter → fatty; Steak mit Salat → null
  (unter 10 g KH); Joghurt mit Banane; Pasta mit Tomatensoße → slow. Vorlauf nie über 15.

### Block 2: Datenfeld, Freischaltung, Schreibfunktionen

- Schema und Migration wie oben; Server-Validierung ist das gemeinsame Zod-Schema.
- `BOLUS_ACCOUNTS` in der API-Konfiguration (README und `deploy/docker-compose.yml` als auskommentiertes Beispiel),
  `features.bolus` in `/api/auth/me`; die Web-App liest es dort, wo sie den Nutzer kennt (Session), offline aus dem
  zuletzt bekannten Stand. Test in `apps/api/test`.
- `apps/web/src/db/bolus.ts` (ohne `@/`-Importe): `confirmBolus(db, mealRef, advice, now)` in einer Transaktion
  (virtuelle Mahlzeit anlegen wie bei `setDiaryMealTime`, `eatenAt = now`, `timeEdited = true`, `bolus` setzen) gibt
  den vorigen Zustand für Rückgängig zurück; `removeBolus` und `restoreBolus`. Tests mit fake-indexeddb wie die übrigen
  `db`-Tests.

### Block 3: Panel, Haken, Bolus-Zeile

- `features/diary/bolus/`: `BolusPanel.tsx`, `BolusRow.tsx`, `useBolusAdvice` (aus den Einträgen der Mahlzeit, die
  `readDay` schon liefert). In `MealCard` und auf `/diary-meal` einhängen; nur mit `features.bolus`.
- Kopf: Spritzen-Knopf als `Button variant="ghost" size="icon"` wie ⋯, `aria-expanded`, aktiv mit `bg-accent`.
- Zeile über `rowClass` und `SwipeToDelete` (Muster `EntryRow`), Badge „geändert“ wie andere Badges der App.
- Haken: `useSubmitting()`; nur auf dem heutigen Tag.
- `MealStamp`: Prop für die Markierung, Pille wie der Mond, Farbe `--bolus`.
- Token `--bolus` und `--bolus-foreground` in `index.css` (hell und dunkel) und `@theme`.
- Drag and drop: die Bolus-Zeile ist kein ziehbarer Eintrag; Einträge in eine Mahlzeit mit Bolus ziehen macht ihn
  „geändert“, mehr nicht.

### Block 4: Schritte blau

`--steps` und `--color-steps` entfernen, alle Verwendungen (5 Stellen, `grep -rn "steps" apps/web/src --include=*.tsx`
nach `text-steps`, `bg-steps`, `tone="steps"`) auf die Trainingsfarben umstellen. CLAUDE.md-Stellen zu „grün
`--steps`“ anpassen.

### Block 5: E2E und Doku

- Playwright-Spec (`chromium-iphone`) mit freigeschaltetem Testkonto: Mahlzeit mit Pizza eintragen, Spritze, Panel
  zeigt „direkt“ und „70 / 30“, Haken setzt die Uhrzeit, Zeile erscheint, Eintrag hinzufügen ergibt „geändert“,
  Wischen löscht und Rückgängig stellt her. Ein Konto ohne Freischaltung sieht keine Spritze.
- CLAUDE.md: kurzer Absatz „Bolus-Empfehlung“ (Regeln in `bolus.ts` mit Versionen, nur `BOLUS_ACCOUNTS`, Feld
  `diaryMeals.bolus`, Haken setzt `eatenAt`, keine Regel-UI, Forschungsdateien nie committen). `docs/sync.md` um das Feld.

### Block 6: Auswerteskript im Container

`tools/bolus-report/` (Python mit uv, im Repo; Ausgaben nach `docs/research/medizinisch/auswertungen/`, lokal ausgeschlossen):

- **Daten holen**: Tandem Source über tconnectsync wie `~/tandem-spike/probe.py` (Zugang aus `~/.env`:
  `TCONNECT_EMAIL`, `TCONNECT_PASSWORD`, `PUMP_SERIAL_NUMBER`, Ausgaben schwärzen). Ereignisse: Bolus angefordert und
  abgeschlossen (KH, sofort/verzögert, Prozent, Dauer, Abbruch), G7-Werte, Basal (Control-IQ-Abgaben), Datum/Uhrzeit
  geändert. Fleisch-Teufel über die API: der Nutzer legt `FT_URL`, `FT_EMAIL`, `FT_PASSWORD` in `~/.env` an; das Skript
  meldet sich an und liest `diaryMeals`, `foodEntries`, `exerciseEntries` über den Sync-Pull (nur lesen), danach Abmelden.
- **Uhren prüfen**: Zeitänderungen der Pumpe auflisten; über alle Mahlzeiten mit Haken den Abstand Bolus zu Haken
  ansehen und Sprünge (etwa 60 Min. nach Zeitumstellung) melden; betroffene Zeiträume für den Vorlauf ausschließen.
- **Zuordnen**: Mahlzeit zu Bolus mit KH über 0 im Fenster 2 Std. vor bis 1 Std. nach `eatenAt` (mit Haken: um
  `confirmedAt`), KH-Ähnlichkeit als Gegenprobe; nicht eindeutig = nicht ausgewertet (Zahl im Bericht).
- **Je Mahlzeit**: Klasse (eingefroren, sonst mit der damals gültigen Regelversion nachgerechnet), Empfehlung, Ist
  laut Pumpe (sofort/verzögert, Prozent, Dauer, abgebrochen), Vorlauf (nur mit Haken), G7 0 bis 5 Std. ab Bolus:
  früher Unterzucker (unter 3,9 in 0 bis 2 Std.), später Unterzucker (2 bis 5 Std.), Spitze in der ersten Stunde,
  später Anstieg über 10 mmol/l, Zeit im Ziel 3,9 bis 10, automatisches Insulin von Control-IQ in 5 Std.
- **Störfaktoren markieren**: Training im Tagebuch in 0 bis 5 Std., Korrekturbolus in 2 Std. davor, weitere Mahlzeit
  in 3 Std. Gesondert zählen.
- **Bericht** (Markdown, auf Wunsch PDF über den Skill `fleisch-teufel-doku`): Tabelle je Klasse und Regelversion mit
  Anzahl, Raten und Mittelwerten; befolgt gegen nicht befolgt; Hinweise nach der Tabelle im Mockup („frühe
  Unterzucker: mehr verzögern“ usw.) nur als Muster, nie als Dosis. Unter 10 Mahlzeiten je Klasse steht „zu wenig Daten“.
- Tests für Zuordnung, Uhrenprüfung und Kennzahlen mit erfundenen Zeitreihen (pytest).
- Aufruf: `uv run tools/bolus-report/report.py --since 2026-12-08`. Sinnvoll erst nach 3 bis 4 Wochen.

## Offene Punkte für den Nutzer

- `FT_URL`, `FT_EMAIL`, `FT_PASSWORD` in `~/.env` eintragen (für Block 6).
- `BOLUS_ACCOUNTS` ist seit 2026-12-07 in der Stack-`.env` in Dockge gesetzt (Sicherung `.env.bak-2026-12-07`); wirkt mit dem nächsten Deploy.
- Pumpenuhr einmal gegen das Handy prüfen und bei jeder Zeitumstellung umstellen.

## Ablauf für die Umsetzung

Lies CLAUDE.md, diesen Plan, den Mockup v6 und die drei lokalen Forschungsdateien. Blöcke 1 bis 6 der Reihe nach,
ein Commit je Block, die Forschungsdateien und den Mockup nie committen (`.git/info/exclude`). Abweichungen vom Plan
melden statt still entscheiden. Nicht pushen ohne Wort des Nutzers.

## Umsetzung (2026-12-07)

- Saft in BLS-Gruppe F (Orangen-, Traubensaft, Einheit g) und Getränke ohne Gruppe zählen über Namen als schnell und
  als Getränk (`drinkNames`: Saft, Nektar, Limo, Cola, Eistee, Energy, Schorle). Hülsenfrüchte auch über Namen
  (Linsen, Bohnen, Kichererbsen), damit Gerichte der Gruppe X wie „Linsensuppe“ langsam werden.
- Süßwaren (S) gelten als schnell bis 0,1 g Fett je g Kohlenhydrate (Konfitüre ja, Schokolade und Eis nein).
- Die Tabellentests laufen in `apps/api/test/bolus-rules.test.ts` (dort liegt die BLS-Datei); BLS hat keine Pizza
  Salami und keinen Energy Drink: Pizza Margherita 350 g und ein Energy Drink mit festen Zahlen.
- `features` kommt neben `user` aus `/api/auth/me`; Login und Registrierung bleiben unverändert, die App fragt `/me`
  ohnehin gleich danach. `BOLUS_ACCOUNTS` steht als Beispiel in `deploy/.env.example` und als Kommentar in der
  Compose-Datei (die Variablen kommen dort aus `.env`).
- Auswertung: Toleranzen und Schwellen der Nextcloud-Doku übernommen (Tabelle in `tools/bolus-report/README.md`),
  dazu eigene Schwellen für die Hinweise. Klasse und Empfehlung rechnet `advice.ts` mit dem Code der App.

## Überarbeitung 2026-12-08: Essbeginn über die Zucker-Zeilen

Wunsch des Nutzers: statt des einen Hakens „Ich esse jetzt“ markiert ein Tipp auf eine der drei Zucker-Zeilen den
Essbeginn, und die genutzte Zeile wird vermerkt.

- Die drei Zeilen (unter 3,9; 3,9 bis 5,6 oder ↓ ↘; über 5,6 und → ↗ ↑) sind auf dem heutigen Tag der App je eine
  antippbare Zeile (`rowClass`) mit dem runden Haken in `--bolus` rechts; die Zusatzzeilen (Verzögerung abbrechen,
  Trinkdauer) bleiben Text. An anderen Tagen nur zum Ansehen.
- Der Tipp tut, was der Haken tat (einfrieren, Uhrzeit auf jetzt, Toast mit Rückgängig), und speichert die Zeile in
  `diaryMeals.bolus.glucose` (`low`/`falling`/`steady`; `null` bei Boli vom 2026-12-07 mit dem einen Haken). Keine
  neue Regelversion: die Regeln sind unverändert.
- Ein bestätigter Bolus zeigt im Panel den Haken an der getippten Zeile; die Bolus-Zeile und „Gespeichert:“ nennen
  den Vorlauf dieser Zeile („5 Min. vorher“, „erst essen“).
- Auswertung: der Vorlauf wird gegen die getippte Zeile geprüft (ohne sie wie bisher nach dem G7 beim Bolus); passt
  die getippte Zeile nicht zum G7, steht „Zeile passt nicht zum G7“ in den Markierungen.

## Regeln v2 (2026-12-17)

Anlass: Auswertung von Pumpe und Tagebuch (lokal, nicht im Repo).

- **Klassen unverändert.** Zu wenige verlängerte Boli, um Aufteilung und Dauer zu beurteilen.
- **Zeile „unter 3,9“:** „erst essen, bolen ab 5,6 oder steigend“ (ÖDG, Tabelle schnelle Insuline: Insulin, sobald
  der Sensor-Pfeil nach oben zeigt oder über 100 mg/dl). Vorher sagte die Zeile nicht, wann der Bolus folgt.
- **Neue Hinweiszeilen „vergessen“:** bis 30 Min. nach Essbeginn alle KH, 30 bis 60 Min. die halben KH, später nur
  Korrektur (CUH, Tandem t:slim X2 Control-IQ+ supplement, Abschnitt 3.1; ebenso UCLH, „Managing mealtimes using your hybrid closed loop system“).

## Regeln v3 (2026-12-17)

- **Eiweißschwelle der Klasse „Fettig oder eiweißreich“ von 25 g auf 40 g** (Wunsch des Nutzers; UCLH, „Managing
  mealtimes using your hybrid closed loop system“: „more than 30g fat or 40g protein“; Sherwood Forest NHS laut
  Recherche v1: „high protein (above 40g)“). Fettschwelle (25 g) und Pizza-Typ (Fett über 40 g und Eiweiß über 25 g)
  bleiben. Eine höhere Eiweißschwelle nennt keine der geprüften Quellen für Mahlzeiten mit KH.

## Regeln v4 (2026-12-17): Prüfung aller Werte gegen die Quellen

Jeder Wert der Regeln wurde einzeln gegen die abgerufenen Quellen gelesen.

| Wert                                     | App                                                             | Quellen                                                                                                                                 | Ergebnis                                   |
| ---------------------------------------- | --------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------ |
| Vorlauf normal                           | 10 Min.                                                         | Phillip 2023 (AID-Konsens): „usually 10-20 minutes“; Aotearoa (Erwachsene, Control-IQ) und UCLH: 10 bis 15                              | passt                                      |
| Vorlauf schnell                          | 15 Min.                                                         | Scheiner 2010: hoher GI 15 bis 20; St Helens: 15, sehr hoher GI 20 bis 30                                                               | passt (Obergrenze 15 Min. ist Nutzerregel) |
| Vorlauf langsam                          | 5 Min.                                                          | Scheiner 2010: niedriger GI zu Beginn, während oder nach dem Essen; Phillip: Bolus während oder nach dem Essen kann zu Stapelung führen | eigene Festlegung zwischen beiden          |
| Vorlauf fettig, Pizza                    | direkt                                                          | Phillip: Ausnahme vom Vorlauf bei „high protein/fat meal“; ISPAD 2022 (Kinder): 15 Min. vorher mit Dosiserhöhung                        | passt, umstritten                          |
| Fettschwelle                             | 25 g → **30 g**                                                 | Aotearoa: „more than ~30g fat“; UCLH: „more than 30g fat“                                                                               | geändert                                   |
| Eiweißschwelle                           | 40 g (v3)                                                       | Aotearoa: „~40g protein“; UCLH: „40g protein“                                                                                           | passt                                      |
| Pizza-Typ                                | Fett über 40 g und Eiweiß über 25 g, 70/30 über 3 Std.          | ABCD-DTN CSII: „>40 g fat, >25 g protein“, „50%-70% given initially and the remainder over 2-6 hours“                                   | passt                                      |
| Aufteilung fettig                        | 70/30 über 2 Std.                                               | CUH: Start 60/40 über 2 Std., Anpassung 70/30; UCLH: mindestens 60 bis 70 % sofort; Phillip: Nutzen unter AID begrenzt                  | passt, Nutzen umstritten                   |
| Kein Vorlauf unter                       | 3,9 → **4,3**                                                   | Aotearoa: „Do not pre-bolus if blood glucose is less than 4.3 mmol/L“                                                                   | geändert                                   |
| Bolus nach dem Essen bei niedrigem Start | ab 5,6 oder steigend                                            | ÖDG 4.20                                                                                                                                | passt                                      |
| Vergessener Bolus                        | ab Essbeginn: bis 30 alle, 30 bis 60 halbe KH, danach Korrektur | Phillip: „half the bolus 30-60 minutes after the start of the meal“, danach Korrektur; CUH, UCLH, Aotearoa gleichsinnig                 | passt                                      |
| Mindestmenge                             | 10 g KH                                                         | keine Quelle                                                                                                                            | eigene Festlegung                          |

Alle Minuten gelten für schnelle Insuline (NovoRapid, Humalog); für Fiasp oder Lyumjev nennen CUH, UCLH und ÖDG kürzere Abstände.

## Regeln v5 (ab 2026-12-22)

Reihenfolge der Prüfung: Pizza-Typ, Fettig (nur Fett), Eiweißreich, dann schnell, langsam, normal. Alles andere wie v4.

| Wert              | v4                              | v5                                                                 | Quellen                                                                                                                                                                                                                                     |
| ----------------- | ------------------------------- | ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Eiweißreich       | in „Fettig“, 70/30 über 2 Std.  | eigene Klasse: über 40 g Eiweiß, höchstens 30 g Fett, 100 % sofort | Phillip 2023 (AID-Konsens, PMID 36066457): „the clinical utility may be limited in most AID systems“ zum verzögerten Bolus. Die Eiweißschwelle mit Verzögerung (UCLH, Aotearoa) stammt aus Merkblättern für klassische Pumpen               |
| Vorlauf Eiweiß    | direkt                          | direkt                                                             | Phillip 2023: Ausnahme vom Vorlauf bei „high protein/fat meal“                                                                                                                                                                              |
| Fettig            | über 30 g Fett oder 40 g Eiweiß | nur über 30 g Fett, weiter 70/30 über 2 Std.                       | UCLH und Aotearoa: ~30 g Fett; ABCD-DTN CSII 2018                                                                                                                                                                                           |
| Sport             | keine Zeile                     | „Sport bis 2 Std. danach“: „Bolus 25 % kleiner“                    | Moser et al. 2025 (EASD/ISPAD, Diabetologia 68:255-280, PMID 39653802): „Reduce the prandial bolus insulin dose (by 25–33%) for meals consumed <2 h prior to PA when a decrease in glucose is expected during the activity“ (Evidenzgrad A) |
| Vergessener Bolus | „bis 30 Min. nach Essbeginn“    | „bis 30 Min.“ (alle Versionen, nur der Text)                       | Werte unverändert                                                                                                                                                                                                                           |

25 % ist der untere Rand der Empfehlung. Die Studien dahinter (Tagougui 2020, PMID 32740723; McCarthy und Nørgaard 2024,
Diabetes Technol Ther 26(S3):84-96) haben 45 bis 60 Min. mäßige Belastung untersucht; die Zeile nennt bewusst weder Dauer
noch Sportart.

## Regeln v6 (ab 2026-12-22)

Gilt ab demselben Tag wie v5 und löst v5 damit ab, bevor es für einen Tag galt. Reihenfolge der Klassen, Aufteilung und
alle Werte, die hier nicht stehen, wie in v5. Der Vorlauf bleibt höchstens 15 Min.

| Wert                                   | v5                 | v6                                   | Quellen                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| -------------------------------------- | ------------------ | ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Vorlauf Eiweißreich                    | direkt             | 10 Min., weiter 100 % sofort         | Phillip et al. 2023 (AID-Konsens, PMID 36066457): Mahlzeitenboli in der Regel 10 bis 20 Minuten vorher. Derselbe Konsens nennt „high protein/fat meal“ als Ausnahme; v6 behält sie nur für Fettig und Pizza-Typ (eigene Festlegung, keine Quelle). Paterson et al. 2017 (Diabet Med 34:851-854, PMID 28257160) fanden mit Eiweiß kleinere Anstiege in den ersten 60 Minuten, das spricht gegen einen Vorlauf: deshalb 10 und nicht 15 Min. |
| Zeile „über 8,0“, gleich oder steigend | keine Zeile        | 15 Min.; Fettig und Pizza-Typ direkt | ÖDG, „Diabetes alles klar“ 4.20, Tabelle für schnelle Insuline: bei 150 bis 200 mg/dl (8,3 bis 11,1 mmol/l) 15 bis 20 Minuten. Scheiner 2010: über dem Ziel länger warten. Die Obergrenze 15 Min. ist Nutzerregel                                                                                                                                                                                                                          |
| Zeile mit dem Vorlauf der Klasse       | über 5,6           | 5,6 bis 8,0                          | folgt aus der neuen Zeile                                                                                                                                                                                                                                                                                                                                                                                                                  |
| Sport bis 2 Std. danach                | Bolus 25 % kleiner | Bolus 33 % kleiner                   | Moser et al. 2025 (EASD/ISPAD, Diabetologia 68:255-280, PMID 39653802): „Reduce the prandial bolus insulin dose (by 25–33%) for meals consumed <2 h prior to PA when a decrease in glucose is expected during the activity“. 33 % ist der obere Rand                                                                                                                                                                                       |

`diaryMeals.bolus.glucose` kennt dafür den Wert `high`. Keine Migration (die Spalte ist JSON); ältere App-Versionen
überspringen eine solche Mahlzeit und holen sie nach dem Update nach (`docs/sync.md`).

## Regeln v7 (ab 2026-12-22)

Gilt ab demselben Tag wie v5 und v6 und löst v6 damit ab, bevor es für einen Tag galt. Alles wie in v6, nur das vergessene
Bolus ist kürzer (Festlegung des Nutzers am 2026-12-22).

| Wert                     | v2 bis v6      | v7             |
| ------------------------ | -------------- | -------------- |
| Vergessen, alle KH       | bis 30 Min.    | bis 15 Min.    |
| Vergessen, halbe KH      | 30 bis 60 Min. | 15 bis 40 Min. |
| Vergessen, nur Korrektur | über 60 Min.   | über 40 Min.   |

Grund: eine eigene Einstellung, strenger als die CUH-Quelle der Versionen 2 bis 6 (30 und 60 Min.), damit vorsichtiger
bei Unterzuckerung. Keine Quelle für die neuen Werte. Kein Spaziergang in der Sportzeile, keine Zeile zu späterem Sport.
