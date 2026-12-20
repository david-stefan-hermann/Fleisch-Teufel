# Designsystem: Bestandsaufnahme

Stand 2026-12-18, Commit 3ffa250. Schritt 1 von 3 (Bestandsaufnahme, Entscheiden, Festschreiben). Diese Datei
ändert nichts an der App. Sie listet pro Kategorie, was es heute gibt, wo es sich widerspricht und welche
Entscheidung offen ist (E1 bis E34, jeweils mit Vorschlag). Pfade relativ zu `apps/web/src/`.

Ziel des Ganzen: eine Komponente pro Aufgabe, Lint verbietet den Weg daran vorbei, ein Hook prüft jede
Bearbeitung, ein Skill `design-system` ersetzt die verstreuten Absätze der CLAUDE.md, eine Galerie-Seite
`/design` zeigt jedes Element echt gerendert.

## Was schon stimmt

- Eine Schriftart (Inter Variable, selbst gehostet), keine Emojis, kein `transition-all`, keine Motion-Bibliothek.
- Jede Seite außer Login nutzt `Page`; keine Seite baut Kopfzeile, Zurück-Knopf oder Fußleiste selbst.
- Kein `router.history.back()` an den Helfern vorbei (`goBackOr`, `returnToDiary`, `returnFromInto`).
- Kein rohes `type="number"`, kein natives `<select>`: Zahlen laufen über `NumberField`.
- Diagramme lesen ihre Farben aus den Tokens.
- Zeilen: `rowClass` und Verwandte aus `tappable.tsx` an 79 Stellen, `SwipeToDelete` an 16.

## 1. Eingaben

### Datum

| Weg                                    | Stellen                                               |
| -------------------------------------- | ----------------------------------------------------- |
| `Input type="date"` sichtbar mit Label | Kreatin-Dialog, Profil, Onboarding, `PhotoTimeDialog` |
| dasselbe Feld hinter „Datum ändern“    | Gewichtsdialog (`ProgressPage.tsx:464`)               |
| unsichtbares rohes Feld über dem Titel | Tagebuch (`DiaryPage.tsx:91`)                         |

`max` (heute) fehlt im Profil (Geburtsdatum) und im Kreatin-Dialog, ist aber im Onboarding für dasselbe Feld gesetzt.

- **E1** Eine Komponente `DateField` (natives Feld, Label, `max` heute als Standard). Vorschlag: ja, alle vier
  sichtbaren Stellen und der Gewichtsdialog nutzen sie; der Gewichtsdialog zeigt das Feld immer. Das Tagebuch
  behält den Titel als Auslöser, aber über dieselbe Komponente (Variante `trigger`).

### Uhrzeit

| Weg                                     | Stellen                       |
| --------------------------------------- | ----------------------------- |
| `Input type="time"`                     | `PhotoTimeDialog`, Erinnerung |
| zwei Rädchen (Stunde, Minute) im Dialog | `MealTimeDialog`              |
| Auswahlliste mit Stunden                | Tagesbeginn                   |

- **E2** Eine Uhrzeit-Eingabe. Vorschlag: natives Feld als `TimeField` überall (du hast die Rädchen bei den
  Fotos abgelehnt); `MealTimeDialog` behält „Tag / Nacht auf“, verliert die Rädchen. Tagesbeginn bleibt eine
  Auswahlliste, weil es nur volle Stunden 0 bis 8 gibt.

### Dauer

`DurationWheel` (Rädchen, „Genau eingeben“ blendet ein Feld ein) für Trainings; `NumberField` in Tagen im Kreatin-Dialog.

- **E3** Rädchen mit Feld: `AmountEditor` zeigt das Feld immer, `DurationWheel` versteckt es hinter einem Knopf.
  Vorschlag: Feld immer sichtbar, wie bei den Mengen. Tage bleiben ein `NumberField` (andere Größe, kein Rädchen).

### Mengen

