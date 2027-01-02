/**
 * The shopping list in the real Safari of an iPhone simulator, with the real keyboard (docs/ios-test.md). It judges
 * nothing: every scenario leaves a film, pictures and what the page measured in `$OUT/<mode>/<scenario>`.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { openDevice } from './device.mjs';
import { serve } from './serve.mjs';

const { UDID, WDA, OUT = 'ios-results', API_PORT = '3100', ONLY } = process.env;
const PORT = 3101;
const ORIGIN = `http://localhost:${PORT}`;
const ACCOUNT = { email: 'ios-test@example.com', password: 'ios-test-password' };
const ENTRIES = Array.from({ length: 24 }, (_, i) => `Artikel ${i + 1}`);

const { page, state, close } = serve({ port: PORT, target: Number(API_PORT) });
const device = await openDevice({ udid: UDID, wda: WDA });
const { simctl } = device;
const summary = [];
const say = (line) => {
  console.log(line);
  summary.push(line);
};

/** From the visible part of the page to the screen: measured with a touch, since no API tells it. */
let offset = { x: 0, y: 0 };
let list = '';
let folder = OUT;
let steps = [];

const onScreen = (p) => ({ x: p.x + offset.x, y: p.y + offset.y });
const until = async (code, timeout = 15_000) => {
  const end = Date.now() + timeout;
  while (!(await page(code, Math.max(timeout, 20_000)))) {
    if (Date.now() > end) throw new Error(`never true: ${code}`);
    await sleep(100);
  }
};
/** Opens an address and waits for its document: the old page looks the same and would take the next click. */
async function visitPage(path, ready, timeout = 30_000) {
  await page(`void (window.leaving = true, setTimeout(() => location.assign(${JSON.stringify(path)}), 50))`);
  await sleep(1500);
  await until(`!window.leaving && document.readyState === 'complete' && !!(${ready})`, timeout);
  await sleep(700);
}
const step = (name) => steps.push({ t: Date.now(), name });
const picture = async (name) => {
  step(`picture ${name}`);
  // A picture the simulator does not give in time ends nothing.
  await device.screenshot(join(folder, `${name}.png`)).catch(() => step(`no picture ${name}`));
};
async function where(code) {
  await until(`!!(${code})`);
  return onScreen(await page(`probe.at(${code})`));
}
async function tap(code) {
  const p = await where(code);
  step(`tap ${code}`);
  await device.tap(p);
}
const named = (name) => `probe.named(${JSON.stringify(name)})`;
const row = (text) => `probe.row(${JSON.stringify(text)})`;

/** Where the keys lie; read once per keyboard layer, they never move. */
let keys = null;
async function readKeys() {
  for (let i = 0; i < 3; i++) {
    const { found, xml } = await device.elements();
    writeFileSync(join(folder, 'keyboard.xml'), xml);
    const read = new Map(
      found.filter((e) => e.type === 'Key').map((e) => [(e.name || e.label).toLowerCase(), e]),
    );
    const send = found.findLast(
      (e) =>
        /Button|Key/.test(e.type) &&
        /^(senden|send|return|eingabe|zeilenschalter|enter)$/i.test(e.name || e.label),
    );
    const space = read.get('space') ?? read.get('leerzeichen');
    if (read.get('a') && send && space) {
      read.set('\n', send);
      read.set(' ', space);
      keys = read;
      return;
    }
    await sleep(700);
  }
  // iOS 27 often tells no keys of the installed app: the German keyboard of an iPhone 17 (402 x 874).
  step('keys not told, places from the layout');
  const line = (letters, x, y) => [...letters].map((c, i) => [c, { x: x + i * 35.9, y }]);
  keys = new Map([
    ...line('qwertzuiopü', 23, 617),
    ...line('asdfghjklöä', 23, 671),
    ...line('yxcvbnm', 95, 725),
    [' ', { x: 202, y: 779 }],
    ['\n', { x: 350, y: 779 }],
  ]);
}
async function type(text) {
  if (!keys) await readKeys();
  const points = [...text.toLowerCase()].map((c) => keys.get(c));
  const missing = points.indexOf(undefined);
  if (missing >= 0) {
    const has = [...keys.keys()].join(' ');
    throw new Error(`no key for "${text[missing]}" (keyboard: ${has || 'none on the screen'})`);
  }
  step(`type ${JSON.stringify(text)}`);
  await device.taps(points);
}
const KEYBOARD = 'innerHeight - visualViewport.height > 150 || visualViewport.height < screen.height * 0.6';
const keyboardOpen = () => page(KEYBOARD);
/** Touches the field; the keyboard may take seconds on a busy runner. */
async function openKeyboard() {
  await tap('probe.field()');
  await until(KEYBOARD, 10_000).catch(() => step('no keyboard after 10 s'));
  await sleep(1000);
}

async function openList() {
  await visitPage(list, `probe.field() && document.querySelector('[data-entry]')`, 15_000);
}

/** One native element on the screen, for the text menu and the bar above the keyboard. */
async function nativeWords(pattern) {
  const { found, xml } = await device.elements();
  writeFileSync(join(folder, `native-${steps.length}.xml`), xml);
  return [...new Set(found.map((e) => e.label || e.name).filter((n) => pattern.test(n)))];
}
const TEXT_MENU =
  /^(kopieren|copy|ausschneiden|cut|einsetzen|paste|nachschlagen|look up|übersetzen|translate|alles auswählen|select all)$/i;

const FIELD = `(({ value, selectionStart, scrollTop, clientHeight }) => ({ value, selectionStart, scrollTop, clientHeight, top: Math.round(probe.at(probe.field()).y), focused: document.activeElement === probe.field() }))(probe.field())`;
const middleOf = async (up = 0) =>
  onScreen(await page(`({ x: innerWidth / 3, y: visualViewport.height / 2 - ${up} })`));
