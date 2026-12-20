import { MAX_ANALYSIS_PHOTOS } from '@ft/shared';
import { IconLibrary } from '@/components/icons';
import { useCallback, useRef, useState } from 'react';
import { notify } from '@/lib/notify';
import {
  BarcodeScanner,
  detectBarcodeInImage,
  TorchButton,
  type CaptureFn,
  type ScannerError,
  type TorchState,
} from '@/components/BarcodeScanner';
import { CameraControls, CameraUnavailable } from '@/components/CameraControls';
import { FileInput } from '@/components/FileInput';
import { ShutterButton } from '@/components/ShutterButton';
import { Button } from '@/components/ui/button';

/**
 * Live camera as the single entry point: a barcode in view is looked up immediately, the shutter
 * takes the frame for the preview, the gallery button (bottom left) picks a saved photo (one with a
 * barcode goes straight to the product lookup), the torch toggle sits bottom right when the camera
 * has one.
 *
 * iOS limit: a file input without `capture` always opens the action sheet (photo library / take
 * photo / choose file); no web API opens the photo library directly.
 */
export function CameraCapture({
  busy: adding,
  onShots,
  onBarcode,
}: {
  /** Photos being prepared for the preview. */
  busy: boolean;
  onShots: (photos: Blob[]) => void;
  onBarcode: (code: string) => void;
}) {
  const galleryInput = useRef<HTMLInputElement>(null);
  const fallbackCamera = useRef<HTMLInputElement>(null);
  const capture = useRef<CaptureFn | null>(null);
  const [camError, setCamError] = useState<ScannerError | null>(null);
  const [torch, setTorch] = useState<TorchState>(null);
  // The shutter waits for the first camera frame.
  const [camReady, setCamReady] = useState(false);
  const onReady = useCallback(() => setCamReady(true), []);
  // While a picked photo is checked for a barcode.
  const [busy, setBusy] = useState(false);
  const onError = useCallback((e: ScannerError) => setCamError(e), []);
  const barcodeSeen = useRef(false);
  const onDetected = useCallback(
    (code: string) => {
      if (barcodeSeen.current) return;
      barcodeSeen.current = true;
      notify(`Barcode ${code} erkannt`);
      onBarcode(code);
    },
    [onBarcode],
  );

  async function shoot() {
    const blob = await capture.current?.();
    if (!blob) return notify.error('Die Kamera liefert noch kein Bild');
    navigator.vibrate?.(30);
    onShots([blob]);
  }

  /** Picked photos: one with a barcode goes to the product lookup, several go to the preview together. */
  async function pick(files: File[]) {
    if (files.length === 0) return;
    if (files.length > MAX_ANALYSIS_PHOTOS) notify(`Höchstens ${MAX_ANALYSIS_PHOTOS} Fotos`);
    if (files.length === 1) {
      setBusy(true);
      // A photographed barcode skips the AI entirely and goes to the product lookup.
      const code = await detectBarcodeInImage(files[0]!);
      setBusy(false);
      if (code) return onDetected(code);
    }
    onShots(files.slice(0, MAX_ANALYSIS_PHOTOS));
  }

  const overlay = (
    <CameraControls
      left={
        <Button
          variant="on-photo"
          size="icon-lg"
          aria-label="Aus der Mediathek wählen"
          disabled={busy || adding}
          onClick={() => galleryInput.current?.click()}
        >
          <IconLibrary className="size-6" aria-hidden />
        </Button>
      }
      shutter={
        <ShutterButton
          label="Foto aufnehmen"
          disabled={busy || adding || !camReady}
          onClick={() => void shoot()}
        />
      }
      right={torch && <TorchButton torch={torch} />}
    />
  );

  return (
    <div className="grid gap-3">
      <FileInput ref={galleryInput} accept="image/*" multiple onFiles={(files) => void pick(files)} />
      {camError ? (
        <>
          <FileInput
            ref={fallbackCamera}
            accept="image/*"
            capture="environment"
            onFiles={(files) => void pick(files)}
          />
          <CameraUnavailable
            error={camError}
            onCameraApp={() => fallbackCamera.current?.click()}
            onLibrary={() => galleryInput.current?.click()}
          />
        </>
      ) : (
        <BarcodeScanner
          frame="photo"
          onDetected={onDetected}
          onError={onError}
          paused={busy}
          captureRef={capture}
          onTorchState={setTorch}
          onReady={onReady}
        >
          {overlay}
        </BarcodeScanner>
      )}
    </div>
  );
}
