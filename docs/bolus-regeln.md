# Bolus-Regeln

|                |                                                              |
| -------------- | ------------------------------------------------------------ |
| Version        | 7                                                            |
| Gilt ab        | 2026-12-22                                                   |
| Dokument vom   | 2026-12-28                                                   |
| Abgeleitet aus | Google Sheet „Pumpenprofil t:slim“, Reiter „Bolus-Regeln v6“ |

Was die App zum Mahlzeitenbolus rät: wie viele Minuten vor dem Essen („Vorlauf“) und wie aufgeteilt. **Sie berechnet nie eine
Insulinmenge.** Es sind feste allgemeine Regeln, kein medizinischer Rat. Wie die Oberfläche sie zeigt, steht in
[`features/bolus.md`](features/bolus.md).

## Woher die Regeln kommen

**Google Sheet → dieses Dokument → `packages/shared/src/bolus.ts`.**

- Das Sheet führt. Eine Regel wird zuerst dort geändert, dann hier, dann im Code.
- Jede Änderung ist eine neue Version. Im Code bleiben die alten Versionen stehen.
- Der Code hält sich an dieses Dokument. Ein Wert, der hier fehlt, darf nicht im Code stehen.
- Persönliche Werte, Pumpeneinstellungen und ärztliche Notizen gehören nicht hierher, das Repo ist öffentlich.
- Später liest ein Test die Tabellen dieses Dokuments und vergleicht die Spalte „Wert“ über den Schlüssel mit dem Code.

**Stand des Sheets:** Der Reiter heißt noch v6 und ist als Vorschlag gekennzeichnet. Seine Werte entsprechen Version 7 dieses
Dokuments (Version 6 im Code hatte beim vergessenen Bolus noch 30 und 60 Minuten). Die Spalte „Sheet“ zeigt je Zeile, ob der Wert dort
gleich ist. Eine Zeile gibt es nur im Sheet, sie gilt in der App nicht: Bewegung später als 2 Stunden nach der Mahlzeit.

## Allgemein

| Schlüssel          | Regel                       | Wert | Einheit | Grundlage         | Sheet                    |
| ------------------ | --------------------------- | ---- | ------- | ----------------- | ------------------------ |
| minCarbsG          | Keine Empfehlung unter      | 10   | g KH    | eigene Festlegung | gleich, im Sheet noch v6 |
| MAX_BOLUS_LEAD_MIN | Vorlauf nie über            | 15   | Min.    | eigene Festlegung | gleich, im Sheet noch v6 |
| carbsPct           | KH der Mahlzeit, die gelten | 100  | %       | eigene Festlegung | gleich, im Sheet noch v6 |

## Klassen: Bedingungen

Es gilt die erste passende Klasse in dieser Reihenfolge (`order.class`): Pizza-Typ, Fettig, Eiweißreich, Schnell, Langsam, Normal. KH, Fett
und Eiweiß der ganzen Mahlzeit werden vorher auf ganze Gramm gerundet (`rounding.meal`, fehlt im Sheet).

| Schlüssel        | Regel                                                              | Wert | Einheit | Grundlage                     | Sheet                    |
| ---------------- | ------------------------------------------------------------------ | ---- | ------- | ----------------------------- | ------------------------ |
| pizza.fatG       | Pizza-Typ: Fett über                                               | 40   | g       | ABCD-DTN 2018 [3]*            | gleich, im Sheet noch v6 |
| pizza.proteinG   | Pizza-Typ: und Eiweiß über                                         | 25   | g       | ABCD-DTN 2018 [3]*            | gleich, im Sheet noch v6 |
| fatty.fatG       | Fettig: Fett über                                                  | 30   | g       | UCLH, Aotearoa [2]*           | gleich, im Sheet noch v6 |
| fatty.proteinG   | Fettig: Eiweiß zählt hier                                          | nein |         | Eiweiß hat eine eigene Klasse | gleich, im Sheet noch v6 |
| protein.proteinG | Eiweißreich: Eiweiß über                                           | 40   | g       | UCLH, Aotearoa [2]*           | gleich, im Sheet noch v6 |
| speedShare       | Schnell oder Langsam: Anteil der KH aus solchen Lebensmitteln über | 50   | %       | eigene Festlegung             | gleich, im Sheet noch v6 |
| drinkShare       | Getränkemahlzeit: Anteil der KH aus Getränken über                 | 50   | %       | eigene Festlegung             | fehlt im Sheet           |

## Klassen: Vorlauf und Aufteilung

0 Minuten Vorlauf heißt „direkt“.

