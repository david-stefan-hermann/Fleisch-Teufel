# Einheitliches Verhalten (Entwurf zum Entscheiden)

Die Tabellen zeigen, wie sich die schreibenden Seiten heute verhalten; alles ist im Code gelesen (Stand b59a893 plus laufende Änderungen), nicht in der App ausprobiert. Unter jeder Art steht eine vorgeschlagene Regel, Abweichungen davon sind **fett**. Bitte unten unter "Zum Entscheiden" ankreuzen.

Spalten: **Entwurf** = Getipptes übersteht Verlassen und Neuladen. **Frage** = "Änderungen verwerfen?" beim Verlassen. **Rückgängig** = nach Speichern, Ändern, Löschen. **Konflikt** = Hinweis, wenn der Eintrag auf einem anderen Gerät geändert wurde. Alle geprüften Speicherknöpfe sind gegen Doppeltippen gesichert, deshalb fehlt dafür eine Spalte. Pfade gelten ab `apps/web/src/`.

## Einzeleintrag

**Regel:** kein Entwurf; Frage bei geändertem Eintrag (nicht beim neuen Eintragen); Rückgängig immer; Konflikt: ein unberührtes Formular zeigt den neuen Stand, ein geändertes meldet ihn.

| Seite                               | Entwurf                                     | Frage                         | Rückgängig                         | Konflikt |
| ----------------------------------- | ------------------------------------------- | ----------------------------- | ---------------------------------- | -------- |
| Lebensmittel-Eintrag                | teilweise (nur auf dem Weg zu "Bearbeiten") | ja                            | ja                                 | **nein** |
| Sport-Eintrag                       | nein                                        | ja                            | ja                                 | **nein** |
| "Schnell schätzen"-Eintrag ändern   | nein                                        | ja                            | ja                                 | **nein** |
| Neu unter "Eingeben" (Seite Foto)   | nein                                        | **nein**                      | ja                                 | entfällt |
| Schritte                            | nein                                        | ja                            | ja                                 | **nein** |
| Gewichts-Dialog (Handy und Desktop) | nein                                        | nein (Dialog mit "Abbrechen") | **teilweise** (neues Gewicht ohne) | **nein** |

Quellen:

- Konflikt Lebensmittel, Sport, Schnelleintrag, Schritte (Startwerte bleiben stehen): `features/foods/FoodLogPage.tsx:274`, `features/exercise/SportPage.tsx:167`, `features/foods/QuickAddPage.tsx:55`, `features/steps/StepsPage.tsx:54`
- Konflikt Gewicht: `features/progress/WeightDialog.tsx:58`
- Frage bei "Eingeben" (nur Seitenzustand, kein Wächter): `features/ai/usePhotoFlow.ts:64`
- Rückgängig Gewicht: `features/progress/WeightDialog.tsx:82`
- Entwurf Lebensmittel: `features/foods/foodLogDraft.ts:22`

## Gruppe im Tagebuch

**Regel:** Entwurf, Frage, Rückgängig und Konflikt immer.

| Seite           | Entwurf | Frage | Rückgängig | Konflikt |
| --------------- | ------- | ----- | ---------- | -------- |
| Essens-Gruppe   | ja      | ja    | ja         | ja       |
| Trainings-Paket | ja      | ja    | ja         | ja       |

Keine Abweichung in diesen vier Punkten. Beide Fragen nennen nach dem Umbenennen den alten Namen (siehe "Versehen").

## Editor

**Regel:** Entwurf, Frage, Konflikt immer; Rückgängig nach Ändern und Löschen; etwas Neues meldet nur "gespeichert".

| Seite                                        | Entwurf                               | Frage                    | Rückgängig                                                             | Konflikt                                 |
| -------------------------------------------- | ------------------------------------- | ------------------------ | ---------------------------------------------------------------------- | ---------------------------------------- |
| Meal, Training, eigenes Lebensmittel         | ja                                    | ja                       | ja                                                                     | ja                                       |
| "Meal eintragen", "Training eintragen"       | ja                                    | ja                       | ja                                                                     | ja                                       |
| Meal "Hinzufügen" (in Meal, Gruppe, Analyse) | nein                                  | **nein**                 | nein (geht in einen Entwurf)                                           | ja                                       |
| Prüfung einer KI-Analyse                     | ja                                    | entfällt (bleibt liegen) | ja                                                                     | nicht geprüft                            |
| Eigene Sportart (Dialog)                     | **nein**                              | **nein**                 | ja                                                                     | **nein** (schreibt nur geänderte Felder) |
| Portion, Kreatin-Phase (Dialoge)             | **nein**                              | **nein**                 | teilweise (Löschen ja; Speichern nur, wenn Kreatin eine Phase ersetzt) | **nein**                                 |
| Trainingsplan, Dialog "Übung" (Desktop)      | speichert sofort                      | entfällt                 | teilweise (ein Toast erst beim Schließen)                              | **nein**                                 |
| Trainingsplan, Zellen (Desktop)              | speichert beim Verlassen              | entfällt                 | teilweise (frühere Tage ja, heutige Sätze nein)                        | nicht geprüft                            |
| Meals und Lebensmittel am Desktop            | ja (Handy-Editor, auch nach Neuladen) | ja                       | ja                                                                     | ja                                       |