| Weg                                                                | Stellen                                                                            |
| ------------------------------------------------------------------ | ---------------------------------------------------------------------------------- |
| `AmountEditor`                                                     | Lebensmittel eintragen, KI-Prüfung, `IngredientCard` (Meal-Editor, Gruppen-Editor) |
| `TotalAmount` (Prozent, 25 bis 300 %, Schnellfaktoren, Gramm-Feld) | Gruppen-Editor, KI-Prüfung, Meal-Editor                                            |
| eigener Schieber (Faktor 0,5 bis 2, „1,0×“) plus Gramm-Feld        | Meal eintragen (`MealLogView.tsx:269`)                                             |
| `NumberField` Gramm                                                | eigene Portion (zwei Stellen), Portionsgröße, Gewicht nach dem Kochen              |

- **E4** `MealLogView` auf `TotalAmount` umstellen. Vorschlag: ja.
- **E5** „Eigene Portion“ gibt es als Dialog (`FoodLogPage.tsx:497`) und als Zeile im Editor
  (`CustomFoodPage.tsx:406`). Vorschlag: beide bleiben (Dialog beim Eintragen, Zeile im Editor), teilen sich aber
  ein Feldpaar `PortionFields`.

### Zahlen

`NumberField` an 34 Stellen, `ComputedValueField` (berechnet oder eigener Wert) an 2, `TapeMeasure` für das Gewicht.
Einheit im Feld (Onboarding, Schnelleingabe) oder daneben (`unitAfter`, Ziele). Gewicht im Onboarding nur als Feld.

- **E6** Einheit immer im Feld oder immer daneben. Vorschlag: im Feld.
- **E7** Gewicht im Onboarding. Vorschlag: bleibt ein Feld (das Maßband braucht einen Startwert).

### Eine aus mehreren Optionen

| Weg                         | Stellen                                                         |
| --------------------------- | --------------------------------------------------------------- |
| `ToggleGroup`               | 20 (Geschlecht, Intensität, Zeiträume, Aussehen, Ansichten)     |
| `Select`                    | 10 (Aktivität, Ziel, Raster, Kennzahl, Ziel-Mahlzeit, Kandidat) |
| `RadioGroup`                | 3, in zwei Stilen (Zeilen, Karten mit Rahmen)                   |
| rohe Karten `role="radio"`  | Onboarding (Aktivität, Ziel), `MacroPlanPicker`                 |
| rohe Kacheln `aria-pressed` | `SkinPicker`                                                    |
| Chips                       | `PoseChips`, `PoseFilterChips`, `ScalePresets`                  |
| `Tabs` als Filter           | Lebensmittelsuche, Trainingssuche                               |
| eigene `role="tab"`-Knöpfe  | Wochentage in den Zielen                                        |
| `DropdownMenu` als Auswahl  | `HeaderMealPicker`, `MealNameMenu`                              |

Gleiche Daten, zwei Wege: Aktivität und Ziel (Karten im Onboarding, Liste im Profil); Ziel-Mahlzeit (`Select` in
drei Formularen, Dropdown im Kopf von `/photo`); Pose (Chips, in der Zeitraffer-Ansicht eine Liste).

- **E8** Regel, wann welches Element. Vorschlag: bis 4 kurze Optionen `ToggleGroup`; mehr oder lange Texte
  `Select`; Optionen, die eine Beschreibung brauchen, eine gemeinsame `ChoiceCard`; Filter über einer Liste
  Chips (`ChoiceChips`); Suchbereiche bleiben `Tabs`. `RadioGroup` nur in Dialogen mit zwei Wegen.
- **E9** Aktivität und Ziel im Profil. Vorschlag: `ChoiceCard` wie im Onboarding (die Beschreibung fehlt im Profil).
- **E10** Wochentage in den Zielen, Pose in der Zeitraffer-Ansicht, `SkinPicker`: auf die Elemente aus E8 umstellen.

### An/aus

`Switch` an 7 Stellen (Label auf drei Arten angebunden, die Zeile jedes Mal von Hand gebaut), `Checkbox` an 2
(Mehrfachauswahl), Knöpfe mit `aria-pressed` an 5.

