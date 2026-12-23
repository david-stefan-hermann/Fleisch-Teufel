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
// The first start on a fresh image can take longer than a request may.
const open = () => openDevice({ udid: UDID, wda: WDA });
const device = await open().catch(open);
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
const step = (name) => steps.push({ t: Date.now(), name });
const picture = async (name) => {
  step(`picture ${name}`);
  await device.screenshot(join(folder, `${name}.png`));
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
async function type(text) {
  if (!keys) {
    const { found, xml } = await device.elements();
    writeFileSync(join(folder, 'keyboard.xml'), xml);
    keys = new Map(found.filter((e) => e.type === 'Key').map((e) => [(e.name || e.label).toLowerCase(), e]));
    const send = found.findLast(
      (e) => e.type === 'Button' && /^(senden|send|return|eingabe)$/i.test(e.name || e.label),
    );
    if (send) keys.set('\n', send);
    const space = keys.get('space') ?? keys.get('leerzeichen');
    if (space) keys.set(' ', space);
  }
  const points = [...text.toLowerCase()].map((c) => keys.get(c));
  const missing = points.indexOf(undefined);
  if (missing >= 0) {
    const has = [...keys.keys()].join(' ');
    keys = null;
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
  await page(`void setTimeout(() => location.assign(${JSON.stringify(list)}), 50)`);
  await sleep(1500);
  await until(`!!probe.field() && !!document.querySelector('[data-entry]')`);
  await sleep(700);
}

/** One native element on the screen, for the text menu and the bar above the keyboard. */
async function nativeWords(pattern) {
  const { found, xml } = await device.elements();
  writeFileSync(join(folder, `native-${steps.length}.xml`), xml);
  return [...new Set(found.map((e) => e.label || e.name).filter((n) => pattern.test(n)))];
}
const TEXT_MENU =
  /^(kopieren|copy|ausschneiden|cut|einsetzen|paste|nachschlagen|look up|übersetzen|translate|alles auswählen|select all)$/i;

const SCENARIOS = {
  /** 1: the head while the keyboard opens and closes, at the top and in the middle of the list. */
  async 'focus-field'(note) {
    await picture('before');
    await openKeyboard();
    await picture('open');
    note('keyboard open', await keyboardOpen());
    await page('document.activeElement.blur()');
    await sleep(1500);
    await page('scrollTo(0, 400)');
    await sleep(500);
    step('scrolled to 400');
    await openKeyboard();
    await picture('open-scrolled');
  },
  /** 2: a long text, the app in the background and back. */
  async background(note) {
    await openKeyboard();
    await type('brot und butter und milch und eier und wurst');
    await sleep(500);
    await picture('typed');
    const look = `(({ value, selectionStart, scrollTop, clientHeight }) => ({ value, selectionStart, scrollTop, clientHeight, scrollY: Math.round(scrollY), focused: document.activeElement === probe.field() }))(probe.field())`;
    note('before', await page(look));
    step('home');
    await device.mobile('pressButton', { name: 'home' });
    await sleep(4000);
    await reopen();
    step('back');
    await sleep(2500);
    await picture('back');
    note('after', await page(look));
    await openKeyboard();
    await picture('tapped-again');
    note('after a tap', await page(look));
    await page(`probe.fill('')`);
  },
  /** 3: several entries one after the other, then the list scrolled under the open keyboard. */
  async 'type-and-scroll'(note) {
    await openKeyboard();
    for (const text of ['brot', 'milch', 'eier']) {
      await type(text);
      await type('\n');
      await sleep(900);
    }
    await picture('typed');
    note('keyboard open', await keyboardOpen());
    const middle = onScreen(await page('({ x: innerWidth / 2, y: visualViewport.height / 2 })'));
    for (const by of [150, 150, -150, -150, -150]) {
      step(`drag ${by}`);
      await device.drag({ x: middle.x, y: middle.y - by / 2 }, { x: middle.x, y: middle.y + by / 2 }, 250);
      await sleep(900);
    }
    await picture('scrolled');
    note('keyboard still open', await keyboardOpen());
  },
  /** 4: an entry in the middle changed, cancelled, changed again and sent. */
  async 'edit-entry'(note) {
    await page('scrollTo(0, 300)');
    await sleep(500);
    const at = async (when) =>
      note(
        when,
        await page(`({ row: Math.round(probe.at(${row('Artikel 12')}).y), scrollY: Math.round(scrollY) })`),
      );
    await at('row at rest');
    await tap(row('Artikel 12'));
    await sleep(1500);
    await at('row while changing');
    await picture('changing');
    await tap(named('Bearbeiten abbrechen'));
    await sleep(1500);
    await at('row after cancel');
    await picture('cancelled');
    await tap(row('Artikel 12'));
    await sleep(1200);
    await at('row while changing again');
    await type('x');
    await type('\n');
    await sleep(1500);
    await at('row after sending');
    await picture('sent');
  },
  /** 5: a row held until the selection starts. */
  async 'hold-row'(note) {
    await page('scrollTo(0, 0)');
    await sleep(300);
    const p = await where(row('Artikel 4'));
    for (const ms of [650, 1500]) {
      step(`hold ${ms}`);
      await device.hold(p, ms);
      await sleep(150);
      await picture(`held-${ms}`);
      await sleep(1000);
      note(`text menu after ${ms} ms`, await nativeWords(TEXT_MENU));
      note(`marked text after ${ms} ms`, await page('String(getSelection())'));
      note(`selecting after ${ms} ms`, await page(`!!${named('Aktionen für die Auswahl')}`));
      await picture(`held-${ms}-later`);
      await openList();
    }
  },
  /** 6: from the dialog to the name of a new group. */
  async 'new-group'(note) {
    await tap(named('Aktionen für die Liste'));
    await sleep(500);
    await tap(named('Auswählen'));
    await sleep(500);
    await tap(row('Artikel 2'));
    await tap(row('Artikel 3'));
    await tap(named('Aktionen für die Auswahl'));
    await sleep(500);
    await tap(named('Gruppieren'));
    await sleep(700);
    await picture('dialog');
    await tap(named('Neue Gruppe'));
    await sleep(5000);
    await picture('naming');
    note('keyboard open', await keyboardOpen());
    note('focus', await page('document.activeElement.tagName'));
  },
  /** 7: what the bar above the keyboard offers. */
  async 'keyboard-bar'(note) {
    await openKeyboard();
    await picture('bar');
    note('contacts or passwords', await nativeWords(/passw|kontakt|contact|autofill|automatisch ausf/i));
  },
};

let reopen = () => device.mobile('activateApp', { bundleId: 'com.apple.mobilesafari' });

async function runScenario(mode, name, scenario) {
  folder = join(OUT, mode, name);
  mkdirSync(folder, { recursive: true });
  steps = [];
  const notes = {};
  let failure = null;
  let film;
  try {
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
    } catch {
      /* the screen is gone as well */
    }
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
  for (const key of ['headOnScreen', 'footOnScreen', 'vvTop', 'vvHeight', 'scrollY', 'fieldHeight'])
    say(`- ${key}: ${range(key)}`);
  return !failure;
}

/** Signs in inside the page and measures where the page lies on the screen. */
async function prepare() {
  await until(`document.readyState === 'complete'`, 120_000);
  // What the login form does, without its fields: Safari would offer to save the password.
  const login = JSON.stringify({
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(ACCOUNT),
  });
  await page(`fetch('/api/auth/login', ${login}).then((r) => r.json())
    .then(({ user }) => localStorage.setItem('ft.user', JSON.stringify(user)))`);
  await page(`localStorage.setItem('ft.installHintDismissed', '1')`);
  await page(`void setTimeout(() => location.assign('/shopping'), 50)`);
  await sleep(2500);
  await until(`!!${named('Neue Liste')}`, 30_000);
}
async function calibrate() {
  const p = { x: 200, y: 400 };
  await page('probe.start()');
  await device.tap(p);
  await sleep(500);
  const touch = await page('probe.lastTouch()');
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
    let found = await device.find(pattern);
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
  if (!(await device.find(HOME, { timeout: 1500 })))
    await press(/^(mehr(\s+anzeigen)?|(view\s+)?more)$/i, 'share-all');
  writeFileSync(join(folder, 'share-all.xml'), (await device.elements()).xml);
  for (let i = 0; i < 3 && !((await device.find(HOME, { timeout: 1000 }))?.y < 800); i++) {
    await device.drag({ x: 200, y: 700 }, { x: 200, y: 400 });
    await sleep(1500);
  }
  await press(HOME, 'add-to-home-screen');
  await press(/^(hinzufügen|add)$/i, 'add');
  await sleep(2000);
  await picture('home-screen');
}
const ICON = /^Fleisch-Teufel$/;
async function openFromHomeScreen() {
  await device.mobile('pressButton', { name: 'home' });
  await sleep(1500);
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
  await visit().catch(() => sleep(10_000).then(visit));
  await prepare();
  await page(`${named('Neue Liste')}.click()`);
  await until('!!probe.field()');
  await page(`probe.fill(${JSON.stringify(ENTRIES.join('\n'))})`);
  await sleep(300);
  await page(
    `probe.field().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))`,
  );
  await until(`!!${row('Artikel 24')}`);
  list = await page('location.pathname');
  await sleep(1000);
  // Safari's bubble about its new menu takes the first touch.
  const bubble = await device.find(/^(close|schließen)$/i, { timeout: 5000 });
  if (bubble) await device.tap(bubble);
  await sleep(1000);
  await picture('list');
  await calibrate();
  // The first keyboard after the boot is slow: not in a film.
  await openKeyboard();
  for (const [name, scenario] of chosen) ok = (await runScenario('safari', name, scenario)) && ok;

  try {
    await openList();
    await installToHomeScreen();
    state.standalone = true;
    await openFromHomeScreen();
    await picture('opened');
    await prepare();
    await until(`!!document.querySelector('a[href="${list}"]')`, 30_000);
    await openList();
    keys = null;
    await calibrate();
    reopen = openFromHomeScreen;
    for (const [name, scenario] of chosen) ok = (await runScenario('standalone', name, scenario)) && ok;
  } catch (e) {
    ok = false;
    say(`\n### Home screen app: not opened\n\n- ${e.message}`);
    await picture('failed');
    writeFileSync(join(folder, 'failed.xml'), (await device.elements()).xml);
  }
} catch (e) {
  ok = false;
  say(`\nStopped: ${e.message}`);
  folder = OUT;
  await picture('failed');
} finally {
  writeFileSync(join(OUT, 'summary.md'), `${summary.join('\n')}\n`);
  await device.close().catch(() => {});
  close();
}
process.exit(ok ? 0 : 1);
