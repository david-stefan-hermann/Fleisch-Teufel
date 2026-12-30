/** The round shutter on a camera picture (food page, photo sheets): 72 px, a white ring and disc on the scrim of
 * the `on-photo` buttons beside it, so they stand out on a white picture too. */
export function ShutterButton({
  onClick,
  disabled,
  label,
}: {
  onClick: () => void;
  disabled?: boolean;
  label: string;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className="grid size-18 touch-manipulation place-items-center rounded-full border-4 border-on-photo/90 bg-scrim/55 transition-transform active:scale-95 disabled:opacity-50 focus-visible:ring-[3px] focus-visible:ring-focus-ring-on-photo focus-visible:outline-none motion-reduce:transition-none"
    >
      <span className="size-14 rounded-full bg-on-photo" aria-hidden />
    </button>
  );
}
