# Offline data layer: rules for changing it

These are the invariants of the offline data layer (Dexie schema and migrations, synced entities, the LWW sync
engine, the service worker, iOS PWA pitfalls) that break silently if forgotten. Read [`sync.md`](sync.md) (the
protocol, in German) and this document before you add or change a synced table or field, or touch
`apps/web/src/db`, `apps/web/src/sync`, `apps/web/src/sw.ts`, `apps/api/src/sync` or `apps/api/src/db/schema.ts`.

## Adding a field to a synced entity

1. `packages/shared/src/schemas.ts`: add it to the Zod schema (wire shape, camelCase). New fields must be
   **nullable or have a default in code**, because old devices send records without them until updated:
   prefer `.nullable()` and treat `null` as "unset". Never make an existing field stricter.
   A record stored on a device before the field existed does not have it at all (`undefined`, not `null`):
   the pull keeps records as they came and a migration bumps no version. So read a new field with `??` (or
   `== null`), never `=== null`. `useSettings` and `saveSettings` lay the record over `DEFAULT_SETTINGS`
   (the next save writes the missing fields as `null`); other tables have no such layer.
2. `apps/api/src/db/schema.ts`: add the column with the same TS key (snake_case is automatic), nullable.
   Run `pnpm --filter @ft/api db:generate --name <change>` and commit the SQL in `apps/api/drizzle/`.
3. Dexie: only **indexed** fields need a schema change. If you index a new field, add
   `this.version(N+1).stores({...})` in `apps/web/src/db/dexie.ts` (never edit an existing version).
4. Tests: extend the round-trip test in `apps/api/test/sync.test.ts`.

## Adding a new synced table

Shared schema + `SYNC_SCHEMAS` entry, Drizzle table using `syncColumns()`/`syncExtras` and an entry in
`syncTables`, Dexie store in a new version, migration. If the entity is "one per day/key", give it a
deterministic id and add it to `requiredId()` so offline devices converge.

## Writing data in the app

- Always write synced tables through `saveRecord` / `patchRecord` / `deleteRecord` (`apps/web/src/db/write.ts`).
  They bump `updatedAt` monotonically, validate with Zod and enqueue the outbox **in one transaction**.
  Never `db.<table>.put()` a synced record directly: it would never upload.
- A weight is written only through `db/weights.ts` (`writeWeight`), never `saveRecord` or
  `patchRecord` with a new `kg`: they keep the replaced value in `history` (`docs/sync.md`, "Frühere Werte eines Gewichts").
  Its losing version hands something to the winner (`absorbWeight` in `push`, `takeWeight` in the pull, `importRecord`), like
  the look in the settings and the trainings below.
- Two versions of a training session or one of its rows are never replaced but merged (`mergeTraining`; `docs/sync.md`,
  "Trainingsplan"), and what gives way becomes a `trainingChanges` record with `lost`. That works only because `writeRecord`
  stamps every write of these two tables with `UserDb.device`: never `put` one of them past it, never set `seen` or `marks`
  yourself (pass them on or give `null`). A transaction that takes in foreign records (`importRecord`, the pull) spans
  `takenTables(db, tables)`. `undoChange` and `replaces` leave the stamps out of the comparison.
- `kv` always holds `sync.device`; a test that wants it empty leaves that key out.
- The look of the app (`settings.look`) is written only by `lib/lookSync.ts` through `saveLook` (`db/settings.ts`), never by
  `saveSettings`: choices are merged one by one with their time (`docs/sync.md`, "Aussehen der App"), so `push`, the pull
  (`takeSettings`) and `importRecord` hand the later ones of the losing version to the winner. `useSettings` leaves it out:
  a change of the look alone gives the same settings object.
- A one-time takeover that fills a derived field of old records (`db/groupPhotos.ts`) writes through
  `backfillRecord`: the version moves by 1 ms only, so devices doing it at once converge and an edit another
  device has not uploaded yet wins. Never for something a person did: it would lose against older edits
  (only `saveLook` may: its choices are merged by their own time).
- Deletes are soft (`deleted: true`); all queries filter `!deleted`. Offer undo via `restoreRecord`, for
  several at once via `restoreRecords` (one transaction).