- **E11** Eine Komponente `SwitchRow` (Zeile mit Label und Schalter). Vorschlag: ja. `Checkbox` nur für
  Mehrfachauswahl, `aria-pressed`-Knöpfe nur für Werkzeuge (Lampe, Auge).

### Text

`Input` an 12 Stellen, `HintField` an 4, `Textarea` direkt an 2 (Trainingsnotiz, Tagesnotiz), ein rohes
`<textarea>` im Assistenten. Suchfeld dreimal, zweimal in `headerExtra`, im Papierkorb im Inhalt.

- **E12** Mehrzeiliger Text. Vorschlag: `Textarea autoGrow` überall; `HintField` bleibt der Sonderfall mit Zähler.
- **E13** Eine Komponente `SearchField`, immer in `headerExtra`. Vorschlag: ja.

### Rohe Elemente

52 rohe `<button>` in 36 Dateien, 8 rohe `<input>` (6 Dateiauswahl, das Datum im Tagebuch, ein versteckter Benutzername).
Die Knöpfe fallen in wenige Gruppen: Aufklapper von Zeilen (5), Vorschaubilder (7, teils `aria-pressed`, teils
`aria-current`), Chips (4), Wahlkarten (4), Textlinks ohne `TextLink` (6), Kamera-Auslöser (2), Assistent (5), Rest.

- **E14** Rohe `<button>` und `<input>` außerhalb von `components/` per Lint verbieten. Vorschlag: ja, nach dem
  Umstellen; die Gruppen werden zu `RowToggle`, `Thumb`, `Chip`, `ChoiceCard`, `TextLink`, `FileButton`.

## 2. Schrift

Größen im Einsatz: `text-xs` 172, `text-sm` 158, 11 px 42 (zwei Schreibweisen), `text-lg` 25, `text-base` 12,
`text-xl` 12, 13 px 9 (zwei Schreibweisen), `text-2xl` 5, `text-3xl` 4, 28 px 3, `text-4xl` 2, 17 px 2, 15 px 1.
Gewichte: semibold 113, medium 97, normal 35, bold 25.

Rollen, wie sie sich ergeben haben: Seitentitel `text-lg font-semibold`, Kartentitel `text-base font-semibold`,
Zeilentitel 16 px `font-medium`, Unterzeile `text-xs` grau, Kleinstbeschriftung 11 px grau, Hilfstext und
Textlinks `text-sm`. Große Zahlen ohne Regel: `text-4xl` (2), `text-3xl` (4), `text-2xl` (4), `text-xl` (5).
Gruppenüberschriften auf drei Arten (`Section title`, graues `text-sm` in der Lebensmittelsuche, Versalien
`text-xs` in der Trainingssuche). SVG-Diagramme setzen 10, 11 und 12 px als Zahl.

- **E15** Feste Stufen mit Namen als Tokens (`text-title`, `text-section`, `text-row`, `text-sub`, `text-micro`
  11 px, `text-stat-lg`, `text-stat`), freie Größen `text-[…]` per Lint verboten. Vorschlag: ja; 13 px, 15 px und
  17 px entfallen zugunsten der Nachbarstufe, außer wo du in der Galerie einen Unterschied siehst.
- **E16** Große Zahlen: zwei Stufen. Vorschlag: `stat-lg` 30 px für die eine Hauptzahl einer Seite, `stat` 20 px
  für Kennzahlen in Reihen.
- **E17** Gruppenüberschrift außerhalb einer Karte. Vorschlag: eine Komponente `ListHeading` (graues `text-sm
font-semibold`), keine Versalien.

## 3. Farben

Tokens in `index.css` für Flächen, Text, Makros, Urteil (`--good`, `--over`, `--over-2`), Training, Bolus,
Wochenleiste, Assistent, Muster; alle mit dunklem Wert, außer `--warn` und `--ai-icon`.

