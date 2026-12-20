# Designsystem: die ganze App umstellen

Stand 2026-12-18, Arbeitsbaum über `3ffa250` mit den nicht committeten Blöcken aus
`2026-12-designsystem-bestandsaufnahme.md` und `2026-12-designsystem-fertigstellen.md` (A bis E). Ausgangslage
geprüft: `pnpm lint`, `pnpm typecheck`, `pnpm --filter @ft/web test` grün. Pfade relativ zu `apps/web/src/`, Zeilen
beziehen sich auf den heutigen Arbeitsbaum. Dieser Plan ändert nichts; er wird ohne Rückfragen umgesetzt. Offene
Produktfragen stehen am Ende, jede mit Standard; gilt der Standard, wird so gebaut.

Auftrag des Nutzers: „App auf das neue Designsystem komplett umstellen“. Maßstab ist nicht „Lint ist grün“ (das ist
er schon), sondern:

1. Was dasselbe bedeutet, sieht auf jeder Seite gleich aus und verhält sich gleich.
2. Jede Seite ist nur aus Komponenten der Bibliothek (`components/`) und Tokens (`index.css`) gebaut.
3. Nichts wird kleiner oder schwerer zu treffen als in `HEAD` (Produktion).

## Status der Umsetzung

Umsetzung ab 2026-12-18, nicht committet. Offene Punkte O1 bis O10: überall der Standard. Je Block eine Zeile: was
getan wurde, Abweichungen vom Plan, was offen blieb. Prüfung je Block: `pnpm lint`, `pnpm typecheck`, `pnpm test`.

**Block 0 (Routenlauf und Vorher-Fotos):** done. Neu in `apps/web/e2e/`: `tapTargets.ts` (`CONTROLS`,
`smallTargets(page, within?)`, `contrastViolations(page, within?)`, aus `design-system.spec.ts` herausgezogen, das
sie importiert), `routeList.ts` (`ROUTES` mit Name, Router-Muster und URL aus `SeedRefs`, Editor und Eintragen-Ansicht
als eigene Einträge, 50 Besuche; `SKIPPED_ROUTES` `/login`, `/design`, `/progress/photos/upload`; `DIALOGS`;
`routerPaths(source)`), `routeSeed.ts` (`seedRoutes(page)`: heute und gestern mit Mahlzeiten, Gruppe aus Meal,
Gruppe mit zwei Fotos, Einzel- und Schnelleinträgen, Meal, eigenes Lebensmittel, gespeichertes Training als Paket
plus Lauf, Schritte, Gewichte über vier Wochen, Kreatin-Phase, Fortschrittsfoto, Notizen, je ein gelöschter Datensatz
für Gewicht, Schritte, Meals, Trainings, Fotos; Bilder im Browser gezeichnet und hochgeladen), `routeRun.ts`
(Worker-Fixture `account`: ein Konto und eine Seite je Worker, `visit(page, url, theme)` über `ft.theme`, `settle`,
`DIALOG_CASES`, `knownFinding`), `routes.spec.ts` (ein Test je Route und Dialog, hell und dunkel: Konsolenfehler,
`smallTargets`, axe `color-contrast`, `section [data-empty-state] svg`, `scrollWidth`; bekannte Funde in der Tabelle
`KNOWN` mit Grund, daraus `test.fail`), `route-screens.spec.ts` (nur `SCREENS=1`, nie in CI, nach
`test-results/screens/<name>-<light|dark>.png`). `test/route-list.test.ts` liest `router.tsx` als Text und vergleicht.
`playwright.config.ts`: `webkit-iphone` `testMatch: /ios-layout|design-system|routes\.spec/`. Vorher-Fotos (116,
Chromium) in `/tmp/ds-umstellung/before/`. Abweichungen: der Seed schreibt wie `historySeed.ts` über
`/api/sync/push` (nicht `saveRecord`), prüft aber jeden Datensatz vorher mit `SYNC_SCHEMAS` und bricht bei
`rejected` ab; `EmptyState` (groß) trägt dafür `data-empty-state` (`components/Page.tsx`, sonst unverändert);
WebKits Konsolenmeldung zu `interactive-widget` im Viewport-Meta wird ignoriert (kommt auf jeder Seite, kein Fund);
„Passwort ändern“ ist bis Block 6 ein bekannter Fund (Öffnen scheitert). Funde (Chromium und WebKit gleich, keine
Konsolenfehler, kein `EmptyState` in Karten): `/` und `/?date=gestern` Wochenleiste (Pfeile 32, Tage 37 breit),
Uhrzeit der Mahlzeit 32 hoch, ⋯ 40, Gruppenzeilen-Link 24 und „N Zutaten“ 16 hoch, „Training eintragen“ 40,
Schritte-Link 20 hoch, gestern „Tag abgeschlossen“ 40 hoch; `/add`, `/add?q=`, `/exercise` Tabs 29 hoch;
`/food/$id` (eigen und BLS), `/entry/$id`, `/meals/$id` (beide), `/diary-meal`, `/diary-group/$id` kcal-Knopf 42 hoch,
dazu `/diary-meal` Gruppenzeile, `/diary-group` PhotoStrip-X 28; `/progress` und `/settings/trash` „Fotos zeigen“ 40;
`/progress/verlauf` auf dem iPhone 819 px breit und „1 J“ 43 breit; `/day/$date/complete` „Schnell schätzen“ 17 hoch;
`/settings/profile` „Ziele neu berechnen“ 17 hoch; `/settings/appearance` Kontrast der Beispielwochen (Zahl auf
`--strip-over-3`, Wochentage mit 80 %); `/about` Links 17 und 37 hoch; Dialog „Tag teilen“ Checkboxen 20;
„Passwort ändern“ fehlt. Alle übrigen Routen und Dialoge (Plus-Blatt, Gewicht neu und bearbeiten, Kreatin-Phase,
Mahlzeit-Uhrzeit, Eigene Portion, Als Meal speichern, ⋯-Menü) sind sauber. Neu laufen lassen (in `apps/web`):
`npx playwright test routes.spec --project=chromium-iphone --project=webkit-iphone`; Fotos:
`SCREENS=1 npx playwright test route-screens --project=chromium-iphone`. Offen: Nachher-Fotos (Block 9).

**Block 1 (Bibliothek I und Tippflächen):** done. Bibliothek: `ui/tabs` (Liste `h-11`, Trigger 38 px mit
`after:`-Fläche bis an den Rand der Liste, `text-sm`; die unbenutzte Variante `line` entfernt), neu
`components/SearchScopeTabs.tsx` (`{ tabs, value, filter, onPick, controls }`, X `size-4` hinter dem Wort; genutzt von
`AddFoodPage` und `TrainingSearchPage`), `ui/select` (`SelectItem` `min-h-11`, `SelectTrigger size="multiline"`,
genutzt in `ReviewStep`), `ui/dropdown-menu` (eine Breite für alle Menüs im Baustein: `w-max min-w-64
max-w-[calc(100vw-2rem)]`, Aufrufer ohne Breitenklasse; `CheckboxItem`, `RadioItem`, `SubTrigger` `min-h-11`, gewählt
`bg-accent`; `DropdownMenuLabel` mit `overline` und `subtitle`, genutzt in `ClipboardMenu`), `ui/badge` Varianten
`exercise`, `good`, `warn`, `bolus` (15 % Tönung per `color-mix` in die Kartenfarbe, damit sie auf `muted` gleich
lesbar sind) und `muted` (`bg-secondary text-muted-foreground`; noch an keiner Stelle eingesetzt, das macht Block 7),
`InlineTarget twoLine` (44 px, ohne negativen Rand; `HeaderMealPicker` nutzt es statt des Ghost-Buttons; alle
`InlineTarget` haben jetzt `disabled:`-Stil), `ListHeading inset` (`MealSuggestions`, `TrainingChips`), `Callout title`
(`AppearancePage`, nur der Titel; `StepList` bleibt Block 6), `NutrientBreakdown` kcal-Knopf `bg-muted` und
`after:`-Fläche (50 px), `PhotoStrip` (X-Fläche wirklich 44 px: `after:-inset-2.5`, Streifen `gap-5 pt-5 pr-5`, weil der
scrollende Streifen die Fläche sonst abschneidet und das X das nächste Bild überdeckte), `AssistantButton`
(Seitenknöpfe 44 px, `sideH` 52, Blasen-X `Button size="icon-sm"`, Antworten `ActionChips`; `.ai-badge`/`.ai-time` mit
`--font-sans`, `--text-micro`, `--text-caption`, `--text-base`, Farbe `--ai-icon`). Tippflächen: `WeekStrip` Pfeile
`size="icon"`, Abstand `gap-1.5`, Tage ohne Lücke (38 px breit) mit `data-tap-exempt="grid"`; Kopf-Icons `gap-1.5` in
`MealCard` (beide Karten), `ExerciseCard`, `ProgressPhotosSection`, `TrashPage` (Fotos); `ExerciseCard`-Titel
`min-h-11` wie die Mahlzeitenkarte (sonst lag die Fläche von ⋯ und + auf der Schritte-Zeile); `NoteCard`-Link „Tag
abgeschlossen“ `after:`-Fläche; `WeekReviewCard`/`RecalcGoalCard` X `size="icon"`; `TextLink`: `AboutPage` und
`CompleteDayPage` `TextLink inline asChild`, `AddFoodPage` „Meintest du“ `inline`, „Überall suchen“ ohne
Überschreibung, `CalorieCard` ohne `min-h-8` (`mt-3`), `ProfilePage` „Ziele neu berechnen“ als `FooterRow asChild
icon="right"`. Tests: `e2e/tapTargets.ts` misst ein Element samt seiner absoluten `::before`/`::after`-Flächen
(gestreckte Zeilenlinks zählen mit ihrer Zeile), nimmt `data-tap-exempt="inline"` aus und prüft
`data-tap-exempt="grid"` nur auf mindestens 44 px Höhe und 24 px Breite; `CONTROLS` umfasst jetzt Menü- und
Listenzeilen (`menuitem*`, `option`). `design-system.spec.ts` hat einen zweiten Test, der die Menüs und Select-Listen
der Galerie öffnet (beide Themen, nach dem Einblenden gemessen). `contrast.test.ts` prüft die vier getönten
Badge-Varianten und `muted-foreground` auf `secondary`. Galerie: `Select size="multiline"`, `SearchScopeTabs`,
`InlineTarget twoLine`, Badge-Bedeutungen, `ListHeading inset`, Abschnitt „Menüs“ (⋯-Menü mit Kopf, Namensmenü mit
Häkchen, Mahlzeitwahl mit Radio), `Callout title`, `PhotoStrip`, Icon-Stufen mit `size-8`. Skill: Zeilen für
Suchbereiche, Select, TextLink, InlineTarget, ListHeading, Callout, Badge, DropdownMenu, Icon-Stufe `size-8`, Testregel
`grid`, Nachbarn. `routes.spec.ts` `KNOWN`: entfernt add, add-search, exercise, food-own, food-bls, entry, meal-editor,
meal-log, diary-group, progress, settings-trash, complete-day, settings-profile, about; diary, diary-yesterday,
diary-meal tragen nur noch Uhrzeit (`STAMP`) bzw. „N Zutaten“ (`TOGGLE`). Abweichungen: Wochentage ohne Lücke statt
Abstand (sonst schmaler als heute; die Felder-Looks stoßen jetzt aneinander); Menübreite `min-w-64` mit Wachstum statt
festem `w-64` (das Mahlzeitenmenü war bis 80 vw breit); „Ziele neu berechnen“ steht im Fuß der Karte „Ziel“, nicht der
letzten Karte (gehört dorthin); `muted` ist `bg-secondary` (gleich `muted`), die getönten Varianten mischen in die
Kartenfarbe statt `/15` (Kontrast auf `muted`); Antwort-Chips der Blase sind sichtbar 36 statt 40 px hoch (Fläche 44
statt 40, wie jeder Chip); Zeilen der Gruppen-Links und Schritte-Link waren Messfehler des Tests (gestreckte Links),
behoben im Test. Offen: Uhrzeit über der Mahlzeit (32 px, Fläche läuft in die Karte darunter; braucht Platz zwischen den
Karten, Block 5 mit `MealStamp`), „N Zutaten“ (Fläche unter der Namenszeile etwa 24 px, Block 7 `SubRows`),
`/settings/appearance` Kontrast der Beispielwochen (Zahl auf `--strip-over-3` und Wochentage mit 80 %: Farben K5 des
Nutzers, kein reiner Tippflächenfehler, Block 9 oder Nutzerentscheidung), `/progress/verlauf` (Block 8), „Tag teilen“
und „Passwort ändern“ (Block 6).

**Block 2 (Toasts und Wörter):** done. Alle handgebauten Undo-Toasts (danach 40 `notify.undo`-Aufrufe in 36 Dateien) (`notify(…, { action })` samt Helfern
`undo(...)` in `MealSuggestions` und `DiaryDnd`, die jetzt nur noch den Rückruf liefern) sind `notify.undo(message,
onUndo)`; die Zahl 47 des Plans zählte Aufrufer der Helfer `removeEntriesWithUndo`, `removeTrainingsWithUndo`,
`logCopiesWithUndo`, `pasteWithToast` mit, die selbst `notify.undo` nutzen. Auch der grüne Erfolg mit Rückgängig
(`AddFoodPage` „+“ bei Zuletzt) und der Assistent (`assistant/controller.ts`) laufen über `notify.undo`. `lib/notify.ts`
blieb in der Signatur unverändert (kein Aufrufer brauchte mehr), nur der Kommentar nennt die Regeln. Namen des
Datensatzes in „…“: gelöschte und verschobene Einträge, Mahlzeit löschen und Uhrzeit („„Frühstück“ auf 14:00
geändert“), „Wie gestern“ („„Frühstück“ von gestern eingetragen“), Trainingszeilen und Pakete (Aufrufer von
`removeTrainingsWithUndo` setzen die Anführungszeichen, „Schritte“ und „Alle Trainings“ bleiben ohne), Lebensmittel,
Meals, Sport, Schnelleintrag (`„<Titel>“ gelöscht`), weggelassene Zutat oder Aktivität („„Reis“ entfernt“), offene
Analysen nur mit eigenem Text (ohne bleibt „Foto-Analyse gelöscht“, das ist kein Name). Ziel ohne „…“ („zu
Mittagessen“, „in Abendessen“). Kein Schlusspunkt in allen Toasts von `apps/web/src` (auch Beschreibungen, z. B.
`DataPage`, `ExpenditureCard`, `ai/queue.ts`, `usePhotoFlow`, `PhotoCaptureSheet`, `CameraStep`, `upload.ts`).
Wörter: `GoalsPage` Fußknopf „Speichern“, Toast „Makros nach Vorlage berechnet…“ entfällt, „Werte von <Tag> für alle
Tage übernommen“; `PhotoTimeDialog` „Änderungen übernehmen“; `SaveTrainingDialog` „Training speichern“; neue
Kreatin-Phase „Speichern“; `CustomFoodPage` Toast „„<Name>“ gespeichert“ (neu und bearbeiten), Portionsknopf
aria „Portion speichern“; `MealEditor` Toast ohne Beschreibung, Dialogsatz „Erscheint unter „Eigene Lebensmittel“, pro
100 g [gekocht] mit der Portion „Ganzes Rezept“. Das Meal bleibt erhalten.“. Lint-Regel 1 (`eslint.config.js`
`UNDO`): `notify(…, { action })` und `notify.success/error(…, { action })` melden „Use notify.undo.“, in allen
`.tsx` von `apps/web` und (neuer Block) allen `.ts` unter `apps/web/src` außer `lib/notify.ts`. Skill: Toast-Regel
(Name in „…“, Ziel ohne, kein Schlusspunkt, Rückgängig nur über `notify.undo`), Wortregel „<Ding> speichern“ für
Dialoge, Zeile unter „Enforced“. Tests angepasst: `day-meals`, `meals-unified`, `food-search` (auch „Lebensmittel
angelegt“ und „Gespeichert“ zu „„<Name>“ gespeichert“), `meals-goals` (Leberkäse, „„Bowl“: 2 Zutaten“), `market`, `creatine` (Dialogknopf „Speichern“), `diary-training` (Gym-Besuch, Hafer Flocken, Banane, Bowl,
Müsli-Frühstück), `smoke` (Hafer Flocken), `test/components.test.tsx` („Training speichern“). Abweichungen: `meals-goals.spec.ts:694`, `:726` klicken den Knopf des Onboardings (`OnboardingPage`), nicht der
Ziele-Seite; der Plan verwechselte das, das Onboarding behält „Ziele speichern“ (letzter Schritt eines Ablaufs, kein
Formular einer Seite), die Specs bleiben dort. `food-search.spec.ts:199` nimmt `.last()`, weil der Toast vom Anlegen
(jetzt gleicher Text) noch steht. `SaveTrainingDialog`-Wort und Kreatin „Speichern“ stehen in Abschnitt 4 unter Block 6, sind aber als reine Wörter
(V7) schon hier gemacht; Block 6 macht dort nur den Umbau (`RadioRow`, `NameField`, `DialogHeader action`).
`ReminderPage` „Übernehmen“ bleibt bis Block 6 (die Uhrzeit wirkt dann sofort, V3). Offen: `errorMessage`
(`lib/api.ts`) liefert Sätze mit Punkt, die auch als Toast erscheinen; sie stehen ebenso unter Feldern und sind in
Tests festgeschrieben, deshalb unverändert (Block 9 oder eigene Entscheidung).

**Block 3 (Zeilen und Listen):** done. `components/ItemRow.tsx`: `ItemRow` mit `title`, `subtitle`, `lines` (Icon je Ton
`IconError`/`IconWarning`), `multiline` (Titel bricht um, Unterzeile 14 px mit Zeilenumbrüchen), `wrapTitle` (Titel
zweizeilig, Suchtreffer), `badges`, `leading`, `value` (`ItemValue`: Zahl 16 px, Einheit `text-xs` dahinter, `sub`
darunter, `tone`), `to` (`LinkProps`), `onOpen` mit `expanded`, `controls`, `details` (aufklappbare Zeile, Inhalt unter der
Zeile im Wischbereich), `openIcon`, `openLabel`, `trailing`, `below`, `onDelete`, `deleteLabel`, `onPage`, `selected`;
`ItemList` (`label`, `onPage`, `empty`, `more` als `FooterRow`, `className`); `RowAction` (outline sm). `tappable.tsx`
exportiert `RowArrow` (`icon` right oder down), `icons.ts` hat `IconRemove` (X, weglassen), `ui/button` die Variante
`ghost-destructive` (Papierkorb „Alle löschen“ und „Papierkorb leeren“; eigentlich K7, hier vorgezogen). Umgestellt:
Papierkorb (V5, `ItemList empty`, „Keine Treffer“ beim Suchen), Konto-Geräte (`Badge muted` „dieses Gerät“, `RowAction`
„Abmelden“ mit `ConfirmDialog` „„…“ abmelden?“, V6), Schritte „Letzte Abrufe“ (`lines`), Daten & Sync (abgelehnte Fotos
`Callout warn`; abgelehnte Datensätze `Collapsible` + `DisclosureRow` + `ItemList`, „Liste leeren“ mit `notify.undo` über
neues `SyncEngine.restoreRejected`; Fehlerprotokoll `ItemRow multiline`, die letzten 20, `more` „N ältere“, „Protokoll
leeren“ mit `notify.undo`: `clearErrorLog` gibt die Einträge zurück, neu `restoreErrorLog`), Kreatin (`phaseRowValue.text`
ist jetzt die Zahl ohne „kg“, neu `fmtSignedKg`; `test/creatine.test.ts` angepasst), Meals, Trainings (V14 `Badge muted`
„angepinnt“), eigene Lebensmittel, Suchtreffer auf `/add` (`ItemRow to value` „N kcal“ bzw. „N kcal/100 g“, „N×
eingetragen“ als `Badge secondary`, „Meal“ `secondary`, „Meals (n)“ `ListHeading`, „+“ in `trailing`), Trainingssuche
ohne Karte (V22, `ListHeading` + `ItemList onPage`, `Badge secondary` „Training“), Gewichte auf `/progress` (56 statt 48
px), offene Analysen (`QueueList`: Hinweis als Titel, Zustand als Badge, Fehler als `lines`, „Wiederholen“ in `below`,
Papierkorb mit Rückgängig), Fortschrittsfotos (Platzhalter mit `Skeleton` und `Badge muted` „wartet“, `RowArrow`),
Portionen in `CustomFoodPage` (`ItemList` in der Karte, Papierkorb mit Rückgängig auf dem Formular), `/more`
(`ItemRow to leading subtitle openIcon={<RowArrow/>}`, 28-px-Platz `MoreIcon`, Teufel-Icons bleiben; die zwei Schalter
tragen jetzt Icons im selben Platz), Schalterzeilen in `ItemList` (`MorePage`, `AppearancePage`, `SkinPicker`, dort
`p-4` statt `py-3`/`p-3.5`), Assistent-Verlauf (`ItemRow multiline below`, `Badge muted` „getippt“, `Badge warn` für
Wartendes, Uhrzeit als erste Zeile der Unterzeile, `ItemList more` „Ältere laden“ an der letzten Tageskarte,
`EmptyState` „Noch nichts gesagt“). Zweite Wege (V12): X „„…“ weglassen“ in `TrainingLogView` und `MealLogView`
(Rückgängig, die letzte Aktivität bzw. Zutat bleibt), Papierkorb an offenen Analysen, „Bolus entfernen“ als letzte Zeile
im `BolusPanel`, „Alle N Aktivitäten löschen“ als letzte Unterzeile eines Trainingspakets, `TrainingRow` X (`IconRemove`,
44 px) mit Rückgängig im Editor (`TrainingEditorPage`). Ziehvorschau in `DiaryDnd` ist ein `rowClass`-Kasten mit neuem
`DiaryRowBody` (aus `MealCard.tsx`, `EntryRowBody` rendert darüber). Vorschaubild 48 px (`size-12`) in `MealCard`
(Gruppen, vorher 40) und `DayShareImage` (`MealPhoto` mit Platzhalter); `PendingAnalysisRow` hatte es schon. Z24:
„N× gegessen“ wird überall „N× eingetragen“ (auch `ReviewStep`, CLAUDE.md). Galerie „Listen“: fünf Beispiele (Titel mit
Badge, `to value` und `onOpen value sub`, Bild mit X und Wischen, `RowAction` und `Badge muted`, `lines` mit `more` und
`empty`), „Button“ zeigt `ghost-destructive` (Reihenabstand `gap-y-3`, sonst überlappten die Flächen). Skill: Zeilen
„A row that opens a page“ (`ItemRow to`), „does something“ (`ItemRow onOpen`), „A row in a card or a list of records“,
`RowAction`, zweiter Weg (`IconRemove`/`IconDelete`), „N× eingetragen“, Schalterlisten, `ghost-destructive`. Tests: neu
`diary-training` „X lässt eine Aktivität weg, Rückgängig holt sie zurück“ und `meals-goals` „X lässt eine Zutat weg,
Rückgängig holt sie zurück“; angepasst `food-search` („1× eingetragen“, Portion als Listenzeile „1 Riegel“ mit „45 g“),
`smoke` („1× eingetragen“), `diary-training` („angepinnt“ als Text), `meals-goals` (offene Analyse über den Papierkorb
statt Wischen, Badge „2 Lebensmittel erkannt“ ohne „bitte prüfen“). Abweichungen: `to` macht die Zeile bis zur Aktion
zum Link statt eines gestreckten Links (die Namen der Links, auf die die Specs bauen, bleiben gleich); `wrapTitle`,
`expanded`/`controls`/`details` sind nicht im Plan, aber nötig (zweizeilige Namen der Suche, Zutaten in
`MealLogView`); die Trefferliste auf `/add` bleibt ein eigenes `ul` mit `ItemRow`-Zeilen, weil das Festhalten der
sichtbaren Zeilen (`rowsOnScreen`) ihren `ref` braucht; die Fotozeilen auf `/progress/photos` sind kein `ItemRow`
(`usePressSelect` braucht beim Wechsel in den Auswahlmodus dieselben Elemente, `ItemRow` tauscht Link gegen Knopf),
Checkbox in der Zeile und markiert `bg-accent` wie `ItemRow selected`; `ItemRow multiline` setzt die Unterzeile auf 14 px
(Assistent-Verlauf zeigte die Ergebnisse in 14 px, nichts wird kleiner); der Assistent-Titel ist `font-medium` statt
`font-semibold`; die Schalter auf `/more` bekommen Icons (lucide, wie „Posen“), damit der 28-px-Platz nicht leer
bleibt. Keine `KNOWN`-Einträge betrafen Block 3. Offen: `ItemRow` mit stabilem Element für Auswahlmodi (dann
`PhotosPage`), Ziel-Verlauf `GoalsPage` (in Z1 genannt, ohne Zeile in Abschnitt 4), Ladeanzeige „Wird geladen…“ der
Geräte (Block 5), Knopfreihen unter Listen (`CardActions`, Block 6).