const edge = async () => onScreen(await page('({ x: innerWidth / 3, y: visualViewport.height })'));
/** The ⋯ item (its text goes on with what it takes back). */
const UNDO_ITEM = `[...document.querySelectorAll('[role=menuitem]')].find((el) => el.textContent.trim().startsWith('Rückgängig') && el.getBoundingClientRect().width > 0)`;
const pencil = (name) => named(`„${name}“ ändern`);
/** Scrolls the list until the row lies clear of the head and the footer (in the home screen app the head is taller). */
async function freeView(code) {
  await page(`(() => {
    const el = ${code};
    const shell = probe.shell();
    const head = document.querySelector('[data-page-head]').getBoundingClientRect().bottom;
    const foot = document.querySelector('[data-page-footer]').getBoundingClientRect().top;
    const box = el.getBoundingClientRect();
    shell.scrollTop += box.top + box.height / 2 - (head + (foot - head) / 2);
  })()`);
  await sleep(600);
}
const toList = (y) => page(`probe.shell().scrollTo(0, ${y})`);

/** Whether anything still moves by itself: the changes of the layout in four seconds without a finger. */
async function rest(note, name) {
  await sleep(1200);
  step(`rest ${name}`);
  const from = Date.now();
  await sleep(4000);
  note(`${name}: changes at rest`, await page(`probe.changes(${from})`));
}
const PLACE = `({ list: Math.round(probe.shell().scrollTop), scrollY: Math.round(scrollY), vvTop: Math.round(visualViewport.offsetTop), root: document.getElementById('root').offsetHeight, visible: Math.round(visualViewport.height), kb: document.documentElement.style.getPropertyValue('--kb-height') })`;

/** A list as after a week: these were bought and deleted. Written without a keyboard. */
const BOUGHT = [
  'Butter',
  'Mandeln',
  `Mineralwasser ${'still, der Sechserpack aus dem Angebot, '.repeat(8)}`.trim(),
  'Milch',
];
async function buy() {
  // What an earlier round left open would be there already.
  await page(`[...document.querySelectorAll('[data-entry]')].filter((e) => !e.textContent.startsWith('Artikel')).forEach((e) => e.querySelector('[role=checkbox][aria-checked=false]')?.click())`);
  await sleep(1000);
  await page(`probe.fill(${JSON.stringify(BOUGHT.join('\n'))})`);
  await sleep(300);
  await page(`${named('Eintrag anlegen')}.click()`);
  await until(`!!${row('Milch')}`);
  for (const text of BOUGHT) {
    await page(`${named(`„${text}“ erledigt`)}.click()`);
    await sleep(300);
  }
  await tap(named('Aktionen für die Liste'));
  await sleep(600);
  await tap(named('Alle abgehakten Einträge löschen'));
  await until(`!${row('Milch')}`);
  await sleep(500);
  await openList();
}
const CHIPS = `(() => { const foot = document.querySelector('[data-page-footer]').getBoundingClientRect(); const row = document.querySelector('[data-suggestions]'); return { row: row && Math.round(row.getBoundingClientRect().height), foot: [Math.round(foot.top), Math.round(foot.bottom)], visible: Math.round(visualViewport.height), chips: [...document.querySelectorAll('[data-suggestions] button')].map((b) => { const r = b.getBoundingClientRect(); return [b.textContent.slice(0, 20), Math.round(r.left), Math.round(r.right), Math.round(r.top)]; }) }; })()`;
const chip = (text) =>
  `[...document.querySelectorAll('[data-suggestions] button')].find((b) => b.textContent.startsWith(${JSON.stringify(text)}))`;
const LAST = `[...document.querySelectorAll('[data-entry]')].slice(-4).map((e) => e.innerText.trim().slice(0, 40))`;

