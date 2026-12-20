# Designsystem fertigstellen

Stand 2026-12-18, Arbeitsbaum über `3ffa250` (Blöcke 1 bis 3 von `2026-12-designsystem-bestandsaufnahme.md` umgesetzt,
nicht committet, 164 Dateien). Ausgangslage geprüft: `pnpm lint`, `pnpm typecheck` und `pnpm --filter @ft/web test`
(36 Dateien, 598 Tests) sind grün. Pfade relativ zu `apps/web/src/`, Zeilen beziehen sich auf den heutigen
Arbeitsbaum. Dieser Plan ändert nichts; er wird ohne Rückfragen umgesetzt. Die offenen Entscheidungen am Ende haben
je einen Standard; gilt er, wird so gebaut.

**Status 2026-12-18: Blöcke A bis E umgesetzt, nicht committet.** Entscheidungen D1 bis D4 nach Standard (D4: die 24
IT-Motive warten auf die Bestätigung der Rechte, bevor etwas committet wird). Abweichungen vom Plan:

- Tippflächen: `Button` (alle Größen) und `TextLink` (nicht `inline`) bekommen eine unsichtbare `after:`-Fläche, damit
  sie 44 px treffen; sie zählt ab der Innenkante des Rahmens, daher je 1 px mehr bei Rahmen. Nachbarn halten Abstand:
  Kopfzeilen-Icons `gap-1.5` statt `gap-1`, Chip-Reihen `gap-y-2.5`. `TextLink inline` trägt `data-tap-exempt`.
- Der Tippzieltest prüft Punkte ±21 px um die Mitte (die Kante bei 22 gehört nicht mehr dazu).
- `QueueList`: Foto und Texte liegen in einem `RowButton`, „Wiederholen“ steht rechts.
- `EditableNameList`: Mülleimer `icon-lg` (44 px), Prop `addTitle` (Mahlzeiten-Namen: „Neuer Name“).
- `ItemRow` hat `onOpen` (dann ein `RowButton`); die ItemRow-Zwillinge (Papierkorb, Konto, …) sind nicht umgestellt
  (wie im Plan: später).
- `WeekdayPicker` mit `gap-0.5`; `SuggestionTile` hat `pressed`; `PhotoButton` mit `zoom`, `state`, `selected`,
  `onPhoto`.
- Radien zusätzlich: App-Icon im Banner `rounded-md`, `TapeMeasure` `rounded-b-full`, Balken der Prognose
  `rounded-t-md`, Rahmen in `StripDay` `rounded-md`/`rounded-lg` statt `rounded-[inherit]`.
- Verlauf: Abspielknopf `Button outline icon-lg rounded-full`; Zeitraffer: Tempo als `ToggleGroup`, Pose als
  `PoseFilterChips` statt `Select`.
- „Zuletzt hier“ und Trainingsvorschläge: Überschrift als `ListHeading` (14 px fett).
- Mahlzeiten-Namen: „Standard-Namen wiederherstellen“ als `FooterRow` mit Pfeil, nur wenn die Namen abweichen,
  mit Rückgängig.
- Eigenes Lebensmittel: Knopf „Etikett fotografieren“ als `Button outline lg` mit `min-h-16`.
- Aussehen: App-Icon als `ChoiceTiles` in drei Spalten.
- Assistent: Texteingabe ist `Textarea autoGrow` mit zurückgesetztem Rahmen und Ring.
- Neue Tokenwerte (Kontrast) wie in 8.12; die Mikro-Zeilenhöhe blieb unverändert.

Grundregel für alles Folgende: **nichts wird kleiner oder schwerer zu treffen als in `HEAD`** (Produktion). Wo eine
Stufe des Designsystems das erzwingt, ist die Stufe falsch, nicht die Seite.

## 1. Datumsformat

Bleibt wie es ist (natives Feld). Keine Änderung.

## 2. Uhrzeitfeld auf dem iPhone zu groß und läuft über

### Befund

- `index.css:356` bis `375` setzt die iOS-Korrektur (`appearance: none`, `display: flex`, `min-width: 0`,
  `max-width: 100%`, Wert links, kein Innenabstand) nur für `input[type='date']`. `input[type='time']` behält das
  native Aussehen von iOS: eigene Mindestbreite, eigene Höhe, Wert zentriert. Genau das ist „zu groß und läuft
  über“.
- Gemessen mit Playwright WebKit (Profil iPhone 15, 393 px) auf `/design` (Build in `apps/web/dist`, Server :3000):
  berechnetes `-webkit-appearance` des Datumsfelds `none`, des Zeitfelds `auto`. WebKit unter Linux hat die
  Eigenbreite von iOS nicht, deshalb läuft das Feld dort nicht sichtbar über (beide 327 × 44 px); der Unterschied im
  berechneten Stil ist der Beleg.
- Betroffen sind alle `TimeField`: `features/diary/MealTimeDialog.tsx:80`, `features/more/ReminderPage.tsx:95`
  (`w-40` neben einem Knopf), `features/progress/photos/PhotoTimeDialog.tsx:106` (zweispaltig neben dem Datum,
  `grid-cols-2` in Zeile 104: dort läuft die Spalte über), die Galerie (`features/design/DesignPage.tsx:193`, `:499`).
- `DateField` ist korrekt (Regel greift). `DateTrigger` (rohes, unsichtbares Datumsfeld im Tagebuch) bekommt die
  Regel ebenfalls schon; es bleibt unsichtbar und absolut positioniert, also unverändert.

### Änderung

1. `index.css`: die drei Regeln auf beide Typen ausweiten, Kommentar anpassen:
   `input[type='date'], input[type='time'] { … }`,
   `input[type='date']::-webkit-date-and-time-value, input[type='time']::-webkit-date-and-time-value { … }`,
   `input[type='date']::-webkit-datetime-edit, input[type='time']::-webkit-datetime-edit { … }`.
   Kommentar: „Date and time inputs: iOS Safari gives them an intrinsic min-width, its own height and a centred
   value, so in a grid they overflow. Reset both to a plain box like a text field.“
2. Keine Änderung an `DateField.tsx` selbst (die Höhe kommt aus `Input`, `h-11`).
3. `MealTimeDialog.tsx:80`: die Uhrzeit war in Produktion ein Rädchen mit 20 px Ziffern. Damit sie nicht kleiner
   wirkt, bekommt `TimeField` eine Prop `size?: 'default' | 'lg'`; `lg` setzt am `Input` `h-12 text-lg font-semibold`.
   `MealTimeDialog` nutzt `size="lg"`. Galerie zeigt beide Größen.

### Prüfung auf WebKit

In `e2e/ios-layout.spec.ts` (Projekt `webkit-iphone`) ein neuer Test „date and time fields keep their box“:
registrieren wie der erste Test, `page.goto('/design')`, dann für `input[type=date]` und `input[type=time]`:
`getComputedStyle(el).webkitAppearance === 'none'`, `boundingBox` innerhalb des Elternelements
(`x >= parent.x`, `right <= parent.right + 0.5`), Höhe 44 ± 1 (beim `size="lg"`-Beispiel 48 ± 1),
`document.documentElement.scrollWidth <= innerWidth`. Danach den Dialog „Tag und Uhrzeit“ nachstellen: in der
Galerie ein Beispiel `grid grid-cols-2` mit `DateField` und `TimeField` (Abschnitt „Datum, Zeit, Dauer“, Stück
„DateField + TimeField nebeneinander“) und prüfen, dass das Zeitfeld rechts nicht über seine Spalte ragt.
Endprüfung durch den Nutzer auf dem iPhone: `/design` und Foto-Zeitdialog.

## 3. `ComputedValueField` („Verbrauch“): Abstände kaputt

### Befund

- **Nur das Galerie-Beispiel ist falsch, aber die Komponente hat denselben Fehler an einer echten Stelle.**
- Galerie (`DesignPage.tsx:224` bis `232`) übergibt `note={null}`. Die Komponente rendert trotzdem
  `<p className="text-xs text-muted-foreground">{note}</p>` (`components/ComputedValueField.tsx:102`) im
  `grid gap-2`: ein leerer Absatz plus 8 px Lücke. Gemessen in WebKit: Kasten 78 px hoch, Inhalt 44 px, oben
  13 px, unten 21 px. Dazu fehlen im Beispiel Marken und Formel, es sieht nach einem halben Element aus.
- Echte Seiten: Sportseite (`TrainingKcal`, `features/exercise/TrainingFields.tsx:194`) gemessen und abfotografiert:
  korrekt (Label links, Feld rechts, Formel darunter, getippter Wert mit Link „Berechneten Wert verwenden“).
- Kreatin-Dialog (`features/more/CreatinePage.tsx:208`): `state.note` ist `''`, solange das Formular keine gültige
  Phase ergibt (`features/more/creatine.ts:198`). Dann entsteht dieselbe leere Zeile wie in der Galerie.
