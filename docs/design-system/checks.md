# Design system: checks

Part of the design system. Read [the core](../design-system.md) in full first. This file says what ESLint and the
tests enforce; read it when you change `eslint.config.js`, a design system test, the gallery, or when a lint
message or a check surprises you. Paths are relative to `apps/web/src` unless they start with `apps/` or `docs/`.

## Enforced (ESLint, `eslint.config.js`)

Page files are `features/**` and `app/**`, `.ts` modules included (they hold class strings and imports too); there
`noInlineConfig` is on, so an `eslint-disable` comment does nothing. Each message names the component to take.

- Everywhere in `apps/web/src`: `lucide-react` only in `components/icons.ts`, `sonner` only in `lib/notify.ts` (and
  `main.tsx`, which mounts the `Toaster`); a component is imported as `@/components/…`, never by a relative path;
  `notify(…, { action })` (also `.success`/`.error` with an action) outside `lib/notify.ts`: "Use notify.undo."
- Every `.tsx` outside `components/ui`, `components/tappable.tsx`, `components/DateField.tsx` (the last two keep the
  rules that do not concern them): `type="date" | "time" | "datetime-local" | "month" | "week"` (use `DateField`,
  `TimeField`); `hover:bg-accent` and `underline` (use `ItemRow`, `InlineTarget`, `FooterRow`,
  `TextLink`); free text sizes (`text-[13px]`, `text-xl` and larger, also with `!` or `/7`); palette colours
  (`bg-black`, `text-white`, `neutral-800`, …) and free colour values (`bg-[#…]`, `text-[color:…]`); radii other than
  `md`, `lg`, `full` (also a bare `rounded` and any free value); `backdrop-*` (no blur behind a surface;
  `test/no-blur.test.ts` reads every file, CSS too, for any blur but the progress photos' privacy blur); `text-destructive` in the `className` of a `<Button`.
  Tests keep only the date and tappable rules.
- Page files, imports (by pattern, so another path to the same module counts): `radix-ui`, `@radix-ui/*`, `vaul`,
  `cmdk` (primitives live in `components/ui`); `ui/switch` (`SwitchRow`), `ui/slider` (`AmountEditor`, `TotalAmount`,
  `Scrubber`), `components/Wheel` (only `AmountEditor`), `ui/tabs` (`SearchScopeTabs`), `ui/input` (`TextField`,
  `SearchField`, `NameField`), `ui/checkbox` (`CheckboxRow`), `ui/label`, `ui/textarea` (`TextAreaField`, `HintField`),
  `ui/toggle-group` (`RangeSwitch`, `ChoiceList`), `ui/radio-group` (`ChoiceList`); the class helpers of
  `components/tappable` (`rowClass`, `rowWithLinkClass`, `diaryRowClass`, `inlineTargetClass`, `choiceHoverClass`,
  `dashedAddClass`, `textLinkClass`): take the component. Exceptions (`DIARY_ROWS`) take only `diaryRowClass`:
  `MealCard`, `ExerciseCard`, `DiaryDnd`, `DayShareImage`, `StepsRow` and `PendingAnalysisRow`; `WeekStrip` takes
  `choiceHoverClass`. Group rows take neither: they are `GroupRow`.
- Page files, raw controls: `<button>`, `<input>`, `<textarea>`, `<select>`, `<summary>`, `<details>` (use
  `DisclosureRow`, `SectionToggle`); a raw `<a>` except as the child of `TextLink`, `Button`, `InlineTarget`,
  `DashedAddButton` or `FooterRow` taking it `asChild`; an interactive `role` (button, link, radio, checkbox, switch,
  tab, slider, option, listbox, menu items, combobox, textbox, …); a click, pointer, mouse, touch or key handler on an
  HTML element (`div`, `span`, `li`, `img`, …; SVG parts of an own chart may take pointer handlers); a literal
  `tabIndex` on a lowercase element; the same tags reached another way (`motion.button`, `createElement`,
  `const Tag = 'button'`, a primitive under another name such as `const F = Input`); `Input`, `Textarea`, `Label` and the props
  `unitAfter`, `inputClassName` ("Use NumberField size"); `<dl>`, `<dt>` (`StatGrid`, `KeyValueList`).
- Page files, card heads: a `div` or `span` as the `action` of a `Section` (also behind `&&` or `? :`: pass the
  icons as a fragment), and a `div` or `span` with layout or height classes (`flex`, `block`, `truncate`, `min-h-`,
  `h-`, `min-w-0`) as its `title` ("Section draws …"; `CARD_HEADS` in `eslint.config.js`).
- Page files, looks: `rounded-lg` with `bg-card`, `shadow-card` or `border-border/70`, also split over the strings of
  one `cn`/`clsx`/`cva`/`twMerge` call ("Use Section"); `bg-card` alone (a dragged row: `liftedRowClass`);
  `bg-muted` with a padding or `rounded-md`/`rounded-lg` (`Callout`, `SectionBody`); `min-h-10` to `min-h-16` with
  `items-center` and `px-` (`ItemRow`); `bg-foreground/[…]`; shadows other than `shadow-card` (also any `drop-shadow`); the spacing classes
  `p-3`, `p-3.5`, `p-5`, `p-6`, `px-3`, `py-2.5`, `py-3.5`, `pb-2`, `pb-3`, `pb-3.5`, `space-y-*` and any free value
  in a padding, margin or gap class; height and size classes (`h-`, `min-h-`, `max-h-`, `size-`) in the `className`
  of `Button`, `ToggleGroupItem`, `SelectTrigger`, `TextLink`, `InlineTarget`, `RowAction`, `DashedAddButton`,
  `ItemRow`, `RowButton` (take the size prop); colour classes on a `Badge` (take its variant); `style` with colour,
  type, radius, shadow, padding or margin; icon sizes other than `size-4`, `5`, `6`, `8` on an `Icon…` and any
  `size-[…]`; `fontSize` on SVG text (a text token as `className`).
- Guards in page files: no `<dialog>`, `<progress>`, `<meter>`, `<iframe>`, `contentEditable`; no `fixed` layer with
  an inset or edge class (`Dialog`, `ConfirmDialog`, `FullscreenOverlay`, `DropdownMenu`, `AddSheet`, `PageFooter`); no
  `createPortal`, no `ui/drawer`, `ui/toggle`; no `li` with its own flex or grid layout (`ItemRow` in `ItemList`) and no
  `rounded-md`/`rounded-lg` with a `border` (`Section`, `Callout`, a field, `DashedAddButton`); no `<h1>` to `<h6>`
  (`Page`, `Section`, `ListHeading`, `DialogHeader`, `BrandHeader`); no `<img>` (`MealPhoto`, `PhotoButton`,
  `PhotoTile`, `PhotoStrip`, `ProgressImage`, `AppLogo`); no `aria-expanded`/`pressed`/`checked`/`selected`/`haspopup`
  on an HTML element; no free numbers in size, position, type, border, opacity or transform classes (`h-[5px]` is
  `h-1.25`; `calc()` and `var()` stay allowed), no `color-mix` class, no inline style for spacing sides, borders, fonts
  or gap; no `animate-spin` in a class and no `IconBusy` (named import or `icons.IconBusy`): use `Spinner` or `Button busy`.
  One group row: no `IconExpand` or `IconCollapse` (named import, also renamed, or `icons.IconExpand`): a row that
  opens its parts is `GroupRow`, a row that opens its fields `ItemRow expanded` or `TrainingRow`, a disclosure
  `DisclosureRow` or `SectionToggle`; every chevron lives in the library, so a `RowButton` that toggles with a
  hand-placed arrow cannot be built in a page.
  Busy buttons: a `Button`, `RowAction`, `SectionTextAction` or `DashedAddButton` without a `busy` prop whose
  `onClick` calls `run(…)` or `x.run(…)`, and a `type="submit"` button whose `disabled` names `busy`, `saving` or
  `logging` without `busy`. It cannot see an `onClick` that calls a function which calls `run`, nor a button that
  waits on a state of its own; rows, tiles, chips, menu items and text links are not checked.
  One action per head (`design/one-head-action`, a rule of the local plugin): `Page actions` and `Section action`
  hold at most one action (a `HeadMenu` counts as one, a conditional child as its larger side); the status signs
  `SyncIndicator`, `BolusSyringeButton`, `HeaderMealPicker`, `StepsRefreshButton`, `SelectionClose`, `UndoButton` and every element with
  `data-head-indicator` do not count. Message: "One action per head: put them into HeadMenu".
  Existing offenders are listed in `GUARD_EXCEPTIONS` (`eslint.config.js`); that list only shrinks. No page is excepted from this rule.
- Every ESLint message ends with "See docs/design-system.md", the path of the core document.
- `apps/web/test/lint-guards.test.ts` pins what ESLint refuses in page files (and that the library itself may use raw
  elements).
- Exceptions, each with a comment in `eslint.config.js`, and no others: `features/assistant/AssistantButton.tsx` (the
  figure is its own control; it keeps the rules of a component file and may import `ui/textarea` and
  `ui/label` for its own text layer) and
  `features/assistant/skins/SkinFace.tsx` (its picture, its free icon sizes and its 26 and 13 px sizes belong to the pixel
  figure: no icon size rule, no image and number guards; every other rule holds).
  The gallery `features/design` is under every rule.

## Tests

`apps/web/test/contrast.test.ts` computes the token pairs from `index.css` (text 4.5:1, borders and marks of
controls 3:1) in light and dark: text on every ground, the disabled filled button, every badge variant on a card and a
muted ground, `on-photo` over the scrim and over white, the week strip fields, the tints of `Callout`.
`apps/web/e2e/tapTargets.ts` holds the checks both runs share. A control is every native one, `summary`, anything
with `tabindex="0"` and every interactive role; `:disabled` and `aria-disabled="true"` controls, file inputs, visually hidden controls (`sr-only`, the keyboard buttons of `SwipeRow`) and everything under
`hidden`/`inert` are skipped; a control under `aria-hidden` that shows and takes a tap is reported. A control under 44 by 44 px must be hit 21 px around its centre, measured together
with its absolute `before:`/`after:` areas (a stretched row link counts with its row; when another control of the row lies over the row's centre, the parts toggle of `GroupRow`, a 44 px square anywhere in the row that takes the link is enough; `Button` and `TextLink` have
the areas built in); a larger control is probed at its centre, the middle of each edge and each corner, and none of
these points may land on the invisible area of another control. Exemptions, no others: `data-tap-exempt="inline"`
(a link inside a sentence, `TextLink inline`) counts only while its block has visible text of its own beside the
link; `data-tap-exempt="grid"` (the seven days of the week strip) still needs 44 px height, 24 px width and cells
that touch (at most 1 px apart). The end line of rows (`apps/web/e2e/rowEnds.ts`, pure part tested in `test/row-ends.test.ts`): a row is an `li`, a `KeyValueRow` or a `ChoiceList` option as wide as its list, or a `FooterRow`/`DisclosureRow`/`SectionToggle` (`data-row-foot`); its end sign is its rightmost visible svg ending at most 60 px before the row's edge (none for a row ending in a value or a word; a badge's icon and a picture inside a row, `data-row-picture` like the example week of a `ChoiceList` option, are no end signs); within one card (`section`) or dialog (else the page) the end signs share one x within 1 px, every row off the line is a finding. A row that reserves its end place (`data-row-end-reserved`) may hold a passive sign there whose centre lies on the end line: that sign (or the empty place's centre) is its end sign, and a glyph reaching into the place off its centre is a finding; in a card with such a row the sign right before the end (`innerSignX`) of every row shares one x within 1 px, and a reserved row must have such a sign. The last control of a card head's `action` (`data-section-action`), the trash of an `IngredientCard` head and a `DialogHeader action` (`data-head-action`) join their card or dialog like a row; a control with words of its own (`SectionTextAction`, `TextLink`, icon plus word) or a head without a control (a badge) has no end sign. Contrast is axe `color-contrast`, and what axe leaves undecided counts as a finding
unless the reason is only geometry (off screen, covered, no text);
the page pattern is hidden while axe measures. The days of a `MonthGrid` and the weekday names over them are
measured once per look (same classes from the cell down), not hundreds of times. A text whose ground axe cannot read is measured on the pixels with the
pattern shown, after `placeForMeasure` brought it into view (never scrolling a `data-keep-scroll` wheel) and hid what
lies over it (tab bar, footer, sticky header, floating button); only a text hidden or clipped away for the person too
passes unmeasured.
`apps/web/e2e/design-system.spec.ts` runs the checks (tap targets, contrast, end line) on `/design` in both themes on Chromium and WebKit, and opens
every menu, select list and dialog of the gallery (`LAYERS`, one test each and theme) to check inside it.
It also opens the toast of "undo" (held by the pointer while measured; at least 56 px high; a second test keeps the
keyboard focus on "Rückgängig" past its 10 s and the toast stays), the `FullscreenOverlay` ("Vollbild-Layer öffnen")
and the `AddSheet` ("Eintragen-Menü öffnen"), and checks every slider (`sliderValueViolations` in `tapTargets.ts`:
`aria-valuenow` a number between `aria-valuemin` and `aria-valuemax`). `apps/web/e2e/design-keyboard.spec.ts` (both
engines): every element the Tab key reaches on `/design` changes its look when focused (outline, ring, fill,
border, text or stroke of itself, its first three ancestors, its pseudo areas or its first descendants; its
strength is checked by `test/focus-ring.test.ts` and `test/contrast.test.ts`); at 820 px width every text input and text area of the gallery and its dialogs has at least 16 px
text; no animation runs endlessly except loading and busy indicators (inside `role="status"`/`progressbar`,
`aria-busy`, `animate-spin`, `animate-pulse`, a skeleton); `MarqueeText` stops by itself after two rounds and starts only on the screen. `apps/web/e2e/focus-return.spec.ts` (both engines): dialogs, menus and the `FullscreenOverlay`, opened by a
tap, the mouse or the keyboard, give the focus back to their button.
The card head check (`headOverlapViolations` in `tapTargets.ts`, pure part `headOverlaps` tested in
`test/head-overlap.test.ts`): in every `Section` head the visible title text, the `meta` and each control of the
action do not intersect and stay inside the card; the gallery run and the route run both run it. Three head checks beside it, pure parts in
`test/head-actions.test.ts` and `test/head-overlap.test.ts`: `headActionViolations` (in every head box,
`[data-head-cluster]` or `[data-head-action]`, at most one visible control that is not `[data-head-indicator]`),
`headLineViolations` (the page title and every card title stay on one line) and `headClusterViolations` (in a head
cluster every icon is the pitch wide, its area at least 44 px high, neighbouring areas touch: not more than 1 px
apart, not overlapping). The tap target check probes an icon of a cluster at its centre and toward a neighbour only
up to half the pitch. `apps/web/e2e/head-cluster.spec.ts` (both engines) taps with touch at the glyph centres, on the
border between two icons and at the area's top and bottom and checks which control took each tap.
The same spec measures the focus mark (`apps/web/e2e/focusRing.ts`): the diary's date title at 390, 320 and 220 px
(today and a long date) and every control of the gallery must show the whole mark inside every ancestor that clips
(`overflow` other than visible; a scroller's far side excepted). A page head's control title clips only sideways
(`overflow-x-clip` in `Page`, room for the 3 px mark); a control at a card's edge takes an inset ring
(`SectionTextAction`).
`apps/web/e2e/routes.spec.ts` does the same on every route and the listed dialogs with a seeded account, plus no
console errors, no scrollbar on `html`, no big `EmptyState` with an icon in a card, nothing wider than the screen; it has no list of known findings: a finding is a failure. A new component goes into the gallery, so both runs see it.