**Block 4 (Zahlen und Wertepaare):** done. Neu: `components/StatGrid.tsx` (`StatGrid` `columns` 2/3/4, ein `dl` ohne
eigenen Innenabstand, die Karte gibt `p-4` bzw. `px-4 pb-4`; `Stat` mit `label` oben 12 px, Zahl `text-stat` fett, `unit`
klein dahinter mit festem Leerzeichen, `sub` eine Zeile `text-micro`, `tone` good/over/warn/primary, `size` md/lg/xl, `align`
center/start), `components/KeyValueList.tsx` (`KeyValueList` Standard 48-px-Zeilen randlos mit Linien, `dense` 28 px ohne
Linien und Seitenabstand, `size="xs"` Nährstofftabellen 12 px mit feinen Linien, `onPhoto`, `aria-label`, `data-testid`;
`KeyValueRow` `label`, `value`, `strong` (Linie darüber, Wert `text-stat`), `tone` over/good/muted, `stacked`,
`trailing`), `PageMeta` in `components/Page.tsx` (`badges`, `live` für `aria-live`), `DayNote` rendert darüber (neu
exportiert `dayNoteText`, Prop `badges`), `components/Footnote.tsx` (`icon`, `busy`, `size` xs/sm, `role`),
`components/RecordTitle.tsx` (`name`, `brand`, `source`, `group`), `TargetBar` `size="lg"` und `variant="min"`
(`components/MacroBars.tsx`; `MacroBars` ohne leeren Wrapper), `fmtBytes` (`lib/format.ts`), in `features/more/creatine.ts`
`holdStand(asOf)` („Stand 4. Dez.“, auch von `ExpenditureCard` genutzt) und `holdGoalNote(hold, asOf, today)`.
Umgestellt: `CalorieCard` (`KeyValueList dense`, letzte Zeile `strong`, „Training“ mit `Badge muted` „nicht
angerechnet“ statt „Training (nicht angerechnet)“, Zeile `tone="muted"`; gilt auch für das Tagesbild), `WeekReviewCard`,
`BolusPanel` (`StatGrid`, Überschrift `ListHeading inset`, Zucker-Zeilen ohne Markierknopf als `KeyValueList` mit Haken in
`trailing`, die Hinweiszeilen ohne Zuckerbereich als eigene `KeyValueList`, alles randlos statt `-mx-4`),
`CompleteDayPage` (`PageMeta`, `StatGrid`), `RecalcGoalCard` (`StatGrid columns=2`, kcal als Zahl, Eiweiß als `sub`, „Neu“
`tone="primary"`; neu: solange eine Kreatin-Phase den Bedarf hält und die neue Rechnung ihn nutzt, `Footnote` „Bedarf
Stand <Tag> · <Phase und Stand>“), `StepsPage` (`PageMeta`, `StatGrid columns=2 size="lg" align="start"`: „Schritte“ und
„Distanz“ mit Einheit km, Minuten als `sub`; „Zuletzt empfangen“ als `KeyValueRow trailing` mit Abrufknopf), `NoteCard`
(`Footnote` mit grünem Haken „Abgeschlossen um 12:00“ plus `TextLink` „Prognose ansehen“), `PendingAnalysisRow`
(Fehler `text-destructive`), `AddFoodPage` (Online-Zeile `Footnote role="status"`), `CustomFoodPage` (`PageMeta badges`),
`FoodLogPage` (`RecordTitle`, Quellen als `Footnote`), `ReviewStep` (Modell und Kosten `Footnote`), `MealEditor` (pro 100 g
`Footnote size="sm"`), `NutrientBreakdown` („Alle N Nährstoffe“ als `KeyValueList size="xs"`, Mindest-Balken als
`TargetBar variant="min"`), `SportPage` und `TrainingLogView` (`PageMeta badges`, `Badge variant="exercise"`),
`TrainingEditorPage` (Summe als `ComputedValueField` ohne `onOwnChange`), `GoalsPage` (Titel „Verlauf“ ohne Icon,
Verlauf als `KeyValueList`; erledigt auch den offenen Ziel-Verlauf aus Z1), `OnboardingPage` („Dauer“ `KeyValueList
dense`, Kacheln `StatGrid`, „Ziel“ `primary`, Badges als `sub`, `Badge variant="warn"`, Formelzeile `Footnote`),
`ReportsPage` (lokale `Stat` entfernt, `StatGrid columns=2`, Einheiten „kg“, „Min.“ klein), `ProgressPage` (`StatGrid
columns=3`, BMI als `sub` von „Bis zum Ziel“ bzw. „30 Tage“), `ExpenditureCard` (`StatGrid` mit `Stat size="lg"` „Am Tag,
ohne Training“ samt ± und `Stat` „Formel“; ohne Schätzung `EmptyState compact` „Daten nicht schlüssig“ bzw. „Noch zu
wenig Daten“ mit Zeile „Bisher: …“, der Erklärsatz entfällt), Verlauf (`Figure` aus `verlauf/parts.tsx` entfernt,
`StatGrid columns=4`; Seitenleiste `KeyValueList dense data-testid="verlauf-panel"`), `TimelapseView` und `PhotoPage`
(`KeyValueList dense`), `Lightbox` (`KeyValueList dense onPhoto`, Größe über `fmtBytes`), Prognose-Legende
(`progress/chartLegend.tsx` `LegendRow` ist eine `KeyValueRow`, `ForecastChart` in `KeyValueList dense`), `AccountPage`
(`KeyValueList`, E-Mail `stacked`), `DataPage` (Synchronisation „Status“, „Letzter Abgleich“, „Wartet auf Upload“ als
`KeyValueList`, Gerätespeicher `KeyValueList dense` mit `fmt0`/`fmtBytes`), `StepsSettingsPage` (beide Wertepaare),
`MacroPlanPicker` (`StatGrid`, Badge `warn`), `PhotosPage` („N von M gesichert“ als `PageMeta live`). Lint-Regel 3
(`eslint.config.js` `FIGURES`: `dl`/`dt` in `features/**/*.tsx`, „Use StatGrid or KeyValueList.“), Skill: Zeilen für
`StatGrid`/`Stat`, `KeyValueList`, `PageMeta`, `Footnote`, `RecordTitle`, `TargetBar size/variant`, Zeile unter
„Enforced“. Galerie: Abschnitte „Zahlen“ (drei `Stat`-Größen, `KeyValueList` Standard mit `stacked` und `trailing`,
`dense` mit `strong` und `Badge muted`, `xs`, `onPhoto`, `MacroBars` und `TargetBar variant="min"`) und „Seite“
(`PageMeta`, `RecordTitle`, `Footnote` drei Arten). Tests: neu `test/recalc-goal-card.test.tsx` (Zeile „Bedarf Stand …“
nur mit Halt), `test/creatine.test.ts` (`holdStand`, `holdGoalNote`); angepasst `test/bolus-ui.test.tsx` (Haken in
`dl > div` statt `li`, „86 g“ als `dd` aus Zahl und Einheit). Abweichungen: `Stat` kennt zusätzlich `tone="primary"`
(„Neu“, Onboarding-„Ziel“ waren `text-primary`) und `size="xl"` (für den Gewichtsdialog angelegt und in der Galerie, der
Einsatz im Dialog bleibt Block 6); `KeyValueList` `size="xs"` ist nicht im Plan (die Nährstofftabelle war 12 px mit
Linien, `dense` hätte sie verändert); `Footnote size="sm"` nur für `MealEditor` (die Zeile war 14 px, nichts wird kleiner);
`MacroPlanPicker` trägt den Prozentanteil im Label („Eiweiß · 30 %“, 12 px) statt als `sub` (sonst 12 auf 11 px);
`NutrientBreakdown` behält sein `title` neben der kcal-Zahl („Summe“, „Ø pro Tag“): es ist die Beschriftung der Zahl in
derselben Zeile, kein Kartentitel; ein `Section title` darüber hätte Zahl und Titel getrennt; die Wochen- und
Fortschritts-Kacheln stehen jetzt `px-4 pb-4` bzw. `p-4` (vorher `pb-2`/`pb-3.5`); Wertepaare zeigen die Beschriftung
grau und den Wert in normaler Farbe (Schritte-Einstellungen, Ziel-Verlauf waren umgekehrt); „Noch zu wenig Daten“ nennt
die Grenzen („Bisher: 5 von 14 vollständigen Tagen, 3 von 6 Wiegungen“), weil der entfallene Erklärsatz sie trug; die
Konvertierungen in `verlauf/**`, `PhotoPage`, `chartLegend`/`ForecastChart` (Abschnitt 4 nennt sie unter Block 5 bzw. 8)
waren nötig, weil Lint-Regel 3 jedes `dl` in `features/**` verbietet; die Legenden bekommen in Block 8 trotzdem
`ChartLegend`. Offen: `RowIcon filled` für den Haken im `BolusPanel` (K15, Block 7; der Haken bleibt bis dahin die lokale
`CheckMark`), `Section subtitle` für `PhotosPage:265` und `TrainingLogView` (K5, Block 5), `Stat size="xl"` im
Gewichtsdialog (Block 6), `NutrientEditor`-Wertepaare (Block 6). `KNOWN` in `routes.spec.ts` hatte keine Einträge für
Block 4. Geprüft: Specs bolus, creatine, diary-training, market, smoke, share-day auf chromium-iphone 30 von 30 grün;
`routes.spec` und `design-system.spec` auf beiden Engines 118 grün, die zwei WebKit-Galerietests fielen im ersten Lauf
im dunklen Thema (Schrift noch in heller Tinte, Themenwechsel noch nicht durch) und liefen danach 6 von 6 grün.

**Block 5 (Karten, Hinweise, Leer, Laden):** done. Bibliothek: `Section` (`components/Page.tsx`) hat neu `subtitle`
(graue Zahl hinter dem Titel im `h2`), `meta` (graue Zahlen und Badges rechts neben dem Titel, außerhalb des `h2`,
Abstand `gap-x-5` zum Titel) und `aria-label` (Karte ohne Titel); ein `onClick` hatte sie nie. Neu `SectionBody`
(ebenda, `grid gap-4 px-4 pb-4`, `pt-4` von selbst, wenn die Karte keinen Titel hat, über den Context `SectionTitled`;
`divided` zweiter Teil mit Linie und `pt-4`). Volles `EmptyState`: Kinder mit `pt-2`. `components/NotFoundPage.tsx`:
private Hülle `StatePage`, `NotFoundPage` unverändert in der API, neu `ErrorPage` („Neu laden“, „Zum Tagebuch“), in
`RouteError` (`app/router.tsx`). Neu `hooks/useDelayed.ts` (`useDelayed(active, ms = 300)`), `components/BrandHeader.tsx`
(`size` md/lg, lg ist das `h1` der Anmeldung mit 72 px Logo), `components/ChartFrame.tsx` (`px-2 pb-4`, `as="figure"`),
aus Block 6 vorgezogen, weil Lintregel 2 sie erzwang: `components/StepList.tsx` (`StepList`, `InlineCode`; K17) und
`components/ChoiceRows.tsx` (`RadioRow`, `CheckboxRow`; K10, bisher nur in der Galerie). `AnalyzingOverlay box` (eigener
112-px-Kasten, dort `bg-scrim/60` statt `/50`, sonst 4,39:1 auf `muted`). `TextLink` ohne `inline` ist jetzt
`inline-block` (mit `asChild` an einem `<a>` lag die 44-px-Fläche sonst nur auf der Zeile, 17 px). Seiten: alle Karten
mit `SectionBody` (Skript für 31 Stellen, `StatGrid` in `SectionBody` an 7), `CalorieCard` = `Section aria-label` +
`RowButton className="block p-4"` + `SectionBody divided id="day-details"` + `FooterRow`; Callouts statt getönter Kästen
in `DiaryPage` („Noch keine Ziele“, Knopf „Ziele einrichten“, kein Werbesatz), `CompleteDayPage` (drei), `ScanPage`
(unbekannt, offline, Zeitüberschreitung, Fehler; „Weiter scannen“ immer outline; Suche `Footnote busy size="sm"`),
`ReminderPage`, `DataPage`; `ExpenditureCard` Absätze als `Footnote`. `EmptyState compact` ohne Icon und Punkt in
`AddFoodPage` (5), `TrainingSearchPage`, `DiaryMealPage`, `ProgressPage`, `CompareView`, `TimelapseView`,
`GalleryView`, `VerlaufView` („Kein Foto“), `AccountPage` („Nur online verfügbar“). `NotFoundPage` für `MealPage`,
`TrainingEditorPage`, `DiaryGroupPage`, `StepsPage` und das fehlende Foto in `VerlaufPage`. Laden: Skelette beim Lesen
aus Dexie entfernt (`DiaryPage`, `DiaryMealPage`, `DiaryGroupPage`, `FoodLogPage`, `MealPage`, `MealEditor`,
`VerlaufPage`); `FoodLogPage` zeigt `PageSkeleton` nur verzögert, solange das Lebensmittel vom Server kommt;
`AccountPage` Geräte als verzögertes `Skeleton`. V10-Sätze: `QuickEntryFields` (`hint` entfällt), `ai/PhotoPage`,
`PreviewStep` (Blatt: „Bis zu N Fotos insgesamt“), `DataPage` (Uhr, iPhone, „Deine Daten gehören dir“, Fehlerprotokoll
mit `subtitle="Nichts wird gesendet"`), `OnboardingPage` („Makros ergeben N kcal“ + `TextLink inline` „Kalorien
anpassen“), `ReportsPage` gekürzt („Ø über N vollständige Tage (abgeschlossen oder ab 2 Mahlzeiten)“). `Section subtitle`
in `TrainingLogView`, `TrainingEditorPage`, `PhotosPage`, `VerlaufView`, `GalleryView`; `Section meta` in `MealCard`,
`ExerciseCard`, `DayShareImage`. `mb-4.5` statt `mb-[18px]`; `MealStamp` `h-6 mb-1` (der Fund STAMP ist weg),
`StripDay` `leading-4`; `MealLogView` Foto in eigener Karte, Titel immer „Menge“; `QuickAddPage` und `ai/PhotoPage`
Formular in `Section` + `SectionBody`; `QueueList` ohne `mt-4`; `FoodLogPage` Fußknopf ohne `w-full`; `HistoryPage`
`withTabBar={false}`; `SkinPicker` `SectionBody divided`; `StepsSettingsPage` `back="/more"` und Anleitungen mit
`StepList`; `AboutPage` und `LoginPage` mit `BrandHeader`; `progress/photos/PhotoPage` Bild und Angaben in zwei Karten;
`AppearancePage` Makros und Wochenleiste als `ChoiceList` mit Vorschau. Lint: Liste `CARDS` in `eslint.config.js`
(Block `features/**`): `rounded-lg` mit `bg-card`/`shadow-card`/`border-border/70`, `bg-muted` mit Innenabstand oder
`rounded-md`/`rounded-lg`, `min-h-10` bis `min-h-16` mit `items-center` und `px-`, `bg-foreground/[`, die Abstände aus
Abschnitt 6 und freie `[…px]` in Abstandsklassen. Galerie: Section mit `subtitle`/`meta`, `SectionBody` (mit und ohne
Titel, `divided`), `EmptyState compact` mit Link, `Skeleton`, Karte „Seitenzustände“ (`NotFoundPage` und `ErrorPage`
als Beispiel zum Öffnen, `BrandHeader`, `AnalyzingOverlay box`), `ChartFrame`, `StepList`, `RadioRow`/`CheckboxRow`.
Skill: Zeilen für Karte, Leer, Nicht gefunden/Fehler, `StatGrid`, `BrandHeader`, `StepList`, Auswahlzeilen,
`AnalyzingOverlay box`; Abschnitt „Spacing“ mit der Tabelle aus Abschnitt 6; Kartentitel 16 px (O5); Laderegel mit
`useDelayed`; „Enforced“ um Regel 2. Tests: `meals-goals.spec` (Analyse-Satz jetzt `status` „Analysiere Foto…“),
`diary-training.spec:155` (kcal in `meta` der Trainingskarte), `test/components.test.tsx` DayShareImage (Titel und
kcal über die Kopfzeile statt nur das `h2`), `routes.spec` `KNOWN`: STAMP entfernt; „route diary“ nur noch TOGGLE;
„route diary-yesterday“ jetzt mit dem Kontrastfund der Wochenleiste (80-%-Wochentag eines Tages über Budget mit
Training, hell und dunkel, Farben K5, Block 9; lag vorher unter dem STAMP-Fund verborgen, `StripDay` hat nur
`leading-4` bekommen). Gefunden und behoben im Lauf: `MealNameMenu` ohne `max-w-full` (mit `meta` außerhalb des `h2`
lief der Name als Laufschrift an und aus, die Karte zitterte, 16 Specs scheiterten an „not stable“). Abweichungen: die
`bg-muted`-Regel nur mit `rounded-md`/`rounded-lg` (Balken mit `rounded-full` bleiben erlaubt); `ChartFrame` als
eigene Datei statt in `Chart.tsx` (kein uPlot-Import für die SVG-Diagramme); `BrandHeader size="lg"` (das Login-Logo
bleibt 72 px); `StepList`, `InlineCode`, `RadioRow`, `CheckboxRow` und die `ChoiceList` in `AppearancePage` aus Block 6
vorgezogen (`AppBanners`-Schritte und die Dialoge mit `RadioRow` bleiben Block 6); `TimelapseView` Bühne `bg-photo-bg`
statt `bg-muted`; „Kein Foto“ in `VerlaufView` ist ein `EmptyState compact` mit gestricheltem Rand im 3:4-Format;
`ProfilePage` „Gewichtseingabe“ hat jetzt `px-4 pb-4` statt `p-4`; die Zeilen von `DayShareImage` nutzen `rowClass`
(kein `ItemRow`, das Bild ist statisch); `ScanPage` `Footnote size="sm"`; durch `SectionBody` wurden `gap-3` in Karten
zu `gap-4`; `MealStamp` zusätzlich `mb-1`; `CustomFoodPage:243` war schon in Block 4 `PageMeta`. Offen: die Lintregel
`text-destructive` an `Button` (braucht `destructive-outline`, Block 6); `ReminderPage` `.env`-Satz und V3,
`CardActions` (K7), `QuickEntryFields` „Makros ergeben ≈ … Übernehmen“ (V9), `AccountPage`-Formular (Block 6). Geprüft:
`pnpm lint` (ESLint grün, Prettier nur `docs/plans/2026-12-bedarfsrechnung-vorschlag.md` einer anderen Sitzung),
`pnpm typecheck` grün, `pnpm test` shared 235, bls-import 5, api 343, web 613 grün. E2E chromium-iphone ganz: 148 grün, 58 übersprungen, 1 Zeitüberschreitung in „dialog creatine-phase“ (Seite geschlossen, unter Last; einzeln und in zwei Läufen davor grün, `routes.spec` danach 58 von 58); `routes.spec`, `design-system.spec` und `ios-layout.spec` auf chromium-iphone und webkit-iphone 125 grün, der WebKit-Galerietest mit Menüs lief einmal in die Zeitüberschreitung und danach 2 von 2 grün. Neu laufen lassen (in `apps/web`): `npx playwright test routes.spec --project=chromium-iphone --project=webkit-iphone`.

**Block 6 (Formulare, Dialoge, Einstellungen):** done. Bibliothek: `ui/button` Variante `destructive-outline`; `ui/dialog`
`DialogHeader action` (rechts neben dem Titel, `-mt-2.5 -mr-2.5`), Kopf immer `text-left` (V23); neu
`components/CardActions.tsx` (`grid gap-2 px-4 pb-4`, Knöpfe volle Breite, lange Wörter brechen um); `ConfirmDialog`
(`title`/`confirmLabel` ReactNode, `busy`, `onConfirm` gibt `false` zurück und der Dialog bleibt offen, `IconBusy` im
Knopf); neu `components/ReanalyzeDialog.tsx` (`description`, optional `hint` mit `HintField` „Hinweis für die Analyse
(optional)“, Knopf „Neu analysieren“); `NameDialog` exportiert `NameField` (Label „Name“, Enter bestätigt) und nutzt
`useSubmitting`, ebenso `SaveMealDialog` und `SaveTrainingDialog` (beide mit `RadioRow`); neu `components/Field.tsx`
(`Field` mit `role="group"`, `aria-labelledby`, `hint`, `error` mit `role="alert"`, `children` als Funktion für die
Label-Id; `TextField` mit `hint`, `error`, `highlight`, `enterKeyHint` „done“, `autoComplete` „off“ als Standard); neu
`components/Stepper.tsx`, `components/CopyField.tsx`; `NumberField` `size="compact"`, `width` sm/md, `computed`,
`highlight`, `unitAfter`/`unitClassName` entfallen (`inputClassName` bleibt nur für Komponenten); `TotalAmount` Label über
dem Feld, Feld volle Breite, `hint`; `NutrientEditor` kompakte Felder, `Label`, `bg-input-fill`, „Alle 10 Nährstoffe“
als `KeyValueList size="xs"`; `MicroRow` mit `Label`; `StatGrid columns={1}`, `Stat size="xl"` Einheit 18 px (wie
vorher); `DateField` `hint` und lesbares `disabled` (graue Schrift statt 50 %); `CheckboxRow disabled` grau;
`ComputedValueField disabled`; `DiscardDialog` „Verwerfen“ `destructive-outline`. Seiten: V1 `StepsPage` löscht ohne
Frage mit Rückgängig; V2 `DayStartPage` sofort mit Toast „Tagesbeginn N Uhr“; V3 `ReminderPage` speichert die Uhrzeit
800 ms nach der letzten Änderung (beim Verlassen sofort), Toast „Erinnerung um HH:MM“, Satz ohne VAPID/.env; V4
`AccountPage` Zeile „Passwort ändern“ (`ItemList`/`ItemRow onOpen`) mit Dialog (`TextField` aktuelles und neues
Passwort, `UsernameHint`, „Speichern“), Knöpfe in `CardActions` (`destructive-outline`), Konto löschen als `form` mit
`TextField`, Abmelden und Gerätedaten löschen über `ConfirmDialog` („Trotzdem löschen“ nach fehlgeschlagenem Upload),
Plural über `fmt0`; V8 Gewicht (`ProgressPage`: `StatGrid columns={1}` + `Stat size="xl"` in `output`, Datum beim
Bearbeiten `DateField disabled`, `DialogHeader action` „Gewicht löschen“) und Kreatin („Phase löschen“); V9
`QuickEntryFields` Kalorien folgen den Makros (`kcalFromMacrosEu`, Zustand `kcalOwn`, `quickEntryMacroKcal`,
`quickEntryFrom` für `QuickAddPage`, `usePhotoFlow` schickt nur getippte kcal als Hinweis an die KI), über
`ComputedValueField`; V11 `GoalsPage` „Neu berechnen“ als `FooterRow` in der Tageskarte mit den Kalorien, `PhotosPage`
„Auswählen“ als Wort; V13 `ReviewStep` ohne X, `ReanalyzeDialog`, „Als Meal speichern“ über `SaveMealDialog` (ist es
schon gespeichert: aktualisieren ändert Name und Zutaten, oder neues Meal); V15 Makrofelder mit Einheit im Feld;
„Für alle Tage übernehmen“ in `CardActions`; `DiaryGroupPage` `TextField` und `ReanalyzeDialog` mit Hinweis; alle
`Input` in `features/**` über `TextField` (`CustomFoodPage` samt Scan-Knopf neben dem Barcode-Feld, `FoodLogPage` eigene
Portion „Bezeichnung“/„Menge“, `ScanPage` `enterKeyHint="search"`, `MealEditor`, `TrainingEditorPage`, `TrainingFields`,
`AccountPage`, `LoginPage`); `Field` an `ProfilePage`, `TrainingFields` („Intensität“), `OnboardingPage` (Geschlecht,
`Stepper`, Fehler an Geburtsdatum, Größe, Gewicht statt unter „Weiter“), `CustomFoodPage` („Einheit“, „Angaben“),
`ReportsPage` (Karte „Verlauf“ mit `Field` „Kennzahl“, Export „Umfang“ und „Format“ untereinander), `PoseChips`
(„Pose“), `MealTimeDialog` („Tag“); `NoteCard` `Textarea autoGrow` mit `aria-labelledby` auf den Kartentitel;
`ShareDayDialog` `CheckboxRow` und fester Knopftext mit `IconBusy`; `MealTimeDialog` Titel links; `BolusPanel`
Spritze `aria-pressed`; `StepsSettingsPage` `CardActions`, `ConfirmDialog`, `CopyField` („Nur jetzt sichtbar“ als
`hint`), sichtbares `NumberField` „Eintragen ab“ speichert 600 ms nach dem Tippen (beim Verlassen sofort) mit
„Gespeichert“; `AppBanners` auf `Callout`-Tokens, `StepList`, „Schließen“; `MealNamesPage` `TextLink tone="quiet"` in
`CardActions`; `AppearancePage` Beispieltage über `StripDay`, iOS-Hinweis als `Callout title` + `StepList`;
`LoginPage` Fehler am Feld, `Callout` nur für Serverfehler, `TextLink`, fester Knopftext mit `IconBusy`; `DataPage`
`CardActions` je Karte, alle `outline`; `Lightbox` Löschen `ghost-destructive` (nur der Lint-Fund). Lint
(`eslint.config.js`): `FIELDS` (`<Input` in `features/**`: „Use TextField, SearchField or NameField.“; `unitAfter`,
`inputClassName`: „Use NumberField size.“), `DESTRUCTIVE` (`text-destructive` im `className` eines `<Button` außerhalb
`components/ui`: „Use variant destructive-outline or ghost-destructive.“). Galerie: `NumberField size="compact"`,
`Field` + `ToggleGroup` mit Fehler, `TextField` (Hinweis, Fehler), `CopyField`, `Stepper`, `destructive-outline`, Karte
`CardActions`, Dialoge als Knöpfe: `DialogHeader action` (Gewicht), `NameDialog`, `SaveMealDialog`, `ReanalyzeDialog`.
Skill: Zeilen für `NumberField compact`, `TextField`, `Field`, `CopyField`, `NameField`, `Stepper`, `RadioRow`,
`CheckboxRow`, `ConfirmDialog`, `ReanalyzeDialog`, `CardActions`, `DialogHeader action`, Regeln „eine Einstellung mit
einem Wert wirkt sofort“, „Knopf behält sein Wort, `IconBusy`“, Dialogtitel links, zwei Zeilen unter „Enforced“.
Tests: `diary-training` (Schritte löschen ohne Dialog, Toast „Schritte gelöscht“; „Nur jetzt sichtbar“ ohne Punkt),
`creatine` (Löschen über „Phase löschen“ im Dialog, Rückgängig), `meals-goals` (Dialogknopf „Neu analysieren“
`exact`), `bolus` und `test/bolus-ui.test.tsx` (`aria-pressed`), `progress-photos` (Gruppe „Pose“), `test/note-card`
(Feld „Notiz“), `test/app-banners` („Schließen“); `routes.spec` `KNOWN`: „dialog share-day“ und „dialog
change-password“ entfernt, `route-screens` öffnet den Passwortdialog ohne `catch`. Abweichungen: Erinnerungszeit
speichert entprellt statt `onBlur` (`TimeField` hat kein `onBlur`, iOS meldet jede Rädchendrehung); Makrofelder der
Ziele untereinander statt in drei Spalten (mit Einheit im Feld bleibt sonst zu wenig Platz für „1500“); „Neu
berechnen“ steht in der Tageskarte (Titel „Jeden Tag“ oder der Wochentag, dort stehen die Kalorien); Schnelleingabe
ohne Makros zeigt ein normales `NumberField` (sonst „Berechneten Wert verwenden“ ohne Wert); `PoseChips`: `ChoiceChips`
heißt „Pose wählen“ unter `Field` „Pose“; MET-Beispiele bleiben als Hinweis am Feld (Daten, keine Bedienung); „Format“
erklärt sich als `hint` statt `title`; Barcode-Scanknopf neben statt im Feld; `DataPage` alle Knöpfe Standardgröße
(vorher teils `sm`), Fußnote unter den Knöpfen, Pluralformen „Minute(n)“, „Foto(s)“ behoben; `MealTimeDialog` bekam
eine Beschriftung „Tag“; `KeyValueList size="xs"` statt `dense` im `NutrientEditor` (12-px-Tabelle mit Linien wie
vorher); `StatGrid columns={1}` neu. Offen: `TimelapseView` Tempo (Block 8, `RangeSwitch`), Lightbox sonst Block 8. Geprüft: ESLint grün, Prettier nur die fremde `2026-12-bedarfsrechnung-vorschlag.md`, `pnpm typecheck` grün, `pnpm test` shared 235, bls-import 5, api 343, web 613 grün; E2E chromium-iphone (diary-training, meals-goals, creatine, ios-layout, share-day, appearance, weight-chart-touch, bolus, progress-photos, food-search, market, smoke, meals-unified, design-system) 64 grün, nachdem `meals-goals` an V13 (Zurück-Pfeil statt „Zurück zur Liste“) und den Satz von `SaveMealDialog` angepasst wurde; `routes.spec` und `ios-layout` auf beiden Engines 122 grün, `design-system` auf WebKit 2 grün.

