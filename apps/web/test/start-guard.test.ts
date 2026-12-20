import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { MOUNTED_ATTR, START_GUARD_KEY, signalAppMounted, startGuardMessage } from '@/app/startSignal';
import { clearErrorLog, errorLogText } from '@/lib/errorLog';

interface Mark {
  at: number;
  by: string;
}
interface Decision {
  mounted: boolean;
  visibleMs: number;
  mark: Mark | null;
  now: number;
  online: boolean;
  controlled: boolean;
}
interface Env {
  now: () => number;
  visible: () => boolean;
  mounted: () => boolean;
  readMark: () => Mark | null;
  writeMark: (m: Mark) => void;
  online: () => boolean;
  controlled: () => boolean;
  reload: () => void;
  showFallback: () => void;
  every: (fn: () => void, ms: number) => () => void;
}
interface Guard {
  KEY: string;
  MOUNTED_ATTR: string;
  BLANK_MS: number;
  TICK_MS: number;
  MARK_TTL_MS: number;
  decide: (s: Decision) => 'mounted' | 'wait' | 'reload' | 'fallback';
  start: (env: Env) => void;
  renderFallback: (doc: Document, onReload: () => void) => void;
}

const source = readFileSync(join(__dirname, '../public/start-guard.js'), 'utf8');

function loadGuard(): Guard {
  const win: { ftStartGuardManual: boolean; ftStartGuard?: Guard } = { ftStartGuardManual: true };
  // The file is a plain script for the browser: evaluate it with a stand-in window.
  new Function('window', source)(win);
  return win.ftStartGuard!;
}

const guard = loadGuard();

function base(patch: Partial<Decision> = {}): Decision {
  return {
    mounted: false,
    visibleMs: 0,
    mark: null,
    now: 1_000_000,
    online: true,
    controlled: false,
    ...patch,
  };
}

describe('start guard decision', () => {
  it('shares its keys with the app', () => {
    expect(guard.KEY).toBe(START_GUARD_KEY);
    expect(guard.MOUNTED_ATTR).toBe(MOUNTED_ATTR);
  });

  it('a mounted app is never touched, however late', () => {
    expect(guard.decide(base({ mounted: true, visibleMs: 60_000 }))).toBe('mounted');
  });

  it('waits until the app was visible long enough', () => {
    expect(guard.decide(base({ visibleMs: guard.BLANK_MS - 1 }))).toBe('wait');
    expect(guard.decide(base({ visibleMs: guard.BLANK_MS }))).toBe('reload');
  });

  it('reloads only once: a fresh mark shows the fallback', () => {
    const now = 5_000_000;
    expect(guard.decide(base({ now, visibleMs: 9000, mark: { at: now - 10_000, by: 'guard' } }))).toBe(
      'fallback',
    );
    expect(guard.decide(base({ now, visibleMs: 9000, mark: { at: now - 10_000, by: 'button' } }))).toBe(
      'fallback',
    );
  });

  it('an old mark from an earlier start does not block a reload', () => {
    const now = 5_000_000;
    const mark = { at: now - guard.MARK_TTL_MS - 1, by: 'guard' };
    expect(guard.decide(base({ now, visibleMs: 9000, mark }))).toBe('reload');
  });

  it('offline it reloads only with a controlling service worker', () => {
    expect(guard.decide(base({ visibleMs: 9000, online: false, controlled: false }))).toBe('fallback');
    expect(guard.decide(base({ visibleMs: 9000, online: false, controlled: true }))).toBe('reload');
  });
});

function fakeEnv(opts: { visible?: () => boolean; mounted?: () => boolean; mark?: Mark | null } = {}) {
  let clock = 1_000_000;
  let tick: (() => void) | null = null;
  const calls = { reload: 0, fallback: 0, marks: [] as Mark[] };
  let mark = opts.mark ?? null;
  const env: Env = {
    now: () => clock,
    visible: opts.visible ?? (() => true),
    mounted: opts.mounted ?? (() => false),
    readMark: () => mark,
    writeMark: (m) => {
      mark = m;
      calls.marks.push(m);
    },
    online: () => true,
    controlled: () => false,
    reload: () => calls.reload++,
    showFallback: () => calls.fallback++,
    every: (fn) => {
      tick = fn;
      return () => {
        tick = null;
      };
    },
  };
  const advance = (ms: number) => {
    for (let t = 0; t < ms && tick; t += guard.TICK_MS) {
      clock += guard.TICK_MS;
      tick();
    }
  };
  return { env, calls, advance, running: () => tick !== null };
}

