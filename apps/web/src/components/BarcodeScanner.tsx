/**
 * Camera barcode scanner. Uses the native BarcodeDetector when available, otherwise the ZXing
 * WebAssembly ponyfill (self-hosted wasm, precached → works offline). iOS Safari requires
 * `playsInline` + `muted` for inline camera video in standalone mode.
 */
import { useHasCamera } from '@/hooks/useHasCamera';
import { validGtin } from '@ft/shared';
import { BarcodeDetector, prepareZXingModule } from 'barcode-detector/ponyfill';
import wasmUrl from 'zxing-wasm/reader/zxing_reader.wasm?url';
import { IconCamera, IconTorch } from '@/components/icons';
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type MouseEvent,
  type ReactNode,
  type RefObject,
} from 'react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { recordError } from '@/lib/errorLog';
import { isAndroid, isIos } from '@/app/pwa';
import {
  CHROME_CAMERA,
  canTapFocus,
  coverPoint,
  focusAt,
  logCameraInfo,
  pickMainCamera,
  startAutofocus,
  stopFocus,
} from './cameraFocus';
import { cameraConstraints, forgetMainCamera, rememberMainCamera, takeWarmStream } from './cameraWarmup';

prepareZXingModule({
  overrides: {
    locateFile: (path: string, prefix: string) => (path.endsWith('.wasm') ? wasmUrl : prefix + path),
  },
});

const FORMATS = ['ean_13', 'ean_8', 'upc_a', 'upc_e'] as const;

/** Automatic restarts after the camera track ended; the next end shows the error panel. */
export const MAX_CAMERA_RESTARTS = 1;

export type ScannerError = 'permission' | 'no-camera' | 'unsupported' | 'other';

/** Where camera access is granted again, by platform (read when shown, not at import). */
export function permissionText(): string {
  if (isIos())
    return 'Kein Kamerazugriff. Stelle in den iOS-Einstellungen unter Apps → Safari → Kamera „Erlauben“ ein';
  if (isAndroid())
    return 'Kein Kamerazugriff. Erlaube die Kamera in Chrome unter Einstellungen → Website-Einstellungen → Kamera';
  return 'Kein Kamerazugriff. Erlaube die Kamera für diese Seite in den Website-Einstellungen des Browsers';
}

/** Why the camera does not run; pages append what to do instead. */
export const CAM_ERRORS: Record<ScannerError, string> = {
  get permission() {
    return permissionText();
  },
  'no-camera': 'Keine Kamera gefunden',
  unsupported: 'Dieser Browser unterstützt keinen Kamerazugriff',
  other: 'Die Kamera konnte nicht gestartet werden',
};

// The check digit test lives in @ft/shared (the API validates label barcodes with it too).
export { validGtin };

/**
 * Finds an EAN/UPC in a still image (a photographed barcode). Detection runs on a downscaled copy:
 * fast enough on phones, and a barcode filling a decent part of the frame survives ~1600 px wide.
 * QR codes count only if they carry a plain GTIN. Returns null when nothing valid is found.
 */
export async function detectBarcodeInImage(blob: Blob): Promise<string | null> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(blob, { imageOrientation: 'from-image' });
  } catch {
    return null;
  }
  try {
    const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const detector = new BarcodeDetector({ formats: [...FORMATS, 'qr_code'] });
    const codes = await detector.detect(canvas);
    return codes.map((c) => c.rawValue.trim()).find(validGtin) ?? null;
  } catch {
    return null;
  } finally {
    bitmap.close();
  }
}

/** Takes a still from the live camera (full sensor resolution of the stream) as JPEG. */
export type CaptureFn = () => Promise<Blob | null>;

/** Torch of the running camera; null while there is none (iOS rarely reports `torch`). */
export type TorchState = { on: boolean; toggle: () => void } | null;

/**
 * Icon button for the torch, styled for the dark camera overlay. The icon is always the flashlight;
 * the state shows in the button itself: dark while off, an inverted white circle while on. A toggle:
 * a fixed name and `aria-pressed` (a name that changes with the state would be read twice).
 */