An den Tokens vorbei: rund 80 Klassen Schwarz, Weiß und `neutral-*` (etwa 50 auf Kamera- und Fotoflächen, 24 in
der Großansicht `Lightbox.tsx` als eigenes Farbschema, 5 in shadcn-Vorgaben); 3 Hex-Werte in TS; 6 frei
geschriebene Schatten, davon 3 Kopien des Schattens von `Section`.

- **E18** Tokens für Flächen über Bildern (`--scrim`, `--on-photo`, `--photo-bg`) und für den Kartenschatten.
  Vorschlag: ja; danach sind Palettenklassen (`black`, `white`, `neutral-*`) und Hex-Werte per Lint verboten.
- **E19** Großansicht der Fotos: eigenes dunkles Schema oder das der App. Vorschlag: immer dunkel, aber aus den
  Tokens von E18.
- **E20** `--warn` und `--ai-icon` bekommen dunkle Werte (Fehler, keine Entscheidung nötig; steht hier zur Vollständigkeit).

## 4. Icons

lucide in 96 Dateien, etwa 100 verschiedene Symbole. `TeufelIcon` nur auf `/more`. Kein Inline-SVG als Icon.
Dasselbe unter zwei Namen: `Loader2` und `LoaderCircle`; ⋯ waagrecht (Tagebuch-Menüs) und senkrecht (Banner);
`BarChart3` und `ChartLine`. „Speichern zur Wiederverwendung“ hat drei Symbole: `Save` (Gruppe, KI-Prüfung),
`BookmarkPlus` (Training), `Salad` (Meal als Lebensmittel). Größen: `size-4` 36, `size-5` 17, `size-6` 11,
`size-3.5` 7, dazu 11 freie Größen (11, 13, 18, 22, 26 px). Zwei Schriftzeichen als Icon (⇔, Trendpfeile).

- **E21** Eine Datei `components/icons.ts`, die jedem Zweck genau ein Symbol gibt (`IconDelete`, `IconSaveForReuse`,
  `IconMore`, `IconEdit`, `IconAdd`, `IconBusy` …); Importe aus `lucide-react` außerhalb davon per Lint verboten.
  Vorschlag: ja.
- **E22** Symbol für „zur Wiederverwendung speichern“. Vorschlag: `BookmarkPlus`, gespeichert `BookmarkCheck`,
  überall (auch statt der Pille „Gespeichert“ in der KI-Prüfung).
- **E23** Icon-Größen: 16 px in Text und Knöpfen, 20 px in Zeilen, 24 px in der Kopfzeile; freie Größen verboten.

## 5. Flächen, Rundungen, Abstände

Die Karte ist `Section` (105 Stellen); `ui/card.tsx` wird nirgends importiert. Etwa 27 Kästen sind von Hand
gebaut, 5 kopieren `Section` (`CalorieCard.tsx:25`, `DayShareImage.tsx:67`, `TrainingSearchPage.tsx:356`,
`MealLogView.tsx:209`, `PhotoStrip.tsx:52`). Hinweiskästen auf fünf Arten (`ConflictBanner`, `Banner` in
`AppBanners`, `bg-warn/10`, `bg-muted`, `bg-destructive/10`), `ui/alert` unbenutzt.

Rundungen: `rounded-xl` ist 18 px, `rounded-2xl` 16 px (nur `sm` bis `xl` sind umdefiniert); beide häufig (47, 34).
Innenabstand betitelter Karten: `px-4 pb-4`, `p-4 pt-2` oder `p-4`. Listen stehen in einer Karte (Mehr,
Papierkorb) oder randlos auf dem Seitengrund (Meals, Trainings, Kreatin, eigene Lebensmittel, Suche).

- **E24** Rundungen: drei Stufen. Vorschlag: Karte 16 px, Feld und Knopf 12 px, Chip und Pille rund; die Skala in
  `@theme` vollständig definieren, `rounded-xl` und `rounded-2xl` zusammenlegen.
- **E25** `ui/card.tsx`, `ui/alert.tsx`, `ui/progress.tsx`, `ui/separator.tsx`, `ui/toggle.tsx` löschen (unbenutzt).
  `Section` bekommt `padded` für den Innenabstand; ein `Callout` (Ton neutral, Warnung, Fehler) ersetzt die fünf
  Hinweiskästen. Vorschlag: ja.