**Block 7 (Flächen, Kacheln, Fotobedienung):** done. Bibliothek: `DashedAddButton` (`components/tappable.tsx`) mit
`asChild` (ein `Link` bleibt Link, Icon über `Slot.Slottable`), `size="lg"` (64 px, Ablagefläche), `icon={null}` ohne
Plus; neu `components/ActionTile.tsx` (`icon`, `label`, `detail`, `tone` default/primary, `orientation`
vertical/horizontal, `square` für die drei Kacheln des Plus-Blatts, quadratisch nur auf dem Telefon; senkrecht
mindestens 96 px, Icon `size-8`; waagrecht mindestens 64 px, Wort 16 px halbfett, `detail` 14 px); `Button
variant="on-photo"` (`ui/button.tsx`, rund in jeder Größe über `compoundVariants`, `bg-scrim/55`, `aria-pressed` weiß
für das Licht; `TorchButton` nutzt sie); neu `components/PhotoBadge.tsx` (`size` default 32 px oder `sm` 16 px für
Vorschaubilder); neu `components/CameraControls.tsx` (`CameraControls` `left`/`shutter`/`right`, fehlende Seite hält
ihren 44-px-Platz; `CameraUnavailable` `error`, `onLibrary`, `onCameraApp`, `disabled`, `children`: `Callout warn` mit
dem Satz aus `CAM_ERRORS` plus `ActionTile` „Foto aufnehmen“ und „Aus Mediathek“); `PhotoStrip tone="onPhoto"`
(64-px-Bilder mit weißem Rand und X, ohne großes Foto und „+“, `className` für den Platz; „Neu“ jetzt `PhotoBadge
size="sm"`; `ShotThumb` entfällt); `SuggestionRow` in `components/SuggestionTile.tsx` (aus `ChipRow` der
`TrainingChips`, `ListHeading inset`); neu `components/SubRows.tsx` (`SubRows` `id`/`label`, `SubRow`, `subRowClass`);
neu `components/RowIcon.tsx` (`tone` exercise/bolus, `filled` nur bolus mit 20-px-Haken, `empty`, `label`); neu
`components/IngredientCard.tsx` (Rahmen mit `name`, `brand`, `badge`, `kcal`, `removable`, `onRemove`, `children`), die
bisherige Datenkomponente heißt jetzt `MealItemCard` (`features/meals/IngredientCard.tsx`, nutzt den Rahmen; Aufrufer
`MealEditor`, `DiaryGroupPage`, `test/components.test.tsx`); `ActionChips` färbt seinen Vortext selbst (14 px grau);
`icons.ts` `IconSaveAsFood` (`Salad`, O1; `IconCompare` gab es schon); `lib/utils.ts` `cn` kennt die eigenen
Schriftgrößen (`extendTailwindMerge`: micro, caption, title, stat, stat-md, stat-lg, stat-xl), vorher warf
tailwind-merge `text-micro` neben `text-on-photo` weg bzw. `text-stat-md` neben einer Textfarbe (gefunden am
„Neu“-Badge, Kontrast 2,9). Seiten: gestrichelt (V19) „Zutat hinzufügen“ in `DiaryGroupPage`, `MealEditor`,
`ReviewStep` (Abstand `mb-4`), „Foto aufnehmen oder wählen“ (`DiaryGroupPage`, Kamera-Icon), „Aktivität hinzufügen“
(`TrainingEditorPage`), Trainingssuche „Neues Training“ und „Eigene Sportart“ (unter der Überschrift über der Liste,
`RowList add`) und „Eigene Sportart „q“ anlegen“ (unter den Treffern), `AddFoodPage` „Eigenes Lebensmittel anlegen“
(`asChild`), Tagebuch „Essen eintragen“ der leeren Karte (in `SectionBody`, ohne Plus wie vorher), „Mahlzeit
hinzufügen“, Ablagefläche „Neue Mahlzeit“ (`size="lg"`), „Training eintragen“ der Trainingskarte. `ActionTile`:
Plus-Blatt (mittlere `primary`), `CameraStep` und `PhotoCaptureSheet` über `CameraUnavailable`, Meal-Foto im
`MealEditor` (Mediathek jetzt mit `IconLibrary`), `CustomFoodPage` „Etikett fotografieren“ waagrecht. `on-photo`:
Mediathek-Knopf in `CameraStep` und `PhotoCaptureSheet` (beide über `CameraControls`), „Ändern“ und X auf dem
Meal-Foto. `PhotoBadge`: `LabelCaptureSheet` „Barcode … erkannt“, „Neu“ im `PhotoStrip`. `ScanPage` und
`BarcodeScanSheet` zeigen denselben Satz `CAM_ERRORS` (ScanPage ohne „Gib den Code unten ein.“). `SuggestionRow` in
`MealSuggestions` und `TrainingSuggestions`. `SubRows` in `MealCard` (Zutaten) und `ExerciseCard` (Aktivitäten samt
„Alle N Aktivitäten löschen“). `RowIcon` in `StepsRow`, `BolusRow` und `BolusPanel` (Haken `filled`, lokale
`CheckMark` entfällt). Badges: `MealStamp` `bolus` und `muted` (Mond), `ReviewStep` „KI: unsicher“ `warn` über den
`badge`-Slot von `IngredientCard`, `StepsRow` „nicht angerechnet“ `muted` (wie `CalorieCard`), Fotos `SavedBadge`
`good`, `InfoBadge` entfällt (`Badge secondary` direkt); `ReviewStep` `ActionChips` nur noch `className="mb-4"`;
`AddPhotosButton stay` (Großansicht) ist `Button outline` „Fotos hochladen“ mit Wort, `IconBusy` dreht beim Lesen;
`MealEditor` „Als Lebensmittel speichern“ mit `IconSaveAsFood`; `AnalyzingOverlay` hatte `size-8` schon. „N Zutaten“
(Fund TOGGLE): die Gruppenzeile im Tagebuch ist jetzt mindestens 76 px (`min-h-19`) und richtet ihren Inhalt oben aus;
die Fläche des Knopfs (`before:`) liegt auf einer eigenen Zeile (`pointer-events-none relative block`, der Knopf
`pointer-events-auto`) und reicht 72 px breit von der Zeile „N Zutaten“ bis zum unteren Rand, 44 px; Name, Foto und der
Rest der Zeile bleiben der Link. Galerie: `DashedAddButton asChild` und `size="lg"`, `SuggestionRow`, `SubRows`,
`RowIcon`, `IngredientCard` mit Badge, Karte „ActionTile“ (drei Kacheln, zwei, waagrecht), Fotos: `CameraControls`
mit `on-photo` und `PhotoBadge`, `PhotoStrip tone="onPhoto"`, `on-photo` sm und icon-sm, `CameraUnavailable`;
Kopfzeile mit `IconSaveAsFood`. Skill: Zeilen für „N Zutaten“ mit `SubRows`, `DashedAddButton` (asChild, lg, anlegen),
`SuggestionRow`, `ActionTile`, `on-photo`, `PhotoBadge`, `CameraControls`/`CameraUnavailable`, `PhotoStrip onPhoto`,
`RowIcon`, `IngredientCard`, `IconSaveAsFood`. Tests: `test/contrast.test.ts` prüft `on-photo` auf Scrim 55 und 60 %
über Weiß; neu `test/cn.test.ts`; `routes.spec` `KNOWN`: „route diary“ und „route diary-meal“ entfernt (TOGGLE).
Abweichungen: `CameraUnavailable` nennt den Grund aus `CAM_ERRORS` statt immer „Keine Kamera gefunden“ (bei fehlender
Kamera ist es genau dieser Satz; bei verweigertem Zugriff bliebe sonst der Weg in die iOS-Einstellungen weg), der
erklärende Zusatzsatz („Du kannst stattdessen …“, „Wähle die Fotos …“, „Gib den Code unten ein.“) entfällt überall;
`IngredientCard` liegt als Rahmen in `components/`, die Datenkomponente heißt `MealItemCard`; `ActionTile` ohne
`asChild` (kein Aufrufer, mehrere Kinder vertragen kein `Slot`); `PhotoBadge` Standard 32 px statt 28 (Pille des
Etiketts war 32); `RowIcon` `filled` nur für bolus (kein Token für Text auf `--exercise`) und neu `empty`; `ActionTile`
standard mit Rand auf `bg-background` (Plus-Blatt vorher `bg-secondary` ohne Rand), Plus-Blatt Icons 32 statt 28 px,
Meal-Foto-Kacheln 96 statt 80 px hoch; die Trainingssuche zeigt die Anlegen-Flächen über statt in der Liste;
Gruppenzeilen im Tagebuch wachsen von 56/64 auf 76 px, die Fläche von „N Zutaten“ ist 72 statt halb so breit wie die
Textspalte, dafür 44 statt 24 px hoch (eine halbe Spalte hätte den Mittelpunkt des Zeilenlinks bedeckt); `cn`-Korrektur
wirkt überall, wo eine eigene Schriftgröße neben einer Farbe stand (z. B. `ComputedValueField` zeigt jetzt wirklich
`text-stat-md`). Offen: `CompareView` A/B-Pillen und Griff, `Lightbox`, `TimelapseView` auf `on-photo`/`PhotoBadge`
(Block 8). Geprüft: ESLint grün, Prettier nur die fremde `2026-12-bedarfsrechnung-vorschlag.md`, `pnpm typecheck`
grün, `pnpm test` shared 235, bls-import 5, api 343, web 613 (plus `cn.test.ts` 2) grün (ein Lauf hatte einen
Web-Test rot unter Last, zwei Läufe danach grün); E2E chromium-iphone assistant-camera, meals-goals, meals-unified,
diary-training, food-search, market, bolus, day-meals 72 von 72 grün (zweiter Lauf 71, „Namen, zweites Gerät“ ist der
bekannte wackelnde Test, einzeln 2 von 2 grün); `routes.spec` und `design-system.spec` auf beiden Engines 119 von 120,
der WebKit-Galerietest mit Menüs lief unter Last in die Zeitüberschreitung und einzeln 2 von 2 grün.

**Block 8 (Fortschritt und Diagramme):** done. Bibliothek: neu `components/ChartLegend.tsx` (`ChartLegend` `items`
(`key`, `swatch` point/dot/line/thickLine/dash/band/region, `color` als CSS-Farbe, `opacity`, `label`, `value`, `hidden`,
`onToggle`), `layout` inline (Marken und Wörter nebeneinander, 14 px) oder table (eine Zeile je Reihe mit dem Wert rechts,
`title` darüber, `data-slot` `legend-title`/`legend-value`); mit `onToggle` ist ein Eintrag ein Knopf mit 44-px-Zeile und
`aria-pressed`, ausgeblendet halb durchsichtig und durchgestrichen; `LegendMark` exportiert); `Chart.tsx` mit `legend: {
show: false }`, darunter `ChartLegend layout="table"` (`data-testid="chart-legend"`, Titel = Tag des Cursors, sonst der
neueste Tag mit Werten; Zustand `cursorIdx` aus dem `setCursor`-Hook), Reihen schalten über `u.setSeries` (ausgeblendete
nach Namen gemerkt, auch über einen Neuaufbau; nur Reihen mit eigener Marke, also nicht `kind: 'legend'` wie „Gegessen“
oder „Kreatin-Phase“), Marke aus der Reihe (`swatchOf`: points dot, bars und legend point, dash, ab 2,5 px thickLine),
Achsenschrift aus `--text-micro` und `--font-sans` (`textPx`); die `.u-legend`-Regeln in `index.css` sind weg. Neu
`components/RangeSwitch.tsx` (`RangeSwitch<T>` `label` oder `aria-labelledby`, `options`, `value`, `onChange`: outline
`ToggleGroup` volle Breite, Einträge gleich breit `flex-1 px-2`; `PeriodNav` in derselben Datei: `label`, `onPrev`,
`onNext`, `prevDisabled`, `nextDisabled`, Pfeile `size="icon"`, Wort `aria-live`), `components/Scrubber.tsx` (`label`,
`min`, `max`, `value`, `onChange`, `valueText`, `disabled`; Daumenfläche 44 statt 40 px), `components/PhotoTile.tsx`
(`image` als Knoten, `lines` bis zwei, 12 px, die erste in Textfarbe, `width` 76 oder fill, `to` (`LinkProps`) oder
`onClick`, `aria-label`), `InlineTarget onPhoto` (`components/tappable.tsx`), `PhotoButton` nicht gewählte Bilder wieder
`opacity-80` (überall). Seiten: `ReportsPage` `RangeSwitch` und `PeriodNav` als erste Zeilen der Seite; `ProgressPage`
Zeitraum als `RangeSwitch` erste Zeile in der Karte „Gewichtsverlauf“ unter dem Titel (V16, `resetScroll: false`);
`ForecastChart` Legende `ChartLegend layout="table"` mit `title` (V17), `progress/chartLegend.tsx` gelöscht; Verlauf:
`VerlaufPage` Ansicht (`ToggleGroup` volle Breite, Icons unter `sm` ausgeblendet) und Zeitraum (`RangeSwitch`) im
`headerExtra` (`sm:grid-cols-2`), `actions` nur noch „Fotos hochladen“ mit Wort, Seitenleiste `lg:top` und Großansicht-Höhe
um den höheren Kopf angepasst; `VerlaufView` „Woche/Tag“ als `RangeSwitch` erste Zeile der Kalorienkarte, beide Legenden
`ChartLegend inline`, SVG-Bilder 44 × 59 (`THUMB`), `tabIndex=0`, Enter/Leertaste wählen das Foto, Fokusrahmen in `--ring`;
`TimelapseView` `Field` „Tempo“ mit `RangeSwitch`, `Scrubber`, Abspielknopf `on-photo` oben rechts auf dem Bild;
`PoseFilterChips` (`verlauf/parts.tsx`, Vergleich, Zeitraffer, Galerie) in `Field` „Pose“, Chips „Pose wählen“ wie
`PoseChips`, `LegendItem`/`Swatch` entfernt; `CompareView` „Darstellung“ in `Field`, Leer ohne `p-0`, Bildunterschrift
Zeile „A · Zeit“ plus `Stat` (Trend 20 px), Mitte `Stat size="lg"` „Veränderung“, A/B als `PhotoBadge`, Griff `on-photo`
44 px mit `IconCompare`, Marken mit 44 px breiter unsichtbarer Greiffläche; `GalleryView` Monate als `ListHeading inset`,
`PhotoTile width="fill"`, Leer ohne `p-0`; `Lightbox` Pfeile und Schließen `on-photo`, Datum als `InlineTarget onPhoto`
(öffnet „Tag und Uhrzeit“, der Knopf „Tag und Uhrzeit ändern“ entfällt), Papierkorb oben rechts im Panel neben X (sofort,
Rückgängig), Teilen vor Herunterladen wie auf der Fotoseite, Filmstreifen 44 × 60 und seitlich scrollend;
`ProgressPhotosSection` `PhotoTile width={76}`, `FooterRow className="border-t border-border/70 px-4"`. Telefon auf
`/progress/verlauf`: kein Überlauf mehr (Kopf zweizeilig, Vergleich zwei Bilder nebeneinander und die Veränderung darunter,
Großansicht mit dem Panel unter dem Foto, `grid-cols-[minmax(0,1fr)]`). Lint: die Ausnahme für `TimelapseView` bei
`ui/slider` ist weg, Meldung „Amounts use AmountEditor or TotalAmount, a playback position Scrubber.“. Galerie: Karte
„Diagramme“ (`RangeSwitch`, `PeriodNav`, `Chart` mit zwei Reihen, `ChartLegend` inline mit allen Marken und table mit
Umschaltern, `ChartFrame`, `Scrubber`), unter „Fotos“ `PhotoTile` (76 und füllend) und `InlineTarget onPhoto`. Skill: Zeilen
für `RangeSwitch`, `PeriodNav`, `Scrubber`, `PhotoTile`, „A chart and its legend“, `InlineTarget onPhoto`, Slider-Zeile
unter „Enforced“. Tests: `weight-chart-touch` liest den Tag aus `chart-legend` und hat einen zweiten Test (Zeitraum volle
Breite unter dem Titel, Wechsel auf 7 T, Legendenknopf 44 px schaltet `aria-pressed`); `desktop-verlauf` prüft Ansicht,
Zeitraum und „Fotos hochladen“ im Kopf, ein Foto der Leiste per Tastatur, Filmstreifen mindestens 44 px breit, Datum öffnet
„Tag und Uhrzeit“, „Löschen“ im Panel; `routes.spec` `KNOWN`: „route verlauf“ entfernt. Abweichungen: `ChartLegend` hat
zusätzlich `title` (der Tag über den Werten, vorher die Zeile „Datum“ der uPlot-Tabelle); `PhotoTile` nimmt `image` statt
`photo` (`components/` darf `ProgressImage` aus `features/` nicht laden) und ist 84 px breit (`p-1` um das 76-px-Bild,
Zeilen 12 statt 11 px), der Streifen auf `/progress` steht `px-4 pb-4` (`px-3`/`pb-3` verbietet Lint), die Bilder 4 px
weiter innen; auch die Ansicht wanderte in den `headerExtra` (sonst passte der Kopf auf keinem Telefon) und bleibt ein
`ToggleGroup` (vier Ansichten mit Icons, kein Zeitraum); „Range in its card“ der Verlaufsansicht ist der Woche/Tag-Schalter
(`VerlaufView:149` des Plans); der Papierkorb der Großansicht ist `on-photo` (weiß) statt rot: `--destructive` des hellen
Themas erreicht auf `--photo-surface` nur 2,8:1 (geprüft mit `contrast.test.ts`), ein eigener Rotton auf Fotos wäre ein neues
Token (Nutzerentscheidung); die Pfeile der Großansicht bleiben 48 px (`size-12` über `icon-lg`, nichts kleiner); der
Abspielknopf liegt auf dem Bild (vorher gefüllt primär unter dem Bild), damit `on-photo` stimmt; die Greiffläche der
Vergleichsmarken ist ein 44 px breites Rechteck über die ganze Marke statt eines Kreises r=22 (der Kreis ragte über den
Streifen hinaus und war oben nicht greifbar); der Vergleichsgriff ist jetzt dunkel mit weißem Icon (vorher weiß mit „⇔“); die
Bildgröße im Vergleich (`100dvh-27rem`) und im Zeitraffer (`100dvh-19rem`) rechnet den höheren Kopf ein; `smoke.spec.ts`
enthält keinen Berichte-Test (der Plan nannte ihn), Berichte prüft nur der Routenlauf. Offen: nichts aus Block 8; die
SVG-Diagramme schreiben ihre Achsenschrift weiter als `fontSize={11}` (der Plan nannte nur `Chart.tsx`). Der Daumen des `Scrubber` hat `after:-inset-4` (46 px), weil der Einzug innerhalb seines 1-px-Rands zählt und `-inset-3.5` nur 42 px ergab; der Routenlauf öffnet „Gewicht ändern“ über eine Zeile ohne `aria-pressed` (die Legendeneinträge heißen jetzt auch „… kg“). Prüfungen: `pnpm lint` grün bis auf die fremde Datei `2026-12-bedarfsrechnung-vorschlag.md`, `pnpm typecheck` grün, `pnpm test` grün (shared 235, bls-import 5, web 615, api 343), weight-chart-touch, progress-photos und smoke auf chromium-iphone 6 von 6, desktop-verlauf 2 von 2, routes.spec und design-system.spec auf beiden Engines grün (route verlauf ohne KNOWN); diary-yesterday und settings-appearance scheitern im ersten Versuch an der Wochenleiste (Kontrast während der Einblendung, nicht Block 8) und bestehen in der Wiederholung.

**Block 9 (Durchsetzen und Abschluss):** done bis auf Nachher-Fotos und den ganzen E2E-Lauf (folgender Schritt).
Lint (`eslint.config.js`): Regel 6 (`@/components/ui/tabs` in `features/**`: „Use SearchScopeTabs.“), neu `ICON_SIZES`
(freie `size-[…]` in `features/**`), `SVG_TEXT` (`fontSize` an SVG-Text: Token als `className`), `bg-card` allein in
`features/**` (Teil von `CARDS`); Regel 7 steht im Routenlauf (`section [data-empty-state] svg`); Ausnahmen nur
`features/assistant/AssistantButton.tsx` (ganzer Feature-Block ausgenommen, behält die Regeln einer Komponentendatei)
und `features/assistant/skins/SkinFace.tsx` (nur `ICON_SIZES` ausgenommen, eigener Block mit allen anderen Regeln), je
mit Kommentar; alle Regeln mit einer Testdatei in `features/` geprüft (16 Meldungen, Datei gelöscht). Grep aus
Abschnitt 9: `notify(` mit `action` 0, `<dl` in features 0, `bg-card` in features 0 (der gezogene Trainingsrest nutzt
neu `liftedRowClass` aus `components/tappable.tsx`), `<ItemList` 38 Stellen in 20 Dateien. Galerie: neu `TapeMeasure`
mit Feld, `HintField`/`HintCount`, `DisclosureRow`, `SwipeToDelete` (mit Kopieren), `MarqueeText`, `SectionToggle`
(Karte zum Zuklappen), `ConflictBanner`, `NutrientBreakdown` (Ziele aus `targetsForDate([])`), `PageSkeleton` (wie
`ErrorPage` als „Beispiel öffnen“, Zustand `pageState`), `DiscardDialog`; `MealPhoto` und `Tabs` sind über `ItemRow
leading` und `SearchScopeTabs` benannt; Dialogknöpfe heißen jetzt „Uhrzeit ändern“ und „Endgültig löschen“ statt
„Öffnen“; Schrifttabelle: Kartentitel bei `text-base`. `design-system.spec.ts`: ein Test für die ganze Galerie, dazu ein
Test je Menü, Auswahlliste und Dialog der Galerie und Thema (26 Tests: fünf Menüs/Listen, acht Dialoge: Uhrzeit,
Gewicht, Training speichern, Als Meal speichern, Neu analysieren, Editor verlassen, Endgültig löschen, Pose
hinzufügen). Kontrast: `test/contrast.test.ts` prüft jede Badge-Variante auf `card` und `muted`, `on-photo` auf
`scrim` und die Wochenleiste (Text auf allen vier Feldern, rote Zahl auf den zwei hellen Rottönen, `primary` auf
Grund und Karte; neu `stripField`). `routes.spec.ts` ohne `KNOWN` und ohne `test.fail` (Typ `Known` und
`knownFinding` entfernt). Wochenleiste (Abweichung, bitte ansehen): Wochentage ohne `opacity-80`; auf einem
getönten Feld ist „heute“ fett in Textfarbe statt rot; auf dem dunkelsten Rot (`--strip-over-3`, Look `field`) steht
die Zahl in Textfarbe statt `--strip-over-num`; Feldfarben K5 unverändert. Wackler: Ursachen gefunden und
deterministisch gemacht: WebKit-Galerie dunkel las Farben mitten im `transition-[color]` (die Galerie schaltet
Übergänge per eingefügtem `style` ab; `addStyleTag` hing in WebKit, daher `evaluate`), die drei Schritte von
`AnalyzingOverlay box` (7,7 s Ein- und Ausblenden) wurden halb sichtbar gemessen (Warten bis sie stehen, höchstens
10 s), der Menütest lief zu lange in einem Test (jetzt ein Test je Ebene, höchstens 15 s), `networkidle` war ohne
Grenze und lief bei einer Seite mit Abfragen bis in die Testzeit (neu `networkQuiet` höchstens 10 s,
`animationsDone(page, within?, maxMs)` in `e2e/tapTargets.ts`, `settle` nutzt beide), der Routenlauf setzt
`page.setDefaultTimeout(20_000)`, damit ein fehlendes Element als eigener Fehler endet. `Callout actions`
umbrechende Zeilen `gap-y-3.5` (die zwei kleinen Knöpfe des `ConflictBanner` überdeckten sich). SVG-Diagramme
(`ForecastChart`, `VerlaufView`, `CompareView`, `TimelapseView`): Schrift über `text-micro` bzw. `text-xs` statt
`fontSize` (10 px „heute“ und die Fotozahl werden 11 px). Skill: Zeilen für `NutrientEditor`/`NutrientsDisclosure`,
`ConflictBanner`, `PageSkeleton`, `MarqueeText`, `PhotoStrip`/`MealPhoto`, `liftedRowClass`; Radio- und
Checkbox-Zeilen zusammengelegt; Liste der freigegebenen Icon-Knöpfe mit Ort (O1); „Mahlzeit hinzufügen“ als Ausnahme
(O4); Nachbarn `gap-y-3.5`; „Enforced“ um Tabs, `bg-card`, `size-[…]`, `fontSize` und die zwei Ausnahmen; Testabsatz
mit Dialogen und Routenlauf; SVG-Text als Token. `CLAUDE.md`: Konto (Passwort-Dialog, Abmelden fragt), Fehlerprotokoll
leeren, `MealItemCard`, `ChartLegend` statt `LegendRow`/uPlot-Legende, Schritte löschen sofort, „Eintragen ab“,
Erinnerung und Tagesbeginn wirken sofort, Schnelleingabe-kcal folgen den Makros, Prüfung ohne zweites X, offene
Analysen mit Papierkorb, Gewichtsdialog mit Papierkorb oben, Verlauf-Kopf, Wochenleiste, E2E-Projekte, Abschnitt
Designsystem mit O4 und den Tests. Die Galerie wartet nach der Registrierung, bis das Onboarding steht (WebKit meldete dessen Abschluss als Navigation und brach `goto('/design')` ab). Prüfungen: `pnpm lint` grün bis auf Prettier an der fremden `2026-12-bedarfsrechnung-vorschlag.md`, `pnpm typecheck` grün, `pnpm test` grün (shared 235, bls-import 5, api 343, web 615); `routes.spec` und `design-system.spec` auf Chromium und WebKit zusammen zweimal hintereinander je 170 von 170 grün (10,6 und 10,5 min, `--workers=2`). Mit vier Workern (Standard, zwei Engines parallel) blieben in diesem Container einzelne WebKit-Seiten an wechselnden Stellen stehen (kein neues Bild, `requestAnimationFrame` kam nicht mehr), einzeln in 24 Wiederholungen nicht nachgestellt: Last des Containers, kein Befund der App. Offen: Nachher-Fotos und ganzer E2E-Lauf.

**Endprüfung Bildschirmfotos:** Nachher-Fotos (116, Chromium, gleiche Methode wie Block 0) in
`/tmp/ds-umstellung/after/`, Paare „vorher | nachher“ in `/tmp/ds-umstellung/compare/` über neu
`tools/screens-compare.mjs` (`node tools/screens-compare.mjs <vorher> <nachher> <ziel>`, `sharp` aus `tools/skin-pack`,
keine neue Abhängigkeit). Alle hellen Paare und die dunklen von Tagebuch, Suche, Fortschritt, Mehr, Konto, Papierkorb,
Verlauf und allen Dialogen angesehen. Behoben (in der Bibliothek, wo es ging): `ItemRow` Badges brechen unter einen
langen Titel um statt ihn auf wenige Buchstaben zu kürzen (`flex-wrap`); „N× eingetragen“ war auf `/add` (Häufig) und
in der Trainingssuche Text in der Unterzeile bzw. unter der Zahl, jetzt überall `Badge secondary` neben dem Titel (Z24,
wie die Suchtreffer); `ItemRow openIcon` nur noch an Zeilen mit `to`/`onOpen` (Posen und eigene Mahlzeiten-Namen
zeigten einen Stift ohne Funktion); `Stat sub` bricht um statt abzuschneiden (Fortschritt „84 kg am 18.12.…“, „BMI 2…“,
Verlauf); `MicroRow` (`NutrientBreakdown`) Label mit `leading-5` (das `Label` von Block 6 hatte `leading-none`, zweizeilige
Namen der Nährstoffziele klebten aneinander); `ScanFoodIcon` im Plus-Blatt (das `[&_svg]:size-8` von `ActionTile`
vergrößerte das Besteck auf Rahmengröße, der Scanrahmen verschwand; jetzt `size-[52%]!`, Hülle `size-8`); Papierkorb
`ItemRow wrapTitle` (Titel wie „16.12.2026 · 5.120 Schritte“ und „Alter Nudelsalat“ wieder zweizeilig statt gekürzt, wie
vorher); Aussehen, iOS-Hinweis: der Datensatz zum Entfernen steht wieder als 14-px-Satz unter den Schritten statt als
12-px-`detail`; Schritte-Einstellungen „Eintragen ab“ ohne doppelten Titel (Karte `aria-label`, das Feld nennt sich).
Gesehen und gewollt (Abschnitt 5 oder Statusblock): V2, V4, V8, V9, V10, V11, V13 bis V23, `PageMeta`/`StatGrid` mit
Einheiten klein, Gewichtszeilen 56 px mit Differenz unter dem Wert, Zielfelder untereinander, Callouts statt grauer
Sätze (Erinnerung, Tag abschließen „Schnell schätzen“ als Knopf), Plus-Blatt-Kacheln mit Rand, Kamera-Ersatz als
`CameraUnavailable`, Fotoseite in zwei Karten, Kontoseite, Mahlzeit-Uhrzeit 13 px (das Vorher-Foto zeigte sie 16 px,
weil `cn` vor Block 7 `text-caption` neben einer Farbe verwarf; Produktion hatte 13 px). Bleibt: Abschnittstitel mit
langem `subtitle` im Verlauf auf dem Telefon („Gewicht letzte 6 Monate und 14 Tage Prognose“) bricht in zwei Zeilen
(wie gewollt, kein Abschneiden); „Kohlenhydr…“ in der Nährstoffzeile der Berichte (vorher genauso). Der Fotolauf
scheiterte einmal an „dialog save-as-meal“ (⋯ von Frühstück nach 20 s nicht gefunden, mit zwei Workern auf einem
Konto); einzeln grün, im Routenlauf kein Fund.