- Der Kasten selbst (`rounded-lg border bg-card p-3`) ist ein Kasten in einer Karte; das bleibt (er hebt den
  berechneten Wert ab), bekommt aber `rounded-md` (Bedienelement, siehe Punkt 5).

### Änderung

1. `ComputedValueField.tsx`: `note` wird optional (`note?: ReactNode`). Der graue Absatz erscheint nur, wenn
   `typed` falsch ist **und** `note` nicht leer (`note != null && note !== ''`). Der Link „Berechneten Wert
   verwenden“ bleibt wie er ist.
2. Der schreibgeschützte Wert (`:90`, heute `text-stat` 20 px, Produktion `text-2xl` 24 px) nimmt die neue Stufe
   `text-stat-md` (24 px, siehe Punkt 4).
3. Galerie: zwei Beispiele statt einem. „ComputedValueField · berechnet“ mit `label="Verbrauch"`,
   `marks={['Standardgewicht']}`, `note="(MET 9,8 − 1) × 80,8 kg × 0,8 h"`, `tone="exercise"`;
   „ComputedValueField · nur Anzeige“ ohne `onOwnChange` (wie der Trainings-Editor). Ein Vitest
   `test/computed-value-field.test.tsx`: ohne `note` kein leerer Absatz (`container.querySelectorAll('p')` leer),
   mit getipptem Wert erscheint der Link.

## 4. Alles kleiner als in Produktion

### Befund (vollständiger Vergleich gegen `HEAD`)

Vorgehen: jede Größenklasse (`text-*`, `size-*`, `h-*`, `w-*`, `min-h-*`, Abstände, `rounded-*`, freie Werte,
`size=`/`variant=` an `Button` und `Badge`) im Diff paarweise verglichen, dazu alle 236 Hunks von Hand gelesen und
die geänderten `components/ui/*` ganz. Ergebnis: es ist weniger geschrumpft als der Eindruck sagt, aber an Stellen,
die man oft sieht. Gewachsen ist mehr (18 px Icons auf 20, Tab-Leiste 22 auf 24, alle 14 von Hand verkleinerten
Badges von etwa 16,5 auf 20 px, 13 px Text an sechs Stellen auf 14, 28 px Zahlen auf 30). `Button`-Größen sind
unverändert.

Was kleiner wurde:

| Stelle                                                                                                        | Was                                                | vorher                             | jetzt                                      |
| ------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- | ---------------------------------- | ------------------------------------------ |
| `components/DurationField.tsx:56`                                                                             | Dauer (Sportseite, `TrainingRow`, Training-Editor) | Rädchenzeile 44 px, Ziffern 20 px  | Chips `Button size="sm"` 32 px, 14 px      |
| `features/more/ProfilePage.tsx:176`, `:193`                                                                   | „Raster“, „Sichtbarer Bereich“                     | `Select` 44 px                     | `ToggleGroup` Standard `h-9` 36 px         |
| `features/diary/MealTimeDialog.tsx:80`                                                                        | Uhrzeit einer Mahlzeit                             | Rädchen, Ziffern 20 px             | Feld 16 px                                 |
| `components/ComputedValueField.tsx:90`                                                                        | berechneter Wert (Training-Editor, nur Anzeige)    | `text-2xl` 24                      | `text-stat` 20                             |
| `features/exercise/TrainingEditorPage.tsx:313`                                                                | Summe kcal eines Trainings                         | `text-2xl` 24                      | `text-stat` 20                             |
| `features/day/CompleteDayPage.tsx:170`                                                                        | Prognose „x kg“                                    | `text-4xl` 36                      | `text-stat-lg` 30                          |
| `features/progress/ProgressPage.tsx:435`                                                                      | Gewicht im Gewichtsdialog                          | `text-4xl` 36                      | `text-stat-lg` 30                          |
| `features/foods/FoodLogPage.tsx:423`                                                                          | Name des Lebensmittels                             | `text-xl` 20                       | `text-lg` 18                               |
| `features/more/AboutPage.tsx:12`                                                                              | App-Name                                           | `text-xl` 20                       | `text-lg` 18                               |
| `features/diary/share/DayShareImage.tsx:64`                                                                   | Datum im geteilten Tagesbild                       | `text-xl` 20                       | `text-lg` 18                               |
| `features/diary/MealCard.tsx:175` (`TIME_TEXT`)                                                               | Uhrzeit über jeder Mahlzeit                        | 13 px                              | `text-xs` 12                               |
| `features/diary/StripDay.tsx:246`                                                                             | Tageszahl der Wochenleiste (Ring-Looks, Standard)  | 13 px                              | `text-xs` 12                               |
| `features/steps/StepsSettingsPage.tsx:220`                                                                    | Token und Adresse (`code`)                         | 13 px                              | `text-xs` 12                               |
| `components/ChoiceList.tsx:49`, `:52` (Onboarding `:256`, `:272`)                                             | Erklärung und Wert rechts bei Aktivität und Ziel   | `text-sm` 14 (alte Karten)         | `text-xs` 12                               |
| `components/Callout.tsx:41` (`features/ai/PhotoPage.tsx:192`)                                                 | Warn-Icon „KI aus / offline“                       | 20 px                              | 16 px                                      |
| `components/Callout.tsx:38` (`BarcodeScanSheet.tsx:26`, `foods/ScanPage.tsx:110`, `ConflictBanner.tsx:20`)    | Innenabstand                                       | `p-4`                              | `p-3`                                      |
| `components/tappable.tsx` `SwitchRow` (`ReminderPage.tsx:86`, `GoalsPage.tsx:153`)                            | Zeilenabstand bei umbrechendem Label               | `py-3` bzw. `p-4`                  | `py-2` (einzeilig gleich hoch, `min-h-14`) |
| Icons „Zur Wiederverwendung speichern“ (`DiaryGroupPage.tsx:369`, `ReviewStep.tsx:280`, `MealEditor.tsx:238`) | Glyphe                                             | Diskette `Save` (fast volle 24 px) | `BookmarkPlus` (schmaler, wirkt kleiner)   |

Rundungen (Größe und Trefffläche gleich, nur die Ecke): `rounded-sm` 10 auf 8 px (Menüzeilen, Select-Zeilen,
`NutrientEditor`-Felder, Fokusring von `TextLink`, Legenden), Tab-Knopf 12 auf 8 px (`ui/tabs.tsx:59`),
`rounded-lg` 14 auf 12 px an 32 Stellen (alle Vorschaubilder, jedes `Input`, `Button size="lg"`), `rounded-xl`
18 auf 16 px an etwa 40 Stellen. Siehe Punkt 5.

Galerie (`DesignPage.tsx`): Die Beispiele sind nicht verkleinert, zeigen aber an drei Stellen etwas anderes als
die App. `ToggleGroup` dort mit `h-10`, in der App `h-9`. Chips als `Button size="sm"` (32 px), also unter 44 px
als Vorbild. Der Abschnitt „Button“ zeigt Kopfzeilen-Icons in einer Knopfreihe mit 16 px; in der Kopfzeile sind sie
24 px (`components/Page.tsx:90`). Dazu `EmptyState compact` mit `-mx-4 -my-3`, das echte Stellen nicht haben.

Kein Größenproblem, aber auch weggefallen: das X oben rechts in 14 Dialogen (`ui/dialog.tsx:45`,
`showCloseButton` jetzt `false`). Das ist Entscheidung E31 (kein X neben „Abbrechen“) und bleibt.

### Welche Stufen falsch sind und die korrigierten Stufen

Erzwungen haben die Verkleinerungen: keine 13-px-Stufe, keine 20-px-Überschrift (`text-stat` ist für Zahlen),
keine 24- und keine 36-px-Zahl, `ToggleGroup` Standard `h-9`, Chips `size="sm"`, `Callout` fest mit 16-px-Icon und
`p-3`, `ChoiceList` fest mit `text-xs`, `--radius-sm` 8.

Korrigierte Schriftstufen (Tokens in `index.css`, `@theme inline`; Galerie „Schrift“ zeigt alle):

| Token          | Größe / Zeilenhöhe | Wofür                                                                                    |
| -------------- | ------------------ | ---------------------------------------------------------------------------------------- |
| `text-micro`   | 11 / 1rem          | kleinste Beschriftung (unverändert)                                                      |
| `text-xs`      | 12                 | Unterzeile                                                                               |
| `text-caption` | 13 / 1rem, neu     | Zahl in einer kleinen runden Marke (Wochenleiste), Uhrzeit über einer Mahlzeit           |
| `text-sm`      | 14                 | Hilfstext, Textlink, Erklärung einer Option                                              |
| `text-base`    | 16                 | Zeilen, Eingaben                                                                         |
| `text-lg`      | 18                 | Seiten- und Kartentitel                                                                  |
| `text-title`   | 20 / 1.75rem, neu  | ein Name als Überschrift im Inhalt (Lebensmittel, App-Name, Datum im Tagesbild)          |
| `text-stat`    | 20                 | Zahl in einer Reihe von Zahlen                                                           |
| `text-stat-md` | 24 / 2rem, neu     | eine berechnete Zahl in einem Kasten (`ComputedValueField`, Summe eines Trainings)       |
| `text-stat-lg` | 30                 | die eine große Zahl einer Seite                                                          |
| `text-stat-xl` | 36 / 2.5rem, neu   | die Zahl, um die es in einem Dialog geht (Gewichtsdialog, Prognose in „Tag abschließen“) |

