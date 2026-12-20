# App logo (draft 17e-1)

Horned calorie ring: the ring from `CalorieRing` (track plus used arc with round caps, starting at the top,
clockwise, about 83 % used) with two inward-curving horns. Horns and used arc are cut out of one red gradient
via an SVG mask, so the horns are part of the same color transition. The ring center sits 16 px (of 512) below
the icon center.

| File                     | Use                                                                                         |
| ------------------------ | ------------------------------------------------------------------------------------------- |
| `logo-light.svg`         | Light mode, rounded tile (rx 112), e.g. `logo.svg`, `favicon.svg`                           |
| `logo-dark.svg`          | Dark mode, rounded tile                                                                     |
| `logo-light-square.svg`  | Full-bleed square for `apple-touch-icon` and the `any` PWA PNGs (the OS rounds the corners) |
| `logo-dark-square.svg`   | Full-bleed square, dark                                                                     |
| `logo-maskable.svg`      | Light, full-bleed, artwork scaled to 85 % for the PWA `maskable` icon                       |
| `logo-maskable-dark.svg` | Dark, full-bleed, artwork scaled to 85 % for the dark manifest's `maskable` icon            |

Colors:

|                                          | Light                                         | Dark                   |
| ---------------------------------------- | --------------------------------------------- | ---------------------- |
| Tile gradient (top left to bottom right) | `#fefdfc` to `#ebe3de`                        | `#241f1d` to `#0f0d0c` |
| Track                                    | `#e9e2dd`                                     | `#2e2826`              |
| Red gradient (horns and arc)             | `#c0262e` to `#7d151b` (same as the old logo) | `#e5524f` to `#a3222b` |

The horn tips reach 216 px from the center, outside the maskable safe zone (radius 205), hence the separate
`logo-maskable.svg` (tips at about 184 px).
The mask uses the ids `t`, `g` and `m`; rename them when inlining several copies into one HTML page.

## Generated files

`pnpm --filter @ft/web icons` (`apps/web/scripts/icons.mjs`) renders the app files into `apps/web/public/`:
`logo.svg`/`logo-dark.svg` and `favicon.svg`/`favicon-dark.svg` (rounded tiles), `favicon.ico` (light),
`pwa-64/192/512` (light, manifest), `pwa-dark-64/192/512` (dark manifest), `apple-touch-icon-180x180.png` and
`apple-touch-icon-dark-180x180.png`, `maskable-icon-512x512.png` and `maskable-icon-dark-512x512.png`. Run it
after changing a file here.

Which variant shows is chosen per device under Mehr → Aussehen (`apps/web/src/lib/appearance.ts`): the in-app
logo, the favicon and the apple-touch-icon follow it, and iOS takes the home screen icon once, when the app is
added to the home screen. Android reads the manifest: the build derives `manifest-dark.webmanifest` (dark icons,
same `id`, `start_url` and `scope`; plugin `darkManifest` in `apps/web/vite.config.ts`), and only an icon set to
"Dunkel" points the one manifest link at it (`public/theme-init.js` before the app runs, `manifestFor` after).
"Wie die App" stays light until the swap is proven on a device (round 12, an experiment).

## Devil drawings

The hand-drawn icons and the background pattern come from the Fleisch-Teufel corporate design: drawings by
Annabell Kästner, traced with potrace (`fill="currentColor"`); the seamless tile `muster-kachel.svg` (512 × 330.24, one
color) is built from them by `konzept/fleisch-teufel.py` there. They live in `apps/web/src/assets/teufel/` and are
**not** MIT: all rights reserved, see `apps/web/src/assets/teufel/LICENSE`.

Source of the drawings: `icons-neu/` of the shared Avernus base (Nextcloud `Media/Avernus Corporate
Design/Arbeitsstand/icons-neu/`, mirrored in `/projects/Server Sachen/corporate-design/icons-neu/`). All 59 are in
the folder (2026-12-18; 24 of them are motifs the guide keeps for Avernus: server, network, lock, weather, signs).
Their checksums, together with `muster-kachel.svg`, are in `docs/logo/teufel-icons.sha256` (output of
`sha256sum *.svg` in the folder, sorted by name): check a copy with `sha256sum -c` there.

Never edit, never optimise (no svgo or similar), copy byte for byte from the corporate design sources and check
with `sha256sum`. The app shows the icons only through `TeufelIcon` (`apps/web/src/lib/teufelIcons.ts`, one
`import.meta.glob` with `?url&no-inline`, so every drawing stays a file of its own and is loaded only when a mask
shows it; the service worker precaches them like every `svg`) and the pattern only through `.page-pattern`
(`apps/web/src/index.css`). They appear only on `/more`, in the pattern and in the gallery `/design`.
