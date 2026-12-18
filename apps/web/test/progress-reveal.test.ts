import { afterEach, describe, expect, it } from 'vitest';

import {
  isRevealed,
  setRevealed,
  subscribeRevealed,
  toggleRevealed,
} from '../src/features/progress/photos/reveal';

function setVisibility(state: DocumentVisibilityState) {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state });
  document.dispatchEvent(new Event('visibilitychange'));
}

afterEach(() => {
  setVisibility('visible');
  setRevealed(false);
});

describe('progress photo reveal', () => {
  it('starts blurred and toggles', () => {
    expect(isRevealed()).toBe(false);
    toggleRevealed();
    expect(isRevealed()).toBe(true);
    toggleRevealed();
    expect(isRevealed()).toBe(false);
  });

  it('goes back to blurred when the app is hidden and tells listeners', () => {
    let calls = 0;
    const stop = subscribeRevealed(() => (calls += 1));
    setRevealed(true);
    setVisibility('hidden');
    expect(isRevealed()).toBe(false);
    expect(calls).toBe(2);
    setVisibility('visible');
    expect(isRevealed()).toBe(false);
    stop();
  });
});
