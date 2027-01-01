import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { BarcodeScanner, detectBarcodeInImage, type ScannerError } from '@/components/BarcodeScanner';
import { CameraControls, CameraUnavailable } from '@/components/CameraControls';
import { FileInput } from '@/components/FileInput';
import { IconLibrary } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { notify } from '@/lib/notify';

/**
 * The camera of a barcode scan with its second way in, a picture from the device: the library button
 * bottom left on the camera picture, without a camera the reason and the "Aus Mediathek" tile. A code
 * read from a picture goes to the same `onDetected` as one the camera read. The picture is only read on
 * the device, never stored or sent.
 */
export function BarcodeCamera({
  onDetected,
  paused,
  busy,
  children,
}: {
  onDetected: (code: string) => void;
  /** The camera stops looking for codes. */
  paused?: boolean;
  /** A code is being looked up: no other picture meanwhile. */
  busy?: boolean;
  /** Below the tile when there is no camera. */
  children?: ReactNode;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<ScannerError | null>(null);
  const onError = useCallback((e: ScannerError) => setError(e), []);
  // From the tap on the library button until a picture is picked or the choice is cancelled.
  const [choosing, setChoosing] = useState(false);
  const [reading, setReading] = useState(false);

  // A picture can take a moment to read: once this is gone its code must not go anywhere.
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  // React has no `onCancel` for a file field.
  useEffect(() => {
    const field = input.current;
    const resume = () => setChoosing(false);
    field?.addEventListener('cancel', resume);
    return () => field?.removeEventListener('cancel', resume);
  }, []);

  function choose() {
    setChoosing(true);
    input.current?.click();
  }

  async function read([file]: File[]) {
    setChoosing(false);
    setReading(true);
    const code = await detectBarcodeInImage(file!);
    if (!alive.current) return;
    setReading(false);
    if (code) onDetected(code);
    else notify.error('Kein Barcode im Bild erkannt');
  }

  return (
    <>
      <FileInput
        ref={input}
        accept="image/*"
        disabled={reading || busy}
        onFiles={(files) => void read(files)}
      />
      {error ? (
        <CameraUnavailable error={error} onLibrary={choose} disabled={reading || busy}>
          {children}
        </CameraUnavailable>
      ) : (
        <BarcodeScanner onDetected={onDetected} onError={onError} paused={paused || choosing || reading}>
          <CameraControls
            left={
              <Button
                variant="on-photo"
                size="icon-lg"
                aria-label="Aus der Mediathek wählen"
                busy={reading}
                disabled={busy}
                onClick={choose}
              >
                <IconLibrary className="size-6" aria-hidden />
              </Button>
            }
            shutter={null}
          />
        </BarcodeScanner>
      )}
    </>
  );
}
