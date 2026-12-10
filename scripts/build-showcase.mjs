#!/usr/bin/env node
// Builds the static showcase site from submission issues.
//
//   In Actions:  node scripts/build-showcase.mjs            (reads issues via the API)
//   Locally:     node scripts/build-showcase.mjs --fixture test/fixture-issues.json
//
// Options: --out <dir> (default showcase/dist)
// Env:     GITHUB_REPOSITORY, GITHUB_TOKEN, SUBMISSION_DEADLINE (ISO 8601),
//          SHOW_AWARDS ("true" to show winner/runner-up/finalist badges),
//          EVENT_DATE (display text, default "13 Jan 2027")

import { mkdir, readFile, writeFile, copyFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseSubmission, CHALLENGES } from './lib/parse.mjs';
import { paginate, repo } from './lib/github.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = Object.fromEntries(
  process.argv.slice(2).reduce((acc, a, i, all) => (a.startsWith('--') ? [...acc, [a.slice(2), all[i + 1]]] : acc), []),
);
const OUT = args.out || join(ROOT, 'showcase', 'dist');
const REPO = process.env.GITHUB_REPOSITORY || 'your-org/builder-day-submissions';
const SHOW_AWARDS = process.env.SHOW_AWARDS === 'true';
const EVENT_DATE = process.env.EVENT_DATE || '13 Jan 2027';
const DEADLINE = parseDeadline(process.env.SUBMISSION_DEADLINE);

function parseDeadline(v) {
  if (!v) return null;
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) {
    console.warn(`Ignoring SUBMISSION_DEADLINE="${v}": not a valid date.`);
    return null;
  }
  return d;
}

const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

async function loadIssues() {
  if (args.fixture) return JSON.parse(await readFile(args.fixture, 'utf8'));
  return paginate(`/repos/${repo()}/issues?state=open&labels=submission`);
}

const AWARD_ORDER = { winner: 0, 'runner-up': 1, finalist: 2 };
const AWARD_TEXT = { winner: 'Winner', 'runner-up': 'Runner-up', finalist: 'Finalist' };

function select(issues) {
  return issues
    .filter((i) => !i.pull_request && i.state !== 'closed')
    .map(parseSubmission)
    .filter((s) => s && s.showcaseConsent && !s.labels.includes('hidden') && s.project)
    .map((s) => ({ ...s, award: SHOW_AWARDS ? s.award : null }))
    .sort((a, b) => {
      const aw = (AWARD_ORDER[a.award] ?? 9) - (AWARD_ORDER[b.award] ?? 9);
      return aw || a.number - b.number;
    });
}

function link(href, text, cls = '') {
  return href ? `<a class="${cls}" href="${esc(href)}" target="_blank" rel="noopener noreferrer">${esc(text)}</a>` : '';
}

