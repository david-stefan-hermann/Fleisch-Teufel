import { useRef } from 'react';
import { BarcodeCamera } from '@/components/BarcodeCamera';
import { FullscreenOverlay } from '@/components/FullscreenOverlay';
import { Button } from '@/components/ui/button';

/**
 * Barcode scan above the custom food editor: the scanner of the food page in a full-screen layer.
 * The first valid code (check digit; the camera reads it twice, or it comes from a picked picture) goes to
 * `onDetected`; nothing is looked up.
 */
export function BarcodeScanSheet({
  onDetected,
  onClose,
}: {
  onDetected: (code: string) => void;
  onClose: () => void;
}) {
  // The scanner may report the code again before the parent closes the layer.
  const done = useRef(false);
  return (
    <FullscreenOverlay title="Barcode scannen" onClose={onClose}>
      <BarcodeCamera
        onDetected={(code) => {
          if (done.current) return;
          done.current = true;
          onDetected(code);
        }}
      >
        <Button variant="outline" size="lg" onClick={onClose}>
          Schließen
        </Button>
      </BarcodeCamera>
    </FullscreenOverlay>
  );
}
