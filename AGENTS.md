# Fleisch-Teufel: guide for agents and contributors

Fleisch-Teufel is a self-hosted, offline-first nutrition tracker (MyFitnessPal style), built as a PWA for the
iPhone. Everything works without a connection on the device (Dexie/IndexedDB) and syncs to an own server (Hono,
PostgreSQL) with last-write-wins. Foods come from the German BLS 4.0 and Open Food Facts; meals can be logged from a
photo with Claude, and a voice assistant logs what is said. This file is what every agent (and every human) reads
before changing anything. The owner-facing overview, deployment and licences are in [`README.md`](README.md).

## Layout

- `packages/shared`: Zod schemas (the wire format of every synced entity), domain math (TDEE, macros, MET, forecast,
  DGE targets), food search, LWW rule, CSV. Consumed as TypeScript source (no build step).
- `apps/api`: Hono + Drizzle (`casing: 'snake_case'`) + PostgreSQL. Entry `src/server.ts`, app factory `src/app.ts`
  (used by tests), dev runner `src/dev.ts` (embedded PostgreSQL 17).
- `apps/web`: React 19 + Vite + Tailwind v4 + shadcn/ui + TanStack Router (code-based routes in `src/app/router.tsx`)
  and Dexie. Features under `src/features/<area>`, the component library under `src/components`. The desktop
  variant (a computer with a wide window): `src/features/desktop`, `src/components/desktop`, `src/desktop.css`.
- `tools/bls-import`: regenerates `apps/api/data/bls-4.0.json.gz`, `apps/web/public/data/bls-compact.json`,
  `packages/shared/src/nutrients-catalog.json`. `tools/skin-pack`: assistant figure packs. `tools/bolus-report`:
  evaluates the bolus advice.
- `docs`: [`design-system.md`](docs/design-system.md) (core, area files in `design-system/`), [`sync.md`](docs/sync.md) (protocol, German),
  [`data-layer.md`](docs/data-layer.md), [`features/`](docs/features/README.md) (one file per area), `plans/` (specs
  and mockups the feature notes cite), `research/` (research and reports, index `README.md`), `logo/`.

## Commands

```bash
pnpm install
pnpm dev            # API :3000 + Vite :5173 (proxy /api); dev DB in ~/.local/share/fleisch-teufel/dev-db (DEV_DB_DIR)
pnpm test           # all vitest suites (API tests start an embedded PostgreSQL)
pnpm e2e            # Playwright (builds the web app, starts the API on :3100 with a throwaway DB)
pnpm lint           # eslint + prettier --check   (pnpm format to fix)
pnpm typecheck      # sequential tsc in all packages (parallel runs can run out of memory)
pnpm build
pnpm --filter @ft/api seed:demo   # demo user with 6 weeks of data (server must run, registration open)
pnpm --filter @ft/api seed:year   # demo user with a year of data up to today (API_URL, SEED_EMAIL, SEED_PASSWORD)
pnpm --filter @ft/api db:generate --name <change>   # after editing apps/api/src/db/schema.ts
```

Serve the production web build through the API (same origin, service worker active):
`WEB_DIST=$PWD/apps/web/dist pnpm --filter @ft/api dev` after `pnpm --filter @ft/web build`.

E2E projects (`apps/web/playwright.config.ts`): `chromium-iphone` (every spec but `ios-layout` and `desktop-*`),
`webkit-iphone` (`ios-layout`, `design-system`, `design-keyboard`, `routes`, `focus-return`, `overscroll`, `meal-head-tap`, `log-target`, `lists-paste`, `diary-drag-touch`, `row-boxes`, `own-portions`, `calendar`, `bolus`, `composer-keyboard`, `no-select`, `sortable-touch`, `head-cluster`, `assistant-aside`, `shopping*`, `stat-lines`, `weight-undo`, `edit-undo`, `meal-as-food`, `scroll-places`, `barcode-image`; needs
`playwright install webkit`; its tests run fully parallel), `chromium-desktop` (`desktop-*.spec.ts`). One project:
`pnpm e2e --project=<name>`; `E2E_PART=gallery` (only `design-system`) or `E2E_PART=rest` (all other specs) splits
an iPhone project. `E2E_PORT` and `E2E_DB_PORT` (3100, 54399) let two worktrees run side by side.

The dev database lives in the home directory because PostgreSQL's `initdb` refuses a data directory that is not
0700 or 0750 (on file systems with inherited ACLs a new directory gets 0770).

## Binding rules

**Design system first.** Before any UI change (page, dialog, field, list, mockup, plan with UI) read
[`docs/design-system.md`](docs/design-system.md) (the core) in full, then the area files under `docs/design-system/`
its routing table names for the task (all of them only to review the whole system). Look for an existing building block first; pages are
assembled from `apps/web/src/components`, never from own controls. A missing building block is proposed to the owner
and added to the library, the gallery `/design` and the lookup table, never built inside a feature. A plan for a
feature with UI starts with a table "task → existing building block or new one, and why", and its first implementation
step builds the missing building blocks in the library. Icons only from `components/icons.ts`, toasts only through
`notify` (`lib/notify.ts`), notes in a page as `Callout`, sizes, radii and colours only as tokens. No explanation texts
in the UI.

