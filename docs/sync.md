# Sync-Protokoll

Fleisch-Teufel ist **offline-first**: Jede Änderung landet zuerst in IndexedDB auf dem Gerät und wird
später mit dem Server abgeglichen. Der Abgleich ist ein einfacher **Last-Write-Wins-REST-Sync**. Für
1 bis 3 Nutzer:innen mit wenigen Geräten reicht das und bleibt nachvollziehbar.

## Datensätze

Jeder synchronisierte Datensatz (Tabellen siehe `SYNC_SCHEMAS` in `packages/shared/src/schemas.ts`) hat:

| Feld                    | Bedeutung                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`                    | auf dem Gerät erzeugt (UUID v7) oder **deterministisch** bei „einmal pro Tag“: `w:2026-10-07` (Gewicht), `n:…` (Notiz), `g:…` (Ziel ab Datum), `s:…` (Schritte), `dm:<Datum>:<Index>` (Mahlzeit ohne eigene Id, siehe unten), `p:<kind>:<ref>` (Pin, `pinId`), `sc:<Eintrag>` (Haken auf einer Einkaufsliste, `shoppingCheckId`), `ts:…` und `tr:…` (Termin und Übung im Trainingsplan, siehe unten), `profile` (Einstellungen) |
| `updatedAt`             | Epoch-ms der letzten lokalen Änderung, streng monoton je Datensatz (`nextVersion`)                                                                                                                                                                                                                                                                                                                                              |
| `deleted`               | Soft-Delete („Grabstein“), damit Löschungen synchronisieren                                                                                                                                                                                                                                                                                                                                                                     |
| `user_id`, `change_seq` | nur serverseitig: Besitzer und Cursor (globale Sequenz `sync_seq`)                                                                                                                                                                                                                                                                                                                                                              |

**JSON-Sicherung** („Daten & Sync“, `apps/web/src/db/backup.ts`): „Wiederherstellen“ holt nur Fehlendes
zurück. Die Seite synchronisiert vorher (ohne Server kein Einspielen), dann geht jeder Datensatz der
Sicherung über `importRecord` mit seinem alten `updatedAt` in die Outbox, sofern er gegen den Stand des
Geräts gewinnt. Gegen den Server entscheidet dieselbe LWW-Regel: eine Änderung oder Löschung nach der
Sicherung ist neuer und gewinnt, Gelöschtes bleibt gelöscht. Grabsteine der Sicherung werden übersprungen.

Grabsteine werden nie entfernt. Darauf baut der **Papierkorb** (Mehr → Papierkorb, `apps/web/src/db/trash.ts`)
auf: er zeigt gelöschte Gewichtseinträge, Schritte, eigene Lebensmittel (`customFoods`), Meals, eigene Sportarten (`exerciseTypes`), gespeicherte Trainings (`exerciseTemplates`), Fortschrittsfotos (`progressPhotos`) und Einkaufslisten (`shoppingLists`), „Wiederherstellen“ ist ein normaler Schreibvorgang
(`restoreRecord`: `deleted: false` mit neuer Version) und erreicht so alle Geräte. „Endgültig löschen“
(„Alle löschen“ je Abschnitt, „Papierkorb leeren“) entfernt den Grabstein nicht, weil das Protokoll kein
Purge kennt: es setzt das synchronisierte Feld `purgedAt` (Epoch-ms, `purgeRecords` in einer Transaktion,
eine neue Version wie jede Änderung) auf `weightEntries`, `meals`, `exerciseTemplates`, `exerciseEntries`, `progressPhotos` und `shoppingLists`
(`PURGEABLE_TABLES` in `apps/web/src/db/write.ts`). Der Papierkorb zeigt nur `deleted && !purgedAt`. Jeder
Schreibvorgang, der einen Datensatz lebendig macht (Wiederherstellen, neues Gewicht am selben Tag), setzt
`purgedAt` auf `null`; wird er später wieder gelöscht, steht er wieder im Papierkorb. LWW entscheidet
zwischen Endgültig-Löschen auf einem und Wiederherstellen auf einem anderen Gerät: die neuere Version gilt
überall. Eine ältere App-Version ohne das Feld zeigt ausgeblendete Datensätze weiter in ihrem Papierkorb;
stellt sie einen wieder her, lebt er (hingenommen). Gewicht hat die deterministische ID `w:<Datum>`: ein
neues Gewicht am selben Tag überschreibt den Grabstein, der Eintrag verschwindet dann aus dem Papierkorb.

**Eigene Lebensmittel und Sportarten** haben kein `purgedAt`. „Endgültig löschen“ leert dort den Grabstein: Name
`EMPTIED_NAME`, keine Marke, kein Barcode, keine Nährwerte, keine Portionen, MET 1 (`purgedFields`, `isPurged` in
`apps/web/src/db/write.ts`), wieder eine normale neue Version; der Inhalt ist damit auf dem Server und jedem Gerät weg. Beim
Lebensmittel werden dabei auch seine Portionen aus `foodPortions` gelöscht. Einträge, Meals und Trainings tragen Kopien
und bleiben, wie sie sind. Ein geleerter Datensatz lebt nie wieder auf (`restoreRecord` antwortet `false`); hat ein
anderes Gerät ihn später und noch mit Inhalt wiederhergestellt, gilt dessen Version, ohne die Portionen aus `foodPortions`.

**Pins** (`pins`, `pinSchema`): ein Datensatz je angepinntem Lebensmittel, Meal oder Sport (`kind` `food`/`meal`/
`sport`, `ref` = Lebensmittel-Id, Meal-Id oder `typeKey`, `name` für die Anzeige, solange ein Katalogprodukt noch
nicht auf dem Gerät ist) mit der festen Id `pinId(kind, ref)` = `p:<kind>:<ref>` (`requiredId`), damit zwei Geräte
auf einem Datensatz landen. Lösen ist `deleteRecord`, erneut Anpinnen `saveRecord` mit derselben Id; Pins stehen
nie im Papierkorb. Geschrieben wird nur in `apps/web/src/db/pins.ts` (`setPinned`, `pinCreating`). Gespeicherte
Trainings bleiben auf `exerciseTemplates.pinned`, weil ältere App-Versionen das Feld lesen und schreiben. Was noch
keinen pinnbaren Datensatz hat (Schnelleintrag, KI-Schätzung, Gruppe ohne oder mit gelöschtem Meal, Paket mit
gelöschtem gespeicherten Training), speichert `pinCreating` stillschweigend in einer Transaktion: eigenes
Lebensmittel, Meal oder Training anlegen (ein gleiches eigenes Lebensmittel wird wiederverwendet) oder
wiederherstellen, die Einträge daran hängen, anpinnen. Rückgängig nimmt alles zusammen zurück (Neues wird ein
endgültig gelöschter Grabstein, `purgedFields`). Offene Entwürfe in `kv` folgen der Änderung (`followGroupDraft`,
`followTrainingGroupDraft`), damit kein Konflikt entsteht und keine Schätzung ihre `foodId: null` zurückschreibt.
Jeder Pin auf einem gespeicherten Training (`patchTemplatePin`, auch Rückgängig) verschiebt in derselben
Transaktion die Basis eines offenen Editor-Entwurfs (`followTrainingDraft`), weil er `updatedAt` des Datensatzes
ändert; der Editor zeigt deshalb keinen `ConflictBanner` wegen eines Pins.

Nicht synchronisiert werden Entwürfe auf dem Gerät: der Meal-Editor schreibt ungespeicherte Änderungen nach
`kv` (`mealDraft:<id>`, ein neues Foto als Bytes unter `mealDraftPhoto:<id>`, `apps/web/src/db/mealDraft.ts`).
Erst „Speichern“ macht daraus einen normalen Schreibvorgang auf `meals` (und legt das Foto in `photos` an, das
dann hochgeladen wird). Ein verworfener Entwurf hinterlässt so weder Outbox-Einträge noch verwaiste Fotos.
Genauso der Editor eines gespeicherten Trainings: `trainingDraft:<id>`, ein neues Foto als Bytes unter
`trainingDraftPhoto:<id>` (`apps/web/src/db/trainingDraft.ts`); erst „Speichern“ legt es in `photos` an und
setzt `exerciseTemplates.photoId`. Beide liegen im gemeinsamen Speicher `apps/web/src/db/editorDraft.ts`.
Ein auf `/meals` oder `/trainings` eingefügter neuer Entwurf (`startNewMeal`/`startNewTraining` mit `pasted`)
merkt sich, womit er begann; sein Foto ist die geteilte Id des kopierten (Fotos sind unveränderlich), erst
„Speichern“ schreibt sie in `photoId`.
Genauso der Gruppen-Editor im Tagebuch: `groupDraft:<id>`, neue Fotos als Bytes unter `groupDraftPhotos:<id>`;
erst „Änderungen übernehmen“ legt sie in `photos` an und hängt sie an alle Einträge der Gruppe.
Genauso das Trainingspaket im Tagebuch: `trainingGroupDraft:<groupId>` (`apps/web/src/db/trainingGroupDraft.ts`),
neue Fotos unter `trainingGroupDraftPhotos:<groupId>` (für beide `apps/web/src/db/draftPhotos.ts`);
erst „Änderungen übernehmen“ schreibt `exerciseEntries` und legt die Fotos in `photos` an.
Ebenfalls nur auf dem Gerät liegt die Zwischenablage des Tagebuchs (`kv`-Schlüssel `clipboard`,
`apps/web/src/db/clipboard.ts`): eine Momentaufnahme der kopierten Zeile. Erst das Einfügen schreibt normale
`foodEntries`; eine eingefügte Gruppe verweist auf dieselben Foto-Ids wie das Original (Fotos sind unveränderlich).

Der KI-Assistent hat zwei Tabellen nur auf dem Gerät (Dexie v6): `assistantTurns` (jede Äußerung, eine
wartende Aufnahme als Bytes, was der Server plante und was das Gerät damit tat, samt Rückgängig-Schritten) und
`assistantSkins` (Kopien der hochgeladenen Figuren). Synchronisiert wird nur, was ein Turn schreibt: das Gerät
führt die Operationen mit den normalen Schreibfunktionen aus (`applyOps`, eine Transaktion über die
synchronisierten Tabellen, die Outbox und den Turn), „Rückgängig“ läuft über `undoChange` (`db/change.ts`): je Operation
alles oder nichts, und was inzwischen neuer ist, auch von einem anderen Gerät, bleibt stehen. Der Server schreibt für den Assistenten nie in synchronisierte Tabellen; sein Protokoll
(`assistant_turns`, `assistant_audio`, `assistant_skins`) ist nur auf dem Server.

Neue Felder kommen immer mit Standardwert (`null`), damit noch nicht aktualisierte Geräte weiter
hochladen können, z. B. `foodEntries.groupId` (Einträge, die zusammen aus einem gespeicherten Meal
eingetragen wurden; das Tagebuch zeigt sie als eine Zeile), `foodEntries.groupName` (Name einer Gruppe
ohne gespeichertes Meal, z. B. eine Foto-Analyse, die ohne Speichern mit „Meal eintragen“ eingetragen wurde; bei Meal-Gruppen bleibt es `null`,
der Name kommt vom Meal), `exerciseEntries.groupName` (der eigene Name eines eingetragenen Trainingspakets,
der Zwilling von `foodEntries.groupName`, an jedem Eintrag des Pakets gleich; `null` heißt: der Name des
gespeicherten Trainings, ohne Training die Sportarten), `exerciseEntries.photoIds` (das Bild eines eingetragenen
Trainingspakets, der Zwilling von `foodEntries.photoIds` ohne `photoId`, an jedem Eintrag des Pakets gleich; `[]` heißt:
kein Bild, `null`: nie eine Liste, etwa ein freies Training, die Schritte oder ein Eintrag einer älteren App-Version;
für Pakete gilt sonst alles wie gleich bei den Fotos der Gruppe, mit dem gespeicherten Training statt des Meals und
`adoptTrainingPhotos`),
`foodEntries.photoId` (Foto der Gruppe, an jedem Eintrag der Gruppe gleich: das
analysierte Foto oder das Meal-Foto beim Eintragen), `foodEntries.photoIds` (alle Fotos der Gruppe in
Reihenfolge, z. B. Teller, Dessert und Nährwerttabelle einer Analyse; `photoId` ist immer das erste, ältere
Datensätze haben nur `photoId`; `[]` heißt: keine Fotos, die Gruppe zeigt keins. Was eingetragen ist, bleibt:
eine Gruppe aus einem gespeicherten Meal bekommt beim Eintragen dessen Foto dieses Moments als eigene Liste,
`[]` ohne Foto, und eine spätere Änderung oder Löschung des Meals erreicht sie nie. `null` ohne `photoId` heißt:
nie eine eigene Liste, das Foto des Meals springt ein, auch das eines gelöschten (der Grabstein behält `photoId`),
`groupPicture`; das betrifft nur Gruppen von vor dieser Regel oder einer älteren App-Version. Nach jedem Sync, der
etwas geholt hat (und einmal je Start), schreibt das Gerät solchen Gruppen das gezeigte Bild als eigene Liste
(`adoptGroupPhotos`, `backfillRecord`, idempotent; hat ein Eintrag der Gruppe schon eine Liste, bekommen die anderen
diese; fehlt das Meal noch, wartet die Gruppe). Die Version steigt dabei nur um 1 ms statt auf die aktuelle Zeit:
zwei Geräte schreiben denselben Inhalt unter derselben Version, und eine noch nicht hochgeladene Änderung eines
anderen Geräts ist neuer und gewinnt. Listen, die die erste Fassung dieser Übernahme bei gelöschten Meals geleert
hat, bekommen das Foto des Meals einmal zurück (`restoreEmptiedGroupPhotos` in `db/groupPhotos.ts`, dort die
Bedingungen und die Zeitgrenze `EMPTIED_UNTIL`), `foodEntries.note` (der volle
Text eines Schnelleintrags, „Was hast du gegessen?“; `name` ist sein gekürzter Anfang, `quickEntryTitle`; bei
allen anderen Einträgen `null`), `exerciseEntries.note`, `exerciseEntries.templateId` (das gespeicherte
Training, aus dem der Eintrag stammt; das Tagebuch zeigt dessen aktuellen Namen, auch wenn es umbenannt oder
gelöscht wurde; `null` bei einem Training, das über die Sportart eingetragen wurde),
`exerciseEntries.groupId` (die Aktivitäten eines gespeicherten Trainings, die zusammen eingetragen wurden; das
Tagebuch zeigt sie als eine aufklappbare Zeile), `exerciseTemplates.extraItems` (Aktivitäten 2 bis n eines
gespeicherten Trainings; die flachen Felder `typeKey`/`typeName`/`minutes`/`intensity`/`note` sind Aktivität 1,
gelesen wird nur über `trainingItemsOf`; nichts ist doppelt, eine ältere App-Version bearbeitet weiter gültig
Aktivität 1 und sieht ein Paket als Training mit seiner ersten Aktivität), `exerciseTemplates.pinned`
(der Pin eines gespeicherten Trainings, `true`/`null`; das einzige Pin-Feld dafür, ältere Versionen lesen und
schreiben es), `exerciseTemplates.photoId` (Foto des gespeicherten Trainings wie `meals.photoId`) und
`meals.cookedGrams` (Rezeptmodus: Gewicht des ganzen Meals nach dem Kochen; `null` heißt, die Zutaten zählen
wie sie sind) und `purgedAt` auf `weightEntries`, `meals`, `exerciseTemplates`, `exerciseEntries` (aus dem Papierkorb
endgültig gelöscht, siehe oben; `null` = wird im Papierkorb gezeigt, solange `deleted`).

`exerciseEntries.steps` und `exerciseEntries.distanceM` (Schritte und Geh-/Laufstrecke in Metern eines
Schritte-Eintrags, sonst `null`), `settings.stepsMinimum` (ab wie vielen Schritten ein Tag einen Eintrag bekommt,
`null` = 1 000) und `settings.addStepsCalories` (Schritte aufs Ziel anrechnen, `null` = ja).

`diaryMeals.bolus` (die Bolus-Empfehlung einer Mahlzeit, eingefroren, sobald der Essbeginn über eine Zucker-Zeile
markiert wurde: Regelversion, Klasse, Kohlenhydrate, Fett, Eiweiß, Vorlauf, Aufteilung, `confirmedAt`, `glucose` =
die getippte Zeile `low`/`falling`/`steady`/`high`, `null` bei einem Bolus des ersten Panels mit einem Haken; `null` = keine). Ältere App-Versionen
behalten das Feld: der Pull speichert den Datensatz, wie er kommt, und jede Änderung einer Mahlzeit schreibt über
den gespeicherten Datensatz (`upsertRecord`/`patchRecord`). Einen neuen Wert von `kind` (`protein`, ab Regeln v5) oder
`glucose` (`high`, ab v6) kennt eine ältere Version nicht: sie überspringt die ganze Mahlzeit („App-Update nötig“) und
holt sie nach dem Update nach.

`settings.dayStartHour` (Stunde, zu der der Tag der App beginnt, `null` = 5) und `settings.waterPhases`
(Kreatin-Phasen: `kind`, `start`, `days`, `bufferDays`, `offsetKg`, nach `start` sortiert, eine leere Liste als
`null`; Schlüssel einer Phase ist ihr `start`, Überschneidungen prüft nur das Formular, damit der Datensatz eines
anderen Geräts nie abgelehnt wird). Ältere App-Versionen behalten das Feld, weil Pull und `saveSettings` den
Datensatz ganz speichern.

`settings.glucoseLowMmol` und `settings.glucoseHighMmol` (Migration `0036`, mmol/l, 3 bis 7 und 5 bis 15, je `null` = Standard
3,9 und 10,0): der Bereich der Desktop-Seite „Blutzucker“, nur zur Anzeige. Dass „Von“ unter „Bis“ liegt, prüft nur das
Formular, damit der Datensatz eines anderen Geräts nie abgelehnt wird; passen die Grenzen nicht zusammen, gilt beim Lesen der
Standard. Für ältere App-Versionen gilt „Unbekannte Felder der Einstellungen allgemein“ weiter unten.

`settings.goalSince` (Migration `0038`, Datum, `null` = seit dem ersten Ziel): der Tag, an dem die Zielart gewechselt hat. Ein
Gerät mit älterer App setzt das Feld beim Wechsel nicht, dann gilt weiter der alte Anfang.

### Aussehen der App (`settings.look`)

`settings.look` (jsonb, Migration `0034`, `null` = noch nichts gewählt) hält, wie die App auf allen Geräten des Kontos
aussieht: `app.*` (alles aus „Aussehen“) und `desk.*` (die Wahlen der Desktop-Variante, `useStored`). Jede Wahl trägt ihre
Zeit: `{ "app.theme": { "v": "dark", "at": 1798675200000 } }`. Alles dazu steht in `packages/shared/src/look.ts`.

- **Zusammenführen je Wahl** (`mergeLook`, `absorbLook`): Egal welche Version der Einstellungen gewinnt, sie übernimmt vom
  Verlierer jede spätere Wahl, als Version 1 ms neuer; der Server im `push`, das Gerät im Pull (`takeSettings`), die
  JSON-Sicherung in `importRecord`. Zwei Computer, die Verschiedenes ändern, nehmen einander nichts weg, auch offline.
- **Eine Wahl kostet keine Einstellung**: `saveLook` hebt `updatedAt` nur um 1 ms (`backfillRecord`). Eine ältere Änderung an
  den Einstellungen, die ein anderes Gerät noch nicht hochgeladen hat, gewinnt also weiterhin, und das Aussehen bleibt trotzdem.
- **Nie ohne Einstellungen**: Ohne Datensatz oder vor dem ersten erfolgreichen Sync (`kv` `sync.lastSyncAt`) schreibt
  `saveLook` nichts. Die Wahl gilt so lange auf dem Gerät und wartet mit ihrer Zeit in `localStorage` (`ft.look.<Konto>`).
- **Lesen und Schreiben im Browser** (`apps/web/src/lib/lookSync.ts`): `localStorage` ist die schnelle Kopie (vor dem ersten
  Bild, offline, Anmeldeseite). Mehrere schnelle Wahlen werden ein Schreibvorgang (0,5 s, sofort beim Ausblenden der Seite).
  Was der Datensatz bringt, geht in die Kopie und nie zurück.
- **Übernahme des Vorhandenen**: Fehlt ein Teil im Feld, gibt ein Gerät ab, was es davon hat, wenn es von den Standards
  abweicht: `app.*` als Ganzes, `desk.*` je Wahl. Als Zeit steht dann 2 (Handy) oder 1 (Computer): das Aussehen des Handys
  gewinnt gegen das eines Computers, jede echte Wahl gegen beide.
  Solange ein Gerät etwas abzugeben hat, wartet es auf einen Sync dieser Sitzung und nimmt bis dahin auch nichts an: Was das
  Konto dann schon hat, gilt. Fehlt danach einzelnes aus `app.*` im Datensatz, gilt der Standard. Geben zwei gleichartige
  Geräte im selben Augenblick zum ersten Mal ab, entscheidet je Wahl der Gleichstand; alle Geräte zeigen dasselbe.
- **Eine Liste ist eine Wahl**: Legen zwei Computer offline je eine Ansicht der Analyse an, gilt die spätere Liste.
- **Unbekanntes und Kaputtes**: Das Feld lässt nie eine Einstellung scheitern. `tidyLook` lässt weg, was keine Form hat, was
  PostgreSQL nicht speichert (NUL, halbe Emojis) und was über den Grenzen liegt (64 Wahlen, 24 000 Zeichen je Wahl, 64 000
  zusammen; das Formular lässt höchstens 50 Ansichten mit Namen bis 40 Zeichen zu). Unbekannte Wahlen und Werte einer
  neueren Version bleiben im Datensatz; nur beim Lesen gilt der Standard (`fitsLook`).

**Unbekannte Felder der Einstellungen allgemein**: Der Pull speichert den Datensatz, wie er kommt (Zod prüft nur), und
`saveSettings` schreibt über den gespeicherten; ein Gerät mit älterer App behält also Felder, die es nicht kennt. Der Server
dagegen speichert nur, was sein Schema kennt: Zod entfernt unbekannte Felder still. Deshalb muss der Server vor den Geräten
neu sein (er liefert die App aus, das ist immer so). Speichert ein Gerät, das einen Datensatz von **vor** dem Feld hält, fehlt
das Feld im Push und wird `null`; nur `look` ist davor geschützt, weil der Server es zusammenführt. Nach einem Zurückrollen des
Servers behält das Gerät sein `look` (ein Pull ohne das Feld ändert es nicht); was in dieser Zeit gewählt wurde,
kommt nach dem nächsten Vorrollen mit der nächsten Änderung an den Einstellungen oder am Aussehen zu den anderen Geräten.

**Der Server schreibt selbst**, immer über `serverWrite` (`apps/api/src/sync/serverWrite.ts`: eine Transaktion unter der Sperre des Kontos, `nextVersion` über der gespeicherten Version, `push`, Unverändertes nicht): die Einkaufslisten-Schnittstelle für andere Programme ([`features/shopping-api.md`](features/shopping-api.md), [`features/shopping-mcp.md`](features/shopping-mcp.md)) und der Schritte-Import. Der Schritte-Import (`POST /api/steps/import`, iOS-Kurzbefehl mit eigenem Zugang, oder `POST /api/steps/health-connect`, HC Webhook auf Android)
legt je Tag einen Trainingseintrag mit der festen ID `s:<Datum>` an und aktualisiert ihn. Er schreibt über
dasselbe `push` wie ein Gerät, in einer Transaktion unter der Sperre des Nutzers und mit
`nextVersion(gespeichert, jetzt)`, damit er auch gegen eine Version gewinnt, die ein vorgehendes Gerät
gestempelt hat. Ein Grabstein bleibt liegen (gelöscht bleibt gelöscht), getippte kcal und die Notiz bleiben,
unveränderte Tage werden nicht geschrieben (kein neuer `change_seq`). Ein Gerät, das seine Änderung an diesem
Eintrag noch nicht hochgeladen hat, verliert sie gegen einen neueren Import (Last-Write-Wins).

Deterministische IDs sorgen dafür, dass zwei Geräte, die offline am selben Tag ein Gewicht eintragen,
nicht zwei Einträge erzeugen, sondern auf **einen** Datensatz konvergieren.

## Frühere Werte eines Gewichts

`weightEntries.history` (Migration `0033`, `null` oder fehlend = keine): die Werte, die ein Tag vorher hatte, je Wert ein
Eintrag `{ kg, replacedAt }`, älteste zuerst, höchstens `MAX_WEIGHT_HISTORY` (10). Ein Feld am Datensatz und keine eigene
Tabelle, weil es je Tag nur einen Datensatz gibt: Papierkorb, Sicherung und Konto löschen gelten so ohne Weiteres mit, und eine
ältere App-Version behält das Feld, statt eine fremde Tabelle zu überspringen. Alle Regeln stehen in
`packages/shared/src/weightHistory.ts`; Prognose, Diagramme und Bedarfsrechnung lesen nur `kg`.

- **Schreiben** (`writeWeight`): Der ersetzte Wert kommt dazu, der neue verschwindet aus der Liste. Derselbe Wert noch einmal
  ändert sie nicht. Das gilt auch über einem gelöschten Eintrag. Nach „Endgültig löschen“ kommt mit einem neuen Gewicht nichts zurück.
- **Rückgängig** hinterlässt keinen sichtbaren Eintrag. Der zurückgenommene Wert bleibt mit `hidden: true` stehen: nur daran
  unterscheidet der Server „gesehen und zurückgenommen“ von „nie gesehen“. `undoChange` macht das für jeden Speichervorgang mit
  einem Gewicht. Was der Server inzwischen von einem anderen Gerät übernommen hat, ist keine neuere Änderung und bleibt in der
  Liste; hatte der Tag vorher kein Gewicht, bleibt der Eintrag dann stehen.
- **Zwei Geräte am selben Tag**: Es gewinnt weiter ein Datensatz. `push` auf dem Server übernimmt aber in den Gewinner, was nur der
  Verlierer kannte (`absorbWeight`), egal welcher zuerst ankam, und speichert ihn dann mit einer um 1 ms neueren Version. So holt
  ihn jedes Gerät mit dem nächsten Pull. Kannte der Gewinner alles (der Normalfall), bleibt er, wie er gesendet wurde. Verliert auf
  dem Gerät eine Änderung, die der Server nie bekam, macht der Pull dasselbe (`takeWeight`), ebenso `importRecord` beim Einspielen.
- **Ältere App-Version, neuer Server**: Sie behält das Feld (der Pull speichert den Datensatz, wie er kommt, `upsertRecord` schreibt
  darüber), merkt sich ersetzte Werte aber nicht. Das holt der Server beim Push nach.
- **Neue App, älterer Server** (zurück auf das Image davor): Er entfernt das Feld aus der Antwort, das Gerät behält seine Liste. Die
  Spalte ist nullbar und bleibt stehen. Was in dieser Zeit ersetzt wird, merkt sich nur ein Gerät, auf dem noch die neue App läuft;
  mit der alten App ist es weg.

**Grenzen**: Der Server kennt nur, was hochgeladen wurde: Was ein Gerät ersetzt und nie synchronisiert, bleibt auf diesem Gerät.
Von zwei Änderungen ist die spätere der Wert des Tages, die frühere steht unter den früheren Werten; niemand wird gefragt. Ein
von einem anderen Gerät übernommener Wert trägt die Zeit des Gewinners. Jede Übernahme macht die Version um 1 ms neuer: nur eine
Änderung, die auf einem anderen Gerät in denselben Millisekunden entstand, kann sie überholen, deren Wert steht dann in der Liste.
Eine App-Version ohne das Feld kann eine Änderung nach dem Abgleich nicht mehr zurücknehmen („Gewicht inzwischen neu geändert“),
weil der Server den ersetzten Wert nachträgt; der alte Wert steht in der Liste.

## Mahlzeiten des Tages

Ein Tag hat keine festen Fächer mehr, sondern so viele Mahlzeiten wie gegessen wurde (Migration `0020`, Dexie v7).
Die Tabelle `diaryMeals` hält je Mahlzeit `date`, `name`, `eatenAt` (Epoch-ms, gesetzt vom ersten Eintrag, danach
nur von der Person), `slot` (der Index 0 bis 3, den ihre Einträge in `foodEntries.meal` tragen, ändert sich nie)
und `timeEdited` (die Person hat die Uhrzeit gesetzt). Dazu kommen `foodEntries.diaryMealId` (`null` = keine
eigene Mahlzeit), `settings.customMealNames` (eigene Namen für die Auswahl) und `settings.legacyMealNames` (die
vier Standard-Namen von vor der ersten Umbenennung), alle mit Standardwert `null`. `SYNC_SCHEMAS` führt
`diaryMeals` vor `foodEntries`, damit eine JSON-Sicherung die Mahlzeit zuerst einspielt.

**Keine Massenmigration.** Alte Einträge behalten `diaryMealId: null` und `meal` wird weiter immer geschrieben. Je
Tag und Index bilden solche Einträge eine **virtuelle Mahlzeit** mit der Id `dm:<Datum>:<Index>`, die nur beim
Lesen entsteht (`buildDayMeals` in `packages/shared/src/dayMeals.ts`): Name aus `legacyMealNames ?? mealNames`,
Uhrzeit vom frühesten `loggedAt` dieses Index, das zum Tag passt (Grabsteine zählen mit), sonst die typische
Uhrzeit des Index. Einträge, die die App in eine virtuelle Mahlzeit schreibt, tragen deren Id `dm:<Datum>:<Index>`
in `diaryMealId` (ohne Datensatz), damit eine neuere Mahlzeit desselben Index sie nie übernimmt. Ein Datensatz
entsteht erst, wenn etwas Eigenes zu merken ist: eine neue Mahlzeit (UUID v7) zusammen mit ihrem ersten Eintrag in
derselben Transaktion, eine virtuelle beim Umbenennen, beim Ändern der Uhrzeit, wenn ein Eintrag hinein- oder
hinausgezogen wird oder eine neue Mahlzeit ihren Index bekommt. Die Einträge, die der Tag in ihr zeigt, bekommen
dabei ihre Id (keine Massenmigration: nur diese Mahlzeit). Dann bekommt sie die **deterministische** Id
`dm:<Datum>:<Index>` (`requiredId` prüft sie, eine UUID v7 ist frei): zwei Geräte, die dieselbe virtuelle
Mahlzeit umbenennen, landen auf einem Datensatz, LWW entscheidet. Zwei Geräte, die offline je eine neue Mahlzeit
beginnen, erzeugen zwei (bekannte Grenze, die Einträge lassen sich zusammenziehen).

Zuordnung eines lebenden Eintrags: zu seinem Datensatz, wenn `diaryMealId` auf eine Mahlzeit desselben Tages und
Index zeigt (auch eine gelöschte), ebenso zur virtuellen Mahlzeit, wenn die Id `dm:<Datum>:<Index>` zu Tag und
`meal` des Eintrags passt; zu einem Platzhalter unter einer UUID, solange ihr Datensatz noch nicht angekommen ist
(ein Datensatz eines anderen Tages zählt nicht als ausstehend, `buildDay` lädt ihn mit); sonst zur jüngsten Mahlzeit seines Index, deren `eatenAt` nicht nach `loggedAt` liegt, sonst zur
frühesten dieses Index, sonst zur virtuellen. **Sichtbar** ist eine Mahlzeit genau dann, wenn sie einen lebenden
Eintrag oder eine wartende Analyse hat. „Mahlzeit löschen“ löscht nur die Einträge und schreibt keinen Grabstein
für die Mahlzeit: Rückgängig, eine leer gezogene Mahlzeit und ein später ankommender Eintrag eines anderen Geräts
sind damit derselbe Fall, die Karte steht mit Name und Uhrzeit wieder da. Einen
Grabstein bekommt eine Mahlzeit nur, wenn das Speichern zurückgenommen wird, das ihren Datensatz angelegt hat; er zählt
als kein Datensatz.

**Ältere App-Versionen** schreiben weiter Einträge mit `meal` und ohne `diaryMealId` (der Server speichert `null`);
die dritte Regel ordnet sie über den Index zu, auch einen Eintrag, den sie in ein anderes Fach oder auf einen
anderen Tag gezogen haben (`meal` oder `date` passt dann nicht mehr zum Datensatz, `diaryMealId` bleibt stehen). Sie zeigen höchstens vier Fächer. Änderungen an
`diaryMeals` kennen sie nicht, überspringen sie und melden „App-Update nötig“ (`sync.needsUpdate`); nach dem
Update holt ein voller Pull alles nach. Eine Sicherung von vor dem Umbau hat keine `diaryMeals`, ihre Einträge
werden virtuell. Der Server schreibt keine Mahlzeiten; der Assistent liest sie nur (`get_day`), die Operationen
führt das Gerät aus.

## Wochenplan

`planEntries` (Migration `0035`, Dexie v12, Index `date`): ein Datensatz je geplantem Gericht oder Notiz. Felder und Regeln
stehen in [`features/plan.md`](features/plan.md); geschrieben wird nur in `apps/web/src/db/plan.ts`.

- **Übernehmen** schreibt in einer Transaktion die Tagebucheinträge mit den festen Ids `pe:<Plan-Id>:<n>` und `loggedAt` am
  Planeintrag. Übernehmen zwei Geräte dasselbe Gericht offline, landen sie auf denselben Einträgen; die spätere Version gilt.
  Haben beide dafür eine neue Mahlzeit begonnen, bleibt die ohne Einträge leer und wird nicht gezeigt. Das gilt nur, solange
  beide dasselbe übernehmen: Die Ids zählen die Zutaten. Hatte das gespeicherte Meal auf dem einen Gerät schon weniger (oder mehr)
  Zutaten, überschreibt die spätere Version nur die gemeinsamen Ids; die überzähligen Einträge der anderen bleiben stehen,
  gegebenenfalls in einer zweiten Mahlzeit gleichen Namens, und werden von Hand gelöscht.
- **Gelöscht im Tagebuch**: Sind alle so entstandenen Einträge gelöscht, gilt das Gericht wieder als geplant, ohne dass jemand
  den Planeintrag schreibt (`isPlanLogged`). Sind noch keine angekommen, zählt `loggedAt`. Verschieben lässt `loggedAt` stehen:
  kommen die Einträge durch „Rückgängig“ wieder, gilt auch das verschobene Gericht wieder als eingetragen (eine Kopie ist neu geplant).
- **Gleichzeitig** verschoben, geändert oder gelöscht: der spätere Datensatz gilt ganz.
- **Ältere App-Versionen** überspringen die Tabelle („App-Update nötig“) und holen sie nach dem Update nach. Schreiben sie einen
  Eintrag einer Einkaufsliste, behalten sie dessen `origin` (`patchRecord` ändert nur, was sie kennen).
- **Zurück auf ein Image davor**: nur eine neue Tabelle und eine nullbare Spalte, beide Datenbanken bleiben nutzbar. Ein Gerät, in
  dessen Outbox noch Planeinträge warten, synchronisiert erst wieder mit einem neuen Image; nichts geht verloren.

## Trainingsplan

Migration `0037`, Dexie v13. Vier Tabellen und das Feld `exerciseEntries.fromPlan`; Felder und Grenzen stehen in `packages/shared/src/schemas.ts`, die Fachregeln in
`packages/shared/src/trainingPlan.ts` und `trainingClock.ts`.

| Tabelle            | Ein Datensatz je                       | Kennung                                                                          |
| ------------------ | -------------------------------------- | -------------------------------------------------------------------------------- |
| `trainingPlans`    | Plan mit Einheiten, Übungen und Ablauf | UUID v7                                                                          |
| `trainingSessions` | Termin mit Uhr und Dauer               | `ts:<Einheit>:<Datum des Beginns>:<n>` (`freeSessionId`)                         |
| `trainingRows`     | Termin und Übung, mit allen Sätzen     | `tr:<Termin ohne ts:>:<Übung>` (`trainingRowId`, `requiredId`)                   |
| `trainingChanges`  | ersetzter Wert eines Termins           | UUID v7, vom Sync geschrieben `tl:<Zeile oder Termin>:<Stelle>:<Schreibvorgang>` |

Beginnen zwei Geräte offline am selben Tag dieselbe Einheit, treffen sie sich in einem Termin; der Tagebucheintrag `te:<Termin ohne
ts:>` (`sessionEntryId`) kann deshalb nie doppelt entstehen. Das Datum eines Termins darf sich ändern, seine Kennung nicht.

**Kein Wert eines Trainings geht still verloren.** Reines Last-Write-Wins wirft die unterlegene Fassung weg, und niemand erfährt
davon: `push` überschreibt die Zeile auf dem Server, der Pull ersetzt sie auf dem Gerät. Für `trainingSessions` und `trainingRows` tritt deshalb
`mergeTraining` (`packages/shared/src/trainingMerge.ts`) an die Stelle des bloßen Überschreibens. Dafür trägt jeder Datensatz, was
`stampTraining` bei jedem Schreiben setzt:

- `seen`: je Gerät der letzte Schreibvorgang, auf dem diese Fassung aufbaut (ein Versionsvektor, begrenzt durch `limitedSeen`). Das Gerät ist eine
  zufällige Kennung aus 8 Zeichen in derselben Datenbank wie die Datensätze.
- `marks`: je Teil des Datensatzes (jeder Satz, der Ersatz, „weggelassen“, Uhr, Datum, Zustand, …) der Schreibvorgang, aus dem er stammt,
  `<Gerät>:<Zeit zur Basis 36>`; `*` gilt für alle Teile ohne eigene Marke.

Die Regeln:

1. Hat eine Fassung alles gesehen, was in der anderen steckt, folgt sie ihr einfach und gilt unverändert. Das ist der Normalfall, auch
   für „Rückgängig“ und für entfernte Sätze. Hat sie dabei wegen einer verstellten Uhr die kleinere Version, gilt sie trotzdem.
2. Sonst wird Teil für Teil entschieden: Es gilt der Teil, der den anderen kannte. Häkchen in verschiedenen Sätzen bleiben also beide.
3. Kannte keiner den anderen, gilt: gemacht vor getippt vor „vom Beenden eingesetzt“ (`auto`) vor leer, danach der spätere. Was unterliegt
   und von einer Person stammt, wird ein Datensatz `trainingChanges` mit `lost: true`, auch bei offenen Terminen.
4. Ein anderswo gemachter Satz hebt „weggelassen“ auf; Eingetragenes macht eine entfernte Zeile wieder lebendig. Zeigt die Zeile danach
   eine andere Übung als die, in der ein Gerät Werte eingetragen hat, liegt dessen ganze Zeile als Änderung (`kind: 'row'`) bereit.
5. Ein beendeter Termin bleibt beendet, wenn das andere Gerät davon nichts wusste und nur die Uhr bedient hat. Dessen Verlauf liegt als
   Änderung (`kind: 'time'`) bereit. Lief die Uhr nur dort, endet sie mit dem Beenden und ergibt die Dauer.
6. **Ein Löschen zählt für ein beendetes Training nur, wenn das löschende Gerät es beendet kannte.** Hat es nur den offenen Termin
   gelöscht (auch endgültig, mit dem Plan oder durch „Rückgängig“ an der ersten Eingabe) und ein anderes ihn inzwischen beendet, lebt das
   beendete Training weiter. Sonst bleibt ein gelöschter Termin gelöscht; was anderswo darin geändert wurde, kommt beim Wiederherstellen
   mit. Hat ein Gerät wiederhergestellt, was ein anderes gleichzeitig gelöscht hat, ist es da.
7. „Endgültig löschen“ setzt nur `purgedAt` am Termin. Zeilen und Änderungen bleiben unverändert und sind ohne lebenden Termin nicht
   erreichbar: Wären sie Grabsteine, käme ein anderswo wiederhergestelltes oder beendetes Training leer zurück. Ein endgültig gelöschter
   Plan, der noch Beendetes hält, steht wieder im Papierkorb.
8. **Endgültig gelöscht ist ein Termin nur, wenn das löschende Gerät den Termin selbst so kannte.** Ging er anderswo weiter (Uhr, Dauer,
   Datum, Zustand), liegt er mit allen Werten im Papierkorb (`purgedAt: null`). Ein einzelner Satz oder eine Notiz, die anderswo ohne
   Verbindung geändert wurde, hält ihn nicht: Wer ein Training endgültig löscht, will es los sein.

Das Ergebnis hängt nicht davon ab, wer zuerst ankommt und wer zusammenführt: Es ist überall derselbe Datensatz mit einer Version, die
1 ms neuer ist als beide, und die Änderungen haben dieselben Kennungen. Ihr `updatedAt` ist der Zeitpunkt der unterlegenen Eingabe;
eine schon gelöschte oder zurückgenommene Änderung lebt deshalb nicht wieder auf. Gespeichert wird sie nur, wenn es ihre Kennung noch nicht gibt.

**Termin und Tagebucheintrag.** Zusammengeführt werden nur Termine, der Eintrag `te:…` folgt (`packages/shared/src/trainingEntry.ts`):

- **Der Termin hat recht, der Eintrag folgt.** Beendet, nicht gelöscht, im Tagebuch gewollt (`logged: true`) und mindestens 1 Minute:
  Der Eintrag lebt mit Dauer und Datum des Termins. Sonst ist er ein Grabstein.
- **Was jemand im Tagebuch tut, geht beim Schreiben in den Termin** (`writeEntry`, in der Transaktion von `writeRecord`): Dauer, Datum,
  gelöscht (`logged: false`) und zurückgeholt (`logged: true`) sind ein Schreibvorgang dieses Geräts am Termin, wie einer im
  Trainingsplan, mit Stempel. Verglichen wird mit dem Eintrag, wie er gespeichert ist. Deshalb gilt auch ein „Rückgängig“, wenn die
  erste Fassung schon auf dem Server liegt und die Antwort verloren ging: Es ist der spätere Schreibvorgang, der den ersten kannte.
- Gelöscht im Tagebuch bleibt der Eintrag, bis der Termin weitergeht und neu beendet wird oder jemand ihn im Tagebuch zurückholt. Geht
  der Eintrag nur mit seinem Termin, ändert das `logged` nicht.
- **Getippte kcal, Notiz, Intensität und der Rest** stehen nur am Eintrag und kommen aus der Fassung, in der eine Person sie zuletzt
  geändert hat (`fromPlan.details`, `fromPlan.at`), auch wenn eine andere Fassung die neuere ist. Eine Änderung gilt immer als später als
  die, auf der sie aufbaut, auch wenn deren Gerät eine vorgehende Uhr hatte. Gerechnete kcal folgen der Dauer.

Das Gerät trägt dafür Termine und Änderungen in jede Transaktion mit, die `exerciseEntries` schreibt (`UserDb.transaction`).

**Ältere App-Versionen** kennen keine Termine und ändern nur den Eintrag. `fromPlan` tragen sie unverändert mit: was der Termin beim
Schreiben sagte (Dauer, Datum, gelöscht), und `version`, das `updatedAt` dieser Fassung. Bei jedem Zusammentreffen (`push`, Pull, Sicherung,
Schreiben im Plan) holt `settleSession` das nach, für alle Fassungen, die aufeinandertreffen, auch die unterlegene:

- Weicht der Eintrag von `fromPlan` ab, war das eine Person. Es wird ein Schreibvorgang mit eigener Kennung (`_` und 7 Zeichen). Kannte
  sie den Wert des Termins, gilt ihrer; sonst der spätere, und der andere liegt als Änderung mit `lost` bereit. Ist der Termin wieder
  offen, liegt die Dauer ebenso bereit.
- Sagt der Eintrag genau dasselbe wie `fromPlan`, ist aber neuer als `version`, hat jemand eine Änderung zurückgenommen, die schon
  angekommen war. Das gilt nur gegen Werte, die selbst aus einem solchen Eintrag stammen, nie gegen eine Änderung im Plan.
- Nicht zu erkennen bleibt: eine zurückgenommene Notiz oder kcal, und die Rücknahme nur der letzten von mehreren Änderungen, solange das
  alte Gerät dazwischen nichts abgeholt hat. Dann bleibt der angekommene Wert stehen.

Nach einem Durchgang gibt es keine Abweichung mehr: Ein zweiter ändert nichts, deshalb schieben Geräte und Server nichts hin und her. Den
ersten Eintrag eines Termins schreibt nur ein Gerät, denn es kennt das Gewicht des Tages (`addMissingEntries` nach dem Pull, wenn die Dauer
erst beim Zusammenführen entstand). Einträge ohne `te:` berührt das nicht.

**Was abgeleitet wird, muss jedes Gerät lesen können.** Ein Datensatz, der sein Schema verletzt, verschwindet beim Pull, und die Geräte
kommen nicht zur Ruhe. Deshalb ist jede wachsende Liste dort begrenzt, wo sie geschrieben wird: `seen` durch `limitedSeen` (20 Geräte und
getrennt davon 10 Änderungen älterer App-Versionen, die also nie ein Gerät verdrängen), `log` durch `shortened` (über 180 Ereignisse geht
die Zeit der ersten Abschnitte in `baseMs`, die Uhr läuft mit derselben Dauer weiter), `marks` durch die festen Namen der Teile.
Darüber hinaus prüfen `mergeTraining`, `settleSession` und `writeEntry` ihr Ergebnis gegen das Schema. Passt es nicht, bleibt die gültige Fassung
unverändert und der Fehler steht im Protokoll (Server: `derived training data not stored`, Gerät: Konsole). Einer zu langen Änderung mit
`lost` fehlt nur `after`.

**Warum so**: Eine feinere Aufteilung (ein Datensatz je Satz) hilft nicht, denn auch zwei Fassungen desselben Satzes verlieren eine. Ob
etwas verloren geht oder nur ordentlich geändert wurde, sieht man einer Fassung ohne `seen` nicht an: Jede gewöhnliche zweite Änderung
sähe aus wie ein Konflikt.

**Gestempelt** wird nur in `writeRecord` (`apps/web/src/db/write.ts`), also bei jedem Schreiben am Gerät. Aufrufer geben `seen` und `marks`
unverändert oder als `null` mit. Die Gerätekennung `UserDb.device` liegt in `kv` (`sync.device`), entsteht beim ersten Öffnen und ist vor
der ersten Abfrage gelesen; zwei Tabs haben dieselbe. Sie steht nicht in der JSON-Sicherung. Lässt der Speicher sie nicht zu, gilt bis
zum nächsten Start eine zufällige, und die App öffnet trotzdem.

**Zusammengeführt** wird an denselben Stellen wie bei Gewicht und Aussehen:

- `push` auf dem Server: mit der gespeicherten Fassung, egal welche gewinnt, und zwei Fassungen in einer Anfrage miteinander. `applied`
  und `stale` sagen wie überall, ob die gesendete Version die neuere war. Die Änderungen werden nach allen Tabellen in derselben
  Transaktion geschrieben (`onConflictDoNothing`), ihr `updatedAt` höchstens die Serverzeit: Sonst wäre ein Grabstein an einer Änderung
  von einem Gerät mit vorgehender Uhr älter als sie.
- der Pull (`takeMerged`): auch wenn die Fassung des Geräts die neuere ist. Ist das Ergebnis nicht der Datensatz des Servers, geht es im
  selben Lauf hoch.
- `importRecord` (`takeMerged`): die Sicherung ist eine Fassung wie jede andere. Kennt das Gerät alles daraus, bleibt es, wie es ist.

**Grenzen**: Ohne `seen` gilt Last-Write-Wins (jeder Datensatz dieser App hat es; einer, der von außen kommt, braucht eigene Stempel). Zwei Geräte mit derselben Gerätekennung (eine kopierte Browser-Datenbank) erkennen einander
nicht. `trainingPlans` bleibt bei Last-Write-Wins: Ändern zwei Geräte offline denselben Plan, gilt der spätere ganz; Werte stehen darin
keine. Lehnt der Server einen Datensatz ab, gilt dasselbe wie überall (Liste in „Daten & Sync“).

## Einkaufslisten

Fünf Tabellen (Migrationen `0029` und `0031`, Dexie v10, Index v11): `shoppingLists` (`name`, `position`, `purgedAt`), `shoppingGroups` (`listId`,
`name`, `position`), `shoppingItems` (`listId`, `groupId`, `text`, `autoNamed`, `position`, seit Migration `0035` `origin`: für
welche Gerichte des Wochenplans, `null` = keine), `shoppingChecks` (`itemId`,
`doneAt`, `hiddenAt`, Id `sc:<itemId>`) und `shoppingPhotos` (`itemId`, `photoId`, `position`). `SYNC_SCHEMAS` führt sie in dieser
Reihenfolge, Eltern zuerst, wegen der JSON-Sicherung. Was eine Liste zeigt, entsteht beim Lesen (`buildShoppingList` in
`packages/shared/src/shopping.ts`, auch für den Server); geschrieben wird auf dem Gerät nur in
`apps/web/src/db/shopping.ts`, auf dem Server nur in `apps/api/src/shopping/service.ts`.

**Reihenfolge**: `position` ist eine Zahl zwischen den Nachbarn, Neues bekommt die letzte + 1024, bei Gleichstand
entscheidet die Id. Geschrieben wird nur das Bewegte. Ist zwischen zwei Nachbarn kein Platz mehr (weniger als 1e-6, auch
bei zwei gleichen Zahlen), bekommen alle Zeilen dieses Abschnitts neue Nummern.

**Abgehakt und ausgeblendet**: Ein Haken lässt den Eintrag an seinem Platz. `hiddenAt` am selben Datensatz sagt, dass er nach
„Erledigt“ gelegt wurde; es zählt nur, wenn es nicht vor `doneAt` liegt (`isPutAway`). So steht ein neuer Haken immer am
Platz, auch wenn eine ältere App das alte `hiddenAt` stehen ließ. Zurückholen und neu Abhaken setzen es auf `null`. Fehlt das
Feld (alte Datensätze, alte Sicherungen), gilt es als `null`.

**Gleichzeitige Änderungen** auf zwei Geräten:

| Fall                                                                 | Ergebnis                                                                                           |
| -------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| eines hakt ab, das andere ändert den Text oder ordnet                | beides bleibt: der Haken ist ein eigener Datensatz                                                 |
| beide haken denselben Eintrag ab oder zurück                         | ein Datensatz, der spätere gilt; Zurückholen setzt `doneAt: null` und ist kein Grabstein           |
| eines blendet Abgehaktes aus, das andere hakt Weiteres ab            | nur was das erste Gerät abgehakt kannte, liegt in „Erledigt“, das Weitere bleibt am Platz          |
| eines blendet einen Eintrag aus, das andere holt ihn zurück          | ein Datensatz, der spätere gilt                                                                    |
| eines ändert den Text, das andere verschiebt denselben               | der spätere Datensatz gilt ganz (bekannte Grenze)                                                  |
| eines löst eine Gruppe auf, das andere legt etwas hinein             | der Eintrag zeigt auf eine gelöschte Gruppe und steht ohne Gruppe                                  |
| beide ziehen dasselbe Foto auf verschiedene Einträge                 | der spätere Zug gilt, das Foto ist nie doppelt                                                     |
| beide legen die Gruppe der letzten Woche, die leer ist, wieder an    | eine Gruppe: beide nehmen dieselbe wieder (`emptiedGroup`)                                         |
| ein Foto kommt auf einen inzwischen gelöschten Eintrag               | mit ihm verborgen, kommt mit Rückgängig                                                            |
| ein Eintrag kommt in eine inzwischen gelöschte Liste                 | verborgen, kommt mit dem Wiederherstellen der Liste                                                |
| eines löscht eine Liste endgültig, das andere holt sie später zurück | die Liste lebt, aber leer: ihr Inhalt wurde mit dem endgültigen Löschen gelöscht (bekannte Grenze) |

**Löschen**: Ein Eintrag nimmt seine Foto-Datensätze mit, sein Haken bleibt liegen. Eine Liste bekommt nur selbst einen
Grabstein; ihr Inhalt lebt weiter und kommt aus dem Papierkorb mit ihr zurück. Erst `purgeRecords` löscht Gruppen, Einträge
und Fotos der Liste, in derselben Transaktion. Der Eintrag „Fotos“ (`autoNamed`, aus Fotos ohne Text entstanden) wird ohne
lebendes Foto nur nicht gezeigt, ohne Grabstein: ein spät ankommendes Foto bringt ihn zurück.

**Gelöschte Einträge** bleiben wie jeder Grabstein für immer auf dem Gerät und werden mit den Monaten viel mehr als die
lebenden. Damit eine Liste sie nicht bei jeder Änderung liest, trägt jeder gespeicherte Eintrag auf dem Gerät die Marke
`gone` (0 oder 1, `db/dexie.ts`): gesetzt bei jedem Schreiben, egal von wem, und beim Lesen entfernt, sie erreicht also weder
Server noch Sicherung. Eine fehlende Marke bedeutet nichts: Läuft zwischendurch eine App vor Dexie v11, schreibt sie Einträge
ohne Marke; solange es einen gibt, liest `livingItems` alle, und nach dem nächsten Sync ist er markiert (`markOldEntries`).

**Ältere App-Versionen** überspringen die Tabellen („App-Update nötig“) und holen sie nach dem Update nach. Nur auf dem
Gerät liegt, was im Feld einer Liste wartet: `kv` `shoppingDraft:<listId>` (Text; `isNew`, solange die Liste noch keinen
Datensatz hat), `shoppingDraftChange:<listId>` (eine angefangene Änderung und der Text, mit dem sie begann) und `shoppingDraftPhotos:<listId>` (Bytes, `apps/web/src/db/draftPhotos.ts`),
dazu `shoppingUndo` (Löschungen des letzten Tages mit der Version jedes Grabsteins, `apps/web/src/db/shoppingUndo.ts`).

**Zurück auf ein Image davor**: Die Datenbanken bleiben nutzbar (nur neue Tabellen). Zwei Grenzen: Ein Gerät, in dessen
Outbox noch Änderungen an Einkaufslisten warten, synchronisiert mit der alten App gar nicht, bis wieder ein neues Image läuft
(nichts geht verloren). Und die alte Hauswartung kennt `shopping_photos` nicht: sie löscht Einkaufsfotos, die älter als
30 Tage sind, schon beim Start.

## Ablauf

```
Gerät                                     Server
─────                                     ──────
saveRecord(): put + Outbox-Eintrag
  (eine Dexie-Transaktion)

