import { act, cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { keyboardInsets, KEYBOARD_SETTLE_MS, ViewportVars } from '@/hooks/useVisualViewport';
import { bottomBarsPx } from '@/lib/bottomBars';

/** What a page that follows the iOS keyboard is told (`--kb-top`, `--kb-bottom`, `--kb-height`). */

describe('keyboardInsets', () => {
  it('splits what the keyboard covers into the part above and below the visible area', () => {
    expect(keyboardInsets(844, { height: 508, offsetTop: 0 })).toEqual({ top: 0, bottom: 336, height: 336 });
    expect(keyboardInsets(844, { height: 508, offsetTop: 100 })).toEqual({
      top: 100,
      bottom: 236,
      height: 336,
    });
    expect(keyboardInsets(844, { height: 508, offsetTop: 336 })).toEqual({
      top: 336,
      bottom: 0,
      height: 336,
    });
  });
  it('an offset without a keyboard, a bounce and a taller visible area count for nothing', () => {
    const none = { top: 0, bottom: 0, height: 0 };
    expect(keyboardInsets(844, { height: 844, offsetTop: 24 })).toEqual(none);
    expect(keyboardInsets(844, { height: 844, offsetTop: -9 })).toEqual(none);
    expect(keyboardInsets(844, { height: 860, offsetTop: 0 })).toEqual(none);
  });
});

describe('ViewportVars with a keyboard', () => {
  const vv = Object.assign(new EventTarget(), { height: 0, offsetTop: 0 });
  const covered = (px: number) =>
    act(() => {
      vv.height = window.innerHeight - px;
      vv.dispatchEvent(new Event('resize'));
    });
  const bottom = () => document.documentElement.style.getPropertyValue('--kb-bottom');
  let view: ReturnType<typeof render>;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('visualViewport', vv);
    vv.height = window.innerHeight;
    view = render(
      <>
        <ViewportVars />
        <textarea aria-label="Feld" />
        <input aria-label="Haken" type="checkbox" />
      </>,
    );
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('counts only while a text field has the focus', () => {
    covered(300);
    expect(bottom()).toBe('');
    act(() => view.getByLabelText('Haken').focus());
    expect(bottom()).toBe('');
    act(() => view.getByLabelText('Feld').focus());
    expect(bottom()).toBe('300px');
  });

  it('follows the keyboard away after the focus went, then drops what iOS leaves behind', () => {
    const field = view.getByLabelText('Feld');
    act(() => field.focus());
    covered(300.4);
    act(() => field.blur());
    // Still there, however late the next step comes.
    act(() => vi.advanceTimersByTime(KEYBOARD_SETTLE_MS * 3));
    expect(bottom()).toBe('300px');
    covered(180.6);
    expect(bottom()).toBe('181px');
    covered(24);
    expect(bottom()).toBe('24px');
    act(() => vi.advanceTimersByTime(KEYBOARD_SETTLE_MS));
    expect(bottom()).toBe('0px');
    covered(25);
    expect(bottom()).toBe('0px');
  });

  it('fractions around one place write nothing new', () => {
    act(() => view.getByLabelText('Feld').focus());
    covered(300.4);
    covered(300.6);
    expect(bottom()).toBe('300px');
    covered(301);
    expect(bottom()).toBe('301px');
  });
});

describe('bottomBarsPx above a keyboard', () => {
  const visible = { top: 0, bottom: 508 };
  it('counts a field that stands on the keyboard, a tall one too', () => {
    expect(bottomBarsPx(844, 34, [{ top: 440, height: 68 }], visible)).toBe(404);
    expect(bottomBarsPx(844, 34, [{ top: 230, height: 278 }], visible)).toBe(614);
  });
  it('never falls behind the keyboard without a bar', () => {
    expect(bottomBarsPx(844, 34, [], visible)).toBe(336);
    expect(bottomBarsPx(844, 34, [{ top: 90, height: 60 }], visible)).toBe(336);
  });
});
