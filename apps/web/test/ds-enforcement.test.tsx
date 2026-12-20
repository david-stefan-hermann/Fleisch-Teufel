import { act, cleanup, render, screen } from '@testing-library/react';
import { StrictMode, useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TextAreaField } from '@/components/Field';
import { compareKey, PHOTO_COMPARE_STEP } from '@/components/PhotoCompare';
import type { AssistantSkin } from '@/db/dexie';
import { SKIN_URL_GRACE_MS, useSkinUrls } from '@/features/assistant/skins/useSkin';
import { CONTROLS, findSmallTargets } from '../e2e/tapTargets';

/** Tests for the enforcement round of the design system (findings H1, M4, L7 of the library review). */

afterEach(() => cleanup());

describe('tap targets see every control (H1)', () => {
  const original = {
    rect: Element.prototype.getBoundingClientRect,
    scroll: Element.prototype.scrollIntoView,
    fromPoint: document.elementFromPoint,
    style: window.getComputedStyle,
  };
  beforeEach(() => {
    Element.prototype.getBoundingClientRect = function (this: Element) {
      // Every element a 32 px square at the same place; nothing answers a hit test.
      const b = { left: 100, top: 100, width: 32, height: 32 };
      return { ...b, x: 100, y: 100, right: 132, bottom: 132, toJSON: () => b } as DOMRect;
    };
    Element.prototype.scrollIntoView = () => {};
    document.elementFromPoint = () => null;
    // jsdom computes no pseudo elements: no `after:` areas here.
    window.getComputedStyle = (el: Element, pseudo?: string | null) =>
      pseudo ? ({ content: 'none' } as CSSStyleDeclaration) : original.style(el);
  });
  afterEach(() => {
    Element.prototype.getBoundingClientRect = original.rect;
    Element.prototype.scrollIntoView = original.scroll;
    document.elementFromPoint = original.fromPoint;
    window.getComputedStyle = original.style;
    document.body.innerHTML = '';
  });

  it.each([
    ['<div role="button">a</div>', 'div "a" 32×32'],
    ['<span role="link">b</span>', 'span "b" 32×32'],
    ['<div tabindex="0">c</div>', 'div "c" 32×32'],
    ['<details><summary>d</summary></details>', 'summary "d" 32×32'],
    ['<div role="listbox" aria-label="e"></div>', 'div "e" 32×32'],
  ])('measures %s', (html, found) => {
    document.body.innerHTML = html;
    expect(findSmallTargets([CONTROLS, null])).toContain(found);
  });

  it('leaves a tab stop out of the tab order alone (tabindex -1)', () => {
    document.body.innerHTML = '<div tabindex="-1">f</div>';
    expect(findSmallTargets([CONTROLS, null])).toEqual([]);
  });
});

describe('TextAreaField named by its card title', () => {
  it('takes the title as its name and draws no label of its own', () => {
    function Note() {
      const [v, setV] = useState('');
      return (
        <section>
          <h2 id="t">Notiz</h2>
          <TextAreaField labelledBy="t" value={v} onChange={setV} />
        </section>
      );
    }
    const { container } = render(<Note />);
    expect(screen.getByRole('textbox', { name: 'Notiz' })).toBeTruthy();
    expect(container.querySelector('label')).toBeNull();
  });

  it('keeps its own label otherwise', () => {
    render(<TextAreaField label="Notiz (optional)" value="" onChange={() => {}} />);
    expect(screen.getByRole('textbox', { name: 'Notiz (optional)' })).toBeTruthy();
  });
});

describe('PhotoCompare keys', () => {
  it('moves by the step, clamps, Home and End jump, other keys do nothing', () => {
    expect(compareKey('ArrowLeft', 50)).toBe(50 - PHOTO_COMPARE_STEP);
    expect(compareKey('ArrowRight', 98)).toBe(100);
    expect(compareKey('ArrowLeft', 2)).toBe(0);
    expect(compareKey('Home', 40)).toBe(0);
    expect(compareKey('End', 40)).toBe(100);
    expect(compareKey('a', 40)).toBeNull();
  });
});

describe('useSkinUrls without a state write in an effect (L7)', () => {
  const skin = (id: string) =>
    ({
      id,
      manifest: { images: { ruhe: 'ruhe.png', lauf: 'lauf.png' } },
      images: {
        'ruhe.png': { bytes: new ArrayBuffer(4), type: 'image/png' },
        'lauf.png': { bytes: new ArrayBuffer(4), type: 'image/png' },
      },
    }) as unknown as AssistantSkin;
  let made: string[];
  let revoked: string[];
  beforeEach(() => {
    vi.useFakeTimers();
    made = [];
    revoked = [];
    URL.createObjectURL = () => {
      const u = `blob:t/${made.length + 1}`;
      made.push(u);
      return u;
    };
    URL.revokeObjectURL = (u: string) => void revoked.push(u);
  });
  afterEach(() => vi.useRealTimers());

  function Show({ s }: { s: AssistantSkin | undefined }) {
    const urls = useSkinUrls(s);
    return <span data-testid="urls">{urls ? Object.values(urls).join(' ') : 'none'}</span>;
  }

  it('makes the URLs once per pack, also under StrictMode, and never shows a revoked one', () => {
    const a = skin('a');
    const view = render(
      <StrictMode>
        <Show s={a} />
        <Show s={a} />
      </StrictMode>,
    );
    const shown = screen.getAllByTestId('urls').map((e) => e.textContent);
    expect(shown).toEqual(['blob:t/1 blob:t/2', 'blob:t/1 blob:t/2']);
    expect(made).toHaveLength(2);
    // A re-read record of the same pack (a new object) keeps the URLs.
    view.rerender(
      <StrictMode>
        <Show s={skin('a')} />
        <Show s={skin('a')} />
      </StrictMode>,
    );
    act(() => void vi.advanceTimersByTime(SKIN_URL_GRACE_MS * 2));
    expect(made).toHaveLength(2);
    expect(revoked).toEqual([]);
  });

  it('revokes them a moment after the last component stopped showing the pack', () => {
    const view = render(<Show s={skin('b')} />);
    expect(screen.getByTestId('urls').textContent).toBe('blob:t/1 blob:t/2');
    view.rerender(<Show s={undefined} />);
    expect(screen.getByTestId('urls').textContent).toBe('none');
    expect(revoked).toEqual([]);
    act(() => void vi.advanceTimersByTime(SKIN_URL_GRACE_MS));
    expect(revoked).toEqual(['blob:t/1', 'blob:t/2']);
  });
});
