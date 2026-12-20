import type { Ref } from 'react';

/**
 * The hidden file field behind a visible button (photo library, camera app, a backup, a skin pack):
 * the button calls `ref.current.click()`. Hands over the picked files and empties itself, so the same
 * file can be picked again.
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
  return (
    <input
      ref={ref}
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