const SCENARIOS = {
  /** The app ended while an entry is changed: the next start by the icon leads back into the list, the text in the field. */
  async resume(note) {
    if (!state.standalone) return;
    // The list opens where it was left, the row may lie outside the screen.
    await freeView(row('Artikel 12'));
    await tap(pencil('Artikel 12'));
    await sleep(1500);
    await type('x');
    await type('\n');
    await type('neu');
    await sleep(500);
    await picture('changing');
    const { bundleId } = await device.mobile('activeAppInfo');
    const end = async () => {
      // As a person leaves it: to the home screen first, iOS ends it there.
      await device.mobile('pressButton', { name: 'home' });
      await sleep(1500);
      await device.mobile('terminateApp', { bundleId });
      await sleep(1000);
      await reopen();
      await until(`document.readyState === 'complete'`, 60_000);
      await sleep(3000);
    };
    await end();
    await picture('back');
    note('after the start', { path: await page('location.pathname'), ...(await page(FIELD)), open: await keyboardOpen() });
    await openKeyboard();
    await picture('keyboard');
    note('keyboard after the start', await page(PLACE));
    await tap(named('Speichern'));
    await sleep(1500);
    note('written once', await page(`[...document.querySelectorAll('[data-entry]')].map((e) => e.innerText.trim()).slice(10, 15)`));
    await tap(named('Zurück'));
    await sleep(1200);
    note('back leads to', await page('location.pathname'));
    await end();
    await picture('left');
    note('after leaving it', await page('location.pathname'));
    note('wake lock', await page(`navigator.wakeLock ? navigator.wakeLock.request('screen').then((l) => (l.release(), 'given'), (e) => String(e)) : 'none'`));
  },
  /** Suggestions over the real keyboard: the row, taps on it with a word half typed, and what is on the list already. */
  async suggest(note) {
    await buy();
    await openKeyboard();
    await picture('open');
    note('open', { ...(await page(CHIPS)), ...(await page(PLACE)) });
    for (const letter of 'mi') {
      await type(letter);
      await sleep(400);
      note(`after ${letter}`, await page(CHIPS));
    }
    await picture('typed');
    await tap(chip('Milch'));
    await sleep(900);
    await picture('taken');
    note('taken with a word half typed', { ...(await page(FIELD)), open: await keyboardOpen(), ...(await page(CHIPS)) });
    // What the system still had in mind for the half word must not come back.
    await type('but');
    await sleep(600);
    await tap(chip('Butter'));
    await sleep(600);
    await type('brot');
    await sleep(600);
    await picture('typed-on');
    note('typed on', await page(FIELD));
    await type('xyx');
    await sleep(400);
    await picture('none');
    note('nothing fits', { ...(await page(CHIPS)), ...(await page(PLACE)) });
    for (let i = 0; i < 3; i++) await type('\n');
    await type('min');
    await sleep(500);
    await tap(chip('Mineralwasser'));
    await sleep(900);
    await picture('long');
    note('a long one', { ...(await page(FIELD)), ...(await page(CHIPS)) });
    await tap(named('Eintrag anlegen'));
    await sleep(1500);
    await picture('sent');
    note('sent', { entries: await page(LAST), open: await keyboardOpen(), field: await page('probe.field().value') });
    // The same again: shown first, added the second time.
    await toList(0);
    await openKeyboard();
    await type('milch');
    await sleep(400);
    await tap(named('Eintrag anlegen'));
    await sleep(1500);
    await picture('twin');
    note('there already', {
      ...(await page(FIELD)),
      open: await keyboardOpen(),
      row: await page(`Math.round(probe.at(${row('Milch')}).y)`),
      ...(await page(CHIPS)),
    });
    await tap(named('Eintrag anlegen'));
    await sleep(1500);
    note('sent again', { entries: await page(LAST), open: await keyboardOpen() });
    await rest(note, 'after it');
  },
  /** The list gives way beyond its ends, by iOS; what else moves meanwhile. */
  async rubber(note) {
    const WATCH = `(() => { const w = window.__give = { frames: 0, list: [0, 0], head: [0, 0], foot: [1e6, 0], tab: [1e6, 0], page: [0, 0] }; const look = () => { if (window.__give !== w) return; w.frames++; const box = probe.shell(); const rect = (q) => document.querySelector(q)?.getBoundingClientRect(); const put = (k, v) => { if (v !== undefined) w[k] = [Math.min(w[k][0], Math.round(v)), Math.max(w[k][1], Math.round(v))]; }; const rows = document.querySelectorAll('[data-entry]'); const first = rows[0].getBoundingClientRect().top - rect('[data-page-head]').bottom; const last = rect('[data-page-footer]').top - rows[rows.length - 1].getBoundingClientRect().bottom; w.first = Math.max(w.first ?? -1e6, Math.round(first)); w.last = Math.max(w.last ?? -1e6, Math.round(last)); put('list', box.scrollTop); put('head', rect('[data-page-head]').top); put('foot', rect('[data-page-footer]').bottom); put('tab', rect('.ai-tab')?.top); put('page', scrollY); requestAnimationFrame(look); }; look(); })()`;
    const pull = async (name) => {
      const m = await middleOf();
      for (const [end, by, ms] of [['top', 180, 700], ['end', -180, 700], ['end, a flick', -160, 80]]) {
        await toList(end === 'top' ? 0 : 1e6);
        await sleep(400);
        await page(WATCH);
        step(`${name}: beyond the ${end}`);
        await device.drag({ x: m.x, y: m.y - by / 2 }, { x: m.x, y: m.y + by / 2 }, ms);
        await sleep(900);
        note(`${name}: beyond the ${end}`, await page('window.__give'));
      }
    };
    await pull('long list');
    await openKeyboard();
    await toList(0);
    await pull('keyboard open');
    note('keyboard open after it', await keyboardOpen());
    await page('document.activeElement.blur()');
    await sleep(1000);
    // A list shorter than the screen.
    await page(`[...document.querySelectorAll('[data-entry]')].slice(3).forEach((e) => (e.style.display = 'none'))`);
    await page(`document.querySelectorAll('[data-entry]').forEach((e, i) => i > 2 && e.removeAttribute('data-entry'))`);
    await sleep(400);
    await pull('short list');
    await picture('short');
  },
  /** The assistant put aside while the page scrolls, and swipes on it above menus, rows and circles. */
  async assistant(note) {
    const go = async (path, aside) => {
      await page(
        `(localStorage.setItem('ft.assistant.aside', '${aside}'), localStorage.setItem('ft.assistant.pos', JSON.stringify({ edge: 'right', y: 330 })), void setTimeout(() => location.assign(${JSON.stringify(path)}), 50))`,
      );
      await sleep(2000);
      await until(`document.readyState === 'complete' && !!document.querySelector('.ai-btn')`, 30_000);
      await sleep(1200);
    };
    const WATCH = `(() => { const w = window.__tab = { seen: {}, frames: 0, scrolled: [0, 0] }; const look = () => { if (window.__tab !== w) return; w.frames++; const at = Math.round(scrollY + (probe.shell()?.scrollTop ?? 0)); w.scrolled = [Math.min(w.scrolled[0], at), Math.max(w.scrolled[1], at)]; const r = document.querySelector('.ai-tab')?.getBoundingClientRect(); const k = r ? [r.left, r.top, r.width].map((n) => n.toFixed(1)).join(' ') : 'gone'; w.seen[k] = (w.seen[k] ?? 0) + 1; requestAnimationFrame(look); }; look(); })()`;
    for (const path of ['/more', list, '/']) {
      await go(path, 1);
      await picture(`aside-${path === list ? 'list' : path.slice(1) || 'diary'}`);
      await page(WATCH);
      const m = onScreen(await page('({ x: innerWidth / 3, y: innerHeight / 2 })'));
      for (const [by, ms] of [[-220, 80], [-220, 60], [260, 70], [260, 70], [260, 300]]) {
        await device.drag({ x: m.x, y: m.y - by / 2 }, { x: m.x, y: m.y + by / 2 }, ms);
        await sleep(900);
      }
      note(`${path === list ? 'list' : path}: errors`, await page('probe.errors()'));
      note(`${path === list ? 'list' : path}: places of the tab and frames`, await page('window.__tab'));
    }
    const STATE = `JSON.stringify({ path: location.pathname, open: [...document.querySelectorAll('main [aria-expanded]')].map((e) => e.getAttribute('aria-expanded')), ticks: [...document.querySelectorAll('[role=checkbox], [role=switch]')].filter((e) => e.getAttribute('aria-checked') === 'true').length, menus: document.querySelectorAll('[role=menu]').length, y: scrollY })`;
    for (const [path, selector] of [
      [list, 'main [role=checkbox]'],
      ['/more', 'main [role=switch]'],
      ['/', 'main button[aria-expanded]:not([aria-haspopup])'],
    ])
      for (const [name, dx, dy, ms] of [
        ['fast', 32, 0, 60],
        ['short', 14, 0, 60],
        ['slow', 32, 4, 500],
        ['diagonal', 28, -24, 150],
      ]) {
        await go(path, 0);
        if (path === list) await tap(named('Assistent ausklappen'));
        await sleep(700);
        if (!(await page(`!!document.querySelector(${JSON.stringify(selector)})`))) {
          note(`${name} above ${selector}`, { missing: await page('probe.errors()') });
          continue;
        }
        await page(`(() => { window.__clicks = []; document.addEventListener('click', (e) => window.__clicks.push(e.target.closest('button, a, [role]')?.getAttribute('aria-label') ?? e.target.tagName), true);
          const b = document.querySelector('.ai-btn').getBoundingClientRect(), el = document.querySelector(${JSON.stringify(selector)}), r = el.getBoundingClientRect();
          document.querySelector('main').style.translate = (r.width > innerWidth / 2 ? 0 : b.left + b.width / 2 - r.left - r.width / 2) + 'px ' + (b.top + b.height / 2 - r.top - r.height / 2) + 'px'; })()`);
        const before = await page(STATE);
        const p = await where(`document.querySelector('.ai-btn')`);
        step(`swipe ${name} above ${selector}`);
        await device.drag(p, { x: p.x + dx, y: p.y + dy }, ms);
        await sleep(900);
        const after = await page(STATE);
        note(`${name} above ${selector}`, {
          clicks: await page('window.__clicks'),
          ...(before === after ? { below: 'unchanged' } : { before, after }),
        });
        if (before !== after) await picture(`changed-${name}-${steps.length}`);
      }
    await go('/more', 0);
    await tap(`document.querySelector('.ai-btn')`);
    await sleep(2500);
    await picture('typing');
    note('a tap opens the text layer with the keyboard', {
      layer: await page(`!!document.querySelector('.ai-typing')`),
      keyboard: await keyboardOpen(),
    });
  },
  /** The tab of the assistant: tap, pull, up and down on it, a circle beside it, the way back of iOS beside it and on it. */
  async tab(note) {
    const go = async (edge) => {
      await page(
        `(localStorage.setItem('ft.assistant.aside', '1'), localStorage.setItem('ft.assistant.pos', JSON.stringify({ edge: '${edge}', y: 330 })), void setTimeout(() => location.assign(${JSON.stringify(list)}), 50))`,
      );
      await sleep(2000);
      await until(`document.readyState === 'complete' && !!document.querySelector('.ai-btn[data-aside]')`, 30_000);
      await sleep(1200);
      await page(`(() => { window.__clicks = []; document.addEventListener('click', (e) => window.__clicks.push(e.target.closest('button, a, [role]')?.getAttribute('aria-label') ?? e.target.tagName), true); const w = window.__tab = { seen: {} }; const look = () => { if (window.__tab !== w) return; const r = document.querySelector('.ai-tab')?.getBoundingClientRect(); const k = r ? [r.left, r.top, r.width].map((n) => n.toFixed(1)).join(' ') : 'gone'; w.seen[k] = (w.seen[k] ?? 0) + 1; requestAnimationFrame(look); }; look(); })()`);
    };
    const TAB = `document.querySelector('.ai-btn')`;
    const NOW = `({ path: location.pathname, aside: !!document.querySelector('.ai-btn[data-aside]'), edge: document.querySelector('.ai-btn')?.dataset.edge, top: Math.round(probe.shell()?.scrollTop ?? -1), ticks: [...document.querySelectorAll('[role=checkbox][aria-checked=true]')].map((e) => e.getAttribute('aria-label')), clicks: window.__clicks, tab: window.__tab?.seen })`;
    for (const edge of ['right', 'left']) {
      const inward = edge === 'right' ? -1 : 1;
      await go(edge);
      await picture(`tab-${edge}`);
      let p = await where(TAB);
      for (const [name, dy, ms] of [['up fast', -160, 90], ['down slow', 60, 600]]) {
        await device.drag({ x: p.x, y: p.y + 40 }, { x: p.x + inward * 8, y: p.y + 40 + dy }, ms);
        const soon = await page(`Math.round(probe.shell().scrollTop)`);
        await sleep(2500);
        note(`${edge}, ${name}`, { soon, ...(await page(NOW)) });
      }
      const beside = await page(`(() => { const t = document.querySelector('.ai-btn').getBoundingClientRect(); const c = [...document.querySelectorAll('main [role=checkbox]')].map((e) => e.getBoundingClientRect()).find((r) => r.top + r.height / 2 > t.top + 20 && r.bottom < t.bottom); return c && { x: ${edge === 'right'} ? t.left - 3 : c.left + c.width / 2, y: c.top + c.height / 2 }; })()`);
      if (beside) await device.tap(onScreen(beside));
      await sleep(900);
      note(`${edge}, tap on the circle beside the tab`, await page(NOW));
      await go(edge);
      p = await where(TAB);
      await device.tap(p);
      await sleep(1000);
      note(`${edge}, tap on the tab`, await page(NOW));
      await picture(`open-${edge}`);
      const b = await where(TAB);
      await device.drag(b, { x: b.x - inward * 36, y: b.y }, 80);
      await sleep(1000);
      note(`${edge}, swiped away`, await page(NOW));
      await go(edge);
      await device.drag(p, { x: p.x + inward * 70, y: p.y + 5 }, 250);
      await sleep(1000);
      note(`${edge}, pulled out`, await page(NOW));
    }
    for (const [name, dy] of [['on the tab', 0], ['above the tab', -110]]) {
      await openList();
      await go('left');
      const p = await where(TAB);
      await device.drag({ x: 2, y: p.y + dy }, { x: 300, y: p.y + dy }, 250);
      await sleep(2500);
      await picture(`back-${dy ? 'beside' : 'on'}`);
      note(`left, way back begun ${name}`, await page(NOW));
    }
  },
  /** The round field right above the bar, the ground behind the bar, names saved by the return key. */
  async round4(note) {
    const FOOT = `(() => { const b = (q) => document.querySelector(q)?.getBoundingClientRect(); const [f, g, t] = [b('[data-page-footer]'), b('[data-keyboard-ground]'), b('[data-composer-field]')]; return { under: f.bottom - t.bottom, visible: visualViewport.height, foot: f.bottom, ground: [g.top, g.bottom], shrinks: document.documentElement.hasAttribute('data-keyboard-shrinks'), motion: typeof DeviceMotionEvent?.requestPermission }; })()`;
    await openKeyboard();
    await picture('open');
    note('open', { ...(await page(FOOT)), ...(await page(PLACE)) });
    await type('brot');
    await type('\n');
    await type('milch');
    await sleep(500);
    await picture('two-lines');
    await page(`probe.fill('')`);
    await page('document.activeElement.blur()');
    await sleep(1200);
    await picture('closed');
    await tap(`document.querySelector('[data-page-head] h1 button')`);
    await sleep(1800);
    await picture('renaming');
    await type('samstag');
    await type('\n');
    await sleep(1500);
    await picture('renamed');
    note('name after the return key', await page(`document.querySelector('[data-page-head] h1').innerText`));
    note('keyboard open after it', await keyboardOpen());
    await tap(`document.querySelector('main [role=checkbox]')`);
    await sleep(800);
    await picture('ticked');
  },
  /** The first keyboard on this device (no height known), the second, and one with the list scrolled. */
  async 'focus-field'(note) {
    note(
      'known height',
      await page(`Object.entries(localStorage).filter(([k]) => k.startsWith('ft.keyboard'))`),
    );
    await page(
      `Object.keys(localStorage).filter((k) => k.startsWith('ft.keyboard')).forEach((k) => localStorage.removeItem(k))`,
    );
    await picture('before');
    for (const round of ['first', 'second']) {
      await openKeyboard();
      await picture(round);
      note(round, await page(PLACE));
      await page('document.activeElement.blur()');
      await sleep(1200);
    }
    note(
      'height learnt',
      await page(`Object.entries(localStorage).filter(([k]) => k.startsWith('ft.keyboard'))`),
    );
    await toList(400);
    await sleep(500);
    step('scrolled to 400');
    await openKeyboard();
    await picture('scrolled');
    note('scrolled', await page(PLACE));
  },
  /** The app ended and started anew: its first keyboard. */
  async 'cold-start'(note) {
    if (!state.standalone) return;
    const { bundleId } = await device.mobile('activeAppInfo');
    note('app', bundleId);
    await device.mobile('terminateApp', { bundleId });
    await sleep(1000);
    await reopen();
    await until(`document.readyState === 'complete'`, 60_000);
    await openList();
    await page('probe.flash()');
    await sleep(500);
    await openKeyboard();
    await picture('first-after-start');
    note('first after start', await page(PLACE));
    await type('ab');
    await sleep(400);
    await picture('typed');
    note('typed', await page(FIELD));
    await page(`probe.fill('')`);
  },
  /** The return key breaks the line, the arrow sends, the keyboard stays; the field grows and then scrolls. */
  async lines(note) {
    await openKeyboard();
    await type('brot');
    await type('\n');
    await type('milch');
    await type('\n');
    await type('eier');
    await sleep(500);
    await picture('three-lines');
    note('three lines', await page(FIELD));
    await tap(named('Eintrag anlegen'));
    await sleep(1500);
    await picture('sent');
    note(
      'entries',
      await page(`[...document.querySelectorAll('[data-entry]')].slice(-4).map((e) => e.innerText)`),
    );
    note('keyboard open after sending', await keyboardOpen());
    note('after sending', await page(PLACE));
    for (let i = 0; i < 9; i++) {
      await type('ab');
      await type('\n');
    }
    await sleep(500);
    await picture('nine-lines');
    note('nine lines', await page(FIELD));
    await page(`probe.fill('')`);
  },
  /** The list, the head and the foot under a finger with the keyboard open; whether the page swings afterwards. */
  async 'scroll-open'(note) {
    await openKeyboard();
    const m = await middleOf();
    const go = async (name, from, by, ms) => {
      step(name);
      await device.drag(from, { x: from.x, y: from.y + by }, ms);
      await sleep(700);
      note(name, { open: await keyboardOpen(), ...(await page(PLACE)) });
    };
    for (let i = 1; i <= 3; i++) await go(`slow up ${i}`, { x: m.x, y: m.y + 60 }, -140, 500);
    await picture('scrolled');
    await rest(note, 'after slow drags');
    await go('flick up', { x: m.x, y: m.y + 60 }, -160, 80);
    await rest(note, 'after a flick');
    await go('flick to the end', { x: m.x, y: m.y + 60 }, -200, 60);
    await go('further than the end', { x: m.x, y: m.y + 60 }, -200, 60);
    await rest(note, 'at the end');
    await picture('end');
    await go('flick down', { x: m.x, y: m.y - 60 }, 110, 80);
    await rest(note, 'after a flick down');
    await go('head down', await where(`document.querySelector('[data-page-head] h1')`), 90, 250);
    await go('plus up', await where(`document.querySelector('[data-page-footer] button')`), -120, 250);
    await go('field up', await where('probe.field()'), -120, 250);
    await rest(note, 'after head and foot');
    await picture('after');
  },
  /** What closes the keyboard. */
  async 'swipe-away'(note) {
    await toList(300);
    await openKeyboard();
    const go = async (name, from, to) => {
      step(name);
      await device.drag(from, to, 300);
      await sleep(900);
      note(name, { open: await keyboardOpen(), ...(await page(PLACE)) });
    };
    const m = await middleOf();
    await go('down to the keyboard', m, { x: m.x, y: (await edge()).y + 40 });
    await picture('closed');
    await rest(note, 'closed');
    await openKeyboard();
    await go('down from the field', await where('probe.field()'), { x: 200, y: (await edge()).y + 40 });
    await toList(0);
    await openKeyboard();
    const top = await where(row('Artikel 1'));
    await go('down at the top', top, { x: top.x, y: top.y + 110 });
    await picture('closed-at-the-top');
  },
  /** The app in the background and back, while typing in a scrolled list and without a keyboard. */
  async background(note) {
    await toList(300);
    await openKeyboard();
    await type('brot');
    await type('\n');
    await type('milch');
    await sleep(500);
    await picture('typed');
    note('before', { ...(await page(FIELD)), ...(await page(PLACE)) });
    const away = async (name) => {
      step(`${name}: home`);
      await device.mobile('pressButton', { name: 'home' });
      await sleep(4000);
      await reopen();
      step(`${name}: back`);
      await sleep(2500);
      await picture(name);
      note(name, { open: await keyboardOpen(), ...(await page(FIELD)), ...(await page(PLACE)) });
    };
    await away('back');
    await rest(note, 'back');
    // Right where the cursor should be.
    if (!(await keyboardOpen())) await openKeyboard();
    await type('x');
    await sleep(500);
    await picture('typed-on');
    note('typed on', await page(FIELD));
    await away('back-again');
    await page(`probe.fill('')`);
    await page('document.activeElement.blur()');
    await sleep(1200);
    await away('back-without-keyboard');
  },
  /** Closed and opened again in quick succession: iOS 27 then sometimes reports the keyboard without its bar. */
  async reopen(note) {
    const seen = [];
    for (let i = 0; i < 12; i++) {
      await openKeyboard();
      await sleep(700);
      const place = await page(PLACE);
      seen.push(`${place.visible}/${place.root}`);
      if (place.visible !== place.root || i === 11) await picture(`round-${i}`);
      if (i % 2) await page('document.activeElement.blur()');
      else {
        const p = await where('probe.field()');
        await device.drag(p, { x: p.x, y: p.y + 110 }, 200);
      }
      await sleep(i * 100);
    }
    note('visible part/page', seen);
  },
  /** The field itself held while the keyboard is closed: the system's own focus. */
  async 'hold-field'(note) {
    await toList(300);
    await sleep(300);
    const p = await where('probe.field()');
    step('hold the field');
    await device.hold(p, 900);
    await sleep(2000);
    await picture('held');
    note('held', { open: await keyboardOpen(), ...(await page(PLACE)) });
  },
  /** An entry changed, cancelled, changed again and sent. */
  async 'edit-entry'(note) {
    await toList(300);
    await sleep(500);
    const at = async (when) =>
      note(
        when,
        await page(`({ row: Math.round(probe.at(${row('Artikel 12')}).y), list: probe.shell().scrollTop })`),
      );
    await at('at rest');
    await freeView(row('Artikel 12'));
    await tap(pencil('Artikel 12'));
    await sleep(1500);
    await at('while changing');
    await picture('changing');
    await type('x');
    await type('\n');
    await type('neu');
    await sleep(500);
    await at('typed');
    await picture('typed');
    await tap(named('Bearbeiten abbrechen'));
    await sleep(1500);
    await at('cancelled');
    note('keyboard open', await keyboardOpen());
    await freeView(row('Artikel 12'));
    await tap(pencil('Artikel 12'));
    await sleep(1200);
    await type('\n');
    await type('zeile');
    await tap(named('Speichern'));
    await sleep(1200);
    await page(`document.querySelector('[data-page-shell]').scrollTop`);
    note(
      'sent',
      await page(
        `({ list: probe.shell().scrollTop, line: !!${row('eile')}, keyboard: innerHeight - visualViewport.height })`,
      ),
    );
    await picture('sent');
    // The lists show no toasts: "Rückgängig" stands in the ⋯ of the page.
    await tap(named('Aktionen für die Liste'));
    await sleep(500);
    await tap(UNDO_ITEM);
    await sleep(800);
    note('undone', await page(`!${row('eile')}`));
  },
  /** Rows, the head and the title held. */
  async 'hold-row'(note) {
    await toList(0);
    await sleep(300);
    const look = async (what) => {
      note(`${what}: text menu`, await nativeWords(TEXT_MENU));
      note(`${what}: marked text`, await page('String(getSelection())'));
      await picture(what);
    };
    for (const [what, code, ms] of [
      ['head', `document.querySelector('[data-page-head] h1')`, 1500],
      ['row-short', row('Artikel 4'), 650],
      ['row-long', row('Artikel 4'), 1600],
    ]) {
      const p = await where(code);
      step(`hold ${what}`);
      await device.hold(p, ms);
      await sleep(900);
      await look(what);
      await openList();
    }
    const p = await where(row('Artikel 4'));
    step('drag a row');
    await device.dragHeld(p, { x: p.x, y: p.y + 120 });
    await sleep(900);
    await look('dragged');
  },
  /** Holding a row while typing: chosen under the finger, two buttons for the field, the rows where they were; then back. */
  async select(note) {
    const seen = async (when) =>
      note(when, {
        open: await keyboardOpen(),
        chosen: await page(`document.querySelectorAll('[role=checkbox][aria-checked=true][aria-label$="auswählen"]').length`),
        row: await page(`Math.round(probe.at(${row('Artikel 3')}).y)`),
        ...(await page(PLACE)),
      });
    await toList(0);
    await openKeyboard();
    await type('brot');
    await seen('typing');
    const p = await where(row('Artikel 3'));
    step('hold a row');
    const held = device.hold(p, 2500);
    await sleep(1500);
    await seen('held');
    await picture('held');
    await held;
    await sleep(1200);
    await seen('let go');
    await tap(row('Artikel 5'));
    await sleep(500);
    await picture('chosen');
    await seen('another one');
    await tap(named('Abhaken'));
    await sleep(1500);
    await picture('ticked');
    await seen('ticked');
    note('draft', await page('probe.field().value'));
    await page(`probe.fill('')`);
    const q = await where(row('Artikel 4'));
    step('hold and drag');
    await device.dragHeld(q, { x: q.x, y: q.y + 120 });
    await sleep(1200);
    await picture('dragged');
    await seen('dragged');
    step('swipe back with a choice');
    await device.hold(await where(row('Artikel 7')), 700);
    await sleep(800);
    await seen('chosen again');
    const y = (await middleOf()).y;
    for (const round of ['first', 'second']) {
      await device.drag({ x: 1, y }, { x: 330, y }, 300);
      await sleep(2000);
      await picture(`swiped-back-${round}`);
      note(`swiped back, ${round}`, [
        await page('location.pathname'),
        await page(`document.querySelectorAll('[aria-label="Auswahl beenden"]').length`),
      ]);
    }
  },
  /** From the menu right into the field. */
  async 'new-group'(note) {
    await toList(0);
    await sleep(600);
    await tap(named('Aktionen für die Liste'));
    await sleep(500);
    await tap(named('Auswählen'));
    await sleep(500);
    await tap(row('Artikel 2'));
    await tap(row('Artikel 3'));
    await tap(named('Aktionen für die Auswahl'));
    await sleep(500);
    await tap(named('Gruppieren'));
    await sleep(2000);
    await picture('naming');
    note('keyboard open', await keyboardOpen());
    note('focus', await page('document.activeElement.tagName'));
    await type('obst');
    await tap(named('Speichern'));
    await sleep(1500);
    await picture('grouped');
    note('keyboard open after sending', await keyboardOpen());
    note('toast above the field', await page('probe.toastGap()'));
  },
  /** The list renamed in both places, the toast with and without the keyboard. */
  async rename(note) {
    await openKeyboard();
    await tap(`document.querySelector('[data-page-head] h1 button')`);
    await sleep(800);
    await type('eins');
    await tap(named('Speichern'));
    await sleep(1200);
    await picture('toast-with-keyboard');
    note('toast above the field, keyboard open', [await keyboardOpen(), await page('probe.toastGap()')]);
    await page('document.activeElement.blur()');
    await sleep(1200);
    await picture('toast-without-keyboard');
    note('toast above the field, closed', [await keyboardOpen(), await page('probe.toastGap()')]);
    await tap(named('Zurück'));
    await sleep(1500);
    await tap(`document.querySelector('[data-entry] button[aria-label$="ändern"]')`);
    await sleep(1800);
    await picture('overview');
    note('overview: keyboard open', await keyboardOpen());
    await type('zwei');
    await tap(named('Speichern'));
    await sleep(1200);
    await picture('overview-renamed');
    note('overview: keyboard open after sending', await keyboardOpen());
  },
};

