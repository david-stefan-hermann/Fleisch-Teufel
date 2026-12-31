# Appearance, logo, devil drawings and the page pattern

Mehr → Aussehen holds choices that are the same on every device of the account: light or dark theme, logo and app icon variant, how diary rows show
macros, the week strip and the assistant figure. The app's illustrations (the "devil drawings") and the pattern
behind pages are licensed artwork with strict rules.

Paths are relative to `apps/web/src` unless they start with `apps/` or `docs/`.

## The same on every device

- All of `lib/appearance.ts` (theme, app icon, diary macros, week strip and its marks, devil icons, assistant button, figure
  and size) is kept in the account's settings (`settings.look`, [`../sync.md`](../sync.md), "Aussehen der App") and copied to
  `localStorage` (`ft.theme`, `ft.icon`, ...): the copy decides before the first paint, offline and on the login page.
  Setters write the copy at once and hand the choice on (`lib/lookSync.ts`); nothing else writes either.
- Without settings (before the setup) or before the first sync a choice stays on the device and is written afterwards.
- What a device had before there was a record is handed in once, as a whole; a phone's look counts more than a computer's.
- **Accounts**: the copy belongs to the account that signed in last (`ft.lookOwner`). Signing out keeps it, so the login page
  has the last look. Another account in the same browser begins with the defaults, then takes its own look.
- **Uploaded figure**: a figure chosen elsewhere is fetched by itself (`app/figure.ts`). Until it is here, and when the account
  has it no more, the standard figure shows; the choice stays.
- `/design` keeps nothing: its theme switch is `showTheme`.

## Theme and logo

- App theme system / light / dark and logo variant (follows the app or fixed).
- `public/theme-init.js` sets `.dark` / `.light` on `<html>` before the first paint; `lib/appearance.ts`
  (`useAppearance`) keeps it, the theme-color meta, favicon and apple-touch-icon in sync.
- Dark tokens live under `:root.dark`. Never use `prefers-color-scheme` directly (use `useAppearance().mode`).
- Logo sources and the icon script: [`../logo/README.md`](../logo/README.md). Show the logo with `AppLogo`.
- App icon: an icon set to "Dunkel" points the one manifest link at `manifest-dark.webmanifest` (built by
  `darkManifest` in `apps/web/vite.config.ts`, same id; `theme-init.js` before the app runs, `manifestFor` after).
  "Wie die App" stays on the light manifest until Android proves the swap. The home screen note shows only on iOS.

## Section "Tagebuch"

- `DiaryMacrosPref` (`ft.diaryMacros`, `numbers` by default or `bar`) decides how diary rows show protein, carbs and
  fat (`features/diary/MacroSummary.tsx`: a plain line, or a dot in the macro colour before each grey number and a 4 px
  energy split bar under the line).
- Below it "Kalenderwoche" / "Letzte Tage" (`WeekStripPref`, with a preview of the seven days) and the six looks of the
  week strip as a `ChoiceList` with an example week each (`preview`, `WeekMarksPref`); the calendar uses the same look. The looks are described in
  [`diary.md`](diary.md), "Week strip".
- `/more` names each choice only when it is not the default.

## Section "Darstellung"

The switch "Teufel-Icons" (`ft.teufelIcons`, on by default, `setTeufelIcons`): the drawings or the lucide icons on
`/more` (rows, "Posen" and the two credit switches included; one 28 px place per row, so the label never moves).
`/more` names "Standard-Icons" only when it is off.

The assistant figure is chosen here too ([`assistant.md`](assistant.md)).

## Devil drawings

Plan: [`../plans/2026-12-teufel-icons.md`](../plans/2026-12-teufel-icons.md).

- The files in `apps/web/src/assets/teufel/` are by Annabell Kästner with their own `LICENSE` (all rights reserved,
  never MIT). **Never edit or optimise them**; copy them byte for byte from the corporate design
  ([`../logo/README.md`](../logo/README.md), checksums in `docs/logo/teufel-icons.sha256`).
- `TeufelIcon` (`components/TeufelIcon.tsx`, a mask over `currentColor`) with `lib/teufelIcons.ts` is the one place
  that shows a drawing (every drawing is a file of its own, imported with `?url&no-inline`; a URL in CSS always in
  double quotes).
- "Einkaufslisten" on `/more` has the drawing `kette-1`; "Blutzucker" has none and keeps its lucide icon (`IconGlucose`).
- Drawings appear only on `/more` and in the pattern; no drawings in empty states.

## Page pattern

- `.page-pattern` (`index.css`), the first child of the root `div` of `Page` (`pattern={false}` while a camera picture
  shows: scanner, camera step of `/photo`).
- One masked layer, `position: fixed` to the viewport (top/left/right 0, height `100lvh` with a `100vh` fallback),
  so it stands still while the content scrolls and the band always shows under the head. No
  `background-attachment: fixed` (iOS does not support it) and no `will-change`/transform: a fixed layer is
  composited by the engine and its pixels never change, so scrolling repaints nothing. No ancestor may carry
  `transform`, `filter`, `contain` or `will-change` (it would turn `fixed` into `absolute`); the e2e check in
  `overscroll.spec.ts` keeps the layer at `top: 0` after scrolling.
- At `z-index: -1` (hence `isolation: isolate` on `body`). Never put a stacking context on `Page`, or
  the diary's `DragOverlay` slips under the tab bar.
- Tokens `--pattern` / `--pattern-top`; a band that starts below the sticky header (`Page` writes its height into
  `--band-from`). The login page has `data-strength="strong"`.
- Hidden in `forced-colors` and print. There is no switch for the pattern.
