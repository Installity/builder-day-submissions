#!/usr/bin/env node
// Builds the static showcase site from submission issues.
//
//   In Actions:  node scripts/build-showcase.mjs            (reads issues via the API)
//   Locally:     node scripts/build-showcase.mjs --fixture test/fixture-issues.json
//
// Options: --out <dir> (default showcase/dist)
//          --no-thumbs (skip downloading thumbnails; cards show placeholders)
//
// Pages: index.html (all projects), project/<issue number>/ (one per project),
//        submit/ (a form that opens the GitHub issue form, already filled in).
// Env:     GITHUB_REPOSITORY, GITHUB_TOKEN, SUBMISSION_DEADLINE (ISO 8601),
//          SHOW_AWARDS ("true" to show winner/runner-up/finalist badges),
//          EVENT_DATE (display text, default "13 Jan 2027")

import { mkdir, readFile, writeFile, copyFile, rm } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseSubmission, problems, CHALLENGES } from './lib/parse.mjs';
import { addThumbs } from './lib/thumbs.mjs';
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

const SUBMIT_FORM = `https://github.com/${REPO}/issues/new?template=submission.yml`;
const GUIDE_URL = 'https://hubertkozlowski.com/hoplitehackathon';
const EXT = 'target="_blank" rel="noopener noreferrer"';

const dublin = (opts) => new Intl.DateTimeFormat('en-IE', { timeZone: 'Europe/Dublin', ...opts });
const fmtTime = (iso) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : dublin({ weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(d);
};

function link(href, text, cls = '', icon = '') {
  return href ? `<a class="${cls}" href="${esc(href)}" ${EXT}>${icon}${esc(text)}</a>` : '';
}

/** Plain text with blank-line paragraphs. Never rendered as Markdown or HTML. */
function prose(text) {
  return String(text ?? '')
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => `<p>${esc(p)}</p>`)
    .join('');
}

const ICONS = {
  code: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M5.5 4 1.5 8l4 4M10.5 4l4 4-4 4"/></svg>',
  demo: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M9 2h5v5M14 2 7 9M12 10v4H2V4h4"/></svg>',
  video: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 2.5v11l9-5.5z"/></svg>',
  slides: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M1.5 2.5h13v9h-13zM8 11.5v3M5 14.5h6"/></svg>',
  star: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 1.5l2 4.2 4.5.6-3.3 3.1.8 4.5L8 11.7l-4 2.2.8-4.5L1.5 6.3 6 5.7z"/></svg>',
  github: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M6 13.5c-3 1-3-1.5-4.5-2M10 15.5v-2.6c0-.8.1-1.1-.4-1.6 2-.2 4-1 4-4.4a3.4 3.4 0 0 0-.9-2.4 3.2 3.2 0 0 0-.1-2.4s-.8-.2-2.5.9a8.6 8.6 0 0 0-4.4 0C4 1.9 3.2 2.1 3.2 2.1a3.2 3.2 0 0 0-.1 2.4 3.4 3.4 0 0 0-.9 2.4c0 3.4 2 4.2 4 4.4-.5.5-.5 1-.4 1.6v2.6"/></svg>',
  check: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="m3 8.5 3 3 7-7"/></svg>',
  warn: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 1.5 15 14H1zM8 6v3.5M8 11.5v.5"/></svg>',
};

const pad2 = (n) => String(n).padStart(2, '0');
const projectHref = (s) => `project/${s.number}/`;

function linkList(s) {
  return [
    link(s.links.repo, 'Code', 'link', ICONS.code),
    link(s.links.demo, 'Live demo', 'link', ICONS.demo),
    link(s.links.video, 'Video', 'link', ICONS.video),
    link(s.links.slides, 'Slides', 'link', ICONS.slides),
  ].join('');
}

function memberList(s, root) {
  return s.members
    .map((m) =>
      m.handle
        ? `<a class="member" href="https://github.com/${esc(m.handle)}" ${EXT} title="@${esc(m.handle)}"><img src="https://github.com/${esc(m.handle)}.png?size=48" alt="" width="22" height="22" loading="lazy">@${esc(m.handle)}</a>`
        : `<span class="member"><i aria-hidden="true">${esc([...m.name.trim()][0] || '?')}</i>${esc(m.name)}</span>`,
    )
    .join('');
}

function chip(s) {
  const cid = s.challenge?.id || '';
  return `<span class="chip chip-${esc(cid || 'open')}"><b>${esc(cid || '··')}</b>${s.challenge ? esc(s.challenge.name) : 'Open'}</span>`;
}

