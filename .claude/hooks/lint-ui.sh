#!/usr/bin/env bash
# PostToolUse hook (Edit, Write): lints the one .ts or .tsx file of the web app that was just written,
# so a break of the design system (see .claude/skills/design-system/SKILL.md) comes back at once
# (class strings and imports in .ts modules count too).
# Exit 2 hands stderr to Claude; every other file is skipped.
set -u
root="${CLAUDE_PROJECT_DIR:-$(cd "$(dirname "$0")/../.." && pwd)}"
file=$(jq -r '.tool_response.filePath // .tool_input.file_path // empty')
case "$file" in
  "$root"/apps/web/src/*.ts | "$root"/apps/web/src/*.tsx) ;;
  *) exit 0 ;;
esac
[ -f "$file" ] || exit 0
cd "$root" || exit 0
if ! out=$(pnpm exec eslint --no-warn-ignored "$file" 2>&1); then
  {
    echo "ESLint refuses ${file#"$root"/}. Fix it before going on (design system: load the skill design-system)."
    echo "$out"
  } >&2
  exit 2
fi
exit 0
