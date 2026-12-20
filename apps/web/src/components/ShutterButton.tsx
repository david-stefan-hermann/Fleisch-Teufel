/** The round shutter on a camera picture (food page, photo sheets): 72 px, white ring. */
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
      className="grid size-[4.5rem] touch-manipulation place-items-center rounded-full border-4 border-on-photo/90 bg-on-photo/20 backdrop-blur-sm transition-transform active:scale-95 disabled:opacity-50 focus-visible:ring-[3px] focus-visible:ring-focus-ring-on-photo focus-visible:outline-none motion-reduce:transition-none"
    >
      <span className="size-14 rounded-full bg-on-photo" aria-hidden />
    </button>
  );
}
