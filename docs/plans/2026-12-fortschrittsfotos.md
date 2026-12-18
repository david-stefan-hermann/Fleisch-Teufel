# Fortschrittsfotos und Verlauf am Rechner (Umsetzungsplan)

Stand: 2026-12-18. **Umsetzungsplan für die nächste Sitzung.** Mockup: `docs/plans/2026-12-fortschrittsfotos-mockup.html`
(v5, Vorschau `http://10.69.69.230:25591/fleisch-teufel-mockups/fortschrittsfotos.html`). Der Nutzer hat am
2026-12-18 zehn Rückfragen und F1 bis F4 beantwortet, v2 (Posen, ohne Videos) und v3 (Fotos ans Seitenende von
Fortschritt) gesehen und danach diesen Plan bestellt. v4 ergänzt die Seite „Posen“ unter Mehr, v5 macht daraus eine einzige Liste ohne Trennung in Standard und eigene (Nachträge vom selben Tag). Geschrieben für die Umsetzung durch eine Opus-5.5-Sitzung.

## Worum es geht

1. Am Handy lädt der Nutzer Fortschrittsfotos hoch (mehrere auf einmal, unter 100 zum Start). Jedes Foto bekommt
   Tag und Uhrzeit aus seinem Aufnahmedatum. Beides lässt sich ändern.
2. Danach löscht er die Fotos aus der iPhone-Galerie. Fleisch-Teufel ist dann ihr Speicherort: gut aufgelöst,
   auf dem Server gesichert, einzeln oder alle zusammen herunterladbar und teilbar.
3. Am Rechner zeigt eine breite Seite „Verlauf“ das Gewicht mit den Fotos (A), einen Vergleich zweier Tage (B),
   einen Zeitraffer (C), eine Galerie (D) und eine Großansicht (E, optional, letzter Block).

## Entscheidungen des Nutzers (2026-12-18)

| Nr. | Frage                | Entscheidung                                                                                                                                                                                                                                                                                                                                |
| --- | -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Auflösung            | Höchstens 2560 px an der langen Seite, JPEG mit Qualität 0,88 (etwa 0,6 bis 2 MB).                                                                                                                                                                                                                                                          |
| 2   | Sicherung            | Abzeichen „Gesichert“, sobald der Server das Foto hat. „Alle herunterladen“ als ZIP. Keine Nextcloud.                                                                                                                                                                                                                                       |
| 3   | Offline              | Das Handy behält nur Vorschaubilder. Große Fotos lädt es bei Bedarf.                                                                                                                                                                                                                                                                        |
| 4   | Mehrere Fotos        | Mehrere Fotos pro Tag, die Pose ist optional und nicht jedes Mal gleich.                                                                                                                                                                                                                                                                    |
| 5   | Menge                | Unter 100 zum Start. Hochladen bei offener App, nach einem Abbruch geht es weiter.                                                                                                                                                                                                                                                          |
| 6   | Zeitstempel          | Aus dem Aufnahmedatum. Tag **und** Uhrzeit sind änderbar.                                                                                                                                                                                                                                                                                   |
| 7   | Inhalt am Rechner    | Gewicht, Trend, Kreatin-Phasen, Prognose, kcal pro Woche. Keine Maße. Eine weitere Seite in der App, angeboten nur bei breitem Fenster.                                                                                                                                                                                                     |
| 8   | Funktionen           | A, B, C, D Pflicht, E optional.                                                                                                                                                                                                                                                                                                             |
| 9   | Privatsphäre         | Am Handy unscharf bis zum Aufdecken. Nie an die KI, nie im Tagesbild, in CSV oder Berichten.                                                                                                                                                                                                                                                |
| 10  | Ort                  | Abschnitt „Fotos“ ganz unten auf Fortschritt, unter „Einträge“ (v3).                                                                                                                                                                                                                                                                        |
| F1  | Videos               | Erst einmal nicht.                                                                                                                                                                                                                                                                                                                          |
| F2  | Posen                | Vorne, Seite, Hinten, Doppelbizeps, Rücken, Beine, Frei, dazu eigene. **Eine Liste „Posen“** (keine Trennung in Standard und eigene, v5): jede Pose lässt sich löschen, neue kommen dazu; das ändert nur die Auswahl, Fotos behalten ihre Pose, die Filter zeigen jede Pose, die vorkommt („das betrifft ja dann eh immer nur die Filter“). |
| F3  | Zeitraffer als Video | Nein.                                                                                                                                                                                                                                                                                                                                       |
| F4  | Unscharf am Rechner  | Nein, am Rechner offen.                                                                                                                                                                                                                                                                                                                     |

## Vor dem Start lesen

- `CLAUDE.md` (ganz), `.claude/skills/offline-sync/SKILL.md`, `docs/sync.md`.
- `apps/web/src/db/photos.ts` und `apps/web/src/sync/` (`SyncEngine.push` lädt Fotos vor den Datensätzen hoch,
  die Epoche setzt hochgeladene Fotos wieder auf wartend), `apps/api/src/routes/photos.ts`, `apps/api/src/maintenance.ts`.
- `features/ai/image.ts` (`compressImage`, `fitSize`, `IMAGE_PRESETS`), `features/diary/MealTimeDialog.tsx`,
  `components/Wheel.tsx`, `components/NameDialog.tsx`, `db/diaryMeals.ts` (`ownMealNames`, eigene Namen über
  `saveSettings`), `db/trash.ts`, `db/write.ts` (`PURGEABLE_TABLES`), `components/SwipeToDelete.tsx`,
  `components/MealPhoto.tsx` (`useObjectUrl`), `components/tappable.tsx`.
- `features/progress/ProgressPage.tsx`, `ForecastChart.tsx`, `forecastChart.ts` (eigenes SVG, Vorbild für alle
  Diagramme am Rechner), `hooks/useWeightModel.ts`, shared `reports.ts` (`dailyRows`, `budgetAverage`,
  `isCompleteDay`, `periodStats`), shared `forecast.ts` (`exponentialTrend`), shared `waterPhases.ts`.
- Das Mockup v3 im Browser (Hell und Dunkel, alle Ansichten): Es ist die Vorgabe für Aussehen und Verhalten.

## Grundentscheidungen der Technik

- **Speicher auf dem Server: PostgreSQL**, wie die Mahlzeitfotos (`bytea`), aber in einer eigenen Tabelle mit
  eigener Grenze und eigener Hauswartung. Ohne Videos sind die Dateien klein genug (höchstens 3,5 MB, typisch
  1 MB; 1 000 Fotos sind rund 1 GB). Vorteil: kein neues Volume, keine Änderung am Dockge-Stack, die bestehenden
  ZFS-Snapshots des Datasets `fleisch-teufel` sichern die Fotos mit. Kommen später Videos, wandert diese eine
  Tabelle in Dateien.