Regel für den Skill: eine freie Größe geht immer auf die **nächsthöhere** Stufe, nie auf die niedrigere.

Zuordnung: `MealCard.tsx:175` und `StripDay.tsx:246` auf `text-caption`; `StepsSettingsPage.tsx:220` auf
`text-sm`; `FoodLogPage.tsx:423`, `AboutPage.tsx:12`, `DayShareImage.tsx:64` auf `text-title`;
`ComputedValueField.tsx:90`, `TrainingEditorPage.tsx:313` auf `text-stat-md`; `CompleteDayPage.tsx:170`,
`ProgressPage.tsx:435` auf `text-stat-xl`. Lint-Meldung der Textregel (`eslint.config.js:33`) nennt die neuen
Stufen.

Icons: die Stufen 16, 20, 24 bleiben (nichts ist an ihnen geschrumpft). `Callout.tsx:41` Iconplatz
`[&>svg]:size-5` und `mt-0` (statt `size-4 mt-0.5`), `Callout.tsx:38` Innenabstand `p-4`. Das Speichern-Icon
bleibt `BookmarkPlus` (E22); in der Kopfzeile ist es 24 px, damit nicht kleiner als die Diskette vorher.

Bedienelemente:

- `components/ui/toggle.tsx:17` bis `19`: Größen `default: 'h-11 min-w-11 px-3'`, `lg: 'h-12 min-w-12 px-3'`,
  `sm` entfällt. Alle `h-10`-Überschreibungen an `ToggleGroupItem` (9 Stellen, darunter `MealTimeDialog`, Galerie)
  entfallen; die vier `h-12`-Stellen (`AppearancePage.tsx:144`, `:164`, `SkinPicker.tsx` Größe) nehmen
  `size="lg"` am `ToggleGroup`. Die Zeitraum-Umschalter mit `px-2.5 text-xs` (Berichte, Fortschritt, Verlauf)
  werden `text-sm` und verlieren das eigene Padding.
- Chips: neue Komponente `ChoiceChips` (Punkt 8.1): sichtbar 36 px, Trefffläche 44 px. Ersetzt die Chips in
  `DurationField`, `ScalePresets`, `PoseChips`, `PoseFilterChips`, `PreviewStep.tsx:85`, `ReviewStep.tsx:413` und
  in der Galerie.
- `ChoiceList.tsx:49`, `:52`: `text-xs` wird `text-sm`.
- `SwitchRow`: `py-3` statt `py-2` (umbrechende Labels wie vorher).

## 5. Rundungen: zwei plus rund

### Befund

`index.css` (`@theme inline`) definiert `--radius-sm` 8, `--radius-md` 12, `--radius-lg` 16; Tailwinds eigene
`xs`, `xl`, `2xl` usw. existieren weiter und sind nur per Lint verboten (`eslint.config.js:40`). Die Galerie zeigt
vier Stufen (`DesignPage.tsx:108` bis `113`). `rounded-sm` außerhalb von `components/ui` an fünf Stellen:
`features/progress/chartLegend.tsx:57` (Legendenfeld 10 × 14 px), `features/progress/verlauf/parts.tsx:108`
(Legendenfeld 10 × 10 px), `components/tappable.tsx:147` (Fokusring von `TextLink`),
`features/steps/StepsSettingsPage.tsx:231` (`code`), `components/NutrientEditor.tsx:94` (Felder `h-9`). In
`components/ui`: Menüzeilen (`dropdown-menu.tsx:59`, `:77`, `:106`, `:178`), Select-Zeilen (`select.tsx:96`),
Tab-Knopf (`tabs.tsx:59`), Häkchenfeld `rounded-[5px]` (`checkbox.tsx:13`).

### Änderung

1. Tokens (`index.css`, `@theme inline`): zuerst `--radius-*: initial;`, dann nur `--radius-md: 0.75rem;` (12,
   Bedienelemente: Feld, Knopf, Umschalter, Vorschaubild, Menüzeile) und `--radius-lg: 1rem;` (16, Flächen: Karte,
   Dialog, Blatt, Menü- und Select-Fläche). `rounded-full` (Chips, Pillen, runde Knöpfe) und `rounded-none` sind in
   Tailwind v4 feste Klassen und bleiben. Damit erzeugen `rounded-sm`, `rounded-xl` usw. kein CSS mehr. Kommentar:
   „Two radii (E24, 2026-12-18): md for controls, lg for surfaces; chips and pills rounded-full.“
2. Codemod (Suchen/Ersetzen, danach `pnpm lint`):
   - `chartLegend.tsx:57`, `verlauf/parts.tsx:108`: `rounded-full` (Farbpunkt bzw. Pille; ein Quadrat von 10 px
     mit 12 px Radius wäre ohnehin ein Kreis).
   - `tappable.tsx:147`: `rounded-md`.
   - `StepsSettingsPage.tsx:231`: `rounded-md`.
   - `NutrientEditor.tsx:94`: `rounded-md`; Höhe `h-9` wird `h-11` (Tippziel, Punkt 9.4).
   - `ui/dropdown-menu.tsx` und `ui/select.tsx`: Flächen (`:31`, `select.tsx:56`) `rounded-lg`, Zeilen
     `rounded-md` (16 minus 4 px Innenabstand ergibt 12, konzentrisch).
   - `ui/tabs.tsx:25` bleibt `rounded-md`, `:59` wird `rounded-[calc(var(--radius-md)-3px)]` (konzentrisch zum
     3-px-Rahmen der Liste, 9 px; in `components/ui` erlaubt).
   - `ui/checkbox.tsx:13` bleibt `rounded-[5px]`: ein Häkchenfeld von 20 px mit 12 px Radius sähe aus wie ein
     Radioknopf. Ausnahme nur in `components/ui`, im Skill genannt.
   - Kleine Vorschaubilder (`MealCard.tsx:694` 40 px, `QueueList.tsx:96`, `PendingAnalysisRow.tsx:62`,
     `AddFoodPage.tsx:546`, `:613`, `MealsPage.tsx:63`, `TrashPage.tsx:232`) bleiben `rounded-md` (12 px auf 40 bis
     48 px sieht noch nach Bild aus, nicht nach Kreis; Produktion hatte 14).
   - `MealPhoto.tsx:185` (Zähler 18 px) ist schon `rounded-full`.
3. Lint (`eslint.config.js:40`): Muster
   `${START}rounded(-[trblse]{1,2})?(-(xs|sm|xl|[2-9]xl|\\[[^\\]]+\\]))?(\\s|$)` (verbietet auch bloßes `rounded`
   und jeden freien Wert), Meldung „Radii: rounded-md (control), rounded-lg (surface), rounded-full (chip, pill).“
   Gilt wie heute außerhalb von `components/ui`.
4. Galerie „Rundungen“: drei Kacheln `rounded-md` „12 px · Bedienelement“, `rounded-lg` „16 px · Fläche“,
   `rounded-full` „Chip, Pille“.
5. Skill, Zeile „Radii“: „`rounded-md` 12 px (fields, buttons, toggles, thumbnails, menu rows), `rounded-lg` 16
   (cards, dialogs, sheets, menus), `rounded-full` (chips, pills, round buttons, colour dots). Nothing else; inside
   `components/ui` a concentric inner radius may be written as `calc()`, the checkbox keeps 5 px.“

## 6. Die Zeichnungen des Corporate Designs

### Befund

- Der vollständige Satz liegt **nicht** im Fleisch-Teufel-Arbeitsstand, sondern in der gemeinsamen Basis des
  Avernus-CD: Nextcloud `Media/Avernus Corporate Design/Arbeitsstand/icons-neu/`, lokal gespiegelt in
  `/projects/Server Sachen/corporate-design/icons-neu/`. Inhalt: **59 SVG** (potrace, `fill="currentColor"`) plus
  `pruefung.json` (Messdaten, kein Icon). Nextcloud und Spiegel sind nach Name und sha256 identisch (per WebDAV
  geladen und gehasht). Zusammen 412 772 Byte, gzip 198 141; kleinste `blitz-1` 2 148, größte `hoellentor-1`
  27 157, Median 6 060. Die Ziffer im Namen zählt Zeichnungen eines Motivs, keine Varianten. Es gibt keine
  Dunkel- oder Größenvarianten.
