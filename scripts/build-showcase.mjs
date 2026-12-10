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

function link(href, text, cls = '', icon = '') {
  return href ? `<a class="${cls}" href="${esc(href)}" target="_blank" rel="noopener noreferrer">${icon}${esc(text)}</a>` : '';
}

const ICONS = {
  code: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M5.5 4 1.5 8l4 4M10.5 4l4 4-4 4"/></svg>',
  demo: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M9 2h5v5M14 2 7 9M12 10v4H2V4h4"/></svg>',
  video: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 2.5v11l9-5.5z"/></svg>',
  slides: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M1.5 2.5h13v9h-13zM8 11.5v3M5 14.5h6"/></svg>',
};

function card(s) {
  const members = s.members
    .map((m) =>
      m.handle
        ? `<a class="member" href="https://github.com/${esc(m.handle)}" target="_blank" rel="noopener noreferrer" title="@${esc(m.handle)}"><img src="https://github.com/${esc(m.handle)}.png?size=48" alt="" width="22" height="22" loading="lazy">@${esc(m.handle)}</a>`
        : `<span class="member"><i aria-hidden="true">${esc([...m.name.trim()][0] || '?')}</i>${esc(m.name)}</span>`,
    )
    .join('');
  const links = [
    link(s.links.repo, 'Code', 'link', ICONS.code),
    link(s.links.demo, 'Live demo', 'link', ICONS.demo),
    link(s.links.video, 'Video', 'link', ICONS.video),
    link(s.links.slides, 'Slides', 'link', ICONS.slides),
  ].join('');
  const more = [
    s.description && `<h4>What we built</h4><p>${esc(s.description)}</p>`,
    s.hoplite && `<h4>How we used Hoplite and AI tools</h4><p>${esc(s.hoplite)}</p>`,
  ]
    .filter(Boolean)
    .join('');
  const cid = s.challenge?.id || '';

  return `
  <article class="card${s.award ? ` award award-${s.award}` : ''}" data-challenge="${esc(cid)}">
    <header class="card-top">
      <span class="chip chip-${esc(cid || 'open')}"><b>${esc(cid || '··')}</b>${s.challenge ? esc(s.challenge.name) : 'Open'}</span>
      ${s.award ? `<span class="badge"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 1.5l2 4.2 4.5.6-3.3 3.1.8 4.5L8 11.7l-4 2.2.8-4.5L1.5 6.3 6 5.7z"/></svg>${AWARD_TEXT[s.award]}</span>` : ''}
      <a class="num" href="${esc(s.url)}" target="_blank" rel="noopener noreferrer" title="Submission #${s.number} on GitHub">#${String(s.number).padStart(2, '0')}</a>
    </header>
    <h3>${esc(s.project)}</h3>
    <p class="team">by <strong>${esc(s.team)}</strong></p>
    ${s.pitch ? `<p class="pitch">${esc(s.pitch)}</p>` : ''}
    ${members ? `<div class="members">${members}</div>` : ''}
    ${more ? `<details><summary>Read more</summary><div class="more">${more}</div></details>` : ''}
    ${links ? `<nav class="links" aria-label="${esc(s.project)} links">${links}</nav>` : ''}
  </article>`;
}

function page(subs) {
  const submitUrl = `https://github.com/${REPO}/issues/new?template=submission.yml`;
  const repoUrl = `https://github.com/${REPO}`;
  const guideUrl = 'https://hubertkozlowski.com/hoplitehackathon';
  const counts = Object.fromEntries(Object.keys(CHALLENGES).map((id) => [id, subs.filter((s) => s.challenge?.id === id).length]));
  const builders = new Set(subs.flatMap((s) => s.members.map((m) => (m.handle || m.name).toLowerCase()))).size;
  const deadlineText = DEADLINE
    ? new Intl.DateTimeFormat('en-IE', { timeZone: 'Europe/Dublin', weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(DEADLINE)
    : null;
  const ext = 'target="_blank" rel="noopener noreferrer"';
  const tabs = [
    `<button class="tab" aria-pressed="true" data-filter=""><span class="tab-id">All</span><span class="tab-name">Every project</span><span class="tab-count">${subs.length}</span></button>`,
    ...Object.values(CHALLENGES).map(
      (c) =>
        `<button class="tab" aria-pressed="false" data-filter="${c.id}"><span class="tab-id">${c.id}</span><span class="tab-name">${esc(c.name)}</span><span class="tab-count">${counts[c.id]}</span></button>`,
    ),
  ].join('');
  const placeholders = Array.from({ length: 3 }, (_, i) => `<div class="ghost" aria-hidden="true"><span>${String(i + 1).padStart(2, '0')}</span></div>`).join('');
  const favicon = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" fill="#121212"/><rect x="7" y="7" width="18" height="18" fill="#ff3616"/></svg>')}`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Showcase · Hoplite @ UL Builder Day</title>
<meta name="description" content="Every project built at Hoplite @ UL Builder Day, ${esc(EVENT_DATE)}.">
<meta property="og:title" content="Showcase · Hoplite @ UL Builder Day">
<meta property="og:description" content="${subs.length} project${subs.length === 1 ? '' : 's'} built in a day across three challenges.">
<meta property="og:type" content="website">
<meta name="theme-color" content="#121212">
<link rel="icon" href="${favicon}">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Funnel+Display:wght@500;700;800&family=Funnel+Sans:wght@400;500;600&display=swap" rel="stylesheet">
<link rel="stylesheet" href="style.css">
</head>
<body>
<a class="skip" href="#projects">Skip to projects</a>
<header class="nav">
  <a class="brand" href="./"><span class="mark" aria-hidden="true"></span><strong>Hoplite</strong><span class="sep">@</span>UL Builder Day</a>
  <nav aria-label="Site">
    <a href="#projects">Projects</a>
    <a class="hide-closed" href="#how">How to submit</a>
    <a href="${guideUrl}" ${ext}>Participant guide</a>
    <a class="nav-cta button small hide-closed" href="${esc(submitUrl)}" ${ext}>Submit</a>
  </nav>
  <span class="live-pill" aria-hidden="true"><i></i>Live</span>
</header>

<section class="hero">
  <div class="hero-inner">
    <div class="hero-copy">
      <p class="eyebrow"><span class="dot"></span>${esc(EVENT_DATE)} · University of Limerick</p>
      <h1>What got built at <em>Builder&nbsp;Day</em>.</h1>
      <p class="lede">One day, three challenges, and teams shipping with Hoplite and AI agents. Every submitted project lands here within a minute.</p>
      <div class="cta" id="cta" ${DEADLINE ? `data-deadline="${DEADLINE.toISOString()}"` : ''}>
        <a class="button" href="${esc(submitUrl)}" ${ext}>Submit your project <span aria-hidden="true">→</span></a>
        <a class="button ghost-btn" href="#projects">Browse projects</a>
      </div>
    </div>
    <aside class="panel" aria-label="Submission status">
      <p class="panel-label" id="deadline">${deadlineText ? `Submissions close ${esc(deadlineText)}` : 'One submission per team'}</p>
      ${
        DEADLINE
          ? `<div class="clock" id="clock" aria-hidden="true">
        <div><b data-unit="d">--</b><span>days</span></div>
        <div><b data-unit="h">--</b><span>hrs</span></div>
        <div><b data-unit="m">--</b><span>min</span></div>
        <div><b data-unit="s">--</b><span>sec</span></div>
      </div>`
          : ''
      }
      <dl class="stats">
        <div><dt>Projects</dt><dd id="count">${subs.length}</dd></div>
        <div><dt>Builders</dt><dd>${builders}</dd></div>
        <div><dt>Challenges</dt><dd>${Object.keys(CHALLENGES).length}</dd></div>
      </dl>
    </aside>
  </div>
</section>

<main id="projects">
  <div class="section-head">
    <div>
      <p class="kicker">The projects</p>
      <h2>Pick a challenge</h2>
    </div>
    <p class="muted">${SHOW_AWARDS && subs.some((s) => s.award) ? 'Award winners first, then in submission order.' : 'In submission order, which is also demo order.'}</p>
  </div>
  <div class="tabs" role="toolbar" aria-label="Filter by challenge">${tabs}</div>

  ${
    subs.length
      ? `<section class="grid" id="grid">${subs.map(card).join('')}</section>`
      : `<section class="empty"><div class="ghosts">${placeholders}</div><div class="empty-copy"><h3>Nothing submitted yet.</h3><p>Be the first team on the board.</p><a class="button hide-closed" href="${esc(submitUrl)}" ${ext}>Submit your project →</a></div></section>`
  }
  <p class="empty-filtered" id="none" hidden>No submissions for this challenge yet.</p>
</main>

<section class="how hide-closed" id="how">
  <div class="how-inner">
    <div class="section-head">
      <div>
        <p class="kicker">How to submit</p>
        <h2>Two minutes, one form</h2>
      </div>
      <a class="button" href="${esc(submitUrl)}" ${ext}>Open the form →</a>
    </div>
    <ol class="steps">
      <li><b>01</b><h3>One person per team</h3><p>Opens the GitHub form and fills it in: team, project, challenge, members' GitHub handles and links.</p></li>
      <li><b>02</b><h3>Submit early, keep editing</h3><p>Edit the issue any time before the deadline. A bot checks your links and replies with a summary.</p></li>
      <li><b>03</b><h3>Show up here</h3><p>Your project appears on this page within about a minute. Demos run in submission order.</p></li>
    </ol>
  </div>
</section>

<footer>
  <div class="foot-inner">
    <a class="brand" href="./"><span class="mark" aria-hidden="true"></span><strong>Hoplite</strong><span class="sep">@</span>UL Builder Day</a>
    <nav aria-label="Footer">
      <a href="${guideUrl}" ${ext}>Participant guide</a>
      <a href="${esc(repoUrl)}" ${ext}>Submissions repo</a>
      <a href="submissions.json">submissions.json</a>
    </nav>
    <p>Powered with Hoplite · Built by UL students · Updated ${esc(new Date().toISOString().slice(0, 16).replace('T', ' '))} UTC</p>
  </div>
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