/** WebDriverAgent is gone (port 8100 refuses): nothing after this can be played. */
const LOST = /ECONNREFUSED|WebDriverAgent|8100/i;
let wdaLost = false;
async function runAll(mode, chosen) {
  let ok = true;
  for (const [name, scenario] of chosen) {
    if (wdaLost) {
      say(`\nStopped before "${mode}: ${name}" and the scenarios after it: the connection to WebDriverAgent (port 8100) was lost.`);
      return false;
    }
    ok = (await runScenario(mode, name, scenario)) && ok;
  }
  return ok;
}
let reopen = () => device.mobile('activateApp', { bundleId: 'com.apple.mobilesafari' });

async function runScenario(mode, name, scenario) {
  folder = join(OUT, mode, name);
  mkdirSync(folder, { recursive: true });
  steps = [];
  const notes = {};
  let failure = null;
  let film;
  try {
    // Every scenario on a list of its own: one that broke off cannot spoil the next.
    await seedList();
    await openList();
    film = await device.film(join(folder, 'film.mp4'));
    await page('probe.start()');
    step('flash');
    await page('probe.flash()');
    await sleep(500);
    await scenario((key, value) => (notes[key] = value));
  } catch (e) {
    failure = e.message;
    try {
      await picture('failed');
      writeFileSync(join(folder, 'failed.xml'), (await device.elements()).xml);
    } catch (e2) {
      /* the screen is gone as well */
      if (LOST.test(e2.message) || LOST.test(failure)) wdaLost = true;
    }
    if (LOST.test(failure)) wdaLost = true;
  }
  await film?.stop();
  const { samples = [], events = [] } = await page('probe.stop()').catch(() => ({}));
  const all = [
    ...samples.map((s) => ({ kind: 'layout', ...s })),
    ...events.map((e) => ({ kind: 'event', ...e })),
    ...steps.map((s) => ({ kind: 'step', ...s })),
  ].sort((a, b) => a.t - b.t);
  // `film`: milliseconds since the film began, about where to look in it.
  writeFileSync(
    join(folder, 'timeline.jsonl'),
    all.map(({ t, ...rest }) => JSON.stringify({ film: film ? t - film.started : null, ...rest })).join('\n'),
  );
  const range = (key) => {
    const v = samples.map((s) => s[key]).filter((n) => typeof n === 'number');
    return v.length ? `${Math.min(...v)} to ${Math.max(...v)}` : 'none';
  };
  say(`\n### ${mode}: ${name}${failure ? ' (did not finish)' : ''}\n`);
  if (failure) say(`- stopped: ${failure}`);
  for (const [key, value] of Object.entries(notes)) say(`- ${key}: ${JSON.stringify(value)}`);
  for (const key of [
    'headOnScreen',
    'footOnScreen',
    'footTop',
    'toastGap',
    'list',
    'vvTop',
    'vvHeight',
    'scrollY',
    'fieldHeight',
  ])
    say(`- ${key}: ${range(key)}`);
  return !failure;
}

