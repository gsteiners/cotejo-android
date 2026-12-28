#!/usr/bin/env bash
# Everything that must pass before a change is done: types, translations, build and tests. The CI runs it, and so does the hook that sees Claude stop.
# From a clean clone, in Ubuntu or in the Git Bash of Windows: bash scripts/check.sh
set -uo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.." || exit 1

failed=() skipped=()
tmp=$(mktemp -d) || exit 1
trap 'rm -rf "$tmp"' EXIT

finish() {
  echo
  echo "== Summary"
  for s in ${skipped[@]+"${skipped[@]}"}; do echo "skipped: $s"; done
  for f in ${failed[@]+"${failed[@]}"}; do echo "FAILED: $f"; done
  [ ${#failed[@]} -eq 0 ] || exit 1
  echo "All passed."
  exit 0
}

command -v bun >/dev/null || { failed+=("bun is not installed: https://bun.sh"); finish; }

if [ ! -d node_modules ]; then
  echo "== bun install"
  bun install --frozen-lockfile || { failed+=("bun install"); skipped+=("build and tests, without the dependencies"); finish; }
fi

echo "== bun run build"
bun run build || { failed+=("bun run build"); skipped+=("tests, as dist is not of this code"); finish; }

# The tests that run the code of Cotejo never reach what is the user's: an empty folder for the data, no vault, and addresses where nothing listens.
mkdir "$tmp/data"
export COTEJO_DATA_DIR="$tmp/data" COTEJO_OBSIDIAN_DIR="" COTEJO_ZOTERO_URL="http://127.0.0.1:9" COTEJO_KOOFR_URL="http://127.0.0.1:9" COTEJO_DEEPL_URL="http://127.0.0.1:9"
unset COTEJO_DB_PATH

if [ ! -d "${COTEJO_DIR:-../cotejo}/backend" ]; then
  skipped+=("test:pack, and what cards, icons and note-html compare with Cotejo: it is not beside this folder")
fi
skipped+=("firefox.test.ts, the real translator: it only runs when asked")

# Where Playwright leaves its Chromium, for a computer in the cloud that has no other.
if [ -z "${BROWSER:-}" ] && ! command -v google-chrome google-chrome-stable chromium chromium-browser >/dev/null; then
  for p in "${PLAYWRIGHT_BROWSERS_PATH:-$HOME/.cache/ms-playwright}"/chromium-*/chrome-linux*/chrome; do
    [ -x "$p" ] && export BROWSER="$p"
  done
fi

# With six browsers at once, some tests time out in Windows.
export AT_ONCE="${AT_ONCE:-4}"
echo "== bun run test"
if ! bun run test 2>&1 | tee "$tmp/tests.log"; then
  while IFS= read -r line; do failed+=("$line"); done < <(sed -n 's/\r$//; s/^Failed: //p' "$tmp/tests.log")
  while IFS= read -r line; do failed+=("  $line"); done < <(sed -n 's/\r$//; s/^(fail) //p' "$tmp/tests.log" | head -20)
  [ ${#failed[@]} -gt 0 ] || failed+=("bun run test")
fi
finish
