import { useEffect } from 'react';
import { useInPhoneWindow } from '@/lib/phoneWindow';

const APP_NAME = 'Fleisch-Teufel';

/**
 * Names the document after the page that shows ("Ziele | Fleisch-Teufel"), for browser tabs, the history and
 * screen readers. Without a name, and once the page is gone, the document carries the app's name alone. A page in a
 * window (`lib/phoneWindow.ts`) leaves the name of the page below.
 */
export function usePageTitle(title: string | undefined) {
  const inWindow = useInPhoneWindow();
  useEffect(() => {
    if (inWindow) return;
    document.title = title ? `${title} | ${APP_NAME}` : APP_NAME;
    return () => {
      document.title = APP_NAME;
    };
  }, [title, inWindow]);
}