/** A list of its own with `ENTRIES`, made in the page; `list` is its address. Every scenario starts on one. */
async function seedList() {
  await visitPage('/shopping', named('Neue Liste'));
  await page(`${named('Neue Liste')}.click()`);
  await until('!!probe.field()');
  await page(`probe.fill(${JSON.stringify(ENTRIES.join('\n'))})`);
  await sleep(300);
  await page(`${named('Eintrag anlegen')}.click()`);
  await until(`!!${row('Artikel 24')}`);
  list = await page('location.pathname');
  await sleep(1000);
}

/** Signs in inside the page and measures where the page lies on the screen. */
async function prepare() {
  // An address opened twice loads the page anew, and the call to the old one gets no answer.
  for (let i = 0; ; i++) {
    if (await page(`document.readyState === 'complete'`).catch(() => false)) break;
    if (i > 60) throw new Error('the first page never came');
    await sleep(500);
  }
  await sleep(3000);
  // What the login form does, without its fields: Safari would offer to save the password.
  const login = JSON.stringify({
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(ACCOUNT),
  });
  await page(`fetch('/api/auth/login', ${login}).then((r) => r.json())
    .then(({ user }) => localStorage.setItem('ft.user', JSON.stringify(user)))`);
  await page(`localStorage.setItem('ft.installHintDismissed', '1')`);
  await visitPage('/shopping', named('Neue Liste'));
}
async function calibrate() {
  const p = { x: 200, y: 400 };
  let touch = null;
  for (let i = 0; !touch && i < 5; i++) {
    await page('probe.start()');
    await device.tap(p);
    await sleep(500 + i * 1000);
    touch = await page('probe.lastTouch()');
  }
  offset = { x: p.x - touch.x, y: p.y - (touch.y - touch.shift) };
  say(
    `- page starts at ${JSON.stringify(offset)} on the screen, ${JSON.stringify(await page('({ innerWidth, innerHeight, screen: screen.height, standalone: navigator.standalone })'))}`,
  );
}