export function TorchButton({ torch, className }: { torch: NonNullable<TorchState>; className?: string }) {
  return (
    <Button
      type="button"
      variant="on-photo"
      size="icon-lg"
      className={className}
      aria-label="Licht"
      aria-pressed={torch.on}
      onClick={torch.toggle}
    >
      <IconTorch className="size-6" aria-hidden />
    </Button>
  );
}

export function BarcodeScanner({
  onDetected,
  onError,
  paused,
  captureRef,
  children,
  frame = 'barcode',
  onTorchState,
  onReady,
}: {
  onDetected: (code: string) => void;
  onError: (e: ScannerError) => void;
  paused?: boolean;
  /** Receives a capture function once the camera runs (photo mode). */
  captureRef?: RefObject<CaptureFn | null>;
  /** Overlay controls (shutter, gallery, …) rendered above the video. */
  children?: ReactNode;
  /** 'barcode': dimmed frame for scanning; 'photo': light corner marks only. */
  frame?: 'barcode' | 'photo';
  /**
   * Reports the torch to the parent, which renders the toggle itself (e.g. in its own overlay).
   * Without it the scanner shows its own toggle top right. Pass a state setter (stable identity).
   */
  onTorchState?: (s: TorchState) => void;
  /** Called once the first camera frame is on screen (e.g. to enable a shutter). */
  onReady?: () => void;
}) {
  const hasCamera = useHasCamera();
  const video = useRef<HTMLVideoElement>(null);
  // Until the first frame arrives the video stays transparent over a dark placeholder, then fades in.
  const [ready, setReady] = useState(false);
  const readyAsked = useRef(false);
  const markReady = () => {
    if (readyAsked.current) return;
    readyAsked.current = true;
    const v = video.current;
    let fired = false;
    const done = () => {
      if (fired) return;
      fired = true;
      setReady(true);
      onReady?.();
    };
    // `loadeddata` can fire before the frame is painted (black flash on iOS); wait for it when
    // possible, but never longer than half a second (a paused video gets no frame callbacks).
    if (v && 'requestVideoFrameCallback' in v) {
      v.requestVideoFrameCallback(done);
      setTimeout(done, 500);
    } else done();
  };
  useEffect(() => {
    if (!captureRef) return;
    captureRef.current = async () => {
      const v = video.current;
      if (!v || v.readyState < 2 || !v.videoWidth) return null;
      const canvas = document.createElement('canvas');
      canvas.width = v.videoWidth;
      canvas.height = v.videoHeight;
      canvas.getContext('2d')!.drawImage(v, 0, 0);
      return new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.9));
    };
    return () => {
      captureRef.current = null;
    };
  }, [captureRef]);
  const [torch, setTorch] = useState<MediaStreamTrack | null>(null);
  const [torchOn, setTorchOn] = useState(false);
  // The track when a tap can set the focus point (Android Chrome), and the ring at the last tap.
  const [focusTrack, setFocusTrack] = useState<MediaStreamTrack | null>(null);
  const [focusRing, setFocusRing] = useState<{ x: number; y: number; n: number } | null>(null);
  const onVideoTap = (e: MouseEvent<HTMLVideoElement>) => {
    const v = e.currentTarget;
    if (!focusTrack || !v.videoWidth) return;
    const r = v.getBoundingClientRect();
    const x = e.clientX - r.left;
    const y = e.clientY - r.top;
    void focusAt(
      focusTrack,
      coverPoint({ boxW: r.width, boxH: r.height, videoW: v.videoWidth, videoH: v.videoHeight, x, y }),
    );
    setFocusRing((f) => ({ x, y, n: (f?.n ?? 0) + 1 }));
  };
  const toggleTorch = useCallback(() => {
    if (!torch) return;
    const on = !torchOn;
    // Only flip the state once the camera accepted it, so a refused torch never shows as on.
    void torch
      .applyConstraints({ advanced: [{ torch: on } as MediaTrackConstraintSet] })
      .then(() => setTorchOn(on))
      .catch(() => {});
  }, [torch, torchOn]);
  useEffect(() => {
    onTorchState?.(torch ? { on: torchOn, toggle: toggleTorch } : null);
  }, [torch, torchOn, toggleTorch, onTorchState]);
  // The parent's toggle must not outlive the camera.
  useEffect(() => () => onTorchState?.(null), [onTorchState]);
  const pausedRef = useRef(paused);
  const onDetectedRef = useRef(onDetected);
  useEffect(() => {
    pausedRef.current = paused;
    onDetectedRef.current = onDetected;
  });

  useEffect(() => {
    if (!hasCamera) return onError('no-camera');
    let stream: MediaStream | null = null;
    let focused: MediaStreamTrack | null = null;
    let watched: MediaStreamTrack | null = null;
    let raf = 0;
    let stopped = false;
    // Each start gets a number; a restart makes the steps of the one before it stop.
    let run = 0;
    // iOS may end the track (a call, another app took the camera). One automatic restart while the
    // page is visible; a second end shows the error panel instead (never a loop).
    let restarts = 0;
    let endedWhileHidden = false;
    // Require the same code twice in a row to suppress single-frame misreads.
    let last = '';
    let streak = 0;

    function release() {
      clearTimeout(raf);
      watched?.removeEventListener?.('ended', onEnded);
      watched = null;
      if (focused) stopFocus(focused);
      focused = null;
      stream?.getTracks().forEach((t) => t.stop());
      stream = null;
    }

    function restart() {
      release();
      if (restarts >= MAX_CAMERA_RESTARTS) return onError('other');
      restarts++;
      readyAsked.current = false;
      setReady(false);
      setTorch(null);
      setTorchOn(false);
      setFocusTrack(null);
      void start();
    }

    function onEnded() {
      if (stopped) return;
      // The camera never runs without a visible picture: a hidden page restarts once it is back.
      if (document.visibilityState === 'visible') restart();
      else endedWhileHidden = true;
    }

    function onVisibility() {
      if (stopped || document.visibilityState !== 'visible') return;
      if (endedWhileHidden || watched?.readyState === 'ended') {
        endedWhileHidden = false;
        return restart();
      }
      // A live track whose video iOS paused in the background only needs to play again.
      const v = video.current;
      if (watched && v?.paused) void v.play().catch(() => {});
    }

    async function start() {
      const self = ++run;
      const dead = () => stopped || self !== run;
      if (!navigator.mediaDevices?.getUserMedia) return onError('unsupported');
      let opened: MediaStream;
      try {
        // The tap that opened the page may have started the camera already (`warmUpCamera`).
        opened =
          (await takeWarmStream()) ??
          (await navigator.mediaDevices.getUserMedia(cameraConstraints()).catch((e: unknown) => {
            // A remembered main camera that cannot be opened (any more) must not block the camera.
            if (forgetMainCamera()) return navigator.mediaDevices.getUserMedia(cameraConstraints());
            throw e;
          }));
      } catch (e) {
        if (dead()) return;
        const name = (e as DOMException).name;
        return onError(
          name === 'NotAllowedError' || name === 'SecurityError'
            ? 'permission'
            : name === 'NotFoundError'
              ? 'no-camera'
              : 'other',
        );
      }
      if (dead()) return opened.getTracks().forEach((t) => t.stop());
      stream = opened;
      let track = opened.getVideoTracks()[0];
      // Only Chrome on Android names its cameras "camera2 N": the iPhone never waits here.
      if (track && CHROME_CAMERA.test(track.label)) {
        // What the browser picked, before a switch to the main camera.
        void logCameraInfo(track, (text) => recordError(text, 'camera-info'));
        const main = pickMainCamera(
          await (navigator.mediaDevices.enumerateDevices?.() ?? Promise.resolve([])).catch(() => []),
          track.getSettings?.().deviceId,
        );
        if (main && !dead()) {
          opened.getTracks().forEach((t) => t.stop());
          stream = null;
          const constraints = cameraConstraints();
          const video = { ...(constraints.video as MediaTrackConstraints), deviceId: { exact: main } };
          const next = await navigator.mediaDevices
            .getUserMedia({ ...constraints, video })
            .then((s) => {
              rememberMainCamera(main);
              return s;
            })
            .catch(() => {
              forgetMainCamera();
              return navigator.mediaDevices.getUserMedia(cameraConstraints());
            })
            .catch(() => null);
          if (dead()) return next?.getTracks().forEach((t) => t.stop());
          if (!next) return onError('other');
          stream = next;
          track = next.getVideoTracks()[0];
        }
        if (dead()) return release();
      }
      const caps = (track?.getCapabilities?.() ?? {}) as { torch?: boolean };
      if (track && caps.torch) setTorch(track);
      if (track) {
        focused = track;
        void startAutofocus(track);
        if (canTapFocus(track)) setFocusTrack(track);
        watched = track;
        track.addEventListener?.('ended', onEnded);
      }
      const v = video.current!;
      v.srcObject = stream;
      await v.play().catch(() => {});
      if (dead()) return;
      const detector = new BarcodeDetector({ formats: [...FORMATS] });
      const loop = async () => {
        if (dead()) return;
        if (!pausedRef.current && v.readyState >= 2) {
          try {
            const codes = await detector.detect(v);
            const code = codes.map((c) => c.rawValue).find(validGtin);
            if (code && !dead()) {
              streak = code === last ? streak + 1 : 1;
              last = code;
              if (streak >= 2) {
                streak = 0;
                navigator.vibrate?.(40);
                onDetectedRef.current(code);
              }
            }
          } catch {
            /* frame not ready */
          }
        }
        if (dead()) return;
        raf = window.setTimeout(() => void loop(), 120) as unknown as number;
      };
      void loop();
    }
    document.addEventListener('visibilitychange', onVisibility);
    void start();
    return () => {
      stopped = true;
      document.removeEventListener('visibilitychange', onVisibility);
      release();
    };
  }, [onError, hasCamera]);

  return (
    // The assistant button leaves the camera picture free.
    <div data-ai-avoid className="relative overflow-hidden rounded-lg bg-scrim">
      {!ready && (
        <div className="absolute inset-0 grid place-items-center text-on-photo-muted" aria-hidden>
          <IconCamera className="size-10 animate-pulse motion-reduce:animate-none" />
        </div>
      )}
      <video
        ref={video}
        className={cn(
          'relative aspect-3/4 w-full object-cover opacity-0 transition-opacity duration-150 motion-reduce:transition-none',
          ready && 'opacity-100',
        )}
        playsInline
        muted
        autoPlay
        aria-label="Kamerabild"
        onLoadedData={markReady}
        onPlaying={markReady}
        onClick={onVideoTap}
      />
      {focusRing && (
        <span
          key={focusRing.n}
          aria-hidden
          className="focus-ring pointer-events-none absolute size-16 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-on-photo/90"
          style={{ left: focusRing.x, top: focusRing.y }}
          onAnimationEnd={() => setFocusRing(null)}
        />
      )}
      {frame === 'barcode' ? (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center" aria-hidden>
          <div className="h-1/3 w-4/5 rounded-lg border-2 border-on-photo/80 shadow-[0_0_0_9999px] shadow-scrim/35" />
        </div>
      ) : (
        <div className="pointer-events-none absolute inset-6 bottom-28" aria-hidden>
          {(
            [
              'top-0 left-0 border-t-2 border-l-2',
              'top-0 right-0 border-t-2 border-r-2',
              'bottom-0 left-0 border-b-2 border-l-2',
              'bottom-0 right-0 border-b-2 border-r-2',
            ] as const
          ).map((c) => (
            <span key={c} className={`absolute size-6 border-on-photo/80 ${c}`} />
          ))}
        </div>
      )}
      {torch && !onTorchState && (
        <TorchButton torch={{ on: torchOn, toggle: toggleTorch }} className="absolute top-3 right-3" />
      )}
      {children}
    </div>
  );
}