- **Ein Datensatz pro Foto** (`progressPhotos`, synchronisiert, LWW). Großes Bild und Vorschaubild sind zwei
  unveränderliche Medien mit eigenen Ids, wie `photoId` bei Mahlzeiten.
- **Auf dem Gerät eine eigene Medientabelle** (`progressMedia`), nicht die Tabelle `photos`: `pruneLocalPhotos`
  löscht dort alles, was keine Mahlzeit nennt.
- **„Gesichert“ ist ein Gerätezustand**: Beide Medien sind hochgeladen und der Datensatz ist nicht mehr im
  Ausgang. Fotos, die von einem anderen Gerät kamen, sind immer gesichert.
- **Das große Bild bleibt nach dem Hochladen noch 14 Tage auf dem Handy** (`LOCAL_FULL_KEEP_MS`), dann wird es
  gelöscht. Grund: Spielt der Nutzer einen ZFS-Snapshot zurück (Epoche wechselt), lädt das Handy die Fotos der
  letzten zwei Wochen von selbst wieder hoch. Das ist der eine Punkt, an dem der Plan von „nur Vorschaubilder“
  abweicht. Er kostet bei 3 Fotos pro Woche rund 6 MB und muss dem Nutzer in der Abschlussmeldung genannt werden.

## Block 0: EXIF-Test auf dem iPhone (vor allem anderen)

Unklar ist, was Safari aus der Mediathek liefert: JPEG oder HEIC, mit oder ohne EXIF-Datum, und was
`file.lastModified` dann ist. Davon hängt ab, wie oft das Abzeichen „Dateidatum“ erscheint.

- Datei `/projects/Server Sachen/corporate-design/fleisch-teufel-mockups/exif-test.html` (statisch, kein Build),
  Eintrag in `/projects/Server Sachen/corporate-design/index.html`. Inhalt: ein Knopf mit
  `<input type="file" accept="image/*" multiple>`. Für jede Datei werden angezeigt: `name`, `type`, `size`,
  `lastModified` als Ortszeit, die ersten 12 Bytes als Hex, und das gelesene `DateTimeOriginal`,
  `OffsetTimeOriginal` und `Orientation` (derselbe Parser wie später `lib/exif.ts`, hier als Inline-Skript).
- Den Nutzer bitten, auf dem iPhone in der installierten App **und** in Safari je drei Fotos zu wählen (ein
  frisches, ein altes, ein per AirDrop oder WhatsApp empfangenes) und einen Screenshot zu schicken. Hinweis: die
  Vorschauseite ist nicht die installierte App; für den Test in der App reicht Safari, wenn beide Ergebnisse
  gleich aussehen, sonst wird der Parser in Block 3 ohnehin mit beiden Fällen gebaut.
- Ergebnis in den Statusblock schreiben. Liefert iOS HEIC, muss `lib/exif.ts` das Exif-Item aus dem
  ISO-BMFF-Container lesen (Block 3). Liefert es JPEG ohne EXIF, wird `lastModified` die Hauptquelle und der
  Dialog für Tag und Uhrzeit wichtiger. Dann den Nutzer fragen, ob das so reicht. **Erst danach weiter mit Block 3.**
  Blöcke 1 und 2 hängen nicht davon ab und dürfen vorher laufen.

## Daten

### shared: `packages/shared/src/progressPhotos.ts` (neu) und `schemas.ts`

```ts
// schemas.ts
/** The poses offered before the person changed the list (`settings.poses` null). */
export const DEFAULT_POSES = ['Vorne', 'Seite', 'Hinten', 'Doppelbizeps', 'Rücken', 'Beine', 'Frei'] as const;
export const MAX_POSES = 30;
/** A pose is its name; there are no keys and no "standard" poses apart from the default list. */
export const poseNameSchema = z.string().trim().min(1).max(30);

export const progressPhotoSchema = z.object({
  ...base,
  /** Local wall time of the shot, `yyyy-MM-ddTHH:mm`, no zone (what the camera showed). */
  takenAt: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/),
  /** The app day it counts for (created: `today(takenAt, dayStartHour)`; the time dialog sets it directly). */
  date: isoDateSchema,
  takenAtSource: z.enum(['exif', 'file', 'manual']),
  pose: poseNameSchema.nullable().default(null),
  mediaId: idSchema,
  thumbId: idSchema,
  width: z.number().int().positive().max(10_000),
  height: z.number().int().positive().max(10_000),
  bytes: z.number().int().positive(),
  purgedAt: z.number().int().nonnegative().nullable().default(null),
});
```

- In `SYNC_SCHEMAS` als `progressPhotos` eintragen. Keine feste Id (`requiredId` bleibt `null`).
- `settingsSchema`: `poses: z.array(poseNameSchema).max(MAX_POSES).nullable().default(null)`: die angebotenen
  Posen in ihrer Reihenfolge; `null` = `DEFAULT_POSES`. In `DEFAULT_SETTINGS` (`db/settings.ts`) `poses: null`.
  Die erste Änderung schreibt die ganze Liste (danach gilt nur sie, auch wenn `DEFAULT_POSES` sich ändert).
- `progressPhotos.ts` (pure, getestet):
  - `posesOf(settings)`: `settings.poses ?? DEFAULT_POSES`.
  - `samePose(a, b)`: Vergleich ohne Groß- und Kleinschreibung und Leerzeichen am Rand (wie `sameMealName`).
  - `posesInUse(photos, offered)`: für die Filter, unabhängig davon, ob eine Pose noch angeboten wird.
    Reihenfolge: zuerst die angebotenen in ihrer Reihenfolge, dann die übrigen vorkommenden alphabetisch.
  - `offeredPoses(offered, current)`: für die Auswahl am Foto. Die angebotenen Posen, dazu die aktuelle Pose des
    Fotos am Ende, wenn sie gelöscht ist (damit man sie sieht und abwählen kann).
  - `takenAtOf(date: Date): string`, `dateOfTakenAt(takenAt, dayStartHour)` (nutzt `today()` aus `dates.ts`).
  - `photoDays(photos)`: lebende Fotos nach `date` gebündelt, neuester Tag zuerst, innerhalb eines Tages nach
    `takenAt`. Typ `PhotoDay { date; photos }`.
  - `photoSeries(photos, pose: string | 'all')`: für Vergleich und Zeitraffer. `all` nimmt pro Tag das erste
    Foto, sonst alle Fotos der Pose, alt nach neu.
  - `nearestInSeries(series, date)`: das Foto mit dem kleinsten Abstand in Tagen (bei Gleichstand das frühere).
  - `downloadName(photo)`: `fleisch-teufel_<date>_<HHmm>[_<pose>].jpg`, Pose klein, Umlaute ersetzt
    (`ruecken`), alles andere gefaltet auf `[a-z0-9-]`.