| Schlüssel                   | Regel                           | Wert | Einheit | Grundlage                                                                 | Sheet                    |
| --------------------------- | ------------------------------- | ---- | ------- | ------------------------------------------------------------------------- | ------------------------ |
| classes.pizza.leadMin       | Pizza-Typ: Vorlauf              | 0    | Min.    | Ausnahme vom Vorlauf bei viel Fett und Eiweiß [1]                         | gleich, im Sheet noch v6 |
| classes.pizza.nowPct        | Pizza-Typ: sofort               | 70   | %       | eigene Festlegung in der Spanne 50 bis 70 [3]*                            | gleich, im Sheet noch v6 |
| classes.pizza.extendedMin   | Pizza-Typ: Rest verteilt über   | 180  | Min.    | 2 bis 6 Std. [3]*                                                         | gleich, im Sheet noch v6 |
| classes.fatty.leadMin       | Fettig: Vorlauf                 | 0    | Min.    | Ausnahme vom Vorlauf bei viel Fett und Eiweiß [1]                         | gleich, im Sheet noch v6 |
| classes.fatty.nowPct        | Fettig: sofort                  | 70   | %       | eigene Festlegung in der Spanne 50 bis 70 [3]*                            | gleich, im Sheet noch v6 |
| classes.fatty.extendedMin   | Fettig: Rest verteilt über      | 120  | Min.    | 2 bis 6 Std. [3]*                                                         | gleich, im Sheet noch v6 |
| classes.protein.leadMin     | Eiweißreich: Vorlauf            | 10   | Min.    | eigene Festlegung, abweichend von [1]                                     | gleich, im Sheet noch v6 |
| classes.protein.nowPct      | Eiweißreich: sofort             | 100  | %       | keine Verzögerung nötig, Nutzen unter AID begrenzt [1]                    | gleich, im Sheet noch v6 |
| classes.protein.extendedMin | Eiweißreich: Rest verteilt über | 0    | Min.    | keine Verzögerung                                                         | gleich, im Sheet noch v6 |
| classes.fast.leadMin        | Schnell: Vorlauf                | 15   | Min.    | 15 bis 20 bei hohem GI [7]*, Obergrenze 15                                | gleich, im Sheet noch v6 |
| classes.fast.nowPct         | Schnell: sofort                 | 100  | %       | keine Verzögerung nötig, Nutzen unter AID begrenzt [1]                    | gleich, im Sheet noch v6 |
| classes.fast.extendedMin    | Schnell: Rest verteilt über     | 0    | Min.    | keine Verzögerung                                                         | gleich, im Sheet noch v6 |
| classes.slow.leadMin        | Langsam: Vorlauf                | 5    | Min.    | eigene Festlegung zwischen den Werten für mittleren und niedrigen GI [7]* | gleich, im Sheet noch v6 |
| classes.slow.nowPct         | Langsam: sofort                 | 100  | %       | keine Verzögerung nötig, Nutzen unter AID begrenzt [1]                    | gleich, im Sheet noch v6 |
| classes.slow.extendedMin    | Langsam: Rest verteilt über     | 0    | Min.    | keine Verzögerung                                                         | gleich, im Sheet noch v6 |
| classes.normal.leadMin      | Normal: Vorlauf                 | 10   | Min.    | 10 bis 20 [1], 10 bis 15 [2]                                              | gleich, im Sheet noch v6 |
| classes.normal.nowPct       | Normal: sofort                  | 100  | %       | keine Verzögerung nötig, Nutzen unter AID begrenzt [1]                    | gleich, im Sheet noch v6 |
| classes.normal.extendedMin  | Normal: Rest verteilt über      | 0    | Min.    | keine Verzögerung                                                         | gleich, im Sheet noch v6 |

## Zeilen nach Glukose

Der Mensch wählt die Zeile selbst. „Gleich“ heißt: 5,6 bis 8,0 und gleich oder steigend, dann gilt der Vorlauf der Klasse. Bei
„Niedrig“ gilt „erst essen“. Fettig und Pizza-Typ bleiben auch bei „Hoch“ und „Fallend“ direkt.