/** The thumbnail, or a placeholder built from the project name. */
function thumb(s, root, cls = '') {
  const cid = esc(s.challenge?.id || 'open');
  if (s.thumb) {
    return `<div class="thumb ${cls} thumb-${esc(s.thumb.kind)}"><img src="${root}${esc(s.thumb.src)}" alt="${s.thumb.kind === 'screenshot' ? `Screenshot of ${esc(s.project)}` : ''}" loading="lazy" decoding="async"></div>`;
  }
  const initial = esc([...s.project.trim()][0]?.toUpperCase() || '#');
  return `<div class="thumb ${cls} thumb-none thumb-${cid}" aria-hidden="true"><span>${initial}</span><small>#${pad2(s.number)}</small></div>`;
}

function card(s) {
  const members = memberList(s, '');
  const links = linkList(s);
  const href = projectHref(s);
  return `
  <article class="card${s.award ? ` award award-${s.award}` : ''}" data-challenge="${esc(s.challenge?.id || '')}">
    <a class="thumb-link" href="${href}" tabindex="-1" aria-hidden="true">${thumb(s, '')}</a>
    <div class="card-body">
      <header class="card-top">
        ${chip(s)}
        ${s.award ? `<span class="badge">${ICONS.star}${AWARD_TEXT[s.award]}</span>` : ''}
        <span class="num" title="Submission #${s.number}">#${pad2(s.number)}</span>
      </header>
      <h3><a href="${href}">${esc(s.project)}</a></h3>
      <p class="team">by <strong>${esc(s.team)}</strong></p>
      ${s.pitch ? `<p class="pitch">${esc(s.pitch)}</p>` : ''}
      ${members ? `<div class="members">${members}</div>` : ''}
      <nav class="links" aria-label="${esc(s.project)} links">${links}<a class="link link-more" href="${href}">Details <span aria-hidden="true">→</span></a></nav>
    </div>
  </article>`;
}

/** Shared page frame. `root` is the relative path back to the site root. */
function shell({ title, description, root, body, bodyClass = '', script = 'app.js' }) {
  const t = title ? `${title} · Hoplite @ UL Builder Day` : 'Showcase · Hoplite @ UL Builder Day';
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(t)}</title>
<meta name="description" content="${esc(description)}">
<meta property="og:title" content="${esc(t)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:type" content="website">
<meta name="theme-color" content="#121212">
<link rel="icon" type="image/svg+xml" href="${root}hoplite-icon.svg">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Funnel+Display:wght@500;700;800&family=Funnel+Sans:wght@400;500;600&display=swap" rel="stylesheet">
<link rel="stylesheet" href="${root}style.css">
</head>
<body${bodyClass ? ` class="${bodyClass}"` : ''}${DEADLINE ? ` data-deadline="${DEADLINE.toISOString()}"` : ''}>
<a class="skip" href="#main">Skip to content</a>
<header class="nav">
  <a class="brand" href="${root || './'}"><img src="${root}hoplite-lockup-white.svg" alt="Hoplite" width="115" height="22"><span class="sep" aria-hidden="true"></span>UL Builder Day</a>
  <nav aria-label="Site">
    <a href="${root}#projects">Projects</a>
    <a class="hide-closed" href="${root}#how">How to submit</a>
    <a href="${GUIDE_URL}" ${EXT}>Participant guide</a>
    <a class="nav-cta button small hide-closed" href="${root}submit/">Submit</a>
  </nav>
  <span class="live-pill" aria-hidden="true"><i></i>Live</span>
</header>
${body}
<footer>
  <div class="foot-inner">
    <a class="brand" href="${root || './'}"><img src="${root}hoplite-lockup-white.svg" alt="Hoplite" width="115" height="22"><span class="sep" aria-hidden="true"></span>UL Builder Day</a>
    <nav aria-label="Footer">
      <a href="${GUIDE_URL}" ${EXT}>Participant guide</a>
      <a href="https://github.com/${esc(REPO)}" ${EXT}>Submissions repo</a>
      <a href="${root}submissions.json">submissions.json</a>
    </nav>
    <p>Powered with Hoplite · Built by UL students · Updated ${esc(new Date().toISOString().slice(0, 16).replace('T', ' '))} UTC</p>
  </div>