- `reports.ts`: `weeklyKcal(rows: DailyRow[], opts: PeriodOptions)` gibt pro Woche (Montag bis Sonntag)
  `{ weekStart, avgKcal | null, budget | null, complete: number }` zurück. Ø nur über vollständige Tage
  (`isCompleteDay`), sonst über eingetragene, wie `periodStats`. `budget` aus `budgetAverage` derselben Tage.

### API

- `apps/api/src/db/schema.ts`:
  - `progressPhotos` mit `syncColumns()`, Spalten wie das Schema (`takenAt: text`, `date: date`,
    `takenAtSource: text`, `pose: text`, `mediaId`, `thumbId`, `width`, `height`, `bytes`, `purgedAt: bigint`),
    `syncExtras`, Index `(userId, date)`. In `syncTables` eintragen.
  - `settings.poses: jsonb().$type<string[]>()`.
  - `progressMedia` (nur Server): `userId` (FK cascade), `id`, `mime`, `bytes`, `data: bytea`, `createdAt`,
    Primärschlüssel `(userId, id)`.
  - Migration: `pnpm --filter @ft/api db:generate --name progress-photos`.
- `apps/api/src/routes/progressMedia.ts` (neu, unter `/api/progress-media`, `requireUser`):
  - `PUT /:id`: Grenze `MAX_PROGRESS_BYTES = 3.5 MB` (die globale 4-MB-Grenze in `app.ts` bleibt), `sniffImage`
    aus `routes/photos.ts`, nur `image/jpeg`. Idempotent (`onConflictDoNothing`). Obergrenze pro Konto
    `MEDIA_QUOTA_MB` (env, Standard 3 000): Summe `bytes` plus neue Datei darüber gibt 413 `media_quota`.
    Ratenbegrenzung 600 pro Stunde (100 Fotos sind 200 Uploads).
  - `HEAD /:id`: 200 wenn vorhanden, sonst 404.
  - `GET /:id`: wie bei `photos.ts` (`private, max-age=31536000, immutable`, `nosniff`), dazu
    `content-disposition: inline; filename="<downloadName>"`, wenn ein Datensatz das Medium als `mediaId` nennt.
  - `GET /archive.zip` (vor `/:id` registrieren): alle lebenden `progressPhotos` des Nutzers, Ordner `yyyy-MM/`,
    Dateiname `downloadName` (doppelte mit `_2`, `_3`), Methode STORE. Gestreamt: pro Foto eine Abfrage, nie
    alle Bytes gleichzeitig im Speicher. `content-disposition: attachment;
filename="fleisch-teufel_fortschrittsfotos_<heute>.zip"`.
  - `apps/api/src/zip.ts` (neu, ohne Abhängigkeit): `zipStream(entries: AsyncIterable<{ name; date; bytes }>)`
    schreibt Local File Header, Daten, Data Descriptor und am Ende das Central Directory. CRC32 mit `zlib.crc32`
    (Node 22). Dateidatum im DOS-Format aus `takenAt`. Kein ZIP64 (Grenze 4 GB): `MEDIA_QUOTA_MB` über 3 500
    beim Start ablehnen.
  - In `app.ts` registrieren: `app.route('/api/progress-media', progressMediaRoutes(deps))`.
- `maintenance.ts`: `cleanupProgressMedia(db)`: löscht Medien älter als `PHOTO_GRACE_MS`, die kein
  `progress_photos`-Datensatz mit `purged_at is null` (Tombstones zählen mit, für den Papierkorb) als `media_id`
  oder `thumb_id` nennt. Ein endgültig gelöschtes Foto gibt seine Medien also frei. In den täglichen Lauf und
  dessen Log-Zeile aufnehmen.
- Konto löschen läuft über `cascade`, nur im Test prüfen.
- `.env.example` und README: `MEDIA_QUOTA_MB`.

### Gerät (Dexie v8, `apps/web/src/db/dexie.ts`)

```ts
// v8: progress photos (synced) and their media on this device (bytes, upload state).
this.version(8).stores({ progressPhotos: 'id, date', progressMedia: 'id, uploaded, photoId' });
```

```ts
// apps/web/src/db/progressMedia.ts (neu, ohne `@/`-Importe)
export interface LocalProgressMedia {
  id: string;
  /** The record it belongs to (thumb and full share it). */
  photoId: string;
  role: 'full' | 'thumb';
  /** Bytes as ArrayBuffer (never a Blob, WebKit); removed from a full image LOCAL_FULL_KEEP_MS after upload. */
  bytes?: ArrayBuffer;
  type: string;
  /** 0 waiting, 1 on the server, 2 refused for good. */
  uploaded: 0 | 1 | 2;
  uploadedAt?: number;
  createdAt: number;
}
```

- `uploadPendingProgressMedia(db, fetch)`: wie `uploadPendingPhotos` (gleiche Fehlerbehandlung: 413/415/400
  endgültig, 401 bricht ab, sonst weiter mit dem nächsten). Thumb vor Full, damit andere Geräte früh etwas
  sehen. Setzt `uploadedAt`. Meldet das gerade gesendete Medium über einen kleinen Modulzustand
  (`subscribeUploading`, `currentUpload()`), den die Seite „Fotos hochladen“ liest.
- `SyncEngine.push`: nach `uploadPendingPhotos` auch `uploadPendingProgressMedia`. Fehler wie bei den Fotos
  melden, den Push der Datensätze nie blockieren. Fremde Geräte, die ein Medium noch nicht finden (404), zeigen
  den Platzhalter (siehe `ProgressImage`).
- `pruneProgressMedia(db, now)`: entfernt `bytes` von Full-Medien mit `uploaded = 1` und
  `uploadedAt < now - LOCAL_FULL_KEEP_MS` (der Eintrag bleibt ohne Bytes). Thumbs nie. Medien eines endgültig
  gelöschten Fotos (`purgedAt`) ganz. Läuft dort, wo `pruneLocalPhotos` läuft.
- Epoche (`sync/`, Stelle mit `db.photos.where('uploaded').equals(1).modify({ uploaded: 0 })`, Transaktion um
  `db.progressMedia` erweitern): Medien mit `uploaded = 1` **und** Bytes auf 0 setzen. Medien ohne Bytes bleiben 1.
  In `docs/sync.md` festhalten: Fotos, deren Full-Bild das Handy schon gelöscht hat, sind nach einem
  Zurückspielen nur so weit da, wie der Snapshot sie enthält.
- `PURGEABLE_TABLES` in `write.ts` um `progressPhotos` ergänzen.
- `db/backup.ts`: nimmt die Tabelle über `SYNC_TABLES` automatisch mit (nur Datensätze, keine Bytes).

### Gerät: Schreiben (`apps/web/src/db/progressPhotos.ts`, neu, ohne `@/`)

- `addProgressPhoto(db, { full, thumb, width, height, takenAt, takenAtSource, dayStartHour })`: eine Transaktion
  über `progressPhotos`, `progressMedia`, `outbox`: zwei Medien (`uuidv7`), Datensatz über `saveRecord`. Gibt die
  Id zurück.
