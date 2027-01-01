# Fleisch-Teufel

Ein selbst gehostetes Ernährungstagebuch nach dem Vorbild von MyFitnessPal, als **Progressive Web App
fürs iPhone**, die **offline** funktioniert und sich mit deinem eigenen Server synchronisiert.
Lebensmitteldaten kommen aus dem **Bundeslebensmittelschlüssel (BLS 4.0)** und **Open Food Facts**;
Mahlzeiten lassen sich zusätzlich **per Foto mit KI** erfassen.

<p align="center">
  <img src="docs/screenshots/diary.png" width="230" alt="Tagebuch mit Kalorienring und Makros" />
  <img src="docs/screenshots/search.png" width="230" alt="Lebensmittelsuche: BLS offline und Open Food Facts" />
  <img src="docs/screenshots/photo-result.png" width="230" alt="KI-Fotoanalyse mit Korrekturmöglichkeit" />
</p>
<p align="center">
  <img src="docs/screenshots/progress.png" width="230" alt="Gewichtsverlauf mit Trend und Zielgewicht" />
  <img src="docs/screenshots/reports.png" width="230" alt="Berichte mit Durchschnitten und Charts" />
  <img src="docs/screenshots/diary-dark.png" width="230" alt="Tagebuch im Dunkelmodus" />
</p>

## Funktionen