/** Safari's own way to the home screen; the names differ between iOS versions, so each step takes what it finds. */
const HOME = /zum home-bildschirm|add to home screen/i;
async function installToHomeScreen() {
  folder = join(OUT, 'install');
  mkdirSync(folder, { recursive: true });
  const press = async (pattern, name) => {
    // Twice at the same place: a sheet still slides.
    let found = await device.find(pattern, { timeout: 45_000 });
    for (let i = 0; found && i < 10; i++) {
      await sleep(500);
      const again = await device.find(pattern);
      const rests = again && Math.abs(again.y - found.y) < 1;
      found = again;
      if (rests) break;
    }
    if (!found) {
      await picture(`missing-${name}`);
      writeFileSync(join(folder, `missing-${name}.xml`), (await device.elements()).xml);
      throw new Error(`no "${name}" in Safari`);
    }
    await device.tap(found);
    await sleep(1500);
    await picture(name);
  };
  if (!(await device.find(/^(teilen|share|ShareButton)$/i, { timeout: 2000 })))
    await press(/^(weitere|mehr|more|MoreMenuButton)$/i, 'more');
  await press(/^(teilen|share|ShareButton)$/i, 'share');
  writeFileSync(join(folder, 'share.xml'), (await device.elements()).xml);
  // The other actions are behind the last round button.
  if (!(await device.find(HOME, { timeout: 4000 })))
    await press(/^(mehr(\s+anzeigen)?|(view\s+)?more)$/i, 'share-all');
  writeFileSync(join(folder, 'share-all.xml'), (await device.elements()).xml);
  // What another process draws appears late.
  for (let i = 0; i < 3 && !((await device.find(HOME, { timeout: 15_000 }))?.y < 800); i++) {
    await device.drag({ x: 200, y: 700 }, { x: 200, y: 400 });
    await sleep(1500);
  }
  await press(HOME, 'add-to-home-screen');
  await press(/^(hinzufügen|add)$/i, 'add');
  await sleep(2000);
  await picture('home-screen');
}
// iOS drops the hyphen of the name.
const ICON = /^Fleisch.Teufel$/;
async function openFromHomeScreen() {
  await device.mobile('pressButton', { name: 'home' });
  await sleep(1500);
  await device.mobile('activateApp', { bundleId: 'com.apple.springboard' });
  let icon = await device.find(ICON, { type: /Icon/, timeout: 3000 });
  for (let i = 0; !icon && i < 3; i++) {
    await device.drag({ x: 350, y: 400 }, { x: 40, y: 400 });
    await sleep(1000);
    icon = await device.find(ICON, { type: /Icon/, timeout: 2000 });
  }
  if (!icon) throw new Error('no icon on the home screen');
  await device.tap(icon);
  await sleep(2500);
}

