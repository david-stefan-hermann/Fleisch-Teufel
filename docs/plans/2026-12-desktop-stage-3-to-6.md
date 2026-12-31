# Desktop variant, stages 3 to 6: everything else

Ordered by the owner on 2026-12-31: build the remaining stages without asking, the owner only does the final
acceptance. The rules of [stage 1](2026-12-desktop-stage-1.md) and [stage 2](2026-12-desktop-stage-2.md) hold: one set
of write functions, nothing changes on a phone, everything the mockup fakes is real. Nothing is merged or deployed before
the acceptance.

`MOCK` is the source folder of the mockup (`quelle-fassung-8`), outside this repository. Page numbers are those of the
mockup.

| Stage | Branch           | Pages                                                                     |
| ----- | ---------------- | ------------------------------------------------------------------------- |
| 3     | `ds/wide-stage3` | 3 week plan, 14 shopping lists                                            |
| 4     | `ds/wide-stage4` | 5 nutrients, 7 expenditure and goals, 8 training                          |
| 5     | `ds/wide-stage5` | 12 meals, 13 foods                                                        |
| 6     | `ds/wide-stage6` | 9 glucose, 10 photo comparison and time lapse, 16 all photos, 15 settings |

## Addresses

Two kinds, both in `app/desktopPlace.ts` and `app/router.tsx`:

- **The same address as on the phone** (`swapped`, `SWAPPED_PATHS`): `/` diary, `/goals`, `/trainings`, `/meals`,
  `/custom-foods`, `/shopping` and `/shopping/$listId`, `/progress/photos`, `/more`. Every link of the app keeps working;
  in a window over a desktop page (`PhoneWindow`) the address shows the phone's page, which is how a desktop page opens the
  phone's editor.
- **An address of its own** (`onDesktop`, `PHONE_TWIN`): `/plan` (phone: `/`), `/nutrients` (phone: `/reports`),
  `/glucose` (phone: `/settings/glucose`).

A page that shows the period (`PeriodControls`) also stands in `DESKTOP_PATHS` of `components/desktop/trail.ts`.

## New data

Allowed by the owner's order; every new column is nullable, every migration only adds.

- **`planEntries`** (stage 3): a synced table, one record per planned thing: day, slot, name of an own meal of the day,
  saved meal or own ingredients or a note, portions, order, when it was logged. The rules are in `docs/sync.md`.
- **Glucose history** (stage 6): the server keeps the readings it receives for good instead of 24 hours. Only shown,
  never a dose.

## Decisions the owner can overturn

- The phone does not show the plan: what is planned appears as a suggestion in the desktop's diary only.
- Reference values for vitamins and minerals are shown only where the source is an official table (DGE, EFSA) that was
  read for it; the others show the amount without a target.
