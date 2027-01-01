import { defineConfig, devices } from '@playwright/test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/**
 * End-to-end smoke test against the production build served by the real API
 * (embedded PostgreSQL in a throwaway directory, AI disabled). `E2E_PORT` and `E2E_DB_PORT` let two worktrees run
 * theirs side by side.
 */
const PORT = Number(process.env.E2E_PORT ?? 3100);
const DB_PORT = process.env.E2E_DB_PORT ?? '54399';
const dbDir = join(mkdtempSync(join(tmpdir(), 'ft-e2e-')), 'db');
/**
 * CI runs each iPhone project in two parts (`.github/workflows/ci.yml`): `E2E_PART=gallery` is
 * `design-system.spec.ts` alone (about a third of the time of either project), `rest` every other spec of the
 * project, a new one too. Unset: all of them. Each part runs on several runners (`--shard`), which split it by test.
 */
const GALLERY_SPEC = /[/\\]design-system\.spec\.ts$/;
const partIgnore: RegExp[] =
  process.env.E2E_PART === 'gallery'
    ? [/^(?!.*[/\\]design-system\.spec\.ts$)/] // every path that does not end in the gallery spec
    : process.env.E2E_PART === 'rest'
      ? [GALLERY_SPEC]
      : [];

export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  retries: process.env.CI ? 1 : 0,
  // In CI also as a list: the log of a job then says how long each test took.
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  use: {
    baseURL: `http://localhost:${PORT}`,
    locale: 'de-DE',
    timezoneId: process.env.E2E_TZ ?? 'Europe/Berlin',
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'chromium-iphone',
      // As in WebKit below: every test opens its own account, so the tests of one file may run apart.
      fullyParallel: true,
      testIgnore: [/ios-layout|desktop-/, ...partIgnore],
      use: { ...devices['iPhone 13'], browserName: 'chromium' },
    },
    {
      // Real WebKit engine for iOS-specific layout checks (`playwright install webkit`).
      name: 'webkit-iphone',
      testMatch:
        /ios-layout|design-system|design-keyboard|routes\.spec|focus-return|overscroll|meal-head-tap|log-target|lists-paste|diary-drag-touch|row-boxes|head-cluster|own-portions|calendar\.spec|bolus\.spec|composer-keyboard|no-select|assistant-aside|sortable-touch|shopping.*\.spec|stat-lines|weight-undo|edit-undo|meal-as-food|scroll-places|barcode-image\.spec/,
      // The tests of one file go to every worker, not one file to one worker: in WebKit
      // `design-system.spec.ts` takes about 19 minutes one after the other, `routes.spec.ts` 11. Each
      // test opens its own account (`routes.spec.ts`: one per worker), so none depends on another.
      fullyParallel: true,
      testIgnore: partIgnore,
      use: {
        ...devices['iPhone 15'],
        launchOptions: {
          // WebKit's Linux memory pressure monitor reads the cgroup of the whole container
          // (memory.current against memory.max, page cache and every other process included). Near
          // the limit it sends "critical" pressure, and the WPE web process of a page under the
          // masked devil pattern (`.page-pattern`) then deadlocks for good: no frame, no timer, no
          // evaluate, until the test times out. Reproduced with a memory ballast (5 of 5 hung) and
          // gone with the monitor off (4 of 4 green), a blank page survives either way (plan
          // 2026-12-designsystem-umstellung, "Endprüfung E2E"). The checks stay the same; only the
          // browser stops reacting to memory other processes of the container hold.
          env: { ...process.env, WEBKIT_DISABLE_MEMORY_PRESSURE_MONITOR: '1' },
        },
      },
    },
    {
      // A computer: the wide history view (`/progress/verlauf`).
      name: 'chromium-desktop',
      testMatch: /desktop-/,
      use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } },
    },
  ],
  webServer: {
    command: 'pnpm build && pnpm --filter @ft/api exec tsx src/dev.ts',
    url: `http://localhost:${PORT}/health`,
    timeout: 180_000,
    reuseExistingServer: false,
    env: {
      PORT: String(PORT),
      DEV_DB_PORT: DB_PORT,
      DEV_DB_DIR: dbDir,
      DEV_DB_FRESH: '1',
      DEV_NO_WATCH: '1',
      WEB_DIST: join(import.meta.dirname, 'dist'),
      ALLOW_REGISTRATION: 'true',
      // Every spec registers its own account.
      REGISTER_RATE_LIMIT: '1000',
      AI_ENABLED: 'false',
      // The accounts of e2e/bolus.spec.ts (bolus advice per diary meal; the glucose access: a new one per try), own
      // ones per project: both may run side by side.
      BOLUS_ACCOUNTS: ['chromium-iphone', 'webkit-iphone']
        .flatMap((p) => ['bolus', 'glucose-0', 'glucose-1'].map((a) => `${a}-${p}@example.com`))
        // e2e/desktop-glucose.spec.ts: one per test and try.
        .concat(
          ['page', 'range', 'empty', 'offline', 'delete'].flatMap((t) =>
            [0, 1].map((n) => `desk-glucose-${t}-${n}@example.com`),
          ),
        )
        .join(','),
      DATABASE_URL: `postgres://postgres:postgres@127.0.0.1:${DB_PORT}/fleisch_teufel`,
    },
  },
});
