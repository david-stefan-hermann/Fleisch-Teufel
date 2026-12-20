import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BarcodeScanner, CAM_ERRORS } from '@/components/BarcodeScanner';
import { PhotoCaptureSheet } from '@/components/PhotoCaptureSheet';

// The strip reads photos from the session's database; the footer count is what the test checks.
vi.mock('@/components/PhotoStrip', () => ({ PhotoStrip: () => null }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function stubAgent(userAgent: string, platform = '', maxTouchPoints = 0) {
  vi.stubGlobal('navigator', { ...navigator, userAgent, platform, maxTouchPoints });
}

describe('camera permission text (M11)', () => {
  it('names the iOS settings only on an iPhone', () => {
    stubAgent('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15');
    expect(CAM_ERRORS.permission).toContain('iOS-Einstellungen');
  });

  it('names Chrome site settings on Android', () => {
    stubAgent('Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 Chrome/131.0 Mobile');
    expect(CAM_ERRORS.permission).not.toContain('iOS');
    expect(CAM_ERRORS.permission).toContain('Website-Einstellungen');
  });

  it('names the browser on a computer', () => {
    stubAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0', 'Win32');
    expect(CAM_ERRORS.permission).not.toContain('iOS');
    expect(CAM_ERRORS.permission).toContain('Browsers');
  });
});

type FakeTrack = {
  label: string;
  readyState: 'live' | 'ended';
  getCapabilities: () => object;
  stop: () => void;
  addEventListener: (type: string, fn: () => void) => void;
  removeEventListener: (type: string, fn: () => void) => void;
  end: () => void;
};

function fakeTrack(): FakeTrack {
  const listeners = new Set<() => void>();
  const track: FakeTrack = {
    label: 'Rückseitige Kamera',
    readyState: 'live',
    getCapabilities: () => ({}),
    stop: vi.fn(() => {
      track.readyState = 'ended';
    }),
    addEventListener: (type, fn) => type === 'ended' && listeners.add(fn),
    removeEventListener: (type, fn) => type === 'ended' && listeners.delete(fn),
    // The system ended the track (stop() never fires `ended`).
    end: () => {
      track.readyState = 'ended';
      listeners.forEach((fn) => fn());
    },
  };
  return track;
}

function fakeCamera() {
  const tracks: FakeTrack[] = [];
  const getUserMedia = vi.fn(async () => {
    const track = fakeTrack();
    tracks.push(track);
    return { getVideoTracks: () => [track], getTracks: () => [track] };
  });
  vi.stubGlobal('navigator', { ...navigator, mediaDevices: { getUserMedia } });
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
  return { getUserMedia, tracks };
}

function setVisibility(state: 'visible' | 'hidden') {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state });
}

describe('ended camera track (M12)', () => {
  afterEach(() => setVisibility('visible'));

  it('restarts once when the track ends while visible, then shows the error', async () => {
    setVisibility('visible');
    const { getUserMedia, tracks } = fakeCamera();
    const onError = vi.fn();
    render(<BarcodeScanner onDetected={() => {}} onError={onError} />);
    await waitFor(() => expect(tracks).toHaveLength(1));
    await act(async () => {});
    act(() => tracks[0]!.end());
    await waitFor(() => expect(getUserMedia).toHaveBeenCalledTimes(2));
    await waitFor(() => {
      const src = (screen.getByLabelText('Kamerabild') as HTMLVideoElement).srcObject as unknown as {
        getVideoTracks: () => FakeTrack[];
      };
      expect(src.getVideoTracks()[0]).toBe(tracks[1]);
    });
    expect(onError).not.toHaveBeenCalled();
    act(() => tracks[1]!.end());
    await waitFor(() => expect(onError).toHaveBeenCalledWith('other'));
    expect(getUserMedia).toHaveBeenCalledTimes(2); // never a loop
  });

  it('waits until the page is visible again before restarting', async () => {
    setVisibility('visible');
    const { getUserMedia, tracks } = fakeCamera();
    render(<BarcodeScanner onDetected={() => {}} onError={() => {}} />);
    await waitFor(() => expect(tracks).toHaveLength(1));
    await act(async () => {});
    setVisibility('hidden');
    act(() => tracks[0]!.end());
    await act(async () => {});
    expect(getUserMedia).toHaveBeenCalledTimes(1);
    setVisibility('visible');
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await waitFor(() => expect(getUserMedia).toHaveBeenCalledTimes(2));
  });

  it('does not restart a live track when the page becomes visible', async () => {
    setVisibility('visible');
    const { getUserMedia, tracks } = fakeCamera();
    render(<BarcodeScanner onDetected={() => {}} onError={() => {}} />);
    await waitFor(() => expect(tracks).toHaveLength(1));
    await act(async () => {});
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await act(async () => {});
    expect(getUserMedia).toHaveBeenCalledTimes(1);
  });
});

describe('shutter double tap (N22)', () => {
  it('never takes more photos than max', async () => {
    fakeCamera();
    vi.spyOn(HTMLMediaElement.prototype, 'readyState', 'get').mockReturnValue(4);
    vi.spyOn(HTMLVideoElement.prototype, 'videoWidth', 'get').mockReturnValue(640);
    vi.spyOn(HTMLVideoElement.prototype, 'videoHeight', 'get').mockReturnValue(480);
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      drawImage: () => {},
    } as unknown as CanvasRenderingContext2D);
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation((cb) => {
      setTimeout(() => cb(new Blob(['x'], { type: 'image/jpeg' })), 10);
    });
    render(
      <PhotoCaptureSheet
        title="Fotos"
        max={1}
        footerLabel={(n) => `Weiter (${n})`}
        hint=""
        onSubmit={() => {}}
        onClose={() => {}}
      />,
    );
    fireEvent.loadedData(screen.getByLabelText('Kamerabild'));
    const shutter = await screen.findByRole('button', { name: 'Foto aufnehmen' });
    await waitFor(() => expect((shutter as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(shutter);
    fireEvent.click(shutter);
    await waitFor(() => expect(screen.getByRole('button', { name: /Weiter \(1\)/ })).toBeTruthy());
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.queryByRole('button', { name: /Weiter \(2\)/ })).toBeNull();
    expect(screen.getByRole('button', { name: /Weiter \(1\)/ })).toBeTruthy();
  });
});
