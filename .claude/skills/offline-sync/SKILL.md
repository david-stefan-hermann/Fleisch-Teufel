---
name: offline-sync
description: Rules for changing Fleisch-Teufel's offline data layer: Dexie schema/migrations, synced entities, the LWW sync engine, the service worker (vite-plugin-pwa injectManifest) and iOS PWA pitfalls. Use when adding or changing a synced table/field, touching apps/web/src/db, apps/web/src/sync, apps/web/src/sw.ts, apps/api/src/sync or apps/api/src/db/schema.ts.
---

# Offline data & sync in Fleisch-Teufel

Read both documents in full before you change anything in this area; they are the binding rules for every agent and
every human, and this skill adds nothing of its own:

1. [`docs/sync.md`](../../../docs/sync.md): the sync protocol (records, pins, the day's meals, the flow, triggers, photos,
   progress photos, what is not synced, tests; in German).
2. [`docs/data-layer.md`](../../../docs/data-layer.md): the invariants that break silently if forgotten (adding a
   field or a table, writing data in the app, rejections and server restores, the service worker, iOS pitfalls).
