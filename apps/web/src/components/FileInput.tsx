import { useImperativeHandle, useRef, type Ref } from 'react';
import { useDropPlace } from '@/components/dropPlaces';

/**
 * The hidden file field behind a visible button (photo library, camera app, a backup, a skin pack):
 * the button calls `ref.current.click()`. Hands over the picked files and empties itself, so the same
 * file can be picked again. In the desktop variant a field for images is a photo place as well: files dragged onto it go to
 * `onFiles` (`dropPlaces.ts`; the element around it is its area). `disabled` whenever its button is.
 */
export function FileInput({
  ref,
  accept,
  multiple,
  capture,
  onFiles,
  disabled,
}: {
  ref: Ref<HTMLInputElement>;
  accept: string;
  multiple?: boolean;
  capture?: 'environment';
  onFiles: (files: File[]) => void;
  disabled?: boolean;
}) {
  const field = useRef<HTMLInputElement>(null);
  useImperativeHandle(ref, () => field.current!);
  useDropPlace(
    field,
    accept.startsWith('image/') && !capture
      ? { multiple: multiple ?? false, disabled: disabled ?? false, onFiles }
      : null,
  );
  return (
    <input
      ref={field}
      type="file"
      accept={accept}
      multiple={multiple}
      capture={capture}
      disabled={disabled}
      className="sr-only"
      tabIndex={-1}
      aria-hidden
      onChange={(e) => {
        const files = [...(e.target.files ?? [])];
        e.target.value = '';
        if (files.length > 0) onFiles(files);
      }}
    />
  );
}