**Endprüfung E2E:** Die WebKit-Hänger mit vier Workern (Galerie-Ebenen „(Hell)“, `route reports`) waren keine
allgemeine Last, sondern der Speicherdruck-Monitor von WPE WebKit: er liest die cgroup des ganzen Containers
(`memory.current` gegen `memory.max` = 16 GB, Seitencache und alle Prozesse der übrigen Sitzungen eingerechnet, im
Leerlauf schon etwa 12,5 GB) und meldet nahe der Grenze „kritischen“ Druck; der Webprozess einer Seite unter dem
maskierten Teufelsmuster (`.page-pattern`, `mask` mit `muster-kachel.svg`) bleibt dann für immer stehen (Hauptthread
in `futex_wait`, kein Bild, kein Timer, kein `evaluate`, auch nach dem Ende des Drucks; das Schließen des Browsers
dauert 20 s). Belege: im fehlgeschlagenen Lauf fiel der Hänger auf die Speicherspitze (15,8 GB); mit einem
Speicherballast (Python, hält die cgroup bei etwa 15,3 GB) hing die Galerie in 5 von 5 Läufen schon mit einem Worker,
eine leere Seite, die Anmeldeseite, eine Canvas-, eine Animations- und eine SVG-Testseite nicht; Teilung der Galerie:
schon der Abschnitt „Icons“ allein hängt, ohne `.page-pattern` oder mit `mask: none` nicht (Ursache ist die Maske,
keine einzelne Komponente); mit `WEBKIT_DISABLE_MEMORY_PRESSURE_MONITOR=1` liefen unter demselben Ballast 4 von 4
Galerien und `design-system.spec` plus `routes.spec` (85 von 85, zwei Worker) grün. Kein Befund der App: der Monitor
(`UIProcess/linux`) und das Hängen gehören zum WPE-Port unter Linux, das iPhone hat diesen Weg nicht; die Zeichnungen
dürfen ohnehin nicht verändert werden. Behebung: `playwright.config.ts`, Projekt `webkit-iphone`, startet WebKit mit
`WEBKIT_DISABLE_MEMORY_PRESSURE_MONITOR=1` (mit Kommentar); keine Prüfung, kein Timeout und keine Workerzahl geändert.
Ergebnis: `pnpm lint` grün bis auf Prettier an der fremden `2026-12-bedarfsrechnung-vorschlag.md`, `pnpm typecheck`
grün, `pnpm test` grün (shared 235, bls-import 5, web 615, api 343), ganzer `pnpm e2e` mit vier Workern grün: 268
bestanden (chromium-iphone 175, webkit-iphone 91, chromium-desktop 2), 58 übersprungen (`route-screens`, nur mit
`SCREENS=1`), 12,0 min; dabei stieß der Container an seine Grenze (Spitze 16,4 GB, `memory.events max` von 246 auf
3 466), ohne dass eine Seite hing.

## 0. Wie geprüft wurde

- Jede Route aus `app/router.tsx` (43 Routen, davon `/design` die Galerie und `/progress/photos/upload` eine
  Weiterleitung) mit dem Demo-Konto im iPhone-Profil abfotografiert, Chromium und WebKit (`/tmp/ds-audit/`,
  Skript `/tmp/ds-audit/shots.cjs`), dazu zehn offene Dialoge, Blätter und Menüs (`/tmp/ds-audit/dialogs.cjs`).
  Auf jeder Seite lief dieselbe Tippflächenmessung wie in `e2e/design-system.spec.ts`.
- Alle 100 `.tsx`-Dateien unter `features/` und 25 zusammengesetzte Komponenten in `components/` gelesen, gegen
  Tabelle und Regeln des Skills `design-system` und gegen `git diff HEAD` (Größen).
- Muster per `grep` gezählt (Abschnitt 1).
- Im Demo-Konto fehlen gespeicherte Trainings, eigene Lebensmittel und Fortschrittsfotos; diese Seiten
  (`/trainings/$id`, `/custom-food/$id`, `/progress/photos/$id`) sind aus dem Code beurteilt.

## 1. Befund in Zahlen

| Was                                                                               | Anzahl                                         |
| --------------------------------------------------------------------------------- | ---------------------------------------------- |
| Routen beurteilt (ohne Galerie und Weiterleitung, mit Login)                      | 42                                             |
| Dateien gelesen                                                                   | 125                                            |
| Einzelbefunde (eine Zeile in Abschnitt 4 kann mehrere Stellen bündeln)            | rund 380                                       |
| Zwillingsgruppen                                                                  | 24 (Abschnitt 2)                               |
| Undo-Toasts von Hand (`notify(…, { action })` statt `notify.undo`)                | 47 Stellen in 33 Dateien (`notify.undo`: 2)    |
| Toasts mit Namen ohne „…“                                                         | 14                                             |
| Kennzahl-Kacheln von Hand (`dl` mit Zahl über Beschriftung)                       | 11 Stellen, 4 Schriftgrößen für dieselbe Rolle |
| Wertepaare von Hand (Beschriftung links, Wert rechts)                             | 16 Stellen, 6 Bauweisen                        |
| Datensatzlisten mit Aktion von Hand                                               | 19 Listen, `ItemRow` in `features/`: 0 Mal     |
| Diagramm-Legenden                                                                 | 3 Bauweisen                                    |
| Zeitraum-Umschalter                                                               | 5 Orte, 4 Platzierungen                        |
| Icon-Knöpfe ohne Wort außerhalb von Plus, Papierkorb, Lupe, Schließen, Zurück     | 19 Bedeutungen                                 |
| Erklärsätze, die Bedienung erklären                                               | 17                                             |
| Leer-, Nicht-gefunden- und Ladezustände abweichend                                | 13 leer, 5 nicht gefunden, 9 laden             |
| Tippflächen unter 44 px auf echten Routen (gemessen)                              | 8 Arten (Abschnitt 4.0)                        |
| Komponenten, die die Galerie nicht zeigt (Tipp- und Kontrasttest sehen sie nicht) | 17                                             |

Kleiner als in `HEAD` ist an Schrift, Höhe und Innenabstand nichts mehr (die vier Fachagenten fanden keine
Stelle). Geschrumpft sind nur Rundungen (Tokens `lg` 14 auf 16, `xl` 18 entfallen: Vorschaubilder, Footer-Knöpfe,
Kästen 14 oder 18 auf 12 oder 16 px; das ist E24, entschieden) und drei Dinge, die dieser Plan zurückholt:

| Stelle                                             | vorher (`HEAD`)                                                | jetzt                                              | Korrektur                                                              |
| -------------------------------------------------- | -------------------------------------------------------------- | -------------------------------------------------- | ---------------------------------------------------------------------- |
| `features/meals/MealLogView.tsx:245` (Gesamtmenge) | Feld „Gegessen (gekocht)“ volle Breite, Label darüber, Hinweis | 108-px-Feld mit grauem Label links (`TotalAmount`) | K18: `TotalAmount` Label über dem Feld, Feld volle Breite              |
| `features/progress/verlauf/VerlaufView.tsx:887`    | nicht gewählte Tagesbilder 80 % Deckkraft                      | 70 %                                               | zurück auf `opacity-80`                                                |
| `components/WeekdayPicker.tsx`                     | Abstand `gap-1` (4 px)                                         | `gap-0.5` (2 px)                                   | bleibt (Nachbarn, Tippflächen berühren sich sonst); kein Größenverlust |

Alte Fehler, die nicht neu sind, aber gegen die 44-px-Regel verstoßen: Suchbereiche „Häufig / Kürzlich / Eigene“
29 px hoch (schon in `HEAD`), Wochenleisten-Pfeile 32 px, Auswahlzeilen in `Select` und Menüs etwa 32 px.

## 2. Zwillingsgruppen und das gewählte Muster

Jede Gruppe: wo dasselbe verschieden gebaut ist, welches Muster gilt, warum. Komponentennamen verweisen auf
Abschnitt 3.

**Z1 Datensatzliste mit Aktion.** Papierkorb (`more/TrashPage.tsx:159`, `:187`, `:214`, `:241`, `:275`, Zeilen 56
oder 64 px, Knopf „Wiederherstellen“ outline 40 px drückt den Titel auf „Screenshot…“), Geräte
(`more/AccountPage.tsx:153`, ohne Seitenabstand, ohne Mindesthöhe), „Letzte Abrufe“ (`steps/StepsSettingsPage.tsx:149`),
Fehlerprotokoll (`more/DataPage.tsx:227`, eigener Scrollbereich mit `<br/>`), abgelehnte Datensätze
(`more/DataPage.tsx:137`, in `<details>`), Kreatin-Phasen (`more/CreatinePage.tsx:83`), Assistent-Verlauf
(`assistant/HistoryPage.tsx:215`), Meals (`meals/MealsPage.tsx:62`), Trainings (`exercise/TrainingsPage.tsx:74`),
eigene Lebensmittel (`foods/CustomFoodsPage.tsx:31`), Suchtreffer (`foods/AddFoodPage.tsx:531`, `:572`, `:598`,
`:635`), Trainingssuche (`exercise/TrainingSearchPage.tsx:340`), Gewichte (`progress/ProgressPage.tsx:188`), offene
Analysen (`ai/QueueList.tsx:91`), Fotos (`progress/photos/PhotosPage.tsx:279`), Portionen
(`foods/CustomFoodPage.tsx:386`), Ziel-Verlauf (`goals/GoalsPage.tsx:278`), Mehr (`more/MorePage.tsx:48`),
Namenslisten (`EditableNameList`, schon richtig).
Muster: **`ItemRow` erweitert** (K1) in **`ItemList`**. Warum: `ItemRow` ist schon die Komponente der Tabelle und
`EditableNameList` baut darauf; eine zweite Zeilenkomponente wäre der nächste Zwilling. Eine Zeile ist immer
mindestens 56 px hoch, links 16 px, rechts 8 px (vor einer Aktion) oder 16 px; Wert rechts immer über `value`;
Wischen über `onDelete`; eine Textaktion am Ende immer `RowAction` (eine Größe, ein Stil).

**Z2 Wert am Zeilenende.** Zahl ohne Einheit (Meals `MealsPage.tsx:70`, Zuletzt `AddFoodPage.tsx:606`, `:649`,
`MealLogView.tsx:214`), Zahl über „kcal“ in 11 px (`AddFoodPage.tsx:540`, `:580`), 14 px über „kcal/100 g“
(`CustomFoodsPage.tsx:38`), „N kcal“ in einer Zeile (`TrainingsPage.tsx:86`), Zahl über „N× eingetragen“
(`TrainingSearchPage.tsx:355`), kg plus Differenz (`ProgressPage.tsx:190`), Kreatin-Wert (`CreatinePage.tsx:103`).
Muster: `ItemRow value={{ value, unit?, sub?, tone? }}`: Zahl 16 px `font-semibold tabular`, Einheit direkt dahinter
`text-xs text-muted-foreground` (nie darunter), `sub` als zweite Zeile `text-xs`. Diät-Zeilen im Tagebuch
(`EntryRowBody`) bleiben bei der nackten Zahl: dort steht die Einheit im Kopf der Karte (Entscheidung O6).

**Z3 Kennzahl-Kacheln.** `diary/WeekReviewCard.tsx:87`, `diary/bolus/BolusPanel.tsx:87`, `day/CompleteDayPage.tsx:117`,
`steps/StepsPage.tsx:123`, `goals/RecalcGoalCard.tsx:70`, `goals/OnboardingPage.tsx:321`, `progress/ProgressPage.tsx:234`,
`reports/ReportsPage.tsx:183`, `progress/verlauf/parts.tsx:76` (`Figure`), `progress/verlauf/VerlaufView.tsx:205`,
`components/MacroPlanPicker.tsx:96`. Zahlen in `text-lg`, `text-stat`, `text-stat-lg`, `font-semibold` 14 px;
Beschriftung mal über, mal unter der Zahl. Muster: **`StatGrid` / `Stat`** (K2): Beschriftung oben `text-xs`, Zahl
`text-stat` (20 px, größer als jedes heutige `text-lg`), Einheit klein dahinter, Unterzeile `text-micro`. Größe `lg`
nur für die eine Zahl der Seite (Schritte, 30 px wie heute).

**Z4 Wertepaare.** `diary/CalorieCard.tsx:136`, `diary/bolus/BolusPanel.tsx:117`, `steps/StepsPage.tsx:138`,
`steps/StepsSettingsPage.tsx:93`, `:132`, `more/AccountPage.tsx:90`, `more/DataPage.tsx:83`, `:155`,
`goals/OnboardingPage.tsx:304`, `progress/photos/PhotoPage.tsx:87`, `progress/verlauf/VerlaufView.tsx:900`,
`progress/verlauf/TimelapseView.tsx:202`, `progress/verlauf/Lightbox.tsx:155`, `components/NutrientBreakdown.tsx:205`,
`components/NutrientEditor.tsx:192`. Muster: **`KeyValueList`** (K3), Zeile 48 px in Karten, `dense` 28 px für
Nährstofftabellen und Seitenleisten, `onPhoto` für die Großansicht. Ausnahme: `CalorieCard` behält seine Rechnung
(Ziel, Essen, Training, Übrig) als `KeyValueList dense` mit `strong` für die letzte Zeile.

**Z5 Der Tag, um den es geht.** `DayNote` (Formulare), eigene Zeile in `steps/StepsPage.tsx:119` und
`day/CompleteDayPage.tsx:115`, Zeile mit Badge in `exercise/SportPage.tsx:221` und `exercise/TrainingLogView.tsx:202`,
Datum im Titel `diary/DiaryMealPage.tsx:92`. Muster: **`PageMeta`** (K4), eine graue Zeile `text-sm` über dem
Inhalt mit optionalen Badges; `DayNote` rendert über `PageMeta`. `DiaryMealPage` behält das Datum im Titel (der
Titel ist dort ein Link-Ersatz für die Mahlzeit; Entscheidung O7).

**Z6 Karteninhalt und Untertitel.** Section-Körper mit `p-4`, `px-4 pb-4`, `p-4 pt-2`, `p-6`, `px-4 pb-2`,
`px-4 py-3`, `p-3.5`; Lücken `gap-1.5` bis `gap-4` für dieselbe Art Inhalt; Untertitel von Hand
(`VerlaufView.tsx:116`, `:140`, `GalleryView.tsx:60`, `TrainingLogView.tsx:210`, `TrainingEditorPage.tsx:253`,
`PhotosPage.tsx:265`), Kopfzeilen von Hand nachgebaut (`VerlaufView.tsx:852`, `CompareView.tsx:53`,
`GalleryView.tsx:59`), Karte von Hand (`CalorieCard.tsx:24`, `DayShareImage.tsx:67`, `TrainingSearchPage.tsx:340`,
`MealLogView.tsx:193`, `ScanPage.tsx:123`, `:154`). Muster: `Section` mit neuen Props `subtitle` und `meta`, Körper
immer `SectionBody` (K5), Abstände nach Abschnitt 6.

**Z7 Hinweise.** Von Hand getönte Kästen und lose Absätze: `diary/DiaryPage.tsx:119` (Ziele einrichten),
`day/CompleteDayPage.tsx:136`, `:153`, `:186`, `ai/CameraStep.tsx:110`, `components/PhotoCaptureSheet.tsx:139`,
`foods/ScanPage.tsx:123`, `:154`, `more/DataPage.tsx:103`, `more/ReminderPage.tsx:108`,
`progress/ExpenditureCard.tsx:145`, `:154`, `foods/CustomFoodPage.tsx:243`. Muster: `Callout` (Ton nach Bedeutung,
Knöpfe in `actions`); dieselbe Kamera-Fehlermeldung an vier Orten wird eine (`CameraUnavailable`, K14).

**Z8 Leer, nicht gefunden, laden.** Leer: volles `EmptyState` mit Icon in Karten (`TrashPage.tsx:129`,
`DiaryMealPage.tsx:145`, `CompareView.tsx:74`, `TimelapseView.tsx:97`, `GalleryView.tsx:77`), unter Überschrift
(`AddFoodPage.tsx:442`), mit Überschreibungen (`AddFoodPage.tsx:593`, `DataPage.tsx:224`), als Absatz mit Punkt
(`TrainingSearchPage.tsx:271`, `ProgressPage.tsx:323`, `HistoryPage.tsx:184`, `AccountPage.tsx:149`). Nicht gefunden:
`NotFoundPage` (6 Stellen) gegen `Page` plus `EmptyState` (`meals/MealPage.tsx:26`,
`exercise/TrainingEditorPage.tsx:70`, `diary/DiaryGroupPage.tsx:138`, `steps/StepsPage.tsx:48`,
`progress/verlauf/VerlaufPage.tsx:124`); im Screenshot hat „Lebensmittel nicht gefunden“ einen Knopf „Zurück“, „Meal
nicht gefunden“ keinen. Fehlerseite `app/router.tsx:424` eigener Aufbau. Laden: Skelette beim Lesen aus Dexie
(`DiaryPage.tsx:132`, `DiaryMealPage.tsx:54`, `DiaryGroupPage.tsx:130`, `FoodLogPage.tsx:89`, `:184`,
`MealPage.tsx:24`, `MealEditor.tsx:81`, `VerlaufPage.tsx:93`), Text „Wird geladen…“ für Server
(`AccountPage.tsx:147`). Muster: `EmptyState compact` in jeder Karte und unter jeder Überschrift, ohne Icon, ohne
Punkt; `NotFoundPage` für jeden fehlenden Datensatz; `ErrorPage` (K6) für den Routenfehler auf derselben Hülle;
nichts beim Lesen vom Gerät, `PageSkeleton`/`Skeleton` nur für Serverabfragen nach 300 ms (`useDelayed`, K6).

**Z9 Knöpfe in einer Karte.** Datenseite: outline, ghost, outline sm, ghost sm, outline volle Breite, ghost volle
Breite; Konto: default volle Breite, outline volle Breite, ghost mit `h-auto text-destructive`; Schritte: default,
outline, outline mit `text-destructive`, secondary sm; Papierkorb: ghost sm `text-destructive`; Verwerfen:
outline `text-destructive`. Muster: **`CardActions`** (K7): Knöpfe untereinander volle Breite in `grid gap-2 px-4
pb-4`, die wichtigste `variant="default"` nur wenn die Karte die Hauptsache der Seite ist, sonst alle `outline`;
löschende als neue Variante `variant="destructive-outline"`. Eine Textaktion in einer Kartenkopfzeile („Alle
löschen“) ist `Button variant="ghost" size="sm"` mit der neuen Variante `ghost-destructive`.

**Z10 Löschen eines geöffneten Datensatzes.** Rotes `IconDelete` in der Kopfzeile (7 Seiten), „Löschen“ im
Dialogfuß (`ProgressPage.tsx:463` Gewicht, `CreatinePage.tsx:216` Kreatin), Textknopf in der Großansicht
(`Lightbox.tsx:200`), Rückfrage plus Rückgängig (`StepsPage.tsx:103`, und im Tagebuch löscht Wischen denselben
Datensatz ohne Frage). Muster: rotes `IconDelete` oben rechts, sofort, mit `notify.undo`; in Dialogen über die neue
Prop `DialogHeader action` (K8); Rückfrage nur ohne Rückweg.

**Z11 Zweiter Weg zum Wischen.** Ohne sichtbaren zweiten Weg: Aktivitäten beim Eintragen eines Trainings
(`TrainingLogView.tsx:230`), Zutaten beim Eintragen eines Meals (`MealLogView.tsx:202`), offene Analysen
(`QueueList.tsx:89`), wartende Analysen im Tagebuch (`PendingAnalysisRow.tsx:55`), Bolus-Zeile (`BolusRow.tsx:39`),
Trainingspaket (`ExerciseCard.tsx:276`). Dazu entfernt der Training-Editor eine Aktivität mit X ohne Rückgängig
(`TrainingRow.tsx:63`). Muster: am Zeilenende `ItemRow` `action` mit `IconRemove` (X, „… weglassen“) für „nur
heute weglassen“, `IconDelete` für Löschen, beide mit Rückgängig. Tagebuchzeilen bekommen keinen Mülleimer (sie
öffnen eine Seite mit Papierkorb); die wartende Analyse und der Bolus bekommen ihn dort, wohin sie führen
(V12).

**Z12 Toasts.** 47 Undo-Toasts von Hand, 1 grüner Toast mit Rückgängig (`AddFoodPage.tsx:260`), 14 Namen ohne „…“,
6 Fehlertoasts mit Punkt. Muster: `notify.undo` überall; Namen des Datensatzes, um den es geht, in „…“; ein Ziel
(„in Mittagessen“) ohne; kein Punkt am Ende eines Toasts. Lint verbietet `notify(…, { action })` (Abschnitt 7).

**Z13 Dialoge mit Formular.** Rückfragen von Hand statt `ConfirmDialog` (`StepsPage.tsx:156`,
`StepsSettingsPage.tsx:178`, `AccountPage.tsx:239`, `DiaryGroupPage.tsx:485`, `ReviewStep.tsx:451`); „Neu
analysieren?“ zweimal mit verschiedenem Knopf („Analysieren“, „Neu analysieren“); Auswahlzeilen von Hand
(`SaveMealDialog.tsx:105`, `SaveTrainingDialog.tsx:88`); Namensfeld doppelt (`SaveMealDialog.tsx:114` kopiert
`NameDialog.tsx:81`); „Als Meal speichern“ in der KI-Prüfung über `NameDialog` statt `SaveMealDialog`
(`ReviewStep.tsx:465`); Titel zentriert nur bei `MealTimeDialog.tsx:77`. Muster: `ConfirmDialog` (bekommt
`description` als ReactNode und wechselnde Beschriftung), `ReanalyzeDialog` (K9), `RadioRow` (K10),
`SaveMealDialog` und `SaveTrainingDialog` nutzen `NameField` aus `NameDialog` (K10), Titel immer linksbündig.

**Z14 Wörter der Knöpfe.** „Übernehmen“ (`PhotoTimeDialog.tsx:128`, `ReminderPage.tsx:102`), „Ziele speichern“
(`GoalsPage.tsx:141`), „Speichern“ (`SaveTrainingDialog`) gegen „Meal speichern“ (`SaveMealDialog`), „Portion
speichern“ (`FoodLogPage.tsx:530`), „Lebensmittel speichern“ (`MealEditor.tsx:329`), „Eintragen“ für eine neue
Kreatin-Phase (`CreatinePage.tsx:240`). Muster: ein Dialog, der etwas zur Wiederverwendung anlegt, sagt
„<Ding> speichern“, weil der Titel mehrere Wege zeigt („Meal speichern“, „Training speichern“, „Portion
speichern“, „Lebensmittel speichern“); ein Formular einer Seite oder eines Einstellungsdialogs sagt „Speichern“;
Bearbeiten eines Eintrags „Änderungen übernehmen“; eine Kreatin-Phase ist eine Einstellung, also „Speichern“
(neu) und „Änderungen übernehmen“ (bearbeiten, wie heute). „Ziele speichern“ wird „Speichern“.

**Z15 Einstellungsseiten.** Sofort wirksam (Mehr-Schalter, Aussehen, Posen, Mahlzeiten-Namen, Kreatin je Dialog),
Fußleiste „Speichern“ mit `DiscardDialog` (Profil, Ziele, Tagesbeginn), Knopf in der Karte (Passwort), Knopf
„Übernehmen“ erscheint bei Änderung (Erinnerung), Speichern beim Verlassen des Felds ohne Rückmeldung
(Schritte-Mindestwert). Muster: eine Einstellung mit **einem** Wert wirkt sofort (Tagesbeginn, Erinnerungszeit,
Schritte ab), mit `notify.success` „Gespeichert“ wo man es sonst nicht sieht; ein Formular mit **mehreren
abhängigen** Werten (Profil, Ziele) behält Fußleiste und `DiscardDialog`; das Passwort wird ein Dialog (V4).

**Z16 Beschriftung über Auswahl und Feldern.** `ToggleGroup` mit `span` als Beschriftung oder ganz ohne
(`ProfilePage.tsx:100`, `:175`, `:192`, `TrainingFields.tsx:59`, `OnboardingPage.tsx:221`, `CustomFoodPage.tsx:318`,
`:344`, `ReportsPage.tsx:351`, `TimelapseView.tsx:176`, `TotalAmount.tsx:37`, `PoseChips.tsx:25`), Hinweise unter
Feldern als `p` von Hand (`AccountPage.tsx:137`, `LoginPage.tsx:101`, `ProfilePage.tsx:124`,
`CustomFoodPage.tsx:269`, `:309`), Feld mit nur `aria-label` (`StepsSettingsPage.tsx:333`, `NoteCard.tsx:69`),
Einheit außerhalb (`GoalsPage.tsx:191` mit `unitAfter`, im Onboarding drinnen), Platzhalter als Ersatz-Label
(„Bezeichnung“ plus „1 Stück…“, `CustomFoodPage.tsx:407`, `FoodLogPage.tsx:504`). Muster: **`Field`** (K11) für jede
Beschriftung über einem Bedienelement ohne eigenes Label (Gruppe mit `aria-labelledby`), **`TextField`** (K11) für
`Input` mit Label, Hinweis und Fehler; Einheit immer im Feld (E6), `unitAfter` entfällt.

**Z17 Gestrichelte „hinzufügen“-Flächen.** `DashedAddButton` (Posen, Namen) gegen outline-Knöpfe für dasselbe:
„Zutat hinzufügen“ (`DiaryGroupPage.tsx:466`, `MealEditor.tsx:294`, `ReviewStep.tsx:415`), „Aktivität
hinzufügen“ (`TrainingEditorPage.tsx:297`, outline sm), „Neues Training“ und „Eigene Sportart“ in der Suche
(`TrainingSearchPage.tsx:184`, `:198`), „Eigenes Lebensmittel anlegen“ (`AddFoodPage.tsx:437`), „Foto aufnehmen
oder wählen“ (`DiaryGroupPage.tsx:417`); gestrichelte Links von Hand mit `w-[calc(100%-2rem)]`
(`MealCard.tsx:281`, `ExerciseCard.tsx:179`), Ablagefläche von Hand (`MealCard.tsx:319`). Muster: `DashedAddButton`
mit `asChild` (für Links) und `size="lg"` (64 px, Ablagefläche).

**Z18 Große Kacheln mit Icon.** Plus-Blatt (`components/AddSheet.tsx:203`, rohes `button`, Icon 28 px), Kamera
nicht verfügbar (`ai/CameraStep.tsx:122`, 96 px hoch, Icon 28), Foto-Blatt (`PhotoCaptureSheet.tsx:143`, 80 px, Icon
24), Meal-Foto (`MealEditor.tsx:448`, 80 px, Icon 24), Etikett fotografieren (`CustomFoodPage.tsx:477`, waagrecht
mit Unterzeile). Muster: **`ActionTile`** (K12), Icon 32 px (neue Stufe `size-8`, O3), Höhe 96 px senkrecht.

**Z19 Bedienung auf dem Foto.** Mediathek-Knopf mit Scrim-Überschreibungen zweimal (`CameraStep.tsx:82`,
`PhotoCaptureSheet.tsx:166`), Fotoaktionen im Meal-Editor `secondary sm` und `icon-sm` (`MealEditor.tsx:426`),
Pfeile und Schließen der Großansicht mit Überschreibungen (`Lightbox.tsx:116`, `:145`), Pillen auf Fotos von Hand
(`LabelCaptureSheet.tsx:110`, `CompareView.tsx:260`, „Neu“ in `PhotoStrip`), Vorschau mit X doppelt
(`PhotoCaptureSheet.tsx:191` `ShotThumb` gegen `PhotoStrip`). Muster: `Button variant="on-photo"` (K13),
**`CameraControls`** (K14), **`PhotoBadge`** (K13), `PhotoStrip tone="onPhoto"` statt `ShotThumb`.

**Z20 Vorschläge und Unterzeilen.** Vorschlagsreihe zweimal (`diary/MealSuggestions.tsx:80` von Hand,
`exercise/TrainingChips.tsx:54` `ChipRow` in einem Feature), aufgeklappte Unterzeilen zweimal
(`MealCard.tsx:731`, `ExerciseCard.tsx:304`), runde getönte Icons zweimal (`StepsRow.tsx:29`, `BolusRow.tsx:46`, dazu
`BolusPanel.tsx:155`). Muster: **`SuggestionRow`**, **`SubRows`**, **`RowIcon`** (K15).

**Z21 Zeitraum und Legende.** Zeitraum ganz oben (`ReportsPage.tsx:142`), in der Kartenkopfzeile neben dem Titel
(`ProgressPage.tsx:278`, auf 375 px gedrängt), im Seitenkopf (`VerlaufPage.tsx:73`, Desktop), in der Kartenkopfzeile
(`VerlaufView.tsx:149`), Tempo im Inhalt (`TimelapseView.tsx:177`). Legenden: uPlot-Tabelle 12 px mit
klickbaren Zeilen von 20 px (`components/Chart.tsx:163`), `progress/chartLegend.tsx` (`dl`, 14 px),
`progress/verlauf/parts.tsx:97` (`ul`, 12 px). Muster: **`RangeSwitch`** als erste Zeile in der Karte, die er
filtert, volle Breite (auf der Desktop-Großansicht im Seitenkopf, dort Breite genug); **`PeriodNav`**;
**`ChartLegend`** (K16) für alle drei, Umschalten einer Reihe über 44-px-Knöpfe.

