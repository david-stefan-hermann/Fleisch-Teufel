import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useEffect, type ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ScannerError } from '@/components/BarcodeScanner';
import { BarcodeScanSheet } from '@/components/BarcodeScanSheet';

const { detect, error, camera } = vi.hoisted(() => ({
  detect: vi.fn<(b: Blob) => Promise<string | null>>(),
  error: vi.fn(),
  camera: { fails: null as ScannerError | null },
}));

vi.mock('@/lib/notify', () => ({ notify: Object.assign(vi.fn(), { error }) }));

// The camera picture as a stub that shows whether it looks for codes.
vi.mock('@/components/BarcodeScanner', async (original) => ({
  ...(await original<typeof import('@/components/BarcodeScanner')>()),
  detectBarcodeInImage: detect,
  BarcodeScanner: function Stub(p: {
    paused?: boolean;
    onError: (e: ScannerError) => void;
    children?: ReactNode;
  }) {
    const { onError } = p;
    useEffect(() => {
      if (camera.fails) onError(camera.fails);
    }, [onError]);
    return (
      <div data-testid="camera" data-paused={String(!!p.paused)}>
        {p.children}
      </div>
    );
  },
}));

afterEach(cleanup);
beforeEach(() => {
  vi.clearAllMocks();
  camera.fails = null;
});

const input = () => document.querySelector<HTMLInputElement>('input[type=file]')!;
const file = new File(['x'], 'code.png', { type: 'image/png' });
const choose = () => act(async () => void fireEvent.change(input(), { target: { files: [file] } }));
const paused = () => screen.getByTestId('camera').dataset.paused;
const library = () => screen.getByRole('button', { name: 'Aus der Mediathek wählen' });
const sheet = (onDetected = vi.fn()) => ({
  onDetected,
  ...render(<BarcodeScanSheet onDetected={onDetected} onClose={() => {}} />),
});

describe('barcode from a picked picture (M30)', () => {
  it('hands the code of the picture on like a code the camera read', async () => {
    detect.mockResolvedValue('4006040123453');
    const { onDetected } = sheet();
    await choose();
    expect(detect).toHaveBeenCalledWith(file);
    expect(onDetected).toHaveBeenCalledExactlyOnceWith('4006040123453');
    expect(input().accept).toBe('image/*');
    expect(input().hasAttribute('capture')).toBe(false);
  });

  it('pauses the camera while a picture is chosen and goes on after a cancel', () => {
    sheet();
    expect(paused()).toBe('false');
    fireEvent.click(library());
    expect(paused()).toBe('true');
    fireEvent(input(), new Event('cancel'));
    expect(paused()).toBe('false');
  });

  it('says so when the picture holds no barcode and scans on', async () => {
    detect.mockResolvedValue(null);
    const { onDetected } = sheet();
    fireEvent.click(library());
    await choose();
    expect(error).toHaveBeenCalledWith('Kein Barcode im Bild erkannt');
    expect(onDetected).not.toHaveBeenCalled();
    expect(paused()).toBe('false');
    expect((library() as HTMLButtonElement).disabled).toBe(false);
  });

  it('offers the library without a camera', async () => {
    camera.fails = 'permission';
    detect.mockResolvedValue('4006040123453');
    const { onDetected } = sheet();
    expect(screen.getByRole('button', { name: 'Aus Mediathek' })).toBeTruthy();
    // The X of the layer and the button under the tile.
    expect(screen.getAllByRole('button', { name: 'Schließen' })).toHaveLength(2);
    await choose();
    expect(onDetected).toHaveBeenCalledWith('4006040123453');
  });

  it('drops the code once the sheet is gone', async () => {
    let finish!: (code: string) => void;
    detect.mockReturnValue(new Promise((r) => (finish = r)));
    const { onDetected, unmount } = sheet();
    await choose();
    unmount();
    await act(async () => finish('4006040123453'));
    expect(onDetected).not.toHaveBeenCalled();
  });
});
