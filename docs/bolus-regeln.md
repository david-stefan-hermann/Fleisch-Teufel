# Bolus-Regeln

|                |                                                                           |
| -------------- | ------------------------------------------------------------------------- |
| Version        | 8                                                                         |
| Gilt ab        | 2026-12-28                                                                |
| Im Code        | Version 8, seit 2026-12-28                                                |
| Dokument vom   | 2026-12-28                                                                |
| Abgeleitet aus | Google Sheet „Pumpenprofil t:slim“, Reiter „Bolus-Regeln v7“ mit Block v8 |

Was die App zum Mahlzeitenbolus rät: wie viele Minuten vor dem Essen („Vorlauf“) und wie aufgeteilt. **Sie berechnet nie eine
Insulinmenge.** Es sind feste allgemeine Regeln, kein medizinischer Rat. Wie die Oberfläche sie zeigt, steht in
[`features/bolus.md`](features/bolus.md). Wie eine Regel geändert wird, steht in
[`bolus-regeln-workflow.md`](bolus-regeln-workflow.md).

## Woher die Regeln kommen

**Google Sheet → dieses Dokument → `packages/shared/src/bolus.ts`.**

- Das Sheet führt. Eine Regel wird zuerst dort geändert, dann hier, dann im Code.
- Jede Änderung ist eine neue Version. Im Code bleiben die alten Versionen stehen.
- Der Code hält sich an dieses Dokument. Ein Wert, der hier fehlt, darf nicht im Code stehen.
- Persönliche Werte, Pumpeneinstellungen und ärztliche Notizen gehören nicht hierher, das Repo ist öffentlich.
- Ein Test (`apps/api/test/bolus-document.test.ts`) liest die Tabellen dieses Dokuments und vergleicht Werte und Texte mit dem Code.

**Stand:** Im Code gilt Version 8. Sie ändert die Zeile „Niedrig“ und legt fest, wie die App die Zeile aus Glukosewert
und Trend vorwählt (Abschnitt „Version 8“). Alles andere ist gegenüber Version 7 unverändert. Die Spalte „Sheet“ zeigt je Zeile, ob
der Wert dort gleich ist.

## Allgemein

| Schlüssel          | Regel                       | Wert | Einheit | Grundlage         | Sheet  |
| ------------------ | --------------------------- | ---- | ------- | ----------------- | ------ |
| minCarbsG          | Keine Empfehlung unter      | 10   | g KH    | eigene Festlegung | gleich |
| MAX_BOLUS_LEAD_MIN | Vorlauf nie über            | 15   | Min.    | eigene Festlegung | gleich |
| carbsPct           | KH der Mahlzeit, die gelten | 100  | %       | eigene Festlegung | gleich |

## Klassen: Bedingungen

Es gilt die erste passende Klasse in dieser Reihenfolge (`order.class`): Pizza-Typ, Fettig, Eiweißreich, Schnell, Langsam, Normal. KH, Fett
und Eiweiß der ganzen Mahlzeit werden vorher auf ganze Gramm gerundet (`rounding.meal`).

| Schlüssel        | Regel                                                              | Wert | Einheit | Grundlage                     | Sheet  |
| ---------------- | ------------------------------------------------------------------ | ---- | ------- | ----------------------------- | ------ |
| pizza.fatG       | Pizza-Typ: Fett über                                               | 40   | g       | ABCD-DTN 2018 [3]*            | gleich |
| pizza.proteinG   | Pizza-Typ: und Eiweiß über                                         | 25   | g       | ABCD-DTN 2018 [3]*            | gleich |
| fatty.fatG       | Fettig: Fett über                                                  | 30   | g       | UCLH, Aotearoa [2]*           | gleich |
| fatty.proteinG   | Fettig: Eiweiß zählt hier                                          | nein |         | Eiweiß hat eine eigene Klasse | gleich |
| protein.proteinG | Eiweißreich: Eiweiß über                                           | 40   | g       | UCLH, Aotearoa [2]*           | gleich |
| speedShare       | Schnell oder Langsam: Anteil der KH aus solchen Lebensmitteln über | 50   | %       | eigene Festlegung             | gleich |
| drinkShare       | Getränkemahlzeit: Anteil der KH aus Getränken über                 | 50   | %       | eigene Festlegung             | gleich |

## Klassen: Vorlauf und Aufteilung

0 Minuten Vorlauf heißt „direkt“.

