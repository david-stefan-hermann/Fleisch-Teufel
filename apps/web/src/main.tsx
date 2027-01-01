import { RouterProvider } from '@tanstack/react-router';
import { StrictMode, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { Toaster } from 'sonner';
import './index.css';
import { captureInstallPrompt, registerServiceWorker, requestPersistentStorage } from './app/pwa';
import { router } from './app/router';
import { SessionProvider } from './app/session';
import { signalAppMounted } from './app/startSignal';
import { startDesktop } from './hooks/useDesktop';
import { startAppearance } from './lib/appearance';
import { installErrorLog } from './lib/errorLog';
import { TOASTER_PROPS } from './lib/notify';

installErrorLog();
startAppearance();
startDesktop();
captureInstallPrompt();
registerServiceWorker();
void requestPersistentStorage();

// iOS WebKit ignores user-scalable=no and touch-action for pinch; its gesture events still zoom.
for (const type of ['gesturestart', 'gesturechange']) {
  document.addEventListener(type, (e) => e.preventDefault(), { passive: false });
}

// The start guard (public/start-guard.js) stands down once React committed its first frame.
function StartSignal() {
  useEffect(signalAppMounted, []);
  return null;
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <StartSignal />
    <SessionProvider>
      <RouterProvider router={router} />
      {/*
        Bottom, above the tab bar: "Rückgängig" is in thumb reach, and nothing light sits under the iOS
        status bar (Safari tints it from fixed elements at the top). Look and labels: TOASTER_PROPS.
      */}
      <Toaster {...TOASTER_PROPS} />
    </SessionProvider>
  </StrictMode>,
);
