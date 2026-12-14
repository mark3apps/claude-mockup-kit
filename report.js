// Report runtime (pagekit's Page(kind='report'), README: Reports): the contents list scrolls to its section and
// marks the one being read, and the page opens on the section its address names (#s2). Load it after kit.js.
(() => {
  if (window.__reportKit) window.__reportKit.abort();
  const run = window.__reportKit = new AbortController();
  const on = { signal: run.signal };
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const go = id => {
    const sec = document.getElementById(id);
    if (!sec || !sec.matches('.krps')) return false;
    sec.scrollIntoView({ block: 'start' });
    return true;
  };
  // Hosted, the frame has a <base> where its files are served, so a plain href="#s2" would load that folder in the
  // frame: the press scrolls here and never follows the link.
  document.addEventListener('click', e => {
    const a = e.target.closest('a[data-rpgo]');
    if (!a) return;
    e.preventDefault();
    go(a.dataset.rpgo);
  }, on);
  const fromHash = () => { const id = decodeURIComponent(location.hash.slice(1)); if (id) go(id); };
  addEventListener('hashchange', fromHash, on);
  // Pictures above the section can still be loading: go again once the page has them, so it lands where it was asked.
  fromHash();
  if (document.readyState !== 'complete') addEventListener('load', fromHash, { ...on, once: true });

  // The section being read: the last whose head has passed a quarter of the way down the window.
  const secs = $$('.krps'), chips = new Map($$('a[data-rpgo]').map(a => [a.dataset.rpgo, a.closest('li')]));
  let queued = false;
  const mark = () => {
    queued = false;
    if (run.signal.aborted) return;
    let cur = secs[0];
    for (const s of secs) if (s.getBoundingClientRect().top <= innerHeight / 4) cur = s;
    if (innerHeight + scrollY >= document.documentElement.scrollHeight - 2) cur = secs[secs.length - 1];
    chips.forEach((li, id) => li && li.classList.toggle('on', !!cur && cur.id === id));
  };
  const later = () => { if (!queued) { queued = true; requestAnimationFrame(mark); } };
  addEventListener('scroll', later, { ...on, passive: true });
  addEventListener('resize', later, on);
  mark();
})();
