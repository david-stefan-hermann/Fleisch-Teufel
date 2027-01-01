import { useComputer } from '@/hooks/useDesktop';

/**
 * Whether pages offer a camera: always on phones and tablets, never on a computer, where a photo comes from the library and
 * a barcode is typed.
 */
export const useHasCamera = (): boolean => !useComputer();