const chosen = Object.entries(SCENARIOS).filter(([name]) => !ONLY || ONLY.split(',').includes(name));
let ok = true;
mkdirSync(OUT, { recursive: true });
try {
  const registered = await fetch(`http://127.0.0.1:${API_PORT}/api/auth/register`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(ACCOUNT),
  });
  say(
    `## ${device.capabilities['appium:deviceName'] ?? device.capabilities.deviceName ?? 'iPhone'}, iOS ${device.capabilities['appium:platformVersion'] ?? device.capabilities.platformVersion ?? '?'}\n`,
  );
  if (!registered.ok) throw new Error(`register: ${registered.status}`);
  const visit = () => simctl('openurl', UDID, `${ORIGIN}/login`);
  // Safari's first start may outlast `simctl` on a busy runner.
  for (let i = 0; i < 6; i++) {
    await visit().catch((e) => console.log('openurl:', e.message));
    if (await page('1', 40_000).catch(() => 0)) break;
  }
  await prepare();
  await seedList();
  // Safari's bubble about its new menu takes the first touch.
  const bubble = await device.find(/^(close|schließen)$/i, { timeout: 5000 });
  if (bubble) await device.tap(bubble);
  await sleep(1000);
  await picture('list');
  await calibrate();
  // The first keyboard after the boot is slow: not in a film.
  await openKeyboard();
  await readKeys();
  // The installed app is what counts (`SAFARI=1`: both).
  if (process.env.SAFARI)
    ok = (await runAll('safari', chosen)) && ok;

  try {
    await openList();
    await installToHomeScreen().catch(async (e) => {
      console.log('second way to the home screen:', e.message);
      await device.mobile('terminateApp', { bundleId: 'com.apple.mobilesafari' });
      await simctl('openurl', UDID, `${ORIGIN}${list}`);
      await sleep(8000);
      await until(`!!probe.field()`, 60_000);
      await installToHomeScreen();
    });
    state.standalone = true;
    await openFromHomeScreen();
    await picture('opened');
    await prepare();
    await until(`!!document.querySelector('a[href="${list}"]')`, 30_000);
    await openList();
    await calibrate();
    reopen = openFromHomeScreen;
    ok = (await runAll('standalone', chosen)) && ok;
  } catch (e) {
    ok = false;
    say(`\n### Home screen app: not opened\n\n- ${e.message}`);
    await picture('failed');
    writeFileSync(join(folder, 'failed.xml'), (await device.elements()).xml);
  }
} catch (e) {
  ok = false;
  say(`\nStopped: ${e.message}`);
  const seen = await page('({ path: location.pathname, errors: probe.errors() })').catch(() => null);
  if (seen) say(`- the page then: ${JSON.stringify(seen)}`);
  folder = OUT;
  await picture('failed');
} finally {
  writeFileSync(join(OUT, 'summary.md'), `${summary.join('\n')}\n`);
  await device.close().catch(() => {});
  close();
}
process.exit(ok ? 0 : 1);