Quellen:

- "Hinzufügen" ohne Frage: `features/meals/MealAddView.tsx:78` (kein Wächter), Konflikt dort: `:156`
- Sportart: `features/exercise/TrainingFields.tsx:135`
- Kreatin: `features/more/CreatinePage.tsx:132`; Portion: `features/foods/PortionDialog.tsx:51`
- Übung: `features/desktop/trainingPlan/ExerciseEditor.tsx:56` und `:86`
- Heutige Sätze: `features/desktop/trainingPlan/useSetWrites.ts:38`
- Desktop-Editor: `features/desktop/shared/useSideEditor.tsx:75`

## Liste

**Regel:** wirkt sofort, keine Frage; Löschen, Verschieben und Ändern mit Rückgängig; keine Konflikt-Meldung; Getipptes in einem Dauerfeld bleibt liegen.

| Seite                                                         | Entwurf                                     | Rückgängig                               |
| ------------------------------------------------------------- | ------------------------------------------- | ---------------------------------------- |
| Tagebuch (Löschen, Verschieben, Uhrzeit, Name, Bolus)         | entfällt                                    | ja                                       |
| Tagebuch, Notiz                                               | ja (speichert beim Tippen)                  | teilweise (nur wenn geleert, so gewollt) |
| Einkaufslisten                                                | ja (auf der Übersicht nicht für Umbenennen) | ja, im ⋯ statt als Toast (so gewollt)    |
| Meals, Trainings, Eigene (Handy und Desktop), Gewichte, Fotos | entfällt                                    | ja                                       |
| Wochenplan (Desktop)                                          | entfällt                                    | ja                                       |
| Tagebuch-Tabelle (Desktop), Menge                             | Neuladen nicht geprüft                      | ja                                       |
| Hochgeladene Assistent-Figuren                                | entfällt                                    | **nein** (Rückfrage statt Rückgängig)    |

Quellen:

- Notiz: `features/diary/NoteCard.tsx:195`, `docs/features/diary.md:318`
- Einkaufslisten: `features/shopping/useEntryField.ts:68`, `features/shopping/ShoppingListsPage.tsx:45`, `docs/features/shopping.md:36`
- Neu gespeichert am Desktop: `lib/notifyChanged.ts` (`notifyNewSaved`); die Sport-Seite zeigt beim Speichern "Gespeichert als …" im Formular statt eines Toasts (er läge über "Eintragen"), dort bleibt es so
- Figuren: `features/assistant/skins/UploadedSkins.tsx:118`

## Einstellung

**Regel:** mit "Speichern": Frage, Rückgängig, unberührte Felder folgen anderen Geräten. Sofort wirkend: Rückgängig (außer Aussehen).

| Seite                                                      | Frage                        | Rückgängig              | Konflikt                                                |
| ---------------------------------------------------------- | ---------------------------- | ----------------------- | ------------------------------------------------------- |
| "Ziele"                                                    | ja                           | ja                      | teilweise (unberührtes folgt, sonst gewinnt das eigene) |
| "Profil"                                                   | ja                           | ja                      | ja                                                      |
| Einrichtung ("Ziele neu berechnen")                        | **nein** (auch kein Entwurf) | ja                      | nicht geprüft                                           |
| "Tagesbeginn", "Erinnerung", "Mahlzeiten-Namen"            | entfällt                     | ja                      | entfällt                                                |
| "Mehr": Training und Schritte anrechnen                    | entfällt                     | ja                      | entfällt                                                |
| Schritte: "Eintragen ab"                                   | entfällt                     | ja                      | entfällt                                                |
| Aussehen                                                   | entfällt                     | nein (so vorgeschlagen) | entfällt                                                |
| Desktop: Karten auf "Einstellungen" und "Bedarf und Ziele" | entfällt                     | ja                      | entfällt                                                |

Quellen:

- "Ziele": `features/goals/GoalsPage.tsx:139`
- "Profil": `features/more/ProfilePage.tsx:43`
- Einrichtung: `features/goals/OnboardingPage.tsx:87` (kein Wächter)
- "Mehr" und "Eintragen ab": `hooks/useSaveSetting.ts`, `features/steps/StepsSettingsPage.tsx`
- Desktop: `features/desktop/shared/useSaveSetting.ts:17`, `features/desktop/goals/BodyCard.tsx:43`

## Entschieden (2027-01-02)

**V1. Ein offener Eintrag wurde auf dem anderen Gerät geändert.** Heute merkst du nichts: Die Seite zeigt die alten Werte, und wenn du speicherst, sind die neuen weg. Betrifft Lebensmittel, Sport, Schnelleintrag, Schritte, Gewicht.

- [x] Unberührt: neuen Stand zeigen. Geändert: Hinweis wie bei Gruppen. (Empfehlung) mittel
- [ ] Nur den neuen Stand zeigen, solange nichts geändert ist. klein
- [ ] So lassen.

