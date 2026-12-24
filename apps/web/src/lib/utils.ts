import { clsx, type ClassValue } from 'clsx';
import { extendTailwindMerge } from 'tailwind-merge';

/**
 * tailwind-merge knows only Tailwind's own text sizes: without these it takes `text-micro` or
 * `text-stat-md` for a colour and drops it next to `text-on-photo` or `text-over` (or the colour).
 * Keep in step with the `--text-*` and `--radius-*` tokens of `index.css`.
 */
const twMerge = extendTailwindMerge({
  extend: {
    theme: {
      text: ['micro', 'caption', 'title', 'stat', 'stat-md', 'stat-lg', 'stat-xl'],
      radius: ['composer'],
    },
  },
});

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