- `Hand Drawn Icons Annabell/` enthält die PNG-Scans (Rohdaten, per `icons-neu.py`/`icons-0312.py` nach
  `icons-neu/` übertragen); `Media/Fleisch-Teufel Corporate Design/Konzept 2026-12-04/Icons/` ist ein älterer
  Teilstand (14 Dateien, byte-gleich).
- In der App sind 16 (`assets/teufel/`), alle sha256-gleich mit `icons-neu/`; dazu `muster-kachel.svg` aus
  `konzept/fleisch-teufel/`. Es fehlen 43. Von den 20 Zeichnungen des Musters (`MUSTER_FT`,
  `konzept/fleisch-teufel.py:52`) fehlen `flamme-2`, `flamme-3`, `fluegel-1`, `heiligenschein-1`, `hoerner-2`,
  `hoerner-3`.
- 24 der 59 sind IT-Motive, die der CD-Leitfaden Avernus vorbehält („Server, Netzwerk und Schloss bleiben Avernus
  vorbehalten“): `cd-1`, `datenbank-1`, `datenbank-2`, `erde-1`, `festplatte-1`, `globus-1`, `netzwerk-1`,
  `netzwerkbuchse-1`, `netzwerkstecker-1`, `rack-1`, `server-1`, `server-2`, `server-tower-1`, `stecker-1`,
  `stecker-2`, `usb-1`, `schloss-1`, `schloss-2`, `wolke-1` (schon in der App), `wolke-2`, `wolke-3`, `wind-1`,
  `ausrufezeichen-1`, `fragezeichen-1`. Siehe Entscheidung D4.
- Lizenz: `assets/teufel/LICENSE` gilt für alle `*.svg` dieses Ordners, deckt neue Dateien also ab. Im CD-Ordner
  gibt es keine eigene Lizenzdatei.
- Laden heute: `lib/teufelIcons.ts` importiert jede Datei einzeln (Vite-Standard). Unter 4 096 Byte inlined Vite
  sie als Data-URI ins JS (heute `blitz-1`, `wolke-1`, `flamme-1`, `fluegel-5`), die anderen werden eigene Dateien.
  Von den 43 neuen lägen 15 unter 4 kB (zusammen etwa 50 kB im JS). Der Service Worker cacht vorab alles, was auf
  `svg` endet (`vite.config.ts:70`).

### Änderung

1. Kopieren, Byte für Byte, nichts bearbeiten oder optimieren: alle 59 Dateien aus
   `/projects/Server Sachen/corporate-design/icons-neu/*.svg` nach `apps/web/src/assets/teufel/` (die 16 vorhandenen
   werden nicht neu geschrieben, nur verglichen). Vorher und nachher `sha256sum` gegen die Nextcloud-Kopie (WebDAV
   `GET` in ein leeres Verzeichnis unter `/tmp`, nur lesen). Prettier und ESLint dürfen die Dateien nicht anfassen:
   `.prettierignore` um `apps/web/src/assets/teufel/` ergänzen, falls nicht schon über `*.svg` ausgeschlossen
   (prüfen mit `pnpm prettier --check apps/web/src/assets/teufel`).
2. Prüfsummen festhalten: `docs/logo/teufel-icons.sha256` (Ausgabe von `sha256sum *.svg` im Ordner, sortiert,
   inklusive `muster-kachel.svg`). Der Ordner `assets/teufel/` selbst bleibt reine Zeichnungen plus `LICENSE`.
3. `lib/teufelIcons.ts` neu:
   ```ts
   const files = import.meta.glob<string>('@/assets/teufel/*-[0-9].svg', {
     query: '?url&no-inline',
     import: 'default',
     eager: true,
   });
   ```
   daraus `TEUFEL_ICONS: Record<TeufelIconName, string>` (Schlüssel = Dateiname ohne `.svg`) und
   `TEUFEL_ICON_NAMES` (sortiert). `TeufelIconName` bleibt ein Literal-Typ: eine Liste
   `const NAMES = ['asche-1', …, 'wolke-3'] as const` steht in der Datei, ein Vitest
   (`test/teufel-icons.test.ts`) prüft, dass `NAMES` genau den Dateien im Ordner entspricht und jede Datei
   `currentColor` enthält. `?no-inline` hält alle Zeichnungen als eigene Dateien aus dem JS; das JS trägt nur
   59 kurze URLs. Der Kommentar über doppelte Anführungszeichen in `url()` bleibt (schadet nicht).
4. Laden und Cache: Die Zeichnungen werden nur geladen, wenn eine Maske sie zeigt (Mehr, Galerie). Der Service
   Worker cacht weiter alle `svg` vorab: einmalig etwa 130 kB gzip mehr als heute (die 16 alten plus Kachel sind
   etwa 70 kB gzip), dafür funktioniert „Mehr“ offline auch ohne vorherigen Besuch. Kein Ausschluss aus dem
   Precache (der würde eine eigene Laufzeitroute brauchen und „Mehr“ offline leer lassen).
5. Verwendung bleibt wie heute: nur `MorePage` (Zuordnung unverändert) und das Muster (`muster-kachel.svg`).
   Skill, Regel „Devil drawings“: „all 59 drawings are in `assets/teufel/`; they appear only on `/more` and in the
   pattern until the user decides otherwise; show them only through `TeufelIcon`.“
6. Galerie: neuer Abschnitt „Teufel-Zeichnungen“ unter „Tokens“, drei Gruppen mit Überschrift (`ListHeading`):
   „Im Muster“ (die 20 aus `MUSTER_FT`), „Weitere“, „Avernus-Motive“ (die 24 oben; nur falls D4 sie aufnimmt).
   Raster `grid-cols-4`, je `TeufelIcon` `size-12 text-foreground` und darunter der Name in `text-micro`.
7. `docs/logo/README.md`, Abschnitt „Devil drawings“: Quelle `icons-neu/` (Avernus-Basis), Anzahl 59, Prüfsummen
   in `docs/logo/teufel-icons.sha256`, Laden mit `?no-inline`.

## 7. „Posen“ und „Mahlzeiten-Namen“: eine Komponente

### Befund

Beide Seiten pflegen eine Liste von Namen und sehen verschieden aus:

|           | `features/more/PosesPage.tsx`                                                                              | `features/more/MealNamesPage.tsx`                                                                                                                          |
| --------- | ---------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Aufbau    | eine Karte „Posen“, Zeilen `min-h-12` mit rotem Papierkorb, gestrichelter Knopf „Pose hinzufügen“ (`h-11`) | Karte „Standard-Namen“: vier `Input` mit Label „Mahlzeit 1“ bis „4“ und Knopf „Standard“; Karte „Eigene Namen“: Zeilen wie bei Posen, aber ohne Hinzufügen |
| Speichern | sofort, Löschen mit Rückgängig                                                                             | Standard-Namen per Fußleiste „Speichern“ mit `useSettingsForm` und `DiscardDialog`; eigene Namen sofort mit Rückgängig                                     |
| Neu       | `NameDialog`                                                                                               | nur über das Namensmenü im Tagebuch                                                                                                                        |
| Code      | Zeilen-Markup in beiden Dateien kopiert (`PosesPage.tsx:36`, `MealNamesPage.tsx:88`)                       |                                                                                                                                                            |

### Neue Komponenten

**`ItemRow`** (`components/ItemRow.tsx`): eine nicht tippbare Zeile in einer Karte mit Aktion am Ende. Props:
`{ title: ReactNode; subtitle?: ReactNode; leading?: ReactNode; trailing?: ReactNode; className?: string }`.
Rendert `<li>` mit `flex min-h-14 items-center gap-3 py-2 pr-2 pl-4`; Titel `min-w-0 flex-1 truncate font-medium`,
Unterzeile `text-xs text-muted-foreground`. Die Liste darum ist `<ul className="divide-y divide-border/70">`.
Galerie: Abschnitt „Listen“, Stück „ItemRow“. Skill: „A row in a card that does not open anything, with an action
at its end“.

**`EditableNameList`** (`components/EditableNameList.tsx`): eine Liste von Namen, die man umbenennt, löscht (mit
Rückgängig) und ergänzt. Sie rendert keine eigene Karte; sie steht in einem `Section` mit Titel. Props:

```ts
export function EditableNameList(props: {
  /** Accessible name of the list and the noun in dialog titles ("Pose", "Mahlzeit"). */
  noun: string;
  names: readonly string[];
  /** A second line per row ("Mahlzeit 1"), optional. */
  subtitle?: (name: string, index: number) => ReactNode;
  maxLength: number;
  /** Renames row `index`; without it the rows cannot be renamed. */
  onRename?: (index: number, name: string) => Promise<void>;
  /** Removes the name and returns how to put it back (for the undo toast); null = nothing removed. */
  onRemove?: (name: string) => Promise<(() => Promise<void>) | null>;
  /** Adds a name; 'full' disables nothing by itself, the caller passes `full`. */
  onAdd?: (name: string) => Promise<void>;
  /** The list has reached its maximum: the add button is disabled. */
  full?: boolean;
  /** Shown when `names` is empty (EmptyState compact). */
  empty: string;
}): JSX.Element;
```

