# App shell: start, banners, sync cloud, route errors, zoom

The frame around every page: how the app starts (and recovers from a blank start), the banners at the top, the sync
cloud in the diary header, what a broken route shows, and the rules that keep the iPhone from zooming.

Paths are relative to `apps/web/src` unless they start with `apps/`. The tab bar and the add sheet are building blocks
of the design system ([`../design-system/pages-and-heads.md`](../design-system/pages-and-heads.md)); the add sheet's choice of meal is in
[`logging.md`](logging.md).

## Start guard

- `public/start-guard.js` (a plain script after `theme-init.js`, its decision a pure `decide`) and `app/startSignal.ts`
  (`signalAppMounted`).
- A start counts as blank after 8 s of visible time without `data-app-mounted` on `<html>` and with an empty `#root`.
  Then the guard reloads once per chain (`sessionStorage` `ft.startGuard`, fresh for 2 minutes), and after that shows
  a static fallback with "Neu laden". The fallback is deliberately not a library component: it must work without the
  bundle and its CSS.
- It writes to the error log with source `start`.
- Tests: `apps/web/test/start-guard.test.ts`. E2E specs that block asset requests or keep the app unmounted for more
  than 8 s meet the guard.

## Banners (`app/AppBanners.tsx` on `components/Banner.tsx`)

- `Banner`; the expired session is a `Callout warn` in `BannerPlace`. Only one at a time: session expired > update >
  install.
- The install banner (store-banner style, app icon; shown after `INSTALL_DELAY_MS` without another banner, never in
  standalone mode, closed for good via `ft.installHintDismissed`) shows the Safari steps on iOS, Chrome's dialog on
  Android (`beforeinstallprompt` kept by `captureInstallPrompt` in `app/pwa.ts`) and a QR code (`uqr`) of the app on a
  computer (`isDesktop`).
- E2E specs set the dismissed key so the banner stays out of the way.
- The update banner follows the service worker's prompt flow ([`../data-layer.md`](../data-layer.md)).

## Sync cloud (`components/SyncIndicator.tsx`)

A tap shows the loading animation for at least `MIN_SPIN_MS` (1 s), also offline (only the animation, no message).
Syncs the app starts itself spin only while they run. A warning on the cloud points to records the server refused
([`account-and-data.md`](account-and-data.md)).

## Page and card heads (`components/Page.tsx`)

- A page title and a card title are one line; a text title too long for it runs in `MarqueeText`.
- The actions of a head stand in the head cluster (`.head-icons`, `--head-icon-pitch` 36 px per icon, areas touching
  without overlap); one action per head, from two on `HeadMenu`, status signs and values (`data-head-indicator`) left
  of it ([`../design-system.md`](../design-system.md)).
- `SyncIndicator` carries `data-head-indicator`: it is a status, never counted as an action.

## Route errors and missing records

- A URL record this device does not have (unknown id, deleted, not synced yet) shows `NotFoundPage`
  (`components/NotFoundPage.tsx`, offline text by sync state), never an editor that would revive it.
- Route errors: `RouteError` (`app/router.tsx`) records the error (`recordError`, source `route`) and offers "Neu
  laden".

## No zoom

- No pinch or double-tap zoom: viewport `user-scalable=no`, `touch-action: pan-x pan-y` on `html`, and iOS
  `gesturestart` cancelled in `main.tsx`.
- Every input needs at least 16 px text (`Input` and `NumberField` have it), or iOS zooms in on focus.
- Toasts sit at the bottom (iOS tints the status bar from top elements).
- No scrollbars: one rule in the base layer of `index.css` hides the bar of every scrolling box, the page included
  (`test/scrollbars.test.ts`, `e2e/desktop-scrollbars.spec.ts`); touch, wheel and keys scroll as before.
- `overscroll-behavior: none` on `html` (the viewport reads it from the root only) and `body`: the page never
  rubber-bands; scrolling layers inside take `overscroll-contain` (`DialogBody`, `FullscreenOverlay`, the side panel
  of the big photo view), sideways strips `overscroll-x-contain` (`SuggestionRow`, `PhotoStrip`, the photo strips of
  `/progress` and the big photo view). `e2e/overscroll.spec.ts` (both engines, 390 x 844 with the iPhone's safe
  areas) checks that short pages do not scroll, `html` has `overscroll-behavior: none` and an open dialog has no
  transition.