</footer>
<script src="${root}${script}" defer></script>
</body>
</html>
`;
}

function indexPage(subs) {
  const counts = Object.fromEntries(Object.keys(CHALLENGES).map((id) => [id, subs.filter((s) => s.challenge?.id === id).length]));
  const builders = new Set(subs.flatMap((s) => s.members.map((m) => (m.handle || m.name).toLowerCase()))).size;
  const deadlineText = DEADLINE
    ? dublin({ weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(DEADLINE)
    : null;
  const tabs = [
    `<button class="tab" aria-pressed="true" data-filter=""><span class="tab-id">All</span><span class="tab-name">Every project</span><span class="tab-count">${subs.length}</span></button>`,
    ...Object.values(CHALLENGES).map(
      (c) =>
        `<button class="tab" aria-pressed="false" data-filter="${c.id}"><span class="tab-id">${c.id}</span><span class="tab-name">${esc(c.name)}</span><span class="tab-count">${counts[c.id]}</span></button>`,
    ),
  ].join('');
  const placeholders = Array.from({ length: 3 }, (_, i) => `<div class="ghost" aria-hidden="true"><span>${pad2(i + 1)}</span></div>`).join('');

  const body = `
<section class="hero">
  <div class="hero-inner">
    <div class="hero-copy">
      <p class="eyebrow"><span class="dot"></span>${esc(EVENT_DATE)} · University of Limerick</p>
      <h1>What got built at <em>Builder&nbsp;Day</em>.</h1>
      <p class="lede">One day, three challenges, and teams shipping with Hoplite and AI agents. Every submitted project lands here within a minute.</p>
      <div class="cta" id="cta">
        <a class="button" href="submit/">Submit your project <span aria-hidden="true">→</span></a>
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

<main id="main">
  <div class="section-head" id="projects">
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
      : `<section class="empty"><div class="ghosts">${placeholders}</div><div class="empty-copy"><h3>Nothing submitted yet.</h3><p>Be the first team on the board.</p><a class="button hide-closed" href="submit/">Submit your project →</a></div></section>`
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
      <a class="button" href="submit/">Open the form →</a>
    </div>
    <ol class="steps">
      <li><b>01</b><h3>Fill in the form here</h3><p>One person per team. Team, project, members' GitHub handles, links and a few sentences on what you built.</p></li>
      <li><b>02</b><h3>Confirm on GitHub</h3><p>GitHub opens with your answers filled in. Pick your challenge, add a screenshot, tick two boxes and press Create. Edit it any time before the deadline.</p></li>
      <li><b>03</b><h3>Show up here</h3><p>Your project gets its own page here within about a minute. Demos run in submission order.</p></li>
    </ol>
  </div>
</section>`;

  return shell({
    root: '',
    description: `${subs.length} project${subs.length === 1 ? '' : 's'} built at Hoplite @ UL Builder Day, ${EVENT_DATE}, across three challenges.`,
    body,
  });
}

function projectPage(s, prev, next) {
  const root = '../../';
  const members = memberList(s, root);
  const links = linkList(s);
  const issues = problems(s).filter((p) => !/showcase confirmation/.test(p));
  const checks = issues.length
    ? `<ul class="checks">${issues.map((p) => `<li>${ICONS.warn}<span>${esc(p).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')}</span></li>`).join('')}</ul>
       <p class="aside-note">The team can fix these by editing the issue on GitHub.</p>`
    : `<p class="checks-ok">${ICONS.check}All checks passed</p>`;
  const edited = s.updatedAt && s.createdAt && new Date(s.updatedAt) - new Date(s.createdAt) > 60_000;
  const pager = (p, rel, label) =>
    p
      ? `<a class="pager-${rel}" rel="${rel}" href="${root}${projectHref(p)}"><small>${label}</small><span>${esc(p.project)}</span></a>`
      : '<span></span>';

  const body = `
