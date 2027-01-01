import { useHasCamera } from '@/hooks/useHasCamera';
import { IconLibrary } from '@/components/icons';
import { useCallback, useRef, useState, type ReactNode } from 'react';
import { notify } from '@/lib/notify';
import {
  BarcodeScanner,
  TorchButton,
  type CaptureFn,
  type ScannerError,
  type TorchState,
} from '@/components/BarcodeScanner';
import { FullscreenOverlay } from '@/components/FullscreenOverlay';
import { CameraControls, CameraUnavailable } from '@/components/CameraControls';
import { PhotoStrip } from '@/components/PhotoStrip';
import { FileInput } from '@/components/FileInput';
import { ShutterButton } from '@/components/ShutterButton';
import { Button } from '@/components/ui/button';
import { compressImage, type ImagePreset } from '@/features/ai/image';
import type { CapturedShot } from '@/features/ai/types';

const ignoreCode = () => {};

/**
 * Full-screen camera for a few photos at once: live camera with shutter and torch, the photo library
 * (several at once), the taken photos as a strip with X, and a footer button that hands them over.
 * Without a camera it falls back to the library. The photos only live in memory while the sheet is
 * open. With `preset` every photo is compressed as it is added (keeps memory low on iOS).
 *
 * Used for the label reading of the custom food editor (`LabelCaptureSheet`, which adds barcode
 * detection through `onLiveCode`/`onAdded`) and for adding photos to a meal analysis.
 */
export function PhotoCaptureSheet({
  title,
  max,
  preset,
  busy = false,
  closeLabel,
  footerLabel,
  hint,
  onSubmit,
  onClose,
  onAdded,
  onRemoved,
  onLiveCode = ignoreCode,
  overlay,
}: {
  title: string;
  /** Most photos the sheet takes. */
  max: number;
  preset?: ImagePreset;
  /** Work running on the photos (e.g. the label call): camera paused, controls locked. */
  busy?: boolean;
  closeLabel?: string;
  /** Text of the footer button for `n` photos. */
  footerLabel: (n: number) => string;
  /** Line under the camera. */
  hint: string;
  onSubmit: (photos: Blob[]) => void;
  onClose: () => void;
  onAdded?: (shot: CapturedShot) => void;
  onRemoved?: (id: number) => void;
  /** A barcode the live camera read (stable callback). */
  onLiveCode?: (code: string) => void;
  /** Extra layer over the camera (a barcode chip, an analysis overlay). */
  overlay?: ReactNode;
}) {
  const hasCamera = useHasCamera();
  const capture = useRef<CaptureFn | null>(null);
  const library = useRef<HTMLInputElement>(null);
  const nextId = useRef(1);
  const [shots, setShots] = useState<CapturedShot[]>([]);
  const [camError, setCamError] = useState<ScannerError | null>(null);
  const [torch, setTorch] = useState<TorchState>(null);
  // The shutter waits for the first camera frame.
  const [camReady, setCamReady] = useState(false);
  const onReady = useCallback(() => setCamReady(true), []);
  const onError = useCallback((e: ScannerError) => setCamError(e), []);
  // Photos being compressed; they count against `max` already.
  const [adding, setAdding] = useState(0);
  const full = shots.length + adding >= max;
  const locked = busy || adding > 0;

  // Photos taken or being added, counted at once (state only arrives with the next render, so a
  // quick second tap or a library pick would still see the old count and pass `max`).
  const reserved = useRef(0);
  // A shutter tap waiting for the camera's still.
  const taking = useRef(false);

  async function add(blobs: Blob[]) {
    const room = max - reserved.current;
    if (blobs.length > room) notify(`Höchstens ${max} ${max === 1 ? 'Foto' : 'Fotos'}`);
    const taken = blobs.slice(0, Math.max(0, room));
    if (taken.length === 0) return;
    reserved.current += taken.length;
    setAdding((n) => n + taken.length);
    const added: CapturedShot[] = [];
    for (const blob of taken) {
      try {
        added.push({ id: nextId.current++, blob: preset ? await compressImage(blob, preset) : blob });
      } catch {
        reserved.current--;
        notify.error('Ein Foto konnte nicht gelesen werden. Versuche ein anderes Foto');
      }
    }
    setAdding((n) => n - taken.length);
    setShots((s) => [...s, ...added]);
    for (const shot of added) onAdded?.(shot);
  }

  async function shoot() {
    // A second tap while a photo is still being taken or compressed, or past the limit, does nothing.
    if (locked || taking.current || reserved.current >= max) return;
    taking.current = true;
    try {
      const blob = await capture.current?.();
      if (!blob) return notify.error('Die Kamera liefert noch kein Bild');
      navigator.vibrate?.(30);
      await add([blob]);
    } finally {
      taking.current = false;
    }
  }

  function remove(id: number) {
    if (shots.some((x) => x.id === id)) reserved.current--;
    setShots((all) => all.filter((x) => x.id !== id));
    onRemoved?.(id);
  }

  const strip = (absolute: boolean) => (
    <PhotoStrip
      tone="onPhoto"
      className={absolute ? 'absolute inset-x-5 bottom-24 z-10' : undefined}
      photos={shots.map((s) => ({ key: `shot:${s.id}`, blob: s.blob }))}
      alt=""
      max={max}
      busy={busy}
      onRemove={(key) => remove(Number(key.slice('shot:'.length)))}
    />
  );

  return (
    <FullscreenOverlay
      title={title}
      onClose={onClose}
      {...(closeLabel ? { closeLabel } : {})}
      footer={
        <Button
          size="lg"
          disabled={locked || shots.length === 0}
          onClick={() => onSubmit(shots.map((s) => s.blob))}
        >
          {footerLabel(shots.length)}
        </Button>
      }
    >
      <FileInput
        ref={library}
        accept="image/*"
        multiple
        disabled={busy || full}
        onFiles={(files) => void add(files)}
      />
      {camError ? (
        <div className={hasCamera ? 'relative min-h-[28rem]' : 'relative min-h-32'}>
          <CameraUnavailable
            error={camError}
            disabled={busy || full}
            onLibrary={() => library.current?.click()}
          >
            {strip(false)}
          </CameraUnavailable>
          {overlay}
        </div>
      ) : (
        <BarcodeScanner
          frame="photo"
          onDetected={onLiveCode}
          onError={onError}
          paused={busy}
          captureRef={capture}
          onTorchState={setTorch}
          onReady={onReady}
        >
          {strip(true)}
          <CameraControls
            left={
              <Button
                variant="on-photo"
                size="icon-lg"
                aria-label="Fotos aus der Mediathek"
                disabled={busy || full}
                onClick={() => library.current?.click()}
              >
                <IconLibrary className="size-6" aria-hidden />
              </Button>
            }
            shutter={
              <ShutterButton
                label="Foto aufnehmen"
                disabled={busy || full || !camReady}
                onClick={() => void shoot()}
              />
            }
            right={torch && <TorchButton torch={torch} />}
          />
          {overlay}
        </BarcodeScanner>
      )}
      <p className="mt-3 text-center text-sm text-muted-foreground">{hint}</p>
    </FullscreenOverlay>
  );
}
