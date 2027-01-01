import { useRef } from 'react';
import { useDropPlace } from '@/components/dropPlaces';
import { useDesktop } from '@/hooks/useDesktop';

/**
 * Makes the element around it a photo place of the desktop variant where its button has no `FileInput` (that one is a
 * place by itself): image files dragged from the computer go the way of the button. `onFiles` takes them, or `opens` does
 * what the button does when it only opens a step with a library field, and that field gets the files. `disabled` as the
 * button. Draws nothing (`FileDropLayer` shows the drop state); on the phone it is not there at all.
 */
export function FileDrop(
  props: { multiple?: boolean; disabled?: boolean } & (
    { onFiles: (files: File[]) => void; opens?: undefined } | { opens: () => void; onFiles?: undefined }
  ),
) {
  return useDesktop() ? <Marker {...props} /> : null;
}

function Marker({ multiple = false, disabled = false, onFiles, opens }: Parameters<typeof FileDrop>[0]) {
  const marker = useRef<HTMLSpanElement>(null);
  useDropPlace(marker, {
    multiple,
    disabled,
    opens: opens !== undefined,
    onFiles: (files) => (opens ? opens() : onFiles?.(files)),
  });
  // `sr-only`: no neighbour for the distances in a head (`.head-icons`).
  return <span ref={marker} hidden className="sr-only" />;
}
