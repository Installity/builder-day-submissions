#!/usr/bin/env node
// Writes test/fixture-issues.json and test/event-opened.json in the same shape
// the GitHub API and issue forms produce. Run: node test/make-fixtures.mjs
import { writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const DIR = dirname(fileURLToPath(import.meta.url));
const C = { '01': '01 — Free-tier abuse', '02': '02 — Agent observability', '03': '03 — Autonomous red teaming' };

function body(f) {
  const v = (x) => (x == null || x === '' ? '_No response_' : x);
  return [
    ['Team name', f.team],
    ['Project name', f.project],
    ['Challenge', C[f.challenge]],
    ['Team members', f.members.join('\n')],
    ['One-line pitch', f.pitch],
    ['What you built', f.description],
    ['Repository', f.repo],
    ['Live demo', f.demo],
    ['Demo video', f.video],
    ['Slides', f.slides],
    ['Screenshot', f.screenshot],
    ['How you used Hoplite and AI tools', f.hoplite],
    ['Confirmations', `- [X] Our repository is public, or shared with the judges.\n- [${f.consent === false ? ' ' : 'X'}] This project can be shown on the public showcase page and shared by the organisers and Hoplite.`],
  ]
    .map(([k, x]) => `### ${k}\n\n${v(x)}`)
    .join('\n\n');
}

let n = 0;
const issue = (f, extra = {}) => {
  n++;
  return {
    number: n,
    title: `[Submission] ${f.project}`,
    html_url: `https://github.com/ul-builder-day/submissions/issues/${n}`,
    state: 'open',
    user: { login: f.members[0].replace('@', ''), type: 'User' },
    created_at: `2027-01-13T${String(17 + Math.floor(n / 3)).padStart(2, '0')}:${String((n * 13) % 60).padStart(2, '0')}:00Z`,
    updated_at: '2027-01-13T19:20:00Z',
    labels: [{ name: 'submission' }],
    body: body(f),
    ...extra,
  };
};

const issues = [
  issue({
    team: 'Null Pointers', project: 'Tripwire', challenge: '01',
    members: ['@octocat', '@hubot', 'https://github.com/defunkt'],
    pitch: 'Catches free-tier farming before the second sign-up.',
    description: 'Fingerprints sign-ups across device, payment and behavioural signals, then scores each new account against known abuse clusters.\n\nRuns as a webhook in front of the sign-up flow and adds under 40 ms.',
    repo: 'https://github.com/null-pointers/tripwire', demo: 'tripwire-demo.vercel.app', video: 'https://www.loom.com/share/abc123',
    screenshot: '<img width="1512" alt="Tripwire dashboard" src="https://github.com/user-attachments/assets/0f6c1d2e-tripwire" />',
    hoplite: 'Ran four agents in parallel: one on the scoring model, one on the webhook, one writing tests, and one on the dashboard. We reviewed their PRs instead of typing code.',
  }, { labels: [{ name: 'submission' }, { name: 'challenge-01' }, { name: 'winner' }] }),
  issue({
    team: 'Span & Trace', project: 'Glassbox', challenge: '02',
    members: ['@mojombo', '@pjhyett'],
    pitch: 'A flight recorder for agents: every tool call, token and decision on one timeline.',
    description: 'OpenTelemetry-based tracer for multi-agent runs with a replay UI.',
    repo: 'https://github.com/span-trace/glassbox', slides: 'https://docs.google.com/presentation/d/xyz',
    screenshot: '![glassbox](https://github.com/user-attachments/assets/9b1e-glassbox)',
    hoplite: 'Used Hoplite to run the instrumented agents we were observing, which was a little meta.',
  }),
  issue({
    team: 'Red Shirts', project: '<script>alert("xss")</script>Fuzzy Wuzzy', challenge: '03',
    members: ['@wycats', 'Aoife Ní Bhriain (no GitHub)'],
    pitch: 'Autonomous red team that writes its own jailbreaks <img src=x onerror=alert(1)>',
    description: 'An attacker agent proposes exploits, and a judge agent scores them against the target.',
    repo: 'javascript:alert(1)', demo: 'not a url', video: '',
    screenshot: '<svg onload=alert(1)> no image here',
    hoplite: 'Attacker, judge and target each ran in their own sandbox.',
  }),
  issue({
    team: 'span and trace', project: 'Glassbox v2', challenge: '02',
    members: ['@mojombo'], pitch: 'Accidental resubmission.', description: 'Same team, second issue.',
    repo: 'https://github.com/span-trace/glassbox', hoplite: 'Same as before.',
  }),
  issue({
    team: 'Ghosts', project: 'Withdrawn idea', challenge: '01', members: ['@ghost'], pitch: 'Closed, so it must not appear.',
    description: 'x', repo: 'https://github.com/ghost/x', hoplite: 'x',
  }, { state: 'closed' }),
  issue({
    team: 'Shy Team', project: 'Private Thing', challenge: '02', members: ['@shy'], pitch: 'Did not consent.',
    description: 'x', repo: 'https://github.com/shy/x', hoplite: 'x', consent: false,
  }),
  { number: 99, title: 'Wifi password?', html_url: 'https://github.com/ul-builder-day/submissions/issues/99', state: 'open', user: { login: 'someone' }, labels: [], body: 'What is the wifi password', created_at: '2027-01-13T17:00:00Z' },
];

await writeFile(join(DIR, 'fixture-issues.json'), JSON.stringify(issues, null, 2));
await writeFile(join(DIR, 'event-opened.json'), JSON.stringify({ action: 'opened', issue: { ...issues[3], labels: [{ name: 'submission' }] } }, null, 2));
await writeFile(join(DIR, 'event-xss.json'), JSON.stringify({ action: 'edited', changes: { body: { from: '' } }, issue: { ...issues[2], labels: [{ name: 'submission' }, { name: 'challenge-02' }] } }, null, 2));
console.log(`Wrote ${issues.length} fixture issues.`);
