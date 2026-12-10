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

  // Deadline: count down, then hide the submit button once it passes.
  const cta = document.getElementById('cta');
  const label = document.getElementById('deadline');
  const deadline = cta?.dataset.deadline ? new Date(cta.dataset.deadline) : null;
  function tick() {
    if (!deadline) return;
    const ms = deadline - Date.now();
    if (ms <= 0) {
      cta.classList.add('closed');
      label.textContent = 'Submissions are closed';
      return;
    }
    const h = Math.floor(ms / 3.6e6);
    const m = Math.floor((ms % 3.6e6) / 6e4);
    const s = Math.floor((ms % 6e4) / 1e3);
    label.textContent = `Closes in ${h ? `${h}h ` : ''}${m}m ${String(s).padStart(2, '0')}s`;
    setTimeout(tick, 1000);
  }
  tick();

  // Put the page on the projector with ?live to reload every 60 seconds.
  if (params.has('live')) setTimeout(() => location.reload(), 60_000);
})();
