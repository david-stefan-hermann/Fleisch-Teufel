import { IconBusy } from '@/components/icons';

const SIZES = { 4: 'size-4', 5: 'size-5', 6: 'size-6' } as const;

/**
 * The one loading and busy sign: `IconBusy` turning, in the colour of its text (`currentColor`).
 * `size` is the icon step of its place: 4 in text and buttons (default), 5 in rows and on a thumbnail,
 * 6 in a header. With reduced motion it stands still: the open ring still reads as "busy", and the place
 * says it too (a disabled button keeps its word, a row its badge, an icon button its label).
 *
 * Without `label` it is decoration (`aria-hidden`): the button, row or line around it says what runs.
 * With `label` it stands alone and is a `role="status"` that reads the label. A busy button takes
 * `Button busy`, which puts it in front of the word.
 */
export function Spinner({ size = 4, label }: { size?: keyof typeof SIZES; label?: string }) {
  const icon = (
    <IconBusy
      data-slot="spinner"
      className={`${SIZES[size]} animate-spin motion-reduce:animate-none`}
      aria-hidden
    />
  );
  if (!label) return icon;
  return (
    <span role="status" className="inline-flex">
      {icon}
      <span className="sr-only">{label}</span>
    </span>
  );
}
