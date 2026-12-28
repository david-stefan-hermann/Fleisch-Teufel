# Bolus-Auswertung

Legt die Tagesmahlzeiten mit Bolus-Empfehlung neben die Daten der Pumpe (Tandem Source) und des G7.
Plan: `docs/plans/2026-12-bolus-empfehlung.md`, Block 6. Läuft nur im Container, schreibt nie in die App.

```bash
uv run tools/bolus-report/report.py --since 2026-12-08 [--until JJJJ-MM-TT] [--out datei.md]
uv run --no-project --with pytest --with arrow pytest -q tools/bolus-report/tests
```

- Zugang aus `~/.env`: `TCONNECT_EMAIL`, `TCONNECT_PASSWORD`, `PUMP_SERIAL_NUMBER`, `FT_URL`, `FT_EMAIL`,
  `FT_PASSWORD`. Ihre Werte werden in jeder Ausgabe geschwärzt.
- Der Bericht landet in `docs/research/medizinisch/auswertungen/bolus-report-<Datum>.md` (lokal von Git ausgeschlossen, nie committen).
- Fleisch-Teufel wird nur gelesen: Anmelden, Sync-Pull ab Cursor 0 (danach nur der Cursor des Servers),
  Abmelden. `advice.ts` rechnet Mahlzeiten und Empfehlungen mit dem Code der App (`buildDayMeals`,
  `bolusAdvice`, Regeln des jeweiligen Tages), damit eine Regel nie in zwei Fassungen existiert.
  Ab Regeln v8 sagt derselbe Code auch, welche Zucker-Zeile beim Bolus passte (`--preselect`, `bolusPreselect`).
- `analysis.py` ist rein (keine Netzwerkzugriffe, keine Uhr) und getestet; `tandem.py` übersetzt die
  Ereignisse von tconnectsync, `ft_client.py` holt die Datensätze, `render.py` schreibt den Bericht.

Feste Einstellungen (Version 1, Konstanten oben in `analysis.py`):

| Was            | Wert                                                                                                                                                                           |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Zuordnung      | Mahlzeitenbolus (KH über 0, nicht automatisch) 2 Std. vor bis 1 Std. nach Haken bzw. Uhrzeit                                                                                   |
| KH-Gegenprobe  | Abweichung höchstens 30 % oder 15 g, das Größere                                                                                                                               |
| Uhrenprüfung   | Zeitumstellung bis zur nächsten Uhrzeit-Änderung an der Pumpe; 5 Mahlzeiten mit Median über 45 Min. vom Gesamtmedian                                                           |
| befolgt        | Vorlauf ±5 Min. (nach der getippten Zucker-Zeile, ab Regeln v6 auch „über 8,0“, ohne sie nach dem G7 beim Bolus), Sofortanteil ±10 Prozentpunkte, Dauer ±30 Min.               |
| G7-Lücken      | mehr als 20 % fehlende Werte in 0 bis 5 Std.: keine Zuckerkennzahlen                                                                                                           |
| fallend        | Regeln bis v7: Trend ab −1 mg/dl pro Minute (Dexcom ↘); ab v8 rechnet der Code der App                                                                                         |
| zu wenig Daten | unter 10 Mahlzeiten je Zeile                                                                                                                                                   |
| Hinweise       | frühe Unterzucker ab 20 %, Spitze ab +3 mmol/l (Median), später Anstieg ab 30 % mit im Mittel mindestens 1 E automatischem Insulin, späte Unterzucker ab 20 % in allen Klassen |