- `setPhotoTime(db, id, { date, takenAt })`: `patchRecord` mit `takenAtSource: 'manual'`.
- `setPhotoPose(db, id, pose)`: `patchRecord`.
- `removePhotos(db, ids)` / `restorePhotos(db, ids)`: `deleteRecord` / `restoreRecord` in einer Transaktion
  (für Rückgängig).
- `addPose(db, name)`: hängt an `posesOf(settings)` an (`saveSettings(db, { poses })`), eine schon vorhandene
  (`samePose`) wird nicht doppelt aufgenommen. Wer eine gelöschte Pose zurück will, legt sie mit dem Namen
  wieder an.
- `removePose(db, name)`: nimmt sie aus der Liste. Eine leere Liste bleibt `[]` (nicht `null`, sonst kämen die
  Vorgaben zurück).
- Keines davon ändert Fotos. Ein Foto speichert den Namen; ein Foto mit „hinten“ und die Pose „Hinten“ gelten
  über `samePose` als dieselbe.
- `progressPhotoSaved(db, photo): Promise<boolean>`: beide Medien `uploaded = 1` (oder kein lokaler Eintrag, dann
  kam das Foto von anderswo) und kein Ausgangseintrag `progressPhotos:<id>`.
- Lesen über `useLiveQuery` in `features/progress/photos/hooks.ts`: `useProgressPhotos()` (lebend, sortiert),
  `usePhotoDays()`, `useProgressPhoto(id)`, `useSavedState(ids)`.

### Gerät: Bilder holen (`features/progress/photos/ProgressImage.tsx`)

- `ProgressImage({ photo, size: 'thumb' | 'full', blurred?, className, alt })`:
  - `thumb`: Bytes aus `progressMedia`. Fehlen sie, `GET /api/progress-media/<thumbId>`, als neuer Eintrag
    (`role: 'thumb'`, `uploaded: 1`) speichern. Offline oder 404: neutraler Platzhalter (Fläche `bg-muted`, Symbol
    `ImageOff`), 404 wird nach 10 Minuten erneut versucht.
  - `full`: lokale Bytes, wenn noch da, sonst direkt `<img src="/api/progress-media/<mediaId>">` (gleicher
    Ursprung, Cookie, HTTP-Cache unveränderlich). Bis es geladen ist und offline: das Vorschaubild.
  - Object URLs nur über `useObjectUrl(blob, key)`.
  - `blurred`: `filter: blur(12px)` plus `scale(1.15)` in einem `overflow-hidden`-Rahmen, `aria-label` „Foto
    verborgen“.

## Hochladen (Handy)

`features/progress/photos/upload.ts` (Ablauf) und `lib/exif.ts` (Parser, pure, ohne DOM):

1. „+“ im Abschnitt Fotos (oder auf „Alle Fotos“) öffnet ein verstecktes
   `<input type="file" accept="image/*" multiple>` und navigiert danach zu `/progress/photos/upload`.
2. Die gewählten Dateien laufen **nacheinander** (iOS hat wenig Speicher) durch `prepareProgressPhoto(file)`:
   - `readTakenAt(file)`: die ersten 256 KB lesen, `parseExifDate(bytes)` (JPEG APP1, nach dem Ergebnis von Block 0
     auch HEIC: ISO-BMFF `iinf`/`iloc` → Exif-Item). Ergebnis `{ takenAt, source: 'exif' }`, sonst
     `{ takenAt: takenAtOf(new Date(file.lastModified)), source: 'file' }`.
   - `compressImage(file, IMAGE_PRESETS.progress)` mit dem neuen Preset `{ maxSide: 2560, quality: 0.88 }`.
     `fitSize(w, h, preset)` bekommt `maxSide` als Alternative zu `maxPixels` und 1080p (bestehende Presets
     unverändert, Test für beide Fälle). Liegt das Ergebnis über `MAX_PROGRESS_BYTES`, noch einmal mit Qualität
     0,8, dann 0,7.
   - `writeExifDate(jpeg, takenAt)` (`lib/exif.ts`): fügt nach SOI ein APP1-Segment ein: TIFF little endian,
     IFD0 mit `Orientation = 1` und Zeiger auf die Exif-IFD, darin `DateTimeOriginal` (`yyyy:MM:dd HH:mm:00`).
     Der Canvas hat das Bild schon gedreht, deshalb Orientation 1. So sortieren heruntergeladene Fotos in jeder
     Galerie richtig.
   - Vorschaubild `IMAGE_PRESETS.progressThumb = { maxSide: 640, quality: 0.8 }`.
   - `addProgressPhoto` mit `dayStartHour()` aus `lib/day.ts`.
3. Danach den Sync anstoßen (vorhandener Auslöser des Sync-Laufs). Die Seite liest den Zustand nur aus Dexie und
   `currentUpload()`: „wartet“, unbestimmter Balken für das Foto, das gerade gesendet wird, „Gesichert“. Das Mockup
   zeigt Prozent, ein `fetch` meldet aber keinen Upload-Fortschritt: **unbestimmter Balken statt Prozent**
   (Abweichung vom Mockup, im Statusblock nennen). Fehler bleiben „wartet“; der nächste Sync versucht es neu.
4. Die Seite ist ein normaler Verlauf-Schritt. Zurück führt zu Fortschritt; das Hochladen läuft weiter, solange
   die App offen ist (Sync-Lauf), und nach dem nächsten Start weiter.

## Oberfläche

### Element → Vorbild (verbindlich, Regel „gleiche Funktion, gleiches Aussehen“)