**Z22 Fotokacheln.** `ProgressPhotosSection.tsx:38` (Link 76 px), `GalleryView.tsx:89` (`PhotoButton` mit Zeilen),
`PhotosPage.tsx:279` (48 × 64 in Zeile), `PhotoPage.tsx:109` und `VerlaufView.tsx:887` (48 × 64), Filmstreifen
`Lightbox.tsx:237` (32 × 44), SVG-Bilder `VerlaufView.tsx:549` (42 × 56, nicht per Tastatur). Muster: **`PhotoTile`**
(K17, Bild plus bis zu zwei Zeilen darunter) für Galerie und Fortschrittskarte; `PhotoButton` für die
Bildreihen, mindestens 44 px breit.

**Z23 Kopf eines Lebensmittels oder einer Zutat.** Titelblock `FoodLogPage.tsx:422`, Zutatenkopf zweimal
(`IngredientCard.tsx:141`, `ReviewStep.tsx:526`). Muster: `IngredientCard` mit Slots `badge` und `children`, die KI-
Prüfung baut ihre Zeile daraus; `RecordTitle` (K17) für den Titelblock der Lebensmittelseite.

**Z24 Marke „N× eingetragen“.** `AddFoodPage.tsx:510` Badge „N× gegessen“, `:644` Unterzeile „N× eingetragen“,
`ReviewStep.tsx:521` „· N× gegessen“, `SportPage.tsx:225` getöntes Badge „23× eingetragen“,
`TrainingLogView.tsx:205`. Muster: Text „N× eingetragen“ (Wortregel: eintragen = ins Tagebuch), als
`Badge variant="secondary"` wenn neben einem Titel, sonst in der Unterzeile.

## 3. Neue Bausteine und Änderungen an der Bibliothek

Jeder Baustein kommt in die Galerie (`features/design/DesignPage.tsx`, Abschnitt in Klammern) und in die Tabelle des
Skills; erst dann wird er benutzt.

### K1 `ItemRow` erweitert, `ItemList`, `RowAction` (`components/ItemRow.tsx`; Galerie „Listen“)

```ts
export function ItemRow(props: {
  title: ReactNode;
  subtitle?: ReactNode; // one line, truncated
  lines?: { text: ReactNode; tone: 'error' | 'warn' }[]; // extra lines with an icon each (log rows)
  multiline?: boolean; // subtitle wraps (error log, assistant turns)
  badges?: ReactNode; // Badges after the title
  leading?: ReactNode; // icon (size-5 in a 28 px slot), RowIcon, MealPhoto size-12, ProgressImage 48 x 64
  value?: { value: ReactNode; unit?: string; sub?: ReactNode; tone?: 'exercise' | 'over' | 'good' };
  to?: LinkProps; // opens a page: rowWithLinkClass with a stretched link
  onOpen?: () => void; // opens a dialog or expands: RowButton (exists)
  openIcon?: ReactNode; // exists
  openLabel?: string; // exists
  trailing?: ReactNode; // exists: one action at the end (RowAction or an icon Button icon-lg)
  below?: ReactNode; // actions under the text (assistant turns: TextLinks)
  onDelete?: () => void; // wraps the row in SwipeToDelete
  deleteLabel?: string; // aria label of the swipe
  onPage?: boolean; // SwipeToDelete onPage (lists on the page ground)
  selected?: boolean; // bg-accent, aria-selected (selection mode on /progress/photos)
  className?: string;
}): JSX.Element;

export function ItemList(props: {
  label?: string; // aria-label of the ul
  onPage?: boolean; // -mx-4, rows on the page ground
  empty?: string; // EmptyState compact while there are no children
  more?: { label: string; onClick: () => void }; // FooterRow "Ältere laden" / "N weitere"
  children: ReactNode;
}): JSX.Element; // <ul class="divide-y divide-border/70">

export function RowAction(props: ComponentProps<typeof Button>): JSX.Element;
// Button variant="outline" size="sm" (32 px visible, 44 px hit area, text-sm), shrink-0
```

Regeln: Mindesthöhe 56 px immer (auch mit Bild; Fotozeilen 80 px weil das Bild 64 px hoch ist); `pl-4`, `pr-2` mit
`trailing`, sonst `pr-4`; Titel `text-base font-medium truncate`; `value` rechts vor `trailing`. Galerie: fünf
Beispiele (nur Titel, mit Wert, mit Bild und Wischen, mit `RowAction`, mit `lines`). Skill: Zeile „A row in a card
or a list of records“ ersetzt die bisherige `ItemRow`-Zeile, dazu „A row that opens a page: `ItemRow to`“ (die
Zeile „a `Link` with `rowWithLinkClass`“ bleibt nur für Tagebuchzeilen, die `EntryRowBody` tragen).

### K2 `StatGrid`, `Stat` (`components/StatGrid.tsx`; Galerie „Zahlen“)

```ts
export function StatGrid(props: { columns: 2 | 3 | 4; className?: string; children: ReactNode }): JSX.Element;
// <dl class="tabular grid grid-cols-N gap-2 text-center">; in a Section without title p-4, with title px-4 pb-4
export function Stat(props: {
  label: ReactNode; // dt, text-xs text-muted-foreground, above the figure
  value: ReactNode; // dd, text-stat font-bold (size lg: text-stat-lg)
  unit?: string; // text-sm font-semibold text-muted-foreground after the figure
  sub?: ReactNode; // dd, text-micro text-muted-foreground, truncate
  tone?: 'good' | 'over' | 'warn';
  size?: 'md' | 'lg'; // lg = the one figure of a page (steps)
  align?: 'center' | 'start'; // start for the steps tiles
}): JSX.Element;
```

### K3 `KeyValueList`, `KeyValueRow` (`components/KeyValueList.tsx`; Galerie „Zahlen“)

```ts
export function KeyValueList(props: {
  dense?: boolean;
  onPhoto?: boolean;
  className?: string;
  children: ReactNode;
}): JSX.Element;
// default: dl divide-y, rows min-h-12 px-4 text-sm; dense: rows py-1 text-sm, no dividers, no px (sidebars, nutrient tables use text-xs via `size="xs"`)
export function KeyValueRow(props: {
  label: ReactNode;
  value: ReactNode;
  strong?: boolean; // last row of a calculation: font-semibold, value text-stat
  tone?: 'over' | 'good' | 'muted';
  stacked?: boolean; // value under the label (an e-mail address)
  trailing?: ReactNode; // one icon Button (steps refresh)
}): JSX.Element;
```

### K4 `PageMeta` (`components/Page.tsx`; Galerie „Seite“)

`{ children: ReactNode; badges?: ReactNode }`, rendert `<p class="mb-3 flex flex-wrap items-center gap-2 text-sm
text-muted-foreground">`. `DayNote` rendert darüber. Nutzer: `StepsPage.tsx:119`, `CompleteDayPage.tsx:115`,
`SportPage.tsx:221`, `TrainingLogView.tsx:202`, `PhotosPage.tsx:182` („N von M gesichert“).

### K5 `Section` `subtitle`, `meta`, `SectionBody` (`components/Page.tsx`; Galerie „Karten“)

- `subtitle?: ReactNode`: grau `text-sm font-normal` hinter dem Titel in derselben Zeile (umbricht darunter).
- `meta?: ReactNode`: neben dem Titel, für „N kcal“ und Badges (Tagebuchkarten, `DayShareImage`).
- `onClick?: () => void` entfällt; `CalorieCard` bleibt eine `Section` mit `SectionBody` und einem `RowButton`
  innen (heute ist die ganze Karte das Tippziel; sie bleibt es über `RowButton className="p-4"` als einziges Kind).
- `SectionBody`: `{ className?; children }`, `grid gap-4 px-4 pb-4`; ohne Titel der Karte `pt-4` (die Karte gibt
  per Context weiter, ob sie einen Titel hat). Jede Karte mit Formular oder Text nutzt sie; Listen (`ItemList`)
  stehen ohne `SectionBody` randlos in der Karte.
- Titelgröße: bleibt `text-base` 16 px (Produktion). Der Skill wird korrigiert („`text-lg` 18 page titles,
  `text-base` 16 card titles“), O5.

### K6 `ErrorPage`, `useDelayed` (`components/NotFoundPage.tsx`, `hooks/useDelayed.ts`)

- `NotFoundPage` und neue `ErrorPage({ title, message, actions })` teilen eine Hülle: `Page` ohne Tab-Leiste,
  `EmptyState` mit `children` = Knöpfe (heute steht der Knopf außerhalb, `NotFoundPage.tsx:27`).
  `RouteError` (`app/router.tsx:424`) nutzt `ErrorPage` mit „Neu laden“ und „Zum Tagebuch“, ohne Erklärsatz.
- `useDelayed(active, 300)`: wird nach 300 ms wahr. `PageSkeleton` und `Skeleton` erscheinen nur darüber.
  `PageSkeleton.tsx:4` Kommentar wird „only for server requests, after 300 ms (`useDelayed`)“.

### K7 `CardActions`, Knopfvarianten (`components/CardActions.tsx`, `components/ui/button.tsx`)

- `CardActions`: `{ children }`, `grid gap-2 px-4 pb-4`, Knöpfe volle Breite.
- `Button variant="destructive-outline"`: `border-input text-destructive hover:bg-destructive/10`.
- `Button variant="ghost-destructive"`: `text-destructive hover:bg-destructive/10`.
- Ersetzt die Überschreibungen `text-destructive` an `Button` in `TrashPage.tsx:117`, `AccountPage.tsx:182`, `:190`,
  `StepsSettingsPage.tsx:120`, `CreatinePage.tsx:216` (entfällt ohnehin, Z10), `DiscardDialog.tsx:58`.
  Lint verbietet danach `text-destructive` an `<Button` (Abschnitt 7).

### K8 `DialogHeader action` (`components/ui/dialog.tsx`)

`DialogHeader` bekommt `action?: ReactNode`, rechts neben dem Titel (Titel links, Kopfzeile `flex items-start
justify-between`). Benutzt für das rote `IconDelete` (`Button variant="ghost" size="icon"`) in Gewicht- und
Kreatin-Dialog. `DialogTitle` überall linksbündig (`MealTimeDialog.tsx:77` verliert `text-center`); auf dem Telefon
zentriert die heutige `DialogHeader` nicht mehr (prüfen: `ui/dialog.tsx` `text-center sm:text-left` wird
`text-left`).

### K9 `ConfirmDialog` erweitert, `ReanalyzeDialog` (`components/ConfirmDialog.tsx`, `components/ReanalyzeDialog.tsx`)

- `ConfirmDialog`: `description` als ReactNode, `confirmLabel` und `busy` veränderlich (für „Gerätedaten löschen“
  mit dem Zustand „Hochladen fehlgeschlagen, trotzdem löschen“, `AccountPage.tsx:239`).
- `ReanalyzeDialog({ open, onOpenChange, photos: number, hint, onConfirm })`: Titel „Neu analysieren?“, `HintField`
  „Hinweis (optional)“, Knopf „Neu analysieren“. Ersetzt `DiaryGroupPage.tsx:485` und `ReviewStep.tsx:451`.

### K10 `RadioRow`, `CheckboxRow`, `NameField` (`components/ChoiceRows.tsx`, `components/NameDialog.tsx`)

- `RadioRow({ value, label, hint? })`: `Label` 44 px Zeile mit `RadioGroupItem`, ganze Zeile tippbar.
- `CheckboxRow({ checked, onCheckedChange, label, hint?, disabled? })`: dasselbe mit `Checkbox`; Text 16 px.
- `NameField` aus `NameDialog` exportiert (Label, `Input`, Enter bestätigt, `maxLength`); `SaveMealDialog` und
  `SaveTrainingDialog` nutzen ihn statt einer Kopie.
- Nutzer: `SaveMealDialog.tsx:105`, `SaveTrainingDialog.tsx:88`, `ShareDayDialog.tsx:140` (Checkbox heute 20 px
  Trefffläche), `PhotosPage.tsx:344` (Auswahl).

### K11 `Field`, `TextField` (`components/Field.tsx`; Galerie „Text“)

- `Field({ label, hint?, error?, children })`: Beschriftung `text-sm font-medium` über dem Kind, `role="group"` und
  `aria-labelledby` (für `ToggleGroup`, `ChoiceChips`, `ComputedValueField`-freie Gruppen), Hinweis `text-xs`, Fehler
  `text-xs text-destructive` mit `role="alert"`.
- `TextField({ label, value, onChange, hint?, error?, inputMode?, autoComplete?, enterKeyHint = 'done', type?,
placeholder?, maxLength?, id? })`: `Label` plus `Input`; Pflichtprop `label`.
- `Input` außerhalb von `TextField`, `SearchField`, `NameField` ist danach in `features/**` per Lint verboten.

### K12 `ActionTile` (`components/ActionTile.tsx`; Galerie „Knöpfe“)

`ComponentProps<'button'> & { icon: ReactNode; label: string; detail?: string; tone?: 'default' | 'primary';
orientation?: 'vertical' | 'horizontal'; asChild? }`. Senkrecht: `h-24 rounded-lg border`, Icon `size-8`, Text
`text-sm font-medium`; waagrecht: `min-h-16`, Icon links, `detail` darunter. Nutzer: `AddSheet.tsx:203` (drei
Kacheln, die mittlere `primary`), `CameraStep.tsx:122`, `PhotoCaptureSheet.tsx:143`, `MealEditor.tsx:448`,
`CustomFoodPage.tsx:477`.

### K13 `Button variant="on-photo"`, `PhotoBadge` (`components/ui/button.tsx`, `components/PhotoBadge.tsx`)

- `on-photo`: `bg-scrim/55 text-on-photo hover:bg-scrim/70`, runde Form über `size="icon-lg"` plus `rounded-full`
  in der Variante selbst. Ersetzt die Überschreibungen in `CameraStep.tsx:82`, `PhotoCaptureSheet.tsx:166`,
  `Lightbox.tsx:116`, `:145`, `MealEditor.tsx:426`, `TimelapseView.tsx:150`, `CompareView.tsx:278` (Griff 44 px, Icon
  aus `icons.ts` statt „⇔“).
- `PhotoBadge({ children })`: `h-7 rounded-full bg-scrim/60 px-3 text-sm text-on-photo`. Nutzer:
  `LabelCaptureSheet.tsx:110`, `CompareView.tsx:260`, „Neu“ in `PhotoStrip`.

### K14 `CameraControls`, `CameraUnavailable` (`components/CameraControls.tsx`)

- `CameraControls({ left?: ReactNode; shutter: ReactNode; right?: ReactNode })`: die Leiste unter dem Kamerabild
  (heute zweimal: `CameraStep.tsx:81`, `PhotoCaptureSheet.tsx:165`).
- `CameraUnavailable({ onLibrary, onCameraApp?, tone })`: `Callout tone="warn"` „Keine Kamera gefunden“ plus zwei
  `ActionTile` („Foto aufnehmen“, „Aus Mediathek“). Ersetzt `CameraStep.tsx:110`, `PhotoCaptureSheet.tsx:139`;
  `ScanPage.tsx:110` und `BarcodeScanSheet.tsx:26` behalten ihren Callout, aber mit demselben Satz.

### K15 `SuggestionRow`, `SubRows`, `RowIcon` (`components/SuggestionTile.tsx`, `components/SubRows.tsx`, `components/RowIcon.tsx`)

- `SuggestionRow({ caption, label, children })`: `ChipRow` aus `exercise/TrainingChips.tsx:54` in die Bibliothek,
  Überschrift als `ListHeading` mit neuer Prop `inset` (in einer Karte: `px-0 pt-0`, statt Überschreibung).
  Nutzer: `MealSuggestions.tsx:80`, `TrainingSuggestions`.
- `SubRows({ id, children })`: aufgeklappte Unterliste (Grund `bg-muted/40`, Zeilen `min-h-12 pl-10`). Nutzer:
  `MealCard.tsx:731`, `ExerciseCard.tsx:304`.
- `RowIcon({ icon, tone: 'exercise' | 'bolus', filled? })`: runder 32-px-Chip. Nutzer: `StepsRow.tsx:29`,
  `BolusRow.tsx:46`, `BolusPanel.tsx:155`.
- `DashedAddButton` bekommt `asChild` und `size?: 'default' | 'lg'` (lg = `h-16`).

### K16 `ChartLegend`, `RangeSwitch`, `PeriodNav`, `Scrubber` (`components/ChartLegend.tsx`, `components/RangeSwitch.tsx`, `components/Scrubber.tsx`)

- `ChartLegend({ items: { key, swatch: 'point' | 'line' | 'thickLine' | 'dash' | 'band' | 'region' | 'dot'; color;
label; value?; hidden?; onToggle? }[]; layout: 'inline' | 'table' })`: Text `text-sm`; mit `onToggle` ist jeder
  Eintrag ein Knopf mit 44-px-Fläche und `aria-pressed`. `Chart.tsx` schaltet die uPlot-Legende ab
  (`legend: { show: false }`), zeigt die Werte des Cursors über `ChartLegend layout="table"` (heute zeigt die
  uPlot-Tabelle sie) und das Umschalten der Reihen über `onToggle` (`u.setSeries(i, { show })`). Ersetzt
  `progress/chartLegend.tsx` und `verlauf/parts.tsx:97` (`LegendItem`, `Swatch`).
- `RangeSwitch<T>({ label, options, value, onChange })`: `ToggleGroup type="single" variant="outline"` volle
  Breite, `text-sm`. Platz: erste Zeile im `SectionBody` der Karte, die er filtert; filtert er die ganze Seite,
  erste Zeile der Seite (Berichte). Nutzer: `ReportsPage.tsx:142`, `ProgressPage.tsx:278` (wandert aus der
  Kopfzeile unter den Titel), `VerlaufView.tsx:149`, `VerlaufPage.tsx:73` (Desktop-Kopf, `headerExtra` statt
  `actions`), `TimelapseView.tsx:177` (Tempo, in `Field` „Tempo“).
- `PeriodNav({ label, onPrev, onNext, prevDisabled?, nextDisabled? })`: Pfeile `size="icon"` 40 px mit Fläche.
  Nutzer: `ReportsPage.tsx:159`.
- `Scrubber({ label, min, max, value, onChange })`: der einzige Schieber (Zeitraffer), kapselt `ui/slider`; die
  Lint-Ausnahme für `TimelapseView.tsx` entfällt.

### K17 `PhotoTile`, `RecordTitle`, `Stepper`, `BrandHeader`, `CopyField`, `StepList`, `Footnote`

- `PhotoTile({ photo, lines: ReactNode[], blurred?, to?, onClick?, width: 76 | 'fill' })`
  (`components/PhotoTile.tsx`). Nutzer: `ProgressPhotosSection.tsx:38`, `GalleryView.tsx:89`.
- `RecordTitle({ name, brand?, source?: ReactNode, group? })`: Name `text-title`, Zeile darunter. Nutzer:
  `FoodLogPage.tsx:422`.
- `Stepper({ steps: string[], current: number })`: Nutzer `OnboardingPage.tsx:204` (Beschriftung `text-xs`, wie heute).
- `BrandHeader({ line?: ReactNode })`: Logo 64 px, App-Name, Zeile. Nutzer: `AboutPage.tsx:10`, `LoginPage.tsx:62`.
- `CopyField({ label, value, hint? })`: Feldoptik (`rounded-md border-input bg-input-fill`), `font-mono text-sm`,
  „Kopieren“ als `Button variant="outline"` (40 px plus Fläche). Nutzer: `StepsSettingsPage.tsx:207`.
- `StepList({ steps: { title: ReactNode; detail?: ReactNode }[] })` und `InlineCode`. Nutzer:
  `StepsSettingsPage.tsx:236`, `app/AppBanners.tsx:225`, `AppearancePage.tsx:230`.
- `Footnote({ icon?, busy?, children })`: graue Zeile `text-xs` mit optionalem Icon oder `IconBusy`. Nutzer:
  `FoodLogPage.tsx:452` (Quellen), `ReviewStep.tsx:440` (Modell, Kosten), `AddFoodPage.tsx:496` (online),
  `ScanPage.tsx:117` (sucht), `MealLogView.tsx:235`, `MealEditor.tsx:321`, `PhotoCaptureSheet.tsx:186`.

### K18 Korrekturen an vorhandenen Bausteinen

| Baustein                                                  | Änderung                                                                                                                                     | Grund                                                                 |
| --------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| `ui/tabs.tsx`                                             | `TabsList` `h-11` (Trigger 38 px, `after:`-Fläche auf 44); Text `text-sm`                                                                    | 29 px heute                                                           |
| `SearchScopeTabs` (neu, `components/SearchScopeTabs.tsx`) | die Bereichs-Tabs mit „Filter aufheben“-X (`size-4`) und Klick-Logik; Props `{ tabs, value, filter, onPick, controls }`                      | zweimal kopiert (`AddFoodPage.tsx:293`, `TrainingSearchPage.tsx:229`) |
| `ui/select.tsx`                                           | `SelectItem` `min-h-11`; Trigger-Größe `multiline` (statt Überschreibung `ReviewStep.tsx:551`)                                               | 32 px                                                                 |
| `ui/dropdown-menu.tsx`                                    | `CheckboxItem` und `RadioItem` `min-h-11`, gewählt `bg-accent`; Menübreite eine Klasse `w-64`                                                | `MealNameMenu.tsx:42`, `HeaderMealPicker.tsx:67` patchen es           |
| `ui/badge.tsx`                                            | Varianten `exercise`, `good`, `warn`, `bolus`, `muted`                                                                                       | 8 Farbüberschreibungen                                                |
| `NutrientBreakdown.tsx:104`                               | kcal-Knopf `after:`-Fläche; Tönung `bg-muted` statt `bg-foreground/[0.06]`                                                                   | 42 px gemessen                                                        |
| `NutrientEditor.tsx`                                      | `NumberField size="compact"` statt `inputClassName`; `Label` statt `label`; Einheit im Feld                                                  | Überschreibungen                                                      |
| `NumberField`                                             | `size?: 'default'                                                                                                                            | 'compact'`(compact:`h-11 text-right`, feste Breite über `width: 'sm'  | 'md'`), `unitAfter` entfällt | Z16 |
| `TotalAmount.tsx`                                         | Label über dem Feld, Feld volle Breite (wie `HEAD` in `MealLogView`)                                                                         | kleiner als `HEAD`                                                    |
| `WeekStrip.tsx:25`, `:70`                                 | Pfeile `size="icon"`, Abstand zu den Tagen `gap-1.5`                                                                                         | 32 px gemessen                                                        |
| `Textarea`                                                | `autoGrow` in `NoteCard.tsx:69`, `TrainingFields.tsx:78`                                                                                     | Tabelle                                                               |
| `MealCard.tsx`, `ExerciseCard.tsx` Kopfzeile              | Icon-Knöpfe `gap-1.5`                                                                                                                        | „Aktionen für Training“ gemessen                                      |
| `ListHeading`                                             | Prop `inset` (in einer Karte)                                                                                                                | Überschreibungen `px-0 pt-0`                                          |
| `Callout`                                                 | Prop `title`                                                                                                                                 | `AppearancePage.tsx:232`                                              |
| `AssistantButton.tsx`                                     | Seitenknöpfe 44 px (`index.css:831`), Blasen-X `size="icon-sm"`-Fläche, Antwortoptionen `ActionChips`; `.ai-time` und `.ai-badge` aus Tokens | gemessen 42 und 32 px                                                 |
| Icon-Stufe `size-8` (32 px)                               | neue Stufe „Icon einer Kachel oder einer Zustandsgrafik“ (`ActionTile`, `AnalyzingOverlay.tsx:23`, `CompleteDayPage.tsx:163`)                | sonst würde 32 auf 24 schrumpfen, O3                                  |

### Galerie vervollständigen

Heute fehlen in `/design` (und damit im Tipp- und Kontrasttest): `Tabs`, `DropdownMenu`, `DisclosureRow`,
`SectionToggle`, `SwipeToDelete`, `PhotoStrip`, `NameDialog`, `DiscardDialog`, `NotFoundPage`, `PageSkeleton`,
`NutrientBreakdown`, `MacroBars`, `TapeMeasure`, `HintField`, `MarqueeText`, `ConflictBanner`, `MealPhoto`. Jede
bekommt ein Stück in der Galerie (Dialoge als Knopf, der sie öffnet; der Tipptest öffnet sie, siehe Abschnitt 7),
dazu alle neuen K1 bis K17.

## 4. Audit je Bereich

Spalten: Seite oder Datei, Abweichung, was stattdessen, Aufwand (S bis 1 h, M bis 4 h, L mehr), Block (Abschnitt 8).
Stellen, die eine Zwillingsgruppe vollständig nennt, stehen hier nur mit Verweis.

### 4.0 Gemessene Tippflächen unter 44 px (Chromium und WebKit gleich)

| Route                                           | Element                                          | Größe                | Abhilfe                                                                                                                                      | Block |
| ----------------------------------------------- | ------------------------------------------------ | -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- | ----- |
| `/`                                             | „Vorherige Woche“ / „Nächste Woche“              | 32 × 32              | K18 `WeekStrip`                                                                                                                              | 1     |
| `/`                                             | sieben Tage der Wochenleiste                     | 38 × 56              | Ausnahme `data-tap-exempt="grid"` (sieben Tage passen nicht in 44 px Breite; Nachbarn grenzen ohne Lücke an, WCAG 2.5.8 Abstand erfüllt), O8 | 1     |
| `/`                                             | „Aktionen für Training“                          | 40 × 40              | Kopfzeile `gap-1.5`                                                                                                                          | 1     |
| `/`                                             | „Tag abschließen“ (`NoteCard`, `Button asChild`) | 327 × 40             | Abstand zum Textfeld `mt-2`, Fläche prüfen                                                                                                   | 1     |
| `/add`, `/exercise`                             | „Häufig“, „Kürzlich“, „Eigene“                   | 118 × 29             | K18 `ui/tabs`, `SearchScopeTabs`                                                                                                             | 1     |
| `/entry/$id`, `/diary-meal`, `/diary-group/$id` | kcal-Knopf „Anteil am Tagesziel“                 | 100 × 42             | K18 `NutrientBreakdown`                                                                                                                      | 1     |
| `/settings/profile`                             | „Ziele neu berechnen“ (inline ohne Satz)         | 135 × 17             | `TextLink` (nicht inline)                                                                                                                    | 1     |
| `/about`                                        | „blsdb.de“, „openfoodfacts.org“                  | 60 × 17              | `TextLink inline` (stehen im Satz)                                                                                                           | 1     |
| Dialog „Tag teilen“                             | Checkbox „Essen“                                 | 20 × 20              | K10 `CheckboxRow`                                                                                                                            | 6     |
| Assistent                                       | Seitenknöpfe, Blasen-X, Antwortoptionen          | 42, 32, 40           | K18 `AssistantButton`                                                                                                                        | 1     |
| `/progress/verlauf`                             | Filmstreifen, SVG-Tagesbilder, Vergleichsgriff   | 32 × 44, 42 × 56, 36 | 44 px breit, `tabIndex`, Griff `size-11`                                                                                                     | 8     |
| `Chart` (Fortschritt, Berichte)                 | Legendenzeilen (klickbar)                        | etwa 20 hoch         | K16 `ChartLegend`                                                                                                                            | 8     |
| `Select`, Menüs                                 | Auswahlzeilen                                    | etwa 32 hoch         | K18                                                                                                                                          | 1     |

### 4.1 Tagebuch (`features/diary/**`, `features/day/**`, `RecalcGoalCard`)

