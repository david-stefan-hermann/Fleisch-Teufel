# Progress photos and the history view

The person can keep body photos (front, side, back or own poses) to see change over time. Photos are stored on the
device and uploaded to the server, blurred on the phone until revealed, and never leave the app otherwise (no AI, no
day image, no reports). On a computer a wide history view lays photos, weight and calories side by side, with a
comparison, a time lapse and a gallery.

Paths are relative to `apps/web/src` unless they start with `apps/`, `packages/` or `docs/`. Plan:
[`../plans/2026-12-fortschrittsfotos.md`](../plans/2026-12-fortschrittsfotos.md), mockup
[`../plans/2026-12-fortschrittsfotos-mockup.html`](../plans/2026-12-fortschrittsfotos-mockup.html) (v5). The sync of
photos is in [`../sync.md`](../sync.md), "Fortschrittsfotos".

## Data

- Synced `progressPhotos`: `takenAt` (local `yyyy-MM-ddTHH:mm`), `date` (the app day via `dateOfTakenAt`),
  `takenAtSource` (exif / file / manual), optional `pose`, `mediaId`/`thumbId`, `purgedAt`.
- Offered poses in `settings.poses` (null = `DEFAULT_POSES`). A photo keeps a pose that left the list; filters use
  `posesInUse`.
- Pure helpers in shared `progressPhotos.ts`. Write only through `db/progressPhotos.ts`.

## Poses (Mehr → Posen)

`PosesPage` on `EditableNamesPage`. A pose is renamed in its dialog with `renamePose` (the list and every photo with
that pose, trash included, in one transaction; undo `restorePoseRename`) and deleted by the trash in the dialog head
(photos keep it). Adding a pose that already exists is refused under the field (`hasPose`). `restorePose` answers
`'restored' | 'known' | 'full'`.

## Images

- JPEG, 2 560 px at quality 0.88 and a 640 px thumbnail (`IMAGE_PRESETS.progress` / `progressThumb`,
  `encodeBitmap`). The date comes from `lib/exif.ts` (JPEG and HEIC), else the file date.
