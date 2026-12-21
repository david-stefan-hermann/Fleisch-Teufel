#!/usr/bin/env bash
# PreToolUse hook (Edit, Write): before the first write to a page file (apps/web/src/features/**,
# apps/web/src/app/**) in a session, hands Claude a reminder of the design system as additional context.
# Never blocks. Once per session (marker file under /tmp keyed by session_id); every other file is skipped.
set -u
root="${CLAUDE_PROJECT_DIR:-$(cd "$(dirname "$0")/../.." && pwd)}"
input=$(cat)
file=$(jq -r '.tool_input.file_path // empty' <<<"$input")
session=$(jq -r '.session_id // "none"' <<<"$input" | tr -cd 'A-Za-z0-9_-')
case "$file" in
  "$root"/apps/web/src/features/* | "$root"/apps/web/src/app/*) ;;
  *) exit 0 ;;
esac
marker="/tmp/fleisch-teufel-ds-reminder-${session:-none}"
[ -e "$marker" ] && exit 0
: >"$marker" 2>/dev/null || true
jq -n '{hookSpecificOutput: {hookEventName: "PreToolUse", additionalContext:
  "Design system (binding): before writing UI here, read docs/design-system.md in full (the core: rules, table \"Task → component\", routing table \"Area files\"), then the area files under docs/design-system/ it names for this task, and use an existing building block from apps/web/src/components. If none fits, do not build it in the feature: propose the component to the owner, add it to the library, the gallery /design (features/design/DesignPage.tsx), its area file and the table first, then use it. ESLint (eslint.config.js) refuses hand-built controls, rows, cards, layers and free values in features/ and app/; eslint-disable has no effect there."}}'