Verhalten und Aussehen, für beide Seiten gleich:

- Zeile = `ItemRow`. Mit `onRename` ist der Titel ein Knopf (`RowButton`, Punkt 8.5) mit Stift `IconEdit`
  (`size-5`, grau) rechts; Tipp öffnet `NameDialog` („<noun> umbenennen“, `confirmLabel="Speichern"`,
  `defaultName` = Name, `maxLength`). Leerer oder unveränderter Name schließt ohne Schreiben.
- Mit `onRemove`: `Button variant="ghost" size="icon"` mit `IconDelete className="size-5 text-destructive"`,
  `aria-label` „„<Name>“ löschen“ (wie heute, E2E bleiben). Danach `notify.undo('„<Name>“ gelöscht', restore)`.
- Mit `onAdd`: unter der Liste `DashedAddButton` (Punkt 8.6) „<noun> hinzufügen“, `disabled={full}`; öffnet
  `NameDialog` („Neue <noun>“, `confirmLabel="Speichern"`, leer).
- Keine Umsortierung: keine der beiden Seiten bietet sie heute an, sie wird nicht gebaut.

Galerie: Abschnitt „Listen“, Stück „EditableNameList“ mit drei Namen in lokalem State (alle drei Aktionen).
Skill, Tabelle „Structure“: „An editable list of names (poses, meal names): `EditableNameList` in a `Section`“.

### Umstellung der beiden Seiten

- `PosesPage`: `Section title="Posen"` mit `EditableNameList noun="Pose" maxLength={30} full={poses.length >=
MAX_POSES}`, `onRemove` über `removePose`/`restorePose`, `onAdd` über `addPose` (bei `null` `notify.error`
  wie heute). Kein `onRename` (ein umbenannter Pose-Name träfe die Fotos nicht, die den alten tragen).
- `MealNamesPage`: kein Formular mehr, keine Fußleiste, kein `useSettingsForm`, kein `DiscardDialog`
  (Entscheidung D3). `Section title="Standard-Namen"` mit `EditableNameList noun="Mahlzeit"
subtitle={(_, i) => \`Mahlzeit ${i + 1}\`} maxLength={40} onRename`, das `saveStandardMealNames(db, names mit
  ersetztem Eintrag)`aufruft (behält`legacyMealNames`wie heute); danach`notify.success('Mahlzeit umbenannt')`.
Darunter, nur wenn die Namen von `DEFAULT_MEAL_NAMES`abweichen,`FooterRow`„Standard-Namen wiederherstellen“:
speichert`DEFAULT_MEAL_NAMES`und zeigt`notify.undo('Standard-Namen wiederhergestellt', …)`(setzt die vorigen
zurück).`Section title="Eigene Namen"`immer sichtbar:`EditableNameList noun="Name" maxLength={40}
  onRemove={removeOwnMealName/restoreOwnMealName} onAdd={addOwnMealName} full={own.length >= MAX_CUSTOM_MEAL_NAMES}
  empty="Noch keine eigenen Namen"`. Neu in `db/diaryMeals.ts`: `addOwnMealName(db, name)`(eine Transaktion,`saveSettings`mit`customMealNames`, gleiche Prüfung wie `ownMealNames`: kein Standardname, kein Duplikat,
höchstens `MAX_CUSTOM_MEAL_NAMES`), Vitest dazu in `test/diary-meals.test.ts`(oder der vorhandenen Datei zu`diaryMeals`).

### Weitere Zwillinge in den Einstellungen (nur benennen; die Umstellung aller Seiten ist ein späterer Auftrag)

1. Statische Zeilen mit Aktion in einer Karte, viermal von Hand: `TrashPage.tsx:176`, `:204`, `:231`, `:258`,
   `:292` (`min-h-14`/`min-h-16 px-4 py-2`), Geräte in `AccountPage.tsx:159` (`py-2` ohne eigenen Seitenabstand),
   „Letzte Abrufe“ in `StepsSettingsPage.tsx:149` (`px-4 py-2.5 text-sm`), Fehlerprotokoll `DataPage.tsx:236`.
   Ziel: `ItemRow` (diesmal gebaut).
2. Auswahl mit Bild auf „Aussehen“ dreimal anders: App-Icon als `ToggleGroup` mit Bildern
   (`AppearancePage.tsx:211`), Wochenleisten-Looks als `RadioGroup` mit umrandeten Karten (`:184`), Figuren als
   Kacheln mit `aria-pressed` (`SkinPicker.tsx:51`). Ziel: `ChoiceTiles` (Punkt 8.2, diesmal gebaut, Umstellung von
   App-Icon und Figuren in diesem Auftrag; Wochenleisten-Looks werden `ChoiceList` mit `preview`).
3. Löschen in einer Liste: Papierkorb 40 px mit Rückgängig (Posen, Namen) gegen X von 28 px mit Rückfrage
   (`UploadedSkins.tsx:148`). Die Rückfrage bleibt (Server-Löschung ohne Rückweg), das X wird Teil von
   `ChoiceTiles` mit 44 px Trefffläche.
4. Hinweiskasten von Hand: `AppearancePage.tsx:238` (`bg-muted p-3 text-xs`), Ziel `Callout`.
5. Vorschau-Kästen `AppearancePage.tsx:150`, `:171` (`rounded-lg bg-muted`, `aria-hidden`): bleiben Vorschauen,
   bekommen aber eine gemeinsame Komponente erst, wenn eine dritte entsteht.

## 8. Weitere fehlende Bausteine (Rest „Not yet done“)

### 8.1 `ChoiceChips` (Chips)

`components/ChoiceChips.tsx`. Props:

```ts
export function ChoiceChips<T extends string | number>(props: {
  label: string; // aria-label of the group
  options: readonly { value: T; label: string; ariaLabel?: string }[];
  value: T | null;
  onChange: (value: T | null) => void; // null only with `allowNone`
  /** A tap on the active chip takes it off (pose of a photo). */
  allowNone?: boolean;
  /** A dashed chip at the end ("+ Pose"). */
  add?: { label: string; onAdd: () => void };
  disabled?: boolean;
  className?: string;
}): JSX.Element;
```

Je Chip ein `Button` `variant` `default`/`secondary`, `aria-pressed`, Klasse `h-9 rounded-full px-3.5 text-sm`,
Trefffläche 44 px über `relative after:absolute after:inset-x-0 after:-inset-y-1 after:content-['']`; Gruppe
`flex flex-wrap gap-x-2 gap-y-2` (die Flächen berühren sich, überlappen nicht), `role="group"`. Der Zusatz-Chip
nutzt `dashedAddClass` mit `rounded-full` und `IconAdd size-4`. Nutzer: `DurationField` (Werte
`DURATION_CHIPS`, Beschriftung „N Min.“), `ScalePresets` (Prozent; heute ohne `rounded-full` und ohne
`aria-pressed`), `PoseChips` (`allowNone`, `add`), `PoseFilterChips` („Alle“ als `value: null` über eine Option
mit eigenem Schlüssel `'__all'`), `PreviewStep.tsx:85` und `ReviewStep.tsx:413` (Hinweis-Chips: Aktion statt
Auswahl, deshalb eigene Variante `ActionChips` in derselben Datei: `{ label; items: { label; onClick }[] }`,
ohne `aria-pressed`). Galerie: „Auswahl“, Stücke „ChoiceChips“ und „ActionChips“ (statt „Chips“). Skill: Zeile
„Filter above a list“ und neue Zeile „A few frequent values next to a field (durations, factors)“.

### 8.2 `ChoiceTiles` (Auswahl mit Bild)

`components/ChoiceTiles.tsx`. Props:

```ts
export function ChoiceTiles<T extends string>(props: {
  label: string; // aria-label of the radiogroup
  options: readonly {
    value: T;
    label: string;
    picture: ReactNode;
    busy?: boolean;
    onRemove?: () => void;
    removeLabel?: string;
  }[];
  value: T | null;
  onChange: (value: T) => void;
  columns?: 2 | 3; // default 3
  /** A last tile that adds an option (file picker of the skins). */
  add?: { label: string; picture: ReactNode; accept: string; onFile: (file: File) => void; busy?: boolean };
}): JSX.Element;
```

Radix `RadioGroup` (Pfeiltasten), Kachel `rounded-lg border p-3 pb-2.5 text-sm font-semibold`, gewählt
`border-primary ring-1 ring-primary`, Bild oben (`h-16`), Name darunter. Entfernen: runder Knopf oben rechts,
sichtbar 28 px, Trefffläche 44 px (`after:-inset-2`). `add` nutzt `FileInput` (8.8). Nutzer: `SkinPicker` +
`UploadedSkins` (Figuren), App-Icon auf „Aussehen“ (`columns={2}`, `label="App-Icon"`, Optionen heißen wie heute
„Wie die App“, „Hell“, „Dunkel“: `appearance.spec.ts:67` bleibt). Galerie: „Auswahl“, Stück „ChoiceTiles“ mit
drei Kacheln aus `TeufelIcon`. Skill: „One of a few options shown as a picture (app icon, assistant figure)“.