<main id="main" class="detail${s.award ? ` award-${s.award}` : ''}">
  <a class="back" href="${root}#projects"><span aria-hidden="true">←</span> All projects</a>
  <div class="detail-grid">
    <article class="detail-main">
      <header class="detail-head">
        <div class="card-top">
          ${chip(s)}
          ${s.award ? `<span class="badge">${ICONS.star}${AWARD_TEXT[s.award]}</span>` : ''}
          <span class="num">Submission #${pad2(s.number)}</span>
        </div>
        <h1>${esc(s.project)}</h1>
        <p class="team">by <strong>${esc(s.team)}</strong></p>
        ${s.pitch ? `<p class="pitch">${esc(s.pitch)}</p>` : ''}
      </header>
      ${s.thumb?.kind === 'screenshot' ? `<a class="shot" href="${root}${esc(s.thumb.src)}" ${EXT}>${thumb(s, root, 'thumb-large')}</a>` : thumb(s, root, 'thumb-large')}
      ${s.description ? `<section class="prose"><h2>What we built</h2>${prose(s.description)}</section>` : ''}
      ${s.hoplite ? `<section class="prose"><h2>How we used Hoplite and AI tools</h2>${prose(s.hoplite)}</section>` : ''}
    </article>
    <aside class="detail-side">
      ${links ? `<div class="side-block"><h2>Links</h2><nav class="links stack" aria-label="${esc(s.project)} links">${links}</nav></div>` : ''}
      ${members ? `<div class="side-block"><h2>Team</h2><div class="members">${members}</div></div>` : ''}
      <div class="side-block">
        <h2>Submission</h2>
        <dl class="facts">
          <div><dt>Submitted</dt><dd>${esc(fmtTime(s.createdAt)) || '—'}</dd></div>
          ${edited ? `<div><dt>Last edited</dt><dd>${esc(fmtTime(s.updatedAt))}</dd></div>` : ''}
        </dl>
        ${checks}
        <a class="link gh-link" href="${esc(s.url)}" ${EXT}>${ICONS.github}View or edit on GitHub</a>
      </div>
    </aside>
  </div>
  <nav class="pager" aria-label="More projects">${pager(prev, 'prev', '← Previous')}${pager(next, 'next', 'Next →')}</nav>
</main>`;

  return shell({
    title: s.project,
    root,
    description: s.pitch || `${s.project} by ${s.team}`,
    body,
    bodyClass: 'page-detail',
  });
}

function submitPage() {
  const root = '../';
  const field = (id, label, { hint = '', required = false, type = 'input', placeholder = '', max = 0, rows = 4 } = {}) => {
    const attrs = `id="f-${id}" name="${id}"${required ? ' required' : ''}${placeholder ? ` placeholder="${esc(placeholder)}"` : ''}${max ? ` maxlength="${max}"` : ''}`;
    const control =
      type === 'textarea'
        ? `<textarea ${attrs} rows="${rows}"></textarea>`
        : `<input ${attrs} type="text"${type === 'url' ? ' inputmode="url" autocomplete="url" spellcheck="false"' : ''}>`;
    return `<div class="field" data-field="${id}">
        <label for="f-${id}">${esc(label)}${required ? '' : ' <em>optional</em>'}</label>
        ${hint ? `<p class="hint" id="h-${id}">${esc(hint)}</p>` : ''}
        ${control}
        <p class="error" id="e-${id}" hidden></p>
      </div>`;
  };

  const body = `