**How the rules are checked.** They live in `eslint.config.js` (page files `apps/web/src/features/**` and `app/**`;
inline disables have no effect there) and in vitest files (`apps/web/test/design-system-coverage.test.ts`: every
exported component is in the lookup table and the gallery; `apps/web/test/lint-guards.test.ts`;
`apps/web/test/contrast.test.ts`, `focus-ring.test.ts`, `message-periods.test.ts`).
`pnpm lint && pnpm typecheck && pnpm test` must pass; CI runs them (and E2E) on every pull request. Lint each web file right after writing it
(`pnpm exec eslint <file>`). Optional local gate: `git config core.hooksPath .githooks` (pre-commit lints staged
files). Pull requests use the checklist of `.github/pull_request_template.md`. Claude Code additionally gets two hooks
(see `CLAUDE.md`).

**Synced data.** Read [`docs/sync.md`](docs/sync.md) and [`docs/data-layer.md`](docs/data-layer.md) before touching
schemas, Dexie, the sync engine or the service worker. Write synced records only via `saveRecord` / `patchRecord` /
`deleteRecord` (forms over a stored record: `upsertRecord`); never rebuild a stored record from form fields. New fields
are nullable. Keep `apps/web/src/db` and `apps/web/src/sync` free of `@/` imports (API tests import them).

**AI code.** Read the Claude API documentation before changing `apps/api/src/ai` or `apps/api/src/assistant` (model
ids, structured output, tool use, caching); see [`docs/features/ai-analysis.md`](docs/features/ai-analysis.md).

**Languages.** Code, comments, commit messages and docs in English; UI strings in German. Talk to the owner in German.

**No dashes.** Never use em or en dashes as punctuation anywhere (UI strings, comments, docs, commits). The only dash
character in the app is the missing-value placeholder `NO_VALUE` from `apps/web/src/lib/format.ts`.

**Secrets.** In the project `.env` (gitignored). Never print or commit them.

**Medical notes never go into git.** `docs/research/medizinisch/` (gitignored) and the bolus mockup
(`docs/plans/2026-12-bolus-empfehlung-mockup.html`, excluded locally) hold doctor's notes. Never commit them or quote
them in tracked files.

**Bolus rules have one source.** Google Sheet → [`docs/bolus-regeln.md`](docs/bolus-regeln.md) →
`packages/shared/src/bolus.ts`, never the other way. "Aktualisiere die Pumpenregeln" means: follow step 3 of
[`docs/bolus-regeln-workflow.md`](docs/bolus-regeln-workflow.md). Read that file before touching any of the three.

**Devil drawings.** The files in `apps/web/src/assets/teufel/` are licensed artwork (all rights reserved, own
`LICENSE`, never MIT): never edit or optimise them; show them only through `TeufelIcon`
([`docs/features/appearance.md`](docs/features/appearance.md)).

**Docs move with the code.** A change of behaviour updates the feature note of its area (and the design system for a
new building block) in the same change. Decisions are written as rules, not as history.

## Commits and deployment

- Commit or push only when the owner asks. Commit subjects: `Area: what changed` in plain English (for example
  "Progress photos: date and time fields instead of wheels").
- CI (`.github/workflows/ci.yml`) runs the job `check` (lint, typecheck, tests, build) and E2E side by side on every
  pull request and every push to `main`. E2E runs in ten parallel jobs `e2e (…)`: both iPhone projects as `gallery` and
  `rest`, split further by Playwright's `--shard`, and `chromium-desktop`. A new spec lands in a part by itself. The
  shards split files by test, so every test opens its own account and depends on no other test of its file. The job
  `e2e` (the required check) is green only when all parts are. Locally the same part is
  `E2E_PART=rest pnpm e2e --project=webkit-iphone --shard=2/3`. The log of a job lists every test with its time; a test
  that needed a second try leaves its trace in the job's artifact also when the job is green.
- Only on `main` (or a manual run there) the job `image` (`.github/workflows/docker.yml`) builds and pushes
  `ghcr.io/david-stefan-hermann/fleisch-teufel:sha-<7>` beside the tests and smoke-tests that tag (PostgreSQL,
  `/health`, `/`, `/api/info`, `reset-password.js`). The job `latest` sets `:latest` on it only after `check`, `e2e` and
  `image` are green. A `:sha-<7>` alone therefore says nothing about the tests: deploy only when the whole run is green
  and `:latest` has the same digest. Watch a run with `gh run watch`.
- The owner deploys `deploy/docker-compose.yml` in Dockge (port 30300 → 3000). Rollback: `image: …:sha-<commit>`;
  restore: a ZFS snapshot of the own dataset plus epoch rotation (README).
- `apps/api/build.mjs` also bundles `scripts/reset-password.ts`
  (`docker exec -it fleisch-teufel node reset-password.js <email>`; `BUILD_OUT` for the build test).
- Dependabot (`.github/dependabot.yml`) opens weekly grouped PRs; the Dockerfile reads the `@node-rs/argon2` version
  from the lockfile install.

