## What and why

<!-- One or two sentences. -->

## Checklist

- [ ] Checked that an existing building block fits (lookup table "Task → component" in `docs/design-system.md` and its area files); no control, row, card or dialog is built inside `features/` or `app/`.
- [ ] A new building block (only if none fits) is in `apps/web/src/components`, in the gallery `/design` (`apps/web/src/features/design/DesignPage.tsx`) and in the lookup table.
- [ ] `pnpm lint`, `pnpm typecheck` and `pnpm test` pass.
