// Challenge filter, deadline countdown, ?live auto-refresh for the projector,
// and arrow-key paging between project pages.
(() => {
  const params = new URLSearchParams(location.search);

  // Challenge filter (home page).
  const tabs = [...document.querySelectorAll('.tab')];
  const cards = [...document.querySelectorAll('.card')];
  const none = document.getElementById('none');
  function apply(filter) {
    let shown = 0;
    for (const c of cards) {
      const hit = !filter || c.dataset.challenge === filter;
      c.hidden = !hit;
      if (hit) shown++;
    }
    for (const t of tabs) t.setAttribute('aria-pressed', String(t.dataset.filter === filter));
    if (none) none.hidden = !(cards.length && shown === 0);
  }
  for (const t of tabs) {
    t.addEventListener('click', () => {
      const f = t.dataset.filter;
      apply(f);
      const url = new URL(location.href);
      f ? url.searchParams.set('challenge', f) : url.searchParams.delete('challenge');
      history.replaceState(null, '', url);
    });
  }
  if (tabs.length) apply(params.get('challenge') || '');

  // Deadline: count down, then hide the submit buttons once it passes.
  const cta = document.getElementById('cta');
  const label = document.getElementById('deadline');
  const clock = document.getElementById('clock');
  const deadline = document.body.dataset.deadline ? new Date(document.body.dataset.deadline) : null;
  const pad = (n) => String(n).padStart(2, '0');
  function setUnit(u, v) {
    const el = clock?.querySelector(`[data-unit="${u}"]`);
    if (el && el.textContent !== v) el.textContent = v;
  }
  function tick() {
    if (!deadline) return;
    const ms = deadline - Date.now();
    if (ms <= 0) {
      document.body.classList.add('closed');
      cta?.classList.add('closed');
      if (label) label.textContent = 'Submissions are closed';
      for (const u of 'dhms') setUnit(u, '00');
      return;
    }
    if (label) {
      const d = Math.floor(ms / 8.64e7);
      const h = Math.floor((ms % 8.64e7) / 3.6e6);
      const m = Math.floor((ms % 3.6e6) / 6e4);
      const s = Math.floor((ms % 6e4) / 1e3);
      setUnit('d', pad(d));
      setUnit('h', pad(h));
      setUnit('m', pad(m));
      setUnit('s', pad(s));
      if (clock) clock.classList.toggle('urgent', ms < 3.6e6);
      label.dataset.text ??= label.textContent;
      label.textContent = ms < 8.64e7 ? `Closes in ${d * 24 + h ? `${d * 24 + h}h ` : ''}${m}m ${pad(s)}s` : label.dataset.text;
    }
    setTimeout(tick, 1000);
  }
  tick();

  // Project pages: ← and → step through projects in demo order.
  document.addEventListener('keydown', (e) => {
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName)) return;
    const rel = { ArrowLeft: 'prev', ArrowRight: 'next' }[e.key];
    const a = rel && document.querySelector(`.pager a[rel="${rel}"]`);
    if (a) location.href = a.href;
  });

  // Put the home page on the projector with ?live: bigger type, and a reload every 60 seconds.
  if (params.has('live')) {
    document.body.classList.add('live');
    if (cards.length || tabs.length) setTimeout(() => location.reload(), 60_000);
  }
})();
