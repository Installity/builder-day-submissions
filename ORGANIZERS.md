# Organiser runbook

## What's in here

| Path | What it does |
|---|---|
| `.github/ISSUE_TEMPLATE/submission.yml` | The submission form (a GitHub issue form) |
| `.github/ISSUE_TEMPLATE/config.yml` | Disables blank issues and links to the guide and Luma |
| `.github/workflows/submissions.yml` | On every issue change: runs intake, then rebuilds and deploys the showcase |
| `scripts/intake.mjs` | Labels by challenge, flags `late` / `edited-after-deadline` / `possible-duplicate`, keeps a status comment updated |
| `scripts/build-showcase.mjs` | Turns open `submission` issues into `showcase/dist` (HTML and `submissions.json`) |
| `showcase/style.css`, `showcase/app.js` | Page styling (matches the participant guide), challenge filter, countdown, `?live` mode |
| `scripts/setup-repo.sh` | One-time setup: labels, variables, Pages |
| `scripts/lock.sh` | Close or reopen submissions at the deadline |

No dependencies: Node 22 and the GitHub CLI are all it needs.

## Setup (once, about 5 minutes)

1. Create a **public** repo (for example under a `ul-builder-day` org) and push this folder to `main`.
2. Run:
   ```bash
   scripts/setup-repo.sh OWNER/REPO "2027-01-13T19:30:00Z"
   ```
   This creates the labels, sets the repo variables and turns on GitHub Pages (deployed from Actions).
3. In the repo's **About** box (the gear icon on the repo page), set the website to the Pages URL the script printed.
4. **Rehearse:** open a test submission, check that the bot comment and labels appear and the showcase updates within about a minute, then close the issue.

### Repo variables (Settings → Secrets and variables → Actions → Variables)

| Variable | Example | Effect |
|---|---|---|
| `SUBMISSION_DEADLINE` | `2027-01-13T19:30:00Z` | Countdown on the page, the `late` and `edited-after-deadline` labels, and the text of the bot comment |
| `SHOW_AWARDS` | `false` → `true` | Shows the winner, runner-up and finalist badges and sorts them first. Leave it `false` while judging. |
| `EVENT_DATE` | `13 Jan 2027` | Display text in the page header |

After you change a variable, go to **Actions → Submissions → Run workflow** to rebuild the page.

## On the day

| When | Do |
|---|---|
| Kickoff | Put a QR code for `https://github.com/OWNER/REPO/issues/new?template=submission.yml` on the slides. Make one with `npx qrcode -o qr.png "<url>"` or any QR generator. Tell teams to submit early and keep editing. |
| During | Put the showcase on a screen with `?live`. It reloads every minute and shows the submission count. |
| Deadline | `scripts/lock.sh OWNER/REPO`. New issues are blocked for 24 hours, and edits to existing issues get the `edited-after-deadline` label. |
| Demos | Go through the [open submissions](../../issues?q=is%3Aopen+label%3Asubmission+sort%3Acreated-asc) oldest first. Filter by challenge with the `challenge-0X` labels. |
| Judging | Discuss in issue comments or in a private judges' doc. Add `finalist`, `runner-up` and `winner` labels; `winner` together with `challenge-0X` marks a challenge winner. The badges stay hidden while `SHOW_AWARDS` is `false`. |
| Announce | Set `SHOW_AWARDS=true`, then run the workflow. |
| After | Export the GitHub handles for Hoplite credits: `gh issue list -R OWNER/REPO -l submission -s all --json number,body -L 500 > submissions.json`. The showcase also publishes `submissions.json`. |

## Fixes during the event

- **Duplicate submission:** close the older issue. Closed issues drop off the showcase.
- **Keep a project off the public page:** add the `hidden` label.
- **A team can't use GitHub:** submit for them from the backup form below, or open the issue yourself and list their handles.
- **Showcase didn't update:** check the Actions tab, then **Run workflow** by hand. The page is static, so a failed run leaves the last good version up.

## Backup form (in case GitHub is down)

Copy these questions into a Tally or Google Form ahead of time and keep the link in your notes:
team name · project name · challenge (01/02/03) · members' GitHub handles · one-line pitch · what you built · repo URL · live demo URL · demo video URL · slides URL · how you used Hoplite and AI tools · two required tick boxes (repo is public or shared with the judges; OK to feature on the showcase).

## Test locally

```bash
node scripts/build-showcase.mjs --fixture test/fixture-issues.json --out /tmp/showcase && open /tmp/showcase/index.html
node scripts/intake.mjs --dry-run --event test/event-opened.json --issues test/fixture-issues.json
```