|     | Funktion                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 📒  | **Tagebuch** mit so vielen Mahlzeiten, wie man isst: jede mit Name (vier umbenennbare Standard-Namen oder eigene) und Uhrzeit, sortiert nach Uhrzeit; eine neue beginnt von selbst, wenn der letzte Eintrag mehr als 30 Minuten her ist, eine Mahlzeit nach Mitternacht kann als „Nacht“ am Vortag stehen. Wochenleiste, Datumswahl per Tipp auf den Tag, Kalorienring „Ziel − Essen + Training“, Makro-Balken, Einträge bearbeiten, per Wischen löschen oder per langem Druck in eine andere Mahlzeit ziehen (beides mit Rückgängig), Meals als aufklappbare Zeile (bleibt offen, wenn man einen Eintrag ansieht); Tipp auf die kcal einer Mahlzeit öffnet ihre eigene Seite mit Nährstoffübersicht, Einträgen und Speichern-Icon („Als Meal speichern“); das „+“ öffnet die Essen-Seite für genau diese Mahlzeit. Das „+“ der Tab-Leiste bietet Training, Essen und Gewicht eintragen. Makros je Zeile als Zahlen oder farbig mit Balken (Mehr → Aussehen → Tagebuch); **Tag teilen** als Bild wie ein Screenshot (Essen, Training, Notiz wählbar) |
| 🏋️  | **Trainingsplan** am Computer: Einheiten im Wechsel wie in einer Tabelle, Vorbelegung vom letzten Mal, Uhr mit Pausen, beendetes Training steht im Tagebuch, frühere Werte direkt änderbar (mit Rückgängig und Papierkorb), Übungen in 3D mit Muskeln und häufigen Fehlern                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| 🔎  | **Lebensmittelsuche** offline über 7.140 BLS-Lebensmittel, eigene Lebensmittel und Meals, dazu Markenprodukte von Open Food Facts in derselben, nach Relevanz sortierten Liste; versteht „kase“ und „Käse“, Mehrzahl („Kartoffeln“), zusammengesetzte Wörter („Brot“ findet „Vollkornbrot“), Alltagswörter („Ei“, „Nudeln“, „Hühnchen“) und Tippfehler („Meintest du …?“); bereits gegessene Lebensmittel stehen oben mit „3× eingetragen“ und der zuletzt gegessenen Menge; Tabs Häufig/Kürzlich/Eigene (mit aufklappbaren Meals; Tippen im Reiter „Eigene“ filtert nur eigene Lebensmittel und Meals)                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| ⚖️  | **Portionen**: Gramm, Haushaltsmaße, Portionen von der Verpackung, eigene Portionen je Lebensmittel; nur die Haushaltsmaße, die zum Lebensmittel passen; **ein Mengen-Editor überall** (Eintragen, Foto-Analyse, Meals): zwei Rollen für Menge und Einheit, dazu ein Feld für genaue Werte                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| 📷  | **Barcode-Scanner** mit der iPhone-Kamera (ZXing-WebAssembly, funktioniert auch ohne nativen BarcodeDetector), Taschenlampe, sofern das Gerät sie freigibt; ein unbekannter Code bietet „Weiter scannen“, „Etikett fotografieren“ und „Selbst anlegen“                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| ✨  | **KI-Foto-Logging** auf der Essen-Seite (Kamera, Barcode, „Eingeben“ für die Schnelleingabe, „Suchen“): Foto → Vorschau mit optionalem Hinweis → „Analysieren“ → Claude erkennt Lebensmittel und schätzt Gramm → Zuordnung zu BLS/Open Food Facts → du korrigierst (einzeln oder alle Mengen auf einmal per „Gesamtmenge“, Nährwerte je Zutat aufklappbar), ergänzt fehlende Zutaten oder lässt mit geändertem Hinweis per ↻ neu analysieren → „Meal eintragen“ als benannte Gruppe, auf Wunsch vorher über das Speichern-Icon als **gespeichertes Meal mit Foto** abgelegt (z. B. „Spaghetti Bolognese“), jederzeit wieder eintragbar. Nährwerte kommen **immer aus der Datenbank**, nie vom Modell. Offline aufgenommene Fotos werden später analysiert                                                                                                                                                                                                                                                                                            |
| ⚡  | **Schnelleingabe** (kcal + Makros), **eigene Lebensmittel** in der Form der Nährstoffübersicht (Kalorien rechnen sich nach EU-Formel aus den Makros und lassen sich überschreiben, kJ und Natrium rechnen mit, pro 100 g oder pro Portion, Barcode per Kamera) oder **per Foto vom Etikett** (bis zu 5 Fotos, Claude schreibt die aufgedruckten Werte ab, du prüfst vor dem Speichern), **gespeicherte Meals** mit Foto: Editor unter Mehr oder per Stift beim Eintragen (Zutaten mit Mengen-Rollen und Nährwerten, Gesamtmenge, Foto; Speichern führt zurück), Eintragen aus der Suche mit Gesamtmenge (Prozent, Schnellwahl 0,5× bis 2×, Gramm) und Zutaten, die nur für diesen Eintrag weggelassen werden (Wischen oder X); gelöschte Meals, Trainings, Schritte und Gewichtseinträge liegen im **Papierkorb** (mit Suche) und lassen sich wiederherstellen oder endgültig löschen                                                                                                                                                                |
| 🎯  | **Onboarding** mit Grundumsatz nach Mifflin-St Jeor, Aktivitätsfaktor (oder dem Verbrauch aus den eigenen Daten), Zielgewicht und vier Zielen (Abnehmen, Halten, Muskelaufbau für Anfänger und Fortgeschrittene); **Makro-Vorlagen** (Proteinreich, Diät/Muskelerhalt, Muskelaufbau, Low Carb, Ausgewogen oder eigene g Eiweiß/kg) und **Makroziele in Gramm je Wochentag**; Ziel-Historie, damit alte Tage korrekt bewertet bleiben                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| 🥦  | **Nährstoffübersicht**, überall gleich (Lebensmittel, Meal, Foto-Analyse, Mahlzeit, Tag, Berichte): kcal, Energieverteilung der Makros als voller Balken, Makros mit Anteil (Tipp auf die kcal-Zahl zeigt den Anteil am Tagesziel, der Balken füllt dann nur diesen Anteil), Überschuss rot markiert (ab doppeltem Ziel in einer zweiten, dunkleren Stufe, auch für Zucker, gesättigte Fettsäuren und Salz); Ballaststoffe, Zucker, gesättigte Fettsäuren und Salz mit DGE-Orientierungswerten (eigene Ziele möglich) und alle 138 BLS-Nährstoffe der Menge                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| 📉  | **Gewicht** per Maßband (Raster 0,01 bis 0,1 kg und sichtbarer Bereich einstellbar) oder genauem Wert, mit Chart, Trend, Veränderung pro Woche und Zielgewichtslinie                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| 🏃  | **Training wie Essen**: eine Suche über Sportarten und gespeicherte Trainings (Häufig, Kürzlich, Eigene), 38 Sportarten mit MET-Werten (Compendium of Physical Activities) oder eigene; je Sportart eine Seite mit Dauer (Minutenfeld und Schnellwahl 10 bis 120 Min.), Intensität, Notiz und Verbrauch = (MET − 1) × kg × h oder eigenem kcal-Wert (Uhr), optional aufs Tagesziel angerechnet; **gespeicherte Trainings** mit mehreren Aktivitäten, anpinnbar, ein Tipp trägt alles ein (im Tagebuch eine aufklappbare Zeile), Abweichungen lassen sich ins Training übernehmen; Trainings kopieren, „Wie gestern“, Papierkorb; **Schritte aus Apple Health** per iOS-Kurzbefehl als ein Training je Tag (Strecke und kcal, eigener Schalter fürs Anrechnen)                                                                                                                                                                                                                                                                                        |
| 📝  | **Tagesnotiz** und **„Tag abschließen“** mit 5-Wochen-Gewichtsprognose; „Alle vergangenen Tage abschließen“ auf einmal, mit Rückgängig                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| 📊  | **Berichte** für Woche/Monat/90 Tage (kcal als Balken nach Makros geteilt, Makros, Gewicht, Nährstoffe) und **CSV-Export** (Excel-tauglich oder Standard) sowie JSON-Sicherung                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| 📴  | **Offline-first**: Alles läuft ohne Verbindung; Sync beim Öffnen, beim Wechsel in den Hintergrund und wenn das Netz zurückkommt                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |

