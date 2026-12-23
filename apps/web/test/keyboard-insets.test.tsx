import { act, cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ViewportVars } from '@/hooks/useVisualViewport';
import { closeKeyboard, expectKeyboard, KEYBOARD_WAIT_MS } from '@/lib/keyboard';
import { bottomBarsPx } from '@/lib/bottomBars';

/** What a page that follows the iOS keyboard is told (`--kb-height`). */

describe('ViewportVars with a keyboard', () => {
  const vv = Object.assign(new EventTarget(), { height: 0, offsetTop: 0 });
  const covered = (px: number) =>
    act(() => {
      vv.height = window.innerHeight - px;
      vv.dispatchEvent(new Event('resize'));
    });
  const room = () => document.documentElement.style.getPropertyValue('--kb-height');
  let view: ReturnType<typeof render>;

  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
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
    expect(room()).toBe('');
    act(() => view.getByLabelText('Haken').focus());
    expect(room()).toBe('');
    act(() => view.getByLabelText('Feld').focus());
    expect(room()).toBe('300px');
  });

  it('the room goes with the focus, whatever iOS still reports or leaves behind', async () => {
    const field = view.getByLabelText('Feld');
    act(() => field.focus());
    covered(300.4);
    await act(async () => field.blur());
    expect(room()).toBe('0px');
    covered(180.6);
    covered(24);
    expect(room()).toBe('0px');
  });

  it('makes the room before the focus with the height of the last time, and corrects it', async () => {
    const field = view.getByLabelText('Feld');
    const height = window.innerHeight;
    const open = (px: number) => {
      act(() => {
        expectKeyboard();
        field.focus();
      });
      covered(px);
      act(() => vi.advanceTimersByTime(200));
    };
    // The first time nothing is known.
    act(() => expectKeyboard());
    expect(room()).toBe('');
    open(300);
    act(() => closeKeyboard());
    covered(0);
    expect(room()).toBe('0px');
    act(() => expectKeyboard());
    expect(room()).toBe('300px');
    act(() => field.focus());
    // On its way up it is lower: the page already stands where it will.
    covered(170);
    expect(room()).toBe('300px');
    covered(330);
    expect(room()).toBe('330px');
    act(() => closeKeyboard());
    covered(0);
    // A connected keyboard: iOS reports nothing, the room goes again.
    act(() => vi.advanceTimersByTime(200));
    act(() => {
      expectKeyboard();
      field.focus();
    });
    expect(room()).toBe('300px');
    act(() => vi.advanceTimersByTime(KEYBOARD_WAIT_MS + 20));
    expect(room()).toBe('0px');
    expect(window.innerHeight).toBe(height);
  });

  it('in the background and just after coming back the page stands still', () => {
    act(() => view.getByLabelText('Feld').focus());
    covered(300);
    const state = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    covered(0);
    expect(room()).toBe('300px');
    state.mockReturnValue('visible');
    act(() => void document.dispatchEvent(new Event('visibilitychange')));
    covered(0);
    expect(room()).toBe('300px');
    covered(290);
    expect(room()).toBe('290px');
    state.mockRestore();
  });

  it('a report that only forgets the bar over the keyboard moves nothing and is not remembered', () => {
    const field = view.getByLabelText('Feld');
    act(() => field.focus());
    covered(369);
    covered(301);
    expect(room()).toBe('369px');
    act(() => vi.advanceTimersByTime(200));
    act(() => closeKeyboard());
    covered(0);
    expect(room()).toBe('0px');
    // Wrong from the start.
    act(() => {
      expectKeyboard();
      field.focus();
    });
    expect(room()).toBe('369px');
    covered(301);
    expect(room()).toBe('369px');
    // Another keyboard is followed.
    covered(325);
    expect(room()).toBe('325px');
  });

  it('fractions around one place write nothing new', () => {
    act(() => view.getByLabelText('Feld').focus());
    covered(300.4);
    covered(300.6);
    expect(room()).toBe('300px');
    covered(301);
    expect(room()).toBe('301px');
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
