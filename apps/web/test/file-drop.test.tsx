import { cleanup, createEvent, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FileDrop } from '@/components/desktop/FileDrop';
import type { UserDb } from '@/db/dexie';
import { takeProgressPhotos } from '@/features/progress/photos/upload';

const stored = vi.hoisted(() => vi.fn(() => Promise.resolve('id')));
vi.mock('@/db/progressPhotos', () => ({ addProgressPhoto: stored }));
vi.mock('@/features/ai/image', () => ({
  IMAGE_PRESETS: { progress: {}, progressThumb: {} },
  encodeBitmap: () =>
    Promise.resolve({ blob: new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xd9])]), width: 1, height: 1 }),
}));
const errors = vi.hoisted(() => [] as string[]);
vi.mock('@/lib/notify', () => ({ notify: { error: (m: string) => errors.push(m) } }));

const LABEL = 'Fotos hier ablegen';
const jpg = (name: string) => new File(['x'], name, { type: 'image/jpeg' });
const text = () => new File(['x'], 'notiz.txt', { type: 'text/plain' });
const transfer = (files: File[], types = ['Files']) => ({ types, files, dropEffect: 'none' });

/** Fires a drag event on an element; true when the browser's own action was prevented. */
function drag(
  type: 'dragEnter' | 'dragOver' | 'dragLeave' | 'drop',
  dataTransfer = transfer([]),
  on: Element = document.body,
) {
  const event = createEvent[type](on);
  Object.defineProperty(event, 'dataTransfer', { value: dataTransfer });
  fireEvent(on, event);
  return event.defaultPrevented;
}

beforeEach(() => {
  stored.mockClear();
  errors.length = 0;
  vi.stubGlobal('createImageBitmap', () => Promise.resolve({ close: () => {} }));
});
afterEach(() => {
  cleanup();
  document.body.innerHTML = '';
  vi.unstubAllGlobals();
});

describe('FileDrop', () => {
  it('shows the drop state, hands over every file and prevents the browser from opening it', () => {
    const onFiles = vi.fn();
    render(<FileDrop label={LABEL} onFiles={onFiles} />);
    const data = transfer([jpg('a.jpg'), jpg('b.jpg')]);
    expect(drag('dragEnter', data)).toBe(true);
    expect(drag('dragOver', data)).toBe(true);
    expect(data.dropEffect).toBe('copy');
    expect(screen.getByText(LABEL)).toBeTruthy();
    expect(drag('drop', data)).toBe(true);
    expect(onFiles).toHaveBeenCalledWith(data.files);
    expect(screen.queryByText(LABEL)).toBeNull();
  });

  it('stays while the pointer goes between children and goes when it leaves', () => {
    render(
      <>
        <p>a</p>
        <FileDrop label={LABEL} onFiles={() => {}} />
      </>,
    );
    const child = screen.getByText('a');
    drag('dragEnter');
    drag('dragEnter', transfer([]), child);
    drag('dragLeave');
    expect(screen.getByText(LABEL)).toBeTruthy();
    drag('dragLeave', transfer([]), child);
    expect(screen.queryByText(LABEL)).toBeNull();
  });

  it('goes when a drag ended without telling', () => {
    render(<FileDrop label={LABEL} onFiles={() => {}} />);
    drag('dragEnter');
    fireEvent.pointerMove(document.body);
    expect(screen.queryByText(LABEL)).toBeNull();
  });

  it('leaves dragged text and links alone', () => {
    const onFiles = vi.fn();
    render(<FileDrop label={LABEL} onFiles={onFiles} />);
    const data = transfer([], ['text/plain', 'text/uri-list']);
    for (const type of ['dragEnter', 'dragOver', 'drop'] as const) expect(drag(type, data)).toBe(false);
    expect(screen.queryByText(LABEL)).toBeNull();
    expect(onFiles).not.toHaveBeenCalled();
  });

  it('leaves what is dragged out of the page itself alone', () => {
    const onFiles = vi.fn();
    render(<FileDrop label={LABEL} onFiles={onFiles} />);
    fireEvent.dragStart(document.body);
    // A browser counts a dragged picture of the page as a file.
    const data = transfer([jpg('a.jpg')]);
    drag('dragEnter', data);
    drag('drop', data);
    expect(screen.queryByText(LABEL)).toBeNull();
    expect(onFiles).not.toHaveBeenCalled();
    fireEvent.dragEnd(document.body);
    drag('dragEnter', data);
    expect(screen.getByText(LABEL)).toBeTruthy();
  });

  it('takes nothing while a dialog is open, and still keeps the browser on the page', () => {
    const onFiles = vi.fn();
    render(<FileDrop label={LABEL} onFiles={onFiles} />);
    document.body.insertAdjacentHTML('beforeend', '<div role="dialog"></div>');
    const data = { ...transfer([jpg('a.jpg')]), dropEffect: 'copy' };
    expect(drag('dragEnter', data)).toBe(true);
    expect(drag('dragOver', data)).toBe(true);
    expect(data.dropEffect).toBe('none');
    expect(screen.queryByText(LABEL)).toBeNull();
    expect(drag('drop', data)).toBe(true);
    expect(onFiles).not.toHaveBeenCalled();
  });
});

describe('takeProgressPhotos', () => {
  const db = {} as UserDb;

  it('takes the images of a mixed choice and refuses the rest in one message', async () => {
    const onPicked = vi.fn();
    const heic = new File(['x'], 'c.HEIC');
    takeProgressPhotos(db, [jpg('a.jpg'), text(), text(), heic], onPicked);
    expect(onPicked).toHaveBeenCalledOnce();
    expect(errors).toEqual(['Nur Bilder können hochgeladen werden']);
    await waitFor(() => expect(stored).toHaveBeenCalledTimes(2));
  });

  it('does nothing else when no file is an image', () => {
    const onPicked = vi.fn();
    takeProgressPhotos(db, [text()], onPicked);
    expect(onPicked).not.toHaveBeenCalled();
    expect(errors).toHaveLength(1);
    expect(stored).not.toHaveBeenCalled();
  });
});