- **E26** Listen: in einer Karte oder randlos. Vorschlag: Listen eigener Dinge, die man wischt und öffnet (Meals,
  Trainings, Phasen, Suche), randlos; Einstellungen und alles Gemischte in `Section`. Das ist der heutige Stand,
  nur festgeschrieben; die Trainingssuche wechselt auf randlos.

## 6. Seiten und Navigation

Kopfzeile: Zurück, Titel, Icon-Aktionen. Hauptaktion meist im `Page footer`.

| Aufgabe                             | Wege heute                                                                                                                                                                                             |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Neues anlegen auf einer Listenseite | Plus in der Kopfzeile (eigene Lebensmittel, Gewicht); Knopf „Neues …“ oben im Inhalt (Meals, Trainings, Kreatin); gestrichelte Fläche (Posen); Fußleiste (Fotos)                                       |
| Hauptaktion                         | Fußleiste (Editoren); am Ende des Inhalts (Tag abschließen, Onboarding); in einer Karte (Konto, Schritte, Erinnerung)                                                                                  |
| Geöffnetes löschen                  | roter Papierkorb in der Kopfzeile mit Rückgängig (7 Seiten); mit Rückfrage (Schritte); Papierkorb ohne Rot (Foto); „Löschen“ im Dialogfuß (Gewicht, Kreatin); Knopf im Inhalt (Schritte-Zugang, Konto) |
| Listenzeile löschen                 | Wischen mit Rückgängig (16); Papierkorb-Icon mit Rückfrage (Posen, Mahlzeiten-Namen, Figuren)                                                                                                          |
| Laden                               | `PageSkeleton` (2), eigene Skelette (3), leere Seite `return null` (15), nur Kopfzeile (2)                                                                                                             |
| Nicht gefunden                      | `NotFoundPage` (8), `Page` mit `EmptyState` ohne Zurück (4)                                                                                                                                            |
| Leere Liste                         | `EmptyState` (23), eigener Absatz in drei Stilen (7), teils mit Punkt am Ende                                                                                                                          |
| Unterzustand verlassen              | Zurück-Pfeil plus X (KI-Prüfung), `onBack` (Fotoseite), X statt Aktionen (Auswahl)                                                                                                                     |

Kleinere Abweichungen: `StepsSettingsPage` fällt nach `/` statt `/more` zurück; `HistoryPage` lässt Platz für
die Tab-Leiste, die dort nicht steht; `DiaryGroupPage` navigiert im Rückfall ohne `replace`.

- **E27** Neues anlegen. Vorschlag: Plus in der Kopfzeile auf Listenseiten (Meals, Trainings, Kreatin wie eigene
  Lebensmittel); die gestrichelte Fläche nur dort, wo das Neue in der Liste selbst entsteht (Mahlzeit, Pose).
- **E28** Hauptaktion immer in der Fußleiste, auch bei „Tag abschließen“ und im Onboarding. Vorschlag: ja.
  Einstellungen, die sofort wirken, haben keine Hauptaktion; die Erinnerung übernimmt die Uhrzeit beim Ändern.
- **E29** Löschen. Vorschlag: geöffneter Datensatz = roter Papierkorb in der Kopfzeile, sofort mit Rückgängig,
  auch im Dialog (Gewicht, Kreatin) und beim Foto; Rückfrage nur, wo es kein Rückgängig gibt (Zugang, Konto,
  endgültig löschen). Listenzeilen immer wischen mit Rückgängig, auch Posen und Mahlzeiten-Namen.
- **E30** Laden und Fehlen. Vorschlag: `PageSkeleton` überall statt leerer Seite, `NotFoundPage` überall,
  `EmptyState` für jede leere Liste (Variante `compact` in Karten), Texte ohne Punkt.

## 7. Dialoge und Rückmeldungen

