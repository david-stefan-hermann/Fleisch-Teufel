# Design system: photos, pictures and icons

Part of the design system. Read [the core](../design-system.md) in full first; this file holds the full entries of
its lookup table for this area: what to use, how, and what never to use instead. Paths are relative to
`apps/web/src` unless they start with `apps/` or `docs/`.

## Task → component

### A saved thing in a list (a meal, a training)

`SavedPicture` (`components/SavedPicture.tsx`, on `MealPhoto`: `kind` meal, training or shopping (only through `PhotoThumbsToggle`), `size` `row` 48 px as
`ItemRow leading` or in a diary row, `hero` 4:3 on top of a meal added to something (`MealAddView`), `tile` 32 px in a `SuggestionTile`, only with a photo
and without a placeholder icon: a photo loading or unreadable is a plain `bg-muted` square; the placeholder
cutlery or dumbbell on `bg-muted`; `count` puts `PhotoCount` on a group's picture; `src` a data URL in the day
image, where nothing loads): the photo or placeholder says it is saved, no badges for type or state; in the
searches named "Meal" / "Training" for screen readers; in the diary the `leading` of a meal group or training package
logged from a saved meal or training that still exists, or with a photo of its own

### A photo that is tapped

`PhotoButton` (`zoom` opens the big view, `selected` with `state` pressed or current, `onPhoto` on dark views)

### The number of photos on a thumbnail (a group with several)

`PhotoCount` (`components/MealPhoto.tsx`, inside the thumbnail's `relative` box; nothing for one photo; `onPage` the rim of
the page ground)

### The photos of an entry in a list (a shopping list)

`PhotoThumbsToggle` as `CheckItemRow leading` (the first photo like the one of a saved meal, the number from two on; a tap
unfolds) and `PhotoThumbs` as its `details` (`components/PhotoThumbs.tsx`: all photos, 48 px, 12 px apart, they wrap; a
tap opens `PhotoViewerOverlay`, `select` turns taps into a choice with the square of `Checkbox` at the top right corner, `draggable` inside a
`SortableList`). One entry shows its photos at a time (`useUnfolded`, `hooks/useUnfolded.ts`): opening one closes the other;
only while photos are being chosen several may be open. Under a ticked `CheckItemRow` (`data-done`) both are grey, the number
included; the big view keeps the colours

**Never:** a `PhotoStrip` there (it shows one photo big), a plain `SavedPicture` that opens the big view at once

### One of several photos big

`PhotoViewerOverlay` (`components/PhotoViewer.tsx`) over the dimmed page, without a head, arrows or a menu: a stack of
cards (`PhotoStack`), the photo in front, its neighbours behind it on the left and right, "2 von 3" under it. Swiping
(44 px, like every swipe) pulls the front card aside and behind the next; two fingers or a double tap zoom it, zoomed it
moves under the finger and does not swipe. A tap anywhere closes: the view begins to fade at once, a second tap on the
photo within that time takes it back and zooms. For the keyboard and screen readers Escape, the arrow keys and three
buttons that show only with the keyboard's focus. Photos are deleted where they are chosen, not here.

Inside a page of its own (the history on a computer, `features/progress/verlauf/Lightbox.tsx`) `PhotoViewer`: the photo
with its arrows and the arrow keys.

**Never:** a wait before the reaction to a tap (to tell it from a double tap), a head or an action over the stack

### A photo with one or two lines under it (photo days on the progress page, the gallery)

`PhotoTile` (`components/PhotoTile.tsx`: `image` fills a 3:4 box, `lines` 12 px, `width` 76 or `fill`, `to` or
`onClick`; the whole tile is the target); never a hand-built tile with a link around an image

### A big tile with an icon that starts something (plus sheet, "Foto aufnehmen" / "Aus Mediathek", "Etikett fotografieren")

`ActionTile` (`components/ActionTile.tsx`: vertical at least 96 px, icon `size-8`, `square` for the three tiles of
the plus sheet, `tone="primary"` the main way; `orientation="horizontal"` 64 px with `detail`)

### A button on a photo or a camera picture (library, torch, "Ändern", X on a meal photo, big photo view)

`Button variant="on-photo"` (round, scrim, white; `aria-pressed` turns it white for the torch); the red trash of
the big photo view is `variant="on-photo-destructive"`

### The camera of a barcode scan

