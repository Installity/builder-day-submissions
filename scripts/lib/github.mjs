// Minimal GitHub REST client, using the GITHUB_TOKEN that Actions provides.

const API = process.env.GITHUB_API_URL || 'https://api.github.com';

export function repo() {
  const r = process.env.GITHUB_REPOSITORY;
  if (!r) throw new Error('GITHUB_REPOSITORY is not set (expected owner/name).');
  return r;
}

export async function gh(method, path, body) {
  const token = process.env.GITHUB_TOKEN;
  if (!token) throw new Error('GITHUB_TOKEN is not set.');
  const url = path.startsWith('http') ? path : `${API}${path}`;
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(url, {
      method,
      headers: {
        authorization: `Bearer ${token}`,
        accept: 'application/vnd.github+json',
        'x-github-api-version': '2022-11-28',
        ...(body ? { 'content-type': 'application/json' } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (res.ok) {
      return { data: res.status === 204 ? null : await res.json(), link: res.headers.get('link') };
    }
    // Retry transient failures and secondary rate limits a few times.
    const rateLimited =
      res.status === 429 ||
      (res.status === 403 && (res.headers.get('retry-after') || res.headers.get('x-ratelimit-remaining') === '0'));
    if (attempt < 4 && (res.status >= 500 || rateLimited)) {
      const wait = Number(res.headers.get('retry-after')) * 1000 || attempt * 2000;
      await new Promise((r) => setTimeout(r, wait));
      continue;
    }
    throw new Error(`${method} ${path} → ${res.status}: ${await res.text()}`);
  }
}

export async function paginate(path) {
  const out = [];
  let next = `${path}${path.includes('?') ? '&' : '?'}per_page=100`;
  while (next) {
    const { data, link } = await gh('GET', next);
    out.push(...data);
    next = (link || '').match(/<([^>]+)>;\s*rel="next"/)?.[1] || null;
  }
  return out;
}