**Schritte von Android**: Die App HC Webhook schickt die Tageswerte aus Health Connect an
`POST /api/steps/health-connect`. Zugang, Adresse und Einrichtung stehen auf dem Android-Gerät unter Mehr → Schritte.

Dazu eine tägliche **Erinnerung** per Web Push (nur wenn noch nichts eingetragen ist) und die **Schritte aus
Apple Health** (siehe Deployment).

Bewusst **nicht** enthalten: Wasser, Streaks, Fasten, Community, Meal-Pläne, Widgets.

## Architektur

```
apps/web        React 19 · Vite · Tailwind v4 · shadcn/ui · TanStack Router · Dexie (IndexedDB)
                vite-plugin-pwa (Workbox) · uPlot · barcode-detector (ZXing wasm)
apps/api        Hono auf Node 22 · Drizzle ORM · PostgreSQL 17 · Argon2id · Anthropic SDK
packages/shared Zod-Schemas, Domain-Logik (TDEE, Makros, MET, Prognose, Suche, LWW-Regel, CSV)
tools/bls-import  BLS-4.0-XLSX → JSON (voll für den Server, kompakt für die Offline-Suche)
```

- **Ein Docker-Image** liefert API und PWA auf Port 3000 aus; beim Start laufen die Datenbank-Migrationen
  und der BLS-Katalog wird (einmal pro BLS-Version) in PostgreSQL geschrieben.
- **Sync**: Last-Write-Wins über REST mit serverseitigem Sequenz-Cursor, Soft-Deletes und deterministischen
  IDs für „einmal pro Tag“-Daten. Details: [`docs/sync.md`](docs/sync.md).
- **Mehrbenutzerfähig** von Anfang an (jede Zeile gehört einem Nutzer); Registrierung ist nach dem ersten
  Konto per Schalter geschlossen.