describe('start guard run', () => {
  it('reloads a blank start once after the visible delay and leaves a mark', () => {
    const f = fakeEnv();
    guard.start(f.env);
    f.advance(guard.BLANK_MS - guard.TICK_MS);
    expect(f.calls.reload).toBe(0);
    f.advance(guard.TICK_MS);
    expect(f.calls.reload).toBe(1);
    expect(f.calls.marks).toEqual([{ at: 1_000_000 + guard.BLANK_MS, by: 'guard' }]);
    expect(f.running()).toBe(false);
  });

  it('hidden time does not count', () => {
    let visible = false;
    const f = fakeEnv({ visible: () => visible });
    guard.start(f.env);
    f.advance(60_000);
    expect(f.calls.reload).toBe(0);
    visible = true;
    f.advance(guard.BLANK_MS);
    expect(f.calls.reload).toBe(1);
  });

  it('the second blank start shows the fallback instead of reloading again', () => {
    const f = fakeEnv({ mark: { at: 1_000_000 - 3000, by: 'guard' } });
    guard.start(f.env);
    f.advance(guard.BLANK_MS);
    expect(f.calls.reload).toBe(0);
    expect(f.calls.fallback).toBe(1);
  });

  it('stands down for good once the app mounted, also a slow one', () => {
    let mounted = false;
    const f = fakeEnv({ mounted: () => mounted });
    guard.start(f.env);
    f.advance(guard.BLANK_MS - 1000);
    mounted = true;
    f.advance(guard.TICK_MS);
    expect(f.running()).toBe(false);
    expect(f.calls.reload + f.calls.fallback).toBe(0);
  });
});

describe('start guard fallback', () => {
  beforeEach(() => {
    document.body.innerHTML = '<div id="root"></div>';
  });

  it('shows the app name and one "Neu laden" button that reloads', () => {
    let reloads = 0;
    guard.renderFallback(document, () => reloads++);
    const root = document.getElementById('root')!;
    expect(root.querySelector('h1')?.textContent).toBe('Fleisch-Teufel');
    const buttons = root.querySelectorAll('button');
    expect(buttons).toHaveLength(1);
    const button = buttons[0]!;
    expect(button.textContent).toBe('Neu laden');
    button.click();
    expect(reloads).toBe(1);
  });
});

describe('app mounted signal', () => {
  beforeEach(() => {
    clearErrorLog();
    sessionStorage.clear();
    document.documentElement.removeAttribute(MOUNTED_ATTR);
  });
  afterEach(() => {
    clearErrorLog();
    sessionStorage.clear();
  });

  it('marks the document mounted and logs nothing on a normal start', () => {
    signalAppMounted();
    expect(document.documentElement.hasAttribute(MOUNTED_ATTR)).toBe(true);
    expect(errorLogText()).toBe('');
  });

  it('after a guard reload it writes one line and clears the mark', () => {
    sessionStorage.setItem(START_GUARD_KEY, JSON.stringify({ at: Date.now(), by: 'guard' }));
    signalAppMounted();
    signalAppMounted(); // StrictMode runs the effect twice
    expect(sessionStorage.getItem(START_GUARD_KEY)).toBeNull();
    const text = errorLogText();
    expect(text).toContain('[start] Blank start: reloaded once by the start guard');
    expect(text.split('\n\n')).toHaveLength(1);
  });

  it('names a reload by the fallback button', () => {
    expect(startGuardMessage(JSON.stringify({ at: 1, by: 'button' }))).toContain('with the button');
    expect(startGuardMessage('garbage')).toBe('Blank start: reloaded once by the start guard');
  });
});