| Neues Element                             | Vorbild                                                                                                                                                                                                       |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Abschnitt „Fotos“ auf Fortschritt         | `Section` mit Titel und Kopf-Aktionen (ghost icon), Fußzeile `FooterRow icon="right"` „Alle Fotos (N)“                                                                                                        |
| Waagerechte Reihe der Tage                | **ohne genaues Vorbild**: Kacheln 76 × 101 px mit `choiceHoverClass`, `overflow-x-auto`; im Statusblock nennen                                                                                                |
| Auge zum Aufdecken                        | Kopfsymbol `Eye`/`EyeOff`, ghost icon wie `PasteButton`                                                                                                                                                       |
| Listen „Fotos hochladen“, „Alle Fotos“    | Listen wie `MealsPage` (`rowWithLinkClass`, `ul` mit `divide-y`)                                                                                                                                              |
| Löschen eines Tages                       | `SwipeToDelete` mit Rückgängig-Toast                                                                                                                                                                          |
| Abzeichen „Gesichert“, „Dateidatum“, Pose | `Badge variant="secondary"` wie „geändert“; „Gesichert“ mit `Check` in `--good-text`                                                                                                                          |
| Tag und Uhrzeit antippen                  | `InlineTarget` wie `MealStamp`                                                                                                                                                                                |
| Dialog „Tag und Uhrzeit“                  | `MealTimeDialog` (drei `Wheel`: Tag, Stunde, Minute), Knöpfe in `DialogFooter`                                                                                                                                |
| Posen                                     | Chips wie die Hinweis-Chips der Analyse, „+ Pose“ als gestrichelter Chip (`dashedAddClass`)                                                                                                                   |
| Neue Pose                                 | `NameDialog` wie „Eigener Name“ in `MealNameMenu`, Titel „Neue Pose“                                                                                                                                          |
| Seite „Posen“ unter Mehr                  | `MealNamesPage`, Abschnitt „Eigene Namen“ (Zeilen `min-h-12`, ghost icon `Trash2` in `text-destructive`, `ConfirmDialog`); Zeile auf `/more` wie „Mahlzeiten-Namen“                                           |
| „Pose hinzufügen“                         | gestrichelter Knopf `dashedAddClass` wie „Mahlzeit hinzufügen“                                                                                                                                                |
| Teilen, Herunterladen                     | `shareOrDownloadFile` aus `features/reports/export.ts`                                                                                                                                                        |
| Papierkorb                                | neuer Abschnitt „Fotos“ in `/settings/trash` wie „Gewichte“                                                                                                                                                   |
| Breite Seite                              | `Page` mit neuer Eigenschaft `wide` (`max-w-7xl`)                                                                                                                                                             |
| Ansichten und Zeitraum                    | `ToggleGroup` wie der Zeitraum über dem Gewichtsdiagramm                                                                                                                                                      |
| Kennzahlen                                | Kennzahlenkarte von `/progress` (vier statt drei Spalten)                                                                                                                                                     |
| Diagramme                                 | eigenes SVG nach `ForecastChart` (`niceRange`, `tickStep`, graue Fläche wie `CHART_REGION`, Cursorlinie `--muted-foreground`, Legende `LegendRow`, dafür aus `ForecastChart.tsx` in eine eigene Datei ziehen) |
| Großansicht                               | dunkle Fläche in der Seite, keine eigene Route (`foto` als Suchparameter)                                                                                                                                     |

### Handy (Mockup Bilder 1 bis 6)

- **Fortschritt** (`ProgressPage`): neue Komponente `ProgressPhotosSection` **als letzter Abschnitt** unter
  „Einträge“. Pro Tag (`photoDays`) eine Kachel mit dem ersten Foto, darunter `fmtDayShort`, „· N“ bei mehreren,
  und das Trendgewicht des Tages (`exponentialTrend`, wie die Kopfzahl). Neueste links. Ohne Fotos zeigt der
  Abschnitt nur Kopf und „+“. Tipp auf eine Kachel öffnet das erste Foto des Tages. Auch auf Fortschritt ohne
  Gewichte (leerer Zustand) erscheint der Abschnitt.
- **Unscharf**: `features/progress/photos/reveal.ts` hält „aufgedeckt“ als Modulzustand
  (`useSyncExternalStore`), gemeinsam für Fortschritt, „Fotos hochladen“, „Alle Fotos“ und den Papierkorb. Es
  wird bei `visibilitychange` nach `hidden` zurückgesetzt. Die Seite eines einzelnen Fotos zeigt immer offen
  (bewusst angetippt). Auf dem Rechner (`/progress/verlauf`) nie unscharf.
- **Fotos hochladen** (`/progress/photos/upload`): die Fotos, die noch nicht gesichert sind, plus die dieser
  Sitzung, neueste zuerst. Zeile: Vorschaubild (unscharf nach Zustand), Tag und Uhrzeit, Abzeichen (Pose wenn
  gesetzt, „Dateidatum“ bei `source: 'file'`, „Gesichert“) oder „wartet“ mit Balken. Tipp öffnet das Foto. Unter
  der Liste „N von M gesichert“. Footer-Knopf „Weitere Fotos“ (öffnet die Auswahl wieder); das Mockup zeigt dort
  „Wird hochgeladen …“, das wäre ein Knopf ohne Funktion (Abweichung, nennen).
- **Foto** (`/progress/photos/$photoId`): Bild `full` (3:4-Rahmen, `object-contain`), darunter Tag und Uhrzeit als
  `InlineTarget` (öffnet `PhotoTimeDialog`), rechts „Gesichert“. Gewicht des Tages (wenn gewogen) und Trend.
  Posen-Chips aus `offeredPoses` (Tipp setzt, erneuter Tipp auf die aktive Pose entfernt sie), „+ Pose“ (legt
  sie an und setzt sie gleich am Foto). Hat der Tag mehrere Fotos, darunter eine Reihe kleiner Vorschaubilder zum
  Wechseln (`replace` in der URL). „Teilen“ und „Herunterladen“ (Bytes lokal oder `fetch` des Mediums;
  Dateiname `downloadName`). Kopf: Papierkorb, löscht mit Rückgängig-Toast und geht zurück (`goBackOr`).
  Unbekannte Id: `NotFoundPage`.
- **PhotoTimeDialog** (`features/progress/photos/PhotoTimeDialog.tsx`): Struktur wie `MealTimeDialog`: Rad „Tag“
  (60 Tage vor bis 7 Tage nach dem aktuellen Tag, Beschriftung `fmtWeekdayShort` + `fmtDayShort`), Rad Stunde, Rad
  Minute. Zeile darunter „Laut Foto: <Tag>, <Uhrzeit>“, solange die gespeicherte Quelle `exif` oder `file` ist
  (Information über die Daten). „Übernehmen“ (aktiv nur mit Änderung) setzt `date` = gewählter Tag und `takenAt` =
  gewählter Tag plus Zeit (`setPhotoTime`). Kein „Nacht auf …“: der Tag ist frei wählbar. Die ursprüngliche
  Aufnahmezeit geht beim ersten Ändern verloren (kein eigenes Feld; im Statusblock nennen, falls das stört).
- **Posen** (Mehr → „Posen“, `/settings/poses`, `features/more/PosesPage.tsx`, Mockup Bild 7): **ein** Abschnitt
  „Posen“ mit allen angebotenen Posen in ihrer Reihenfolge, je Papierkorb, darunter „Pose hinzufügen“
  (`NameDialog`). Keine Trennung in Standard und eigene, kein Abschnitt für gelöschte Posen. Ist die Liste leer,
  steht nur „Pose hinzufügen“ da. Löschen fragt mit `ConfirmDialog` („„<Pose>“ löschen?“, Folge: „Fotos mit dieser Pose behalten
  sie.“, das ist eine Folge der Aktion und erlaubt). Jede Änderung wird sofort gespeichert (wie das Löschen eigener
  Mahlzeitnamen), kein Footer. Auf `/more` steht die Zeile unter „Mahlzeiten-Namen“; Hinweis rechts nur, wenn
  die Liste von `DEFAULT_POSES` abweicht: die Anzahl („N Posen“). Eine Teufel-Zeichnung für die Zeile gibt es nicht:
  `lucide` `PersonStanding` in beiden Modi und im Statusblock nennen (der Nutzer entscheidet, ob eine Zeichnung
  dazukommt).