| Stelle                                                                                                                                                                                                                                                                                                                                           | Abweichung                                                                  | Stattdessen                                                                                                                                                                                                               | Aufwand | Block |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------- | ----- |
| `DiaryPage.tsx:119`                                                                                                                                                                                                                                                                                                                              | „Ziele einrichten“: getönter Kasten von Hand, Icon `size-8`, Werbesatz      | `Callout` neutral mit `actions` Knopf „Ziele einrichten“, Satz entfällt                                                                                                                                                   | S       | 5     |
| `DiaryPage.tsx:132`, `DiaryMealPage.tsx:54`, `:128`, `DiaryGroupPage.tsx:130`                                                                                                                                                                                                                                                                    | Skelette beim Lesen vom Gerät                                               | nichts rendern (Z8)                                                                                                                                                                                                       | S       | 5     |
| `CalorieCard.tsx:24`                                                                                                                                                                                                                                                                                                                             | Karte von Hand, `FooterRow` mit `-mx-4 -mb-4 w-[calc(…)]`                   | `Section` + `RowButton` + `FooterRow className="border-t px-4"` (K5)                                                                                                                                                      | M       | 5     |
| `CalorieCard.tsx:136`                                                                                                                                                                                                                                                                                                                            | Wertepaare von Hand, Zahl `text-lg`                                         | `KeyValueList dense`, letzte Zeile `strong` (Z4)                                                                                                                                                                          | M       | 4     |
| `CalorieCard.tsx:90`                                                                                                                                                                                                                                                                                                                             | „Training (nicht angerechnet)“ als Text; anderswo Badge                     | `Badge variant="muted"` „nicht angerechnet“                                                                                                                                                                               | S       | 4     |
| `CalorieCard.tsx:46`                                                                                                                                                                                                                                                                                                                             | `TextLink` mit `min-h-8`                                                    | ohne Überschreibung                                                                                                                                                                                                       | S       | 1     |
| `WeekReviewCard.tsx:77`, `RecalcGoalCard.tsx:58`                                                                                                                                                                                                                                                                                                 | Schließen `icon-sm`                                                         | `size="icon"`                                                                                                                                                                                                             | S       | 1     |
| `WeekReviewCard.tsx:87`, `BolusPanel.tsx:87`, `CompleteDayPage.tsx:117`, `RecalcGoalCard.tsx:70`                                                                                                                                                                                                                                                 | Kennzahlen von Hand                                                         | `StatGrid` (Z3)                                                                                                                                                                                                           | M       | 4     |
| `RecalcGoalCard.tsx:81`                                                                                                                                                                                                                                                                                                                          | Aktion `Button size="sm"` (Link zu einer Seite)                             | `FooterRow asChild icon="right"` „Ziel neu berechnen“                                                                                                                                                                     | S       | 5     |
| `NoteCard.tsx:69`                                                                                                                                                                                                                                                                                                                                | Textfeld ohne `autoGrow`, ohne sichtbares Label                             | `Textarea autoGrow`, `aria-labelledby` auf den Kartentitel „Notiz“                                                                                                                                                        | S       | 6     |
| `NoteCard.tsx:78`                                                                                                                                                                                                                                                                                                                                | Status und Link vermischt, Link 20 px ohne Fläche                           | `Footnote` „Abgeschlossen um 12:00“ + `TextLink` „Prognose ansehen“                                                                                                                                                       | S       | 4     |
| `NoteCard.tsx:117`, `MealCard.tsx:425`, `:440`, `ExerciseCard.tsx:372`, `:386`, `MealSuggestions.tsx:37`, `:73`, `DiaryDnd.tsx:113`, `:118`, `MealTimeDialog.tsx:66`, `PendingAnalysisRow.tsx:49`, `TrainingSortable.tsx:159`, `BolusPanel.tsx:195`, `BolusRow.tsx:33`, `ClipboardMenu.tsx:60`, `DiaryMealMenu.tsx:85`, `DiaryGroupPage.tsx:270` | Undo von Hand, Namen ohne „…“                                               | `notify.undo`, „…“ (Z12)                                                                                                                                                                                                  | S je    | 2     |
| `MealCard.tsx:111`, `:261`, `DayShareImage.tsx:73`                                                                                                                                                                                                                                                                                               | `mb-[18px]` frei                                                            | `mb-4.5` (Konvention Abschnitt 6)                                                                                                                                                                                         | S       | 5     |
| `MealCard.tsx:131`, `ExerciseCard.tsx:126`, `DayShareImage.tsx:118`                                                                                                                                                                                                                                                                              | Titel mit „N kcal“ von Hand                                                 | `Section meta` (K5)                                                                                                                                                                                                       | S       | 5     |
| `MealCard.tsx:138`, `:265`, `ExerciseCard.tsx:139`                                                                                                                                                                                                                                                                                               | Kopf-Icons ohne bzw. mit `gap-1`                                            | `gap-1.5`                                                                                                                                                                                                                 | S       | 1     |
| `MealCard.tsx:198`                                                                                                                                                                                                                                                                                                                               | `MealStamp` `h-[22px]` frei                                                 | `h-6` (24 px, nicht kleiner)                                                                                                                                                                                              | S       | 5     |
| `MealCard.tsx:201`, `:206`                                                                                                                                                                                                                                                                                                                       | Badge-Farben von Hand (`bg-bolus/15`, `text-muted-foreground`)              | `Badge variant="bolus"` / `"muted"`                                                                                                                                                                                       | S       | 7     |
| `MealCard.tsx:281`, `:331`, `:319`, `ExerciseCard.tsx:175`                                                                                                                                                                                                                                                                                       | gestrichelte Flächen von Hand                                               | `DashedAddButton asChild`, `size="lg"` (Z17)                                                                                                                                                                              | S       | 7     |
| `MealCard.tsx:694`, `PendingAnalysisRow.tsx:57`, `DayShareImage.tsx:152`                                                                                                                                                                                                                                                                         | Vorschaubild 40 oder 48 px, Platzhalter von Hand                            | eine Größe `size-12` (48 px, nicht kleiner) über `MealPhoto` mit `placeholder`                                                                                                                                            | S       | 3     |
| `MealCard.tsx:731`, `ExerciseCard.tsx:304`                                                                                                                                                                                                                                                                                                       | Unterliste doppelt                                                          | `SubRows` (K15)                                                                                                                                                                                                           | M       | 7     |
| `ExerciseCard.tsx:276`                                                                                                                                                                                                                                                                                                                           | Paket löschen nur per Wischen                                               | aufgeklappt letzte Unterzeile `RowButton` mit `IconDelete` „Alle N Aktivitäten löschen“ (Rückgängig) (V12); superseded 2026-12-20 by `2026-12-trainingspaket-seite.md`: the package's second way is the trash on its page | M       | 3     |
| `MealSuggestions.tsx:80`, `:83`, `:89`                                                                                                                                                                                                                                                                                                           | Vorschlagsreihe von Hand, `ListHeading` mit Überschreibung, Icon `size-3.5` | `SuggestionRow` (K15); `size-3.5` als dokumentierte Stufe in `SuggestionTile` (Skill)                                                                                                                                     | S       | 7     |
| `PendingAnalysisRow.tsx:55`                                                                                                                                                                                                                                                                                                                      | nur Wischen                                                                 | Mülleimer in der Zeile der offenen Analyse auf `/photo` (`QueueList`, V12)                                                                                                                                                | M       | 3     |
| `PendingAnalysisRow.tsx:81`                                                                                                                                                                                                                                                                                                                      | Fehlertext `text-over`                                                      | `text-destructive`                                                                                                                                                                                                        | S       | 4     |
| `DiaryDnd.tsx:173`                                                                                                                                                                                                                                                                                                                               | Ziehvorschau von Hand mit „N kcal“                                          | `EntryRowBody` in `rowClass`-Kasten                                                                                                                                                                                       | S       | 3     |
| `StripDay.tsx:116`                                                                                                                                                                                                                                                                                                                               | `leading-[15px]`                                                            | `leading-4`                                                                                                                                                                                                               | S       | 5     |
| `DayShareImage.tsx:48`, `:67`                                                                                                                                                                                                                                                                                                                    | Zeile und Karte nachgebaut                                                  | `ItemRow` (statisch) und `Section` + `SectionBody`                                                                                                                                                                        | S       | 5     |
| `ShareDayDialog.tsx:140`                                                                                                                                                                                                                                                                                                                         | Checkbox nur über das Wort tippbar, 14 px                                   | `CheckboxRow`                                                                                                                                                                                                             | S       | 6     |
| `BolusPanel.tsx:104`, `:105`, `:155`                                                                                                                                                                                                                                                                                                             | Absatz als Überschrift, Wertepaare von Hand mit `-mx-4`, Haken von Hand     | `ListHeading inset`, `KeyValueList`, `RowIcon filled`                                                                                                                                                                     | M       | 4     |
| `BolusPanel.tsx:43`                                                                                                                                                                                                                                                                                                                              | Spritze `aria-expanded:bg-accent`                                           | `aria-pressed` (Werkzeug an/aus, Skill)                                                                                                                                                                                   | S       | 6     |
| `BolusRow.tsx:39`                                                                                                                                                                                                                                                                                                                                | nur Wischen                                                                 | `BolusPanel` bekommt als letzte Zeile `RowButton` „Bolus entfernen“ mit `IconDelete` (V12)                                                                                                                                | S       | 3     |
| `DiaryMealPage.tsx:145`                                                                                                                                                                                                                                                                                                                          | volles `EmptyState` in Karte                                                | `compact`                                                                                                                                                                                                                 | S       | 5     |
| `DiaryGroupPage.tsx:138`                                                                                                                                                                                                                                                                                                                         | fehlender Eintrag als `EmptyState`                                          | `NotFoundPage`                                                                                                                                                                                                            | S       | 5     |
| `DiaryGroupPage.tsx:417`, `:466`                                                                                                                                                                                                                                                                                                                 | „Foto aufnehmen oder wählen“, „Zutat hinzufügen“ outline                    | `DashedAddButton`                                                                                                                                                                                                         | S       | 7     |
| `DiaryGroupPage.tsx:439`                                                                                                                                                                                                                                                                                                                         | `Input` ohne `enterKeyHint`                                                 | `TextField`                                                                                                                                                                                                               | S       | 6     |
| `DiaryGroupPage.tsx:240`, `:260`                                                                                                                                                                                                                                                                                                                 | Toast mit Punkt                                                             | ohne Punkt                                                                                                                                                                                                                | S       | 2     |
| `DiaryGroupPage.tsx:485`                                                                                                                                                                                                                                                                                                                         | „Neu analysieren?“ von Hand                                                 | `ReanalyzeDialog`                                                                                                                                                                                                         | S       | 6     |
| `MealTimeDialog.tsx:77`, `:98`                                                                                                                                                                                                                                                                                                                   | Titel zentriert, `rounded-md` an `ToggleGroup`                              | Standard (K8)                                                                                                                                                                                                             | S       | 6     |
| `MealNameMenu.tsx:42`, `:60`                                                                                                                                                                                                                                                                                                                     | `CheckboxItem` gepatcht, Breite `w-59`                                      | K18 Menü                                                                                                                                                                                                                  | S       | 1     |
| `ClipboardMenu.tsx:46`                                                                                                                                                                                                                                                                                                                           | Menükopf mit drei Spans                                                     | `DropdownMenuLabel` mit `subtitle` (ui)                                                                                                                                                                                   | S       | 1     |
| `StepsPage.tsx:48`                                                                                                                                                                                                                                                                                                                               | fehlender Tag als `EmptyState`                                              | `NotFoundPage`                                                                                                                                                                                                            | S       | 5     |
| `StepsPage.tsx:103`, `:156`                                                                                                                                                                                                                                                                                                                      | Löschen fragt und hat Rückgängig; im Tagebuch löscht Wischen ohne Frage     | ohne Frage, mit Rückgängig (V1)                                                                                                                                                                                           | S       | 6     |
| `StepsPage.tsx:119`, `CompleteDayPage.tsx:115`                                                                                                                                                                                                                                                                                                   | Datumszeile von Hand                                                        | `PageMeta`                                                                                                                                                                                                                | S       | 4     |
| `StepsPage.tsx:123`, `:138`                                                                                                                                                                                                                                                                                                                      | Kacheln (dritter Stil), Wertzeile mit Abruf-Knopf                           | `StatGrid columns=2` `size="lg"` `align="start"`, `KeyValueRow trailing`                                                                                                                                                  | M       | 4     |
| `StepsRow.tsx:29`, `BolusRow.tsx:46`                                                                                                                                                                                                                                                                                                             | runder Chip von Hand                                                        | `RowIcon`                                                                                                                                                                                                                 | S       | 7     |
| `StepsSettingsPage.tsx`                                                                                                                                                                                                                                                                                                                          | siehe 4.6                                                                   |                                                                                                                                                                                                                           |         |       |
| `CompleteDayPage.tsx:136`, `:153`, `:186`                                                                                                                                                                                                                                                                                                        | Hinweise als Absatz in Karte                                                | `Callout` (`neutral`, `actions` „Schnell schätzen“ bzw. „Gewicht eintragen“)                                                                                                                                              | S       | 5     |
| `CompleteDayPage.tsx:161`, `:163`                                                                                                                                                                                                                                                                                                                | Karte `p-6`, Icons `size-8`                                                 | `SectionBody`; Icons bleiben 32 px über die neue Stufe `size-8`                                                                                                                                                           | S       | 5     |

### 4.2 Essen eintragen und Lebensmittel (`features/foods/**`, `features/ai/**`, `features/meals/**`, Teile in `components/`)

| Stelle                                                                                                 | Abweichung                                                                                | Stattdessen                                                                                                                      | Aufwand | Block |
| ------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- | ------- | ----- |
| `AddFoodPage.tsx:293`, `TrainingSearchPage.tsx:229`                                                    | Bereichs-Tabs kopiert, 29 px, `text-xs`, X `size-3`                                       | `SearchScopeTabs` (K18)                                                                                                          | S       | 1     |
| `AddFoodPage.tsx:235`, `:260`                                                                          | Toast ohne „…“; grüner Erfolg mit Rückgängig                                              | `notify.undo`                                                                                                                    | S       | 2     |
| `AddFoodPage.tsx:319`, `:388`                                                                          | `TextLink` im Satz nicht `inline`, `min-h-10`                                             | `TextLink inline`                                                                                                                | S       | 1     |
| `AddFoodPage.tsx:398`                                                                                  | Überschrift „Meals (n)“ von Hand                                                          | `ListHeading`                                                                                                                    | S       | 3     |
| `AddFoodPage.tsx:437`                                                                                  | „Eigenes Lebensmittel anlegen“ outline in der Liste                                       | `DashedAddButton asChild`                                                                                                        | S       | 7     |
| `AddFoodPage.tsx:442`, `:593`                                                                          | `EmptyState` nicht kompakt unter Überschrift, Überschreibung                              | `compact`                                                                                                                        | S       | 5     |
| `AddFoodPage.tsx:496`                                                                                  | Online-Status als loser Absatz                                                            | `Footnote`                                                                                                                       | S       | 4     |
| `AddFoodPage.tsx:510`, `:644`                                                                          | „N× gegessen“ (Badge) gegen „N× eingetragen“ (Text)                                       | Z24                                                                                                                              | S       | 3     |
| `AddFoodPage.tsx:531`, `:572`, `:598`, `:635`                                                          | vier Zeilenbauweisen, Wert dreimal verschieden                                            | `ItemRow to value` (Z1, Z2)                                                                                                      | M       | 3     |
| `AddFoodPage.tsx:536`                                                                                  | `Badge variant="outline"` „Meal“                                                          | `secondary`                                                                                                                      | S       | 3     |
| `CustomFoodsPage.tsx:31`, `:38`                                                                        | Zeile von Hand, Wert 14 px                                                                | `ItemList onPage`, `ItemRow to value`                                                                                            | S       | 3     |
| `CustomFoodPage.tsx:179`, `:218`                                                                       | „Lebensmittel angelegt“, Undo von Hand                                                    | „„<Name>“ gespeichert“, `notify.undo`                                                                                            | S       | 2     |
| `CustomFoodPage.tsx:243`                                                                               | loses Badge „Kopie von Open Food Facts“                                                   | `PageMeta badges`                                                                                                                | S       | 4     |
| `CustomFoodPage.tsx:258`, `:273`, `:286`, `:408`                                                       | `Input` ohne `enterKeyHint`, Fehler und Hinweise von Hand                                 | `TextField`                                                                                                                      | S       | 6     |
| `CustomFoodPage.tsx:296`                                                                               | Icon-Knopf „Barcode scannen“ im Feld                                                      | bleibt (O1, freigegebene Icons)                                                                                                  | .       | .     |
| `CustomFoodPage.tsx:318`, `:344`                                                                       | `ToggleGroup` mit `span` oder ohne Beschriftung                                           | `Field` „Einheit“, „Angaben“                                                                                                     | S       | 6     |
| `CustomFoodPage.tsx:386`                                                                               | Portionen als getönte Kästen mit X `icon-sm`                                              | `ItemList` in der Karte, `ItemRow trailing` `IconDelete` (Rückgängig, Entwurf)                                                   | M       | 3     |
| `CustomFoodPage.tsx:407`, `FoodLogPage.tsx:504`, `:513`                                                | Label „Bezeichnung“ + Platzhalter; Label „g“ bzw. „Menge in g“ plus Einheit g             | `TextField` „Bezeichnung“ (Platzhalter „z. B. Scheibe…“), `NumberField` „Menge“ `unit`                                           | S       | 6     |
| `CustomFoodPage.tsx:427`                                                                               | „Portion hinzufügen“                                                                      | „Portion speichern“ (aria)                                                                                                       | S       | 2     |
| `CustomFoodPage.tsx:477`                                                                               | Kachel aus `Button` mit vier Überschreibungen, Icon `size-7`                              | `ActionTile orientation="horizontal"`                                                                                            | S       | 7     |
| `CustomFoodPage.tsx:489`                                                                               | Unterzeile erklärt den Knopf                                                              | bleibt als `detail` (sagt, was befüllt wird: Daten, nicht Bedienung)                                                             | .       | .     |
| `FoodLogPage.tsx:89`, `:184`                                                                           | Skelett sofort, auch für Gerätedaten                                                      | nur Serverabfrage, nach 300 ms (`useDelayed`)                                                                                    | M       | 5     |
| `FoodLogPage.tsx:289`, `:322`, `:335`                                                                  | Namen ohne „…“, Undo von Hand                                                             | Z12                                                                                                                              | S       | 2     |
| `FoodLogPage.tsx:355`                                                                                  | Fußknopf `w-full`                                                                         | ohne                                                                                                                             | S       | 5     |
| `FoodLogPage.tsx:422`                                                                                  | Titelblock von Hand                                                                       | `RecordTitle`                                                                                                                    | M       | 4     |
| `FoodLogPage.tsx:449`, `MealLogView.tsx:221`, `:241`                                                   | `NutrientBreakdown px-4 pb-3`                                                             | `SectionBody` (pb-4)                                                                                                             | S       | 5     |
| `FoodLogPage.tsx:452`                                                                                  | Quellen als lose Absätze                                                                  | `Footnote`                                                                                                                       | S       | 4     |
| `FoodLogPage.tsx:530`                                                                                  | „Portion speichern“                                                                       | bleibt (Z14)                                                                                                                     | .       | .     |
| `QuickAddPage.tsx:89`                                                                                  | Undo von Hand, kein Name                                                                  | `notify.undo('„<Titel>“ gelöscht')`                                                                                              | S       | 2     |
| `QuickAddPage.tsx:103`, `ai/PhotoPage.tsx:166`                                                         | dasselbe Formular einmal in Karte, einmal ohne                                            | beide in `Section` + `SectionBody`                                                                                               | S       | 5     |
| `QuickEntryFields.tsx:62`, `:84`, `ai/PhotoPage.tsx:174`, `:176`, `ai/PreviewStep.tsx:89`, `:98`       | Erklärsätze                                                                               | entfallen (V10)                                                                                                                  | S       | 5     |
| `QuickEntryFields.tsx:106`                                                                             | „Kohlenh.“                                                                                | bleibt (gleiche Kurzform wie `GoalsPage`, `MacroPlanPicker`; Platz)                                                              | .       | .     |
| `QuickEntryFields.tsx:120`                                                                             | „Makros ergeben ≈ N kcal. Übernehmen“ von Hand                                            | Kalorien folgen den Makros wie im eigenen Lebensmittel (`kcalFromMacrosEu`, bis getippt), Anzeige über `ComputedValueField` (V9) | M       | 6     |
| `ScanPage.tsx:117`, `:123`, `:154`                                                                     | Busy-Zeile, Ergebnisfelder als Karte von Hand; „Weiter scannen“ einmal Link, einmal Knopf | `Footnote busy`; `Callout` mit `actions` (immer `Button variant="outline"` „Weiter scannen“)                                     | M       | 5     |
| `ScanPage.tsx:192`                                                                                     | Code-Feld ohne `enterKeyHint`                                                             | `TextField enterKeyHint="search"`                                                                                                | S       | 6     |
| `ai/PhotoPage.tsx:108`, `:181`                                                                         | Busy im Knopf, Kasten für Overlay von Hand                                                | `IconBusy` im `Button` (wie `useSubmitting`), Kasten in `AnalyzingOverlay`                                                       | S       | 5     |
| `ai/CameraStep.tsx:82`, `:110`, `:122`, `components/PhotoCaptureSheet.tsx:139`, `:143`, `:166`, `:191` | Kamerafehler zweimal von Hand, Kacheln, Mediathek-Knopf, Vorschau mit X                   | `CameraUnavailable`, `CameraControls`, `ActionTile`, `on-photo`, `PhotoStrip tone="onPhoto"` (Z18, Z19)                          | M       | 7     |
| `ai/QueueList.tsx:37`                                                                                  | `Section className="mt-4"`                                                                | Abstand Abschnitt 6 (`mb-4` der Karte davor)                                                                                     | S       | 5     |
| `ai/QueueList.tsx:75`, `:111`                                                                          | Anweisung „bitte prüfen“, Titel 14 px, Zustand als Titel                                  | `ItemRow title`=Hinweis (wie `PendingAnalysisRow`), `badges` Zustand                                                             | S       | 3     |
| `ai/QueueList.tsx:89`                                                                                  | nur Wischen                                                                               | `ItemRow trailing` `IconDelete` mit Rückgängig (V12)                                                                             | S       | 3     |
| `ai/ReviewStep.tsx:284`                                                                                | X neben dem Zurück-Pfeil, gleiche Wirkung                                                 | X entfällt (V13)                                                                                                                 | S       | 6     |
| `ai/ReviewStep.tsx:311`                                                                                | Undo von Hand                                                                             | `notify.undo`                                                                                                                    | S       | 2     |
| `ai/ReviewStep.tsx:404`                                                                                | `ActionChips` mit Überschreibungen                                                        | ohne                                                                                                                             | S       | 7     |
| `ai/ReviewStep.tsx:414`                                                                                | „Zutat hinzufügen“ outline                                                                | `DashedAddButton`                                                                                                                | S       | 7     |
| `ai/ReviewStep.tsx:440`                                                                                | Modell- und Kostenzeile                                                                   | `Footnote`                                                                                                                       | S       | 4     |
| `ai/ReviewStep.tsx:451`                                                                                | Rückfrage von Hand                                                                        | `ReanalyzeDialog`                                                                                                                | S       | 6     |
| `ai/ReviewStep.tsx:465`                                                                                | „Als Meal speichern“ über `NameDialog`, Satz erklärt Bedienung                            | `SaveMealDialog` (CLAUDE.md), ohne Satz                                                                                          | M       | 6     |
| `ai/ReviewStep.tsx:526`, `IngredientCard.tsx:141`                                                      | Zutatenkopf doppelt                                                                       | `IngredientCard` mit Slots (Z23)                                                                                                 | M       | 7     |
| `ai/ReviewStep.tsx:530`                                                                                | `Badge variant="outline"`                                                                 | `variant="warn"` „unsicher“                                                                                                      | S       | 7     |
| `ai/ReviewStep.tsx:551`, `:558`, `MealTargetSelect.tsx:48`                                             | Select-Überschreibung, Zeilen 32 px                                                       | K18                                                                                                                              | S       | 1     |
| `MealEditor.tsx:181`, `:329`                                                                           | Toast mit erklärender Beschreibung; Dialogsatz erklärt                                    | nur Nachricht; Satz kürzen auf die Folge („Erscheint unter Eigene Lebensmittel“)                                                 | S       | 2     |
| `MealEditor.tsx:212`, `MealLogView.tsx:111`, `:132`, `MealsPage.tsx:57`                                | Undo von Hand, Namen ohne „…“                                                             | Z12                                                                                                                              | S       | 2     |
| `MealEditor.tsx:232`                                                                                   | dasselbe Icon für „Als Lebensmittel speichern“ wie für „Als Meal speichern“               | eigenes Icon `IconSaveAsFood` (`Salad`, wie vor E22) in `icons.ts`, O1                                                           | S       | 7     |
| `MealEditor.tsx:294`                                                                                   | „Zutat hinzufügen“ outline                                                                | `DashedAddButton`                                                                                                                | S       | 7     |
| `MealEditor.tsx:321`                                                                                   | Zeile „pro 100 g“ von Hand                                                                | `Footnote`                                                                                                                       | S       | 4     |
| `MealEditor.tsx:426`, `:448`                                                                           | Fotoaktionen `secondary sm` / `icon-sm`, Kacheln                                          | `on-photo`, `ActionTile`                                                                                                         | S       | 7     |
| `MealLogView.tsx:162`                                                                                  | Stift ohne Wort                                                                           | bleibt (O1)                                                                                                                      | .       | .     |
| `MealLogView.tsx:193`                                                                                  | Fotokarte von Hand                                                                        | `Section` mit `MealPhoto` randlos                                                                                                | S       | 5     |
| `MealLogView.tsx:202`                                                                                  | „weglassen“ nur per Wischen                                                               | `ItemRow trailing` X „„…“ weglassen“ (V12)                                                                                       | S       | 3     |
| `MealLogView.tsx:204`                                                                                  | `RowButton` mit nachgebautem Pfeil                                                        | `ItemRow onOpen openIcon` (Pfeil aus `tappable`, exportiert als `RowArrow`)                                                      | S       | 3     |
| `MealLogView.tsx:243`, `:244`                                                                          | Kartentitel „Eintragen“ (Verb), `gap-4` gegen `gap-3` in den Geschwistern                 | Titel „Menge“, `SectionBody`                                                                                                     | S       | 5     |
| `MealPage.tsx:24`, `:26`                                                                               | `PageSkeleton` beim Lesen vom Gerät, nicht gefunden von Hand                              | nichts; `NotFoundPage`                                                                                                           | S       | 5     |
| `AddSheet.tsx:203`                                                                                     | rohe Kachelknöpfe                                                                         | `ActionTile`                                                                                                                     | M       | 7     |
| `HeaderMealPicker.tsx:47`, `:67`                                                                       | `Button` mit Überschreibungen, Menüzeilen gepatcht                                        | `InlineTarget` zweizeilig (Prop `twoLine`), K18 Menü                                                                             | S       | 1     |
| `NutrientEditor.tsx:93`, `:106`, `:110`, `:192`                                                        | Feld-Überschreibungen, rohes `label`, Tönung von Hand, Wertepaare                         | K18, `Label`, `bg-input-fill`, `KeyValueList dense`                                                                              | M       | 6     |
| `NutrientBreakdown.tsx:101`, `:205`, `:354`                                                            | zweite Titelart, Wertepaare, eigener Balken                                               | Titel nur über `Section title`; `KeyValueList dense`; `TargetBar variant="min"`                                                  | M       | 4     |
| `TotalAmount.tsx:22`, `:37`, `:50`, `:58`                                                              | veralteter Kommentar, Ersatz-Label, Label links, feste Breite                             | K18 `TotalAmount`                                                                                                                | S       | 6     |
| `SaveMealDialog.tsx:105`, `:114`                                                                       | Radiozeilen, Namensfeld kopiert                                                           | `RadioRow`, `NameField`                                                                                                          | S       | 6     |
| `LabelCaptureSheet.tsx:110`                                                                            | Pille von Hand                                                                            | `PhotoBadge`                                                                                                                     | S       | 7     |
| `AnalyzingOverlay.tsx:23`                                                                              | Icon `size-8`                                                                             | Stufe `size-8` (K18)                                                                                                             | .       | 7     |

### 4.3 Training (`features/exercise/**`, `DurationField`, `ComputedValueField`)