`ChoiceList` bekommt zusätzlich `preview?: ReactNode` je Option (unter Titel und Erklärung, volle Breite) und
Pfeiltasten (Roving `tabIndex`: nur die gewählte Option ist im Tab-Weg, Pfeil hoch/runter wählt die nächste).
Nutzer: Wochenleisten-Looks (`AppearancePage.tsx:184`, `aria-label` „Zeichen in der Wochenleiste“ bleibt).

### 8.3 `MacroPlanPicker`

Die Karten (`components/MacroPlanPicker.tsx:116` bis `145`, `role="radio"` von Hand) werden `ChoiceList`
(`label="Makro-Verteilung"`, Optionen die fünf `MACRO_PRESETS` plus „Eigene“, Erklärung = `hint`). Die Komponente
steht dann randlos im `Section`: `GoalsPage.tsx:256` und `OnboardingPage.tsx:353` entfernen ihr `px-4` um den
Picker; der Picker selbst setzt `px-4 pb-4` um den Ergebnisblock und den Knopf. „Eigene“ (Entscheidung D2,
Standard): statt der zwei Schieber zwei `NumberField`, „Eiweiß“ `unit="g/kg"` `maxDecimals={1}` (0,8 bis 3,0) und
„Fett“ `unit="%"` `integer` (20 bis 40), Fehler unter dem Feld wie üblich; danach ist `ui/slider` nur noch in
`TimelapseView`. Galerie: unter „Auswahl“ das Stück „MacroPlanPicker“ (mit 80 kg, 2 300 kcal).

### 8.4 Wochentage der Ziele

`components/WeekdayPicker.tsx`: `{ label: string; value: number; onChange: (i: number) => void;
sub: (i: number) => string }` (0 = Montag). Radix `ToggleGroup type="single"` (Pfeiltasten), sieben gleich breite
Zellen `h-14 rounded-md border`, Kürzel `text-xs` und darunter `sub(i)` `tabular text-sm font-semibold` (heute
`text-xs font-semibold`, wird größer), gewählt `bg-primary text-primary-foreground`, `aria-label` je Zelle
„Montag, 2 300 kcal“ wie heute. Ersetzt `GoalsPage.tsx:166` bis `184`. Galerie: „Auswahl“, Stück
„WeekdayPicker“. Skill: „Which weekday a form below edits“.

### 8.5 `RowButton`, `RowToggle`

In `components/tappable.tsx`:

- `RowButton`: `(props: ComponentProps<'button'>) => <button type="button" className={cn(rowClass, 'w-full
text-left', className)} … />`. Ersetzt rohe Knöpfe mit `rowClass`: `BolusRow.tsx:41`, `BolusPanel.tsx:187`,
  `ProgressPage.tsx:189`, `MealLogView.tsx:205`, `TrainingSearchPage.tsx:148`, `ExerciseCard.tsx:294`,
  `TrainingRow.tsx:42`, `CreatinePage.tsx:90`, `QueueList.tsx:106`.
- `RowToggle`: `{ expanded: boolean; onToggle: () => void; controls?: string; label: string; children:
ReactNode; className?: string }`, `aria-expanded`, `text-xs text-muted-foreground`, `IconExpand size-3.5`
  gedreht. Ersetzt `MealCard.tsx:716` (die Trefffläche über `before:` bleibt als `className`).

Galerie: „Aufbau“, Stücke „RowButton“ (statt des rohen Beispiels `DesignPage.tsx:335`) und „RowToggle“.

### 8.6 `DashedAddButton`, `PhotoButton`, `ShutterButton`

- `DashedAddButton` (`components/tappable.tsx`): `ComponentProps<'button'> & { icon?: ReactNode }`,
  `dashedAddClass h-11`, `IconAdd size-4` als Standard. Ersetzt `PosesPage.tsx:50` (dann in
  `EditableNameList`) und alle anderen `button` mit `dashedAddClass`.
- `PhotoButton` (`components/PhotoButton.tsx`): `ComponentProps<'button'> & { zoom?: boolean; state?: 'pressed'
| 'current'; selected?: boolean }` mit Fokusring, `rounded-md` (Vorschau) oder per `className`; `zoom` setzt
  `cursor-zoom-in`. Ersetzt `Lightbox.tsx:234`, `VerlaufView.tsx:864`, `:891`, `GalleryView.tsx:114`,
  `CompareView.tsx:135`, `:152`, `progress/photos/PhotoPage.tsx:109`.
- `ShutterButton` (`components/ShutterButton.tsx`): der runde Auslöser (heute zweimal kopiert,
  `features/ai/CameraStep.tsx:90` und `components/PhotoCaptureSheet.tsx:191`), Props `{ onClick; disabled?;
label: string }`.

### 8.7 `ListHeading`, `SearchField`

- `ListHeading` (`components/Page.tsx`): `{ children: ReactNode; action?: ReactNode; className?: string }`, rendert
  `<h2 className="flex items-center justify-between px-1 pt-2 pb-2 text-sm font-semibold text-muted-foreground">`.
  Ersetzt `AddFoodPage.tsx:422`, `:450`, die Versalien in `TrainingSearchPage.tsx:358` (keine Versalien mehr), die
  Überschriften von `RowList caption`, `ChipRow caption` (`TrainingSuggestions.tsx:58`) und „Zuletzt hier“ in
  `MealSuggestions`. Galerie: „Listen“. Skill: „A heading over a list outside a card“.
- `SearchField` (`components/SearchField.tsx`): `{ label: string; value: string; onChange: (v: string) => void;
placeholder?: string; autoFocus?: boolean; className?: string }`. `Input type="search"` mit `inputMode`,
  `enterKeyHint="search"`, `autoComplete="off"`, `autoCorrect="off"`, `autoCapitalize="none"`,
  `spellCheck={false}`, `aria-label={label}`, Lupe `size-4` links (`pl-9`). Ersetzt `AddFoodPage.tsx:279` bis
  `300`, `TrainingSearchPage.tsx:225` bis `243`, `TrashPage.tsx:152` bis `168`; der Papierkorb setzt ihn in
  `headerExtra` (E13). Die `aria-label`-Texte bleiben, `food-search.spec.ts` bleibt. Galerie: „Text“. Skill:
  „Searching a list: `SearchField` in `headerExtra`“.

### 8.8 Rohe `<input>`, `<textarea>`

- `FileInput` (`components/FileInput.tsx`): `{ ref: Ref<HTMLInputElement>; accept: string; multiple?: boolean;
capture?: 'environment'; onFiles: (files: File[]) => void; disabled?: boolean }`, versteckt (`sr-only`,
  `aria-hidden`, `tabIndex={-1}`), setzt `value = ''` nach jeder Wahl. Ersetzt `CameraStep.tsx:110`, `:129`,
  `MealEditor.tsx:401`, `DataPage.tsx:206`, `SkinPicker.tsx:125` (dann in `ChoiceTiles add`).
- `UsernameHint` (`components/UsernameHint.tsx`): `{ email: string }`, das versteckte Feld für Passwortmanager
  (`AccountPage.tsx:114`).
- `AssistantButton.tsx:431` (`textarea`): `Textarea autoGrow` mit den heutigen Klassen.

### 8.9 Zeitraffer

`TimelapseView.tsx:189` bis `207` (Pose-`Select`) wird `PoseFilterChips` wie in Vergleich und Galerie;
`TimelapseView.tsx:177` (Tempo-`Select`, drei Werte) wird `ToggleGroup type="single" variant="outline"`
(`aria-label="Tempo"`). `desktop-verlauf.spec.ts:131` wählt dann `getByRole('radio', { name: … })` statt der
Combobox.

### 8.10 Sonstige rohe Knöpfe in `features/**` (Zielkomponente je Stelle)

