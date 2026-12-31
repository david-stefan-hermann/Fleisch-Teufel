import { createContext, use } from 'react';

/**
 * Whether a page stands in a window over a page of the desktop variant (`features/desktop/frame/PhoneWindow.tsx`), with a
 * router of its own, and not on the screen itself. False everywhere else, so always on a phone.
 */
export const PhoneWindowContext = createContext(false);
export const useInPhoneWindow = (): boolean => use(PhoneWindowContext);