## Gotchas that bite everywhere

- **Settings** are written only through `saveSettings(db, patch)` (`apps/web/src/db/settings.ts`): the fields of the
  saving page on top of the current record (or `DEFAULT_SETTINGS`), never a copy loaded at mount.
- **Submitting**: every "Eintragen" / "Speichern" button runs through `useSubmitting()` (`hooks/useSubmitting.ts`):
  `run(fn)` ignores a second tap while the first runs, `busy` disables the button, errors become toasts
  (`errorMessage` knows quota and Zod errors; a text for the person is thrown as `MessageError` from `lib/api.ts`,
  any other `Error` shows the general text). Several records of one action go into one Dexie transaction
  (`logItems`, `saveMealDraft`, `saveGroupDraft`, `logDeferred`).
- **Editor drafts** (`MealDraft`, `GroupDraft`, training drafts) carry `baseUpdatedAt`; when the record changed on
  another device the page drops an untouched draft or shows `ConflictBanner` ("Neu laden" / "Meine Änderungen
  behalten"). A deletion is never undone from a draft.
- **Timeouts**: `api()` throws `TimeoutError` (not `OfflineError`) when the server did not answer in time: the request
  may have been processed (and paid for), so callers must not repeat it by themselves.
- **Missing records**: a URL record this device does not have shows `NotFoundPage`, never an editor that would revive
  it. Route errors go through `RouteError` ([`docs/features/app-shell.md`](docs/features/app-shell.md)).
- **React Compiler lint rules**: no `setState` in effects, no refs or impure calls during render. Forms: the page loads
  data, then mounts a form component with `initial` props (and `key`). Write logic with `Date.now()` goes into module
  functions (`db/entries.ts`, `saveOnboarding.ts`).
- **TanStack Router** search params: validators return optional keys (`clean()` in the router) so links can omit
  them.
- **shadcn/ui** components live in `apps/web/src/components/ui` and were adjusted (touch sizes h-10/h-11, no
  `transition-all`). Imports must be `@/lib/utils` (the CLI once wrote `from "cn"`).
- **The app's day** begins at `settings.dayStartHour` (default 5): in the web app take `today()` / `dayStartHour()`
  from `lib/day.ts`, never the shared `today` without the setting
  ([`docs/features/diary-meals.md`](docs/features/diary-meals.md)).
- **Diary entries** go into a diary meal: settle the target with `prepareMealTarget` before the transaction, call
  `applyLogTarget` inside it ([`docs/features/diary-meals.md`](docs/features/diary-meals.md)).
- **Images**: in IndexedDB as `ArrayBuffer` plus type (`photos.bytes`, the `aiPhotos` table), never Blobs in records
  that get rewritten (WebKit breaks them). Compress every image before storing or sending (`compressImage` in
  `features/ai/image.ts`). Meal and saved training photos (`meals.photoId`,
  `exerciseTemplates.photoId`): `db/photos.ts` (device store, upload in `SyncEngine.push`),
  `components/MealPhoto.tsx`, `SavedPicture`, `DraftPhoto` (on `RecordPhoto`), API `routes/photos.ts`.
- **Object URLs** for blobs only via `useObjectUrl(blob, key)` (`components/MealPhoto.tsx`), never
  `useMemo(URL.createObjectURL)`.
- **Numbers and dates** via `lib/format.ts` (`Intl`, German); number input follows the design system.
- **iOS**: inputs need at least 16 px text; no pinch zoom; toasts at the bottom
  ([`docs/features/app-shell.md`](docs/features/app-shell.md)).
- **Naming in the UI**: "Meals" and "Trainings" (never "Gespeicherte Meals" / "Gespeicherte Trainings"); a saved
  training is never a "Vorlage"; its parts are "Aktivitäten".

## Feature notes

Read the note of the area you change ([`docs/features/README.md`](docs/features/README.md) has the full index):
[diary meals](docs/features/diary-meals.md), [diary](docs/features/diary.md), [logging](docs/features/logging.md),
[navigation](docs/features/navigation.md), [food search](docs/features/food-search.md),
[amounts](docs/features/amounts.md), [meals and foods](docs/features/meals-and-foods.md),
[AI analysis](docs/features/ai-analysis.md), [assistant](docs/features/assistant.md),
[trainings](docs/features/trainings.md), [training plan](docs/features/training-plan.md), [week plan](docs/features/plan.md), [shopping lists](docs/features/shopping.md) ([API](docs/features/shopping-api.md)), [steps](docs/features/steps.md),
[goals and expenditure](docs/features/weight-and-energy.md), [forecasts](docs/features/forecasts.md),
[creatine](docs/features/creatine.md), [bolus](docs/features/bolus.md),
[progress photos](docs/features/progress-photos.md), [charts and nutrients](docs/features/charts-and-nutrients.md),
[appearance](docs/features/appearance.md), [app shell](docs/features/app-shell.md),
[desktop](docs/features/desktop.md),
[account and data](docs/features/account-and-data.md), [server](docs/features/server.md).
