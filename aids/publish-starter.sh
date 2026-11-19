#!/usr/bin/env bash
#
# Publish react-express-starter-app/ to the student-facing GitHub template repo
# as a single clean commit (replaces that repo's history).
#
# Pushing cs2610 does NOT update the template repo; run this whenever the
# starter changes.
#
# One-time: on github.com, repo Settings -> General -> tick "Template repository".
#
# Usage: ./publish-starter.sh [--allow-dirty] [remote-url]

set -euo pipefail

ALLOW_DIRTY=0
if [[ "${1:-}" == "--allow-dirty" ]]; then
  ALLOW_DIRTY=1
  shift
fi
REMOTE="${1:-git@github.com:farrelledwards/cs2610-starter-app.git}"

SRC="$(cd "$(dirname "$0")" && pwd)/react-express-starter-app"

# Refuse to publish uncommitted work, so the commit message's sha is accurate.
if [[ -n "$(git -C "$SRC" status --porcelain -- .)" ]]; then
  if [[ $ALLOW_DIRTY -eq 0 ]]; then
    echo "Error: the starter has uncommitted changes in cs2610:" >&2
    git -C "$SRC" status --short -- . >&2
    echo "Commit them first, or re-run with --allow-dirty." >&2
    exit 1
  fi
  DIRTY_NOTE=" + uncommitted changes"
else
  DIRTY_NOTE=""
fi
SHA="$(git -C "$SRC" rev-parse --short HEAD)"

WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

rsync -a \
  --exclude .git \
  --exclude node_modules \
  --exclude .env \
  --exclude client/dist \
  --exclude .DS_Store \
  "$SRC/" "$WORK/"

cd "$WORK"
git init -q -b main
git add -A
git commit -q -m "CS2610 starter app (from cs2610@$SHA$DIRTY_NOTE)"

echo "Files to publish:"
git ls-files | sed 's/^/  /'
echo
read -rp "Force-push this as the only commit on $REMOTE main? [y/N]: " OK
if [[ ! "$OK" =~ ^[Yy]$ ]]; then
  echo "Aborted; nothing pushed."
  exit 1
fi

git push --force "$REMOTE" main
echo
echo "Published $(git rev-parse --short HEAD) to $REMOTE"
