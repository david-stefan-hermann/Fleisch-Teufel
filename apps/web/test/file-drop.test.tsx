import { cleanup, createEvent, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { createRef, useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FileDropLayer } from '@/components/desktop/FileDropLayer';
import { FileDrop } from '@/components/FileDrop';
import { FileInput } from '@/components/FileInput';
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

const desktop = vi.hoisted(() => ({ on: true }));
vi.mock('@/hooks/useDesktop', () => ({ useDesktop: () => desktop.on }));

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
  vi.restoreAllMocks();
});

const ONE = 'Foto hier ablegen';
const shown = () => screen.queryByText(/hier ablegen/)?.textContent ?? null;

/** A photo place as the app has them: a hidden field behind a button, in its card. */
function Place({
  id,
  onFiles,
  multiple,
  disabled,
  accept = 'image/*',
  capture,
}: {
  id: string;
  onFiles: (files: File[]) => void;
  multiple?: boolean;
  disabled?: boolean;
  accept?: string;
  capture?: 'environment';
}) {
  return (
    <section data-testid={id}>
      <FileInput
        ref={createRef()}
        accept={accept}
        multiple={multiple}
        disabled={disabled}
        capture={capture}
        onFiles={onFiles}
      />
      <button>{id}</button>
    </section>
  );
}

