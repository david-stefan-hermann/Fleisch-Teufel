import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { StripPhoto } from '@/components/PhotoStrip';
import { PhotoThumbs, PhotoThumbsToggle } from '@/components/PhotoThumbs';
import { PhotoViewer, PhotoViewerOverlay } from '@/components/PhotoViewer';
import { openMenu } from './headMenu';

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
  const [list, setList] = useState(keys);
  const [shown, setShown] = useState(keys[0]!);
  return (
    <PhotoViewerOverlay
      title="Eiklar"
      photos={photos(...list)}
      shown={shown}
      onShow={setShown}
      onClose={onClose}
      onDelete={(key) => setList((all) => all.filter((k) => k !== key))}
    />
  );
}

describe('PhotoViewerOverlay', () => {
  it('a tap beside the controls closes, a tap on one does not; one photo has neither arrows nor a number', () => {
    const onClose = vi.fn();
    render(<Big keys={['a', 'b']} onClose={onClose} />);
    fireEvent.click(screen.getByRole('button', { name: 'Nächstes Foto' }));
    expect(screen.getByRole('status').textContent).toBe('2 von 2');
    expect(screen.queryByRole('button', { name: 'Nächstes Foto' })).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('img', { name: /^Foto 2/ }));
    expect(onClose).toHaveBeenCalledOnce();
    cleanup();
    render(<Big keys={['a']} onClose={onClose} />);
    expect(screen.queryByRole('status')).toBeNull();
    expect(screen.queryByRole('button', { name: /Foto$/ })?.getAttribute('aria-label')).toBe(
      'Aktionen für das Foto',
    );
  });

  it('deleting goes on to the next photo, then to the one before, and closes with the last', async () => {
    const onClose = vi.fn();
    render(<Big keys={['a', 'b']} onClose={onClose} />);
    const remove = async () => {
      await openMenu(screen.getByRole('dialog'), 'Aktionen für das Foto');
      fireEvent.click(screen.getByRole('menuitem', { name: 'Foto löschen' }));
    };
    await remove();
    expect(screen.queryByRole('status')).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
    await remove();
    expect(onClose).toHaveBeenCalledOnce();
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