| Schlüssel                | Regel                                                             | Wert | Einheit | Grundlage                                         | Sheet                    |
| ------------------------ | ----------------------------------------------------------------- | ---- | ------- | ------------------------------------------------- | ------------------------ |
| glucose.lowMmol          | Niedrig: Wert unter                                               | 4,3  | mmol/l  | kein Vorlauf unter 4,3 [2]                        | gleich, im Sheet noch v6 |
| glucose.lowBolusFromMmol | Niedrig: nach dem Essen bolen ab diesem Wert, oder wenn er steigt | 5,6  | mmol/l  | über 100 mg/dl oder Pfeil nach oben [4]           | gleich, im Sheet noch v6 |
| glucose.steadyFromMmol   | Fallend: Wert ab 4,3 bis zu diesem Wert, oder fallend             | 5,6  | mmol/l  | Stufe 70 bis 100 mg/dl [4]                        | gleich, im Sheet noch v6 |
| glucose.cappedLeadMin    | Fallend: Vorlauf höchstens                                        | 5    | Min.    | eigene Festlegung in der Spanne 0 bis 10 [4]      | gleich, im Sheet noch v6 |
| glucose.highFromMmol     | Hoch: Wert über, und gleich oder steigend                         | 8,0  | mmol/l  | eigene Festlegung, die Quelle beginnt bei 8,3 [4] | gleich, im Sheet noch v6 |
| glucose.highLeadMin      | Hoch: Vorlauf                                                     | 15   | Min.    | 15 bis 20 [4], Obergrenze 15                      | gleich, im Sheet noch v6 |

## Hinweise

| Schlüssel            | Regel                                               | Wert | Einheit             | Grundlage                               | Sheet                                                 |
| -------------------- | --------------------------------------------------- | ---- | ------------------- | --------------------------------------- | ----------------------------------------------------- |
| lateBolus.allMaxMin  | Bolus vergessen: alle KH bis                        | 15   | Min. nach Essbeginn | eigene Festlegung, strenger als 30 [5]* | gleich, im Sheet noch v6                              |
| lateBolus.halfMaxMin | Bolus vergessen: halbe KH bis, danach nur Korrektur | 40   | Min. nach Essbeginn | eigene Festlegung, strenger als 60 [1]  | gleich, im Sheet noch v6                              |
| activity.withinMin   | Sport nach der Mahlzeit innerhalb von               | 120  | Min.                | bis 2 Std. [6]*                         | weicht ab, im Sheet noch v6: „Sport oder Spaziergang“ |
| activity.reducePct   | Sport: Bolus kleiner um                             | 33   | %                   | 25 bis 33 % [6]*                        | gleich, im Sheet noch v6                              |

Ohne Zahl: Fällt der Wert während einer Verzögerung, die Verzögerung abbrechen (`note.extendedFalling`). Wird ein Getränk über längere
Zeit getrunken, den Bolus über die Trinkdauer verzögern (`note.drink`). Beides steht gleich im Sheet.

## Listen für Schnell, Langsam und Getränke

Alle eigene Festlegung, alle **fehlen im Sheet**. BLS ist der Bundeslebensmittelschlüssel, der Buchstabe seine Hauptgruppe. Groß- und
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

## Noch nicht festgelegt

Für die geplante automatische Auswahl der Zeile aus Glukosewert und Trend. **Hier gilt noch nichts**, und nichts davon darf in den Code,
bevor es im Sheet steht.

| Schlüssel               | Offene Frage                                                                     |
| ----------------------- | -------------------------------------------------------------------------------- |
| vorausschau_min         | Wie viele Minuten schaut die Auswahl bei fallendem Wert voraus, falls überhaupt? |
| vorausschau_unter       | Unter welchem erwarteten Wert gilt dann „erst essen“?                            |
| fallend_ab              | Ab welcher Änderung je 30 Min. gilt ein Wert als fallend?                        |
| steigend_verlaengert    | Verlängert ein steigender Wert den Vorlauf?                                      |
| bolus_gerade_gegeben    | Was gilt kurz nach einem anderen Bolus?                                          |
| kh_nach_erst_essen      | Welche KH gelten, wenn der Bolus nach „erst essen“ später kommt?                 |
| trend_unbekannt         | Was wird bei unbekanntem Trend vorgewählt?                                       |
| hoch_obergrenze         | Hat die Zeile „Hoch“ eine Obergrenze?                                            |
| trend_fenster_min       | Aus welchem Zeitraum wird der Trend berechnet?                                   |
| trend_mindestwerte      | Wie viele Werte braucht es mindestens?                                           |
| trend_mindestspanne_min | Welche Zeit müssen sie mindestens abdecken?                                      |
| knick_ab                | Ab wann gilt ein plötzlicher letzter Schritt als fallend?                        |
| hoechstalter_min        | Wie alt darf der letzte Wert sein?                                               |
| rundung                 | Wie werden Werte vor dem Vergleich gerundet?                                     |
| grenzwerte              | Zu welcher Zeile gehören 5,6 und 8,0?                                            |
| vorrang                 | Welche Zeile gewinnt, wenn mehrere passen?                                       |
| verzoegerte_klassen     | Was gilt für Fettig und Pizza-Typ bei automatischer Auswahl?                     |
| wechselsperre           | Gibt es eine Sperre gegen schnellen Wechsel der Zeile?                           |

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