- A save that writes over stored values can be taken back: collect what it writes with `trackChange()` inside its
  transaction (or run it in `changing`, `db/change.ts`) and hand the `Change` to `notifyChanged`. `undoChange` puts every
  record back in one transaction, all or nothing: a record changed since, here or by a pull, leaves everything as it is
  and the answer is false. What the save created becomes a tombstone that never shows in the trash; of the settings and
  of a day's note only the fields the save changed go back, whatever else changed in the record since. Never write an
  undo of a change by hand. The save of an editor of a thing kept for reuse (saved meal, saved training, own food, own
  sport), and „„…“ aktualisieren“ on the page of something logged, hands it to `notifySaved`, which
  offers no undo for a new thing or a save that changed nothing (`replaces`). Text that saves itself while typing (the
  day's note) offers it only when it was emptied; `joined` makes the saves of one deletion one change.
- Pins are written only in `db/pins.ts` (`setPinned`, `pinCreating`); pages and rows go through
  `usePinAction(usePinIndex())` (or a maker of `useRowSwipe`), one live index per page or card, never per row. A pin
  that changes entries an open device draft is based on lets that draft follow (`followGroupDraft`,
  `followTrainingGroupDraft`), now and on undo; a pin of a saved training (its own field) moves the base of an open
  editor draft along (`followTrainingDraft`).
- The device drafts of the editors of saved things (`mealDraft.ts`, `trainingDraft.ts`, `foodDraft.ts`) go through one store,
  `draftStore` in `db/editorDraft.ts` (read, write, patch, clear, picked photo, `follow`), and their pages through
  `useEditorDraft`, `useDraftForm` and `useDraftLeave` (`hooks/`). The names of the keys in `kv` never change (drafts lie
  on devices); an older shape is read by the kind's `normalize`. A second kind of draft over the same record takes a
  store with a name of its own (`test/editor-draft-twin.test.tsx`).
- A photo on its way into a draft (read, compressed, stored) runs as `runPhotoJob` under the key of that draft
  (`db/photoJobs.ts`). Clearing a draft calls `dropPhotoJob`, and the job asks `wanted()` before it writes: a late photo
  never begins a dropped draft again. Pages save through `useAfterPhoto`. The review's photos (`aiPhotos`) run the same
  way under `queuePhotosKey`; `addQueuePhotos` adds none to an item that is gone.
- What is changed while logging a saved meal or training is such a second kind (`mealLogDraft.ts`,
  `trainingLogDraft.ts`), kept per visit of the page:
  `visitSlot(id, visit)`. Nothing leads back to the draft of an ended visit; `pruneVisitDrafts` removes it a day
  later, never the one of the page that is open. It is never counted as unsaved work of the device (`db/localOnly.ts`).
- The trash shows tombstones of `PURGEABLE_TABLES` (`weightEntries`, `meals`, `exerciseTemplates`,
  `exerciseEntries` for steps, `progressPhotos`, `shoppingLists`, `trainingPlans`, `trainingSessions`) with `deleted && !purgedAt`. "Endgültig löschen" never removes a tombstone:
  `purgeRecords` sets the synced `purgedAt` (a normal write). `writeRecord` clears `purgedAt` whenever a
  record of those tables is written alive (restore, a new weight on the same day), so a later delete puts
  it back into the trash. New records of those tables need no `purgedAt` in `saveRecord` (it defaults to null).
- Own foods and own sports are in the trash without `purgedAt`: "Endgültig löschen" empties their tombstone (`EMPTIED` in
  `write.ts`) and deletes the food's `foodPortions`. Whoever makes a record one that was deleted for good spreads
  `purgedFields(db, table)`, whoever asks takes `isPurged`; never read or set `purgedAt` for it by hand. An emptied record is
  never written alive again (`restoreRecord` answers false), so nothing may read the content of a deleted food or sport.
- Shopping lists are written only in `db/shopping.ts`; what moves where is decided by the pure functions in
  `packages/shared/src/shopping.ts`. Deleting a list writes one tombstone, for the list: its entries stay alive and come
  back with it. Only `purgeRecords` deletes them, in the same transaction.
- The week plan is written only in `db/plan.ts` ([`features/plan.md`](features/plan.md)). Whether a dish is in the diary is
  `isPlanLogged` with its diary entries, never `loggedAt` alone, and those entries keep their fixed ids (`planLogId`).
- Training plans, their sessions, rows and changes, and the diary entry of a session, are written only in
  `db/trainingPlan.ts`: every function reads what is stored in its own transaction, writes only what differs and hands back a
  `Change`. Never write one of these tables, or the entry `te:…` from the plan's side, elsewhere.
  - Every write of a session goes through `writeSession`, which first takes in what was done with its entry in the diary
    (`settleStored`) and then lets the entry follow (`entryFor`). A session therefore comes back with `restoreSession`, never with `restoreRecord` (which brings it back without its entry).
  - A write to a **finished** session leaves a `trainingChanges` record. In the trash that is a living record
    (`trashedTraining`), and "Endgültig löschen" makes it a tombstone; `undoStoredChange` puts its `before` back, null when the
    place changed since. A value another device had (`lost`) comes back in any case.
  - Deleting a session writes one tombstone; its rows and changes stay alive and come back with it, and "Endgültig
    löschen" leaves them alone, too (only `purgedAt` of the session): another device may have finished or restored it. The
    undo of the entry that began a session leaves its rows for the same reason. Deleting a plan touches none of its sessions.
  - A deleted plan that still holds something done (a finished session, also one in the trash, or an open one with a set that
    was done) is never deleted for good: `purgeTraining` refuses. When another device did it all the same, the trash lists the
    plan again.
  - `exerciseEntries.fromPlan` is what a session's entry notes of it, so a change made in the diary is told from one of the plan
    (`docs/sync.md`, "Termin und Tagebucheintrag"). Only `trainingEntry.ts` writes it, for every write through `writeRecord`
    (`writeEntry`), whatever the caller hands in. `undoChange` leaves it out of the comparison.
  - A write to the entry `te:…` is a write to its session, too, in the same transaction. `UserDb.transaction` adds the tables to every
    transaction that writes `exerciseEntries`, so callers name only their own. An undo puts a session back before its entry.
  - What grows in these records is bounded where it is written (`limitedSeen`, `shortened`), and what is derived is checked against
    its schema before it is stored: a record no device can read is a lost training. Keep both when adding a list or a derived field.
  - Code that takes in foreign sessions or entries notes them with `noteMet` and ends with `settleMet`, in the same transaction.
  - Rows are read by session (`readPast`, `readOpen`), never as a table: a row whose session is deleted or unknown is no
    data. Finished and open sessions are read apart through the index `state`, so a tick reads only the open ones.
- Read the entries of a list through `livingItems` / `recordsOf`, never with `where('listId').toArray()`: that reads every
  entry ever deleted. They tell them apart by the device-only mark `gone`, and check that no entry lacks it: an index on
  a mark must never be what decides alone whether a record is seen, an older app version may have written it.
- **A table that names pictures of `photos`** must be known to both cleanups, `pruneLocalPhotos` (`db/photos.ts`) and
  `cleanupPhotos` (`apps/api/src/maintenance.ts`), in the same change: a picture nobody is known to name is deleted
  30 days after its upload, without a trace. Test both.
- **Never read `photos` or `progressMedia` as a whole** in anything that runs after a sync or a change: the bytes are part of
  the record. Use `primaryKeys()` / `uniqueKeysOf()` and `get` for the one you need; what has to look at more runs once a day
  (`pruneDaily` in the sync engine).
- **Distinct keys of an index only through `uniqueKeysOf`** (`db/uniqueKeys.ts`), never `uniqueKeys()` or `eachUniqueKey()`
  directly: up to iOS 26 WebKit fails on a unique cursor over a range without records ("Unable to open cursor", WebKit
  bug 319640), and the page that reads it shows the route error. The helper counts the range first.
- **Never rebuild a stored record from form fields when saving.** A device with an older app version
  does not know fields a newer version added; a record rebuilt from its form sets them to `null` on the
  server (the upsert writes every column). Change fields with `patchRecord`, or save a form with
  `upsertRecord(db, table, id, (prev) => fields)`, which writes the fields over the record as stored
  (read in the write transaction). `saveRecord` only for records that are new or wholly replaced.
- The write helpers check what the server's push checks (Zod schema and the fixed id of one-per-day
  records, `requiredId`): a wrong id throws `id must be <expected>` before it reaches the outbox.
