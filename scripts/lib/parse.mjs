// Parses the Markdown body that GitHub generates from the issue form in
// .github/ISSUE_TEMPLATE/submission.yml. Each answer appears as
// "### <Label>\n\n<value>"; an empty optional answer is "_No response_".

export const FIELDS = {
  team: 'Team name',
  project: 'Project name',
  challenge: 'Challenge',
  members: 'Team members',
  pitch: 'One-line pitch',
  description: 'What you built',
  repo: 'Repository',
  demo: 'Live demo',
  video: 'Demo video',
  slides: 'Slides',
  screenshot: 'Screenshot',
  hoplite: 'How you used Hoplite and AI tools',
  consent: 'Confirmations',
};

export const CHALLENGES = {
  '01': { id: '01', name: 'Free-tier abuse', label: 'challenge-01' },
  '02': { id: '02', name: 'Agent observability', label: 'challenge-02' },
  '03': { id: '03', name: 'Autonomous red teaming', label: 'challenge-03' },
};

export const AWARD_LABELS = ['winner', 'runner-up', 'finalist'];

function sections(body) {
  const out = {};
  const text = String(body ?? '').replace(/\r\n/g, '\n');
  const parts = text.split(/^###[ \t]+(.+?)[ \t]*$/m);
  // parts = [preamble, label1, value1, label2, value2, ...]
  for (let i = 1; i < parts.length; i += 2) {
    const value = parts[i + 1].trim();
    out[parts[i].trim()] = value === '_No response_' ? '' : value;
  }
  return out;
}

/** Returns an http(s) URL string, or null if the input isn't one. */
export function safeUrl(raw) {
  let s = String(raw ?? '').trim().split(/\s+/)[0] ?? '';
  if (!s) return null;
  if (!/^[a-z][a-z0-9+.-]*:/i.test(s)) s = `https://${s}`;
  try {
    const u = new URL(s);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    if (!u.hostname.includes('.')) return null;
    return u.toString();
  } catch {
    return null;
  }
}

/**
 * The first image in the Screenshot answer: a Markdown image, an <img> tag
 * (what GitHub inserts on drag and drop) or a bare link. https only.
 */
export function parseImage(text) {
  const t = String(text ?? '');
  const raw =
    t.match(/!\[[^\]]*\]\(\s*<?([^)\s>]+)/)?.[1] ||
    t.match(/<img\b[^>]*\bsrc\s*=\s*["']([^"']+)["']/i)?.[1] ||
    t.match(/https:\/\/\S+/)?.[0] ||
    '';
  const url = safeUrl(raw);
  return url && url.startsWith('https:') ? url : null;
}

/** "owner/name" if the link points at a GitHub repository, else null. */
export function githubRepo(url) {
  const m = String(url ?? '').match(/^https?:\/\/(?:www\.)?github\.com\/([A-Za-z0-9-]{1,39})\/([A-Za-z0-9._-]{1,100}?)(?:\.git)?(?:[/?#].*)?$/i);
  return m && !['orgs', 'settings', 'apps', 'marketplace', 'sponsors'].includes(m[1].toLowerCase()) ? `${m[1]}/${m[2]}` : null;
}

const HANDLE = /^[A-Za-z0-9](?:[A-Za-z0-9]|-(?=[A-Za-z0-9])){0,38}$/;

/** Each member line becomes { handle } if it looks like a GitHub handle, else { name }. */
export function parseMembers(text) {
  return String(text ?? '')
    .split(/[\n,]+/)
    .map((line) => line.replace(/^[-*]\s+/, '').trim())
    .filter(Boolean)
    .map((line) => {
      const cleaned = line
        .replace(/^https?:\/\/(www\.)?github\.com\//i, '')
        .replace(/^@/, '')
        .replace(/\/$/, '');
      return HANDLE.test(cleaned) ? { handle: cleaned } : { name: line.slice(0, 80) };
    })
    .slice(0, 12);
}

/**
 * Turns an issue ({ number, title, body, html_url, labels, user, created_at,
 * updated_at, state }) into a submission, or returns null if the issue isn't
 * a submission form.
 */
export function parseSubmission(issue) {
  const s = sections(issue.body);
  if (!(FIELDS.team in s) || !(FIELDS.challenge in s)) return null;

  const challengeId = (s[FIELDS.challenge].match(/^\s*(0[1-3])/) || [])[1] || null;
  const labels = (issue.labels || []).map((l) => (typeof l === 'string' ? l : l.name));
  const raw = {
    repo: s[FIELDS.repo] || '',
    demo: s[FIELDS.demo] || '',
    video: s[FIELDS.video] || '',
    slides: s[FIELDS.slides] || '',
  };
  const links = Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, safeUrl(v)]));
  const consent = s[FIELDS.consent] || '';

  return {
    number: issue.number,
    url: issue.html_url,
    author: issue.user?.login || null,
    createdAt: issue.created_at,
    updatedAt: issue.updated_at,
    state: issue.state,
    labels,
    team: (s[FIELDS.team] || '').slice(0, 80),
    project: (s[FIELDS.project] || '').slice(0, 80),
    challenge: challengeId ? CHALLENGES[challengeId] : null,
    members: parseMembers(s[FIELDS.members]),
    pitch: (s[FIELDS.pitch] || '').slice(0, 200),
    description: (s[FIELDS.description] || '').slice(0, 3000),
    hoplite: (s[FIELDS.hoplite] || '').slice(0, 3000),
    links,
    rawLinks: raw,
    screenshot: parseImage(s[FIELDS.screenshot]),
    rawScreenshot: s[FIELDS.screenshot] || '',
    showcaseConsent: /-\s*\[x\]\s*This project can be shown/i.test(consent),
    award: AWARD_LABELS.find((a) => labels.includes(a)) || null,
  };
}

/** Problems worth telling the team about, as short strings. */
export function problems(sub) {
  const out = [];
  if (!sub.challenge) out.push('Pick a challenge from the dropdown (01, 02 or 03).');
  if (!sub.links.repo) out.push('**Repository** is not a valid http(s) link.');
  for (const k of ['demo', 'video', 'slides']) {
    if (sub.rawLinks[k] && !sub.links[k]) out.push(`**${FIELDS[k]}** doesn't look like a valid http(s) link.`);
  }
  if (sub.rawScreenshot && !sub.screenshot) out.push('**Screenshot** has no image in it. Drag an image file into the box, or leave it empty.');
  if (!sub.members.some((m) => m.handle)) out.push('List at least one GitHub handle under **Team members** so we can send credits.');
  if (!sub.showcaseConsent) out.push('The showcase confirmation box is not ticked, so this project will not appear on the public showcase page.');
  return out;
}