<main id="main" class="submit">
  <a class="back" href="${root}"><span aria-hidden="true">←</span> All projects</a>
  <div class="submit-grid">
    <div>
      <p class="kicker">Submit your project</p>
      <h1 class="page-title">One form per team.</h1>
      <p class="lede-dark">Fill this in, then confirm on GitHub. Only one person needs to do it, and you can edit it until the deadline.</p>

      <div class="closed-note" id="closed" hidden>
        <h2>Submissions are closed.</h2>
        <p>The deadline has passed. If something went wrong, find an organiser.</p>
      </div>

      <form id="submit-form" class="form" data-form-url="${esc(SUBMIT_FORM)}" novalidate>
        <fieldset>
          <legend>Your project</legend>
          ${field('team', 'Team name', { required: true, placeholder: 'e.g. Null Pointers', max: 80 })}
          ${field('project', 'Project name', { required: true, placeholder: 'e.g. Tripwire', max: 80 })}
          ${field('pitch', 'One-line pitch', { required: true, hint: 'The single sentence that goes on your showcase card.', placeholder: 'Catches free-tier farming before the second sign-up.', max: 200 })}
          ${field('description', 'What you built', { required: true, type: 'textarea', hint: '3 to 5 sentences. What does it do, how does it work, and what would you do next?', rows: 5, max: 1500 })}
        </fieldset>
        <fieldset>
          <legend>Team</legend>
          ${field('members', 'Team members', { required: true, type: 'textarea', hint: 'GitHub handles, one per line. We send Hoplite credits and prizes to these. This site is public, so no emails or phone numbers.', placeholder: '@octocat\n@hubot', rows: 4 })}
        </fieldset>
        <fieldset>
          <legend>Links</legend>
          ${field('repo', 'Repository', { required: true, type: 'url', hint: 'Public, or shared with the judges.', placeholder: 'https://github.com/your-team/your-project' })}
          ${field('demo', 'Live demo', { type: 'url', hint: 'A URL the judges can open.', placeholder: 'https://...' })}
          ${field('video', 'Demo video', { type: 'url', hint: 'Recommended. A 60 to 90 second Loom or YouTube walkthrough, in case the live demo breaks.', placeholder: 'https://www.loom.com/share/...' })}
          ${field('slides', 'Slides', { type: 'url', placeholder: 'https://...' })}
        </fieldset>
        <fieldset>
          <legend>Thumbnail</legend>
          ${field('screenshot', 'Screenshot link', { type: 'url', hint: "The picture on your showcase card. Paste a link to an image (PNG, JPG, GIF or WebP, under 5 MB). Only have a file? Leave this empty and drag it into the Screenshot box on GitHub on the next step. With no screenshot, we use your repo's GitHub preview.", placeholder: 'https://i.imgur.com/your-screenshot.png' })}
          <div class="thumb-preview" id="thumb-preview" hidden><img alt="Preview of your thumbnail"><p class="hint" id="thumb-preview-note"></p></div>
        </fieldset>
        <fieldset>
          <legend>Hoplite</legend>
          ${field('hoplite', 'How you used Hoplite and AI tools', { required: true, type: 'textarea', hint: "Which agents or tools did you run, what did you delegate to them, and what worked or didn't?", rows: 5, max: 1500 })}
        </fieldset>
        <div class="form-foot">
          <button class="button" type="submit">Continue on GitHub <span aria-hidden="true">→</span></button>
          <button class="text-btn" type="button" id="clear">Clear the form</button>
          <p class="form-status" id="status" role="status"></p>
        </div>
      </form>
    </div>

    <aside class="submit-side">
      <ol class="steps steps-side">
        <li><b>01</b><h3>Fill this in</h3><p>Your answers are kept in this browser, so you can come back to it.</p></li>
        <li><b>02</b><h3>Confirm on GitHub</h3><p>GitHub opens with everything filled in. You'll need to be signed in. Then:</p>
          <ul><li>Pick your <strong>Challenge</strong> from the dropdown. GitHub can't fill that one in for you.</li><li>No screenshot link? Drag an image file into the <strong>Screenshot</strong> box. It becomes your thumbnail.</li><li>Tick the two confirmation boxes.</li><li>Press <strong>Create</strong>.</li></ul></li>
        <li><b>03</b><h3>Check your page</h3><p>A bot replies on GitHub with a summary, and your project shows up on the showcase within about a minute.</p></li>
      </ol>
      <p class="aside-note">To change something later, open your project's page here and choose <strong>View or edit on GitHub</strong>. You can also use the <a href="${esc(SUBMIT_FORM)}" ${EXT}>GitHub form directly</a>.</p>
    </aside>
  </div>
</main>`;

  return shell({
    title: 'Submit',
    root,
    description: 'Submit your Builder Day project.',
    body,
    bodyClass: 'page-submit',
    script: 'submit.js',
  });
}

const issues = await loadIssues();
const subs = select(issues);
await rm(OUT, { recursive: true, force: true });
await mkdir(join(OUT, 'thumbs'), { recursive: true });
await addThumbs(subs, OUT, { fetchImages: !('no-thumbs' in args) });

await writeFile(join(OUT, 'index.html'), indexPage(subs));
const ordered = [...subs].sort((a, b) => a.number - b.number);
for (const [i, s] of ordered.entries()) {
  await mkdir(join(OUT, 'project', String(s.number)), { recursive: true });
  await writeFile(join(OUT, 'project', String(s.number), 'index.html'), projectPage(s, ordered[i - 1], ordered[i + 1]));
}
await mkdir(join(OUT, 'submit'), { recursive: true });
await writeFile(join(OUT, 'submit', 'index.html'), submitPage());
await writeFile(
  join(OUT, 'submissions.json'),
  JSON.stringify(
    subs.map(({ rawLinks, rawScreenshot, labels, showcaseConsent, state, thumb: t, ...pub }) => ({ ...pub, thumbnail: t?.src || null })),
    null,
    2,
  ),
);
for (const f of ['style.css', 'app.js', 'submit.js', 'hoplite-lockup-white.svg', 'hoplite-icon.svg']) await copyFile(join(ROOT, 'showcase', f), join(OUT, f));
await writeFile(join(OUT, '.nojekyll'), '');
console.log(`Built showcase with ${subs.length} of ${issues.length} issues → ${OUT}`);