| Schlüssel                   | Regel                           | Wert | Einheit | Grundlage                                                                 | Sheet  |
| --------------------------- | ------------------------------- | ---- | ------- | ------------------------------------------------------------------------- | ------ |
| classes.pizza.leadMin       | Pizza-Typ: Vorlauf              | 0    | Min.    | Ausnahme vom Vorlauf bei viel Fett und Eiweiß [1]                         | gleich |
| classes.pizza.nowPct        | Pizza-Typ: sofort               | 70   | %       | eigene Festlegung in der Spanne 50 bis 70 [3]*                            | gleich |
| classes.pizza.extendedMin   | Pizza-Typ: Rest verteilt über   | 180  | Min.    | 2 bis 6 Std. [3]*                                                         | gleich |
| classes.fatty.leadMin       | Fettig: Vorlauf                 | 0    | Min.    | Ausnahme vom Vorlauf bei viel Fett und Eiweiß [1]                         | gleich |
| classes.fatty.nowPct        | Fettig: sofort                  | 70   | %       | eigene Festlegung in der Spanne 50 bis 70 [3]*                            | gleich |
| classes.fatty.extendedMin   | Fettig: Rest verteilt über      | 120  | Min.    | 2 bis 6 Std. [3]*                                                         | gleich |
| classes.protein.leadMin     | Eiweißreich: Vorlauf            | 10   | Min.    | eigene Festlegung, abweichend von [1]                                     | gleich |
| classes.protein.nowPct      | Eiweißreich: sofort             | 100  | %       | keine Verzögerung nötig, Nutzen unter AID begrenzt [1]                    | gleich |
| classes.protein.extendedMin | Eiweißreich: Rest verteilt über | 0    | Min.    | keine Verzögerung                                                         | gleich |
| classes.fast.leadMin        | Schnell: Vorlauf                | 15   | Min.    | 15 bis 20 bei hohem GI [7]*, Obergrenze 15                                | gleich |
| classes.fast.nowPct         | Schnell: sofort                 | 100  | %       | keine Verzögerung nötig, Nutzen unter AID begrenzt [1]                    | gleich |
| classes.fast.extendedMin    | Schnell: Rest verteilt über     | 0    | Min.    | keine Verzögerung                                                         | gleich |
| classes.slow.leadMin        | Langsam: Vorlauf                | 5    | Min.    | eigene Festlegung zwischen den Werten für mittleren und niedrigen GI [7]* | gleich |
| classes.slow.nowPct         | Langsam: sofort                 | 100  | %       | keine Verzögerung nötig, Nutzen unter AID begrenzt [1]                    | gleich |
| classes.slow.extendedMin    | Langsam: Rest verteilt über     | 0    | Min.    | keine Verzögerung                                                         | gleich |
| classes.normal.leadMin      | Normal: Vorlauf                 | 10   | Min.    | 10 bis 20 [1], 10 bis 15 [2]                                              | gleich |
| classes.normal.nowPct       | Normal: sofort                  | 100  | %       | keine Verzögerung nötig, Nutzen unter AID begrenzt [1]                    | gleich |
| classes.normal.extendedMin  | Normal: Rest verteilt über      | 0    | Min.    | keine Verzögerung                                                         | gleich |

## Zeilen nach Glukose

Bis Version 7 wählt der Mensch die Zeile selbst. Ab Version 8 wählt die App sie vor, bestätigt wird weiter von Hand. „Gleich“ heißt: 5,6 bis 8,0 und gleich oder steigend, dann gilt der Vorlauf der Klasse. Bei
„Niedrig“ gilt „erst essen“. Fettig und Pizza-Typ bleiben auch bei „Hoch“ und „Fallend“ direkt.

| Schlüssel                | Regel                                                             | Wert | Einheit | Grundlage                                         | Sheet  |
| ------------------------ | ----------------------------------------------------------------- | ---- | ------- | ------------------------------------------------- | ------ |
| glucose.lowMmol          | Niedrig: Wert unter                                               | 4,3  | mmol/l  | kein Vorlauf unter 4,3 [2]                        | gleich |
| glucose.lowBolusFromMmol | Niedrig: nach dem Essen bolen ab diesem Wert, oder wenn er steigt | 5,6  | mmol/l  | über 100 mg/dl oder Pfeil nach oben [4]           | gleich |
| glucose.steadyFromMmol   | Fallend: Wert ab 4,3 bis zu diesem Wert, oder fallend             | 5,6  | mmol/l  | Stufe 70 bis 100 mg/dl [4]                        | gleich |
| glucose.cappedLeadMin    | Fallend: Vorlauf höchstens                                        | 5    | Min.    | eigene Festlegung in der Spanne 0 bis 10 [4]      | gleich |
| glucose.highFromMmol     | Hoch: Wert über, und gleich oder steigend                         | 8,0  | mmol/l  | eigene Festlegung, die Quelle beginnt bei 8,3 [4] | gleich |
| glucose.highLeadMin      | Hoch: Vorlauf                                                     | 15   | Min.    | 15 bis 20 [4], Obergrenze 15                      | gleich |

