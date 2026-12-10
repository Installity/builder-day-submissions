#!/usr/bin/env bash
# Close or reopen submissions using GitHub's temporary interaction limits.
# While locked, only repo collaborators can open issues or comment. Teams can
# still edit issues they already opened, and those edits get the
# `edited-after-deadline` label.
#
#   scripts/lock.sh owner/repo         # lock for 24 hours
#   scripts/lock.sh owner/repo off     # unlock
set -euo pipefail
REPO="${1:?usage: lock.sh owner/repo [off]}"

if [[ "${2:-}" == "off" ]]; then
  gh api -X DELETE "repos/$REPO/interaction-limits"
  echo "Unlocked: anyone can submit again."
else
  gh api -X PUT "repos/$REPO/interaction-limits" -f limit=collaborators_only -f expiry=one_day >/dev/null
  echo "Locked: only collaborators can open issues for the next 24 hours."
fi