describe('dropping files', () => {
  it('a library field takes them anywhere on the window, and the browser opens none', () => {
    const onFiles = vi.fn();
    render(
      <>
        <FileDropLayer />
        <Place id="a" multiple onFiles={onFiles} />
      </>,
    );
    const data = transfer([jpg('a.jpg'), jpg('b.jpg')]);
    expect(drag('dragEnter', data)).toBe(true);
    expect(drag('dragOver', data)).toBe(true);
    expect(data.dropEffect).toBe('copy');
    expect(shown()).toBe(LABEL);
    expect(drag('drop', data)).toBe(true);
    expect(onFiles).toHaveBeenCalledWith(data.files);
    expect(shown()).toBeNull();
  });

  it('a place for one photo takes the first image', () => {
    const onFiles = vi.fn();
    render(
      <>
        <FileDropLayer />
        <Place id="a" onFiles={onFiles} />
      </>,
    );
    const first = jpg('a.jpg');
    drag('dragEnter');
    expect(shown()).toBe(ONE);
    drag('drop', transfer([text(), first, jpg('b.jpg')]));
    expect(onFiles.mock.calls).toEqual([[[first]]]);
  });

  it('refuses what is no image in one message and takes the images of the same drop', () => {
    const onFiles = vi.fn();
    render(
      <>
        <FileDropLayer />
        <Place id="a" multiple onFiles={onFiles} />
      </>,
    );
    const image = jpg('a.jpg');
    drag('drop', transfer([text(), image, text()]));
    expect(onFiles.mock.calls).toEqual([[[image]]]);
    expect(errors).toEqual(['Nur Bilder können hochgeladen werden']);
    drag('drop', transfer([text()]));
    expect(onFiles).toHaveBeenCalledOnce();
    expect(errors).toHaveLength(2);
  });

  it('without a place nothing is taken, and still the browser opens nothing', () => {
    render(<FileDropLayer />);
    const data = { ...transfer([jpg('a.jpg'), text()]), dropEffect: 'copy' };
    expect(drag('dragEnter', data)).toBe(true);
    expect(drag('dragOver', data)).toBe(true);
    expect(data.dropEffect).toBe('none');
    expect(shown()).toBeNull();
    expect(drag('drop', data)).toBe(true);
    expect(errors).toEqual([]);
  });

  it('a field for other files, the camera app and a locked field take none', () => {
    const onFiles = vi.fn();
    render(
      <>
        <FileDropLayer />
        <Place id="a" accept="application/json,.json" onFiles={onFiles} />
        <Place id="b" capture="environment" onFiles={onFiles} />
        <Place id="c" disabled onFiles={onFiles} />
      </>,
    );
    drag('dragEnter');
    expect(shown()).toBeNull();
    drag('drop', transfer([jpg('a.jpg')]), screen.getByText('c'));
    expect(onFiles).not.toHaveBeenCalled();
  });

  it('of several places the one under the pointer takes them, beside them none does', () => {
    const a = vi.fn();
    const b = vi.fn();
    render(
      <>
        <FileDropLayer />
        <Place id="a" multiple onFiles={a} />
        <Place id="b" onFiles={b} />
      </>,
    );
    const data = transfer([jpg('a.jpg')]);
    drag('dragEnter', data);
    expect(shown()).toBeNull();
    drag('dragOver', data, screen.getByText('a'));
    expect(shown()).toBe(LABEL);
    drag('dragOver', data, screen.getByText('b'));
    expect(shown()).toBe(ONE);
    drag('drop', data);
    expect(a).not.toHaveBeenCalled();
    expect(b).not.toHaveBeenCalled();
    drag('drop', data, screen.getByText('b'));
    expect(b).toHaveBeenCalledOnce();
    expect(a).not.toHaveBeenCalled();
  });

  it('a locked place among several leaves its files to none, not to the other one', () => {
    const b = vi.fn();
    render(
      <>
        <FileDropLayer />
        <Place id="a" disabled onFiles={b} />
        <Place id="b" onFiles={b} />
      </>,
    );
    drag('drop', transfer([jpg('a.jpg')]), screen.getByText('a'));
    expect(b).not.toHaveBeenCalled();
  });

  it('the topmost window alone decides', () => {
    const page = vi.fn();
    const window = vi.fn();
    const data = transfer([jpg('a.jpg')]);
    const ui = (layers: React.ReactNode) => (
      <>
        <FileDropLayer />
        <Place id="page" onFiles={page} />
        {layers}
      </>
    );
    const { rerender } = render(
      ui(
        <div role="dialog" data-state="open">
          <Place id="window" onFiles={window} />
        </div>,
      ),
    );
    // Also over the page.
    drag('drop', data, screen.getByText('page'));
    expect(window).toHaveBeenCalledOnce();
    // A question over that window: nothing goes past it.
    rerender(
      ui(
        <>
          <div role="dialog" data-state="open">
            <Place id="window" onFiles={window} />
          </div>
          <div role="alertdialog" />
        </>,
      ),
    );
    drag('dragEnter', data);
    expect(shown()).toBeNull();
    expect(drag('drop', data)).toBe(true);
    expect(window).toHaveBeenCalledOnce();
    expect(page).not.toHaveBeenCalled();
    // Closing ones and a menu at a button are no windows.
    rerender(
      ui(
        <>
          <div role="dialog" data-state="closed" />
          <div role="dialog" data-state="open" data-slot="popover-content" />
        </>,
      ),
    );
    drag('drop', data);
    expect(page).toHaveBeenCalledOnce();
  });

  it('a button that opens a step: the step gets the files as if picked there', async () => {
    const picked = vi.fn();
    function Flow() {
      const [open, setOpen] = useState(false);
      return (
        <>
          <FileDrop multiple opens={() => setOpen(true)} />
          {open && (
            <div role="dialog">
              <Place id="sheet" multiple onFiles={picked} />
            </div>
          )}
        </>
      );
    }
    render(
      <>
        <FileDropLayer />
        <Flow />
      </>,
    );
    const data = transfer([jpg('a.jpg'), jpg('b.jpg')]);
    drag('drop', data);
    await waitFor(() => expect(picked).toHaveBeenCalledOnce());
    expect(picked).toHaveBeenCalledWith(data.files);
    // Only once: a second drop goes to the open step.
    drag('drop', transfer([jpg('c.jpg')]));
    expect(picked).toHaveBeenCalledTimes(2);
  });

  it('files for a step that never came go nowhere later', async () => {
    const picked = vi.fn();
    vi.useFakeTimers({ toFake: ['Date'] });
    const { rerender } = render(
      <>
        <FileDropLayer />
        <FileDrop opens={() => {}} />
      </>,
    );
    drag('drop', transfer([jpg('a.jpg')]));
    vi.setSystemTime(Date.now() + 60_000);
    rerender(<Place id="later" onFiles={picked} />);
    await Promise.resolve();
    expect(picked).not.toHaveBeenCalled();
    vi.useRealTimers();
  });

  it('stays while the pointer goes between children and goes when it leaves', () => {
    render(
      <>
        <FileDropLayer />
        <Place id="a" onFiles={() => {}} />
      </>,
    );
    const child = screen.getByText('a');
    drag('dragEnter');
    drag('dragEnter', transfer([]), child);
    drag('dragLeave');
    expect(shown()).toBe(ONE);
    drag('dragLeave', transfer([]), child);
    expect(shown()).toBeNull();
    // A drag that ended without telling.
    drag('dragEnter');
    fireEvent.pointerMove(document.body);
    expect(shown()).toBeNull();
  });

  it('leaves dragged text and links, and what is dragged out of the page itself alone', () => {
    const onFiles = vi.fn();
    render(
      <>
        <FileDropLayer />
        <Place id="a" onFiles={onFiles} />
      </>,
    );
    const link = transfer([], ['text/plain', 'text/uri-list']);
    for (const type of ['dragEnter', 'dragOver', 'drop'] as const) expect(drag(type, link)).toBe(false);
    fireEvent.dragStart(document.body);
    // A browser counts a dragged picture of the page as a file.
    const data = transfer([jpg('a.jpg')]);
    drag('dragEnter', data);
    expect(shown()).toBeNull();
    drag('drop', data);
    expect(onFiles).not.toHaveBeenCalled();
    fireEvent.dragEnd(document.body);
    drag('dragEnter', data);
    expect(shown()).toBe(ONE);
  });

  it('on the phone nothing listens and nothing is drawn', () => {
    desktop.on = false;
    const listen = vi.spyOn(window, 'addEventListener');
    const onDocument = vi.spyOn(document, 'addEventListener');
    const { container } = render(<FileDrop opens={() => {}} />);
    render(<Place id="a" onFiles={() => {}} />);
    expect(container.innerHTML).toBe('');
    const types = [...listen.mock.calls, ...onDocument.mock.calls].map(([type]) => type);
    expect(types.filter((t) => t.startsWith('drag') || t === 'drop')).toEqual([]);
    desktop.on = true;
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
