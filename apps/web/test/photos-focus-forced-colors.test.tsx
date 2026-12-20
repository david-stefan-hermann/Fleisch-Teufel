import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PhotoButton } from '@/components/PhotoButton';
import { PhotoCompare } from '@/components/PhotoCompare';
import { PhotoStrip, type StripPhoto } from '@/components/PhotoStrip';

vi.mock('@/app/session', () => ({ useDb: () => ({}) }));

/** Bausteine review N5 (focus after removing a photo) and N21 (contrast themes). */

afterEach(cleanup);

const photo = (key: string): StripPhoto => ({ key, blob: null, removable: true });

/** The strip with its owner's state: a removal takes effect right away, or only when `release` runs. */
function Owner({
  initial,
  tone,
  later,
  onAdd,
}: {
  initial: string[];
  tone?: 'default' | 'onPhoto';
  later?: (drop: () => void) => void;
  onAdd?: () => void;
}) {
  const [keys, setKeys] = useState(initial);
  return (
    <PhotoStrip
      photos={keys.map(photo)}
      alt="Mahlzeit"
      max={4}
      tone={tone}
      addLabel="Foto hinzufügen"
      onAdd={onAdd}
      onRemove={(key) => {
        const drop = () => setKeys((all) => all.filter((k) => k !== key));
        if (later) later(drop);
        else drop();
      }}
    />
  );
}

describe('PhotoStrip focus after removing (N5)', () => {
  it('moves the focus to the X of the photo that takes the removed one’s place', () => {
    render(<Owner initial={['a', 'b', 'c']} onAdd={() => {}} />);
    const x = screen.getByRole('button', { name: 'Foto 2 entfernen' });
    x.focus();
    fireEvent.click(x);
    // Photo "c" is now the second one.
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Foto 2 entfernen' }));
  });

  it('takes the X before it when the last photo goes, and the "+" tile when none is left', () => {
    render(<Owner initial={['a', 'b']} onAdd={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'Foto 2 entfernen' }));
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Foto 1 entfernen' }));
    fireEvent.click(screen.getByRole('button', { name: 'Foto 1 entfernen' }));
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Foto hinzufügen' }));
  });

  it('waits until the owner has really removed the photo', () => {
    let release = () => {};
    render(<Owner initial={['a', 'b', 'c']} later={(drop) => (release = drop)} onAdd={() => {}} />);
    const x = screen.getByRole('button', { name: 'Foto 3 entfernen' });
    x.focus();
    fireEvent.click(x);
    expect(document.activeElement).toBe(x);
    act(() => release());
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Foto 2 entfernen' }));
  });

  it('does the same over the camera picture', () => {
    render(<Owner initial={['a', 'b', 'c']} tone="onPhoto" />);
    fireEvent.click(screen.getByRole('button', { name: 'Foto 1 entfernen' }));
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Foto 1 entfernen' }));
  });
});

describe('contrast themes (N21)', () => {
  const css = readFileSync(join(__dirname, '../src/index.css'), 'utf8');
  const forced = css.slice(css.lastIndexOf('@media (forced-colors: active)'));
  const block = forced.slice(0, forced.indexOf('\n}\n'));

  it('outlines the shown photo of a series, which marks itself with aria-current="true"', () => {
    render(<PhotoButton state="current" selected aria-label="Foto" />);
    expect(screen.getByRole('button', { name: 'Foto' }).getAttribute('aria-current')).toBe('true');
    expect(block).toMatch(/\[aria-current='true'\][^{]*\{[^}]*outline: 2px solid Highlight/);
  });

  it('draws the divider and the handle of the comparison in system colors', () => {
    render(<PhotoCompare at={50} onChange={() => {}} first={null} second={null} />);
    const slider = screen.getByRole('slider', { name: 'Schieber' });
    expect(slider.hasAttribute('data-compare-divider')).toBe(true);
    expect(slider.querySelector('[data-compare-handle]')).not.toBeNull();
    expect(block).toMatch(/\[data-compare-divider\]\s*\{[^}]*background-color: CanvasText/);
    expect(block).toMatch(/\[data-compare-handle\]\s*\{[^}]*border: 2px solid CanvasText/);
  });
});