Dialoge: 12 haben X und „Abbrechen“, 5 nur „Abbrechen“. Fünf Rückfragen sind von Hand gebaut statt `ConfirmDialog`,
eine ist `window.confirm` (`AccountPage.tsx:268`). „Neu analysieren?“ gibt es zweimal mit verschiedenem Aufbau.
Bestätigen heißt „Änderungen übernehmen“, „Übernehmen“ oder „Speichern“. „Als Meal speichern“ ist dreimal
`SaveMealDialog`, einmal `NameDialog`; bei Trainings ebenso; die Reihenfolge „neu“ und „aktualisieren“ ist vertauscht.

Toasts (sonner, 169 Aufrufe, kein gemeinsamer Helfer): Rückgängig-Toasts mal neutral, mal grün; „kopiert“ ebenso;
Namen in „… gelöscht“ mal in Anführungszeichen, mal ohne. Kleine Marken: `Badge` an etwa 15 Stellen von Hand auf
11 px verkleinert, 9 in Standardgröße, 4 Pillen von Hand.

- **E31** Dialoge schließen. Vorschlag: kein X, wenn es „Abbrechen“ gibt (also nie in Formulardialogen); jede
  Rückfrage ist `ConfirmDialog`; ein `FormDialog` (Titel, `DialogBody`, „Abbrechen“ und Hauptknopf) für alle anderen.
- **E32** Wörter der Knöpfe. Vorschlag: „Eintragen“ (neu ins Tagebuch), „Änderungen übernehmen“ (Eintrag
  bearbeiten, auch in Dialogen, also auch bei der Fotozeit), „Speichern“ (Wiederverwendbares und Einstellungen),
  „Anlegen“ entfällt zugunsten von „Speichern“.
- **E33** Toasts über Helfer `notify.done`, `notify.undo`, `notify.error` (`lib/notify.ts`), direkte Aufrufe von
  `toast` per Lint verboten. Vorschlag: Rückgängig immer neutral, Erfolg ohne Rückgängig grün, Namen immer in „…“.
- **E34** `Badge size="micro"` (11 px) als feste Größe statt der Überschreibungen. Vorschlag: ja.

## Nächster Schritt

Galerie `/design` (nur im Dev-Build): jede Kategorie mit dem heutigen Stand und, wo eine Entscheidung offen ist,
den Varianten nebeneinander, hell und dunkel. Danach entscheidest du E1 bis E34 an der Galerie; erst dann werden
Komponenten angelegt, Abweichler umgestellt und Lint, Hook und Skill scharf geschaltet.

## Abgleich mit den Richtlinien (Nachtrag 2026-12-18)

Die Vorschläge oben haben nur Vorhandenes zusammengelegt. Hier sind sie gegen die gängigen Richtlinien geprüft:
Apple Human Interface Guidelines (HIG), Material Design 3, WCAG 2.2, Nielsen Norman Group (NN/g), GOV.UK Design
System. Die Richtlinien sind aus dem Gedächtnis zitiert, nicht neu nachgeschlagen; Kontraste und Toast-Dauer sind
am Code gemessen. Wo dieser Abschnitt einem Vorschlag oben widerspricht, gilt dieser Abschnitt. „Neu“ heißt: die
Variante gab es in der App nicht, sie steht jetzt in der Galerie.

### Geänderte Vorschläge

