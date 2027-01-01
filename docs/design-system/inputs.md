# Design system: inputs and choices

Part of the design system. Read [the core](../design-system.md) in full first; this file holds the full entries of
its lookup table for this area: what to use, how, and what never to use instead. Paths are relative to
`apps/web/src` unless they start with `apps/` or `docs/`.

## Task → component

### A date

`DateField` (`components/DateField.tsx`): native field, visible, label above; `max` is today unless given (`null`
for planned days); `clearable` for optional dates

**Never:** wheels, a calendar of our own, a field hidden behind a button, three separate fields. One exception to the
calendar, approved by the owner on 2026-12-22 for the diary's calendar (`/calendar`, `/calendar/years`) alone: it
shows what the days hold, a form only asks for a date. Date fields in forms stay the platform's own.

### The days of a month and the months of a year (the diary's calendar only)

`MonthGrid` (`components/MonthGrid.tsx`): the days of one month, Monday first, 48 px rows, each day a `StripDay` in the
look chosen under Mehr → Aussehen; edge to edge in a `Section`, `MonthWeekdays` (same file) once above all months.
`YearGrid` (`components/YearGrid.tsx`): the twelve months of a year as pictures, one dot a day, the chosen month with
area and ring like every choice. Both are one tab stop with arrow keys and hand a step over their end to `onLeave`. The
page takes `--calendar-side` as its side space: 16 px, less under 342 px, so a day is 44 px wide from 320 px on

**Never:** in a form or a dialog, as a date field, with another drawing of a day

### One day with what it holds (week strip, calendar)

`StripDay` (`components/StripDay.tsx`) with `stripDayClass`, `stripDayData`, `stripDayLabel`: the one drawing of a day
in all six looks. The week strip gives it the `weekday`; in the calendar it lies inside the cell (`inCell`) and marks
`today` on a tinted field with a circle

**Never:** a second drawing of a day, a mark the strip does not have

### A time of day

`TimeField` (`components/DateField.tsx`); `step` in seconds; `onFocus`/`onBlur` for a page that saves the time only when the field
is left; a time behind a text (the time above a diary meal) `TimeTrigger` (`components/DateField.tsx`: the native field over the
text, `onCommit` only when the field is left with another time, `onUnchanged` when a tap opened it and it was left
on the same time: the night question)

**Never:** wheels, a list of hours (exception: "Tagesbeginn", whole hours 0 to 8, is a `Select`)

### A duration in minutes

`DurationField` (chips 10 to 120 min plus field)

**Never:** a wheel, a slider

### A span in days

`NumberField` with unit "Tage"

### Amount of one food

`AmountEditor` (wheels plus field; the only user of `Wheel`: the amount wheel is a slider, each arrow a final step;
the unit wheel a listbox, arrows move, Enter, Space or leaving take it)

**Never:** a slider, −/+ buttons

### Amount of a whole meal

`TotalAmount` (percentage, quick factors, grams)

**Never:** a slider, a factor "1,5×"

### A number

`NumberField` (unit inside the field, its room follows the unit's length (`unitPaddingClass`); accepts `1,5`;
decimal input everywhere, also own macros; `deferError` shows the error only once the field is left, typing again
hides it); in a dense row `size="compact"` (`width` sm or md, `computed` grey, `highlight` flashes)

**Never:** `type="number"`, a plain `Input` with `inputMode`, a slider, `inputClassName`, a unit next to the field

### Computed value that may be typed over

`ComputedValueField` (`TrainingKcal` wraps it; `layout="field"` in a form of plain fields, the quick entry)

**Never:** another "auto or own" control

### Body weight entry

`TapeMeasure` plus `NumberField` (weight dialog)

### One of 2 to 5 short options, also a period (7 T, 30 T; Woche, Monat; tempo; kcal per week or day)

`RangeSwitch` (`components/RangeSwitch.tsx`: 44 px over the full width, every option the same width; `size="lg"` 48
px next to pictures; `icon` per option, `iconsFrom="sm"` hides the icons on a phone; `value` null = none chosen
yet). A period: the first row in the `SectionBody` of the card it filters, the first row of the page when it
filters the page (reports), `headerExtra` in the wide history view. Under a visible label `Field` with
`aria-labelledby`. Arrow keys move and choose (`chooseByArrow`, also in `WeekdayPicker`, `ChoiceTiles`,
`ChoiceList`)

**Never:** `ui/toggle-group` directly, height overrides, a toggle group next to a card title, a `Select` for a
period

### One of 2 to 7 options that need more than a word, also the two ways to finish a dialog ("„…“ aktualisieren" / "Als neues … speichern")

