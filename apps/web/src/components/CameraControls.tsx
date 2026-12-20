import type { ReactNode } from 'react';
import { CAM_ERRORS, type ScannerError } from '@/components/BarcodeScanner';
import { ActionTile } from '@/components/ActionTile';
import { Callout } from '@/components/Callout';
import { IconCamera, IconLibrary } from '@/components/icons';

/**
 * The bar at the bottom of a camera picture: the library button left (`Button variant="on-photo"
 * size="icon-lg"`), the shutter in the middle, the torch right. A missing side keeps its 44 px place,
 * so the shutter stays centred. Children of `BarcodeScanner`.
 */
export function CameraControls({
  left,
  shutter,
  right,
}: {
  left?: ReactNode;
  shutter: ReactNode;
  right?: ReactNode;
}) {
  const gap = <span className="size-11" aria-hidden />;
  return (
    <div className="absolute inset-x-0 bottom-0 flex items-center justify-between px-5 pb-4">
      {left ?? gap}
      {shutter}
      {right ?? gap}
    </div>
  );
}

/**
 * What stands in place of the camera picture when there is none: the reason (`CAM_ERRORS`, one
 * sentence, the same as on the barcode pages) and the ways that remain, as tiles: "Foto aufnehmen"
 * (the camera app, only with `onCameraApp`) and "Aus Mediathek". `children` follow the tiles (the
 * photos taken so far).
 */
export function CameraUnavailable({
  error,
  onLibrary,
  onCameraApp,
  disabled,
  children,
}: {
  error: ScannerError;
  onLibrary: () => void;
  onCameraApp?: () => void;
  disabled?: boolean;
  children?: ReactNode;
}) {
  return (
    <div data-ai-avoid className="grid content-start gap-4">
      <Callout tone="warn" role="alert">
        {CAM_ERRORS[error]}
      </Callout>
      <div className="grid grid-cols-2 gap-3">
        {onCameraApp && (
          <ActionTile
            icon={<IconCamera aria-hidden />}
            label="Foto aufnehmen"
            disabled={disabled}
            onClick={onCameraApp}
          />
        )}
        <ActionTile
          icon={<IconLibrary aria-hidden />}
          label="Aus Mediathek"
          disabled={disabled}
          onClick={onLibrary}
        />
      </div>
      {children}
    </div>
  );
}