push:  POST /api/sync/push  ───────────►  validieren (Zod), pro Nutzer Advisory-Lock,
       ≤ 500 Datensätze                   LWW gegen gespeicherte Version,
                                          Gewinner upserten mit change_seq = nextval()
       ◄─────── { applied, stale, rejected }
Outbox-Einträge löschen, deren Datensatz
sich während des Requests nicht geändert hat

pull:  GET /api/sync/pull?since=<cursor> ► Änderungen mit change_seq > cursor
       ◄─────── { changes, cursor, hasMore }  (über alle Tabellen, nach Sequenz sortiert)
LWW anwenden, Cursor speichern, bis hasMore = false
```

- **Konfliktregel** (`incomingWins` in `packages/shared/src/sync.ts`, identisch auf Server und Gerät):
  neueres `updatedAt` gewinnt; bei Gleichstand entscheidet ein stabiler Inhalts-Fingerabdruck, damit
  alle Geräte dasselbe Ergebnis wählen.
- **Cursor statt Gerätezeit:** Der Pull-Cursor ist die serverseitige Sequenz; falsch gehende Uhren auf
  Geräten können keine Änderungen „verstecken“.
- **Keine verlorenen Sequenzen:** Ein Advisory-Lock pro Nutzer serialisiert Pushes, so werden
  Sequenzwerte in Commit-Reihenfolge sichtbar; ein Pull kann keine später committete, kleinere
  Sequenz überspringen. Der Pull liest alle Tabellen in **einer** Repeatable-Read-Transaktion
  (ein Snapshot): ein Push, der zwischen zwei Tabellen-Abfragen committet, kann so nicht nur mit
  seiner höheren Sequenz sichtbar werden.
- **Uhrzeit des Geräts:** Der Server lehnt `updatedAt` mehr als 5 Minuten in der Zukunft als
  `clock_ahead` ab (sonst gewänne eine falsch gehende Uhr jeden Konflikt). Das Gerät misst aus
  `serverTime` in jeder Push- und Pull-Antwort seinen Versatz (`UserDb.clockOffset`, `kv`
  `sync.clockOffset`), stempelt neue Versionen mit `Date.now() + Versatz` und versieht abgelehnte
  Datensätze mit der Serverzeit, bevor es sie erneut sendet. Unter „Daten & Sync“ steht ein Hinweis
  ab einer Minute Abweichung.
- **Unbekannte Tabellen und Formen:** Änderungen, die eine ältere App-Version nicht kennt (neue
  Tabelle, Datensatz fällt durch das Schema), überspringt der Pull; der Cursor rückt trotzdem vor,
  der Sync-Status zeigt „App-Update nötig“. Der Merker liegt mit der App-Version in `kv`
  (`sync.needsUpdate`) und überlebt einen Neustart. Startet eine andere App-Version (Update), beginnt
  der nächste Pull bei Cursor 0 und holt das Übersprungene nach; passt dabei alles, verschwindet der
  Merker. „Alles neu vom Server laden“ macht dasselbe von Hand.
- **Paging:** Jede Tabelle liefert ihre ersten `limit + 1` Zeilen; nach dem Zusammenführen sind die
  ersten `limit` Änderungen garantiert vollständig.
- **Abgelehnte Datensätze:** Das Gerät prüft beim Schreiben dasselbe wie der Server (Zod-Schema und
  feste ID der Tagesdatensätze, `requiredId`), eine Ablehnung bleibt so die Ausnahme (z. B. ein Datensatz
  einer älteren App-Version). Lehnt der Server einen Datensatz ab, löscht das Gerät ihn **hart** (kein
  Grabstein, der würde wieder gesendet; sonst zählte er nur auf diesem Gerät, etwa eine zweite
  Schritte-Zeile), legt eine Momentaufnahme in die Liste `kv` `sync.rejected` (die letzten 50: Tabelle,
  ID, Grund, Datensatz) und zieht danach einmal alles ab Cursor 0, damit die gültige Serverversion eines
  kaputt bearbeiteten Datensatzes zurückkommt. Die Wolke zeigt „N Datensätze vom Server abgelehnt“ mit
  Warnsymbol, bis die Liste unter „Daten & Sync“ geleert wird; der Server protokolliert Ablehnungen als
  `warn`. Schritte zählen je Tag nur unter `s:<Datum>` (`stepsEntryOf`, `isStraySteps`).
- **Epoche (Server-Restore):** Jede Pull-Antwort nennt die Epoche der Server-Datenbank (`epoch`, eine
  zufällige ID in `app_meta`, Schlüssel `sync_epoch`, beim ersten Pull angelegt). Wird die Datenbank auf ein
  Backup zurückgesetzt, fehlt dort, was die Geräte danach geschrieben haben, und `sync_seq` steht wieder
  tiefer als die Cursor der Geräte. Liegt der Cursor eines Pulls über dem höchsten je vergebenen Wert von
  `sync_seq` (global über alle Konten), rotiert der Server die Epoche selbst (nur wenn sie noch die gelesene
  ist, so bleibt es bei einer Rotation je Restore) und antwortet `{ changes: [], cursor: 0, reset: true }`.
  Ist das Backup so jung, dass kein Cursor darüber liegt, wird die Epoche von Hand rotiert (README,
  „Restore“). Das Gerät merkt sich die Epoche (`kv` `sync.epoch`); bei `reset` oder einer anderen Epoche
  legt es in **einer** Transaktion alle eigenen Datensätze (Grabsteine eingeschlossen) in die Outbox,
  setzt hochgeladene Fotos auf „wartend“ (endgültig abgelehnte bleiben abgelehnt), vergisst den Cursor und
  speichert die neue Epoche. Danach läuft der Sync weiter: erst alles hoch (LWW entscheidet, gleiche
  Versionen sind „stale“), dann ein Pull ab 0. Ohne Dialog; die App schreibt einen Eintrag ins
  Fehlerprotokoll (`onReset` in `app/session.tsx`). Kosten: ein voller Upload je Gerät und Konto, auch
  wenn ein kaputter Client mit einem absurden Cursor die Rotation auslöst.
- **Veraltete Datensätze** (Server hat Neueres) verlassen die Outbox und kommen mit dem nächsten Pull.

## Auslöser

App-Start, App wird sichtbar **oder unsichtbar** (iOS: beim Wegwischen wird sofort hochgeladen),
`online`-Event, 0,8 s nach lokalen Änderungen, alle 5 Minuten im Vordergrund und manuell; dazu beim Öffnen einer Einkaufsliste und danach höchstens einmal in der Minute, solange sie sichtbar ist (`refresh`). iOS kennt
kein Background Sync, deshalb gibt es keinen Service-Worker-Sync.

Eine lokale Änderung erkennt die `SyncEngine` daran, dass die Outbox wächst. Was während eines Laufs geschrieben
wird, zeigt die Anzahl nicht immer (derselbe Datensatz noch einmal, während er unterwegs ist, oder so viele neue
wie der Push gerade entfernt). Deshalb sieht sie nach jedem Lauf, dessen Push durchging, noch einmal nach
(`sendRest`): Ein Push lässt keine Zeile liegen, die er gesendet hat (übernommen, veraltet und abgelehnt verlassen
die Outbox), was noch da liegt, ist also neu, und 0,8 s später folgt ein weiterer Lauf. Dasselbe gilt für wartende
Fotos und Fortschrittsbilder, die der Lauf noch nicht versucht hat. Ein fehlgeschlagener Push und ein
fehlgeschlagener Foto-Upload planen nichts: beide warten auf den nächsten Auslöser, sonst liefen sie im Kreis.

**Zeitgrenze** (`sync/timeLimit.ts`): Eine Anfrage, bei der sich 30 Sekunden nichts bewegt, wird aufgegeben, der Status ist
dann „offline“ und der nächste Auslöser versucht es neu. Gezählt wird ab dem letzten Lebenszeichen: Eine Antwort, die langsam,
aber stetig kommt, darf länger dauern, und ein Upload bekommt zusätzlich Zeit für seine Größe. Wiederholen ist gefahrlos
(Last-Write-Wins, Fotos unter fester Id).

**Aufräumen nach einem Lauf** darf keine Bilder lesen, sonst kostet jede kleine Änderung den ganzen Fotobestand: Bilder tragen ihre
Bytes im Datensatz, jedes `toArray()` und jeder Filter auf `photos` oder `progressMedia` lädt sie mit. Deshalb über Schlüssel
arbeiten (`primaryKeys`, `uniqueKeysOf`; `apps/web/test/sync-pictures.test.ts` misst es). Was mehr lesen muss, läuft höchstens einmal
am Tag (`pruneDaily`, `kv` `sync.prunedAt`): `pruneLocalPhotos` und `dropSentFulls`.

## Fotos

Meal-Fotos laufen nicht über den Datensatz-Sync, sondern über `PUT/GET /api/photos/:id` (Tabelle
`photos`, nur für den Besitzer). Ein Meal und ein gespeichertes Training verweisen per `photoId` darauf,
Tagebuch-Gruppen und Trainingspakete per `photoIds`; eine Gruppe teilt die Id mit dem Meal, ein Paket mit dem Training, aus dem es eingetragen wurde. Ein Foto
bleibt, solange ein Meal, ein gespeichertes Training, ein Tagebucheintrag oder ein Trainingseintrag (Grabsteine eingeschlossen) es nennt:
die Hauswartung des Servers (`cleanupPhotos`) und das Gerät (`pruneLocalPhotos`) löschen nur ungenannte, so behalten Gruppe und Paket ihr Foto, wenn das Meal oder Training ein anderes bekommt oder gelöscht wird.
Bei Einkaufslisten zählt ein Foto, solange sein Datensatz in `shoppingPhotos` lebt (auch wenn sein Eintrag oder seine Liste
gelöscht ist), und noch 30 Tage nach dessen Löschung; beide Aufräumer rechnen gleich.
Fotos sind unveränderlich (ein
neues Foto bekommt eine neue ID), deshalb gibt es keine Konflikte und der Abruf ist dauerhaft cachebar.
Auf dem Gerät liegen sie in der Dexie-Tabelle `photos` (`uploaded` 0 wartend / 1 hochgeladen / 2 vom
Server endgültig abgelehnt, Bild als `bytes`/`type`, ältere Datensätze noch als `blob`); die `SyncEngine`
lädt offene Fotos **vor** dem Push hoch, damit ein Meal nie vor seinem Foto auf einem anderen Gerät
ankommt. Schlägt ein Upload fehl (Netz, 5xx, 429), werden die übrigen Fotos trotzdem versucht und die
Datensätze trotzdem gepusht; der Fehler erscheint danach im Sync-Status und der Upload wird beim nächsten
Lauf wiederholt. Nur ein Foto, das in die Zeitgrenze läuft, beendet die Uploads dieses Laufs (die Datensätze warten
dahinter); beim nächsten Lauf kommt es nach den anderen dran, damit keines dauerhaft im Weg steht. Andere Geräte laden ein Foto beim ersten Anzeigen und behalten es lokal.

## Fortschrittsfotos

Der Datensatz `progressPhotos` (Aufnahmezeit `takenAt` als Ortszeit `yyyy-MM-ddTHH:mm`, App-Tag `date`, Quelle
`takenAtSource` exif/file/manual, `pose`, `mediaId`, `thumbId`, Maße und Größe, `purgedAt`) synchronisiert wie
jeder andere (LWW, Grabstein, Papierkorb). Die Posen, die angeboten werden, stehen in `settings.poses` (`null` =
die Standardliste); ein Foto behält seine Pose, auch wenn sie aus der Liste verschwindet.

Die Bilder (großes Bild bis 2 560 px und Vorschaubild 640 px, beide JPEG) laufen wie die Meal-Fotos neben dem
Datensatz-Sync: `PUT/HEAD/GET /api/progress-media/:id` (Tabelle `progress_media`, nur für den Besitzer,
unveränderlich, idempotent, Quota `MEDIA_QUOTA_MB` mit 413 `media_quota`). Auf dem Gerät liegen sie in der
Dexie-Tabelle `progressMedia` (`uploaded` 0 wartend / 1 hochgeladen / 2 endgültig abgelehnt, `photoId`). Die
`SyncEngine` lädt nach den Meal-Fotos und **vor** dem Push hoch, je Foto erst das Vorschaubild, dann das große
Bild; ein 401 bricht ab, ein 413/415/400 lehnt endgültig ab. „Gesichert“ heißt: beide Bilder hochgeladen und
der Datensatz nicht mehr in der Outbox. Das Gerät behält das große Bild noch 14 Tage nach dem Hochladen
(`dropSentFulls`), danach nur das Vorschaubild; andere Geräte holen das Vorschaubild einmal und zeigen das
große Bild direkt vom Server (Cache des Browsers). `GET /api/progress-media/archive.zip` liefert alle lebenden
Fotos als ZIP (Ordner je Monat, Dateinamen wie beim einzelnen Herunterladen).

**Epoche**: bei einem Restore setzt das Gerät nur Bilder mit lokalen Bytes auf „wartend“ zurück. Große Bilder,
die das Handy nach 14 Tagen schon gelöscht hat, kommen nur so weit zurück, wie der Snapshot sie enthält.
Die Hauswartung löscht Bilder, die 30 Tage nach dem Hochladen kein Foto mit `purgedAt = null` nennt.

## Was nicht synchronisiert

- Abonnements der täglichen Erinnerung (Web Push, Tabelle `push_subscriptions`): je Gerät ein Endpunkt mit
  Uhrzeit und Zeitzone, nur auf dem Server (`apps/api/src/push.ts`); der Server sendet jede Minute, was fällig
  ist, und nur an Konten ohne Eintrag am lokalen Tag

- BLS-Katalog (kommt als statische Datei mit der App, ist für alle gleich)
- Zwischenspeicher von Open-Food-Facts-Produkten (`foodCache`): „Kürzlich“/„Häufig“ werden aus dem
  Tagebuch abgeleitet und sind deshalb trotzdem auf allen Geräten gleich
- Warteschlange der KI-Fotoanalyse (Fotos in `aiPhotos`, mehrere je Analyse, bleiben auf dem Gerät, bis
  die Analyse eingetragen ist; erst dann kommen sie nach `photos`)

## Tests

- `packages/shared/test/sync.test.ts`: LWW-Regel, Gleichstand, Grabsteine
- `packages/shared/test/training-bounds.test.ts`: nach jeder Folge von Änderungen passt jeder Datensatz zu seinem Schema
- `packages/shared/test/training-merge.test.ts`: zwei und drei Geräte am selben Termin, jede Regel und zufällige Reihenfolgen;
  `training-plan.test.ts` und `training-clock.test.ts`: die Fachregeln des Trainingsplans und der Tagebucheintrag
- `apps/web/test/training-stamps.test.ts`: Gerätekennung, Stempel und Rückgängig auf einem Gerät
- `packages/shared/test/weight-history.test.ts`: frühere Werte eines Gewichts, jede Regel
- `apps/api/test/sync.test.ts`: Server: Round-Trip aller Tabellen, Nutzer-Isolation, LWW, Paging über
  Tabellen, ungültige Datensätze, deterministische IDs, Epoche und `reset`
- `apps/api/test/device-sync.test.ts`: **Ende-zu-Ende**: zwei Dexie-„Geräte“ mit der echten
  `SyncEngine` gegen die echte API und PostgreSQL (Konflikte, Löschungen, Offline-Phase, 401, abgelehnte Datensätze,
  App-Update nach übersprungenen Änderungen, JSON-Wiederherstellung gegen neuere Serverdaten, Neu-Hochladen nach einem Server-Restore,
  zwei Geräte übernehmen das Foto einer alten Gruppe und eines alten Pakets, geleerte Listen kommen auf beiden zurück,
  jede Zeile der Tabelle „Gleichzeitige Änderungen“ der Einkaufslisten, zwei Geräte übernehmen dasselbe geplante Gericht, zwei Geräte ändern das Gewicht eines Tages, das Aussehen auf zwei Geräten,
  Trainings auf zwei und drei Geräten mit abgebrochenen Läufen, Sicherungen und zufälligen Reihenfolgen). Der Zufallstest mit
  Trainingsplan, Tagebuch, verstellten Uhren und einem alten Handy führt Buch, wer was eingegeben hat und was er dabei kannte: Was
  niemand überschrieben hat, muss am Ende gelten oder als Änderung bereitliegen. Mehr Runden: `RANDOM_PLAN_RUNS=500`
- `packages/shared/test/look.test.ts`, `apps/web/test/look-sync.test.tsx`, `apps/web/e2e/desktop-look-sync.spec.ts`: das
  Aussehen auf mehreren Geräten
- `apps/web/test/plan.test.ts`: der Wochenplan auf einem Gerät
- `apps/api/test/shopping-migration.test.ts` und `apps/web/test/shopping.test.ts`: die Umstellung auf die Einkaufslisten und den Wochenplan
  (PostgreSQL und Dexie) auf einem Stand mit Daten der Version davor
- `apps/web/test/sync-engine.test.ts`: wann die `SyncEngine` von selbst hochlädt (Änderungen während eines Laufs,
  abgelehnte Datensätze, Serverfehler, zwei Tabs), gegen einen nachgebauten Server
- `apps/web/e2e/smoke.spec.ts`: Browser: Offline-Neuladen über den Service Worker, Offline-Eintrag,
  Sync, zweites Gerät