| Nr.   | Richtlinie                                                                                                                                                                                                                                | Vorschlag jetzt                                                                                                                                                                                                                                                                                                                |
| ----- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| E1    | Ein Datum, das man auswendig weiß (Geburtsdatum), tippt man in drei Felder; ein Kalender ist dafür der langsamste Weg (GOV.UK, NN/g). Für Daten nahe heute ist das native Feld richtig; häufige Werte bekommen einen eigenen Tipp (NN/g). | `DateField` für Daten nahe heute, mit „Heute“ und „Gestern“ davor, wo rückwirkend eingetragen wird (D neu). Geburtsdatum als `BirthDateField` mit drei Feldern (C neu).                                                                                                                                                        |
| E3    | Rädchen und Schieber sind für genaue Werte langsam; häufige Werte als Tipp, Feld für den Rest (NN/g).                                                                                                                                     | Offen zwischen B (Rädchen, Feld immer sichtbar) und C neu (Chips 15 bis 90 Min. plus Feld). Die Richtlinie spricht für C; das Rädchen war deine Wahl in Runde 9, deshalb entscheidest du an der Galerie.                                                                                                                       |
| E8 E9 | Bis etwa 7 Optionen zeigt man alle (Liste mit Haken oder Radio), eine Auswahlliste versteckt sie und kostet zwei Tipps (NN/g). Segmente nur für 2 bis 5 kurze Wörter (HIG).                                                               | 2 bis 4 kurze Optionen: `ToggleGroup`. 3 bis 7 Optionen oder mit Beschreibung: Liste mit Haken (F neu, `ChoiceList`), auch für Aktivität, Ziel, Raster und Bereich im Profil. `Select` nur ab 8 Optionen oder in einer Formularzeile ohne Platz (Ziel-Mahlzeit, Kennzahl, Kandidat). Karten (C) entfallen zugunsten der Liste. |
| E11   | Die ganze Zeile ist das Tippziel, nicht nur der Schalter (HIG, Material). Schalter wirken sofort, Kästchen gehören in Formulare mit Speichern.                                                                                            | `SwitchRow` als ein `label` über die ganze Zeile (C neu).                                                                                                                                                                                                                                                                      |
| E22   | Nur wenige Icons versteht jeder (Plus, Papierkorb, Lupe, Schließen); alle anderen brauchen ihr Wort (NN/g).                                                                                                                               | `BookmarkPlus` mit dem Wort „Speichern“ in der Kopfzeile (D neu), wo der Platz reicht; sonst nur Icon. Gilt auch für „Neu analysieren“.                                                                                                                                                                                        |
| E25   | Die Art eines Hinweises darf nicht nur an der Farbe hängen (WCAG 1.4.1).                                                                                                                                                                  | `Callout` mit Icon je Ton (E neu).                                                                                                                                                                                                                                                                                             |
| E27   | Der obere Rand ist auf großen Telefonen am schwersten zu erreichen (Daumenzone); die Hauptaktion einer Seite sitzt unten (Material).                                                                                                      | „Neues …“ in der Fußleiste (D neu) auf Listenseiten ohne Tab-Leiste: Meals, Trainings, Kreatin, eigene Lebensmittel. Plus in der Kopfzeile nur auf Tab-Seiten (Fortschritt). Das passt zu E28.                                                                                                                                 |
| E29   | Für Umkehrbares ist Rückgängig besser als eine Rückfrage, weil Rückfragen blind bestätigt werden (NN/g). Eine Wischgeste braucht einen sichtbaren zweiten Weg (WCAG 2.5.7).                                                               | Wischen bleibt, wo die Zeile eine Seite mit Papierkorb öffnet. Zeilen ohne eigene Seite (Posen, Mahlzeiten-Namen, Figuren) behalten den sichtbaren Papierkorb, aber mit Rückgängig statt Rückfrage (C neu). Mein Vorschlag oben, dort nur zu wischen, wäre ein Fehler gewesen.                                                 |
| E30   | Ein Skelett, das für wenige Millisekunden aufblitzt, ist schlechter als nichts (NN/g: Ladeanzeige erst ab etwa einer Sekunde). Eine leere Liste bietet den nächsten Schritt an.                                                           | `return null` bleibt für Lesen aus der Geräte-Datenbank; `PageSkeleton` nur, wo der Server gefragt wird, und erst nach 300 ms. `EmptyState` mit Aktion (C neu), wo es eine gibt.                                                                                                                                               |
| E33   | Ein Toast mit Aktion bleibt 4 bis 10 Sekunden (Material); Zeitgrenzen müssen reichen (WCAG 2.2.1). Heute: 4 Sekunden (Standard von sonner). Fehler, auf die man reagieren muss, gehören ans Feld, nicht in einen Toast (NN/g).            | `notify.undo` mit 10 Sekunden (C neu); Eingabefehler unter dem Feld, Toasts nur für Fehler im Hintergrund.                                                                                                                                                                                                                     |