- Stored in Dexie `progressMedia`; uploaded in `SyncEngine.push` before the records (`uploadPendingProgressMedia`,
  thumbnail first; API `apps/api/src/routes/progressMedia.ts`, quota `MEDIA_QUOTA_MB`, toast "Speicher für Fotos
  voll" via `onMediaQuota`).
- The big image stays on the device for 14 days (`dropSentFulls`); other devices fetch thumbnails once and show
  the big image from the server (`ProgressImage`).
- "Gesichert" = both images uploaded and the record out of the outbox (`progressPhotoSaved`).
- Downloads are named `downloadName` and carry the photo's current time in EXIF (`writeExifDate`).
  `GET /api/progress-media/archive.zip` streams all of them (`zip.ts`).
- Never sent to the AI, the day image, CSV or reports.

## Blurring

On the phone (section "Fotos" at the end of `/progress`, `/progress/photos`, `/progress/photos/$photoId`, Mehr →
Posen, trash section "Fotos") photos are blurred until "Fotos zeigen" is picked (`revealItem` in `parts.tsx`, an
item of the head's ⋯ on the progress card "Fotos", the photos page and the trash section; "Fotos verbergen" blurs
again; `reveal.ts`; blurred again when the app is hidden). The progress card's ⋯ "Aktionen für Fotos" always holds
"Fotos hochladen" (picks photos, then opens "Fotos"), "Fotos zeigen" while there are photos; the trash section's
⋯ holds "Fotos zeigen" and the red "Alle löschen" (asks first, `ConfirmDialog`). The photo page and the wide view show them sharp.

## The photos page `/progress/photos` ("Fotos", `PhotosPage`)

- The one list of all photos and uploads (the old `/progress/photos/upload` redirects there): files being read as
  placeholders, sections by day with one row per photo ("wartet", upload bar, "Gesichert" for this session's and
  unsaved ones, "N von M gesichert"; `clearSessionPhotos` when the page is left with all saved). A swipe deletes one;
  footer "Fotos hochladen".
- Head: ⋯ "Aktionen für Fotos" ["Auswählen", "Fotos zeigen"]; while selecting only the X
  (`SelectionClose`, `useSelection`). Back ends the selection while a photo is chosen (`useSelectionBack`).
- Selecting: "Auswählen" of the ⋯ or a long press on a row (`usePressSelect`, 400 ms; moving on while pressed marks
  the rows passed, the page does not scroll, the release click is dropped; rows keep their elements while selecting)
  turns rows into checkboxes (`ItemRow select`; "Alle" / "Keine" per day). Footer "Löschen" and "Datum ändern (N)".
- `PhotoTimeDialog` (one photo or several) has the native date and time fields like the weight dialog (any day up to
  today; no wheels). Several photos with different times start without a time ("unverändert"; each keeps its own).
  Writes `setPhotosTime`, undo `restorePhotoTimes`.

## One photo `/progress/photos/$photoId` (`PhotoPage`)

The photos of the same day stand under the pose; choosing another one replaces the photo and keeps the scroll position
(`resetScroll: false`).

The desktop variant has its own pages for the list (same address) and for comparison and time lapse, which also
take files dragged onto them: [`desktop.md`](desktop.md), "Photos".

## History on a computer (`/progress/verlauf`, `features/progress/verlauf`)

- Offered only as the row "Großansicht" (`FooterRow` with the forward arrow) at the foot of the card
  "Gewichtsverlauf" on `/progress` while `useMediaQuery(WIDE_QUERY)` (1024 px).
  `Page wide` (`max-w-7xl`); view and range sit in `headerExtra` (`RangeSwitch`); the header action is "Fotos hochladen"
  with its word.
- Search params: `view` (verlauf, vergleich, zeitraffer, galerie; replaced), `range` (1m to alles, for Verlauf and
  Galerie), `pose`, `a`/`b`, `foto` (big view, pushed: back or Esc closes).
- Data in one hook (`useVerlaufData`, `useDailyRows`). The data carries its `range`: until the next range is
  read, everything stays as the last one (`useDiaryDays`), then changes at once. A held day stays held in every range
  it lies in. `useDailyRows` never returns days of another range.
- **Verlauf**: the weight chart as an own SVG (pure model `verlaufChart.ts`: `dayAxis`, `thinThumbs` 50 px,
  `axisTicks`) with the photo bar, trend, weigh-ins, creatine areas and today's forecast of the weight model; below
  it the kcal per week (`weeklyKcal`) or per day (switch "Woche" / "Tag", `ft.verlauf.kcal`, `dailyKcal`) on the same
  x axis. A week is seven days counted back from the last one, named by its span ("24. bis 30.12."), never a calendar
  week; days left at the start of the range are in no bar, and the title names the day the first week begins. The
  bars are coloured by the rule of [`charts-and-nutrients.md`](charts-and-nutrients.md) (green, red, grey under the
  target, pale without a verdict). The mouse chooses the day, a click holds it ("festgehalten"), pressing and moving
  drags the held day (`useChartPointer`, pointer capture after 4 px), arrow keys move it. The right panel shows the
  photo of the day or the last one before (the chosen pose stays).
- **Vergleich**: `CompareView` (side by side, or a slider with pointer capture) over every photo of the chosen pose
  or of all (`posePhotos`). Marks A and B on the trend strip move from day to day: a drag, a click (nearest day,
  `nearestInSeries`) and the arrow keys take the same photo of a day, the first in the pose of the other mark's
  photo, else the day's first (`comparePhotoOn`); on its own day a mark keeps the chosen photo. Under A and B stand the
  photos of the day to choose from (`DayPhotos`, `PhotoButton`) when there are several; while any day of the series
  has several, every day keeps their place. The strip and the time lapse's chart are own SVG charts like the weight chart: in
  `ChartFrame` with `ChartLegend`. All four charts of the history view are drawn at their measured width
  (`useChartWidth`; `chartHeight`: the computer's proportion with a floor for a phone, `fitTicks` for the x labels).
  On a computer the photos, their captions and the strip fit the window together (`imageBox`).
- **Zeitraffer**: `TimelapseView` (with "Alle" the first photo of each day, `photoSeries`; preloads four at a time, 350 ms crossfade, speeds 1 200 / 600 / 250 ms,
  `RangeSwitch` "Tempo", `Scrubber`).
- **Galerie**: `GalleryView` (months, `PhotoTile`, "Alle herunterladen").
- **Big view**: `Lightbox` on the library's `PhotoViewer` (`on-photo` buttons, the red trash `on-photo-destructive`; the date opens "Tag und
  Uhrzeit"; the trash deletes at once with undo).
- E2E: project `chromium-desktop` (`desktop-*.spec.ts`, seeded with `apps/web/e2e/historySeed.ts`).