`BarcodeCamera` (`components/BarcodeCamera.tsx`): `BarcodeScanner` with the library button bottom left
(`CameraControls` without a shutter); without a camera `CameraUnavailable` with "Aus Mediathek". The camera does not
look for codes while a picture is chosen and read; a code from a picture takes the way of a scanned one.

**Never:** an own file input or a second detection next to the scanner

### A pill on a photo ("Barcode … erkannt", "Neu" on a thumbnail, A/B)

`PhotoBadge` (`components/PhotoBadge.tsx`; `size="sm"` on a thumbnail)

### Two photos on top of each other with a divider (history comparison)

`PhotoCompare` (`components/PhotoCompare.tsx`: `first`, `second`, `at` percent; a press moves and drags the
divider, arrow keys, Home, End; A/B badges as `children`)

### The bar under a camera picture; no camera

`CameraControls` (`left`, `shutter`, `right`, a missing side keeps its place); `CameraUnavailable`
(`components/CameraControls.tsx`: the reason from `CAM_ERRORS` as a `Callout warn`, `ActionTile`s "Foto aufnehmen"
and "Aus Mediathek"); the barcode pages show the same sentence in their `Callout`

### Photos taken so far over a camera picture

`PhotoStrip tone="onPhoto"` (64 px thumbnails with a white rim and X; place it with `className`)

### Photos waiting to be sent with an entry

`PhotoStrip tone="composer"`: 56 px thumbnails, each with its X, no big photo; one still being read and compressed
(`loading`) shows the `Spinner` and no X; `EntryComposer photos` draws it

### The shutter on a camera picture

`ShutterButton` (white ring and disc on `bg-scrim/55`, like the `on-photo` buttons beside it)

### The photo of a saved meal or training in its editor

`DraftPhoto` (`components/DraftPhoto.tsx`), the one card of both editors: `RecordPhoto` wired to the editor's draft
(`state` keep, remove or pending; `pending` the picked bytes from `kv`; `store` writes them or null, `onChange`
patches the draft's photo field); a pick is compressed (`IMAGE_PRESETS.mealPhoto`) and waits until "Speichern".
`RecordPhoto` (`components/RecordPhoto.tsx`) is the card it draws: the photo 4:3 with "Ändern" and the X
(`on-photo`), or the tiles "Foto aufnehmen" / "Aus Mediathek"; its buttons `busy` while `onPick` runs, a failure
the error toast

A page whose draft takes photos (this card, `GroupPhotos`) counts one on its way as a change (`usePhotoComing`) and
wraps its save in `useAfterPhoto` (`hooks/useAfterPhoto.ts`), which waits for it

The X of every photo that is not saved yet (this card, a diary group or training package, the photos before an
analysis, the AI review) has "Foto entfernt" with "Rückgängig" through `usePhotoUndo` (`hooks/usePhotoUndo.ts`); the
page calls its `dismiss()` before it saves, discards, deletes or analyses

**Never:** a photo card of its own in the editor, a `RecordPhoto` wired by the page, an X without a way back, a save that
does not wait for a photo on its way

### Logo and app name (About, login)

`BrandHeader` (`components/BrandHeader.tsx`; `size="lg"` the login page's h1), grey lines as children

### The photos of an analysis or a group (one big, all small with X and "+")

`PhotoStrip` (`badge` "Neu" on a thumbnail, `max`, `onAdd`, `onRemove`); on the page of a logged meal group and of a
logged training package through the one `GroupPhotos` (`features/diary/GroupPhotos.tsx`: strip, or the dashed "Foto
aufnehmen oder wählen", and the photo sheet), never wired by the page; dragged photos (desktop) go the way of the "+"; a
meal photo or its placeholder
`MealPhoto`; blobs only through `useObjectUrl`

### The app logo; the app icon

`AppLogo` (`components/AppLogo.tsx`, in `BrandHeader` and the day image); `AppIcon` (`components/Banner.tsx`, the
install banner)

### A devil drawing (rows and switches of `/more`)

`TeufelIcon` (`components/TeufelIcon.tsx`: `name` from `lib/teufelIcons.ts`, a mask over `currentColor`, sized like
an icon by `className`); the drawings are never edited and appear only on `/more` and in the page pattern

### "Essen eintragen" as one icon

`ScanFoodIcon` (cutlery in scan corners: the food tile of the `AddSheet`)
