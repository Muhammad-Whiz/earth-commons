#!/usr/bin/env bash
# One-shot GitHub push for Earth Commons.
# The token is passed per-invocation and NEVER lands in .git/config
# (same pattern used for the caught-on-camera repo).
#
# Usage:
#   GH_PAT=github_pat_xxx bash scripts/gh-push.sh [branch]
#
# Token requirements (fine-grained PAT):
#   - Repository access: Muhammad-Whiz/earth-commons
#   - Permissions: Contents -> Read and write
#
set -euo pipefail

BRANCH="${1:-main}"

if [ -z "${GH_PAT:-}" ]; then
  echo "ERROR: set the GH_PAT env var first, e.g."
  echo "  GH_PAT=github_pat_xxx bash scripts/gh-push.sh"
  exit 1
fi

cd "$(dirname "$0")/.."

echo "pushing ${BRANCH} to Muhammad-Whiz/earth-commons (one-shot URL, token not stored)..."
git push "https://Muhammad-Whiz:${GH_PAT}@github.com/Muhammad-Whiz/earth-commons.git" "${BRANCH}:${BRANCH}"
echo "push complete: ${BRANCH}"