### Bestätigt

E2 (das native Zeitfeld ist auf iOS selbst ein Rädchen und auf Android die Uhr, also der Weg der Plattform), E4,
E6, E12 bis E21, E23 (24 px in Leisten, 20 und 16 px im Inhalt entsprechen HIG und Material), E24, E26, E28,
E31 (Hinweisdialoge ohne X in HIG und Material; Knöpfe heißen wie die Handlung), E32, E34.

### Neu aufgenommen

- **E35** Rand der Eingabefelder: gemessen 1,4 zu 1 gegen die Karte (hell), 1,6 zu 1 (dunkel). WCAG 1.4.11
  verlangt 3 zu 1 für die Grenze eines Bedienelements. Vorschlag: `--input` dunkler (B neu in der Galerie).
  Textkontraste sind in Ordnung (kleinster Wert 4,7 zu 1 für `--over` auf der Karte); `--good` als Text hell nur
  3,7 zu 1, dafür gibt es `--good-text`.
- **E36** Ein Test rechnet die Kontraste der Token-Paare nach (Text 4,5 zu 1, Bedienelemente 3 zu 1), damit eine
  neue Farbe nicht darunter fällt. Vorschlag: ja.
- **E37** Tippziele mindestens 44 px (HIG; WCAG 2.5.8 verlangt 24 px). Ein Playwright-Test misst auf `/design`
  jedes Bedienelement. Vorschlag: ja.
- **E38** Formularregeln im Skill: Label immer sichtbar über dem Feld (kein Platzhalter als Label), passende
  Tastatur (`inputMode`, `autoComplete`, `enterKeyHint`), Fehler unter dem Feld. Vorschlag: ja.

### Bewusst gegen die Richtlinie

Mengen per Rädchen (`AmountEditor`): Die Richtlinie spräche für Feld plus Portions-Chips. Das Rädchen ist das
Ergebnis von Runde 8 bis 14, das Feld ist immer sichtbar; ich schlage vor, es zu lassen. Dialoge oben statt als
Blatt von unten: wegen der iOS-Tastatur so gebaut, bleibt.

## Entscheidungen (2026-12-18)

Der Nutzer hat an der Galerie entschieden. Abweichend von den Vorschlägen:

- **E1** Variante A: das native Datumsfeld, sichtbar mit Label, überall (auch Geburtsdatum und Gewichtsdialog).
  Keine drei Felder, keine Chips „Heute“/„Gestern“.
- **E3** Variante C: Chips plus Feld, kein Rädchen. Chips 10, 15, 20, 30, 45, 60, 90, 120 Min.
- **E4** Variante A ohne Schieber: Prozent, Schnellfaktoren, Gramm-Feld. Auch beim Eintragen eines Meals.
- **E22** Variante B: `BookmarkPlus`, gespeichert `BookmarkCheck`, ohne Wort.
- **E34** Variante B: `Badge` in Standardgröße überall, keine 11-px-Marken.

Alle anderen Punkte (E2, E5 bis E21, E23 bis E33, E35 bis E38) gelten wie vorgeschlagen, mit den Änderungen aus
dem Abgleich mit den Richtlinien. E11 ist Variante C (die ganze Zeile schaltet).

### Umsetzung in Blöcken

1. Eingaben: `DateField`, `TimeField`, `DurationField`, `TotalAmount` ohne Schieber, `SwitchRow`, `ChoiceList`,
   `Badge`, Speichern-Icon.
2. Grundlagen: Schriftstufen, Rundungen, Farbtokens (Flächen über Bildern, Schatten, Feldrand), `icons.ts`.
3. Seiten: Hauptaktion und „Neues …“ in der Fußleiste, Löschen, Dialoge, `notify`, `Callout`, leere Listen.
4. Durchsetzen: Lint-Regeln, Hook, Skill `design-system`, CLAUDE.md kürzen, Tests für Kontrast und Tippziele.