**V2. Neues Gewicht hat kein "Rückgängig".** Essen und Training haben es nach jedem Eintragen. Beim Gewicht nur, wenn ein Wert ersetzt wird (`docs/features/weight-and-energy.md:58`).

- [x] Auch beim neuen Gewicht. (Empfehlung) klein
- [ ] So lassen.

**V3. Getipptes unter "Eingeben" geht beim Zurück ohne Frage verloren.**

- [ ] Wie im Meal fragen, sobald etwas getippt ist. (Empfehlung) klein
- [x] Stattdessen als Entwurf behalten. mittel
- [ ] So lassen.

**V4. Die Frage beim neu Eintragen.** "Meal eintragen" und "Training eintragen" fragen nach Änderungen, ein neues Lebensmittel oder eine Sportart nicht. Gewollt (`docs/features/navigation.md:72`): Dort ist nur eine Menge eingestellt.

- [x] So lassen. (Empfehlung)
- [ ] Auch bei Lebensmittel und Sport fragen. klein

**V5. Neuladen oder App-Ende.** Gruppen und Editoren sind danach noch da, Änderungen an einem einzelnen Eintrag nicht.

- [x] So lassen, dort ist wenig zu tippen. (Empfehlung)
- [ ] Auch Einzeleinträge als Entwurf behalten. mittel

**V6. Schalter ohne "Rückgängig".** Am Handy wirken "Training aufs Ziel anrechnen" und "Schritte aufs Ziel anrechnen" ohne Toast, am Desktop mit. "Eintragen ab" sagt nur "Gespeichert".

- [x] Alle drei mit "Rückgängig", Aussehen weiter ohne. (Empfehlung) klein, umgesetzt
- [ ] So lassen.

**V7. Meal aktualisieren bei stark geänderter Menge.** In der Gruppe fragt die App nach, in der Prüfung einer KI-Analyse nicht (`features/diary/DiaryGroupPage.tsx:255`, `features/ai/ReviewStep.tsx:352`).

- [x] Auch in der Prüfung fragen. (Empfehlung) klein, umgesetzt
- [ ] So lassen.

**V8. Neues Meal gespeichert.** Aus den Listen am Desktop gibt es "Rückgängig", am Handy und im Wochenplan nicht. Am Handy ist das gewollt (`docs/features/meals-and-foods.md:93`).

- [x] Desktop überall mit "Rückgängig" (auch Wochenplan), Handy so lassen. (Empfehlung) klein, umgesetzt (außer Sport-Seite)
- [ ] Nirgends "Rückgängig" für Neues. klein
- [ ] Überall "Rückgängig" für Neues. mittel

**V9. Kleine Dialoge schließen ohne Frage.** Sportart, Portion, Kreatin-Phase und Gewicht verwerfen beim "Abbrechen" oder Tippen daneben.

- [x] So lassen, kurze Dialoge fragen nicht. (Empfehlung)
- [ ] Bei Sportart und Kreatin-Phase fragen. mittel

**V10. "+" in "Häufig" und "Kürzlich".** Lebensmittel haben es, Trainings nicht. Gewollt (`docs/features/trainings.md:113`): ein Training braucht zwei Tipps.

- [x] So lassen. (Empfehlung)
- [ ] "+" auch bei Trainings. mittel

**V11. "Ziele" während einer Änderung auf dem anderen Gerät.** Hast du schon etwas geändert, gewinnt beim Speichern deins, ohne Hinweis.

- [x] So lassen, selten. (Empfehlung)
- [ ] Hinweis wie bei den Editoren. mittel

## Versehen (ohne Entscheidung zu beheben, beide behoben)

1. Nach dem Umbenennen einer Gruppe nennt "Änderungen verwerfen?" den alten Namen: `features/diary/DiaryGroupPage.tsx:554` (`name={data.name}` statt `name`), ebenso beim Trainings-Paket `features/diary/DiaryTrainingPage.tsx:445` (`title` statt `name`).
2. "Profil" übernimmt Änderungen eines anderen Geräts nicht: Das unberührte Formular zeigt die alten Werte, "Speichern" wird aktiv und würde die neuen überschreiben. `features/more/ProfilePage.tsx:34` und `:43`; Abhilfe wie in "Ziele" mit `useFollowStored`.

## Nächster Schritt

Die entschiedene Tabelle wird zu einem Test `apps/web/test/behaviour-twin.test.tsx`: eine Liste mit einer Zeile je Seite (Route, Anlegen des Datensatzes, eine Änderung, die vier Sollwerte), darüber `describe.each`. Vorbild ist `entry-discard-twin.test.tsx` mit echtem Router, Browser-Verlauf und eigener Dexie-Datenbank; geprüft wird: ändern und zurück (Frage), Seite neu aufbauen (Entwurf), speichern und löschen (Aufruf von `notify.undo`), Datensatz über `patchRecord` ändern (Hinweis). Die vorhandenen Tests `editor-draft-twin`, `edit-undo-twin` und `logged-undo-twin` zeigen die Muster; Seiten ohne Zeile soll der Test über die Routenliste melden (wie `route-list.test.ts`).