| Stelle                                                                                                       | wird                                                                                                              |
| ------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------- |
| `QuickEntryFields.tsx:124`, `ReviewStep.tsx:579`, `:592`, `GoalsPage.tsx:238`, `HistoryPage.tsx:240`, `:245` | `TextLink` (`inline` wo im Satz)                                                                                  |
| `CustomFoodPage.tsx:478` (großer Knopf „Etikett fotografieren“)                                              | `Button variant="outline" size="lg"` mit zweiter Zeile; die Karte mit Hover wird nicht nachgebaut                 |
| `MealCard.tsx:224` (Uhrzeit über der Mahlzeit)                                                               | `InlineTarget`                                                                                                    |
| `TrainingChips.tsx:41`, `MealSuggestions.tsx:128` (Vorschlags-Kacheln)                                       | `SuggestionTile` (`components/SuggestionTile.tsx`, `{ title; detail; icon?; onClick; ariaLabel }`, heutige Optik) |
| `AssistantButton.tsx:289`, `:295`, `:378`, `:390`, `:481`                                                    | bleiben (eigene Figur des Assistenten); Datei als Ausnahme in der Lint-Regel mit Begründung                       |
| `HistoryPage.tsx:300` (Abspielen)                                                                            | `Button variant="outline" size="icon" className="rounded-full"`                                                   |
| `UploadedSkins.tsx:148` (X)                                                                                  | `ChoiceTiles onRemove`                                                                                            |
| `PoseChips.tsx:45`                                                                                           | `ChoiceChips add`                                                                                                 |

### 8.11 Lint gegen rohe Elemente

