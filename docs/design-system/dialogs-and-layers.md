# Design system: dialogs and layers

Part of the design system. Read [the core](../design-system.md) in full first; this file holds the full entries of
its lookup table for this area: what to use, how, and what never to use instead. Paths are relative to
`apps/web/src` unless they start with `apps/` or `docs/`.

## Task → component

### A full-screen layer above a page (barcode scan and label photos of the custom food editor, more photos for an analysis)

`FullscreenOverlay` (own header with title and X, sticky `PageFooter`, the page below keeps its state and is
`inert` except the toaster; focus starts on the X and goes back to the opener, `ui/focusReturn.ts`, like every
dialog and menu); built on it: `PhotoCaptureSheet` (camera, library, strip, hand over), `LabelCaptureSheet` (label
reading), `BarcodeScanSheet` (one barcode, its camera is `BarcodeCamera`)

### A dialog with a form

`Dialog` with `DialogHeader`, `DialogBody`, `DialogFooter` ("Abbrechen" plus the action); it has no X. A dialog
with a typing field sits at the top of the visual viewport (`ViewportVars`: `--vvh`/`--vvt`) above the iOS
keyboard, every other dialog is centred in it (date and time fields count as no typing field); everything between
header and footer goes into `DialogBody` (it scrolls with `overscroll-contain`, the buttons stay visible). The
dialog has no transition (`transition-none`; `duration-200` is only the open animation); `ViewportVars` writes
`--vvh`/`--vvt` in whole pixels and only on a change of more than 1 px (`viewportVars`), and keeps a focused field
visible by scrolling only the `DialogBody` (`scrollIntoBody`), never the viewport

### Something that floats over the dimmed page without a box (the big photo)

`DialogLayer` in a `Dialog` (`ui/dialog`): the page is dimmed and held as behind every dialog, the content has the whole
screen; only `PhotoViewerOverlay` is built on it

### A yes/no question

`ConfirmDialog` (`title`, `description` and `confirmLabel` may change while it is open, `busy`, `destructive` a red
action; `onConfirm` returning `false` keeps it open to ask again)

### "Neu analysieren?" before another analysis

`ReanalyzeDialog` (one fixed line „Das Ergebnis ersetzt die Zutaten“, `hint` when the page has no hint field)

### Deleting the record a dialog edits (weight, creatine phase, own sport)

`DialogHeader action`: `Button variant="ghost-destructive" size="icon"` with `IconDelete`, at once with
`notify.undo`; never a third footer button

### Unsaved changes

`DiscardDialog` (through `useBlocker`, `useSettingsForm` or, on the page of one diary entry, `useEntryForm`; `apply` says
"Übernehmen", `logging` "Eintragen" for changes made for this entry only ("Meal eintragen", "Training eintragen"), `canSave={false}` while the form holds a refused value); an editor of a saved thing keeps its draft on
the device: `useEditorDraft`, `useDraftLeave` (its `dialog` is spread onto `DiscardDialog`)