`ChoiceList` (`components/ChoiceList.tsx`), edge to edge in its own `Section`, in a `DialogBody`
`className="-mx-4"`; `hint` a second line, `trailing` computed values, `preview` a picture under an option (week
strip looks); arrow keys move

**Never:** a `Select`, cards with a border, radios, a hand-built `role="radio"`

### One of 8 or more, or a choice inside a dense form row

`Select` (rows 44 px); a long value that wraps: `SelectTrigger size="multiline"`

**Never:** height or wrapping overrides on the trigger

### Filter above a list

`ChoiceChips` (`components/ChoiceChips.tsx`; 36 px to see, 44 px to hit; `allowNone`, `add`)

**Never:** `Button size="sm"` as a chip

### A few frequent values next to a field (durations, factors)

`ChoiceChips`; chips that do something instead of choosing (hint words) `ActionChips`; with `oneLine` they
stay in one row of the same height and cut a long text (the suggestions of `EntryComposer`)

### Search scopes

`SearchScopeTabs` (`components/SearchScopeTabs.tsx`: 44 px, 14 px text, the filtering tab carries an X, `label`
names the tab list; food and training search)

**Never:** `ui/tabs` directly

### On/off with immediate effect

`SwitchRow` (`components/tappable.tsx`): the whole row toggles; `disabled` pales the whole row

**Never:** a `Switch` with a hand-built row or label

### Picking several

`CheckboxRow` (`components/ChoiceRows.tsx`; the 44 px row is the tap target, `disabled` greys it); rows of a list
to select: `ItemRow select`

**Never:** a `Checkbox` with a hand-built row

### A tool that is on or off (torch, reveal); a button that opens a panel (bolus)

`Button` with `aria-pressed`; the torch on a camera picture `TorchButton` (`components/BarcodeScanner.tsx`); a
panel opener reports `aria-expanded`

### One line of text

`TextField` (`components/Field.tsx`: label above, `hint` or `error` under it, `enterKeyHint` "done" unless given;
set `inputMode`, `autoComplete`). `FieldNote` (same file) is the one hint or error line under a field; `DateField`
uses it

**Never:** a raw `Input`, a placeholder as the label, an error in a toast or a callout

### A label over a control without its own (RangeSwitch, chips, a Select)

`Field` (same file: `role="group"` named by the label, `hint`, `error` at the field; `children` may take the label
id for `aria-labelledby`)

**Never:** a `span` as label, a group named only by `aria-label`

### A value to copy into another app (access token, address)

`CopyField` (`components/CopyField.tsx`: field look, monospace, "Kopieren")

**Never:** a code box with a button of its own

### Several lines