`eslint.config.js`, Block „Inputs with one home“ (`features/**/*.tsx`): `no-restricted-syntax` zusätzlich
`JSXOpeningElement[name.name=/^(button|input|textarea|select)$/]` mit der Meldung „Build from components/: Button,
RowButton, TextLink, ChoiceChips, PhotoButton, FileInput, SearchField, Textarea. Nothing fits: propose a component
(skill design-system).“ Ausnahme: `features/assistant/AssistantButton.tsx` (eigener `files`-Block, Kommentar
„the assistant's own figure is a component of its own“). Die Galerie (`features/design/**`) wird aus den
`ignores` aller Design-Regeln genommen: sie muss selbst den Regeln folgen. Danach ist auch `<label>` als Knopf nicht
mehr nötig (`SkinPicker.tsx:116`).

### 8.12 Kontrasttest (E36)

`apps/web/test/contrast.test.ts` (Vitest, Node): liest `src/index.css`, zerlegt `:root` und `:root.dark`
(`--name: wert;`), löst `var()` auf, rechnet `oklch` über OKLab in lineares sRGB um (keine neue Abhängigkeit; die
Rechnung steht im Test, etwa 30 Zeilen) und `color-mix`/Alpha über OKLab. Paare als Tabelle im Test, je Thema:

- Text 4,5 : 1: `foreground` und `muted-foreground` auf `background`, `card`, `muted`, `accent`;
  `primary-foreground` auf `primary`; `destructive-foreground` auf `destructive` (hell) und auf `destructive` zu
  60 % über `card` (dunkel, wie `dark:bg-destructive/60`); `bolus-foreground` auf `bolus`; `primary`,
  `destructive`, `good-text`, `warn-text`, `over`, `over-good`, `exercise-text`, `strip-over-num` auf `card`,
  `background`, `muted`; `on-photo`, `on-photo-muted` auf `photo-bg`, `photo-surface`.
- Bedienelemente 3 : 1: `input` gegen `card`, `background`, `muted`; `ring` gegen `card`; `primary` gegen `card`.
- Ausdrücklich ausgenommen (im Test mit Grund): `border`, `input-fill` (Trennlinie und Füllung, nicht die Grenze
  eines Bedienelements), `carbs`, `warn`, `good` als Fläche (Grafik mit Zahl daneben).

Heute gemessen (mit derselben Rechnung) fallen durch: hell `over` auf `muted` 4,12, `warn-text` auf `muted` 4,40,
`over-good` auf `muted` 4,34, `input` gegen `muted` 2,95; dunkel `primary` auf `muted` 4,14, `destructive` auf
`muted` 4,27, `over-good` auf `muted` 4,06, `input` gegen `muted` 2,73. Neue Werte (alle anderen Paare bleiben
bestanden, `primary-foreground` auf `primary` dunkel steigt von 5,41 auf 5,97):

| Token           | hell                   | dunkel                 |
| --------------- | ---------------------- | ---------------------- |
| `--over`        | `oklch(0.555 0.19 27)` | unverändert            |
| `--warn-text`   | `oklch(0.54 0.15 65)`  | unverändert            |
| `--over-good`   | `oklch(0.52 0.13 155)` | `oklch(0.63 0.13 155)` |
| `--input`       | `oklch(0.63 0.01 60)`  | `oklch(0.545 0.01 40)` |
| `--primary`     | unverändert            | `oklch(0.665 0.17 25)` |
| `--destructive` | unverändert            | `oklch(0.665 0.19 27)` |

Die Kalorien- und Makro-Farben der Diagramme sind mit dem Dataviz-Prüfer abgestimmt; `--over` ändert sich hell um
0,025 in der Helligkeit, danach `--strip-over-*` (abgeleitet) in der Galerie ansehen.

### 8.13 Tippziel- und Kontrasttest auf `/design` (E37)

Neue Spec `e2e/design-system.spec.ts` (Projekt `chromium-iphone`; zusätzlich in `webkit-iphone` aufnehmen, indem
`testMatch` dort `/ios-layout|design-system/` wird):

1. Registrieren, `/design` öffnen, alle sichtbaren Bedienelemente sammeln:
   `button, a[href], input:not([type=hidden]), textarea, [role=radio], [role=tab], [role=switch], [role=checkbox],
[role=slider], [role=combobox]`, ohne Elemente in `[data-tap-exempt]`.
2. Je Element die Trefffläche prüfen: ist die Box mindestens 44 × 44, gut. Sonst an vier Punkten (Mitte ± 22 px
   waagrecht und senkrecht, auf den Bildschirm begrenzt) `document.elementFromPoint` aufrufen; jeder Punkt muss das
   Element selbst oder ein Kind treffen. So zählen `after:`-Flächen (Chips, `InlineTarget`) mit.
3. Ausnahmen nur mit `data-tap-exempt="inline"` (Textlink mitten in einem Satz, WCAG 2.5.8 Ausnahme), im Skill
   genannt.
4. `@axe-core/playwright` mit nur `color-contrast` auf `/design`, einmal hell, einmal dunkel (Galerie-Umschalter
   oben); keine Verstöße.
5. Bei Fehlern die Liste der Elemente mit Name und Größe ausgeben.

Erwartete Funde, die in den Blöcken vorher behoben sind: Chips (8.1), `ToggleGroup` (Punkt 4), `NutrientEditor`
Felder `h-9` (Punkt 5), `Checkbox` 20 px (in der Galerie und überall im `label` mit Zeile: die Galerie zeigt die
Checkbox in einer `label`-Zeile `min-h-11`, die mitzählt), Entfernen-X der Figuren (8.2), `RadioGroupItem` in der
Galerie (Zeile `min-h-11` als `label`).

### 8.14 CLAUDE.md kürzen

Absätze, die der Skill jetzt trägt, werden in `CLAUDE.md` auf einen Satz mit Verweis gekürzt:

- „Tappable elements that are not a `Button` …“ (Komponenten, Pfeilgrößen, Lint): ersetzt durch „Tappable
  elements, rows, links, chips: skill `design-system` (`components/tappable.tsx`).“
- „Page primary action …“: „Primary action, saving for reuse, leaving an editor: skill `design-system`;
  `useBlocker`/`useSettingsForm` mechanics stay here:“ und nur der Satz zu `shouldBlockFn` und `MealLogView` bleibt.
- „Wording: …“ und „No explanation texts …“: in den Skill (Abschnitt „Words“ und neue Regel „No explanation texts“
  mit dem Wortlaut der heutigen CLAUDE.md), dort ein Verweis.
- „Dialogs sit at the top of the visual viewport …“: in den Skill (Zeile „A dialog with a form“).
- „Numbers/dates via `src/lib/format.ts` …, decimal input via `NumberField`“: Satz zu `NumberField` in den Skill.
- „Lists: `SwipeToDelete` …“: der erste Satz (Wischen mit Rückgängig, `onPage`) in den Skill; Papierkorb und
  Zwischenablage bleiben (Fachlogik).
- „Food amounts use one component …“: der erste Satz bleibt als Verweis, die Mechanik des Rädchens bleibt
  (Code-Wissen, nicht Designregel).
- „Typography: no em or en dashes …“ bleibt (Nutzerregel).

## Reihenfolge der Arbeit

Jeder Block endet mit `pnpm lint`, `pnpm typecheck`, `pnpm --filter @ft/web test` grün; danach ein Commit je Block
(Englisch, mit Co-Authored-By), sobald der Nutzer Commits freigibt. Vorschlag dafür: die Blöcke 1 bis 3 der
Bestandsaufnahme zuerst als eigener Commit („Design system blocks 1 to 3“), damit die Fehlerbehebungen getrennt
sichtbar sind.

**Block A: Fehler und Größen (Punkte 2, 3, 4)**

1. `index.css` Zeitfeld-Regel; `TimeField size="lg"`, `MealTimeDialog`.
2. `ComputedValueField` (`note` optional, kein leerer Absatz), Vitest, Galerie-Beispiele.
3. Schriftstufen `text-caption`, `text-title`, `text-stat-md`, `text-stat-xl` in `index.css`, Zuordnung der
   13 Stellen, Lint-Meldung, Galerie „Schrift“, Skill-Zeile „Text sizes“.
4. `Callout` (`p-4`, Icon `size-5`), `ChoiceList` (`text-sm`), `SwitchRow` (`py-3`).
5. `ui/toggle.tsx` Größen, Überschreibungen entfernen, `size="lg"` an den vier Stellen, Zeitraum-Umschalter.
6. `ChoiceChips`, `ActionChips` und ihre Nutzer (8.1); Galerie.

**Block B: Rundungen (Punkt 5)**
Tokens, Codemod, `components/ui`, Lint-Muster, Galerie, Skill.

**Block C: Bibliothek vervollständigen (Punkte 7, 8.2 bis 8.10)**

1. `ItemRow`, `RowButton`, `RowToggle`, `DashedAddButton`, `ListHeading`, `SearchField`, `FileInput`,
   `UsernameHint`, `PhotoButton`, `ShutterButton`, `SuggestionTile`; Galerie-Abschnitt „Listen“; Skill-Zeilen.
2. `EditableNameList`, `addOwnMealName` mit Vitest, Umstellung `PosesPage`, `MealNamesPage`.
3. `ChoiceTiles`, `ChoiceList preview` und Pfeiltasten; `SkinPicker`, `UploadedSkins`, `AppearancePage`
   (App-Icon, Wochenleisten-Looks, Hinweis als `Callout`).
4. `MacroPlanPicker` (ChoiceList, Felder statt Schieber), `WeekdayPicker`, Zeitraffer (8.9).
5. Alle Stellen aus 8.5, 8.6, 8.8, 8.10 umstellen.

**Block D: Zeichnungen (Punkt 6)**
Kopieren mit Prüfsummen, `teufelIcons.ts` mit `import.meta.glob`, Vitest, Galerie-Abschnitt, README, Skill.
Danach `pnpm --filter @ft/web build` und in `dist/assets` prüfen: 59 Zeichnungen als eigene Dateien, keine
`data:image/svg+xml` der Zeichnungen im JS (`grep -c "data:image/svg" dist/assets/*.js` gleich wie vorher ohne
Zeichnungen).

**Block E: Durchsetzen (8.11 bis 8.14)**

1. Lint gegen rohe Elemente, Galerie unter die Regeln, Ausnahme Assistent.
2. `test/contrast.test.ts`, neue Token-Werte.
3. `e2e/design-system.spec.ts`, `webkit-iphone`-`testMatch`, neuer Test in `ios-layout.spec.ts`.
4. Skill: Tabelle um alle neuen Komponenten, Radien, Schriftstufen, Zeichnungen, Ausnahmen (`data-tap-exempt`,
   Checkbox 5 px), Abschnitt „Not yet done“ löschen, „Enforced“ um rohe Elemente, Kontrast- und Tippzieltest
   ergänzen. `CLAUDE.md` kürzen (8.14).
5. Die betroffenen E2E-Specs laufen lassen (nur diese, nicht die ganze Suite): siehe unten. Danach einmal
   `pnpm e2e` ganz.

## E2E-Specs, die sich ändern

| Spec                          | Stelle                 | Änderung                                                                                                                                                                                            |
| ----------------------------- | ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `e2e/day-meals.spec.ts`       | `:554` bis `:557`      | nach dem Löschen bleibt die Karte „Eigene Namen“ sichtbar: statt `heading … toBeHidden()` prüfen, dass `getByText('Noch keine eigenen Namen')` sichtbar ist                                         |
| `e2e/day-meals.spec.ts`       | `:569` bis `:572`      | Umbenennen: `getByRole('button', { name: /^Frühstück/ })` (Zeile „Mahlzeit 1“), Dialog „Mahlzeit umbenennen“, Feld füllen, „Speichern“; keine Navigation nach `/more` mehr, danach `page.goto('/')` |
| `e2e/meals-goals.spec.ts`     | `:719` bis `:731`      | Schieber „Eiweiß“ wird Feld: `getByLabel('Eiweiß')` füllen (`1,9`, `3`, `0,8`) und `toHaveValue` statt `aria-valuenow`                                                                              |
| `e2e/meals-goals.spec.ts`     | `:716`, `:718`, `:732` | bleiben (ChoiceList hat `role="radio"`, Name enthält Titel und Erklärung)                                                                                                                           |
| `e2e/desktop-verlauf.spec.ts` | `:131`                 | Tempo als `radio` statt `combobox`                                                                                                                                                                  |
| `e2e/progress-photos.spec.ts` | `:87` bis `:105`       | bleibt, wenn die Namen gleich bleiben (`„Hinten“ löschen`, Zusatz-Chip „Pose“); nach Block C laufen lassen                                                                                          |
| `e2e/diary-training.spec.ts`  | `:141`, `:144`         | bleibt (`aria-pressed` an den Dauer-Chips); laufen lassen                                                                                                                                           |
| `e2e/appearance.spec.ts`      | `:67` bis `:105`       | bleibt (`radiogroup` „App-Icon“, `radio` „Hell“); laufen lassen                                                                                                                                     |
| `e2e/food-search.spec.ts`     | Suchfeld               | bleibt (`aria-label` gleich); laufen lassen                                                                                                                                                         |
| `e2e/ios-layout.spec.ts`      | neu                    | Test aus Punkt 2                                                                                                                                                                                    |
| `e2e/design-system.spec.ts`   | neu                    | Punkt 8.13                                                                                                                                                                                          |
| `playwright.config.ts`        | `webkit-iphone`        | `testMatch: /ios-layout                                                                                                                                                                             | design-system/` |

## Prüfung auf WebKit

WebKit für Playwright liegt in `/ms-playwright` (`PLAYWRIGHT_BROWSERS_PATH`); `pnpm exec playwright install webkit`
meldet ihn als vorhanden. Ablauf:

1. `pnpm --filter @ft/web build`, API mit `WEB_DIST` auf einem eigenen Port starten wie `pnpm e2e` es tut (nicht den
   Server auf :3000 eines anderen Prozesses anhalten).
2. `pnpm --filter @ft/web exec playwright test --project=webkit-iphone` (nur `ios-layout` und `design-system`).
3. Zusätzlich Bildschirmfotos mit einem kleinen Skript (Muster: `/tmp/ds-check/measure.cjs` dieser Prüfung, lädt
   `@playwright/test` über `require.resolve(…, { paths: ['apps/web'] })`, Profil `devices['iPhone 15']`) von
   `/design` (Abschnitte „Datum, Zeit, Dauer“, „Mengen und Zahlen“, „Auswahl“, „Listen“), `/settings/poses`,
   `/settings/meals`, `/sport/running?date=<heute>`, Kreatin-Dialog leer, Foto-Zeitdialog; mit den Bildern vor
   Block A vergleichen.
4. Grenze: WebKit unter Linux hat die Eigenbreite der iOS-Datums- und Zeitfelder nicht; der Test prüft deshalb
   den berechneten Stil. Abnahme der Felder durch den Nutzer auf dem iPhone (Browser und Home-Bildschirm).

## Offene Entscheidungen

- **D1 Schriftstufen.** Vier neue Stufen (`text-caption` 13, `text-title` 20, `text-stat-md` 24, `text-stat-xl`
  36), damit nichts kleiner wird. Alternative: keine neuen Stufen, jede betroffene Stelle geht eine Stufe
  **höher** (13 px auf `text-sm` 14, Namen als Überschrift auf `text-stat` 20, 24 px auf `text-stat-lg` 30, 36 px
  bleibt dann als einzige Ausnahme frei geschrieben). Standard: die vier neuen Stufen.
- **D2 „Eigene“ Makro-Verteilung.** Zwei Zahlenfelder (g/kg, %) statt der Schieber, wie überall sonst. Alternative:
  Schieber bleiben als einzige Ausnahme. Standard: Zahlenfelder.
- **D3 Mahlzeiten-Namen ohne Formular.** Standard-Namen werden wie Posen einzeln per Dialog umbenannt und sofort
  gespeichert; „Speichern“ in der Fußleiste und die Rückfrage beim Verlassen entfallen; eigene Namen lassen sich auf
  der Seite auch hinzufügen. Alternative: die vier Felder mit „Speichern“ bleiben und nur die eigenen Namen nutzen
  `EditableNameList` (dann sehen die Seiten weiter verschieden aus). Standard: ohne Formular.
- **D4 Welche Zeichnungen.** Alle 59, auch die 24 IT-Motive, die der CD-Leitfaden Avernus vorbehält, und alle unter
  der Lizenz im öffentlichen Repository (Annabells Einverständnis vom 2026-12-15 muss den ganzen Satz decken).
  Alternative: nur die 35 Nicht-IT-Motive. Standard: alle 59, wie beauftragt; in der Galerie als eigene Gruppe
  „Avernus-Motive“.
