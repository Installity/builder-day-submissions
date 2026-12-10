#!/usr/bin/env bash
# One-time setup for the submissions repo. Needs the GitHub CLI, logged in as a repo admin.
#
#   scripts/setup-repo.sh owner/repo "2027-01-13T19:30:00Z"
#
# The deadline is ISO 8601. Ireland is on UTC in January, so 19:30 Irish time is 19:30Z.
set -euo pipefail

REPO="${1:?usage: setup-repo.sh owner/repo DEADLINE_ISO}"
DEADLINE="${2:?usage: setup-repo.sh owner/repo DEADLINE_ISO}"

label() { gh label create "$1" --repo "$REPO" --color "$2" --description "$3" --force >/dev/null && echo "  label: $1"; }

echo "Labels"
label submission            ff3616 "Project submission"
label challenge-01          121212 "01 — Free-tier abuse"
label challenge-02          383838 "02 — Agent observability"
label challenge-03          5b5b5b "03 — Autonomous red teaming"
label late                  d93f0b "Submitted after the deadline"
label edited-after-deadline fbca04 "Body edited after the deadline"
label possible-duplicate    c5def5 "Same team name as another open submission"
label hidden                eaeaea "Keep off the public showcase"
label finalist              bfd4f2 "Judges: finalist"
label runner-up             d4c5f9 "Judges: runner-up"
label winner                0e8a16 "Judges: winner"

echo "Variables"
gh variable set SUBMISSION_DEADLINE --repo "$REPO" --body "$DEADLINE"
gh variable set SHOW_AWARDS --repo "$REPO" --body "false"
gh variable set EVENT_DATE --repo "$REPO" --body "13 Jan 2027"

echo "GitHub Pages (deploy from Actions)"
gh api -X POST "repos/$REPO/pages" -f build_type=workflow >/dev/null 2>&1 \
  || gh api -X PUT "repos/$REPO/pages" -f build_type=workflow >/dev/null
echo "  ok"

echo "First showcase build"
gh workflow run submissions.yml --repo "$REPO"

echo
echo "Done. Submit link:  https://github.com/$REPO/issues/new?template=submission.yml"
echo "Showcase:           $(gh api "repos/$REPO/pages" --jq .html_url)"
