import { createContext, use, useEffect } from 'react';

/**
 * Whether a page stands in a window over a page of the desktop variant (`features/desktop/frame/PhoneWindow.tsx`), with a
 * router of its own, and not on the screen itself. False everywhere else, so always on a phone.
 */
export const PhoneWindowContext = createContext(false);
export const useInPhoneWindow = (): boolean => use(PhoneWindowContext);

/** Takes whether the form of the page holds something not taken over yet; null on the screen itself. */
export const PhoneDirtyContext = createContext<((dirty: boolean) => void) | null>(null);
/** A form tells the window it stands in (`dirty()` of `features/desktop/frame/phone.ts`). Does nothing on a phone. */
export function useTellDirty(dirty: boolean): void {
  const tell = use(PhoneDirtyContext);
  useEffect(() => {
    if (!tell) return;
    tell(dirty);
    return () => tell(false);
  }, [tell, dirty]);
}
