#!/usr/bin/env bash
# PreToolUse hook: runs pre-tool-guard.py, which has the rules. Without Python nothing could be checked, so everything is refused.
here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
command -v cygpath >/dev/null && here=$(cygpath -m "$here")
for python in python3 python; do # the one of Windows may be only a link to its store: see that it runs
  if "$python" -c 'import sys; sys.exit(sys.version_info < (3, 8))' >/dev/null 2>&1; then
    exec "$python" -I "$here/pre-tool-guard.py"
  fi
done
echo "Blocked: .claude/hooks/pre-tool-guard.sh found no Python to check the command with." >&2
exit 2