- **Alle Fotos** (`/progress/photos`): Kopf Auge und „+“, Liste nach Tagen: bis zu drei Vorschaubilder, Tag,
  „N Fotos · <Trend>“. Wischen löscht alle Fotos des Tages (Rückgängig). Tipp öffnet das erste Foto.
- **Papierkorb**: Abschnitt „Fotos“ (`trashedProgressPhotos`), Zeilen mit unscharfem Vorschaubild, Tag und
  Uhrzeit; „Wiederherstellen“, „Endgültig löschen“ wie die anderen Abschnitte, `matchesTrash` auf Tag und Pose.
- **Router** (`app/router.tsx`): `/settings/poses`, `/progress/photos`, `/progress/photos/upload`, `/progress/photos/$photoId`,
  `/progress/verlauf` (Suchparameter unten). Keine Tableiste auf diesen Seiten.

### Rechner (Mockup A bis E)

- **Einstieg**: `hooks/useMediaQuery.ts` (neu, `useSyncExternalStore` über `matchMedia`). `ProgressPage` zeigt im
  Kopf vor „+“ das Symbol `Monitor` mit `aria-label="Großansicht"`, wenn `(min-width: 1024px)` zutrifft; Link
  auf `/progress/verlauf`.
- **Route** `/progress/verlauf`, Suchparameter (alle optional, `clean()`): `view` (`verlauf` | `vergleich` |
  `zeitraffer` | `galerie`, Standard `verlauf`), `range` (`1m` | `3m` | `6m` | `1j` | `alles`, Standard `6m`),
  `pose`, `a`, `b` (Foto-Ids), `foto` (Großansicht). Ansichten und Zeitraum wechseln mit `replace`, `foto` mit
  `push` (zurück schließt die Großansicht).
- **Seite** `features/progress/verlauf/VerlaufPage.tsx` mit `Page wide`, Kopf: zurück, „Verlauf“, Ansichten
  (`ToggleGroup`, Symbole wie im Mockup), Zeitraum (nur bei Verlauf und Galerie sichtbar), „Fotos hochladen“
  (gleicher Ablauf wie am Handy, danach bleibt man auf der Seite).
- **Daten** `features/progress/verlauf/useVerlaufData.ts` (ein `useLiveQuery`): Gewichte, `exponentialTrend`,
  Kreatin-Phasen (`settings.waterPhases`, `phaseSpan`), Prognose (`useWeightModel(true)` und
  `forecastChartModel`: die Prognose des heutigen Tages mit innerem Band, `aheadDaysFor`), `dailyRows` über den
  Zeitraum (Tagebuch, Trainings, Ziele, Notizen, `mealRecordsFor`) und daraus `weeklyKcal`, Fotos.
- **A Verlauf** (`VerlaufView.tsx`, Modell `verlaufChart.ts` pure und getestet):
  - Kennzahlen: Trend (darunter letzte Wiegung), Veränderung im Zeitraum (Trend erster gegen letzter Tag;
    `--good-text`, wenn die Richtung zum Ziel passt, sonst neutral), Trend pro Woche (wie `/progress`,
    „30 Tage, ohne Kreatin-Phase“ wenn zutreffend), Fotos (Anzahl, „an N Tagen“).
  - Gewichtsdiagramm (SVG, `viewBox` 900 × 420): oben die Fotoleiste mit `<image href>` der Vorschaubilder
    (42 × 56, gerundet über `clipPath`), Zahl der Fotos des Tages als Plakette, gestrichelte Linie zum Punkt auf
    der Trendlinie. Ist der Abstand zweier Tage kleiner als 50 px, bekommt nur der erste ein Bild, die Punkte
    bleiben. Darunter Wiegungen (Punkte), Trend (Linie), Kreatin-Phasen (graue Fläche), Prognose 14 Tage
    (gestrichelt, Band), Linie „heute“.
  - Maus über dem Diagramm wählt den Tag (Cursorlinie, Punkt). Klick hält ihn fest (Plakette „festgehalten“),
    erneuter Klick löst. Klick auf ein Vorschaubild hält dessen Tag fest. Pfeiltasten verschieben den Tag
    (`role="slider"`, wie `ForecastChart`).
  - Rechte Spalte (`DayPhotoPanel`): Foto des gewählten Tages oder das letzte davor, Tag und Uhrzeit, „Foto vor N
    Tagen“, die Fotos des Tages als kleine Bilder zum Wechseln (die gewählte Pose bleibt beim Wechsel des Tages,
    wenn es sie gibt), dazu Tag im Diagramm, Gewicht, Trend, seit Beginn, Ø kcal der Woche gegen Budget, Pose.
    Klick auf das große Bild öffnet die Großansicht (E); solange E nicht gebaut ist, ist es kein Link.
  - Kalorien pro Woche: Balken (grün im Budget, rot darüber, `--good`/`--over`), Budgetlinie, gleiche x-Achse,
    gleiche Cursorlinie, Kreatin-Fläche.
- **B Vergleich** (`CompareView.tsx`): Posen-Chips („Alle“ und `posesInUse`), Modus „Nebeneinander“ und
  „Schieber“. Vorwahl A = erstes, B = letztes Foto der Serie (`photoSeries`), oder `a`/`b` aus der URL.
  Nebeneinander: zwei Bilder (`full`), darunter Tag, Uhrzeit, Trend und gewogenes Gewicht; Mitte: Differenz im
  Trend, Tage, Ø kcal am Tag des Zeitraums (`periodStats`), kg pro Woche. Schieber: beide Bilder übereinander,
  das spätere mit `clip-path: inset(0 0 0 X%)`, Griff mit Pointer Capture, Pfeiltasten bewegen ihn um 5 %.
  Kleines Diagramm darunter: Trend über alles, Punkte der Serie, Marken A und B ziehbar (rasten auf
  `nearestInSeries`), Fläche dazwischen. Die Wahl landet in `a`/`b` (`replace`).
- **C Zeitraffer** (`TimelapseView.tsx`): Bühne 3:4 mit Tag, Trend und Veränderung über dem Bild, Abspielen und
  Anhalten, Schieber, „N / M“, Tempo (langsam 1 200 ms, normal 600 ms, schnell 250 ms), Pose (Select mit „Alle“
  und `posesInUse`). Rechts die Gewichtskurve: bis zum gezeigten Foto kräftig, danach blass, Punkte der Serie,
  das gezeigte hervorgehoben, Kreatin-Fläche. Vorab werden alle `full`-Bilder der Serie geladen (`new Image()`,
  höchstens vier gleichzeitig); bis dahin zeigt die Bühne das Vorschaubild. Überblendung 350 ms
  (`prefers-reduced-motion`: ohne). Der Timer läuft in einem Effekt mit `setInterval` und hält an, wenn die
  Ansicht wechselt oder das Ende erreicht ist. Kein Export.