| Stelle                                                                                                                             | Abweichung                                                            | Stattdessen                                                                               | Aufwand | Block |
| ---------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- | ------- | ----- |
| `TrainingsPage.tsx:66`, `TrainingSuggestions.tsx:48`, `TrainingLogView.tsx:142`, `SportPage.tsx:174`, `TrainingEditorPage.tsx:199` | Undo von Hand                                                         | `notify.undo`                                                                             | S       | 2     |
| `TrainingsPage.tsx:74`, `:77`, `:86`                                                                                               | Zeile von Hand, Icon `size-3.5`, Wert                                 | `ItemRow to value badges` (angepinnt als `Badge muted` „angepinnt“ statt Icon 14 px, V14) | S       | 3     |
| `TrainingSearchPage.tsx:148`                                                                                                       | Anlegen-Zeile 48 px in Primärfarbe                                    | `DashedAddButton` „Eigene Sportart „q“ anlegen“                                           | S       | 7     |
| `TrainingSearchPage.tsx:184`, `:198`                                                                                               | outline sm in der Liste                                               | `DashedAddButton`                                                                         | S       | 7     |
| `TrainingSearchPage.tsx:271`                                                                                                       | leer als Absatz mit Punkt                                             | `EmptyState compact`                                                                      | S       | 5     |
| `TrainingSearchPage.tsx:340`, `:355`, `:376`                                                                                       | Karte von Hand, Wert, Icon `size-3.5`                                 | randlose Liste wie `/add` (`ItemList onPage`, E26: Suche randlos), `ItemRow value`        | M       | 3     |
| `TrainingRow.tsx:55`, `:63`, `:86`                                                                                                 | Pfeil von Hand, X ohne Rückgängig, getönter Körper                    | `RowArrow`; X mit Rückgängig (V12); Körper ohne Tönung (`bg-muted/30` entfällt)           | M       | 3     |
| `TrainingFields.tsx:59`                                                                                                            | „Intensität“ als `span`, Gruppe ohne Namen                            | `Field`                                                                                   | S       | 6     |
| `TrainingFields.tsx:78`                                                                                                            | `Textarea` ohne `autoGrow`                                            | `autoGrow`                                                                                | S       | 6     |
| `TrainingFields.tsx:113`, `:122`                                                                                                   | Dialogsatz erklärt MET-Suche; `Input` ohne `enterKeyHint`, feste `id` | Satz entfällt; `TextField`                                                                | S       | 6     |
| `SaveTrainingDialog.tsx:57`, `:88`, `:107`                                                                                         | eigenes `busy`, Radiozeilen, Platzhalter abweichend                   | `useSubmitting`, `RadioRow`, `NameField`; Knopf „Training speichern“                      | S       | 6     |
| `SportPage.tsx:221`, `:225`, `TrainingLogView.tsx:202`, `:205`                                                                     | Zeile über dem Formular mit getöntem Badge                            | `PageMeta badges`, `Badge variant="exercise"`                                             | S       | 4     |
| `TrainingLogView.tsx:210`, `TrainingEditorPage.tsx:253`                                                                            | Untertitel von Hand                                                   | `Section subtitle`                                                                        | S       | 5     |
| `TrainingLogView.tsx:230`                                                                                                          | „heute weglassen“ nur per Wischen                                     | X am Zeilenende (V12)                                                                     | S       | 3     |
| `TrainingEditorPage.tsx:70`                                                                                                        | nicht gefunden von Hand                                               | `NotFoundPage`                                                                            | S       | 5     |
| `TrainingEditorPage.tsx:242`                                                                                                       | Namensfeld ohne `enterKeyHint`                                        | `TextField`                                                                               | S       | 6     |
| `TrainingEditorPage.tsx:297`                                                                                                       | „Aktivität hinzufügen“ outline sm                                     | `DashedAddButton`                                                                         | S       | 7     |
| `TrainingEditorPage.tsx:311`                                                                                                       | Kasten `bg-muted p-4` mit Summe                                       | `ComputedValueField` ohne `onOwnChange` (seine dokumentierte Nur-Anzeige)                 | S       | 4     |
| `TrainingChips.tsx:54`, `:65`                                                                                                      | `ChipRow` im Feature, `ListHeading` überschrieben                     | `SuggestionRow`                                                                           | S       | 7     |
| `ComputedValueField.tsx:58`                                                                                                        | Kasten in der Karte                                                   | bleibt (hebt den berechneten Wert ab; Plan „fertigstellen“ Punkt 3)                       | .       | .     |

### 4.4 Ziele, Onboarding, Berichte (`features/goals/**`, `features/reports/**`)

| Stelle                                   | Abweichung                                                  | Stattdessen                                                                      | Aufwand | Block |
| ---------------------------------------- | ----------------------------------------------------------- | -------------------------------------------------------------------------------- | ------- | ----- |
| `GoalsPage.tsx:110`                      | Toast „… Speichern nicht vergessen“                         | entfällt (Fußknopf zeigt den Zustand)                                            | S       | 2     |
| `GoalsPage.tsx:141`                      | „Ziele speichern“                                           | „Speichern“ (V7)                                                                 | S       | 2     |
| `GoalsPage.tsx:145`                      | Rechner-Icon ohne Wort in der Kopfzeile                     | `FooterRow asChild icon="right"` „Neu berechnen“ in der Karte „Kalorien“ (V11)   | S       | 6     |
| `GoalsPage.tsx:160`                      | Toast als Satz                                              | „Werte von Montag für alle Tage übernommen“                                      | S       | 2     |
| `GoalsPage.tsx:191`                      | Makrofelder `unitAfter`                                     | Einheit im Feld (V15)                                                            | S       | 6     |
| `GoalsPage.tsx:235`                      | „Für alle Tage übernehmen“ outline sm                       | `Button variant="outline"` volle Breite in `CardActions`                         | S       | 6     |
| `GoalsPage.tsx:270`, `:278`              | Icon im Kartentitel, Verlaufszeilen 36 px                   | Titel ohne Icon; `KeyValueList`                                                  | S       | 4     |
| `OnboardingPage.tsx:192`                 | Fehler im Fuß unter „Weiter“                                | `error` am betroffenen Feld                                                      | S       | 6     |
| `OnboardingPage.tsx:204`                 | Schrittanzeige von Hand                                     | `Stepper`                                                                        | S       | 6     |
| `OnboardingPage.tsx:221`                 | „Geschlecht (…)“ als `span`                                 | `Field`                                                                          | S       | 6     |
| `OnboardingPage.tsx:304`, `:321`, `:340` | Wertepaar, Kacheln, Badge mit Farbe                         | `KeyValueList`, `StatGrid`, `Badge variant="warn"`                               | M       | 4     |
| `OnboardingPage.tsx:369`                 | „Passe sie an dein Kalorienziel an.“                        | Zustand „Makros ergeben N kcal“ + `TextLink` „Kalorien anpassen“ wie `GoalsPage` | S       | 5     |
| `ReportsPage.tsx:142`, `:159`            | Zeitraum und Periodennavigation inline                      | `RangeSwitch`, `PeriodNav`                                                       | S       | 8     |
| `ReportsPage.tsx:183`, `:271`            | lokale `Stat`                                               | `StatGrid`                                                                       | M       | 4     |
| `ReportsPage.tsx:218`                    | langer Datensatz zur Berechnung                             | kürzen auf „Ø über N vollständige Tage (abgeschlossen oder ab 2 Mahlzeiten)“     | S       | 5     |
| `ReportsPage.tsx:230`                    | `Select` als Kartentitel ohne sichtbares Label              | Titel „Verlauf“, `Select` als erste Zeile im `SectionBody` in `Field` „Kennzahl“ | S       | 6     |
| `ReportsPage.tsx:351`                    | zwei Umschalter ohne Beschriftung, Bedeutung nur im `title` | `Field` „Umfang“ und „Format“, untereinander volle Breite                        | S       | 6     |

### 4.5 Fortschritt, Fotos, Verlauf (`features/progress/**`, `Chart`, `MacroBars`, `TapeMeasure`)

| Stelle                                                                                                                                   | Abweichung                                                                                                               | Stattdessen                                                                                                                                   | Aufwand | Block |
| ---------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------- | ------- | ----- |
| `ProgressPage.tsx:74`, `photos/PhotoTimeDialog.tsx:89`, `photos/PhotosPage.tsx:96`, `verlauf/Lightbox.tsx:91`, `photos/PhotoPage.tsx:51` | Undo von Hand                                                                                                            | `notify.undo`                                                                                                                                 | S       | 2     |
| `ProgressPage.tsx:188`, `:190`                                                                                                           | Gewichtszeile 48 px, Wert von Hand                                                                                       | `ItemRow onOpen value={{ value: kg, unit: 'kg', sub: diff }}`                                                                                 | S       | 3     |
| `ProgressPage.tsx:211`                                                                                                                   | „Großansicht“ nur als Icon                                                                                               | bleibt (O1)                                                                                                                                   | .       | .     |
| `ProgressPage.tsx:225`                                                                                                                   | `Button mt-2` in `EmptyState`                                                                                            | `EmptyState` gibt Abstand selbst                                                                                                              | S       | 5     |
| `ProgressPage.tsx:234`, `:267`                                                                                                           | Kacheln, BMI als lose Zeile                                                                                              | `StatGrid columns=3`, BMI als `sub` von „Bis zum Ziel“                                                                                        | M       | 4     |
| `ProgressPage.tsx:278`                                                                                                                   | Zeitraum in der Kopfzeile, gedrängt                                                                                      | `RangeSwitch` unter dem Titel (V16)                                                                                                           | S       | 8     |
| `ProgressPage.tsx:323`                                                                                                                   | Absatz mit Punkt                                                                                                         | `EmptyState compact`                                                                                                                          | S       | 5     |
| `ProgressPage.tsx:428`, `:450`, `:463`                                                                                                   | Zahl mit Einheit von Hand, Datum als lose Zeile beim Bearbeiten, „Löschen“ im Fuß                                        | `Stat size="xl"`-Variante (`text-stat-xl` + `unit`), `DateField disabled`, `DialogHeader action` (V8)                                         | S       | 6     |
| `ExpenditureCard.tsx:95`, `:145`, `:154`                                                                                                 | Zahl mit ±, Überschrift von Hand, Erklärsatz                                                                             | `Stat size="lg"`; `EmptyState compact` „Daten nicht schlüssig“ bzw. „Noch zu wenig Daten“ mit Zeile „Bisher: N Tage, M Wiegungen“             | S       | 4     |
| `ForecastChart.tsx:334`, `chartLegend.tsx`, `verlauf/parts.tsx:97`, `Chart.tsx:163`                                                      | drei Legenden                                                                                                            | `ChartLegend` (V17)                                                                                                                           | L       | 8     |
| `Chart.tsx:212`, `:219`                                                                                                                  | Achsenschrift fest `11px`                                                                                                | aus `--text-micro` gelesen                                                                                                                    | S       | 8     |
| `MacroBars.tsx:106`, `:110`                                                                                                              | leerer Flex-Wrapper, Balken `h-2` überschrieben                                                                          | entfernen; `TargetBar size="lg"`                                                                                                              | S       | 4     |
| `photos/ProgressPhotosSection.tsx:38`, `:65`                                                                                             | Kachel von Hand, `FooterRow` in `div`                                                                                    | `PhotoTile`; `FooterRow className="border-t px-4"`                                                                                            | M       | 8     |
| `photos/PoseChips.tsx:25`                                                                                                                | Chips ohne Beschriftung                                                                                                  | `Field` „Pose“                                                                                                                                | S       | 6     |
| `photos/parts.tsx:13`, `:21`, `:46`                                                                                                      | Badge mit Farbe, Hülle um Badge, Hochladen nur als Icon                                                                  | `Badge variant="good"`; Hülle entfällt; `Button` „Fotos hochladen“ mit Wort im Desktop-Kopf                                                   | S       | 7     |
| `photos/PhotosPage.tsx:132`                                                                                                              | „Auswählen“ nur als Icon                                                                                                 | `Button variant="ghost"` mit Wort „Auswählen“ (V11)                                                                                           | S       | 6     |
| `photos/PhotosPage.tsx:170`, `:307`, `:344`, `:350`                                                                                      | Wartezeilen von Hand, „wartet“ als Text, Checkbox außerhalb einer Label-Zeile, eigene Tönung                             | `ItemRow` mit `Skeleton` als `leading`, `Badge muted`, `CheckboxRow`-Muster über `ItemRow selected`                                           | M       | 3     |
| `photos/PhotosPage.tsx:182`, `:265`                                                                                                      | Statuszeile, Section-Aktion als graue Meta                                                                               | `PageMeta`, `Section subtitle`                                                                                                                | S       | 4     |
| `photos/PhotoPage.tsx:76`, `:87`, `:124`                                                                                                 | Inhalt ohne Karten, Abstände `mt-2` bis `mt-5`, Wertepaare, zwei Knöpfe im Raster                                        | `Section` + `SectionBody`, `KeyValueList`, `CardActions` (gleiche Reihenfolge wie die Großansicht: Teilen, Herunterladen)                     | M       | 5     |
| `verlauf/VerlaufPage.tsx:58`, `:89`, `:93`, `:124`                                                                                       | Umschalter mit `mr-3`, Icon-Upload, Skelett beim Gerätelesen, fehlendes Foto                                             | `RangeSwitch` in `headerExtra`, Knopf mit Wort, nichts, `NotFoundPage`                                                                        | M       | 8     |
| `verlauf/parts.tsx:76`, `VerlaufView.tsx:204`                                                                                            | `Figure` (vierte Kachel)                                                                                                 | `StatGrid columns=4`                                                                                                                          | M       | 4     |
| `VerlaufView.tsx:116`, `:140`, `:852`, `CompareView.tsx:53`, `GalleryView.tsx:59`                                                        | Untertitel und Kopfzeilen von Hand                                                                                       | `Section subtitle action`                                                                                                                     | S       | 8     |
| `VerlaufView.tsx:549`                                                                                                                    | SVG-Bilder ohne Tastatur, 42 px                                                                                          | `tabIndex=0`, `onKeyDown`, Breite 44                                                                                                          | M       | 8     |
| `VerlaufView.tsx:875`, `:887`, `:900`                                                                                                    | „Kein Foto“-Kasten, Deckkraft 70 %, Wertepaare                                                                           | `EmptyState compact` im Bildrahmen, `opacity-80`, `KeyValueList dense`                                                                        | S       | 8     |
| `CompareView.tsx:64`, `:74`, `:109`, `:188`, `:260`, `:278`, `:341`                                                                      | Toggle-Überschreibung, volles `EmptyState`, Zahlen `text-base`, Pillen, Griff 36 px mit „⇔“, Marken 22 px                | ohne; `compact`; `Stat`; `PhotoBadge`; `on-photo` `size-11` mit `IconCompare`; Trefferkreis `r=22` transparent                                | M       | 8     |
| `TimelapseView.tsx:96`, `:150`, `:158`, `:176`, `:202`                                                                                   | volles `EmptyState`, Abspielknopf überschrieben, Schieber, Steuerung ohne Beschriftung, Wertepaare                       | `compact`; `on-photo`; `Scrubber`; `Field` „Tempo“, „Pose“; `KeyValueList dense`                                                              | M       | 8     |
| `GalleryView.tsx:77`, `:82`, `:89`                                                                                                       | volles `EmptyState`, Monatsüberschrift von Hand, Kacheln                                                                 | `compact`, `ListHeading inset`, `PhotoTile`                                                                                                   | M       | 8     |
| `Lightbox.tsx:116`, `:145`, `:155`, `:171`, `:200`, `:237`                                                                               | Knöpfe überschrieben, Wertepaare, Zeitändern als Knopf (Fotoseite: `InlineTarget`), Löschen als Text, Filmstreifen 32 px | `on-photo`; `KeyValueList onPhoto`; `InlineTarget` auf dem Datum wie `PhotoPage`; rotes `IconDelete` oben rechts im Panel; Bilder 44 px breit | M       | 8     |
| `PhotoTimeDialog.tsx:128`                                                                                                                | „Übernehmen“                                                                                                             | „Änderungen übernehmen“                                                                                                                       | S       | 2     |

### 4.6 Mehr, Einstellungen, Konto, Assistent, Login (`features/more/**`, `features/assistant/**`, `features/auth/**`, `features/steps/StepsSettingsPage.tsx`, `app/**`)

| Stelle                                                            | Abweichung                                                                                        | Stattdessen                                                                                                                                              | Aufwand | Block |
| ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- | ------- | ----- |
| `TrashPage.tsx:117`                                               | „Alle löschen“ ghost sm mit `text-destructive`                                                    | `variant="ghost-destructive" size="sm"`                                                                                                                  | S       | 3     |
| `TrashPage.tsx:129`                                               | volles `EmptyState` mit Icon je Karte                                                             | `ItemList empty` (kompakt)                                                                                                                               | S       | 3     |
| `TrashPage.tsx:159`, `:187`, `:214`, `:241`, `:275`               | fünf Zeilen von Hand, 56 oder 64 px, „Wiederherstellen“ 40 px outline                             | `ItemRow` mit `RowAction` „Wiederherstellen“ (V5)                                                                                                        | M       | 3     |
| `AccountPage.tsx:90`                                              | `dl` gestapelt von Hand                                                                           | `KeyValueList` (E-Mail `stacked`)                                                                                                                        | S       | 4     |
| `AccountPage.tsx:98`                                              | Passwortformular mit Knopf in der Karte                                                           | `ItemRow onOpen` „Passwort ändern“ öffnet Dialog mit zwei `TextField` (`autoComplete` current-password / new-password, `enterKeyHint`), „Speichern“ (V4) | M       | 6     |
| `AccountPage.tsx:140`, `LoginPage.tsx:105`                        | Knopftext wechselt beim Warten („Speichere…“)                                                     | fester Text plus `IconBusy`                                                                                                                              | S       | 6     |
| `AccountPage.tsx:147`, `:149`                                     | „Wird geladen…“, „Nur online verfügbar.“                                                          | `Skeleton` nach 300 ms (`useDelayed`); `EmptyState compact` ohne Punkt                                                                                   | S       | 5     |
| `AccountPage.tsx:153`, `:158`, `:167`                             | Geräte von Hand, „(dieses Gerät)“ grau, „Abmelden“ ghost sm ohne Rückfrage                        | `ItemRow` mit `Badge muted` „dieses Gerät“, `RowAction` „Abmelden“ mit `ConfirmDialog` (V6)                                                              | S       | 3     |
| `AccountPage.tsx:177`                                             | drei Knöpfe in drei Stilen                                                                        | `CardActions`: „Abmelden“ outline, „Abmelden und Daten von diesem Gerät löschen“ und „Konto und alle Daten endgültig löschen“ `destructive-outline`      | S       | 6     |
| `AccountPage.tsx:216`, `:239`, `:249`                             | Lösch-Passwort ohne `form`/`enterKeyHint`; Abmelde-Rückfrage von Hand; „Änderung(en)“             | `form` + `TextField`; `ConfirmDialog` (K9); `fmt0` mit Pluralform                                                                                        | S       | 6     |
| `DataPage.tsx:83`                                                 | Statuszeilen als Absätze                                                                          | `KeyValueList` („Status“, „Letzter Abgleich“, „Wartet auf Upload“)                                                                                       | S       | 4     |
| `DataPage.tsx:92`, `:181`, `:189`, `:257`                         | Erklärsätze                                                                                       | entfallen; „Nichts wird gesendet“ bleibt als `Section subtitle` (Datenhinweis) (V10)                                                                     | S       | 5     |
| `DataPage.tsx:103`, `:133`                                        | abgelehnte Fotos als Absatz, Liste in `<details>` mit `<br/>`, „Liste leeren“ ohne Rückgängig     | `Callout tone="warn"`; `Collapsible` + `DisclosureRow` + `ItemList`; `notify.undo`                                                                       | M       | 3     |
| `DataPage.tsx:109`, `:194`, `:239`                                | sechs Knopfstile                                                                                  | `CardActions` je Karte, alle `outline`                                                                                                                   | S       | 6     |
| `DataPage.tsx:155`                                                | Zahlen ohne `fmt0`, „MB“ von Hand                                                                 | `KeyValueList`, `fmt0`, `fmtBytes`                                                                                                                       | S       | 4     |
| `DataPage.tsx:224`, `:227`                                        | `EmptyState p-0`, Fehlerprotokoll mit innerem Scrollbereich                                       | `ItemList empty`, `ItemRow multiline`, die letzten 20, `more` „N ältere“                                                                                 | M       | 3     |
| `DataPage.tsx:239`                                                | „Protokoll leeren“ ohne Rückgängig                                                                | `notify.undo`                                                                                                                                            | S       | 3     |
| `AboutPage.tsx:10`, `LoginPage.tsx:62`                            | Markenkopf doppelt                                                                                | `BrandHeader`                                                                                                                                            | S       | 5     |
| `AboutPage.tsx:33`, `:47`, `:56`                                  | Links 17 px ohne `data-tap-exempt`                                                                | `TextLink inline asChild`                                                                                                                                | S       | 1     |
| `DayStartPage.tsx:46`, `:79`                                      | ein `Select` mit Fußleiste „Speichern“                                                            | sofort wirksam, kein Fuß, kein `DiscardDialog` (V2)                                                                                                      | S       | 6     |
| `CreatinePage.tsx:48`, `:56`                                      | Undo von Hand, Fehlertoast mit Punkt                                                              | Z12                                                                                                                                                      | S       | 2     |
| `CreatinePage.tsx:216`, `:240`                                    | „Löschen“ im Fuß, „Eintragen“ für eine neue Phase                                                 | `DialogHeader action`, „Speichern“ (V8, Z14)                                                                                                             | S       | 6     |
| `CreatinePage.tsx:83`                                             | Zeile von Hand                                                                                    | `ItemRow onOpen badges value onDelete onPage`                                                                                                            | S       | 3     |
| `MealNamesPage.tsx:45`                                            | `FooterRow icon="right"` führt eine Aktion aus (Pfeil heißt „öffnet Seite“)                       | `TextLink tone="quiet"` „Standard-Namen wiederherstellen“ in `CardActions`-Zeile                                                                         | S       | 6     |
| `MealNamesPage.tsx:75`, `PosesPage.tsx:33`, `ReminderPage.tsx:67` | Fehlertoasts mit Punkt                                                                            | ohne                                                                                                                                                     | S       | 2     |
| `ReminderPage.tsx:93`, `:108`, `:117`                             | Zeitfeld mit erscheinendem „Übernehmen“, Grund als Absatz, Admin-Detail im Text                   | Uhrzeit wirkt beim Ändern (V3), `Callout`, Satz ohne `.env`-Namen                                                                                        | S       | 6     |
| `MorePage.tsx:48`                                                 | eigene Zeile `Row`                                                                                | `ItemRow to leading subtitle` (Icon-Platz 28 px über `leading`)                                                                                          | M       | 3     |
| `MorePage.tsx:154`, `AppearancePage.tsx:131`, `SkinPicker.tsx:61` | Schalterzeilen ohne Icon-Platz, `border-t` von Hand                                               | `SwitchRow` in `ul.divide-y`, `icon` Platz 28 px auf `/more`                                                                                             | S       | 3     |
| `ProfilePage.tsx:100`, `:101`, `:124`, `:175`, `:192`             | Beschriftungen als `span`, Gruppe ohne Namen, „N Jahre“ von Hand                                  | `Field`, `DateField hint`                                                                                                                                | S       | 6     |
| `ProfilePage.tsx:210`                                             | „Ziele neu berechnen“ als Inline-Link allein                                                      | `FooterRow asChild icon="right"` in der letzten Karte                                                                                                    | S       | 1     |
| `AppearancePage.tsx:152`, `:174`, `:230`                          | Vorschaukästen von Hand (`min-h-13`), zweite Wochenleiste von Hand, Callout mit Titel von Hand    | `ChoiceList preview` für die Makro-Darstellung (wie die Wochenleisten-Looks); Wochenmodus-Vorschau über `ExampleWeek`; `Callout title` + `StepList`      | M       | 6     |
| `HistoryPage.tsx:164`, `:182`                                     | Tab-Leistenabstand ohne Tab-Leiste                                                                | `withTabBar={false}`                                                                                                                                     | S       | 5     |
| `HistoryPage.tsx:184`, `:196`, `:215`, `:218`, `:220`             | leer als Absatz, „Ältere laden“ nicht zentriert, Zeile von Hand, „getippt“ als Text, Badge-Farben | `EmptyState`; `ItemList more`; `ItemRow multiline below`; `Badge muted`; `Badge variant="warn"`                                                          | M       | 3     |
| `SkinPicker.tsx:78`, `UploadedSkins.tsx:111`                      | `p-3.5`, Toast „hinzugefügt“                                                                      | `SectionBody`; „„…“ gespeichert“                                                                                                                         | S       | 5     |
| `SkinFace.tsx:81`, `:84`, `:120`, `:126`                          | freie Icongrößen                                                                                  | gehört zur Figur: Ausnahme wie `AssistantButton` im Skill                                                                                                | S       | 9     |
| `LoginPage.tsx:76`, `:90`, `:101`, `:103`, `:114`                 | Felder ohne `enterKeyHint`, Hinweis von Hand, Eingabefehler im Callout, `Button variant="link"`   | `TextField` mit `hint`/`error`; Callout nur für Serverfehler; `TextLink`                                                                                 | S       | 6     |
| `StepsSettingsPage.tsx:83`                                        | `back` ohne Ziel                                                                                  | `back="/more"`                                                                                                                                           | S       | 5     |
| `StepsSettingsPage.tsx:93`, `:132`                                | Wertepaare                                                                                        | `KeyValueList`                                                                                                                                           | S       | 4     |
| `StepsSettingsPage.tsx:107`, `:136`                               | Knopfstapel mit `text-destructive`; „Zugang erstellen“ in der Karte                               | `CardActions` mit `destructive-outline`; bleibt in der Karte (zustandsabhängig, die Seite hat keine feste Hauptaktion, O9)                               | S       | 6     |
| `StepsSettingsPage.tsx:149`, `:159`                               | Abrufe von Hand, Ton nur über Farbe                                                               | `ItemRow lines` (Icon je Ton)                                                                                                                            | S       | 3     |
| `StepsSettingsPage.tsx:178`                                       | Rückfrage von Hand                                                                                | `ConfirmDialog`                                                                                                                                          | S       | 6     |
| `StepsSettingsPage.tsx:207`, `:230`, `:236`                       | Geheimnis-Feld, Code-Chip, Schrittliste von Hand                                                  | `CopyField`, `InlineCode`, `StepList`                                                                                                                    | M       | 6     |
| `StepsSettingsPage.tsx:333`                                       | Feld nur mit `aria-label`, speichert beim Verlassen ohne Rückmeldung, Fehler mit Punkt            | `NumberField label="Eintragen ab"` sichtbar, sofort beim Ändern (entprellt 600 ms) mit `notify.success('Gespeichert')`, Fehler ohne Punkt                | S       | 6     |
| `app/AppBanners.tsx:42`, `:225`, `:285`                           | `Banner` mit kopierten Warnfarben, Schritte von Hand, „Verstanden“ gegen „Schließen“              | Banner auf `Callout`-Tokens, `StepList`, „Schließen“                                                                                                     | S       | 6     |
| `app/router.tsx:424`                                              | Fehlerseite eigener Aufbau, Erklärsatz                                                            | `ErrorPage` (K6)                                                                                                                                         | S       | 5     |
| `components/DiscardDialog.tsx:58`                                 | „Verwerfen“ outline mit `text-destructive`                                                        | `destructive-outline`                                                                                                                                    | S       | 6     |

## 5. Sichtbare Verhaltensänderungen

Jede mit Grund. Wo eine Produktfrage offen ist, steht der Standard in Abschnitt 11.

- **V1 Schritte löschen fragt nicht mehr.** `/steps/$date` löscht per rotem Papierkorb sofort mit Rückgängig
  (heute Rückfrage und danach Rückgängig). Grund: Regel „Umkehrbares wird nicht gefragt“; das Tagebuch löscht
  denselben Datensatz per Wischen ohne Frage.
- **V2 Tagesbeginn wirkt sofort.** Kein „Speichern“-Fuß mehr, die Wahl gilt beim Antippen, Toast „Tagesbeginn
  5 Uhr“. Grund: eine Einstellung mit einem Wert, wie Aussehen und Schalter.
- **V3 Erinnerungszeit wirkt beim Ändern.** Der Knopf „Übernehmen“ neben der Uhrzeit entfällt; Speichern nach dem
  Schließen des Zeitwählers (`onBlur` und `change`), Toast „Erinnerung um 20:00“. Grund wie V2.
