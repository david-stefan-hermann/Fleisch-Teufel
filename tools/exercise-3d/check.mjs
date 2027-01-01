/**
 * The 3D windows of the training plan with the real files, by hand and not in CI:
 *
 *   pnpm --filter @ft/web build
 *   EXERCISE_3D_DIR=<data> WEB_DIST=$PWD/apps/web/dist ALLOW_REGISTRATION=true PORT=3127 pnpm --filter @ft/api dev
 *   BASE_URL=http://localhost:3127 node tools/exercise-3d/check.mjs <pictures> [chromium|firefox] [light|dark]
 *
 * It makes an account of its own with an invented plan.
 */
import { createRequire } from 'node:module';

const require = createRequire(new URL('../../apps/web/package.json', import.meta.url));
const { chromium, firefox } = require('@playwright/test');

const BASE = process.env.BASE_URL ?? 'http://localhost:3127';
const [out = '/tmp/exercise-3d', name = 'chromium', theme = 'light'] = process.argv.slice(2);
const failed = [];
const ok = (what, cond, detail = '') => {
  console.log(`${cond ? 'ok  ' : 'FAIL'} ${what}${detail ? ` (${detail})` : ''}`);
  if (!cond) failed.push(what);
};

const browser = await (name === 'firefox'
  ? // Firefox draws WebGL only with a window: run under a display.
    firefox.launch({ headless: false, firefoxUserPrefs: { 'webgl.force-enabled': true } })
  : chromium.launch({
      args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
    }));
const context = await browser.newContext({
  baseURL: BASE,
  viewport: { width: 1600, height: 900 },
  locale: 'de-DE',
  colorScheme: theme,
});
await context.addInitScript(() => localStorage.setItem('ft.installHintDismissed', '1'));
const page = await context.newPage();
page.setDefaultTimeout(60_000);
const problems = [];
page.on('pageerror', (e) => problems.push(e.message));
// Expected: the app's validator tries `eval` once and the policy refuses it; closing a window gives its WebGL context back.
const EXPECTED = /blocked a JavaScript eval|WebGL context was lost/;
page.on('console', (m) => {
  const text = m.text();
  if ((m.type() === 'error' || /webgl/i.test(text)) && !EXPECTED.test(text)) problems.push(text);
});

await page.goto('/login');
await page.getByRole('button', { name: 'Neues Konto erstellen' }).click();
await page.getByLabel('E-Mail').fill(`exercise3d-${Date.now()}@example.com`);
await page.getByLabel('Passwort').fill('exercise-3d-123');
await page.getByRole('button', { name: 'Konto erstellen' }).click();
await page.getByLabel('Geburtsdatum').waitFor();
// Before the account the app asks for one that is not there (401).
problems.length = 0;

const exercise = (id, n) => ({
  ...{ id, name: n, warmup: 0, sets: 2, from: 8, to: 12, seconds: false, perSide: false, load: 'kg' },
  ...{ superset: false, alt: null, note: '', clip: null },
});
const plan = {
  ...{ id: 'check-3d', updatedAt: Date.now() - 60_000, deleted: false, name: 'Prüfplan', purgedAt: null },
  units: [
    {
      id: 'unitaaaaaa',
      code: 'A',
      name: 'Probe',
      exercises: [
        exercise('exbenchaaa', 'Kurzhantel-Bankdrücken'),
        exercise('exsquataaa', 'Goblet Squat'),
        exercise('exfreeaaaa', 'Purzelbaum'),
      ],
    },
  ],
  cycle: ['unitaaaaaa'],
};
const pushed = await page.request.post('/api/sync/push', {
  data: { records: [{ table: 'trainingPlans', data: plan }] },
});
if (!pushed.ok()) throw new Error(`push ${pushed.status()}`);
await page.goto('/training-plan');
await page.locator('[data-sheet]').waitFor();

const window_ = () => page.getByRole('dialog').last();
const stage = () => window_().locator('[data-3d] canvas').last();
const drawn = () => window_().locator('[data-3d][data-3d-shown*="-"]').last().waitFor();
const picture = async () => (await stage().screenshot()).toString('base64');
const moves = async () => {
  const a = await picture();
  await page.waitForTimeout(900);
  return a !== (await picture());
};
const boxOf = async () => {
  await page.locator('[role=dialog][data-near="open"]').last().waitFor();
  return window_().boundingBox();
};
const close = async () => {
  await page.keyboard.press('Escape');
  await page.getByRole('dialog').waitFor({ state: 'detached' });
};
const shot = (file) => page.screenshot({ path: `${out}/${name}-${theme}-${file}.png` });
const openName = (n) => page.locator('[data-sheet]').getByRole('button', { name: n, exact: true }).click();

await openName('Kurzhantel-Bankdrücken');
const first = await boxOf();
await drawn();
ok('the clip is guessed by the name', true);
ok('the window is centred', Math.abs(first.x + first.width / 2 - 800) < 2);
ok('the movement runs', await moves());
await window_().getByRole('button', { name: 'Pause' }).click();
await page.waitForTimeout(600);
ok('paused, nothing turns by itself', !(await moves()));
ok('muscles are listed', (await window_().getByRole('group', { name: 'Muskeln' }).count()) > 0);
await shot('history');
await close();

await openName('Purzelbaum');
await boxOf();
ok('an unknown name has an empty place', (await window_().locator('[data-3d-shown*="-"]').count()) === 0);
await close();

await page.getByRole('radio', { name: 'Plan', exact: true }).click();
await page.getByRole('button', { name: 'Neue Übung' }).click();
const search = await boxOf();
ok(
  'search and history are equal in size',
  search.width === first.width && Math.abs(search.height - first.height) < 2,
);
await window_().getByRole('combobox').fill('squat');
await drawn();
const shownNow = () => window_().locator('[data-3d]').last().getAttribute('data-3d-shown');
const before = await shownNow();
await window_().getByRole('option').nth(3).hover();
await page.waitForFunction(
  (old) =>
    [...document.querySelectorAll('[role=dialog] [data-3d]')].some(
      (el) => el.dataset['3dShown'] !== old && el.getAttribute('data-3d-shown'),
    ),
  before,
);
ok('the pointer previews in the search', before !== (await shownNow()));
await shot('search');
await close();

await page.getByRole('button', { name: /Goblet Squat/ }).click();
await window_().locator('[data-3d="mini"][data-3d-shown*="-"]').waitFor();
await shot('editor');
await window_().getByRole('group', { name: '3D-Übung' }).getByRole('button').first().click();
const pick = await boxOf();
await drawn();
ok('the clip search is a window of the same size', pick.width === first.width);
await shot('clip');
await page.keyboard.press('Escape');
await page.getByRole('dialog', { name: '3D-Übung' }).waitFor({ state: 'detached' });
await close();

await page.getByRole('radio', { name: 'Training' }).click();
for (let i = 0; i < 20; i++) {
  await openName(i % 2 ? 'Goblet Squat' : 'Kurzhantel-Bankdrücken');
  await drawn();
  await close();
}
ok('twenty windows one after the other', true);
ok('no errors and no WebGL warnings', problems.length === 0, problems.slice(0, 3).join(' | '));

await browser.close();
console.log(failed.length ? `${failed.length} failed` : 'all ok');
process.exit(failed.length ? 1 : 0);
