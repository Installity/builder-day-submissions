// Challenge filter, deadline countdown, and ?live auto-refresh for the projector.
(() => {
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
  const params = new URLSearchParams(location.search);
  apply(params.get('challenge') || '');

  // Deadline: count down, then hide the submit buttons once it passes.
  const cta = document.getElementById('cta');
  const label = document.getElementById('deadline');
  const clock = document.getElementById('clock');
  const deadline = cta?.dataset.deadline ? new Date(cta.dataset.deadline) : null;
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
      cta.classList.add('closed');
      label.textContent = 'Submissions are closed';
      for (const u of 'dhms') setUnit(u, '00');
      return;
    }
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
    setTimeout(tick, 1000);
  }
  tick();

  // Put the page on the projector with ?live: bigger type, and a reload every 60 seconds.
  if (params.has('live')) {
    document.body.classList.add('live');
    setTimeout(() => location.reload(), 60_000);
  }
})();
