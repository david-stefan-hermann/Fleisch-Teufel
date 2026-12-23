import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { StripPhoto } from '@/components/PhotoStrip';
import { PhotoThumbs, PhotoThumbsToggle } from '@/components/PhotoThumbs';
import { PhotoViewer, PhotoViewerOverlay } from '@/components/PhotoViewer';

/** The photos of an entry: the picture of its row, the small ones under it, the big view. */

vi.mock('@/app/session', () => ({ useDb: () => ({}) }));
afterEach(cleanup);

const photos = (...keys: string[]): StripPhoto[] => keys.map((key) => ({ key, blob: null }));

describe('PhotoThumbs', () => {
  it('the picture of the row unfolds, its number shows from two on', () => {
    const onToggle = vi.fn();
    const { rerender } = render(
      <PhotoThumbsToggle photos={photos('a')} name="Eiklar" open={false} onToggle={onToggle} />,
    );
    const button = screen.getByRole('button', { name: 'Foto von „Eiklar“' });
    expect(button.getAttribute('aria-expanded')).toBe('false');
    expect(button.querySelector('.tabular')).toBeNull();
    fireEvent.click(button);
    expect(onToggle).toHaveBeenCalledOnce();
    rerender(<PhotoThumbsToggle photos={photos('a', 'b')} name="Eiklar" open onToggle={onToggle} />);
    expect(screen.getByRole('button', { name: '2 Fotos von „Eiklar“' }).textContent).toBe('2');
  });

  it('a tap opens the photo, while choosing it chooses', () => {
    const onOpen = vi.fn();
    const onCheck = vi.fn();
    const thumbs = (active: boolean) => (
      <PhotoThumbs
        photos={photos('a', 'b')}
        name="Eiklar"
        onOpen={onOpen}
        select={{ active, chosen: new Set(['a']), onCheck }}
      />
    );
    const { rerender } = render(thumbs(false));
    fireEvent.click(screen.getByRole('button', { name: 'Foto 2 groß anzeigen' }));
    expect(onOpen).toHaveBeenCalledWith('b');
    rerender(thumbs(true));
    fireEvent.click(screen.getByRole('button', { name: 'Foto 1 auswählen', pressed: true }));
    fireEvent.click(screen.getByRole('button', { name: 'Foto 2 auswählen', pressed: false }));
    expect(onCheck.mock.calls).toEqual([
      ['a', false],
      ['b', true],
    ]);
    expect(onOpen).toHaveBeenCalledOnce();
  });
});

function Big({ keys, onClose }: { keys: string[]; onClose: () => void }) {
  const [shown, setShown] = useState(keys[0]!);
  return (
    <PhotoViewerOverlay
      title="Eiklar"
      photos={photos(...keys)}
      shown={shown}
      onShow={setShown}
      onClose={onClose}
    />
  );
}

describe('PhotoViewerOverlay', () => {
  it('goes on with the keys and the hidden buttons, only the shown photo has a name', async () => {
    render(<Big keys={['a', 'b', 'c', 'd']} onClose={() => {}} />);
    const status = () => screen.getByRole('status').textContent;
    expect(screen.getByRole('dialog', { name: 'Eiklar' })).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Schließen' }));
    fireEvent.click(screen.getByRole('button', { name: 'Nächstes Foto' }));
    await vi.waitFor(() => expect(status()).toBe('2 von 4'));
    // The next key ends the movement of the one before.
    fireEvent.keyDown(document.body, { key: 'ArrowRight' });
    fireEvent.keyDown(document.body, { key: 'ArrowRight' });
    await vi.waitFor(() => expect(status()).toBe('4 von 4'));
    expect(screen.getByRole('button', { name: 'Nächstes Foto' }).getAttribute('aria-disabled')).toBe('true');
    fireEvent.keyDown(document.body, { key: 'ArrowRight' });
    expect(screen.getAllByRole('img').map((el) => el.getAttribute('aria-label'))).toEqual(['Foto 4']);
    // The front one and its neighbour, no more.
    expect(document.querySelectorAll('[data-photo-card]')).toHaveLength(2);
  });

  it('closes with Escape, the hidden X and the click of a screen reader; one photo has no number', async () => {
    const onClose = vi.fn();
    render(<Big keys={['a']} onClose={onClose} />);
    expect(screen.queryByRole('status')).toBeNull();
    expect(screen.getAllByRole('button').map((b) => b.getAttribute('aria-label'))).toEqual(['Schließen']);
    fireEvent.click(screen.getByRole('button', { name: 'Schließen' }));
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    fireEvent.click(screen.getByRole('img', { name: 'Foto 1' }));
    expect(onClose).toHaveBeenCalledTimes(3);
  });
});

it('PhotoViewer: the arrow keys go through the photos, unless a dialog lies above', () => {
  const onShow = vi.fn();
  const onEscape = vi.fn();
  const view = (dialog: boolean) => (
    <>
      <PhotoViewer index={1} count={3} onShow={onShow} onEscape={onEscape} picture={(i) => <p>{i}</p>} />
      {dialog && <div role="dialog" />}
    </>
  );
  const { rerender } = render(view(true));
  fireEvent.keyDown(document.body, { key: 'ArrowRight' });
  expect(onShow).not.toHaveBeenCalled();
  rerender(view(false));
  for (const key of ['ArrowRight', 'ArrowLeft', 'Escape']) fireEvent.keyDown(document.body, { key });
  expect(onShow.mock.calls).toEqual([[2], [0]]);
  expect(onEscape).toHaveBeenCalledOnce();
});