- **Datenschutz**: Zur Analyse gehen Fotos (Teller und Etiketten) an Anthropic. Fotos von Meals und
  Einträgen liegen auf dem eigenen Server (in PostgreSQL) und werden 30 Tage, nachdem sie kein Meal und kein
  Eintrag mehr verwendet, gelöscht; Etikettenfotos werden nicht gespeichert. Zu jeder Analyse speichert der
  Server Tokenverbrauch, Kosten und das Ergebnis (erkannte Lebensmittel bzw. abgelesene Werte, für das
  KI-Budget und die Genauigkeitsauswertung).
  Sätze an den Assistenten gehen mit dem Tagebuch der gezeigten Tage an Anthropic, Einkaufslisten nur, wenn
  der Satz sie braucht (abhaken, vorlesen); der Server speichert sie nicht mit dem Satz.

## Datenquellen & Lizenzen

- **BLS 4.0**: Max Rubner-Institut (2025): Bundeslebensmittelschlüssel (BLS), Version 4.0. Karlsruhe.
  Kostenfrei und ohne Lizenzbarrieren bereitgestellt ([blsdb.de](https://www.blsdb.de)). Die aufbereiteten
  Dateien liegen in `apps/api/data/` und `apps/web/public/data/` und werden mit `pnpm bls:import` neu erzeugt.
- **Open Food Facts**: Produktdaten © Open-Food-Facts-Mitwirkende, [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/).
  Abfragen laufen über den Server (Cache, Rate-Limits 15/min Produkt, 10/min Suche, eigener User-Agent).
- **MET-Werte**: Compendium of Physical Activities (Ainsworth et al. 2011; Herrmann et al. 2024), gerundet.
- **DGE**: Orientierungswerte für Ballaststoffe, Salz, Zucker und gesättigte Fettsäuren (Quellen im Code,
  `packages/shared/src/goals.ts`).
- **Zeichnungen und Muster**: Annabell Kästner, alle Rechte vorbehalten, nicht MIT, siehe
  [`apps/web/src/assets/teufel/LICENSE`](apps/web/src/assets/teufel/LICENSE).
- **3D-Übungen**: [TalktoFit 3D Exercises](https://github.com/cihataykas/talktofit-3d-exercises) (MIT, © 2026
  Mustafa Cihat Aykaş; Spieler unter `apps/web/src/vendor/exercise-player`) und die Geräte aus
  [gym3d](https://github.com/devteamdrew/gym3d) (MIT, © 2026 devteamdrew). Die rund 216 MB Daten liegen als eigene
  Schicht im Docker-Image (mit beiden Lizenztexten), nicht im Repository.
- **Schrift** Inter (SIL Open Font License 1.1). **Code**: [MIT](LICENSE).

## Entwicklung

Voraussetzungen: Node 22.12 oder neuer, pnpm (`corepack enable`). Kein Docker nötig, die Entwicklungsdatenbank ist ein
eingebettetes PostgreSQL 17.

```bash
pnpm install
pnpm dev                       # API :3000 (+ eingebettetes PostgreSQL) und Vite :5173
pnpm --filter @ft/api seed:demo  # optional: Demo-Konto mit 6 Wochen Daten (demo@fleisch-teufel.local / demo-password)
```

Geheimnisse liegen in `.env` im Projektordner (gitignored), z. B. `ANTHROPIC_API_KEY=…` für die Foto-Analyse.

| Befehl                                        | Zweck                                                                                                                                                                                               |
| --------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm test`                                   | Unit- und Integrationstests (API-Tests gegen echtes PostgreSQL 17)                                                                                                                                  |
| `pnpm e2e`                                    | Playwright-Tests (iPhone in Chromium und WebKit, Computer), u. a. Registrieren → eintragen → **offline neu laden** → offline eintragen → Sync → zweites Gerät, Designsystem-Galerie und alle Routen |
| `pnpm lint` / `pnpm typecheck` / `pnpm build` | ESLint + Prettier, TypeScript, Produktions-Build                                                                                                                                                    |
| `pnpm bls:import`                             | BLS herunterladen, prüfen (7.140 Lebensmittel, 138 Nährstoffe, Hafer = 343 kcal) und konvertieren                                                                                                   |
| `pnpm --filter @ft/api db:generate`           | Drizzle-Migration aus dem Schema erzeugen                                                                                                                                                           |
| `pnpm --filter @ft/api ai:eval <ordner>`      | KI-Genauigkeit gegen eigene, gewogene Tellerfotos messen (siehe unten)                                                                                                                              |

## Working on this repository

Everything needed to continue the project, by hand or with any AI agent, is in the repository:

- [`AGENTS.md`](AGENTS.md): layout, commands, the binding rules every change respects, gotchas, index of the feature
  notes.
- [`docs/design-system.md`](docs/design-system.md): the binding design system (which component for which task) for
  every UI change; its routing table names the area files under [`docs/design-system/`](docs/design-system/) to read
  for a task.
- [`docs/sync.md`](docs/sync.md) and [`docs/data-layer.md`](docs/data-layer.md): the sync protocol and the rules for
  synced data.
- [`docs/features/`](docs/features/README.md): one note per area of the app.

The rules are checked by `pnpm lint && pnpm typecheck && pnpm test` (CI runs them and the E2E suite on every pull
request, with the checklist of [`.github/pull_request_template.md`](.github/pull_request_template.md)). Optional local
gate: `git config core.hooksPath .githooks` (the pre-commit hook lints staged files).

## Deployment mit Dockge

Bei jedem Push auf `main` läuft die CI (`.github/workflows/ci.yml`: Lint, Typecheck, Tests, Build, E2E). Gleichzeitig
baut der Job `image` (`docker.yml`) das Image, veröffentlicht es als
`ghcr.io/david-stefan-hermann/fleisch-teufel:sha-<commit>` und startet genau dieses Image gegen PostgreSQL
(Smoke-Test). `:latest` setzt der Job `latest` erst darauf, wenn alles grün ist. Ein rotes CI oder ein Image, das nicht
startet, erreicht `:latest` also nie. Ein Image, das nur `:sha-<commit>` trägt, kann ungetestet sein: vor dem Update
prüfen, dass der Lauf grün ist und `:latest` denselben Digest hat. Ein manueller Lauf der CI auf `main` („Run
workflow“) baut das Image ebenfalls neu.

1. **Datenverzeichnis** anlegen (einmalig): `/mnt/tank/applications/fleisch-teufel/postgres`.
2. In Dockge **„+ Compose“**, Name `fleisch-teufel`, Inhalt von [`deploy/docker-compose.yml`](deploy/docker-compose.yml) einfügen.
3. Im **.env-Editor** des Stacks die Variablen aus [`deploy/.env.example`](deploy/.env.example) setzen:
   mindestens `POSTGRES_PASSWORD` (lang, zufällig), `ANTHROPIC_API_KEY` (optional) und `OFF_CONTACT_EMAIL`.
   `OPENAI_API_KEY` (optional) schaltet Sprachaufnahmen für den Assistenten frei (Transkription mit
   `TRANSCRIBE_MODEL`, Standard `gpt-transcribe`); ohne ihn nimmt der Assistent nur getippte Sätze.
   `ASSISTANT_MODEL` / `ASSISTANT_EFFORT` (Standard `claude-haiku-5-5`, `low`) planen aus dem Satz die
   Einträge. Assistent, Foto-Analyse und Etiketten teilen sich Budget und Stundenlimit.
   `AI_LABEL_MODEL` (z. B. `claude-sonnet-5-5`) nimmt ein günstigeres Modell fürs Abschreiben von
   Nährwerttabellen; Tellerfotos bleiben bei `AI_MODEL`. `AI_SHOPPING_MODEL` / `AI_SHOPPING_EFFORT` (Standard
   `claude-haiku-5-5`, `low`) gruppieren und sortieren Einkaufslisten. `AI_BUDGET_DAY_USD` (Standard 5) und
   `AI_BUDGET_MONTH_USD` (Standard 50) begrenzen die KI-Kosten je Konto über die letzten 24 Stunden bzw.
   30 Tage (`0` schaltet eine Grenze ab). Setze zusätzlich in der Anthropic Console ein Ausgabenlimit für
   den API-Schlüssel, damit auch ein Fehler im Server die Kosten nicht unbegrenzt treiben kann.
   Markenprodukte: Der Server lädt nach dem ersten Start und danach wöchentlich den Datenexport von Open Food
   Facts (rund 1,5 GB, wird beim Lesen verarbeitet und nicht gespeichert) und hält die Produkte aus Deutschland,
   Österreich und der Schweiz in der eigenen Datenbank; bis dahin fragt die Suche Open Food Facts direkt.
   `OFF_IMPORT=off` schaltet das ab, `OFF_DUMP_URL` nimmt eine andere Quelle. `/api/info` nennt `offProducts`
   und `offImportedAt`.
4. **Deploy**. Nach ~30 s liefert `http://<nas>:30300/health` `{"ok":true}` (Version und Katalog unter `/api/info`).
5. Reverse Proxy (Nginx Proxy Manager): Host → `http://<nas-ip>:30300`, SSL erzwingen, Websockets an,
   Zugriffsliste nach Wunsch (z. B. nur LAN/VPN). Die App wertet `X-Forwarded-Proto` aus und setzt das
   Sitzungs-Cookie dann als `Secure`.
6. App öffnen, **erstes Konto registrieren** (das erste Konto ist immer erlaubt; danach bleibt die
   Registrierung mit `ALLOW_REGISTRATION=false` geschlossen).
7. **Updates**: in Dockge „Update“ drücken. Das zieht das neue `:latest` und startet neu; Migrationen laufen
   automatisch.

**Backup**: Das NAS macht täglich um 0:00 einen rekursiven ZFS-Snapshot von `tank/applications` und behält ihn
zwei Wochen; darin das Dataset `tank/applications/fleisch-teufel` mit dem PostgreSQL-Verzeichnis (ein Snapshot eines laufenden
Postgres ist konsistent, weil Postgres beim Start das WAL nachspielt). Jedes Gerät kann außerdem unter
„Mehr → Daten & Sync“ eine JSON-Sicherung teilen oder herunterladen.

**Restore** (Datenbank auf einen Snapshot zurücksetzen):

1. In Dockge den Stack `fleisch-teufel` stoppen.
2. Auf dem NAS nur das eigene Dataset zurückrollen (nie `tank/applications` selbst, das träfe alle Apps):
   `zfs rollback -r tank/applications/fleisch-teufel@<snapshot>` oder in TrueNAS unter Datasets → Snapshots.
3. Den Stack wieder starten.
4. Die Sync-Epoche von Hand neu setzen:
   `docker exec fleisch-teufel-db psql -U fleisch_teufel -d fleisch_teufel -c "UPDATE app_meta SET value = gen_random_uuid()::text WHERE key = 'sync_epoch'"`.
   Meist erkennt der Server den Restore auch selbst (ein Gerät meldet einen Stand, den die Datenbank nie
   vergeben hat); der Befehl deckt den Fall ab, dass der Snapshot so jung ist, dass noch kein Gerät darüber liegt.
5. Nichts weiter: Jedes Gerät merkt beim nächsten Sync die neue Epoche, lädt alle seine Datensätze und Fotos
   erneut hoch (bei Konflikten gewinnt wie immer die neuere Version) und holt danach alles neu. Im
   Fehlerprotokoll unter „Daten & Sync“ steht dazu ein Eintrag.

**Rückweg nach einer fehlgeschlagenen Migration**: Vor einem Update mit Migration einen ZFS-Snapshot von
`tank/applications/fleisch-teufel` anlegen. Zurück geht es dann je nach Art der Migration:

- **Additive Migration** (nur `CREATE TABLE` und `ADD COLUMN` mit `null`, z. B. `0020_diary-meals.sql`): **nur das
  Image zurückrollen**. In Dockge im Compose-File `image:` auf
  `ghcr.io/david-stefan-hermann/fleisch-teufel:sha-<vorheriger Commit>` setzen und neu deployen. Der alte Server
  liest und schreibt nur die Spalten, die er kennt, und wendet keine Migration erneut an. Den Snapshot dafür
  **nicht** zurückrollen: Er würde alles verwerfen, was seit dem Update auf allen Konten eingetragen wurde.
  Geräte mit der neuen App bekommen beim Hochladen von Datensätzen einer Tabelle, die der alte Server nicht
  kennt, einen Fehler (400); es geht nichts verloren, die Outbox bleibt erhalten, nach dem Update-Banner läuft der
  Sync wieder. Einträge, die in dieser Zeit geschrieben werden, können auf den anderen Geräten ihre Mahlzeit
  verlieren (der alte Server speichert sie ohne `diaryMealId`); sie stehen dort dann in der Mahlzeit ihres Index.
- **Nicht additive Migration** (ändert oder löscht Daten, Spalten oder Tabellen) **oder beschädigte Datenbank**:
  Stack stoppen, den Snapshot wie unter **Restore** zurückrollen (samt neuer Sync-Epoche), dann mit dem alten
  Image starten. Die Geräte laden danach alles Neuere von selbst wieder hoch.

**Passwort vergessen**: Es gibt keinen E-Mail-Weg. Auf dem NAS setzt
`docker exec -it fleisch-teufel node reset-password.js <email>` ein neues Passwort (zufällig erzeugt und einmal
ausgegeben, oder als zweites Argument vorgegeben) und meldet alle Geräte ab. In der Entwicklung:
`pnpm --filter @ft/api user:reset-password <email>`.

Der Server räumt täglich auf: Fotos, die seit 30 Tagen kein Meal und kein Eintrag mehr verwendet,
Bilder von Fortschrittsfotos, die nach 30 Tagen kein Foto (auch keines im Papierkorb) mehr nennt, und
abgelaufene Sitzungen (Sitzungen enden spätestens zwei Jahre nach der Anmeldung).

**Fortschrittsfotos**: liegen in PostgreSQL (Tabelle `progress_media`, gesichert mit den ZFS-Snapshots des
Datasets). `MEDIA_QUOTA_MB` (Standard 3 000, höchstens 3 500, weil das ZIP-Archiv ohne ZIP64 unter 4 GB
bleiben muss) begrenzt den Speicher je Konto; darüber meldet die App „Speicher für Fotos voll“.

**Bolus-Empfehlung**: `BOLUS_ACCOUNTS` (E-Mail-Adressen, durch Kommas getrennt) schaltet für genau diese
Konten an jeder Tagesmahlzeit eine Empfehlung frei, wie der Mahlzeiten-Bolus abgegeben wird (Kohlenhydrate,
Vorlauf, Aufteilung; nie Insulin-Einheiten). Gedacht nur für die eigene Nutzung; ohne Eintrag sieht niemand
etwas davon. Die Regeln stehen fest im Code (`packages/shared/src/bolus.ts`, mit Versionsnummer).

**Erinnerung (Web Push)**: Mit `VAPID_PUBLIC_KEY` und `VAPID_PRIVATE_KEY` in der `.env` (einmal erzeugen mit
`pnpm --filter @ft/api push:keys`, danach nie wieder ändern) bietet die App unter „Mehr → Erinnerung“ eine
tägliche Mitteilung zu einer gewählten Uhrzeit an, nur wenn an dem Tag noch nichts eingetragen ist. Der
Server prüft das jede Minute je Gerät in dessen Zeitzone; abgelaufene Abonnements werden entfernt. Auf dem
iPhone gibt es Mitteilungen nur für die auf dem Home-Bildschirm installierte App.

**Schritte aus Apple Health**: Eine PWA darf HealthKit nicht lesen, deshalb schickt ein iOS-Kurzbefehl die
Schritte und die Geh-/Laufstrecke der letzten sieben Tage an `POST /api/steps/import`. Den persönlichen Zugang
dafür erstellt die App unter „Mehr → Schritte“ (gilt nur für diesen Import, ersetzbar und löschbar); dort steht
auch, welche Aktionen der Kurzbefehl braucht. Der Server macht daraus je Tag einen Trainingseintrag
(`s:<Datum>`, kcal wie Gehen bei 4,8 km/h), den alle Geräte über den normalen Sync bekommen. Der Abruf darf
beliebig oft laufen. Nichts weiter einzurichten auf dem Server.

**Einkaufslisten für andere Programme**: Home Assistant, Skripte und Ähnliches können die Einkaufslisten lesen,
Einträge anlegen, abhaken und löschen. Jedes Programm bekommt einen eigenen Zugang, der nur dafür gilt und einzeln
widerrufbar ist. Adressen, Beispiele und Fehler: [`docs/features/shopping-api.md`](docs/features/shopping-api.md).
Claude liest und ändert die Listen über einen MCP-Server mit demselben Zugang:
[`docs/features/shopping-mcp.md`](docs/features/shopping-mcp.md).

## Auf dem iPhone installieren

1. Seite in **Safari** öffnen und anmelden. Nach ein paar Sekunden erscheint oben das Banner
   „Fleisch-Teufel, Kostenlos, ohne App Store“; „Installieren“ zeigt die Schritte.
2. **Teilen → „Zum Home-Bildschirm“ → „Hinzufügen“**. Erst als Home-Bildschirm-App sind die Offline-Daten
   dauerhaft (Safari löscht sonst Website-Daten nach 7 Tagen ohne Nutzung).
3. Kamera erlauben, wenn der Barcode-Scanner das erste Mal startet. Damit Safari nicht bei jedem Scan neu
   fragt: iOS-Einstellungen → Apps → Safari → Kamera → „Erlauben“.

Android: In Chrome öffnet „Installieren“ im Banner direkt den Installationsdialog. Am Computer gibt es das
Banner nicht.

Grenzen von iOS: Der Mediathek-Knopf auf der Foto-Seite öffnet das iOS-Auswahlblatt (Fotomediathek,
Foto aufnehmen, Datei auswählen); eine Web-App kann die Mediathek nicht direkt öffnen. Die Taschenlampe
erscheint nur, wenn Safari sie für die Kamera meldet, was nicht auf jedem iPhone der Fall ist.

## KI-Genauigkeit messen

Mengenschätzung aus Fotos ist prinzipiell ungenau (typisch ±20 bis 40 %). So misst du es mit deinem Essen:

1. ~10 Teller fotografieren und die Bestandteile vorher **wiegen**.
2. Ordner mit den Fotos und einer `truth.json` anlegen:
   ```json
   [
     {
       "file": "pasta.jpg",
       "kcal": 780,
       "items": [
         { "name": "Spaghetti gekocht", "grams": 250 },
         { "name": "Bolognese", "grams": 180 }
       ]
     }
   ]
   ```
3. `ANTHROPIC_API_KEY=… pnpm --filter @ft/api ai:eval ./mein-testset` gibt je Foto die Abweichung bei
   Gramm und kcal aus und schreibt `report.json` (Kosten ≈ 0,09 $ pro Foto mit `claude-opus-5-5`).

Modell und Denkaufwand sind per `AI_MODEL` / `AI_EFFORT` einstellbar (Standard `claude-opus-5-5`, `medium`).
Günstigere Einstellungen kosten Qualität: `claude-sonnet-5-5` war im Test bei Gerichten mit vielen Zutaten unzuverlässiger. Abgelehnte Anfragen werden serverseitig
automatisch an das von Anthropic empfohlene Ausweichmodell weitergereicht.

## Lizenz

MIT, siehe [LICENSE](LICENSE). Ausgenommen sind die Zeichnungen und das Muster in `apps/web/src/assets/teufel/`:
alle Rechte vorbehalten, es gilt die eigene [LICENSE](apps/web/src/assets/teufel/LICENSE). Kein Medizinprodukt.
