#!/usr/bin/env node
// Runs on every opened, edited or reopened submission issue:
//  - adds the `submission` label and the right `challenge-0X` label
//  - adds `late` / `edited-after-deadline` when SUBMISSION_DEADLINE has passed
//  - adds `possible-duplicate` when another open submission has the same team name
//  - posts one status comment for the team, which it keeps updated
//
// In Actions: node scripts/intake.mjs   (reads GITHUB_EVENT_PATH)
// Dry run:    node scripts/intake.mjs --dry-run --event test/event.json --issues test/fixture-issues.json [--now ISO]

import { readFile } from 'node:fs/promises';
import { parseSubmission, problems, CHALLENGES } from './lib/parse.mjs';
import { gh, paginate, repo } from './lib/github.mjs';

const argv = process.argv.slice(2);
const opt = (name) => (argv.includes(`--${name}`) ? argv[argv.indexOf(`--${name}`) + 1] : undefined);
const DRY = argv.includes('--dry-run');
const MARKER = '<!-- builder-day-intake -->';

const event = JSON.parse(await readFile(opt('event') || process.env.GITHUB_EVENT_PATH, 'utf8'));
const now = opt('now') ? new Date(opt('now')) : new Date();
const deadline = process.env.SUBMISSION_DEADLINE ? new Date(process.env.SUBMISSION_DEADLINE) : null;
if (deadline && Number.isNaN(deadline.getTime())) throw new Error(`SUBMISSION_DEADLINE is not a valid date: ${process.env.SUBMISSION_DEADLINE}`);

const issue = event.issue;
if (!issue || issue.pull_request) process.exit(0);
const sub = parseSubmission(issue);
if (!sub) {
  console.log(`#${issue.number} is not a submission form; skipping.`);
  process.exit(0);
}

const current = new Set(sub.labels);
const add = new Set();
const remove = new Set();

add.add('submission');
for (const c of Object.values(CHALLENGES)) {
  if (sub.challenge?.label === c.label) add.add(c.label);
  else if (current.has(c.label)) remove.add(c.label);
}

const pastDeadline = deadline && now > deadline;
if (event.action === 'opened' && deadline && new Date(issue.created_at) > deadline) add.add('late');
if (event.action === 'edited' && event.changes?.body && pastDeadline) add.add('edited-after-deadline');

// Duplicate team names among open submissions.
const norm = (s) => s.toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '');
const allIssues = DRY
  ? JSON.parse(await readFile(opt('issues'), 'utf8'))
  : await paginate(`/repos/${repo()}/issues?state=open&labels=submission`);
const dupes = allIssues
  .filter((i) => i.number !== issue.number && i.state !== 'closed' && !i.pull_request)
  .map(parseSubmission)
  .filter((s) => s && norm(s.team) && norm(s.team) === norm(sub.team))
  .map((s) => s.number);
if (dupes.length) add.add('possible-duplicate');
else if (current.has('possible-duplicate')) remove.add('possible-duplicate');

for (const l of current) add.delete(l);

// Status comment
const md = (s) => String(s ?? '').replace(/[\\`*_[\]<>|#]/g, (c) => `\\${c}`).replace(/\s+/g, ' ').trim();
const fmt = (d) =>
  new Intl.DateTimeFormat('en-IE', { timeZone: 'Europe/Dublin', weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZoneName: 'short' }).format(d);
const u = (url) => url.replace(/\(/g, '%28').replace(/\)/g, '%29');
const members = sub.members.map((m) => (m.handle ? `[${m.handle}](https://github.com/${m.handle})` : md(m.name))).join(', ') || '—';
const issues = problems(sub);

const lines = [
  MARKER,
  `**Thanks, ${md(sub.team)}. Your submission is in.**`,
  '',
  '| | |',
  '|---|---|',
  `| Project | ${md(sub.project) || '—'} |`,
  `| Challenge | ${sub.challenge ? `${sub.challenge.id} · ${sub.challenge.name}` : '—'} |`,
  `| Team | ${members} |`,
  `| Code | ${sub.links.repo ? `[link](${u(sub.links.repo)})` : '—'} |`,
  `| Demo / video | ${[sub.links.demo && `[demo](${u(sub.links.demo)})`, sub.links.video && `[video](${u(sub.links.video)})`].filter(Boolean).join(' · ') || '—'} |`,
  '',
];
if (issues.length) lines.push('**Please fix by editing this issue:**', ...issues.map((p) => `- ${p}`), '');
if (dupes.length)
  lines.push(
    `**Possible duplicate:** ${dupes.map((n) => `#${n}`).join(', ')} uses the same team name. If this replaces it, close the older issue so we only judge one.`,
    '',
  );
if (add.has('late') || current.has('late')) lines.push('⚠️ This was submitted after the deadline. The judges will see that.', '');
if (deadline && !pastDeadline) lines.push(`You can edit this issue until **${fmt(deadline)}**. This comment updates when you do.`);
else if (deadline) lines.push(`Submissions closed at ${fmt(deadline)}. Edits made after that are flagged to the judges.`);
else lines.push('You can edit this issue until the deadline. This comment updates when you do.');
const body = lines.join('\n');

if (DRY) {
  console.log(JSON.stringify({ issue: issue.number, addLabels: [...add], removeLabels: [...remove] }, null, 2));
  console.log('--- comment ---\n' + body);
  process.exit(0);
}

const base = `/repos/${repo()}/issues/${issue.number}`;
if (add.size) await gh('POST', `${base}/labels`, { labels: [...add] });
for (const l of remove) await gh('DELETE', `${base}/labels/${encodeURIComponent(l)}`).catch((e) => console.warn(e.message));

const comments = await paginate(`${base}/comments`);
const mine = comments.find((c) => c.user?.type === 'Bot' && c.body?.startsWith(MARKER));
if (!mine) await gh('POST', `${base}/comments`, { body });
else if (mine.body !== body) await gh('PATCH', `/repos/${repo()}/issues/comments/${mine.id}`, { body });

console.log(`#${issue.number}: +[${[...add]}] -[${[...remove]}] comment ${mine ? 'updated' : 'posted'}`);
