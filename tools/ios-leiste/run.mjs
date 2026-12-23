/** Taps every variant in Safari and in the installed web app; keeps a picture and the native elements of each. */
import { mkdirSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { openDevice } from '../ios-test/device.mjs';
import { serve } from '../ios-test/serve.mjs';
import { VARIANTS, html } from './variants.mjs';

const { UDID, WDA, OUT = 'ios-results', ONLY, MODES = 'standalone,safari' } = process.env;
const ORIGIN = 'http://localhost:3101';
http
  .createServer((req, res) => {
    const { pathname } = new URL(req.url, ORIGIN);
    if (pathname === '/manifest.webmanifest') {
      res.writeHead(200, { 'content-type': 'application/manifest+json' });
      return res.end(
        JSON.stringify({
          name: 'Leiste',
          short_name: 'Leiste',
          start_url: '/',
          scope: '/',
          display: 'standalone',
        }),
      );
    }
    if (pathname !== '/' && !VARIANTS[pathname.slice(1)]) return res.writeHead(404).end();
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
    res.end(html(pathname.slice(1)));
  })
  .listen(3102);

const { page, state, close } = serve({ port: 3101, target: 3102 });
// A slow runner needs more than the five minutes Node waits for an answer.
const device = await openDevice({ udid: UDID, wda: WDA }).catch((e) => {
  console.log('second try:', e.message);
  return openDevice({ udid: UDID, wda: WDA });
});
const results = [];
let folder = OUT;
let offset = { x: 0, y: 0 };
mkdirSync(OUT, { recursive: true });
const picture = (name) => device.screenshot(join(folder, `${name}.png`));
const dump = async (name) => {
  const all = await device.elements();
  writeFileSync(join(folder, `${name}.xml`), all.xml);
  return all.found;
};
const open = async (path) => {
  await page(`void setTimeout(() => location.assign('${path}'), 30)`);
  await sleep(900);
  const end = Date.now() + 15_000;
  while ((await page('location.pathname + document.readyState')) !== `${path}complete`) {
    if (Date.now() > end) throw new Error(`never opened: ${path}`);
    await sleep(150);
  }
  await sleep(300);
};

/** Safari's first start may swallow the address on a busy runner. */
async function visit(path) {
  for (let i = 0; i < 6; i++) {
    await device.simctl('openurl', UDID, `${ORIGIN}${path}`).catch((e) => console.log('openurl:', e.message));
    if (await page('1', 25_000).catch(() => 0)) return;
  }
  throw new Error('Safari never showed the page');
}

async function calibrate() {
  const p = { x: 200, y: 500 };
  await page('probe.start()');
  await device.tap(p);
  await sleep(500);
  const t = await page('probe.lastTouch()');
  offset = { x: p.x - t.x, y: p.y - (t.y - t.shift) };
}

const BAR =
  /^(fertig|done|weiter|next|zurück|vorheriges|nächstes|previous|formular|checkmark|chevron\.(up|down))$/i;
async function measure(mode, id) {
  const v = VARIANTS[id];
  const row = { mode, id };
  results.push(row);
  try {
    await open(`/${id}`);
    const at = await page('probe.at(f)');
    await device.tap({ x: at.x + offset.x, y: at.y + offset.y });
    await sleep(v.dialog ? 1000 : 2300);
    if (v.dialog) {
      await picture(`${id}-dialog`);
      // Not the address field of Safari.
      const { found } = await device.elements();
      const field = found.find(
        (e) => e.type === 'TextField' && e.visible && !/^(URL|Address)/.test(e.name + e.label),
      );
      if (field) await device.tap(field);
      await sleep(1500);
    }
    await picture(id);
    const found = await dump(id);
    const keys = found.filter((e) => e.type === 'Key' && e.visible);
    row.keyboard = keys.length > 0;
    const top = Math.min(
      ...found.filter((e) => e.type === 'Keyboard' && e.height > 100).map((e) => e.y - e.height / 2),
    );
    // Buttons of the bar lie above the keys, at the bottom of the screen.
    const firstKey = Math.min(...keys.map((k) => k.y));
    row.bar = found
      .filter((e) => /Button/.test(e.type) && BAR.test(e.label || e.name) && e.y > 250 && !(e.y > firstKey))
      .map((e) => `${e.label || e.name}@${Math.round(e.y)}`);
    row.toolbars = found
      .filter((e) => e.type === 'Toolbar')
      .map((e) => `${Math.round(e.y - e.height / 2)}+${Math.round(e.height)}`);
    row.keyboardTop = Number.isFinite(top) ? Math.round(top) : null;
    for (const c of ['h', 'a']) {
      const key = keys.find((k) => (k.label || k.name).toLowerCase() === c);
      if (key) await device.tap(key);
      await sleep(150);
    }
    await sleep(400);
    if (v.dialog) {
      await picture(`${id}-typed`);
      const ok = found.findLast((e) => e.type === 'Button' && /^(ok|schließen)$/i.test(e.label || e.name));
      if (ok) await device.tap(ok);
      await sleep(900);
    }
    row.typed = await page(v.read ?? `'value' in f ? f.value : f.innerText`);
    row.active = await page('document.activeElement?.tagName');
    row.visible = await page('Math.round(visualViewport.height)');
    row.log = await page(`document.getElementById('log').textContent`);
  } catch (e) {
    row.error = e.message;
    await picture(`${id}-failed`);
    await dump(`${id}-failed`);
    const cancel = await device.find(/^(abbrechen|cancel)$/i, { type: /Button/, timeout: 500 });
    if (cancel) await device.tap(cancel);
  }
  console.log(JSON.stringify(row));
}
async function all(mode) {
  folder = join(OUT, mode);
  mkdirSync(folder, { recursive: true });
  await open('/');
  await calibrate();
  console.log(
    mode,
    offset,
    await page('({ ua: navigator.userAgent, standalone: navigator.standalone, innerHeight })'),
  );
  for (const id of Object.keys(VARIANTS)) if (!ONLY || ONLY.split(',').includes(id)) await measure(mode, id);
}

async function install() {
  folder = join(OUT, 'install');
  mkdirSync(folder, { recursive: true });
  const press = async (pattern, name) => {
    let hit = await device.find(pattern);
    // Twice at the same place: a sheet still slides.
    for (let i = 0; hit && i < 8; i++) {
      await sleep(400);
      const again = await device.find(pattern);
      const rests = again && Math.abs(again.y - hit.y) < 1;
      hit = again;
      if (rests) break;
    }
    if (!hit) {
      await picture(`missing-${name}`);
      await dump(`missing-${name}`);
      throw new Error(`no "${name}"`);
    }
    await device.tap(hit);
    await sleep(1500);
    await picture(name);
  };
  // Safari's tip about its menu lies over the page.
  const tip = await device.find(/^(close|schließen)$/i, { type: /Button/, timeout: 6000 });
  if (tip) await device.tap(tip);
  await sleep(800);
  const share = /^(teilen|share|ShareButton)$/i;
  if (!(await device.find(share, { timeout: 2000 })))
    await press(/^(weitere|mehr|more|MoreMenuButton)$/i, 'more');
  await press(share, 'share');
  const add = /zum home-bildschirm|add to home screen/i;
  // The sheet comes from another process: its elements appear late, and their frames count from its own corner.
  const cell = async (pattern, timeout) => {
    for (const end = Date.now() + timeout; ;) {
      const { found } = await device.elements();
      const hits = found.filter(
        (e) => pattern.test(e.label || e.name) && e.visible && /^(Cell|Button)$/.test(e.type),
      );
      const sheet = found.find((e) => e.name === 'ShareSheet.RemoteContainerView');
      const corner = sheet ? { x: sheet.x - sheet.width / 2, y: sheet.y - sheet.height / 2 } : { x: 0, y: 0 };
      const hit = hits.sort((p, q) => q.width - p.width)[0];
      if (hit) return { ...hit, x: hit.x + corner.x, y: hit.y + corner.y, corner };
      if (Date.now() > end) return null;
      await sleep(700);
    }
  };
  if (!(await cell(add, 3000))) {
    const all = await cell(/^(view more|mehr anzeigen)$/i, 20_000);
    if (all) await device.tap(all);
    await sleep(4000);
  }
  const confirm = /^(hinzufügen|add)$/i;
  for (let i = 0; i < 3 && !(await cell(confirm, 2000)); i++) {
    const row = await cell(add, 8000);
    await dump(`share-${i}`);
    await picture(`share-${i}`);
    console.log('add to home screen', JSON.stringify(row));
    if (!row) break;
    await device.tap(row);
    await sleep(4000);
    await picture(`added-${i}`);
  }
  const last = await cell(confirm, 5000);
  if (!last) throw new Error('no confirmation of the home screen');
  console.log('confirm', JSON.stringify(last));
  await dump('confirm');
  await device.tap(last);
  await sleep(2500);
  // Still there: this dialog counts from below the status bar.
  const again = await cell(confirm, 500);
  if (again) await device.tap({ x: again.x, y: again.y + 62 });
  await sleep(2500);
  await picture('confirmed');
  await device.mobile('pressButton', { name: 'home' });
  await sleep(1500);
  await device.mobile('activateApp', { bundleId: 'com.apple.springboard' });
  let icon = null;
  for (let i = 0; !icon && i < 4; i++) {
    icon = await device.find(/^Leiste$/, { type: /Icon/, timeout: 2500 });
    if (!icon) await device.drag({ x: 350, y: 400 }, { x: 40, y: 400 });
  }
  if (!icon) throw new Error('no icon on the home screen');
  state.standalone = true;
  await device.tap(icon);
  await sleep(2500);
  await picture('opened');
}

let ok = true;
try {
  await visit('/');
  if (MODES.includes('standalone')) {
    try {
      await install();
      await all('standalone');
    } catch (e) {
      ok = false;
      console.log('home screen app:', e.message);
      await picture('stopped');
      await dump('stopped').catch(() => {});
      await device.mobile('terminateApp', { bundleId: 'com.apple.mobilesafari' });
    }
  }
  if (MODES.includes('safari')) {
    state.standalone = false;
    await device.mobile('activateApp', { bundleId: 'com.apple.mobilesafari' });
    await visit('/textarea');
    await all('safari');
  }
} catch (e) {
  ok = false;
  console.log('stopped:', e.message);
  await picture('stopped');
  await dump('stopped').catch(() => {});
} finally {
  const lines = results.map(
    (r) =>
      `| ${r.mode} | ${r.id} | ${r.keyboard ? 'yes' : 'no'} | ${r.bar?.join(' ') ?? ''} | ${r.toolbars?.join(' ') ?? ''} | ${r.keyboardTop ?? ''} | ${JSON.stringify(r.typed ?? null)} | ${r.active ?? ''} | ${r.visible ?? ''} | ${(r.error ?? r.log ?? '').trim()} |`,
  );
  writeFileSync(
    join(OUT, 'summary.md'),
    [
      '| mode | variant | keyboard | bar | toolbars | top | typed | active | vv | note |',
      `|${'---|'.repeat(10)}`,
      ...lines,
    ].join('\n') + '\n',
  );
  writeFileSync(join(OUT, 'results.json'), JSON.stringify(results, null, 1));
  await device.close().catch(() => {});
  close();
}
process.exit(ok ? 0 : 1);