## Hinweise

| Schlüssel            | Regel                                               | Wert | Einheit             | Grundlage                               | Sheet                                   |
| -------------------- | --------------------------------------------------- | ---- | ------------------- | --------------------------------------- | --------------------------------------- |
| lateBolus.allMaxMin  | Bolus vergessen: alle KH bis                        | 15   | Min. nach Essbeginn | eigene Festlegung, strenger als 30 [5]* | gleich                                  |
| lateBolus.halfMaxMin | Bolus vergessen: halbe KH bis, danach nur Korrektur | 40   | Min. nach Essbeginn | eigene Festlegung, strenger als 60 [1]  | gleich                                  |
| activity.withinMin   | Sport nach der Mahlzeit innerhalb von               | 120  | Min.                | bis 2 Std. [6]*                         | gleich; ein Spaziergang zählt als Sport |
| activity.reducePct   | Sport: Bolus kleiner um                             | 33   | %                   | 25 bis 33 % [6]*                        | gleich                                  |

Ohne Zahl: Fällt der Wert während einer Verzögerung, die Verzögerung abbrechen (`note.extendedFalling`). Wird ein Getränk über längere
Zeit getrunken, den Bolus über die Trinkdauer verzögern (`note.drink`). Beides steht gleich im Sheet.

## Listen für Schnell, Langsam und Getränke

Alle eigene Festlegung, alle stehen gleich im Sheet. BLS ist der Bundeslebensmittelschlüssel, der Buchstabe seine Hauptgruppe. Groß- und
Kleinschreibung zählt nicht, ein Name gilt auch als Teil eines längeren. Ausnahmen: „Saft“, „Cola“ und „Bohnen“ nur am Wortende, „Linsen“ nur
am Wortanfang, „Reis“ nur als erstes Wort. Einzahl und Mehrzahl zählen gleich.

| Schlüssel          | Regel                                            | Wert                                                                                                                                                             |
| ------------------ | ------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| drinkNames         | Getränkenamen (schnell)                          | Saft, Nektar, Limo, Cola, Eistee, Energy, Energiedrink, Schorle, Softdrink                                                                                       |
| slowNames          | Langsame Namen                                   | Vollkorn, Körner, Pumpernickel, Porridge, grobe Haferflocken, Linsen, Bohnen, Kichererbsen                                                                       |
| fastNames          | Schnelle Namen                                   | Weißbrot, Weizenbrot, Weizenbrötchen, Toast, Baguette, Bagel, Cornflakes, Puffreis, Reiswaffel, Kartoffelpüree, Reis (außer Basmati, unpoliert, Vollkorn, Natur) |
| bls.fast           | Schnelle BLS-Gruppen                             | N, S                                                                                                                                                             |
| bls.slow           | Langsame BLS-Gruppen                             | H, E, M, F                                                                                                                                                       |
| sweetMaxFatPerCarb | S zählt nur als schnell bis zu diesem Fettanteil | 0,1 g Fett je g KH                                                                                                                                               |
| fruitNotSlow       | Aus F nicht langsam                              | Trauben, Wassermelone, getrocknet, Trockenobst, Rosinen, Saft, Nektar, Chips                                                                                     |
| drink              | Als Getränk zählt                                | Getränkename, BLS-Gruppe N oder in ml gemessen                                                                                                                   |
| order.food         | Reihenfolge je Lebensmittel                      | Getränkename, langsamer Name, schneller Name, BLS-Gruppe                                                                                                         |

## Version 8: Zeile aus Wert und Trend vorwählen

Die App bekommt alle 5 Minuten den Sensorwert und wählt daraus die Zeile vor. Der Ablauf steht in
[`bolusPreselect.ts`](../packages/shared/src/bolusPreselect.ts), die Testfälle in
[`bolus-preselect.test.ts`](../packages/shared/test/bolus-preselect.test.ts); bei Abweichungen gilt diese Tabelle.

