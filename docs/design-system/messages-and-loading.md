# Design system: messages and loading

Part of the design system. Read [the core](../design-system.md) in full first; this file holds the full entries of
its lookup table for this area: what to use, how, and what never to use instead. Paths are relative to
`apps/web/src` unless they start with `apps/` or `docs/`.

## Task → component

### Nothing here

`EmptyState`, with the next step as a button where there is one; no trailing period; `compact` (no icon, one grey
line, the next step as a `TextLink` under it) inside a card or under a heading

### Nothing for the chosen period, or a suggestion just answered (the page must not move)

`EmptyPlace` (`components/EmptyPlace.tsx`) around the chart, overview or suggestion: `note` null shows the children, a
text stands in the middle of their place, which keeps its height (the children stay mounted, unseen and out of reach).
The children need their full height without content: a chart gets values to lay out its legend with
(`placeholderRows` of the reports, the newest weigh-in on the progress page). What does not depend on the period (the
forecast under the weight chart) stands outside and stays

**Never:** a chart that gives way to a one-line `EmptyState` when the period changes, a fixed height by hand

### A note inside a page (info, warning, failure)

`Callout` (`tone` neutral, warn, error; `title` for a heading over a longer note; buttons in `actions`; `onClose` an X, for a failure over the
footer of a page without toasts); never a hand-tinted box

### A banner above every page (session expired, update, install)

`Banner` (card surface, `onClose` X) in `AppBanners`; a warning banner is a `Callout tone="warn"` in `BannerPlace`
(`components/Banner.tsx`)

### A toast

`notify` (`lib/notify.ts`): `notify.undo(message, onUndo)`, `.success`, `.error`; a copy into the clipboard says
`notifyCopied(name)` („„…“ kopiert“, everywhere the same); after a log into the diary `notifyLogged(db, table, ids, what)`
(`lib/notifyLogged.ts`), never an own text or undo; after a save over
stored values `notifyChanged(db, what, change)` (`lib/notifyChanged.ts`), after "Speichern" in the editor of a
thing kept for reuse and after „„…“ aktualisieren“ `notifySaved(db, name, change)` (same file); after a weight that replaced one `notifyWeightReplaced`
(`lib/notifyWeight.ts`); never `sonner` directly. The one `Toaster` (`main.tsx`,
config `TOASTER_PROPS`): card surface at the bottom, 56 px with or without an action; "Rückgängig" is a quiet
underlined word (ghost `Button size="sm"`, 46 px hit area); no X (it leaves by itself or by a swipe down or
sideways); keyboard focus inside holds toasts with an action; a tap never takes the focus from the field one types into; a toast takes a finger also while a dialog is open or
closing (`index.css` gives visible toasts `pointer-events: auto` against the dialog's lock on `body`;
`DialogContent` does not count a tap on a toast as outside, `e2e/toast-over-dialog.spec.ts`), but never while it leaves:
it slides over the bar or footer below, whose buttons get the tap; its floor
`--toast-bottom` (`placeToasts`) lies 12 px above the tab bar or a page footer (`BOTTOM_BARS`), also one that stands on the
keyboard, else above the home indicator

### Taking back without a toast (a page where toasts are in the way)

`UndoButton` (`components/UndoButton.tsx`, `last`, `onUndo`) in `Page actions`, left of the `HeadMenu`: a tap takes back what
was done last, at once, the next tap the step before. Its name says what goes back („Rückgängig: „Milch“ gelöscht“). It
always stands there, grey while there is nothing to take back, so nothing in the head moves; grey it is `aria-disabled`, so
a tap on it never closes the keyboard. While the page selects, the ⋯ and the X stand in the place of arrow and ⋯. What was
done stands in an `UndoHistory` (`lib/undoHistory.ts`, a scope per list); the page brings what came back into sight. A
failure on such a page is a `Callout tone="error" onClose` in the footer. At work: the shopping lists, so far only there

**Never:** a question before it, the same once more in the ⋯, shaking the phone (iOS asks for the permission after every start
of the app), an arrow that comes and goes

### A record this device lacks

`NotFoundPage` (`title`, `what`; never an editor that would revive the record); a route error `ErrorPage` ("Neu
laden", "Zum Tagebuch"), on the same shell

### A grey line about the data (source, model and cost, per 100 g, online state, when a day was closed)

`Footnote` (`components/Footnote.tsx`; `icon`, `busy` puts the `Spinner` in front; 12 px, `size="sm"` only where
the line was 14 px)

### An analysis running over a photo (meal, label); without a photo under it (a typed description)

`AnalyzingOverlay` (in a `relative` box over the picture, `role="status"` with the title only);
`AnalyzingOverlay box`

### A record changed (on another device, by an undo) while an editor holds unsaved changes

`ConflictBanner` ("Neu laden" / "Meine Änderungen behalten", above the editor); on "Meal eintragen" and "Training
eintragen" `logging` (the choices of this logging came from the old state): an untouched page takes the change over
without a banner

### A page waiting for a server request

`PageSkeleton` (title, back, grey blocks), only after 300 ms (`useDelayed`); a page reading from the device shows
nothing

### A grey placeholder block inside a server-loaded part of a page

`Skeleton` (`components/ui/skeleton.tsx`), only after 300 ms (`useDelayed`); a whole page `PageSkeleton`

### A loading or busy sign (an action or a load running)

`Spinner` (`components/Spinner.tsx`: `IconBusy` turning in `currentColor`; `size` 4 in text and buttons (default),
5 in a row or on a thumbnail, 6 in a header; without `label` it is `aria-hidden` and the place says what runs, with
`label` a `role="status"` reading it; with reduced motion it stands still); a busy button `Button busy` (disabled,
the spinner before its word, the word stays); never `IconBusy` with `animate-spin` by hand, a turning
`IconRefresh`, "Speichere…"
