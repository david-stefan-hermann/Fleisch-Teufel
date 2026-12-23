import { execFile, spawn } from 'node:child_process';
import http from 'node:http';
import { setTimeout as sleep } from 'node:timers/promises';
import { promisify } from 'node:util';

const APPIUM = 'http://127.0.0.1:4723';

/** The simulated iPhone: fingers and native elements through Appium, pictures and films through `simctl`. */
export async function openDevice({ udid, wda }) {
  /** Not `fetch`: it gives up after five minutes, and the first session on a busy runner can take longer. */
  async function send(method, path, body) {
    const { status, text } = await new Promise((resolve, reject) => {
      const headers = { 'content-type': 'application/json' };
      const request = http.request(APPIUM + path, { method, headers, timeout: 900_000 }, (answer) => {
        const parts = [];
        answer.on('data', (part) => parts.push(part));
        answer.on('end', () => resolve({ status: answer.statusCode, text: Buffer.concat(parts).toString() }));
      });
      request.on('timeout', () => request.destroy(new Error(`Appium does not answer: ${path}`)));
      request.on('error', reject);
      request.end(body && JSON.stringify(body));
    });
    const { value } = JSON.parse(text);
    if (status !== 200) throw new Error(`${method} ${path.split('/').slice(3).join('/')}: ${value?.message}`);
    return value;
  }
  const { sessionId, capabilities } = await send('POST', '/session', {
    capabilities: {
      alwaysMatch: {
        platformName: 'iOS',
        'appium:automationName': 'XCUITest',
        'appium:udid': udid,
        // No app: elements and fingers always belong to the one in front (Safari, the home screen, the installed app).
        'appium:noReset': true,
        'appium:usePreinstalledWDA': true,
        'appium:prebuiltWDAPath': wda,
        // Without the window of the Simulator app (Appium would boot anew for it) no hardware keyboard is connected, so
        // the software keyboard shows.
        'appium:isHeadless': true,
        'appium:connectHardwareKeyboard': false,
        'appium:forceSimulatorSoftwareKeyboardPresence': true,
        'appium:newCommandTimeout': 600,
        'appium:wdaLaunchTimeout': 300_000,
        'appium:simulatorStartupTimeout': 300_000,
      },
    },
  });
  const session = `/session/${sessionId}`;
  const mobile = (command, args = {}) =>
    send('POST', `${session}/execute/sync`, { script: `mobile: ${command}`, args: [args] });
  await send('POST', `${session}/appium/settings`, {
    settings: { waitForIdleTimeout: 0, animationCoolOffTimeout: 0 },
  });

  const finger = (actions) =>
    send('POST', `${session}/actions`, {
      actions: [{ type: 'pointer', id: 'finger', parameters: { pointerType: 'touch' }, actions }],
    });
  const move = (p, duration = 0) => ({
    type: 'pointerMove',
    duration,
    x: Math.round(p.x),
    y: Math.round(p.y),
  });
  const down = { type: 'pointerDown', button: 0 };
  const up = { type: 'pointerUp', button: 0 };
  const pause = (duration) => ({ type: 'pause', duration });

  /** Native elements now on the screen. */
  async function elements() {
    const xml = await send('GET', `${session}/source`);
    return { xml, found: readElements(xml) };
  }
  /** Never the blocking kind: the page waits for `serve.mjs` meanwhile. */
  const simctl = (...args) => promisify(execFile)('xcrun', ['simctl', ...args], { timeout: 60_000 });

  return {
    capabilities,
    simctl,
    mobile,
    elements,
    tap: (p) => finger([move(p), down, pause(60), up]),
    /** Several taps in one gesture, as fast as a person types. */
    taps: (points) => finger(points.flatMap((p) => [move(p), down, pause(50), up, pause(90)])),
    hold: (p, ms) => finger([move(p), down, pause(ms), up]),
    /** Rests until the row lifts, then moves. */
    dragHeld: (from, to) => finger([move(from), down, pause(600), move(to, 600), pause(200), up]),
    drag: (from, to, ms = 350) => finger([move(from), down, pause(30), move(to, ms), up]),
    /** Waits for a native element whose name or label matches; of several the last one. */
    async find(pattern, { type, timeout = 10_000 } = {}) {
      const until = Date.now() + timeout;
      for (;;) {
        const { found } = await elements();
        const hit = found.findLast(
          (e) => (pattern.test(e.name) || pattern.test(e.label)) && e.visible && (!type || type.test(e.type)),
        );
        if (hit || Date.now() > until) return hit ?? null;
        await sleep(300);
      }
    },
    screenshot: (file) => simctl('io', udid, 'screenshot', file),
    /** Films the screen until the returned function is called. */
    async film(file) {
      const film = spawn('xcrun', ['simctl', 'io', udid, 'recordVideo', '--codec', 'h264', '--force', file]);
      const ended = new Promise((r) => film.on('exit', r));
      await Promise.race([
        new Promise((r) => film.stderr.on('data', (d) => String(d).includes('Recording started') && r())),
        sleep(15_000),
      ]);
      const started = Date.now();
      return {
        started,
        async stop() {
          film.kill('SIGINT');
          await Promise.race([ended, sleep(20_000)]);
        },
      };
    },
    close: () => send('DELETE', session),
  };
}

/**
 * The elements of a page source with the centre of each on the screen. What another process draws (the share sheet) is
 * reported from its own corner: there an element as large as its parent starts at 0, 0 again.
 */
export function readElements(xml) {
  const found = [];
  const parents = [];
  for (const [, closing, type, text = '', alone] of xml.matchAll(
    /<(\/?)XCUIElementType(\w+)((?:\s+[\w-]+="[^"]*")*)\s*(\/?)>/g,
  )) {
    if (closing) {
      parents.pop();
      continue;
    }
    const attr = Object.fromEntries([...text.matchAll(/([\w-]+)="([^"]*)"/g)].map(([, k, v]) => [k, v]));
    const [x, y, width, height] = ['x', 'y', 'width', 'height'].map((k) => Number(attr[k]));
    const parent = parents.at(-1);
    let from = parent?.from ?? { x: 0, y: 0 };
    if (
      parent &&
      x === 0 &&
      y === 0 &&
      (parent.x || parent.y) &&
      width === parent.width &&
      height === parent.height
    )
      from = { x: from.x + parent.x, y: from.y + parent.y };
    if (!alone) parents.push({ x, y, width, height, from });
    found.push({
      type,
      name: attr.name ?? '',
      label: attr.label ?? '',
      visible: attr.visible === 'true',
      x: from.x + x + width / 2,
      y: from.y + y + height / 2,
      width,
      height,
    });
  }
  return found;
}