- **V4 Passwort ändern im Dialog.** Auf der Kontoseite steht eine Zeile „Passwort ändern“, die einen Dialog mit
  „Aktuelles Passwort“, „Neues Passwort“ und „Speichern“ öffnet. Grund: die Kontoseite hat keine Hauptaktion;
  ein Formular mit eigenem Knopf mitten in der Seite war ein Einzelmuster.
- **V5 Papierkorb einheitlich.** Alle Zeilen 56 px, „Wiederherstellen“ kleiner (32 px sichtbar, 44 px Fläche), der
  Titel bekommt mehr Platz; leere Abschnitte zeigen eine graue Zeile statt eines großen Icons.
- **V6 Fremdes Gerät abmelden fragt.** „Abmelden“ neben einem Gerät öffnet `ConfirmDialog` („„iPhone · Safari“
  abmelden?“). Grund: eine Sitzung ist ein Zugang ohne Rückweg (Skill: Rückfrage bei Zugängen).
- **V7 Wörter.** „Ziele speichern“ wird „Speichern“; Fotozeit „Übernehmen“ wird „Änderungen übernehmen“; Training
  speichern sagt „Training speichern“; neue Kreatin-Phase „Speichern“; Namen in Toasts in „…“ (z. B.
  „„Frühstück“ gelöscht“), Toasts ohne Schlusspunkt.
- **V8 Löschen im Gewicht- und Kreatin-Dialog.** Rotes Papierkorb-Icon oben rechts im Dialog statt des dritten
  Knopfs „Löschen“ im Fuß; gleiche Wirkung (sofort, Rückgängig). Großansicht der Fotos ebenso.
- **V9 Schnelleingabe rechnet Kalorien aus Makros.** Statt des Satzes „Makros ergeben ≈ N kcal. Übernehmen“ folgen
  die Kalorien den Makros, bis man sie selbst tippt; „Berechneten Wert verwenden“ setzt zurück (wie im eigenen
  Lebensmittel). Grund: Skill „never another auto-or-own control“.
- **V10 Erklärsätze entfallen** (17): `ai/PhotoPage.tsx:174`, `:176`, `ai/PreviewStep.tsx:89`, `:98` (erste
  Hälfte), `ai/CameraStep.tsx:112`, `PhotoCaptureSheet.tsx:141`, `QuickEntryFields.tsx:84` bis `:87`,
  `DataPage.tsx:92`, `:181`, `:189`, `:257` (erster Satz), `DiaryPage.tsx:119` (Werbesatz), `GoalsPage.tsx:110`,
  `OnboardingPage.tsx:369`, `ExpenditureCard.tsx:154`, `TrainingFields.tsx:113`, `ReviewStep.tsx:465`
  (Beschreibung), `MealEditor.tsx:181` (Toastbeschreibung). Bleiben: Folgen im Dialog, Grenzen, iOS-Schritte,
  Datenhinweise.
- **V11 Icon-Knöpfe mit Wort.** „Neu berechnen“ auf `/goals` wandert als Zeile in die Kalorienkarte; „Auswählen“
  auf `/progress/photos` steht als Wort im Kopf; „Fotos hochladen“ in der Desktop-Großansicht mit Wort. Alle
  anderen heutigen Icon-Knöpfe bleiben und werden im Skill als freigegeben geführt (O1).
- **V12 Sichtbarer zweiter Weg.** X am Ende jeder Aktivität beim Eintragen eines Trainings und jeder Zutat beim
  Eintragen eines Meals („weglassen“, Rückgängig); Papierkorb an jeder offenen Analyse auf `/photo`; „Bolus
  entfernen“ als letzte Zeile im Bolus-Panel; „Alle N Aktivitäten löschen“ als letzte Zeile eines aufgeklappten
  Trainingspakets. Der Training-Editor entfernt eine Aktivität nun mit Rückgängig. Superseded 2026-12-20 for the
  training package by [`2026-12-trainingspaket-seite.md`](2026-12-trainingspaket-seite.md): the package's second way
  is the trash on its page (`/diary-training`); the row is the library's `GroupRow`, no delete row.
- **V13 KI-Prüfung ohne zweites X.** Das X neben dem Zurück-Pfeil entfällt (gleiche Wirkung).
- **V14 Angepinnte Trainings** zeigen „angepinnt“ als Badge statt eines 14-px-Icons vor dem Namen.
- **V15 Einheiten in den Zielfeldern** stehen im Feld (wie im Onboarding und bei den Nährstoffzielen).
- **V16 Zeitraum im Gewichtsverlauf** steht unter der Überschrift volle Breite statt gedrängt daneben.
- **V17 Diagramm-Legenden** sehen überall gleich aus (14 px); Reihen ein- und ausblenden geht über 44-px-Knöpfe
  statt über 20 px hohe Tabellenzeilen.
- **V18 Suchbereiche** „Häufig / Kürzlich / Eigene“ werden 44 px hoch und 14 px Schrift.
- **V19 „Eigenes Lebensmittel anlegen“, „Zutat hinzufügen“, „Aktivität hinzufügen“, „Neues Training“, „Eigene
  Sportart“, „Foto aufnehmen oder wählen“** in Listen und Editoren sind gestrichelte Flächen.
- **V20 Kennzahlen** (Woche, Bolus, Tag abschließen, Fortschritt, Berichte, Onboarding, Verlauf) haben dieselbe
  Zahlengröße 20 px (heute 18 oder 20); Schritte bleiben 30 px.
- **V21 Fotoseite** ordnet Foto, Werte und Aktionen in Karten; Teilen und Herunterladen in derselben Reihenfolge wie
  in der Großansicht.
- **V22 Trainingssuche** zeigt ihre Liste randlos wie die Lebensmittelsuche (heute in einer Karte).
- **V23 Kopf der Dialoge** linksbündig (heute auf dem Telefon zentriert).

## 6. Abstände: Konvention

Heute gibt es keine Tokens für Abstände, nur `Page` (`px-4 pt-4`) und `Section` (`mb-4`). Gemessen werden in Karten
`p-4`, `px-4 pb-4`, `p-4 pt-2`, `p-6`, `px-4 pb-2`, `px-4 py-3`, `p-3.5`; Lücken `gap-1.5`, `gap-2`, `gap-3`,
`gap-4` für dieselbe Art Inhalt. Festgelegt (in den Skill, Abschnitt „Spacing“):

| Wo                                          | Wert                                                                            | Baustein                            |
| ------------------------------------------- | ------------------------------------------------------------------------------- | ----------------------------------- |
| Seitenrand, oben                            | `px-4 pt-4`                                                                     | `Page`                              |
| zwischen Karten und Blöcken der Seite       | 16 px (`mb-4`); Tagebuch-Mahlzeiten 18 px (`mb-4.5`, wegen der Uhrzeit darüber) | `Section`, `MealCard`               |
| Karteninhalt                                | `px-4 pb-4` nach Titel, `p-4` ohne Titel                                        | `SectionBody`                       |
| zwischen Feldern und Gruppen in einer Karte | `gap-4`                                                                         | `SectionBody`                       |
| Label zu Feld, Feld zu Hinweis              | `gap-1.5`                                                                       | `Field`, `TextField`, `NumberField` |
| Listen in einer Karte                       | randlos, kein Innenabstand darunter                                             | `ItemList`                          |
| Fuß einer Karte                             | `border-t px-4`                                                                 | `FooterRow`                         |
| Knöpfe untereinander                        | `gap-2`                                                                         | `CardActions`, `DialogFooter`       |
| Dialoginhalt                                | `gap-4`                                                                         | `DialogBody`                        |
| Zeile                                       | `min-h-14`, `px-4` (`pr-2` vor einer Aktion)                                    | `ItemRow`                           |

Lint verbietet danach in `features/**` die Klassen `p-3`, `p-3.5`, `p-5`, `p-6`, `px-3`, `py-2.5`, `py-3.5`, `pb-2`,
`pb-3`, `pb-3.5`, `space-y-*` und freie Werte `[…px]` in Abstandsklassen (Abschnitt 7); Ausnahmen in
`features/design` keine.

Abweichungen heute, nach Datei: `CompleteDayPage.tsx:161` (`p-6`), `WeekReviewCard.tsx:87` (`pb-2`),
`BolusPanel.tsx:81` (`py-3`), `StepsPage.tsx:123` (`py-3.5`), `SkinPicker.tsx:61`, `:78` (`py-3`, `p-3.5`),
`ReportsPage.tsx:183`, `:218` (`pb-3.5`, `pt-2.5 pb-3`), `ProgressPage.tsx:267` (`pb-3`), `NutrientBreakdown`-Aufrufer
mit `pb-3` (`FoodLogPage.tsx:449`, `MealLogView.tsx:221`, `:241`, `DiaryMealPage.tsx:135`), `QueueList.tsx:37`
(`mt-4`), `TrashPage.tsx:157` (`pb-1`), `ProgressPage.tsx:339`, `:348` (`pb-1`), `GoalsPage.tsx:278` (`pb-1`),
`StepsSettingsPage.tsx:146`, `:236` (`py-2.5`, `space-y-2.5`), `HistoryPage.tsx:215` (`pr-3.5`),
`AccountPage.tsx:153` (ohne `px`), `PhotoPage.tsx:76` (`mt-2` bis `mt-5`), `CompareView.tsx:53`,
`GalleryView.tsx:59` (`pt-3`), `MealCard.tsx:111`, `:261`, `DayShareImage.tsx:73` (`mb-[18px]`). Diagramme
(`px-2 pb-3` um uPlot) bleiben: die Achsenbeschriftung braucht den Platz; `ChartFrame` (`px-2 pb-4`) wird als
einziger Wert in `components/Chart.tsx` festgehalten.

## 7. Durchsetzen: was danach unmöglich ist

### Neue Lint-Regeln (`eslint.config.js`, Block `features/**/*.tsx`, Meldung nennt die Komponente)

1. `CallExpression[callee.name="notify"] > ObjectExpression > Property[key.name="action"]`: „Use notify.undo.“
2. Klassen in `features/**`: `bg-card`, `shadow-card`, `border-border/70` zusammen mit `rounded-lg`
   („Use Section.“); `bg-muted` mit `p-` oder `rounded-` („Use Callout or SectionBody.“); `min-h-1[0-6]` zusammen
   mit `items-center` und `px-` („Use ItemRow.“); `text-destructive` an einem `<Button` („Use variant
   destructive-outline or ghost-destructive.“); `bg-foreground/[` („Use a token.“); Abstände aus Abschnitt 6.
   Umsetzung wie die heutige Textgrößenregel (`Literal` und `TemplateElement` mit Muster).
3. `JSXOpeningElement[name.name="dl"]`, `[name.name="dt"]` in `features/**`: „Use StatGrid or KeyValueList.“
4. `JSXOpeningElement[name.name="Input"]` in `features/**`: „Use TextField, SearchField or NameField.“
5. `JSXAttribute[name.name="unitAfter"]` (Prop entfällt ohnehin), `JSXAttribute[name.name="inputClassName"]` in
   `features/**`: „Use NumberField size.“
6. `ImportDeclaration[source.value="@/components/ui/tabs"]` in `features/**`: „Use SearchScopeTabs.“
7. `JSXOpeningElement[name.name="EmptyState"]` innerhalb von `Section` ohne `compact` lässt sich statisch nicht
   sicher prüfen; der Routenlauf (unten) prüft es: ein `EmptyState` mit `svg` in einem `section` ist ein Fehler.
8. Ausnahmen bleiben nur `features/assistant/AssistantButton.tsx` und `features/assistant/skins/SkinFace.tsx` (Figur),
   je mit Kommentar.

### Tests

- **Routenlauf** `e2e/routes.spec.ts` (neu, Projekte `chromium-iphone` und `webkit-iphone`): legt ein Konto an,
  füllt es mit `e2e/routeSeed.ts` (neu: zwei Tage Einträge mit Gruppe und Foto, ein Meal, ein eigenes Lebensmittel,
  ein gespeichertes Training, ein Gewicht, ein Schritte-Tag, eine Kreatin-Phase, ein Fortschrittsfoto, ein
  gelöschter Datensatz je Papierkorb-Abschnitt; über `saveRecord` im Seitenkontext wie `historySeed.ts`), besucht
  jede Route aus einer Liste in der Spec (alle Routen des Routers außer `/login`, `/design`, Weiterleitungen; ein
  Vitest `test/route-list.test.ts` vergleicht die Liste mit `Object.keys(routes)` aus `app/router.tsx`, damit keine
  neue Route fehlt) und prüft je Route: keine Konsolenfehler, `smallTargets` leer (Funktion aus
  `design-system.spec.ts` nach `e2e/tapTargets.ts`), axe `color-contrast` hell und dunkel ohne Verstoß, kein
  `EmptyState` mit Icon in einer `section`, `document.documentElement.scrollWidth <= innerWidth`. Dazu öffnet sie
  die Dialoge und Blätter: Plus-Blatt, Gewicht neu und bearbeiten, Kreatin-Phase, Mahlzeit-Uhrzeit, Tag teilen,
  Eigene Portion, Als Meal speichern, Passwort ändern, Mahlzeit-⋯-Menü, und prüft dieselben Punkte.
- **Bildschirmfotos** `e2e/route-screens.spec.ts` (neu, nur bei `SCREENS=1`, nicht in CI): dieselbe Liste, ganze
  Seite, iPhone-Profil, hell und dunkel, nach `test-results/screens/<route>.png`. Läuft einmal vor Block 1
  (Ordner `screens-before`) und nach Block 9 (`screens-after`).
- `e2e/design-system.spec.ts` bleibt für die Galerie und öffnet zusätzlich jeden Dialog der Galerie.
- `test/contrast.test.ts` bekommt die neuen Badge-Varianten (`exercise`, `good`, `warn`, `bolus`, `muted` auf `card`
  und `muted`) und `on-photo` auf `scrim`.

## 8. Reihenfolge der Arbeit

Jeder Block endet mit `pnpm lint`, `pnpm typecheck`, `pnpm --filter @ft/web test` grün und den genannten E2E-Specs
(nur diese; die ganze Suite am Ende). Ein Commit je Block, sobald der Nutzer Commits freigibt. Gruppiert nach Muster:
ein Muster wird in einem Block an allen Stellen umgestellt, damit niemand dasselbe Muster zweimal anfasst.

**Block 0: Vorher-Fotos und Routenlauf als Bericht.** `e2e/routeSeed.ts`, `e2e/tapTargets.ts`,
`e2e/routes.spec.ts` (zunächst mit `test.fail()` je bekanntem Fund, damit er grün ist und jeder behobene Fund
auffällt), `e2e/route-screens.spec.ts`, `test/route-list.test.ts`. Vorher-Fotos aufnehmen. Specs: nur die neuen.

**Block 1: Bibliothek I und Tippflächen.** K18 ohne `NumberField`/`TotalAmount` (`ui/tabs`, `SearchScopeTabs`,
`ui/select`, `ui/dropdown-menu`, `ui/badge`-Varianten, `NutrientBreakdown`-Fläche, `WeekStrip`, Kopfzeilen-Abstände,
`ListHeading inset`, `Callout title`, `AssistantButton`, Icon-Stufe `size-8`), `data-tap-exempt="grid"` für die
Wochentage, alle Zeilen aus 4.0 mit Block 1, `TextLink`-Fälle (`AboutPage`, `ProfilePage`, `AddFoodPage`,
`CalorieCard`), `HeaderMealPicker`, `MealNameMenu`, `ClipboardMenu`. Galerie: `Tabs`, Menüs, Badges.
Specs: `food-search.spec.ts` (Tabs; Rollen und Namen bleiben), `diary-training.spec.ts` (Trainingssuche),
`appearance.spec.ts`, `assistant.spec.ts`, `design-system.spec.ts`, `routes.spec.ts` (die `test.fail` der
behobenen Funde entfernen).

**Block 2: Toasts und Wörter (Z12, Z14).** Alle Stellen aus 4.1 bis 4.6 mit Block 2; Lint-Regel 1. Specs, die
brechen und angepasst werden: `day-meals.spec.ts:210`, `:334` („Frühstück gelöscht“ wird „„Frühstück“
gelöscht“), `:238` („„Apfel“ zu Mittagessen verschoben“, `exact`), `:346` („„Bowl“ in neue Mahlzeit
„Mittagessen“ verschoben“), `:399`, `:454` („„Frühstück“ auf 14:00 geändert“), `meals-unified.spec.ts:48`, `:104`,
`food-search.spec.ts:213` („„Omas Apfelkuchen“ gelöscht“), `meals-goals.spec.ts:694`, `:726` („Ziele speichern“
wird „Speichern“: `getByRole('button', { name: 'Speichern', exact: true })`). Unverändert, aber laufen lassen:
`progress-photos.spec.ts` (`'Übernehmen'` trifft „Änderungen übernehmen“ als Teilstring), `creatine.spec.ts`,
`bolus.spec.ts`, `market.spec.ts`.

**Block 3: Zeilen und Listen (Z1, Z2, Z11, Z24).** K1 (`ItemRow`, `ItemList`, `RowAction`, `RowArrow`), dann alle
Stellen mit Block 3: Papierkorb, Konto-Geräte, Abrufe, Fehlerprotokoll, abgelehnte Datensätze, Kreatin, Meals,
Trainings, eigene Lebensmittel, Suchtreffer, Trainingssuche (randlos), Gewichte, offene Analysen, Fotos-Zeilen,
Portionen, Mehr, Schalterzeilen, Assistent-Verlauf, zweite Wege (V12), Ziehvorschau, Vorschaubild 48 px.
Specs: `more-page.spec.ts`, `food-search.spec.ts`, `meals-unified.spec.ts`, `diary-training.spec.ts`,
`creatine.spec.ts`, `progress-photos.spec.ts`, `weight-chart-touch.spec.ts`, `assistant.spec.ts`,
`meals-goals.spec.ts:84` („Abmelden“ öffnet jetzt einen Dialog: der Test prüft nur Sichtbarkeit, bleibt).
Neu in den Specs: `diary-training.spec.ts` ein Test „X lässt eine Aktivität weg, Rückgängig holt sie zurück“;
`meals-goals.spec.ts` dasselbe für eine Zutat beim Eintragen eines Meals.

**Block 4: Zahlen und Wertepaare (Z3, Z4, Z5).** K2, K3, K4, `Footnote`, `RecordTitle`, `MacroBars`, alle Stellen mit
Block 4; Lint-Regel 3. Specs: `bolus.spec.ts`, `creatine.spec.ts` (Kartentexte), `diary-training.spec.ts`
(Schritte-Seite), `market.spec.ts`, `smoke.spec.ts`, `share-day.spec.ts` (Tagesbild nutzt `KeyValueList` im
`CalorieOverview`).

**Block 5: Karten, Hinweise, Leer, Laden (Z6, Z7, Z8, Abschnitt 6).** K5, K6, `BrandHeader`, `SectionBody` in allen
Karten (Codemod: jeder `<Section …>` mit direktem Kind `div` mit `px-4 pb-4` oder `p-4` wird `SectionBody`),
Callouts, `EmptyState compact`, `NotFoundPage`, `ErrorPage`, Laderegel, Erklärsätze (V10), Abstände; Lint-Regel 2
und die Abstandsregel. Specs: `smoke.spec.ts`, `day-meals.spec.ts:485` („Noch nichts eingetragen“ bleibt), alle
Specs mit „nicht gefunden“ (`meals-unified.spec.ts`), `ios-layout.spec.ts`, `routes.spec.ts`.

**Block 6: Formulare, Auswahl, Dialoge, Einstellungen (Z9, Z10, Z13, Z15, Z16).** K7 bis K11, `Stepper`, `CopyField`,
`StepList`, `NumberField size`, `TotalAmount`, `NutrientEditor`, V1 bis V4, V6, V8, V9, V11, V13, V15, V23; Lint-Regeln
4 und 5. Specs, die brechen: `diary-training.spec.ts:903` bis `:905` (Schritte löschen: kein Dialog mehr, danach
Toast „Schritte gelöscht“ prüfen), `meals-goals.spec.ts:806` bis `:819`, `:1213` bis `:1216` (Dialog-Knopf heißt in
beiden Fällen „Neu analysieren“), `meals-goals.spec.ts` Ziele (`unitAfter` entfällt: Felder per `getByLabel`
bleiben), `ios-layout.spec.ts:153`, `:314` (Uhrzeitfeld, Titel nicht mehr zentriert: Höhenprüfung bleibt),
`creatine.spec.ts` (neue Phase „Speichern“, Löschen über `getByRole('button', { name: 'Phase löschen' })`), Gewicht
löschen in `weight-chart-touch.spec.ts` falls benutzt, `share-day.spec.ts` (Checkbox-Zeilen: Rolle `checkbox` mit
Namen bleibt), `appearance.spec.ts`, Login in allen Specs (`register` nutzt `getByLabel('E-Mail')`,
`getByLabel('Passwort')`: bleiben bei `TextField`).

**Block 7: Flächen, Kacheln, Fotobedienung (Z17 bis Z20, Z23).** K12 bis K15, `DashedAddButton asChild size`,
`IngredientCard`-Slots, `on-photo`, `PhotoBadge`, `CameraControls`, `CameraUnavailable`, Badge-Varianten an allen
Stellen. Specs: `assistant-camera.spec.ts`, `meals-goals.spec.ts` (Zutat hinzufügen: Rolle `button`/`link` mit
Namen bleibt), `meals-unified.spec.ts`, `diary-training.spec.ts` (Aktivität hinzufügen, Eigene Sportart),
`food-search.spec.ts` (Eigenes Lebensmittel anlegen), `market.spec.ts`.

**Block 8: Fortschritt und Diagramme (Z21, Z22).** K16, `PhotoTile`, Verlauf-Ansichten, Lightbox, Zeitraffer,
Vergleich, Galerie, `ProgressPage`-Zeitraum, `ReportsPage`. Specs: `weight-chart-touch.spec.ts`,
`desktop-verlauf.spec.ts` (Zeitraum jetzt in `headerExtra`: Rolle `radio` bleibt; Filmstreifen-Knöpfe breiter),
`progress-photos.spec.ts`, `smoke.spec.ts` (Berichte).

**Block 9: Durchsetzen und Abschluss.** Restliche Lint-Regeln (6, 7, Ausnahmen), Galerie vollständig
(17 fehlende Bausteine), `routes.spec.ts` ohne ein einziges `test.fail`, Kontrasttest erweitert, Skill
(`.claude/skills/design-system/SKILL.md`): Tabelle um K1 bis K18, Abschnitt „Spacing“ (Abschnitt 6), freigegebene
Icon-Knöpfe (O1), Toast-Regel zu Zielen ohne „…“, Ausnahmen `data-tap-exempt="grid"` und `SkinFace`; Kartentitel
16 px; `CLAUDE.md`: der Satz „Mahlzeit hinzufügen“ als genannte Ausnahme der Wortregel (O4). Nachher-Fotos.

## 9. Endprüfung

1. `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`.
2. `pnpm e2e` ganz: alle Projekte (`chromium-iphone`, `webkit-iphone` mit `ios-layout`, `design-system`, `routes`,
   `chromium-desktop`). `playwright.config.ts`: `webkit-iphone` `testMatch: /ios-layout|design-system|routes/`.
3. `routes.spec.ts` grün auf Chromium und WebKit, ohne `test.fail`.
4. Vorher- und Nachher-Fotos jeder Route nebeneinander (`test-results/screens-before`, `screens-after`); ein kleines
   Skript legt je Route ein Bild „vorher | nachher“ an (`tools/screens-compare.mjs`, Pillow-frei mit
   `sharp` aus den vorhandenen Abhängigkeiten oder per Playwright-Seite mit zwei `img`). Jede sichtbare Änderung
   muss in Abschnitt 5 stehen; was dort nicht steht und anders aussieht, ist ein Fehler.
5. `grep` aus Abschnitt 1 erneut: `notify(` mit `action` 0, `<dl` in `features/` 0, `bg-card` in `features/` 0,
   `ItemRow` in `features/` mindestens 19 Listen.

## 10. Was der Nutzer auf dem iPhone ansehen soll

Als installierte App und im Browser, hell und dunkel:

1. Tagebuch: Wochenleiste (Pfeile größer, Tage treffen), Mahlzeitkarten (Kopf, gestrichelte Fläche,
   Vorschläge), aufgeklapptes Trainingspaket mit „Alle löschen“, Notiz.
2. „Essen eintragen“: Suche mit den 44-px-Bereichen, Trefferliste (Wert mit „kcal“), „Eingeben“ mit
   mitlaufenden Kalorien (V9), Kamera ohne Freigabe (Kacheln).
3. Ein Meal eintragen: Gesamtmenge mit Label über dem Feld, X an einer Zutat, Rückgängig.
4. Training eintragen aus einem gespeicherten Training: X an einer Aktivität; Trainingssuche randlos.
5. Fortschritt: Kennzahlen, Zeitraum unter der Überschrift, Legende antippen, Gewicht bearbeiten mit Papierkorb
   oben rechts, Fotos „Auswählen“.
6. Berichte: Zeitraum, Kennzahlen, Export mit Beschriftungen „Umfang“, „Format“.
7. Mehr → Papierkorb, Konto (Passwort-Dialog, Gerät abmelden mit Rückfrage), Daten & Sync, Tagesbeginn (sofort),
   Erinnerung (sofort), Schritte, Kreatin (Dialog mit Papierkorb oben).
8. Dialoge: linksbündige Titel, Tag teilen (ganze Zeile tippbar).

## 11. Offene Entscheidungen (Standard gilt, wenn nichts anderes kommt)

- **O1 Icon-Knöpfe ohne Wort.** Heute 19 Bedeutungen außer Plus, Papierkorb, Lupe, Schließen, Zurück: ⋯ Aktionen,
  Stift Bearbeiten, Teilen, Zwischenablage, Einfügen, Spritze (Bolus), Neu analysieren, Großansicht, Wolke (Sync),
  Fußspuren (Schritte), Auge (Fotos zeigen), Speichern (`BookmarkPlus`), Barcode, Mediathek, Rechner, Auswählen,
  Hochladen, Abspielen, Lampe. Standard: alle bleiben bis auf Rechner, Auswählen, Hochladen (V11); der Skill führt
  die übrigen als freigegebene Liste, jede mit Ort; ein neues Icon ohne Wort braucht weiter die Frage. „Als
  Lebensmittel speichern“ bekommt wieder ein eigenes Icon (`Salad`), damit es sich von „Als Meal speichern“
  unterscheidet.
- **O2 Gerät abmelden.** Standard: Rückfrage (V6). Alternative: sofort ohne Frage wie heute (die Person kann sich
  auf dem Gerät neu anmelden).
- **O3 Icon-Stufe 32 px.** Standard: neue Stufe `size-8` für Kachel- und Zustandsicons, damit nichts von 28 oder 32
  auf 24 schrumpft. Alternative: alles auf `size-6` (kleiner als heute, gegen die Grundregel).
- **O4 „Mahlzeit hinzufügen“.** Die Wortregel erlaubt „hinzufügen“ nur für Zutaten und Aktivitäten; CLAUDE.md nennt
  „Mahlzeit hinzufügen“ ausdrücklich. Standard: bleibt, als Ausnahme im Skill. Alternative: „Neue Mahlzeit“.
- **O5 Kartentitel.** Standard: 16 px wie heute, der Skill wird korrigiert. Alternative: 18 px wie der Skill sagt
  (jede Karte der App ändert sich).
- **O6 Werte in Tagebuchzeilen.** Standard: Tagebuchzeilen bleiben bei der nackten kcal-Zahl (Einheit im
  Kartenkopf), alle anderen Listen zeigen „kcal“ hinter der Zahl.
- **O7 Datum im Titel der Mahlzeitseite.** Standard: bleibt im Titel (`/diary-meal`).
- **O8 Wochenleiste.** Standard: die sieben Tage bleiben 38 px breit und werden als dichtes Raster vom Tipptest
  ausgenommen; die Pfeile werden 40 px mit 44-px-Fläche. Alternative: Pfeile entfallen (Wischen), Tage 44 px.
- **O9 „Zugang erstellen“ (Schritte).** Standard: bleibt in der Karte, weil die Seite je nach Zustand verschiedene
  Hauptsachen hat. Alternative: Fußleiste, solange kein Zugang besteht.
- **O10 Passwort ändern.** Standard: Dialog (V4). Alternative: eigene Seite `/settings/account/password` mit
  Fußleiste.
