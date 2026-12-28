#!/usr/bin/env bash
# When Claude is about to stop: in the cloud, `scripts/check.sh` has to pass. In the user's computer it would take minutes at each answer, so only
# the types and the translations are checked, and only if the program changed. After three failures it lets go, and says so.
set -uo pipefail
input=$(cat)
cd "${CLAUDE_PROJECT_DIR:-$(dirname "${BASH_SOURCE[0]}")/../..}" || exit 0

session=$(sed -n 's/.*"session_id"[[:space:]]*:[[:space:]]*"\([A-Za-z0-9_-]*\)".*/\1/p' <<<"$input" | head -1)
count="${TMPDIR:-/tmp}/cotejo-android-check-${session:-none}"
# The first stop after the user writes counts from the beginning: only tries in a row matter.
grep -qE '"stop_hook_active"[[:space:]]*:[[:space:]]*false' <<<"$input" && rm -f "$count"

# Neither touches dist.
quick() {
  local bad=0
  echo "== bunx tsc --noEmit"
  bunx tsc --noEmit || bad=1
  echo "== bun run lang"
  bun run lang || bad=1
  return $bad
}

if [ "${CLAUDE_CODE_REMOTE:-}" = true ]; then
  what="scripts/check.sh"
  check=(bash scripts/check.sh)
else
  # A file that was renamed is in the line with both names.
  changed=$(git status --porcelain -uall | grep -E '^.. ("?|.* -> "?)(src/|scripts/|(index\.html|tsconfig\.json)("?$| -> ))')
  [ -n "$changed" ] || { rm -f "$count"; exit 0; }
  what="The quick check (bunx tsc --noEmit, bun run lang)"
  check=(quick)
fi

log=$(mktemp)
trap 'rm -f "$log"' EXIT
if "${check[@]}" >"$log" 2>&1; then rm -f "$count"; exit 0; fi

tries=$(cat "$count" 2>/dev/null)
[[ "$tries" =~ ^[0-9]+$ ]] || tries=0
if [ "$tries" -ge 3 ]; then
  rm -f "$count"
  echo "{\"systemMessage\": \"$what is still failing after three tries\"}"
  exit 0
fi
echo $((tries + 1)) >"$count"
{ echo "$what failed (try $((tries + 1)) of 3). The end of its log:"; tail -n 40 "$log"; } >&2
echo "Checks failed"
exit 2