- **D Galerie** (`GalleryView.tsx`): Posen-Chips, Knopf „Alle herunterladen“ (Link auf
  `/api/progress-media/archive.zip`, `download`), Monate (neuester zuerst) mit Anzahl und Gewichtsspanne,
  Kacheln (`grid-template-columns: repeat(auto-fill, minmax(132px, 1fr))`) mit Bild, Tag und Uhrzeit, Gewicht,
  Pose. Klick öffnet die Großansicht. Zeitraum gilt auch hier.
- **E Großansicht** (`Lightbox.tsx`, Block 9, optional): ersetzt den Inhalt der Seite wie im Mockup, Bild `full`,
  Pfeile links und rechts, Pfeiltasten, Esc schließt (`navigate` zurück), Filmstreifen unten, rechts Tag,
  Uhrzeit, Pose, Gewicht, Trend, Größe, „Gesichert“, „Tag und Uhrzeit ändern“ (`PhotoTimeDialog`),
  Herunterladen, Teilen, Löschen (Rückgängig-Toast, springt zum nächsten Foto).

### Was die Fotos nicht tun

Kein Weg zu `/api/ai/*` oder zum Assistenten (`contextFor` liest die Tabelle nicht), nicht im Tagesbild, in den
CSV-Dateien oder Berichten. Der Service Worker cacht keine API-Antworten (bleibt so).

## Texte (alle Deutsch, keine Erklärsätze)

Abschnitt „Fotos“, „Alle Fotos (N)“, „Fotos hochladen“, „Weitere Fotos“, „wartet“, „Gesichert“, „Dateidatum“,
„N von M gesichert“, „Foto“, „Tag und Uhrzeit“, „Laut Foto: …“, „Übernehmen“, „Neue Pose“, „+ Pose“,
„Teilen“, „Herunterladen“, „Posen“, „Pose hinzufügen“, „„<Pose>“ löschen?“, „Fotos mit dieser Pose behalten sie.“, Toast „Foto gelöscht“ / „N Fotos gelöscht“ mit „Rückgängig“, „Großansicht“,
„Verlauf“, „Vergleich“, „Zeitraffer“, „Galerie“, „Nebeneinander“, „Schieber“, „Alle“, „Alle herunterladen“,
„festgehalten“, „Foto vor N Tagen“, „Kalorien pro Woche“, „Ø am Tag gegen Budget“, „im Budget“, „darüber“,
„Budget“, Fehler-Toast bei Quota: „Speicher für Fotos voll“ (`errorMessage` um `media_quota` ergänzen).

## Tests

- shared: `progressPhotos.test.ts` (`posesOf`, `samePose`, `posesInUse` mit nicht mehr
  angebotenen Posen, `offeredPoses` mit einer gelöschten aktuellen Pose, `photoDays`, `photoSeries`, `nearestInSeries`,
  `dateOfTakenAt` mit Tagesbeginn 0 und 5, `downloadName` mit Umlauten), `reports.test.ts` (`weeklyKcal`),
  Schema (`takenAt`-Format, `pose` null).
- web: `lib/exif.test.ts` mit kleinen selbst erzeugten Dateien in `apps/web/test/fixtures/exif/` (JPEG mit
  EXIF-Datum und Offset, JPEG ohne EXIF, nach Block 0 ggf. HEIC; nie Fotos des Nutzers), `writeExifDate` hin und
  zurück, `fitSize` mit `maxSide`, `verlaufChart.test.ts` (Skalen, Ausdünnen der Bilder, Tag aus der
  Mausposition), `reveal` (Zurücksetzen bei hidden).
- API: `progress-media.test.ts`: PUT, idempotent, kein JPEG 415, zu groß 413, Quota 413 `media_quota`, fremder
  Nutzer 404, HEAD, GET mit Dateiname, ZIP (kleiner ZIP-Leser im Test: Einträge, Namen, CRC), Hauswartung (Grace,
  Tombstone hält, `purgedAt` gibt frei), Konto löschen entfernt alles. `sync.test.ts`: Round-trip `progressPhotos`
  und `settings.poses` (auch `[]`). Gerät gegen Server (wie die Tests zu `db/photos.ts`): Medien vor Datensatz, 401
  bricht ab, Epoche setzt nur Medien mit Bytes zurück, `pruneProgressMedia` nach 14 Tagen.
- E2E `chromium-iphone` (`e2e/progress-photos.spec.ts`): Fixture-JPEG über `setInputFiles` hochladen, Seite
  „Fotos hochladen“ zeigt „Gesichert“, Abschnitt auf Fortschritt unscharf, Auge deckt auf, Foto öffnen, Tag und
  Uhrzeit ändern (Rad mit Touch-Ereignissen), Pose setzen, neue Pose über „+ Pose“ anlegen, löschen und Rückgängig; Mehr → Posen: „Hinten“ löschen, am Foto
  nicht mehr angeboten, ein Foto mit „Hinten“ zeigt die Pose weiter und im Filter am Rechner bleibt sie.
- E2E neues Projekt `chromium-desktop` (1440 × 900, `testMatch: /desktop-/`) in `playwright.config.ts`;
  `chromium-iphone` ignoriert diese Dateien: `e2e/desktop-verlauf.spec.ts`: Symbol „Großansicht“ nur breit,
  Ansichten wechseln, Maus über dem Diagramm wechselt das Foto, Klick hält fest, Vergleich im Modus Schieber
  (Griff ziehen), Zeitraffer spielt bis zum Ende, Galerie öffnet die Großansicht, Pfeiltaste, Esc.

## Blöcke (je ein Commit, je `pnpm lint`, `pnpm typecheck`, `pnpm test`)

0. EXIF-Testseite auf der Vorschauseite, Nutzer testen lassen, Ergebnis abwarten (Blöcke 1 und 2 dürfen
   inzwischen laufen). Die Testseite gehört nicht ins Repo.
1. shared: Schema `progressPhotos`, `settings.poses`, `progressPhotos.ts`, `weeklyKcal`, Tests.
2. API: Tabellen, Migration, `routes/progressMedia.ts`, `zip.ts`, Hauswartung, Quota, `.env.example`, Tests.
3. Gerät: Dexie v8, `db/progressMedia.ts`, `db/progressPhotos.ts`, Upload im `SyncEngine.push`, Epoche,
   Aufräumen, `PURGEABLE_TABLES`, `lib/exif.ts`, Presets und `fitSize`, Tests.
4. Handy: `ProgressImage`, `reveal`, Abschnitt auf Fortschritt, Hochladen, Foto, `PhotoTimeDialog`, Posen und
   „+ Pose“, Seite „Posen“ unter Mehr, Alle Fotos, Papierkorb, Router, E2E `progress-photos.spec.ts`.