`TextAreaField` (`components/Field.tsx`: label above, grows with its text, `hint`/`error`, `children` under the
field; the one field of a card named by the card title takes `labelledBy` with the title's id); an analysis hint is
`HintField` (label, one line growing to about six, `MAX_HINT_LENGTH` and its count `HintCount` built in;
`onChange(text)`)

**Never:** a raw `<textarea>`, `ui/textarea` directly

### One of a few options shown as a picture (app icon, assistant figure)

`ChoiceTiles` (`components/ChoiceTiles.tsx`; `onRemove` X with 44 px hit area, `add` tile picks a file; a radio
group of its own, not Radix)

**Never:** a `RangeSwitch` with pictures, tiles with `aria-pressed`

### Which weekday a form below edits

`WeekdayPicker` (`components/WeekdayPicker.tsx`)

**Never:** hand-built tabs

### Macro split (protein per kg, fat share)

`MacroPlanPicker` (a `ChoiceList` plus two `NumberField` for "Eigene"); edge to edge in a `Section`, the page's
button as its child

**Never:** sliders

### Searching a list

`SearchField` (`components/SearchField.tsx`, its `label` a visually hidden `Label`) in `headerExtra`

**Never:** an `Input type="search"` with a hand-placed magnifier

### The field at the foot of a page that writes its texts

`EntryComposer` (`components/EntryComposer.tsx`) as the `footer` of a `Page followKeyboard`: it stands on the iOS
keyboard, fully round with one line (`rounded-composer`), 12 px from the buttons beside it. One field for everything the page writes, always the same element; the page owns
`value` and clears it. The plus (`menu`) and the arrow stand beside the field.

- New entries: the return key breaks the line, only the arrow sends (`onSubmit`, `canSubmit`, its name `submitLabel`), every
  line is an entry. The field grows to about six lines, then scrolls. `photos` waits above it (a `loading` one is still
  being read).
- `suggest` (what may be meant by the line the cursor is in) draws one row of chips above the field: a tap puts it in the place
  of that line and goes on to the next, the keyboard stays. The row stands from the first moment somebody types to the last,
  also empty, so nothing moves with a letter; it is part of the footer and covers nothing. Never a list over the page or
  under the field.
- Changing something (`onCancel`: the X in the place of the plus; the thing is `editing` meanwhile) and naming something
  new: `useComposerChange` (`hooks/useComposerChange.ts`). `open(kind, id, text)` brings the text into the field and the
  focus with it inside the tap (iOS opens the keyboard only then); `finish` writes (a failed write keeps everything) and closes the keyboard, `cancel` drops and leaves the keyboard as it
  was before. Every send that worked closes it: the page calls the handle's `sent()` (`finish` does it itself); an empty or
  failed send changes nothing. `keep` and `start` hold an unfinished change over an app that was ended. Opened by an `EditButton`, or by a `HeadMenu` item with `toField` (the menu closes first).
- A name has one line: `singleLine` (the return key, a tick on iOS, saves like the arrow) and `maxLength`. Entries have neither.
- `useKeepVisible({ editing, added })` (`hooks/useKeepVisible.ts`) brings the row with that `data-entry` between head and
  field, never moves the list while the person types and puts it back where it stood when the change ends.
- The editable element is `ComposerField` (`components/ComposerField.tsx`), the only file that knows which element it is.

At work: `/design/composer`, a shopping list, the overview of the lists

**Never:** a field inside the list, a second field on the page, "Name" in its label or placeholder (Safari offers
contacts), a `form` around it, `ComposerField` alone, a tap on a text that starts changing it

### No autofill offer over the keyboard

Every field with `autoComplete="off"` (the default of `TextField` and `TextAreaField`) gets `name="search"` from
`ui/input` and `ui/textarea` (`lib/autofill.ts`): Safari ignores `off` for contacts and passwords. A field with a purpose
sets its own `autoComplete` (`username`, `current-password`, `new-password`, `email`, `bday`) and stays untouched
(`test/autofill.test.tsx`)

**Never:** a field named only by `aria-label` (Safari then reads the text near it): a visually hidden `Label`

### A file from the device (photo library, camera app, backup, pack)

`FileInput` (hidden) behind a visible `Button`; the hidden e-mail of a password form is `UsernameHint`. `disabled` whenever
the button is: in the desktop variant a field for images also takes dragged files ([desktop.md](desktop.md))

**Never:** a raw `<input type="file">`

### A button next to a field (manual barcode)

`Button size="field"` (44 px, as high as the field)

**Never:** height overrides

### A name asked in a dialog

`NameDialog`; inside another dialog `NameField` (same file). A name that is refused (a full list) stands under the
field through `refusal`: the dialog stays open with the name and nothing is saved, as on the pages of
`EditableNamesPage`; never a toast after the dialog closed. Saving for reuse asks only the name through
`NameDialog` (title and button "Meal speichern" / "Training speichern", no sentence; the `save` item of `HeadMenu`)

**Never:** a copied name input

### The names a diary meal can get (its name picker, a new meal in the target picker)

`MealNameItems` (`components/MealNameItems.tsx`): items of a `DropdownMenuContent` in one order, the standard
names (each once), a separator, the own names of the settings (`customMealNames`), a separator, "Eigener Name"
(the `NameDialog` of `useOwnMealName`, same file: a typed name is kept for the pickers through `listMealName`,
a full list says so in a toast); `checked` the chosen name, `hide` names not offered, `first` a name before the
standard names when it is none of them (the automatic name), `adds` the plus before every name (each begins a
new meal). The name picker of a diary meal (`MealNameMenu`) and `HeaderMealPicker` take it, so both list the
same names in the same order (`test/meal-name-items-twin.test.tsx`)

**Never:** a list of meal names built in a page or a menu of its own, a submenu, a sentence that explains the
names

### Where a person is in a flow of steps (onboarding)

`Stepper` (`components/Stepper.tsx`)

### Stepping a period back and forth

`PeriodNav` (`components/RangeSwitch.tsx`: the period in the middle, 40 px arrows with 44 px areas; the arrow at the end is
`aria-disabled`, it keeps the focus)

**Never:** hand-placed arrow buttons

### A playback position (the time lapse)

`Scrubber` (`components/Scrubber.tsx`, the only slider; 44 px thumb area); the chosen day of an own SVG chart:
`ChartSlider` ([figures and charts](figures-and-charts.md))

**Never:** `ui/slider` directly, a slider for an amount
