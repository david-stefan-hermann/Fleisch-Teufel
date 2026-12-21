# Fleisch-Teufel: notes for Claude Code

@AGENTS.md

Everything binding for this repository is in `AGENTS.md` (imported above) and the documents it links. This file adds
only what is specific to Claude Code.

## Skills to load

- `design-system` before writing, changing or reviewing any UI in `apps/web` (page, dialog, field, list, mockup, plan
  with UI). It points to `docs/design-system.md` (the core), which you read in full, and to the area files under
  `docs/design-system/` that its routing table names for your task.
- `offline-sync` before touching synced schemas, `apps/web/src/db`, `apps/web/src/sync`, `apps/web/src/sw.ts`,
  `apps/api/src/sync` or `apps/api/src/db/schema.ts`. It points to `docs/sync.md` and `docs/data-layer.md`.
- `claude-api` before changing `apps/api/src/ai` or `apps/api/src/assistant`.

## Hooks (`.claude/settings.json`)

- PreToolUse on Edit and Write: `.claude/hooks/ds-reminder.sh` hands a reminder of the design system as context
  before the first write to a page file (`apps/web/src/features/**`, `apps/web/src/app/**`) in a session. It never
  blocks.
- PostToolUse on Edit and Write: `.claude/hooks/lint-ui.sh` runs ESLint on the `.ts` or `.tsx` file under
  `apps/web/src` that was just written and hands the errors back. Fix them before the next step; never work around a
  rule.

## Commits

End commit messages with the attribution trailer the session gives (for example
`Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`).