5. Rechner: `useMediaQuery`, `Page wide`, Route, `useVerlaufData`, Ansicht A mit beiden Diagrammen.
6. B Vergleich.
7. C Zeitraffer.
8. D Galerie und ZIP-Knopf, E2E `desktop-verlauf.spec.ts` (ohne Großansicht).
9. E Großansicht (optional: bauen, wenn bis hierhin nichts offen ist; sonst im Statusblock als offen melden).
10. `CLAUDE.md` (ein Absatz „Fortschrittsfotos“ und einer „Verlauf am Rechner“ im Stil der anderen),
    `docs/sync.md` (Tabelle, Medien, Epoche), README (`MEDIA_QUOTA_MB`), Statusblock.

## Ablauf für Opus 5.5

1. „Vor dem Start lesen“ abarbeiten, das Mockup v3 im Browser ansehen
   (`http://localhost:5173/fleisch-teufel-mockups/fortschrittsfotos.html` im Container).
2. Block 0 bauen, dem Nutzer den Link `http://10.69.69.230:25591/fleisch-teufel-mockups/exif-test.html` geben und
   um die Screenshots bitten. Währenddessen Blöcke 1 und 2.
3. Blöcke 3 bis 10 der Reihe nach. Jede Abweichung von Plan oder Mockup (unbestimmter Balken statt Prozent,
   Footer-Knopf „Weitere Fotos“, 14 Tage lokales Full-Bild, Reihe ohne genaues Vorbild, Aufnahmezeit nach dem
   Ändern verloren) im Statusblock festhalten, nicht still entscheiden. Bei echten Zweifeln fragen.
4. Interaktive Teile (Rad, Schieber, Diagramm-Maus, Zeitraffer) mit echten Touch- und Maus-Ereignissen prüfen,
   nicht nur mit Screenshots.
5. Nicht pushen, bevor der Nutzer es sagt. Vor dem Ausrollen einen ZFS-Snapshot des Datasets `fleisch-teufel`
   anlegen (neue Migration). Am Dockge-Stack ändert sich nichts.
6. Am Ende Memory-Datei `fortschrittsfotos-plan.md` und die Zeile in `MEMORY.md` aktualisieren.

## Statusblock

Umgesetzt am 2026-12-18 von Opus 5.5 in einer Sitzung, ohne Rückfragen (Auftrag des Nutzers: alles selbst
entscheiden, danach pushen und ausrollen). Blöcke 1 bis 10 vollständig, auch E (Großansicht). Commits
`e9a0e40` (shared), `d1f16cc` (API), `739921e` (Gerät), `e7dd231` (Handy), `3c48c29` (A Verlauf), `4b57560` (B
Vergleich), `73b374e` (C Zeitraffer), `1b0bccb` (D Galerie), `e9d8e70` (E Großansicht, Desktop-E2E), danach Doku.

Abweichungen und eigene Entscheidungen:

- **Block 0 entfiel**: kein EXIF-Test auf dem iPhone (der Nutzer wollte keine Rückfragen). `lib/exif.ts` liest
  deshalb JPEG **und** HEIC (ISO-BMFF `meta`/`iinf`/`iloc`, Exif-Item), Rückfall ist `lastModified` der Datei
  (Abzeichen „Dateidatum“). Getestet nur mit selbst erzeugten Dateien. **Am iPhone prüfen**: ob Safari beim
  Auswählen aus der Mediathek das Originaldatum mitgibt (sonst zeigen alle Fotos „Dateidatum“ mit der Zeit der
  Auswahl).
- Fortschritt beim Hochladen ist ein unbestimmter Balken (`.upload-bar`), kein Prozentwert (`fetch` meldet
  keinen Upload-Fortschritt).
- Fußknopf der Seite „Fotos hochladen“ ist immer „Weitere Fotos“ (statt „Wird hochgeladen …“ im Mockup); der
  Stand steht darüber („N von M gesichert“).
- Das Handy behält das große Bild 14 Tage nach dem Hochladen (`LOCAL_FULL_KEEP_MS`), danach nur das
  Vorschaubild.
- Die waagerechte Reihe der Tage auf Fortschritt hat kein genaues Vorbild in der App (Kacheln 76 × 101 px mit
  `choiceHoverClass`).
- Nach dem ersten Ändern von Tag und Uhrzeit ist die ursprüngliche Aufnahmezeit im Datensatz weg
  (`takenAtSource: manual`); der Dialog zeigt „Laut Foto“ nur solange die Zeit aus dem Foto stammt.
- EXIF beim Herunterladen: das Gerät schreibt beim Herunterladen und Teilen die aktuelle Zeit des Fotos ins
  EXIF (`writeExifDate` ersetzt den alten Block). Das ZIP vom Server enthält die Bilder wie hochgeladen: ihr EXIF
  trägt die Zeit beim Hochladen, der Dateiname die aktuelle.
- Die Fotoseiten am Handy haben keine Tab-Leiste (das Mockup zeigte eine auf Bild 1, die Unterseiten sind wie
  alle Unterseiten der App ohne).
- ZIP: die Größen stehen im lokalen Kopf (das Archiv wird je Bild erst nach dem Lesen aus PostgreSQL
  geschrieben), kein Data Descriptor; ohne ZIP64, deshalb höchstens 3 500 MB Quota.
- Zeile „Posen“ unter Mehr: Symbol `PersonStanding` in beiden Icon-Modi (es gibt keine Teufel-Zeichnung dafür).
- Der Papierkorb zeigt den Abschnitt „Fotos“ immer (leer: „Keine gelöschten Fotos“), mit dem Auge wie auf
  Fortschritt.
- Quota voll: ein Toast „Speicher für Fotos voll“ (`onMediaQuota`), die Bilder bleiben auf dem Gerät abgelehnt
  (`uploaded: 2`) und das Foto ohne „Gesichert“.
- Rechner: Ansichten und Zeitraum sitzen rechts im Kopf (das Mockup zeigte die Ansichten in der Mitte). Der
  Zeitraffer schaltet mit einem `setTimeout` je Bild statt `setInterval` (gleiches Verhalten, das letzte Bild
  steht noch einen Takt). Die Wahl „Nebeneinander“/„Schieber“ steht nicht in der URL.
- Die Großansicht blättert in der Galerie durch die Fotos der Galerie (Zeitraum und Pose), sonst durch alle
  Fotos; geöffnet wird sie aus der Galerie, dem großen Bild der rechten Spalte im Verlauf und den Bildern im
  Vergleich (Nebeneinander). Ein Klick auf ein Vorschaubild der Fotoleiste hält dessen Tag fest (wie geplant).
- Der Monitor-Link „Großansicht“ erscheint ab 1 024 px Fensterbreite; die Seite selbst ist auch schmaler
  erreichbar, aber nicht dafür gebaut.