| Schlüssel               | Regel                                                                                            | Wert                           | Einheit                   | Grundlage                                                                        |
| ----------------------- | ------------------------------------------------------------------------------------------------ | ------------------------------ | ------------------------- | -------------------------------------------------------------------------------- |
| vorausschau_min         | Vorausschau, nur bei fallendem Wert; das Alter des Werts kommt dazu                              | 20                             | Min.                      | eigene Festlegung; Sensor und Pumpe schauen selbst 15 bis 30 Min. voraus [8] [9] |
| vorausschau_unter       | Liegt der Wert nach der Vorausschau darunter, gilt „Niedrig“                                     | 3,9                            | mmol/l                    | kein Vorlauf bei drohendem Unterzucker [1]; Grenzwert eigene Festlegung          |
| niedrig_nicht_fallend   | Niedrig: bolen ab `glucose.lowBolusFromMmol` nur, wenn der Wert nicht fällt; oder wenn er steigt | ja                             |                           | eigene Festlegung                                                                |
| fallend_ab              | Fallend ab dieser Änderung                                                                       | 1,7                            | mmol/l in 30 Min.         | darunter gilt der Wert als gleichbleibend [8]                                    |
| steigend_verlaengert    | Ein steigender Wert verlängert den Vorlauf                                                       | nein                           |                           | eigene Festlegung                                                                |
| bolus_gerade_gegeben    | Regel nach einem kurz zuvor gegebenen Bolus                                                      | keine                          |                           | keine Quelle nennt Minuten; der Mensch entscheidet                               |
| kh_nach_erst_essen      | KH, wenn der Bolus nach „Niedrig“ später kommt                                                   | wie `lateBolus`                |                           | eigene Festlegung, strenger als [1]                                              |
| trend_unbekannt         | Trend unbekannt: keine Vorwahl, nur unter `glucose.lowMmol` „Niedrig“                            | keine Vorwahl                  |                           | ohne Pfeil keine Entscheidung [8]                                                |
| hoch_obergrenze         | Obergrenze der Zeile „Hoch“                                                                      | keine                          |                           | eigene Festlegung                                                                |
| trend_fenster_min       | Zeitraum für den Trend                                                                           | 15                             | Min.                      | eigene Festlegung                                                                |
| trend_mindestwerte      | Mindestens nötige Werte im Zeitraum                                                              | 3                              | Werte                     | eigene Festlegung                                                                |
| trend_mindestspanne_min | Zeit, die diese Werte mindestens abdecken                                                        | 9,5                            | Min.                      | eigene Festlegung                                                                |
| knick_ab                | Der letzte Schritt allein gilt als fallend ab                                                    | 2,0                            | mg/dl pro Min.            | eigene Festlegung                                                                |
| hoechstalter_min        | Letzter Wert höchstens so alt, danach keine Vorwahl                                              | 10                             | Min.                      | eigene Festlegung                                                                |
| rundung                 | Rundung vor dem Vergleich                                                                        | 1                              | Nachkommastelle in mmol/l | wie angezeigt                                                                    |
| grenzwerte              | 5,6 und 8,0 gehören zu „Gleich“, 4,3 gehört zu „Fallend“                                         | fest                           |                           | eigene Festlegung                                                                |
| vorrang                 | Reihenfolge, die erste passende Zeile gilt                                                       | Niedrig, Fallend, Hoch, Gleich |                           | die vorsichtigere Zeile gewinnt                                                  |
| verzoegerte_klassen     | Fettig und Pizza-Typ bleiben direkt, außer bei „Niedrig“                                         | fest                           |                           | besteht seit Version 6                                                           |
| wechselsperre           | Sperre gegen schnellen Wechsel der Zeile                                                         | nein                           |                           | eigene Festlegung                                                                |

## Texte in der App

Wörtlich so, so kurz wie möglich. →↗ und ↘ sind die Trendpfeile hinter der Bedingung. Eine Regel ohne Zeile hier hat keinen Text.

