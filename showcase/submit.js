// The on-site submission form. It doesn't send anything anywhere: it checks the
// answers, then opens the GitHub issue form with every field filled in, where
// the team picks the challenge, adds a screenshot, ticks the confirmations and
// presses Create. Checked against github.com on 2026-12-10:
//  - inputs and textareas prefill from ?<field id>=, but dropdowns don't, so the
//    challenge is picked on GitHub;
//  - ?repo= is ignored, which is why that field's id is repo_url;
//  - URLs much over ~6,000 characters get HTTP 414.
(() => {
  const form = document.getElementById('submit-form');
  if (!form) return;
  const status = document.getElementById('status');
  const KEY = 'builder-day-submission-draft';
  const TEXT = ['team', 'project', 'pitch', 'description', 'members', 'repo', 'demo', 'video', 'slides', 'screenshot', 'hoplite'];
  const LINKS = ['repo', 'demo', 'video', 'slides', 'screenshot'];
  const PARAM = { repo: 'repo_url' }; // form name -> issue form field id
  const MAX_URL = 5600;

  // After the deadline, show the closed note instead of the form.
  const deadline = document.body.dataset.deadline ? new Date(document.body.dataset.deadline) : null;
  function checkClosed() {
    if (deadline && Date.now() >= deadline) {
      form.hidden = true;
      document.getElementById('closed').hidden = false;
      document.body.classList.add('closed');
      return;
    }
    if (deadline) setTimeout(checkClosed, Math.min(deadline - Date.now(), 60_000));
  }
  checkClosed();

  // Keep a draft in this browser.
  function values() {
    const v = Object.fromEntries(TEXT.map((k) => [k, form.elements[k].value]));
    return v;
  }
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (saved) {
      for (const k of TEXT) if (typeof saved[k] === 'string') form.elements[k].value = saved[k];
    }
  } catch {}
  form.addEventListener('input', () => {
    try {
      localStorage.setItem(KEY, JSON.stringify(values()));
    } catch {}
  });
  document.getElementById('clear').addEventListener('click', () => {
    form.reset();
    try {
      localStorage.removeItem(KEY);
    } catch {}
    for (const el of form.querySelectorAll('.error')) el.hidden = true;
    for (const el of form.querySelectorAll('[aria-invalid]')) el.removeAttribute('aria-invalid');
    status.textContent = '';
    updatePreview();
  });

  // Show the screenshot link as it will look, so a link to a web page rather
  // than to the image itself gets noticed here and not after the deadline.
  const preview = document.getElementById('thumb-preview');
  const previewImg = preview.querySelector('img');
  const previewNote = document.getElementById('thumb-preview-note');
  let previewTimer;
  function updatePreview() {
    const url = safeUrl(form.elements.screenshot.value);
    if (!url || !url.startsWith('https:')) {
      preview.hidden = true;
      previewImg.removeAttribute('src');
      return;
    }
    previewImg.onload = () => {
      preview.hidden = false;
      preview.classList.remove('broken');
      previewNote.textContent = 'This is roughly how it will look on your card.';
    };
    previewImg.onerror = () => {
      preview.hidden = false;
      preview.classList.add('broken');
      previewNote.textContent = "This link doesn't load as an image. Use the link to the image file itself (right-click the image, then Copy image address), or drag the file in on GitHub instead.";
    };
    previewImg.src = url;
  }
  form.elements.screenshot.addEventListener('input', () => {
    clearTimeout(previewTimer);
    previewTimer = setTimeout(updatePreview, 400);
  });

  // Same rules as scripts/lib/parse.mjs, so the bot doesn't complain later.
  function safeUrl(raw) {
    let s = String(raw || '').trim().split(/\s+/)[0] || '';
    if (!s) return null;
    if (!/^[a-z][a-z0-9+.-]*:/i.test(s)) s = `https://${s}`;
    try {
      const u = new URL(s);
      if ((u.protocol !== 'https:' && u.protocol !== 'http:') || !u.hostname.includes('.')) return null;
      return u.toString();
    } catch {
      return null;
    }
  }
  const HANDLE = /^[A-Za-z0-9](?:[A-Za-z0-9]|-(?=[A-Za-z0-9])){0,38}$/;
  const isHandle = (line) => HANDLE.test(line.trim().replace(/^[-*]\s+/, '').replace(/^https?:\/\/(www\.)?github\.com\//i, '').replace(/^@/, '').replace(/\/$/, ''));

  function check(v) {
    const errors = {};
    const need = { team: 'Add your team name.', project: 'Add your project name.', pitch: 'Add a one-line pitch.', description: 'Say what you built.', members: 'List your team members.', repo: 'Add a link to your code.', hoplite: 'Say how you used Hoplite and AI tools.' };
    for (const [k, msg] of Object.entries(need)) if (!v[k].trim()) errors[k] = msg;
    if (v.members.trim() && !v.members.split(/[\n,]+/).some(isHandle)) errors.members = 'Add at least one GitHub handle, like @octocat. We send credits to these.';
    if (v.repo.trim() && !safeUrl(v.repo)) errors.repo = "That doesn't look like a link.";
    for (const k of ['demo', 'video', 'slides']) if (v[k].trim() && !safeUrl(v[k])) errors[k] = "That doesn't look like a link.";
    if (v.screenshot.trim() && !safeUrl(v.screenshot)?.startsWith('https:')) errors.screenshot = 'Use an https:// link to the image itself, or leave this empty.';
    return errors;
  }

  function show(errors) {
    for (const el of form.querySelectorAll('.field')) {
      const k = el.dataset.field;
      const err = document.getElementById(`e-${k}`);
      const input = form.elements[k];
      const msg = errors[k];
      err.hidden = !msg;
      err.textContent = msg || '';
      if (msg) {
        input.setAttribute('aria-invalid', 'true');
        input.setAttribute('aria-describedby', `e-${k}`);
      } else {
        input.removeAttribute('aria-invalid');
        input.removeAttribute('aria-describedby');
      }
    }
  }

  updatePreview();

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const v = values();
    const errors = check(v);
    show(errors);
    const first = Object.keys(errors)[0];
    if (first) {
      status.textContent = `Fix ${Object.keys(errors).length === 1 ? 'the highlighted answer' : 'the highlighted answers'} first.`;
      form.elements[first].focus();
      return;
    }
    const url = new URL(form.dataset.formUrl);
    url.searchParams.set('title', `[Submission] ${v.project.trim()}`);
    for (const k of TEXT) {
      let val = v[k].trim();
      if (LINKS.includes(k) && val) val = safeUrl(val);
      if (val) url.searchParams.set(PARAM[k] || k, val);
    }
    if (url.href.length > MAX_URL) {
      status.textContent = 'Your answers are too long to pass to GitHub in one go. Shorten "What you built" or "How you used Hoplite" and try again.';
      return;
    }
    status.textContent = 'Opening GitHub…';
    location.href = url.href;
  });
})();