- A JSON backup comes back through `importRecord` (keeps the backup's `updatedAt`, LWW decides), never
  `saveRecord` (a fresh version would beat newer changes and deletions on the server).
- Diary entries go into a diary meal (`docs/sync.md`, "Mahlzeiten des Tages"): settle the target with
  `prepareMealTarget` **before** the transaction, then call `applyLogTarget` inside it; every transaction that
  writes `foodEntries` this way needs `db.diaryMeals` in its scope. Never bulk-write `diaryMealId` onto old
  entries: they stay `null` and are placed by `buildDayMeals`, until the record of their own meal is written
  (then only that meal's entries get its id, in the same transaction).
- Read with `useLiveQuery` (dexie-react-hooks) so pulls from other devices re-render automatically.
- Keep `apps/web/src/db/*` and `apps/web/src/sync/*` free of `@/` imports: the API test suite imports
  them to run real device ↔ server tests.

## Sync engine: rejections and server restores

- A record the server refuses for good (Zod, wrong id) leaves the outbox only when it did not change during
  the push; it lands in the device list of rejected records ("Daten & Sync", cloud warning) and the server
  logs it as `warn`. Never drop outbox rows silently elsewhere.
- Every pull answers the server's `epoch` (`app_meta` `sync_epoch`). On `reset: true` or an epoch the device
  has not seen (`kv` `sync.epoch`), the device puts all its own records (tombstones too) back into the outbox,
  marks uploaded photos as waiting and pulls from cursor 0, all without a dialog. Any change that bypasses
  `write.ts` would be missing from that re-upload. Details in `docs/sync.md` ("Epoche").
- Pulled changes an older app cannot parse are skipped and flagged (`kv` `sync.needsUpdate` with the app
  version); the next app version pulls from 0 again and fetches them.

## Service worker / PWA

- `apps/web/src/sw.ts` (Workbox injectManifest) precaches the shell, `/data/bls-compact.json` and the
  ZXing wasm. API calls are never cached. Raising `maximumFileSizeToCacheInBytes` is needed for big assets.
- Updates use the "prompt" flow (`useUpdateReady` → banner → `SKIP_WAITING`). Don't switch to auto-update:
  a reload mid-entry loses form state.
- `index.html` and `sw.js` must be served `no-cache`; hashed `/assets/*` immutable (done in `apps/api/src/app.ts`).

## iOS pitfalls

- Storage is only durable for home-screen apps (else Safari may evict after 7 days) → install hint banner,
  `navigator.storage.persist()`.
- No Background Sync, no periodic sync: sync on start / visibility change / `online`.
- Camera: `getUserMedia({ video: { facingMode: 'environment' } })` + `<video playsInline muted>`; file inputs
  with `capture="environment"` for photos. Inputs need ≥ 16 px font or Safari zooms.
- `viewport-fit=cover` + `env(safe-area-inset-*)` (`--safe-top`/`--safe-bottom` tokens).
- The viewport takes `overscroll-behavior` from `html` only; a declaration on `body` does nothing.
- Images in IndexedDB: store `ArrayBuffer` + type, never a `Blob` in a record that is written again.
  WebKit keeps IndexedDB Blobs as files; a Blob read before its record was rewritten can no longer be
  read (`WebKitBlobResource error 1`, broken thumbnails). Meal and saved training photos (`photos.bytes`, the
  editors' picked photos in `kv` as bytes plus type, those of the diary group and package pages through
  `db/draftPhotos.ts`) and AI queue
  photos (own table `aiPhotos`, Dexie v5; `aiImages` of v4 is only migrated from) follow this; build Blobs in memory with `photoBlob`/`imageBlob`.
