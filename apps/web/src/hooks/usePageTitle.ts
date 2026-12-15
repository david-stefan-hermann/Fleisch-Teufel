import { useEffect } from 'react';

const APP_NAME = 'Fleisch-Teufel';

/**
 * Names the document after the page that shows ("Ziele | Fleisch-Teufel"), for browser tabs, the history and
 * screen readers. Without a name, and once the page is gone, the document carries the app's name alone.
 */
export function usePageTitle(title: string | undefined) {
  useEffect(() => {
    document.title = title ? `${title} | ${APP_NAME}` : APP_NAME;
    return () => {
      document.title = APP_NAME;
    };
  }, [title]);
}