function card(s) {
  const members = s.members
    .map((m) =>
      m.handle
        ? `<a class="member" href="https://github.com/${esc(m.handle)}" target="_blank" rel="noopener noreferrer" title="@${esc(m.handle)}"><img src="https://github.com/${esc(m.handle)}.png?size=48" alt="" width="24" height="24" loading="lazy">@${esc(m.handle)}</a>`
        : `<span class="member">${esc(m.name)}</span>`,
    )
    .join('');
  const links = [
    link(s.links.repo, 'Code ↗'),
    link(s.links.demo, 'Live demo ↗'),
    link(s.links.video, 'Video ↗'),
    link(s.links.slides, 'Slides ↗'),
  ].join('');
  const more = [
    s.description && `<h4>What we built</h4><p>${esc(s.description)}</p>`,
    s.hoplite && `<h4>How we used Hoplite and AI tools</h4><p>${esc(s.hoplite)}</p>`,
  ]
    .filter(Boolean)
    .join('');

  return `
  <article class="card${s.award ? ` award-${s.award}` : ''}" data-challenge="${esc(s.challenge?.id || '')}">
    <header class="card-top">
      <span class="chip">${s.challenge ? `${esc(s.challenge.id)} · ${esc(s.challenge.name)}` : 'Open'}</span>
      ${s.award ? `<span class="badge">${AWARD_TEXT[s.award]}</span>` : `<a class="num" href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">#${s.number}</a>`}
    </header>
    <h3>${esc(s.project)}</h3>
    <p class="team">by ${esc(s.team)}</p>
    ${s.pitch ? `<p class="pitch">${esc(s.pitch)}</p>` : ''}
    ${members ? `<div class="members">${members}</div>` : ''}
    ${links ? `<nav class="links">${links}</nav>` : ''}
    ${more ? `<details><summary>Read more</summary>${more}</details>` : ''}
  </article>`;
}

function page(subs) {
  const submitUrl = `https://github.com/${REPO}/issues/new?template=submission.yml`;
  const counts = Object.fromEntries(Object.keys(CHALLENGES).map((id) => [id, subs.filter((s) => s.challenge?.id === id).length]));
  const deadlineText = DEADLINE
    ? new Intl.DateTimeFormat('en-IE', { timeZone: 'Europe/Dublin', weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(DEADLINE)
    : null;
  const tabs = [
    `<button class="tab" aria-pressed="true" data-filter="">All <span>${subs.length}</span></button>`,
    ...Object.values(CHALLENGES).map(
      (c) => `<button class="tab" aria-pressed="false" data-filter="${c.id}">${c.id} ${esc(c.name)} <span>${counts[c.id]}</span></button>`,
    ),
  ].join('');

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Showcase — Hoplite @ UL Builder Day</title>
<meta name="description" content="Projects built at Hoplite @ UL Builder Day.">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Funnel+Display:wght@500;700&family=Funnel+Sans:wght@400;500;600&display=swap" rel="stylesheet">
<link rel="stylesheet" href="style.css">
</head>
<body>
<div class="bar">
  <span>UL Builder Day</span>
  <span><strong>Hoplite</strong>&nbsp;&nbsp;Showcase</span>
</div>

<main>
  <section class="hero">
    <div>
      <p class="eyebrow">Hoplite @ UL Builder Day · ${esc(EVENT_DATE)}</p>
      <h1>Showcase.<br><span>What got built.</span></h1>
      <p class="lede">Every project submitted on the day, in submission order. Pick a challenge to filter.</p>
      <div class="cta" id="cta" ${DEADLINE ? `data-deadline="${DEADLINE.toISOString()}"` : ''}>
        <a class="button" href="${esc(submitUrl)}" target="_blank" rel="noopener noreferrer">Submit your project →</a>
        <span class="muted" id="deadline">${deadlineText ? `Deadline ${esc(deadlineText)}` : 'One submission per team'}</span>
      </div>
    </div>
    <aside class="stat">
      <p class="eyebrow light">Submissions</p>
      <p class="big" id="count">${subs.length}</p>
      <p class="small">${Object.values(CHALLENGES).map((c) => `${c.id}: ${counts[c.id]}`).join(' · ')}</p>
    </aside>
  </section>

  <div class="tabs" role="toolbar" aria-label="Filter by challenge">${tabs}</div>

  ${
    subs.length
      ? `<section class="grid" id="grid">${subs.map(card).join('')}</section>`
      : `<section class="empty"><h2>Nothing submitted yet.</h2><p>Be the first team on the board.</p><a class="button" href="${esc(submitUrl)}" target="_blank" rel="noopener noreferrer">Submit your project →</a></section>`
  }
  <p class="empty filtered" id="none" hidden>No submissions for this challenge yet.</p>
</main>

<footer>
  <span>Powered with Hoplite · Built by UL students</span>
  <span><a href="https://hubertkozlowski.com/hoplitehackathon">Participant guide</a> · <a href="https://github.com/${esc(REPO)}">Submissions repo</a> · Updated ${esc(new Date().toISOString().slice(0, 16).replace('T', ' '))} UTC</span>
</footer>

<script src="app.js" defer></script>
</body>
</html>
`;
}

const issues = await loadIssues();
const subs = select(issues);
await mkdir(OUT, { recursive: true });
await writeFile(join(OUT, 'index.html'), page(subs));
await writeFile(
  join(OUT, 'submissions.json'),
  JSON.stringify(
    subs.map(({ rawLinks, labels, showcaseConsent, state, ...pub }) => pub),
    null,
    2,
  ),
);
for (const f of ['style.css', 'app.js']) await copyFile(join(ROOT, 'showcase', f), join(OUT, f));
await writeFile(join(OUT, '.nojekyll'), '');
console.log(`Built showcase with ${subs.length} of ${issues.length} issues → ${OUT}`);
