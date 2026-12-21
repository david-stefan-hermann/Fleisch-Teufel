---
name: design-system
description: The binding design system of the Fleisch-Teufel web app: which component to use for every input, row, card, dialog and message, where actions go, how buttons are worded. Use before writing or changing ANY user interface in apps/web (a page, a dialog, a form field, a list, a mockup, a plan for a feature with UI), and when reviewing UI changes.
---

# Fleisch-Teufel design system

Read the core [`docs/design-system.md`](../../../docs/design-system.md) **in full** before any UI work, then the
area files under [`docs/design-system/`](../../../docs/design-system/) that its routing table ("Area files") names for
your task. Reading every area file is only needed for a review of the whole system. The core is the binding document
for every agent and every human: the lookup table "task → component" (one line per task; the full entry with what
never to use instead is in the area file), the rules (words, placement of actions, no explanation texts, tap
targets, end line, chosen and focused, messages without a period) and how a new building block is proposed and added
(library, gallery `/design`, area file and lookup table, never inside a feature). Tokens and spacing, and what each
check enforces, are area files too. This skill holds nothing of its own beyond these notes for Claude Code:

- A PreToolUse hook (`.claude/hooks/ds-reminder.sh`) reminds of the design system before the first write to a page
  file in a session.
- A PostToolUse hook (`.claude/settings.json`, script `.claude/hooks/lint-ui.sh`) runs ESLint on every `.ts` and
  `.tsx` file under `apps/web/src` right after Edit or Write and hands the errors back. Fix them before the next
  step; never work around a rule, never add `eslint-disable`.
- The gallery and route checks run in Playwright:
  `pnpm --filter @ft/web e2e design-system design-keyboard focus-return routes` (both iPhone engines; WebKit needs `playwright install webkit`). Only run
  them when no other session is running E2E in the same tree.