| Schlüssel            | Bedingung                     | Aktion                                       | Ab Version |
| -------------------- | ----------------------------- | -------------------------------------------- | ---------- |
| glucose.high         | über 8,0 und →↗               | 15 Min.                                      | 6          |
| glucose.steady       | 5,6 bis 8,0 und →↗            | Vorlauf der Klasse, etwa „10 Min.“           | 6          |
| glucose.falling      | 4,3 bis 5,6 oder ↘            | höchstens 5 Min. (Fettig, Pizza-Typ: direkt) | 4          |
| glucose.low          | unter 4,3                     | erst essen, bolen ab 5,6 oder steigend       | 4 bis 7    |
| glucose.low          | unter 4,3 oder bald unter 3,9 | sofort essen, Bolus ab 5,6 oder steigend     | 8          |
| note.extendedFalling | fällt während der Verzögerung | Verzögerung abbrechen                        | 1          |
| note.drink           | über längere Zeit getrunken   | über die Trinkdauer verzögern                | 1          |
| lateBolus.allMaxMin  | vergessen, bis 15 Min.        | alle KH                                      | 7          |
| lateBolus.halfMaxMin | vergessen, 15 bis 40 Min.     | halbe KH: … g                                | 7          |
| lateBolus.halfMaxMin | vergessen, über 40 Min.       | nur Korrektur                                | 7          |
| activity             | Sport bis 2 Std. danach       | 33 % kleiner: … g KH                         | 6          |
| trend_unbekannt      | statt einer Vorwahl           | kein Trend, Zeile selbst wählen              | 8          |
| hoechstalter_min     | statt einer Vorwahl           | kein aktueller Wert, Zeile selbst wählen     | 8          |

## Nur im Sheet

Gilt als Regel, hat aber keine Zeile in der App: Bei Sport später als 2 Stunden nach der Mahlzeit wird der Bewegungsmodus der Pumpe
1 bis 2 Stunden vorher gestartet [6].

## Noch nicht festgelegt

Neue Fragen der App kommen hierher (Schlüssel und Frage, ohne Wert) und gelten erst, wenn sie im Sheet entschieden sind. Bis dahin gilt
die Tabelle oben wörtlich.

| Schlüssel               | Frage                                                                                                                             |
| ----------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| trend_fenster_zugabe    | Zählt ein Wert noch mit, der wenige Sekunden älter ist als das Trendfenster? Der Entwurf sah eine Zugabe vor, die Tabelle keine.  |
| knick_abstand           | Welchen zeitlichen Abstand müssen die zwei letzten Werte für den Knick haben? Der Entwurf nannte eine Spanne, die Tabelle keine.  |
| niedrig_text_fallend    | Der Text der Zeile „Niedrig“ sagt „ab 5,6 oder steigend“, die Regel verlangt zusätzlich „nicht fallend“. Soll das im Text stehen? |
| pfeil_ohne_telefonpfeil | Das Telefon liefert keinen Pfeil, der berechnete Trend fällt nicht: Welcher Pfeil steht beim Wert? Bisher keiner.                 |

## Quellen

Mit * markierte Angaben sind aus der früheren Recherche übernommen und für dieses Dokument nicht neu nachgeschlagen. Es sind Konsens-
und Positionspapiere, Leitfäden und Schulungsblätter. Eine vergleichende Studie zu Minuten je Mahlzeitenart wurde nicht gefunden.

1. Phillip et al. 2023, Konsens zu automatischer Insulinabgabe (AID), [Endocr Rev 44:254-280](https://eprints.whiterose.ac.uk/207757/1/bnac022.pdf).
2. Aotearoa Diabetes Collective, [Tandem Pump Guide V2.0](https://www.aotearoadiabetescollective.org.nz/site_files/33627/upload_files/Tandem%20Pump%20guide%20-%20ACCESS%20AID%20V2.0%20%283%29.pdf). Die Mengen für Fett und Eiweiß daraus sind mit * markiert, ebenso die von UCLH.
3. ABCD-DTN, Leitfaden zur Insulinpumpentherapie, 2018.
4. ÖDG, „Diabetes alles klar“, [Blatt 4.20 Bolusinsulin](https://www.oedg.at/diabetes-alles-klar/4-20-Bolusinsulin.pdf).
5. CUH, Beiblatt zu Control-IQ+, Abschnitt 3.1.
6. Moser et al. 2025, Positionspapier von EASD und ISPAD zu AID und Bewegung, Diabetologia 68:255-280, DOI 10.1007/s00125-024-06308-z.
7. Scheiner 2010, Tabelle zum Abstand nach glykämischem Index (GI).
8. Dexcom G7, Benutzerhandbuch (mmol/l), Abschnitt zu den Trendpfeilen und Warnhinweis „No number or no arrow“.
9. Tandem t:slim X2 mit Control-IQ+, Technisches Benutzerhandbuch 7.10, Kapitel 30 und 32.3.
