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
  standalone mode, closed for good via `ft.installHintDismissed`) shows the Safari steps on iOS and Chrome's dialog on
  Android (`beforeinstallprompt` kept by `captureInstallPrompt` in `app/pwa.ts`). A computer (`isDesktop`: a mouse or
  trackpad) gets none, however wide the window is.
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

## The iOS keyboard (`lib/keyboard.ts`)

What WebKit does (`WKContentViewInteraction.mm`, `WKWebViewIOS.mm`, iOS 18 to 26):

- It leaves the layout viewport as it is, lays the keyboard over it and says so only through `visualViewport`, late.
- It scrolls every tapped text field to the middle of what the keyboard leaves (`_zoomToFocusRect` with `forceScroll`, since
  the field has a bar above the keyboard), the whole page with its head along. Only `focus({ preventScroll: true })` is spared.
- An app that comes back to the front focuses its field anew, without `preventScroll`: a `focus` event without a `focusin`,
  then the scroll to the middle. What the last `focus()` before the keyboard wanted counts.
- iOS 27 sometimes reports the keyboard without its bar (68 px) right after it has come up; the bar stays.
- A long press on a field without the focus does nothing.
- It opens the keyboard only for a focus inside a touch.
- It draws the cursor itself and asks for its place when the selection changes or something scrolls, not when the field moves.
- From WebKit 626 on `interactive-widget=resizes-content` (`index.html`) shrinks the layout viewport instead.

What the app does about it:

- A page with a field at its foot (`Page followKeyboard`) scrolls inside `PageShell`, never the document. `#root` is as high as
  what the keyboard leaves (`--kb-height`, `index.css`).
- Head and footer stand over that box, not in it, so nothing in it can carry them along. `fitPageShell` leaves their room at its
  top and bottom; what the footer gives up for the keyboard follows in CSS on both sides (`--foot-pad`).
- `EntryComposer` answers the tap that opens the keyboard itself: `expectKeyboard()` makes the room first, with the height the
  keyboard had last time on this device (`localStorage` `ft.keyboard.upright` / `.side`), then the field gets the focus
  without scrolling. What `visualViewport` reports corrects it; without a report (a connected keyboard) the room goes after
  two seconds. The very first time there is no height yet and the field follows the report.
- `ComposerField` answers every `focus` event with `focus({ preventScroll: true })`, at once, right after the event and in the next frame
  (WebKit passes its own focus on before or after the event, by version, and the first frame of an app that comes back may be
  drawn after the keyboard): so nothing is scrolled when the app comes back.
- That bar cannot be removed. It is see-through and floats over the page, so the footer's ground goes on behind it (`PageShell`,
  `data-keyboard-ground`), and the footer keeps only 4 px above it.
- A report lower by exactly the bar (`BAR_PX`) moves nothing and is not remembered. Whoever gets rid of the bar removes
  this rule with it.
- The room counts only while a text field has the focus: it goes with the focus, whatever iOS leaves behind (WebKit 297779).
  In the background, and until the keyboard is back, the page stands still.
- Once the field has come to rest the selection is set anew, so iOS draws the cursor where the field is.
- What iOS shifts all the same goes back with `scrollTo(0, 0)`. The
  page never follows `offsetTop` as well: both together are a jump down after the one up.
- Dialogs take `--vvh` and `--vvt` (`hooks/useVisualViewport.ts`). `layoutHeight()` measures the box of `fixed` and `sticky` on
  an invisible element; never `innerHeight` for that.
- Toasts and menus keep clear of the keyboard and of a bar standing on it (`bottomBarsNow`, `bottomBarsInset`).
- A tap on a control of the page, beside the field or on a toast leaves the keyboard open (`keepFocus` on `mousedown`, never
  on `pointerdown`: WebKit then sends no click). Closing under the finger, the page would move away between the press and
  the click, and the click be lost. A menu and the big photo close it for good, so does every send that worked (`closeKeyboardAfterSend`: for 450 ms
  no click at the place of the sending tap gets through, a second tap on the arrow hits nothing that moves into its place;
  the hold ends early when a text field has the focus again, the arrow is back there then; sent by the return key nothing is held).
- No browser of Playwright has the keyboard: `e2e/keyboard.ts` does what is listed above and measures every frame.

## No zoom

- No pinch or double-tap zoom: viewport `user-scalable=no`, `touch-action: pan-x pan-y` on `html`, and iOS
  `gesturestart` cancelled in `main.tsx`.
- Every input needs at least 16 px text (`Input` and `NumberField` have it), or iOS zooms in on focus.
- Toasts sit at the bottom (iOS tints the status bar from top elements).
- No scrollbars: one rule in the base layer of `index.css` hides the bar of every scrolling box, the page included
  (`test/scrollbars.test.ts`, `e2e/desktop-scrollbars.spec.ts`); touch, wheel and keys scroll as before.
- `overscroll-behavior: none` on `html` (the viewport reads it from the root only) and `body`: the page never
  rubber-bands. The one exception is the page of a shopping list (`Page followKeyboard rubberBand`, not the overview): iOS itself
  lets the list give way beyond its ends, a short one too (its box has one pixel to scroll), and `overscroll-contain` keeps it
  from the page; head, footer, pattern and assistant stand still. Never a scripted bounce, never a `sticky` bar in that box (it
  would swing along). Scrolling layers inside take `overscroll-contain` (`DialogBody`, `FullscreenOverlay`, the side panel
  of the big photo view), sideways strips `overscroll-x-contain` (`SuggestionRow`, `PhotoStrip`, the photo strips of
  `/progress` and the big photo view). `e2e/overscroll.spec.ts` (both engines, 390 x 844 with the iPhone's safe
  areas) checks that short pages do not scroll, `html` has `overscroll-behavior: none` and an open dialog has no
  transition.

## Desktop

A computer has a frame of its own around the signed-in pages; banners stay, the sync cloud is a line in the
navigation, toasts stand over the page beside the navigation ([`desktop.md`](desktop.md)).

## Not precached

- The 3D player (`assets/exercise-player-*.js`, `globIgnores` in `vite.config.ts`, `e2e/precache-3d.spec.ts`) and the
  3D files under `/exercise-3d/` are loaded when a 3D view opens and kept by the HTTP cache only.
