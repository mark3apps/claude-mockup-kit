// Mock-up kit runtime. Markup drives it; see README.md. Exposes window.Mock.
(() => {
  // A republish swaps the new page into an open window and runs its scripts again: drop the last
  // run's listeners and loops, or every click lands twice and a toggle flips straight back.
  if (window.__mockKit) window.__mockKit.abort();
  const run = window.__mockKit = new AbortController();
  const on = { signal: run.signal };
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const state = {};
  const listeners = [];
  const keymap = {};
  let fitMode = 'auto';
  // Hosted: the board frames the page (README: Hosted pages). It has no send box of its own; each
  // item gets a note line, and the picks, notes and ask presses go to the board's shell, which sends.
  const HOSTED = document.querySelector('meta[name="mock-host"]')?.content === 'board';

  function pickers() {
    const out = {};
    $$('.seg[data-pick]').forEach(seg => {
      const k = seg.dataset.pick;
      out[k] = out[k] || { key: k, kind: 'seg', values: [] };
      $$('button[data-v]', seg).forEach(b => out[k].values.includes(b.dataset.v) || out[k].values.push(b.dataset.v));
    });
    $$('.tog[data-pick]').forEach(b => { out[b.dataset.pick] = { key: b.dataset.pick, kind: 'tog', values: [true, false] }; });
    return Object.values(out);
  }

  // "layout=A,B bg!=dim hud !cheat": every space-separated term must hold. "Q2.answer=B1 Q2.len=2 Q2.ship=T2" reads a
  // question's lit answer (in ideation the option on show), finer choices and LOOKING AT setters (r1105); a bare
  // "Q2.plow" holds while that toggle is on.
  const pickOf = k => { const m = k.match(/^(Q\d+)\.(.+)$/); return m ? qPickOf(m[1], m[2]) : state[k]; };
  function holds(expr) {
    return expr.trim().split(/\s+/).every(t => {
      let m;
      if ((m = t.match(/^([\w.-]+)(!?=)(.*)$/))) {
        const hit = m[3].split(',').includes(String(pickOf(m[1])));
        return m[2] === '=' ? hit : !hit;
      }
      const k = t.replace(/^!/, ''), v = pickOf(k), on = !!v && !(v === 'off' && k.includes('.'));
      return t.startsWith('!') ? !on : on;
    });
  }

  // Every .seg[data-verdict] grouped by its pick, in button order: "Build A, B. Later C. No D."
  // data-verdict names the idea, else its .pitch h3, else the pick key.
  function verdicts() {
    const segs = $$('.seg[data-verdict]');
    const order = [];
    const by = {};
    segs.forEach(seg => {
      $$('button[data-v]', seg).forEach(b => { if (!order.includes(b.dataset.v)) { order.push(b.dataset.v); by[b.dataset.v] = { label: b.textContent.trim(), names: [] }; } });
      const h = seg.closest('.pitch')?.querySelector('h3');
      const v = by[state[seg.dataset.pick]];
      const it = seg.closest('[data-item]');
      if (v) v.names.push(it ? itemTitle(it) : seg.dataset.verdict || (h ? h.textContent.trim() : seg.dataset.pick));
    });
    return order.filter(v => by[v].names.length).map(v => `${by[v].label} ${by[v].names.join(', ')}.`).join(' ');
  }

  // An item is any [data-item="E2"] element: the kit puts its label on it and its asks in it, and
  // {items} gives one line per item, "E2 Name: its picks".
  function itemName(it) {
    if (it.dataset.name) return it.dataset.name;
    const h = itemHead(it);
    if (!h) return '';
    const c = h.cloneNode(true);
    c.querySelectorAll('.ilabel, .tag').forEach(e => e.parentNode.removeChild(e));
    return c.textContent.trim();
  }
  // An item's heading: its first cell in a row, else its body's heading, so a mock-up's own headings inside an idea's
  // screen keep no label; else its first heading.
  function itemHead(it) {
    return it.matches('tr') ? it.firstElementChild : it.querySelector(':scope > .body h3, :scope > .body h2') || it.querySelector('h3, h2');
  }
  function itemTitle(it) { return `${it.dataset.item} ${itemName(it)}`.trim(); }
  function pickersOf(it) {
    return pickers().filter(p => {
      const el = document.querySelector(p.kind === 'tog' ? `.tog[data-pick="${p.key}"]` : `.seg[data-pick="${p.key}"]`);
      return el && el.closest('[data-item]') === it;
    });
  }
  function itemsText() {
    return $$('[data-item]').map(it => {
      const says = pickersOf(it).map(p => say(p.key)).filter(Boolean);
      return says.length ? `${itemTitle(it)}: ${says.join(', ')}` : '';
    }).filter(Boolean).join('\n');
  }

  function say(k) {
    if (k === 'verdicts' && !(k in state)) return verdicts();
    if (k === 'items' && !(k in state)) return itemsText();
    const v = state[k];
    const tog = document.querySelector(`.tog[data-pick="${k}"]`);
    if (tog) return v ? (tog.dataset.sayOn ?? tog.textContent.trim()) : (tog.dataset.sayOff ?? '');
    const b = document.querySelector(`.seg[data-pick="${k}"] button[data-v="${CSS.escape(String(v))}"]`);
    return b ? (b.dataset.say ?? b.textContent.trim()) : String(v ?? '');
  }

  // data-format="PAUSE MENU: {layout}; behind it {bg}; {hud}": items split on ";", an item whose
  // {key} says nothing is dropped, the rest join with ", ".
  function picksText() {
    const pre = document.querySelector('.picks pre');
    if (!pre && !HOSTED) return '';
    let t = Mock.picks ? Mock.picks(state, say) : (pre?.dataset.format || '{items}').split(';').map(item => {
      let empty = false;
      const s = item.replace(/\{([\w-]+)\}/g, (_, k) => { const w = say(k); if (!w) empty = true; return w; }).trim();
      return empty ? '' : s;
    }).filter(Boolean).join(', ');
    // A component's own lines (a cost chart's changes) follow the page's picks, and each open question's.
    const extra = [...qLines(), ...Mock.extras.map(f => f()).filter(Boolean)];
    if (extra.length) t = [t, ...extra].filter(Boolean).join('\n');
    // Standalone, the general-notes box's words close the copy text; hosted they travel as that item's note.
    if (!HOSTED) {
      const g = generalWords();
      if (g) t = [t, g].filter(Boolean).join('\n');
    }
    return t;
  }
  // The general-notes box ([data-general], pagekit's general()): a note on the whole page, "none of these" included.
  function generalWords() {
    return $$('[data-general][data-item]').map(it => {
      const w = (it.querySelector('textarea[data-general-text]')?.value || '').trim();
      return w ? `${itemTitle(it)}: ${w}` : '';
    }).filter(Boolean).join('\n');
  }
  // Standalone it gets a box of its own (hosted, wireNotes gives it the board's note line with its mic).
  function wireGeneral() {
    if (HOSTED) return;
    $$('[data-general][data-item]').forEach(it => {
      if (it.querySelector('textarea[data-general-text]')) return;
      const box = document.createElement('div'); box.className = 'ninp';
      const ta = document.createElement('textarea');
      ta.rows = 2; ta.dataset.generalText = ''; ta.placeholder = 'An overall note, or "none of these"…';
      ta.setAttribute('aria-label', itemTitle(it));
      box.append(ta); it.append(box);
    });
    document.addEventListener('input', e => {
      const ta = e.target;
      if (!ta.matches || !ta.matches('textarea[data-general-text]')) return;
      fitNote(ta); ta.closest('.ninp').classList.toggle('has', !!ta.value.trim());
      Mock.refresh();
    }, on);
  }

  // Every pick is written onto each .stage as data-<key>, so a pick named after one of the stage's
  // own attributes would overwrite it: a pick `size` turned data-size into a pick value, and the
  // next fit (a window resize) read "4 × undefined" and drew the stage black. The stage's own keys
  // are read once from its markup and kept on the element, so a page run again still knows them.
  const camel = k => k.replace(/-(\w)/g, (_, c) => c.toUpperCase());
  function stageOwn() {
    return new Set($$('.stage').flatMap(st => (st.__kitOwn ??= ['size', ...Object.keys(st.dataset)])));
  }
  function claim(k) {
    if (!stageOwn().has(camel(k))) return;
    const msg = `mock-up kit: the pick "${k}" clashes with the stage's own data-${k}; rename the pick`;
    let e = document.querySelector('.kfail');
    if (!e) { e = document.createElement('div'); e.className = 'kfail'; document.body.prepend(e); }
    e.textContent = msg.toUpperCase();
    throw new Error(msg);
  }

  // ---- words over the world: every word on a stage sits on a dark plate, clear of
  // what Mock.keep marks (ships, the HUD) and every other word. A [data-anchor="x,y"] label takes the first free spot
  // round its anchor; Mock.overlaps() lists whatever still clashes, and shot.js fails on it.
  const keepsNow = [];
  const hudMemo = new WeakMap();
  const scaleOf = st => (st.getBoundingClientRect().width / st.offsetWidth) || 1;
  const boxIn = (st, r) => { const S = st.getBoundingClientRect(), k = scaleOf(st); return [(r.left - S.left) / k, (r.top - S.top) / k, (r.right - S.left) / k, (r.bottom - S.top) / k]; };
  const grow = (r, p) => [r[0] - p, r[1] - p, r[2] + p, r[3] + p];
  const meets = (a, b) => Math.min(a[2], b[2]) - Math.max(a[0], b[0]) > 1 && Math.min(a[3], b[3]) - Math.max(a[1], b[1]) > 1;
  const alpha = c => { const m = /rgba?\(([^)]+)\)/.exec(c || ''); if (!m) return 0; const v = m[1].split(/[\s,/]+/).filter(Boolean); return v.length > 3 ? parseFloat(v[3]) * (v[3].endsWith('%') ? .01 : 1) : 1; };
  const shown = el => el.getClientRects().length > 0 && (!el.checkVisibility || el.checkVisibility({ visibilityProperty: true, opacityProperty: true }));

  // The HUD layer's opaque 8 px cells (from img.hudl's alpha), merged into runs along each row.
  function hudRuns(st) {
    const img = st.querySelector(':scope > img.hudl');
    if (!img || !img.complete || !img.naturalWidth) return [];
    if (hudMemo.has(img)) return hudMemo.get(img);
    const W = st.offsetWidth, H = st.offsetHeight, C = 8, out = [];
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const g = cv.getContext('2d', { willReadFrequently: true });
    g.drawImage(img, 0, 0, W, H);
    const px = g.getImageData(0, 0, W, H).data;
    for (let y = 0; y < H; y += C) {
      let run = null;
      for (let x = 0; x < W; x += C) {
        let on = false;
        for (let yy = y; yy < Math.min(H, y + C) && !on; yy += 2) for (let xx = x; xx < Math.min(W, x + C); xx += 2) if (px[(yy * W + xx) * 4 + 3] > 40) { on = true; break; }
        if (on && run) run[2] = x + C; else if (on) run = [x, y, x + C, y + C]; else if (run) { out.push(run); run = null; }
      }
      if (run) out.push(run);
    }
    hudMemo.set(img, out);
    return out;
  }

  function keeps(st) {
    const out = [];
    (st.dataset.keepout || '').split(';').map(s => s.trim()).filter(Boolean).forEach(s => out.push({ box: s.split(',').map(Number), name: `keep-out ${s}` }));
    $$('[data-keep]', st).forEach(e => { if (shown(e)) out.push({ box: boxIn(st, e.getBoundingClientRect()), name: e.dataset.keep || 'a kept ' + e.tagName.toLowerCase(), el: e }); });
    keepsNow.forEach(k => { if (!k.st || k.st === st) out.push(k); });
    hudRuns(st).forEach(b => out.push({ box: b, name: 'the HUD', hud: true }));
    return out;
  }

  // The element a run of words moves with: an svg <text>, else the nearest absolutely placed box.
  function groupOf(st, el) {
    if (el.closest('svg')) return el.closest('text') || el;
    for (let a = el; a && a !== st; a = a.parentElement) {
      const p = getComputedStyle(a).position;
      if (p === 'absolute' || p === 'fixed' || a.parentElement === st) return a;
    }
    return el;
  }

  // What a scrolling or clipping ancestor leaves of a rect: words scrolled out of a list are not on show.
  function clipped(st, el, r) {
    let [x0, y0, x1, y1] = [r.left, r.top, r.right, r.bottom];
    for (let a = el; a && a !== st; a = a.parentElement) {
      const cs = getComputedStyle(a);
      if (cs.overflowX === 'visible' && cs.overflowY === 'visible') continue;
      const b = a.getBoundingClientRect();
      if (cs.overflowX !== 'visible') { x0 = Math.max(x0, b.left); x1 = Math.min(x1, b.right); }
      if (cs.overflowY !== 'visible') { y0 = Math.max(y0, b.top); y1 = Math.min(y1, b.bottom); }
    }
    return { left: x0, top: y0, right: x1, bottom: y1, width: x1 - x0, height: y1 - y0 };
  }

  function texts(st) {
    const out = [];
    const w = document.createTreeWalker(st, NodeFilter.SHOW_TEXT, { acceptNode: n => (n.nodeValue.trim() ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT) });
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      const el = n.parentElement;
      if (!el || el.closest('style, script, .ktoast') || !shown(el)) continue;
      const grp = groupOf(st, el);
      if (el.closest('svg')) { const r = clipped(st, el, el.getBoundingClientRect()); if (r.width > .5 && r.height > .5) out.push({ box: boxIn(st, r), el, grp }); continue; }
      const rg = document.createRange(); rg.selectNodeContents(n);
      [...rg.getClientRects()].forEach(r0 => { const r = clipped(st, el, r0); if (r.width > .5 && r.height > .5) out.push({ box: boxIn(st, r), el, grp }); });
    }
    return out;
  }

  // A plate: an ancestor with a background at least 55% opaque, or for svg text a filled shape under it.
  function plated(st, el, box) {
    if (el.closest('[data-noplate]')) return true;
    const svg = el.closest('svg');
    if (svg) return [...svg.querySelectorAll('rect, path, polygon')].some(r => {
      const cs = getComputedStyle(r), b = boxIn(st, r.getBoundingClientRect());
      return cs.fill !== 'none' && alpha(cs.fill) * parseFloat(cs.fillOpacity || 1) * parseFloat(cs.opacity || 1) >= .55 && b[0] <= box[0] + 1 && b[1] <= box[1] + 1 && b[2] >= box[2] - 1 && b[3] >= box[3] - 1;
    });
    for (let a = el; a && a !== st; a = a.parentElement) {
      const cs = getComputedStyle(a);
      if (alpha(cs.backgroundColor) >= .55 || cs.backgroundImage !== 'none') return true;
    }
    return false;
  }

  function leadsOf(st) {
    let s = st.querySelector(':scope > svg.kleads');
    if (!s) { s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('class', 'kleads'); s.setAttribute('aria-hidden', 'true'); st.appendChild(s); }
    s.setAttribute('viewBox', `0 0 ${st.offsetWidth} ${st.offsetHeight}`);
    return s;
  }

  function layout() {
    $$('.stage').forEach(st => {
      const free = $$('[data-anchor]', st).filter(shown);
      const leads = st.querySelector(':scope > svg.kleads');
      if (leads) leads.replaceChildren();
      if (!free.length) return;
      const W = st.offsetWidth, H = st.offsetHeight, area = W * H;
      const taken = keeps(st);
      // Placed words claim their plate when it is small, else just their own lines.
      const seen = new Set();
      texts(st).filter(t => !t.el.closest('[data-anchor]')).forEach(t => {
        if (seen.has(t.grp)) return;
        const b = boxIn(st, t.grp.getBoundingClientRect());
        if ((b[2] - b[0]) * (b[3] - b[1]) < area * .25) { seen.add(t.grp); taken.push({ box: b }); } else taken.push({ box: t.box });
      });
      free.forEach(e => {
        const [ax, ay] = e.dataset.anchor.split(',').map(Number);
        const w = e.offsetWidth, h = e.offsetHeight, gap = Number(e.dataset.gap || 14);
        const base = { right: [ax + gap, ay - h / 2], left: [ax - gap - w, ay - h / 2], below: [ax - w / 2, ay + gap], above: [ax - w / 2, ay - gap - h] };
        const sides = (e.dataset.prefer || 'right,left,below,above').split(',').map(x => x.trim()).filter(x => base[x]);
        let best = null;
        for (let ring = 0; ring <= 10 && !best; ring++) {
          const offs = ring ? [[0, ring * 12], [0, -ring * 12], [ring * 14, 0], [-ring * 14, 0], [ring * 14, ring * 12], [-ring * 14, ring * 12], [ring * 14, -ring * 12], [-ring * 14, -ring * 12]] : [[0, 0]];
          for (const sd of sides) {
            for (const [dx, dy] of offs) {
              const r = [base[sd][0] + dx, base[sd][1] + dy, base[sd][0] + dx + w, base[sd][1] + dy + h];
              if (r[0] >= 4 && r[1] >= 4 && r[2] <= W - 4 && r[3] <= H - 4 && !taken.some(t => meets(grow(r, 4), t.box))) { best = r; break; }
            }
            if (best) break;
          }
        }
        const r = best || [base[sides[0]][0], base[sides[0]][1], base[sides[0]][0] + w, base[sides[0]][1] + h];
        e.style.left = r[0] + 'px'; e.style.top = r[1] + 'px';
        e.toggleAttribute('data-unplaced', !best);
        taken.push({ box: r });
        if (e.hasAttribute('data-leader')) {
          const x = Math.max(r[0], Math.min(r[2], ax)), y = Math.max(r[1], Math.min(r[3], ay));
          const l = document.createElementNS('http://www.w3.org/2000/svg', 'line');
          [['x1', ax], ['y1', ay], ['x2', x], ['y2', y]].forEach(([k, v]) => l.setAttribute(k, v));
          l.style.stroke = getComputedStyle(e).color;
          leadsOf(st).appendChild(l);
        }
      });
    });
  }

  function overlaps() {
    const out = [];
    $$('.stage').forEach(st => {
      // An idea's screen moves its words on purpose, and how they sit is what the reviewer judges.
      if (!shown(st) || st.closest('.kidea, .kitoday')) return;
      const ts = texts(st), ks = keeps(st), W = st.offsetWidth, H = st.offsetHeight;
      const nm = t => `"${(t.grp.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 28)}"`;
      ts.forEach((t, i) => {
        if (t.box[0] < -1 || t.box[1] < -1 || t.box[2] > W + 1 || t.box[3] > H + 1) out.push(`${nm(t)} runs off the stage`);
        if (!plated(st, t.el, t.box)) out.push(`${nm(t)} has no plate behind it`);
        if (t.el.closest('[data-unplaced]')) out.push(`${nm(t)} found no free spot near its anchor`);
        ks.forEach(k => {
          if ((k.hud && t.el.closest('[data-over-hud]')) || (k.el && k.el.contains(t.el))) return;
          if (meets(t.box, k.box)) out.push(`${nm(t)} is over ${k.name}`);
        });
        for (let j = i + 1; j < ts.length; j++) if (ts[j].grp !== t.grp && !ts[j].grp.contains(t.grp) && !t.grp.contains(ts[j].grp) && meets(t.box, ts[j].box)) out.push(`${nm(t)} is over ${nm(ts[j])}`);
      });
    });
    return [...new Set(out)];
  }

  // Shows each [data-when] box its picks hold. A stage in a box that was hidden was fitted to no room, so one shown here
  // is fitted again (report #887: it showed at 1:1 until the window resized).
  function whenAll() {
    let shown = false;
    $$('[data-when]').forEach(el => {
      const on = holds(el.dataset.when);
      if (on && !el.classList.contains('k-on') && el.querySelector('.stagebox')) shown = true;
      el.classList.toggle('k-on', on);
    });
    if (shown) fit();
  }
  function render(changed) {
    $$('.seg[data-pick]').forEach(seg => $$('button[data-v]', seg).forEach(b => b.setAttribute('aria-pressed', String(b.dataset.v === String(state[seg.dataset.pick])))));
    $$('.tog[data-pick]').forEach(b => b.setAttribute('aria-pressed', String(!!state[b.dataset.pick])));
    $$('.stage').forEach(st => Object.entries(state).forEach(([k, v]) => { st.dataset[camel(k)] = String(v); }));
    whenAll();
    syncSwitches();
    keepsNow.length = 0;
    listeners.forEach(fn => fn(state, changed));
    layout();
    const pre = document.querySelector('.picks pre');
    if (pre) pre.textContent = picksText();
    save();
    pulse();
    if (HOSTED) { wireNotes(); tellShell(); }
  }

  function set(k, v) { claim(k); state[k] = v; render(k); }

  function toast(text, ms = 1600) {
    $$('.stage').forEach(st => {
      if (!st.getClientRects().length) return;
      let e = st.querySelector(':scope > .ktoast');
      if (!e) { e = document.createElement('div'); e.className = 'ktoast'; st.appendChild(e); }
      e.textContent = text; e.classList.add('on');
      clearTimeout(e.h); e.h = setTimeout(() => e.classList.remove('on'), ms);
    });
  }

  function replay(root) {
    (root ? [root] : $$('.stage')).forEach(st => st.getAnimations({ subtree: true }).forEach(a => { a.cancel(); a.play(); }));
    listeners.forEach(fn => fn(state, 'replay'));
  }

  // On a phone the whole stage fits a ~360 px column at about a quarter size, too small to judge a mock-up,
  // so the stage bar zooms it in place (2x, then 1:1) and the box scrolls round it. The desktop keeps
  // FIT / VIEW 1:1.
  const phoneMq = matchMedia('(max-width: 700px)');
  const PHONE_ZOOM = 2;
  function fit() {
    const phone = phoneMq.matches;
    if (!phone && fitMode === 'zoom') fitMode = 'auto';
    $$('.stagebox').forEach(box => {
      const st = box.querySelector('.stage');
      if (!st) return;
      const [w, h] = (st.dataset.size || '1440x900').split('x').map(Number);
      st.style.setProperty('--w', w + 'px'); st.style.setProperty('--h', h + 'px');
      $$('canvas.fx, canvas.fxtop', st).forEach(c => { if (!c.hasAttribute('width')) { c.width = w; c.height = h; } });
      // On a page wider than the stage, the box stopped at the page's edge and drew black past the stage (r255).
      box.style.maxWidth = w + 'px';
      const room = box.clientWidth;
      // A hidden box has no room: leave its stage as it was, and fit it once it shows (whenAll, a resize).
      if (!room) return;
      const kFit = Math.min(1, room / w);
      const k = fitMode === 'real' ? 1 : fitMode === 'zoom' ? Math.min(1, kFit * PHONE_ZOOM) : kFit;
      const was = parseFloat(st.style.getPropertyValue('--fit')) || kFit;
      st.style.setProperty('--fit', k);
      const big = k > kFit;
      // Zoomed on a phone, the box keeps a fixed height and scrolls both ways; on the desktop 1:1 scrolls sideways.
      box.style.height = (phone && big ? Math.min(h * k, Math.max(h * kFit, innerHeight * .45)) : h * k + (big ? 14 : 0)) + 'px';
      box.classList.toggle('scroll', big);
      box.classList.toggle('scroll2', phone && big);
      // A transform leaves the stage's layout box at 1:1, so the zoomed box would scroll on into black past the
      // scaled stage; negative margins trim the scroll area to what is drawn.
      st.style.marginRight = phone && big && k < 1 ? `${w * (k - 1)}px` : '';
      st.style.marginBottom = phone && big && k < 1 ? `${h * (k - 1)}px` : '';
      if (big && k !== was) centerOn(box, st, k);
      const bar = box.previousElementSibling;
      if (bar && bar.classList.contains('stagebar')) {
        bar.querySelector('span').textContent = `${w} × ${h} · ` + (k < 1 ? `SHOWN AT ${Math.round(k * 100)}%` : 'SHOWN 1:1, REAL SIZE');
        const btn = bar.querySelector('button');
        btn.hidden = room >= w;
        btn.textContent = !phone ? (fitMode === 'real' ? 'FIT TO PAGE' : 'VIEW 1:1')
          : fitMode === 'auto' && kFit * PHONE_ZOOM < 1 ? `ZOOM ${PHONE_ZOOM}×` : fitMode === 'real' ? 'FIT' : 'VIEW 1:1';
      }
    });
  }

  // Scrolls a zoomed stage to the middle of what is drawn on it (its mock panels, items and words; the
  // backdrop and full-stage layers do not count), else to its middle.
  function centerOn(box, st, k) {
    const sr = st.getBoundingClientRect(), f = sr.width / (parseFloat(st.style.getPropertyValue('--w')) || sr.width);
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, big = null;
    [...st.children].forEach(el => {
      if (el.matches('img.bg, canvas, img.hudl, svg.kleads') || !el.getClientRects().length) return;
      const r = el.getBoundingClientRect();
      if (r.width * r.height < 4 || (r.width > sr.width * .9 && r.height > sr.height * .9)) return;
      x0 = Math.min(x0, r.left); y0 = Math.min(y0, r.top); x1 = Math.max(x1, r.right); y1 = Math.max(y1, r.bottom);
      if (!big || r.width * r.height > (big.right - big.left) * (big.bottom - big.top)) big = r;
    });
    // Things at opposite edges would centre on the empty middle: when they do not all fit, take the largest.
    const zoomOut = k / f;
    if (big && ((x1 - x0) * zoomOut > box.clientWidth || (y1 - y0) * zoomOut > box.clientHeight)) ({ left: x0, top: y0, right: x1, bottom: y1 } = big);
    const [w, h] = (st.dataset.size || '1440x900').split('x').map(Number);
    const cx = x1 > x0 ? ((x0 + x1) / 2 - sr.left) / f : w / 2, cy = y1 > y0 ? ((y0 + y1) / 2 - sr.top) / f : h / 2;
    box.scrollLeft = cx * k - box.clientWidth / 2;
    box.scrollTop = cy * k - box.clientHeight / 2;
  }

  function wireStagebars() {
    $$('.stagebox').forEach(box => {
      if (box.hasAttribute('data-nobar') || (box.previousElementSibling && box.previousElementSibling.classList.contains('stagebar'))) return;
      const bar = document.createElement('div');
      bar.className = 'stagebar';
      bar.innerHTML = '<span></span><button class="kbtn" type="button"></button>';
      bar.querySelector('button').onclick = () => {
        if (!phoneMq.matches) fitMode = fitMode === 'real' ? 'auto' : 'real';
        else {
          const st = box.querySelector('.stage'), w = +(st.dataset.size || '1440x900').split('x')[0];
          const canZoom = Math.min(1, box.clientWidth / w) * PHONE_ZOOM < 1;
          fitMode = fitMode === 'auto' ? (canZoom ? 'zoom' : 'real') : fitMode === 'zoom' ? 'real' : 'auto';
        }
        fit();
      };
      box.before(bar);
    });
  }

  // Phones: each stage sits in its own section with everything up to the next stage, and stays at the top
  // of the screen while its pickers and notes scroll under it, so a pick and its result are on screen
  // together; at the section's end the next stage slides up to replace it. The first stage moves above the
  // pickers before it; the last section ends at the copy box; headings just above a stage open its
  // section. Typing lets every stage go, so the keyboard does not leave the note box under it. A wider
  // screen puts every moved node back where it was.
  let phoneMoved = null;
  function phoneLayout() {
    if (phoneMq.matches && !phoneMoved) {
      const ctl = document.querySelector('.controls');
      const flow = (ctl && ctl.parentElement) || document.querySelector('.page');
      if (!flow) return document.body.classList.add('kphone');
      const sibs = [...flow.children];
      const topOf = el => { while (el && el.parentElement !== flow) el = el.parentElement; return el; };
      // One pinned stage per top-level block: a second stage beside the first stays where it is.
      const stages = [];
      $$('.stagebox').forEach(box => {
        const prev = box.previousElementSibling;
        const bar = prev && prev.classList.contains('stagebar') ? prev : null;
        const top = topOf(bar || box);
        // An idea's screen sits in its card, never pinned on its own; nor does a surface beside others in its row.
        if (box.closest('.kidea, .kitoday, .ksurfaces')) return;
        if (top && !box.parentElement.closest('.stagebox') && !stages.some(s => s.top === top)) stages.push({ box, bar, top, at: sibs.indexOf(top) });
      });
      phoneMoved = [];
      const mark = node => { const c = document.createComment('k'); node.before(c); phoneMoved.push([node, c]); };
      const isHead = el => el.matches('h2, h3');
      const ci = ctl ? sibs.indexOf(ctl) : -1;
      stages.forEach((s, i) => {
        const floor = i ? stages[i - 1].at + 1 : 0;
        if (!i && ci >= 0 && ci < s.at) s.from = ci;
        else { s.from = s.at; while (s.from - 1 >= floor && isHead(sibs[s.from - 1])) s.from--; }
      });
      stages.forEach((s, i) => {
        const last = i + 1 === stages.length;
        let to = last ? sibs.length - 1 : stages[i + 1].from - 1;
        const pk = last ? sibs.findIndex((el, j) => j >= s.from && (el.matches('.picks') || el.querySelector('.picks'))) : -1;
        if (pk >= 0) to = pk;
        const { bar } = s;
        const sec = document.createElement('div');
        sec.className = 'kphone-sec';
        const wrap = document.createElement('div');
        wrap.className = 'kphone-stage';
        sibs[s.from].before(sec);
        if (bar) { mark(bar); wrap.append(bar); }
        mark(s.box); wrap.append(s.box);
        sibs.slice(s.from, to + 1).forEach(el => {
          if (!wrap.isConnected && !isHead(el)) sec.append(wrap);
          if (el !== s.box && el !== bar && el.isConnected) { mark(el); sec.append(el); }
        });
        if (!wrap.isConnected) sec.append(wrap);
      });
    } else if (!phoneMq.matches && phoneMoved) {
      phoneMoved.forEach(([node, c]) => c.replaceWith(node));
      phoneMoved = null;
      $$('.kphone-sec').forEach(sec => sec.remove());
    }
    document.body.classList.toggle('kphone', phoneMq.matches);
  }
  function wirePhone() {
    phoneLayout();
    phoneMq.addEventListener('change', () => { phoneLayout(); fit(); layout(); }, on);
    document.addEventListener('focusin', e => {
      if (!e.target.matches || !e.target.matches('textarea, input[type="text"], input[type="number"], input:not([type])')) return;
      document.body.classList.add('ktyping');
      if (phoneMq.matches) setTimeout(() => e.target.scrollIntoView({ block: 'center', behavior: 'smooth' }), 350);
    }, on);
    document.addEventListener('focusout', () => document.body.classList.remove('ktyping'), on);
  }

  // .inset.live copies the stage's picture layers (img.bg, canvas.fx, img.hudl, canvas.fxtop, as
  // shown), so a moving ship can be watched up close. It redraws on a pulse (a player or Mock.frame
  // step, a pick, a data-at change), never on a loop of its own, and only while on screen.
  const lives = [];
  let livePending = false;
  function pulse() {
    if (livePending || !lives.length) return;
    livePending = true;
    requestAnimationFrame(() => { livePending = false; if (!run.signal.aborted) lives.forEach(f => f()); });
  }
  function wireLive(box) {
    const st = document.querySelector(box.dataset.stage || '.stage');
    if (!st) return;
    const [w, h] = (box.dataset.size || '720x360').split('x').map(Number);
    const [sw] = (st.dataset.size || '1440x900').split('x').map(Number);
    const cv = document.createElement('canvas');
    cv.className = 'zoom'; cv.width = w; cv.height = h; box.prepend(cv);
    const c = cv.getContext('2d');
    c.imageSmoothingQuality = 'high';
    let seen = true;
    if (window.IntersectionObserver) {
      const io = new IntersectionObserver(es => { seen = es[es.length - 1].isIntersecting; if (seen) pulse(); });
      io.observe(box); run.signal.addEventListener('abort', () => io.disconnect());
    }
    const mo = new MutationObserver(pulse);
    mo.observe(box, { attributes: true, attributeFilter: ['data-at', 'data-zoom'] });
    run.signal.addEventListener('abort', () => mo.disconnect());
    $$(':scope > img', st).forEach(i => i.addEventListener('load', pulse, on));
    lives.push(() => {
      if (!seen || !box.getClientRects().length) return;
      const [x, y] = box.dataset.at.split(',').map(Number);
      const k = Number(box.dataset.zoom || 4);
      c.fillStyle = '#000'; c.fillRect(0, 0, w, h);
      $$(':scope > img.bg, :scope > canvas, :scope > img.hudl', st).forEach(l => {
        if (!l.getClientRects().length || (l.tagName === 'IMG' && !l.naturalWidth)) return;
        const r = (l.tagName === 'IMG' ? l.naturalWidth : l.width) / sw;
        c.drawImage(l, (x - w / 2 / k) * r, (y - h / 2 / k) * r, w / k * r, h / k * r, 0, 0, w, h);
      });
    });
    pulse();
  }
  // .inset[data-at="x,y"][data-zoom][data-size]: the img's crop round (x, y), drawn zoom times
  // over into a canvas of data-size; a canvas.fx inside gets the same size, for drawing over it.
  function wireInsets() {
    $$('.inset.live[data-at]').forEach(box => { if (!box.querySelector('canvas.zoom')) wireLive(box); });
    $$('.inset[data-at]:not(.live)').forEach(box => {
      const img = box.querySelector('img');
      if (!img || box.querySelector('canvas.zoom')) return;
      const [w, h] = (box.dataset.size || '720x360').split('x').map(Number);
      const [x, y] = box.dataset.at.split(',').map(Number);
      const k = Number(box.dataset.zoom || 4);
      const cv = document.createElement('canvas');
      cv.className = 'zoom'; cv.width = w; cv.height = h; box.prepend(cv);
      $$('canvas.fx', box).forEach(c => { if (!c.hasAttribute('width')) { c.width = w; c.height = h; } });
      const draw = () => {
        const c = cv.getContext('2d');
        c.imageSmoothingQuality = 'high';
        c.drawImage(img, x - w / 2 / k, y - h / 2 / k, w / k, h / k, 0, 0, w, h);
      };
      if (img.complete && img.naturalWidth) draw(); else img.addEventListener('load', draw, on);
    });
  }

  function wireCompare() {
    $$('.compare').forEach(c => {
      const imgs = $$('img', c);
      if (imgs.length !== 2 || c.querySelector('.cbox')) return;
      const box = document.createElement('div'); box.className = 'cbox';
      imgs.forEach(i => box.appendChild(i));
      box.insertAdjacentHTML('beforeend', '<i class="cline"></i><input type="range" min="0" max="100" value="50">');
      const labs = document.createElement('div'); labs.className = 'clabs';
      [`◂ ${c.dataset.before || 'TODAY'}`, `${c.dataset.after || 'MOCK-UP'} ▸`].forEach(t => {
        const b = document.createElement('button'); b.type = 'button'; b.textContent = t; labs.appendChild(b);
      });
      c.append(box, labs);
      const r = box.querySelector('input');
      r.setAttribute('aria-label', `${c.dataset.before || 'TODAY'} versus ${c.dataset.after || 'MOCK-UP'}`);
      const at = v => { r.value = v; box.style.setProperty('--at', v + '%'); };
      r.oninput = () => at(r.value);
      const [b0, b1] = $$('button', labs);
      b0.onclick = () => at(100); b1.onclick = () => at(0);
    });
  }

  function wireStills() {
    let lb = null;
    $$('.stills img').forEach(img => img.addEventListener('click', () => {
      if (!lb) {
        lb = document.createElement('div'); lb.className = 'klight'; lb.innerHTML = '<img alt="">';
        lb.onclick = () => lb.classList.remove('on');
        document.body.appendChild(lb);
      }
      const big = lb.querySelector('img'); big.src = img.dataset.full || img.src; big.alt = img.alt;
      lb.classList.add('on');
    }, on));
    keymap.__escStills = () => { if (lb && lb.classList.contains('on')) { lb.classList.remove('on'); return true; } return false; };
  }

  // A polishing preview's tools (r1105 D1): THIS ROUND, AGAINST TODAY, CLOSE-UPS and MORE ANGLES, one at a time in the
  // preview's place. A tab is a way of looking, never a pick: it touches no question and travels nowhere.
  function wirePrevTools() {
    document.addEventListener('click', e => {
      const x = e.target.closest?.('.kqtools [data-qtool]');
      if (!x) return;
      const box = x.closest('.kqprev');
      $$(':scope > .kqtools [data-qtool]', box).forEach(b => b.setAttribute('aria-pressed', String(b === x)));
      $$(':scope > .kqtp', box).forEach(p => { p.hidden = p.dataset.qtp !== x.dataset.qtool; });
      fit();
    }, on);
  }
  // A film preview (r1105 D1) still starts looping and muted, and gets play / pause and a scrub line under it. A script
  // run again builds the line afresh, since the old one's listeners went with the old run.
  function wireFilms() {
    $$('.kqprev video').forEach(v => {
      const old = v.nextElementSibling;
      const bar = document.createElement('div'), btn = document.createElement('button'), r = document.createElement('input'),
        at = document.createElement('span');
      bar.className = 'kqfilm'; btn.type = 'button'; r.type = 'range'; r.min = '0'; r.max = '1000'; r.value = '0';
      r.setAttribute('aria-label', 'Scrub the film');
      bar.append(btn, r, at);
      if (old && old.classList.contains('kqfilm')) old.replaceWith(bar); else v.after(bar);
      const sec = s => `${(Number.isFinite(s) ? s : 0).toFixed(1)} s`;
      const draw = () => {
        btn.textContent = v.paused ? '▶ PLAY' : '❚❚ PAUSE'; btn.setAttribute('aria-pressed', String(!v.paused));
        if (v.duration && document.activeElement !== r) r.value = String(Math.round(v.currentTime / v.duration * 1000));
        at.textContent = `${sec(v.currentTime)} / ${sec(v.duration)}`;
      };
      btn.addEventListener('click', () => { if (v.paused) v.play().catch(() => {}); else v.pause(); }, on);
      r.addEventListener('input', () => { v.pause(); if (v.duration) v.currentTime = r.value / 1000 * v.duration; draw(); }, on);
      ['play', 'pause', 'timeupdate', 'loadedmetadata', 'seeked'].forEach(k => v.addEventListener(k, draw, on));
      draw();
    });
  }

  // pagekit's figure() of a clip leaves .kvid[data-video] for its <video>, and sound() a button[data-sound] that plays
  // its clip and stops it on a second press. A script run again finds them filled and leaves them.
  function wireClips() {
    $$('.kvid[data-video]').forEach(b => { if (!b.firstChild) b.replaceChildren(videoEl(b.dataset.video)); });
    const playing = new Map();
    document.addEventListener('click', e => {
      const b = e.target.closest('button[data-sound]');
      if (!b) return;
      const was = playing.get(b);
      if (was) { was.stop(0.08); return; }
      b.classList.add('on');
      playing.set(b, playClip(b.dataset.sound, { onend: () => { playing.delete(b); b.classList.remove('on'); } }));
    }, on);
  }

  // Hosted, an ask goes to the board's shell, which sends it to the thread; standalone (a local
  // check) it copies its text.
  const ASKS = {
    more: ['Tell me more', 'Explain this item in chat: background, context, why it is here.'],
    clarify: ['Clarify', "I don't follow it. Break this item down on the page, step by step, and tell me in chat when it's up."],
    context: ['Show me in context', 'Show this item in context on the page: drawn into the app at real size, or animated if it moves.'],
    animate: ['Animate', 'Turn this picture into a short animation on the page, from real frames of the app where possible.'],
  };
  const pageName = () => document.title.trim() || 'Mock-up';
  // A prototype's round says its phase (pagekit Page(phase=), README: Two phases); a page without one has none.
  const phaseOf = () => document.querySelector('meta[name="mock-phase"]')?.content || null;
  function flash(btn, t) {
    const ok = btn.parentElement.querySelector('.ok');
    if (!ok) return;
    ok.textContent = t; clearTimeout(ok.h); ok.h = setTimeout(() => ok.textContent = '', 3200);
  }
  async function fallback(btn, text, why) {
    try { await navigator.clipboard.writeText(text); flash(btn, `${why}COPIED · PASTE IT IN THE CHAT`); }
    catch (e) { flash(btn, `${why}${text}`); }
  }
  function ask(btn) {
    const it = btn.closest('[data-item]');
    const k = btn.dataset.ask;
    const fb = k === 'animate' && it.querySelector('.flip');
    if (fb) return flipPlay(fb, true);
    const text = `${pageName()} · ${itemTitle(it)}\n${ASKS[k][0]}: ${ASKS[k][1]}`;
    if (HOSTED) return post('ask', { item: it.dataset.item, name: itemName(it), ask: k, words: ASKS[k][0], text });
    fallback(btn, text, '');
  }
  function wireItems() {
    $$('[data-item]').forEach(it => {
      const row = it.matches('tr');
      // An Ideas or ideation question's label is its own Q chip, and its ideas' chips hold their labels.
      if (!it.querySelector('.ilabel') && !it.matches('.kigroup, .kqb')) {
        const l = document.createElement('b'); l.className = 'ilabel'; l.textContent = it.dataset.item;
        const h = itemHead(it);
        if (h) h.prepend(l, ' '); else it.prepend(l);
      }
      const keys = (it.dataset.asks ?? 'more').split(/\s+/).filter(k => ASKS[k]);
      if (keys.length && !it.querySelector('.kasks')) {
        const box = document.createElement('span'); box.className = 'kasks';
        keys.forEach(k => {
          const b = document.createElement('button');
          b.className = 'kbtn kask'; b.type = 'button'; b.dataset.ask = k; b.textContent = ASKS[k][0];
          box.append(b);
        });
        const ok = document.createElement('span'); ok.className = 'ok'; box.append(ok);
        (row ? it.lastElementChild : (HOSTED && it.querySelector('.pickrow:not([hidden])')) || it.querySelector('.body') || it).append(box);
      }
    });
  }
  // A stat table: a cell with data-was="120" that now says 140 shows "120 → 140", marked. With
  // data-pick-rows each labelled row gets its own Keep / Change / Drop.
  function wireStats() {
    $$('table.stats').forEach(t => {
      if (t.kstats) return;
      t.kstats = true;
      if (!t.parentElement.matches('.statbox')) {
        const box = document.createElement('div'); box.className = 'statbox';
        t.before(box); box.append(t);
      }
      $$('td[data-was]', t).forEach(td => {
        const now = td.textContent.trim();
        if (now === td.dataset.was.trim()) return;
        td.classList.add('changed');
        const was = document.createElement('s'); was.textContent = td.dataset.was;
        td.prepend(was, ' → ');
      });
      if (!t.hasAttribute('data-pick-rows')) return;
      const head = t.querySelector('thead tr');
      if (head) { const th = document.createElement('th'); th.textContent = 'PICK'; head.append(th); }
      $$('tbody tr', t).forEach(tr => {
        const td = document.createElement('td');
        if (tr.dataset.item) {
          const seg = document.createElement('div'); seg.className = 'seg';
          seg.dataset.pick = `row-${tr.dataset.item.toLowerCase()}`; seg.dataset.verdict = '';
          td.append(seg);
        }
        tr.append(td);
      });
    });
  }

  // The round banner: what changed since the last round, by label. Each label scrolls to its item,
  // and the item gets a CHANGED / NEW tag.
  function wireRound() {
    $$('.round[data-round]').forEach(b => {
      if (b.kround) return;
      b.kround = true;
      const head = document.createElement('div'); head.className = 'roundhead';
      const n = document.createElement('b'); n.textContent = `ROUND ${b.dataset.round}`;
      head.append(n);
      [['changed', 'CHANGED'], ['new', 'NEW'], ['dropped', 'GONE']].forEach(([k, word]) => {
        const labels = (b.dataset[k] || '').split(/\s+/).filter(Boolean);
        if (!labels.length) return;
        const g = document.createElement('span'); g.className = `rgroup r-${k}`;
        g.append(word);
        labels.forEach(l => {
          const it = document.querySelector(`[data-item="${CSS.escape(l)}"]`);
          const chip = document.createElement(it ? 'button' : 'span');
          chip.className = 'rchip'; chip.textContent = l;
          if (it) {
            chip.type = 'button';
            chip.addEventListener('click', () => it.scrollIntoView({ behavior: 'smooth', block: 'center' }), on);
            if (k !== 'dropped' && !it.querySelector('.tag.rtag')) {
              const tag = document.createElement('span'); tag.className = `tag rtag r-${k}`; tag.textContent = word;
              const h = itemHead(it);
              if (h && !it.matches('tr')) h.after(tag); else (h || it).append(tag);
              it.classList.add(`k-${k}`);
            }
          }
          g.append(' ', chip);
        });
        head.append(g);
      });
      b.prepend(head);
    });
  }

  // A player for a scripted animation: play once to the end, pause, speeds, a scrub bar and a
  // caption per phase. draw(t) gets the time in seconds; phases are [[t, 'caption'], ...].
  function player(host, o = {}) {
    host = typeof host === 'string' ? document.querySelector(host) : host;
    const len = o.length || 10;
    const speeds = o.speeds || [1];
    const phases = o.phases || [];
    let t = 0, speed = o.speed || speeds[0], playing = false, tok = 0;
    host.classList.add('player');
    host.innerHTML = '<button class="kbtn pplay" type="button"></button><span class="pspeeds"></span><input class="pscrub" type="range" min="0" step="any" aria-label="Time"><span class="ptime"></span><p class="pcap"></p>';
    const btn = host.querySelector('.pplay'), scrub = host.querySelector('.pscrub');
    const time = host.querySelector('.ptime'), cap = host.querySelector('.pcap'), sp = host.querySelector('.pspeeds');
    scrub.max = String(len);
    cap.hidden = !phases.length;
    const fmt = s => len >= 60 ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}` : `${s.toFixed(1)} S`;
    const speedBtns = speeds.length > 1 ? speeds.map(v => {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'kbtn'; b.textContent = `${v}×`;
      b.addEventListener('click', () => { speed = v; bar(); }, on);
      sp.append(b); return [v, b];
    }) : [];
    function bar() {
      btn.textContent = playing ? '❚❚ PAUSE' : t >= len ? '↻ AGAIN' : '▶ PLAY';
      speedBtns.forEach(([v, b]) => b.setAttribute('aria-pressed', String(v === speed)));
    }
    function show() {
      scrub.value = String(t);
      time.textContent = `${fmt(t)} / ${fmt(len)}`;
      const ph = phases.filter(p => p[0] <= t).pop();
      cap.textContent = ph ? ph[1] : '';
      if (o.draw) o.draw(t);
      pulse();
    }
    function play() {
      if (t >= len) t = 0;
      playing = true;
      const k = ++tok;
      let last = performance.now();
      const tick = now => {
        if (run.signal.aborted || !playing || k !== tok) return;
        t = Math.min(len, t + Math.max(0, now - last) / 1000 * speed); last = now;
        show();
        if (t >= len) { playing = false; bar(); return; }
        requestAnimationFrame(tick);
      };
      bar(); requestAnimationFrame(tick);
    }
    function pause() { playing = false; bar(); }
    function seek(v) { t = Math.max(0, Math.min(len, v)); show(); bar(); }
    btn.addEventListener('click', () => (playing ? pause() : play()), on);
    scrub.addEventListener('input', () => { playing = false; seek(Number(scrub.value)); }, on);
    seek(o.start || 0);
    // The stage's canvases are sized when the kit starts, which clears them: draw again then.
    ready(show);
    return { play, pause, seek, get t() { return t; }, get playing() { return playing; } };
  }

  // Picks and the note survive a republish (a Clarify or Show me in context answer reloads the
  // page): kept per viewer in localStorage, keyed by the title, the h1 and the round banner's round,
  // so a new round starts clean.
  const saveKey = () => `mock-picks:${pageName()}|${(document.querySelector('h1')?.textContent || '').trim()}|${document.querySelector('.round[data-round]')?.dataset.round || ''}${phaseOf() ? '|' + phaseOf() : ''}`;
  function save() {
    try {
      const s = {};
      pickers().forEach(p => { s[p.key] = state[p.key]; });
      localStorage.setItem(saveKey(), JSON.stringify({ s }));
    } catch (e) { /* storage blocked: the picks just are not kept */ }
  }
  function restore() {
    let d = null;
    try { d = JSON.parse(localStorage.getItem(saveKey()) || 'null'); } catch (e) { return; }
    if (!d || typeof d !== 'object') return;
    pickers().forEach(p => {
      if (!d.s || !(p.key in d.s)) return;
      const v = d.s[p.key];
      const open = v === '' && document.querySelector(`.seg[data-pick="${p.key}"][data-verdict]`);
      if (p.kind === 'tog' ? typeof v === 'boolean' : open || p.values.includes(v)) state[p.key] = v;
    });
  }

  // ---- hosted on the board. The page runs in a sandboxed frame (no same origin, no storage) and
  // talks to the board's shell only by postMessage (README: Hosted pages has every message):
  //   to the shell   ready {v, title, round, items}, state {picks, state, notes, parts, summary,
  //                  picked, total, focus, questions, q, adds}, ask {item, name, ask, words, text}, mic {item, key},
  //                  key {key}, act {q, act, text} (only until round)
  //   from the shell restore {state, notes, parts, questions, adds}, note {item, text}, listen {item|null}, mic {why},
  //                  asked {item, ask}, goto {q}, sent {q, act, say}, round. parts: each Mock.hostPart component's own state.
  const notes = {};
  const hostParts = {};
  let lastItem = null;
  const post = (type, o = {}) => { if (window.parent !== window) window.parent.postMessage({ mockkit: 1, type, ...o }, '*'); };
  const roundOf = () => document.querySelector('.round[data-round]')?.dataset.round || document.querySelector('meta[name="mock-round"]')?.content || null;
  const labelled = () => $$('[data-item]').filter(it => it.dataset.item);
  const hostItems = () => labelled().map(it => ({ label: it.dataset.item, name: itemName(it) }));
  const noteOf = label => document.querySelector(`.knline [data-note="${CSS.escape(label)}"], .kqwords [data-note="${CSS.escape(label)}"]`);
  // Dictation writes into the note being typed in; with none, the item last picked on; else the first.
  function noteItem() {
    const f = document.activeElement;
    if (f && f.dataset && f.dataset.note) return f.dataset.note;
    return lastItem || labelled()[0]?.dataset.item || null;
  }
  const MIC = '<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="5.5" y="1.5" width="5" height="8" rx="2.5"/><path d="M3 7.5a5 5 0 0 0 10 0M8 12.5v2.5"/></svg><kbd>⌘D</kbd>';
  function fitNote(ta) { ta.style.height = 'auto'; ta.style.height = ta.scrollHeight + 'px'; }
  function showNote(label) {
    const ta = noteOf(label);
    if (!ta) return;
    if (ta.value !== (notes[label] || '')) { ta.value = notes[label] || ''; fitNote(ta); }
    ta.closest('.ninp').classList.toggle('has', !!ta.value.trim());
  }
  // An open question's row of buttons stays its last line, under the note line put after it.
  const qRowLast = it => { const r = it.matches('.kqb') && it.querySelector(':scope > .kqrow'); if (r) it.append(r, ...it.querySelectorAll(':scope > .kqwords.close')); };
  // One note line under each labelled item: under a pitch's pick row, at the end of a note card, or
  // in a row of its own under a table row. Components that redraw their rows get them back here.
  function wireNotes() {
    labelled().forEach(it => {
      const label = it.dataset.item;
      // An item can hold others (an Ideas question holds its ideas): its own line is the one no inner item owns.
      const had = it.matches('tr') ? it.nextElementSibling?.matches('.knrow') && it.nextElementSibling
        : [...it.querySelectorAll('.knline')].find(l => l.closest('[data-item]') === it);
      if (had) {
        // An item that changes what it is (the size lineup's dock) keeps one line, for the item it is now.
        const ta = had.querySelector('[data-note]');
        if (ta.dataset.note !== label) { ta.dataset.note = label; ta.placeholder = `Type or dictate a note on ${label}…`; had.querySelector('[data-mic]').dataset.mic = label; showNote(label); }
        return;
      }
      const line = document.createElement('div'); line.className = 'knline';
      const tag = document.createElement('span'); tag.textContent = it.matches('.kigroup, .kqb') ? 'OVERALL' : 'NOTE';
      const box = document.createElement('div'); box.className = 'ninp';
      const ta = document.createElement('textarea');
      ta.rows = 1; ta.dataset.note = label;
      ta.placeholder = it.dataset.general !== undefined ? 'An overall note, or "none of these"…'
        : it.matches('.kigroup') ? `A note on ${label} as a whole, whichever ideas stay on…` : it.matches('.kqb') ? `A note on ${label} as a whole…` : `Type or dictate a note on ${label}…`;
      ta.setAttribute('aria-label', `Note on ${itemTitle(it)}`);
      const mic = document.createElement('button');
      mic.type = 'button'; mic.className = 'mic'; mic.dataset.mic = label; mic.title = 'Dictate (⌘D)';
      mic.setAttribute('aria-label', `Dictate a note on ${label}`);
      mic.innerHTML = MIC;
      box.append(ta, mic); line.append(tag, box);
      if (it.matches('tr')) {
        const tr = document.createElement('tr'); tr.className = 'knrow';
        const td = document.createElement('td'); td.colSpan = it.children.length; td.append(line); tr.append(td);
        it.after(tr);
      } else (it.querySelector(':scope > .body') || it).append(line);
      qRowLast(it);
      showNote(label);
    });
  }
  function hostState() {
    let picked = 0, total = 0;
    const line = [];
    labelled().forEach(it => {
      // A question and the items in it say their picks in its own line (qSay); a note on either still says so.
      const l = it.dataset.item, ps = it.closest('.kqb[data-q]') ? [] : pickersOf(it), says = ps.map(p => say(p.key)).filter(Boolean);
      if (ps.length) { total++; if (says.length) picked++; line.push(`${l} ${says.length ? says.join(', ') : 'not picked yet'}`); }
      else if ((notes[l] || '').trim()) line.push(`${l} note`);
    });
    // A choice outside every item (a page's LAYOUT row) says its words too, as the copy box's format does:
    // a send carried "D1 Keep … D7 Keep" and lost Mark's look B, which only the send's state held (11-25).
    pickers().forEach(p => {
      const el = document.querySelector(p.kind === 'tog' ? `.tog[data-pick="${p.key}"]` : `.seg[data-pick="${p.key}"]`);
      const w = el && !el.closest('[data-item]') ? say(p.key) : '';
      if (w) line.push(w);
    });
    const parts = {};
    Object.entries(hostParts).forEach(([n, pt]) => {
      parts[n] = pt.get();
      // A tool open in a question (q.tool()) counts and says its line with that question, not beside it.
      if (!pt.label || document.querySelector(`.kqtool[data-qpart="${CSS.escape(n)}"]`)?.closest('.kqb[data-q]')) return;
      const w = pt.said ? pt.said() : '';
      total++; if (w) picked++;
      line.push(`${pt.label} ${w || 'not changed yet'}`);
    });
    // Each open question counts once, answered once it has a button lit (or Not what I meant, or Close question); a
    // question reopened on the page counts as open.
    qLive().forEach(b => { const w = qSay(b.dataset.q); total++; if (w) picked++; line.push(`${b.dataset.q} ${w || 'not answered yet'}`); });
    qAdds.forEach(t => line.push(`add a question: "${t}"`));
    const s = {};
    pickers().forEach(p => { s[p.key] = state[p.key]; });
    const said = Object.fromEntries(Object.entries(notes).filter(([k, v]) => v.trim() && !k.includes(':')));
    const out = { picks: picksText(), state: s, notes: said, parts, summary: line.join(' · '), picked, total, focus: noteItem() };
    if (qBlocks().length) Object.assign(out, { questions: qState(), q: qFocus, adds: [...qAdds] });
    return out;
  }
  let tellT = 0;
  function tellShell() {
    if (!started || tellT) return;
    tellT = setTimeout(() => { tellT = 0; if (!run.signal.aborted) post('state', hostState()); }, 60);
  }
  function wireHost() {
    document.documentElement.classList.add('khosted');
    wireNotes();
    document.addEventListener('input', e => {
      const l = e.target.dataset && e.target.dataset.note;
      if (!l) return;
      notes[l] = e.target.value; fitNote(e.target); showNote(l); lastItem = l; tellShell();
    }, on);
    document.addEventListener('focusin', e => { const l = e.target.dataset && e.target.dataset.note; if (l) { lastItem = l; tellShell(); } }, on);
    document.addEventListener('click', e => {
      const m = e.target.closest('[data-mic]');
      if (m) { lastItem = m.dataset.mic; post('mic', { item: m.dataset.mic }); return; }
      const it = e.target.closest('[data-item]');
      if (it && it.dataset.item && e.target.closest('.seg[data-pick] button, .tog[data-pick]')) { lastItem = it.dataset.item; tellShell(); }
    }, on);
    // A component that redraws its rows (perf's scene table) drops their note lines: put them back.
    let queued = false;
    const mo = new MutationObserver(() => {
      if (queued) return;
      queued = true;
      requestAnimationFrame(() => { queued = false; if (!run.signal.aborted) wireNotes(); });
    });
    mo.observe(document.body, { childList: true, subtree: true });
    run.signal.addEventListener('abort', () => mo.disconnect());
    addEventListener('message', e => {
      const d = e.data;
      if (e.source !== window.parent || !d || d.mockshell !== 1) return;
      if (d.type === 'restore') {
        const ps = pickers();
        Object.entries(d.state || {}).forEach(([k, v]) => {
          const p = ps.find(x => x.key === k);
          const open = v === '' && document.querySelector(`.seg[data-pick="${CSS.escape(k)}"][data-verdict]`);
          if (p && (p.kind === 'tog' ? typeof v === 'boolean' : open || p.values.includes(v))) state[k] = v;
        });
        Object.entries(d.notes || {}).forEach(([l, v]) => { if (typeof v === 'string') notes[l] = v; });
        qPartsQuiet = true;
        Object.entries(d.parts || {}).forEach(([n, v]) => { try { hostParts[n]?.set(v); } catch (err) { /* a part the page no longer has */ } });
        qPartsQuiet = false; qParts();
        qRestore(d.questions, d.adds);
        render('restore');
        labelled().forEach(it => showNote(it.dataset.item));
      } else if (d.type === 'note' && typeof d.text === 'string' && d.item) {
        notes[d.item] = d.text; lastItem = d.item; showNote(d.item);
        const qid = String(d.item).split(':')[0];
        if (qs[qid]) qChanged(qid); else tellShell();
      } else if (d.type === 'listen') {
        $$('.knline .ninp, .kqwords .ninp').forEach(b => {
          const on = !!d.item && b.querySelector('[data-note]').dataset.note === d.item;
          b.classList.toggle('live', on); b.querySelector('.mic').classList.toggle('on', on);
        });
        if (d.item) noteOf(d.item)?.closest('.knline').scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      } else if (d.type === 'mic') {
        $$('.knline .mic, .kqwords .mic').forEach(m => { m.classList.toggle('off', !!d.why); m.title = d.why || 'Dictate (⌘D)'; });
      } else if (d.type === 'round') {
        qRound = true; Object.keys(qs).forEach(qDraw); qAddsDraw();
      } else if (d.type === 'goto' && d.q) {
        qGoto(String(d.q));
      } else if (d.type === 'sent' && d.q) {
        qFold(String(d.q), String(d.act || ''), String(d.say || ''));
      } else if (d.type === 'asked' && d.item) {
        const it = document.querySelector(`[data-item="${CSS.escape(d.item)}"]`);
        it?.querySelector(`.kask[data-ask="${CSS.escape(d.ask || '')}"]`)?.classList.add('sent');
      }
    }, on);
  }


  // A flipbook: real frames of the app stacked in one tall picture (strip.py), played at their own rate.
  // A press plays it once and holds the last frame; Animate on its item does the same.
  function flipShow(fb, i) {
    const f = fb.kflip;
    f.i = Math.max(0, Math.min(f.n - 1, i));
    f.view.style.backgroundPosition = `0 ${f.n > 1 ? (f.i / (f.n - 1)) * 100 : 0}%`;
    f.time.textContent = `FRAME ${f.i + 1} / ${f.n} · ${(f.i / f.fps).toFixed(1)} S · ${f.fps} FPS`;
  }
  function flipBar(fb) {
    const f = fb.kflip;
    f.play.textContent = f.playing ? '❚❚ PAUSE' : '▶ PLAY';
  }
  function flipPlay(fb, fromStart) {
    const f = fb.kflip;
    if (!f) return;
    if (f.playing && !fromStart) { f.playing = false; flipBar(fb); return; }
    if (fromStart || f.i >= f.n - 1) flipShow(fb, 0);
    f.playing = true;
    const tok = ++f.tok;
    const t0 = performance.now();
    const i0 = f.i;
    const tick = now => {
      if (run.signal.aborted || !f.playing || tok !== f.tok) return;
      const i = Math.min(f.n - 1, i0 + Math.floor((now - t0) / 1000 * f.fps));
      flipShow(fb, i);
      if (i >= f.n - 1) { f.playing = false; flipBar(fb); return; }
      requestAnimationFrame(tick);
    };
    flipBar(fb);
    requestAnimationFrame(tick);
  }
  function wireFlips() {
    $$('.flip[data-src][data-frames]').forEach(fb => {
      if (fb.kflip) return;
      const n = Math.max(1, Number(fb.dataset.frames) || 1);
      const view = document.createElement('div');
      view.className = 'flipview'; view.setAttribute('role', 'img');
      view.setAttribute('aria-label', fb.dataset.alt || `${n} frames from the app`);
      view.style.backgroundImage = `url("${fb.dataset.src}")`;
      view.style.backgroundSize = `100% ${n * 100}%`;
      const bar = document.createElement('div'); bar.className = 'flipbar';
      bar.innerHTML = '<button class="kbtn" type="button" data-flip="back" aria-label="Back one frame">◀</button><button class="kbtn" type="button" data-flip="play"></button><button class="kbtn" type="button" data-flip="fwd" aria-label="Forward one frame">▶</button><span class="fliptime"></span>';
      fb.prepend(view, bar);
      fb.kflip = { n, fps: Number(fb.dataset.fps) || 10, i: 0, tok: 0, playing: false, view, play: bar.querySelector('[data-flip="play"]'), time: bar.querySelector('.fliptime') };
      const img = new Image();
      img.onload = () => {
        view.style.aspectRatio = `${img.naturalWidth} / ${img.naturalHeight / n}`;
        view.style.maxWidth = `calc(var(--k-maxh) * ${img.naturalWidth / (img.naturalHeight / n)})`;
      };
      img.src = fb.dataset.src;
      flipShow(fb, 0); flipBar(fb);
    });
  }
  function flipButton(t) {
    const fb = t.closest('.flip');
    if (!fb || !fb.kflip) return;
    const f = fb.kflip;
    if (t.dataset.flip === 'play') return flipPlay(fb, false);
    f.playing = false; flipBar(fb);
    flipShow(fb, f.i + (t.dataset.flip === 'fwd' ? 1 : -1));
  }

  async function copy(btn) {
    const pre = document.querySelector('.picks pre');
    const ok = btn.parentElement.querySelector('.ok');
    const say = t => { if (ok) { ok.textContent = t; clearTimeout(ok.h); ok.h = setTimeout(() => ok.textContent = '', 2200); } };
    try { await navigator.clipboard.writeText(pre.textContent); say('COPIED'); }
    catch (e) {
      const r = document.createRange(); r.selectNodeContents(pre);
      const s = getSelection(); s.removeAllRanges(); s.addRange(r);
      say('SELECTED · PRESS ⌘C');
    }
  }

  let micDown = false;  // a ⌘D press posted to the shell and not yet let go
  function init() {
    stageOwn();
    wireStats(); wireRound();
    // Notes live on each item now (the board's send bar carries them), so an older page's notes box is taken out.
    $$('.picks textarea:not([data-note], [data-general-text])').forEach(t => { if (t.id) $$(`label[for="${CSS.escape(t.id)}"]`).forEach(l => l.replaceWith()); t.replaceWith(); });
    // A verdict starts with nothing picked, so an item the reviewer skips stays out of the picks.
    $$('.seg[data-verdict]').forEach(seg => {
      if (!seg.querySelector('button[data-v]')) seg.innerHTML = '<button data-v="keep">Keep</button><button data-v="change">Change</button><button data-v="drop">Drop</button>';
    });
    pickers().forEach(p => {
      claim(p.key);
      if (p.key in state) return;
      if (p.kind === 'tog') state[p.key] = document.querySelector(`.tog[data-pick="${p.key}"]`).getAttribute('aria-pressed') === 'true';
      else {
        const seg = document.querySelector(`.seg[data-pick="${p.key}"]`);
        const on = seg.querySelector('button[aria-pressed="true"]');
        state[p.key] = on ? on.dataset.v : seg.matches('[data-verdict]') ? '' : p.values[0];
      }
    });
    restore();
    document.addEventListener('click', e => {
      const t = e.target.closest('button, [data-set], [data-toast], [data-replay], [data-copy]');
      if (!t) return;
      if (t.matches('.seg[data-pick] button[data-v]')) {
        const seg = t.closest('.seg');
        const k = seg.dataset.pick;
        set(k, seg.matches('[data-verdict]') && state[k] === t.dataset.v ? '' : t.dataset.v);
      }
      else if (t.matches('.tog[data-pick]')) set(t.dataset.pick, !state[t.dataset.pick]);
      if (t.dataset.set) t.dataset.set.trim().split(/\s+/).forEach(kv => { const [k, v] = kv.split('='); set(k, v); });
      if (t.dataset.toast) toast(t.dataset.toast);
      if (t.hasAttribute('data-replay')) replay();
      if (t.hasAttribute('data-copy')) copy(t);
      if (t.hasAttribute('data-ask')) ask(t);
      if (t.hasAttribute('data-flip')) flipButton(t);
      if (t.dataset.back) back(t);
      if (t.matches('.kishow, .kion, .kilayout')) switchPress(t);
    }, on);
    document.addEventListener('keydown', e => {
      const t = e.target;
      // Cmd-D (Ctrl-D) starts and stops dictation wherever focus is in the page; the shell listens. The key held down
      // repeats, and a repeat is no second press: the shell reads letting go (`up`) as the end of a held dictation.
      if (HOSTED && (e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'd') { e.preventDefault(); if (!e.repeat) { micDown = true; post('mic', { item: noteItem(), key: true }); } return; }
      if (t.matches && t.matches('input, textarea, select, [contenteditable]')) { if (e.key === 'Escape') t.blur(); return; }
      if (e.key === 'Escape' && keymap.__escStills && keymap.__escStills()) return;
      // Esc the page does not use closes the board's panel.
      if (HOSTED && e.key === 'Escape' && !keymap.Escape) { post('key', { key: 'Escape' }); return; }
      const fn = keymap[e.key] || keymap[e.code];
      if (fn) { e.preventDefault(); fn(e); }
    }, on);
    // macOS sends no keyup for D while Cmd is down, so letting go of either key ends the hold.
    document.addEventListener('keyup', e => {
      if (!micDown || !['d', 'D', 'Meta', 'Control'].includes(e.key)) return;
      micDown = false; post('mic', { item: noteItem(), key: true, up: true });
    }, on);
    wireItems(); wireFlips(); wireGeneral(); wireIdeas(); wireSwitches(); wireQuestions();
    if (HOSTED) wireHost();
    wireStagebars(); wirePhone(); wireCompare(); wireStills(); wireInsets(); wireClips(); wirePrevTools(); wireFilms();
    addEventListener('resize', fit, on); fit();
    $$('.stage > img.hudl').forEach(i => { if (!i.complete) i.addEventListener('load', layout, on); });
    if (document.fonts) document.fonts.ready.then(() => { if (!run.signal.aborted) layout(); });
    render(null);
    started = true;
    readyQ.splice(0).forEach(fn => fn());
    if (HOSTED) { post('ready', { v: 1, title: pageName(), round: roundOf(), items: hostItems(), ...(phaseOf() ? { phase: phaseOf() } : {}) }); tellShell(); }
  }

  // ---- the two phases (README: Two phases). An idea card's canvas.kidraw[data-draw=K] is drawn every frame by the
  // function the page gave Mock.ideas({K: (c, t, w, h, ui) => ...}). A plain one is a 300 × 150 field scaled to the
  // canvas, sharp at any width. One over the real screen (data-field="WxH", in an idea's .kview) is that screen at
  // 1:1, cleared each frame so the still and the mock-up under it show, and ui is the mock-up's box. A card off
  // screen keeps its last frame; one that throws says so once and leaves the others running.
  const ideaDraws = {};
  const IW = 300, IH = 150;
  function wireIdeas() {
    const cvs = $$('canvas.kidraw');
    if (!cvs.length) return;
    const seen = new Set(cvs);
    if ('IntersectionObserver' in window) {
      const io = new IntersectionObserver(es => es.forEach(e => (e.isIntersecting ? seen.add(e.target) : seen.delete(e.target))));
      cvs.forEach(cv => io.observe(cv));
      run.signal.addEventListener('abort', () => io.disconnect());
    }
    const bad = new Set(), drawn = new Set();
    frame(t => cvs.forEach(cv => {
      const k = cv.dataset.draw, fn = ideaDraws[k];
      if (!fn) { if (!bad.has(k)) { bad.add(k); console.error(`idea draw "${k}" is not in Mock.ideas({...})`); } return; }
      const c = cv.getContext('2d');
      let fw = IW, fh = IH, ui = null;
      if (cv.dataset.field) {
        if (!seen.has(cv) && drawn.has(cv)) return;
        [fw, fh] = cv.dataset.field.split('x').map(Number);
        ui = cv.parentElement.querySelector('.kui');
        c.setTransform(1, 0, 0, 1, 0, 0);
        c.clearRect(0, 0, cv.width, cv.height);
      } else {
        const r = devicePixelRatio || 1, w = Math.max(1, Math.round(cv.clientWidth * r)), h = Math.round(w * IH / IW);
        if (!seen.has(cv) && cv.width === w) return;
        if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
        c.setTransform(w / IW, 0, 0, h / IH, 0, 0);
      }
      drawn.add(cv);
      c.save();
      try { fn(c, t, fw, fh, ui); } catch (e) { if (!bad.has(k)) { bad.add(k); console.error(`idea draw "${k}": ${e.message}`); } }
      c.restore();
    }));
  }
  // An Ideas question shows its ideas one at a time, big (r913: in a grid Mark could not tell which ideas were
  // variations of one thing). The row above the view switches what it shows (.kishow, TODAY first); each idea's switch
  // (.kion) turns it on. The ideas left on are the ones to go with: on is the pick yes, and once one idea of the
  // question is on, the others are no; Keep today (.kikeep) puts every idea on no; with none on and no Keep today they
  // are all unpicked. What is shown is not a pick. SIDE BY SIDE (.kilayout) lays every idea out at once instead.
  const ideaKeys = g => $$('.kion[data-on]', g).map(b => b.dataset.on);
  function showIdea(g, k) {
    g.dataset.shown = k;
    $$(':scope > .kigrid > [data-show], :scope > .kqlive > .kqstg > .kigrid > [data-show]', g).forEach(a => a.classList.toggle('kshown', a.dataset.show === k));
    $$('.kishow', g).forEach(b => b.setAttribute('aria-pressed', String(b.dataset.show === k)));
  }
  function syncSwitches() {
    $$('.kigroup').forEach(g => {
      const ks = ideaKeys(g);
      $$('.kion[data-on]', g).forEach(b => {
        const yes = state[b.dataset.on] === 'yes';
        b.setAttribute('aria-pressed', String(yes));
        b.closest('.kichip').classList.toggle('kon', yes);
        b.closest('.kichip').classList.toggle('kno', state[b.dataset.on] === 'no');
      });
      $$(':scope > .kigrid > .kidea', g).forEach(a => a.classList.toggle('kon', state[a.dataset.item.toLowerCase()] === 'yes'));
      const keep = g.querySelector('.kikeep');
      if (keep) { const k = ks.length > 0 && ks.every(x => state[x] === 'no'); keep.setAttribute('aria-pressed', String(k)); keep.closest('.kichip').classList.toggle('kon', k); }
    });
  }
  function switchPress(b) {
    if (b.matches('.kilayout')) {
      const box = b.closest('.kideas'), grid = !box.classList.contains('kgrid');
      box.classList.toggle('kgrid', grid); b.setAttribute('aria-pressed', String(grid));
      return fit();
    }
    const g = b.closest('.kigroup');
    if (!g) return;
    const show = b.closest('.kichip').querySelector('.kishow').dataset.show;
    if (b.matches('.kion')) {
      const ks = ideaKeys(g), on = new Set(ks.filter(x => state[x] === 'yes'));
      let to;
      if (b.dataset.on) {
        on.has(b.dataset.on) ? on.delete(b.dataset.on) : on.add(b.dataset.on);
        to = x => (on.size ? (on.has(x) ? 'yes' : 'no') : '');
      } else {
        const kept = ks.length > 0 && ks.every(x => state[x] === 'no');
        to = () => (kept ? '' : 'no');
      }
      ks.forEach(x => { claim(x); state[x] = to(x); });
      lastItem = g.dataset.item;
      render(ks[0]);
    }
    showIdea(g, show);
    if (g.closest('.kideas').classList.contains('kgrid')) g.querySelector(`:scope > .kigrid > [data-show="${CSS.escape(show)}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    fit();
  }
  function wireSwitches() {
    $$('.kigroup').forEach(g => {
      const first = g.querySelector(':scope > .kigrid > .kidea');
      showIdea(g, g.dataset.shown || (first ? first.dataset.show : 'today'));
      const row = g.querySelector('.kiswitch');
      if (!row) return;
      // Left and right on the row's buttons step through what the view shows.
      row.addEventListener('keydown', e => {
        if (!e.target.matches('.kishow') || !['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
        const all = $$('.kishow', row), i = all.indexOf(e.target), n = all[(i + (e.key === 'ArrowRight' ? 1 : all.length - 1)) % all.length];
        e.preventDefault(); e.stopPropagation(); n.focus(); switchPress(n);
      }, on);
    });
  }

  // ---- questions (README: Questions; r1021, r1043). Each .kqb[data-q] is one question in its state on the card. An
  // ideation question's option chips end in POLISH (picked) or drop: pressing a chip shows it, pressing the one on
  // show picks or unpicks it, and TODAY is shown, never picked. A polishing question lights one answer and one option
  // per finer choice; its preview shows the picture made for what is lit. Under each open question one row of buttons
  // says what Mark wants of it (IDEATE MORE / ANSWER, or IDEATE / POLISH MORE / BUILD): the likely one lit dashed from
  // his picks, solid once pressed. Nothing leaves the page until the round's one CONTINUE: hosted the board's bar sends
  // it from the state message; standalone the kit draws that bar itself, and it only says what it would send.
  const QW = { ideation: 'Ideation', polishing: 'Polishing', finalized: 'Finalized', closed: 'Closed' };
  const QBTN = { ideation: [['ideate', 'IDEATE MORE'], ['answer', 'ANSWER']], polishing: [['ideate', 'IDEATE'], ['polish', 'POLISH MORE'], ['build', 'BUILD']] };
  const qBtnWord = (st, k) => (QBTN[st] || QREOPEN[st] || []).find(([b]) => b === k)?.[1] || '';
  // An untouched polishing question lights nothing, so CONTINUE's first press stops on it (r1043, the coordinator's
  // rule until Mark answers the card's question; true would light BUILD on it as the approved capture showed).
  const Q_UNTOUCHED_BUILD = false;
  const qs = {};
  let qFocus = null, qHold = 0, qArmed = false;
  // The board that sends the round with one CONTINUE says so ({type: 'round'}); before it, Reopen and Add a question
  // go to the board at once as act, as the board of per-question sends takes them.
  let qRound = !HOSTED;
  const qAdds = [];
  const qBlocks = () => $$('.kqb[data-q]');
  const qBlock = id => document.querySelector(`.kqb[data-q="${CSS.escape(id)}"]`);
  const qOpen = () => qBlocks().filter(b => !b.classList.contains('kqsent') && (b.dataset.qstate === 'ideation' || b.dataset.qstate === 'polishing'));
  // The open questions and those reopened on the page: what the round's CONTINUE carries.
  const qLive = () => qBlocks().filter(b => !b.classList.contains('kqsent') && (qOpen().includes(b) || qs[b.dataset.q]?.reopen));
  // A finalized question reopens into polishing, a closed one into ideation; its row has that state's buttons
  // short of the one that would decide it again.
  const QREOPEN = { finalized: [['ideate', 'IDEATE'], ['polish', 'POLISH MORE']], closed: [['ideate', 'IDEATE MORE']] };
  const qMk = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const qMark = s => qMk('i', `qg q-${s}`);
  // An ideation question's options: its chips, or its options row (q.row('answer', ...), r1105) short of TODAY.
  const qOpts = b => [...$$('.kishow[data-qpick]', b).map(x => x.dataset.qpick),
    ...(b.dataset.qstate === 'ideation' ? $$('.seg[data-qc="answer"] [data-qo]:not([data-qo="today"])', b).map(x => x.dataset.qo) : [])];
  const qChoices = b => $$('.seg[data-qc]:not([data-qc="answer"])', b);
  // The kit's own pickers inside a question (r1105): its finer choices (rows as ch, toggles in ch as on/off, sliders as
  // val), what LOOKING AT shows (view, never an answer) and each part's Keep / Change / Drop (verd, unjudged absent).
  const qOn = seg => (seg.querySelector('[aria-pressed="true"]') || seg.querySelector('[data-qo]'))?.dataset.qo;
  const qRanges = b => $$('.kqrange[data-qr]', b);
  const qParted = b => $$('.seg[data-qverd]', b).map(x => x.dataset.qverd);
  const qTools = b => $$('.kqtool[data-qpart]', b).map(x => x.dataset.qpart);
  function qFinerInit(b) {
    const ch = Object.fromEntries(qChoices(b).map(seg => [seg.dataset.qc, qOn(seg)]));
    $$('[data-qtog]', b).forEach(x => { ch[x.dataset.qtog] = x.getAttribute('aria-pressed') === 'true' ? 'on' : 'off'; });
    return { ch, val: Object.fromEntries(qRanges(b).map(r => [r.dataset.qr, Number(r.querySelector('input').value)])),
      view: Object.fromEntries($$('.seg[data-qv]', b).map(seg => [seg.dataset.qv, (seg.querySelector('[aria-pressed="true"]') || seg.querySelector('[data-qvo]'))?.dataset.qvo])),
      verd: {}, shown: 'today' };
  }
  const qNum = v => String(Math.round(v * 1e6) / 1e6);
  // Each finer choice as words, in page order: "len 2 ship lengths", "plow on", "gap 0.3 u (was 0.45)", "R1 drop".
  function qFiner(b, q, nm = qName) {
    return $$('.seg[data-qc]:not([data-qc="answer"]), [data-qtog], .kqrange[data-qr], .seg[data-qverd]', b).map(x => {
      const t = (x.dataset.qtitle || x.dataset.qc || x.dataset.qtog || x.dataset.qr || '').toLowerCase();
      if (x.dataset.qc) return `${t} ${nm(x, q.ch[x.dataset.qc])}`;
      if (x.dataset.qtog) return `${t} ${q.ch[x.dataset.qtog]}`;
      if (x.dataset.qr) {
        const v = q.val[x.dataset.qr], u = x.dataset.unit ? ` ${x.dataset.unit}` : '', was = Number(x.dataset.today);
        return `${t} ${qNum(v)}${u}${v === was ? '' : ` (was ${qNum(was)})`}`;
      }
      const v = q.verd[x.dataset.qverd];
      return v ? `${x.dataset.qverd} ${v}` : '';
    }).filter(Boolean);
  }
  // The page's own pickers inside a question (r1131): a choice row or toggle placed with p.into(q), an item's verdict,
  // the keys a stage action in it sets. They travel as the question's said lines, keyed by the picker's key, so the
  // board files them under the question; Follow-up 2's e2e send carried Q3's TURN only as "beside the questions".
  const qOwn = (b, x) => x.closest('.kqb[data-q]') === b;
  function qPicks(b) {
    const keys = [], names = {};
    $$('.seg[data-pick], .tog[data-pick]', b).forEach(x => {
      if (!qOwn(b, x) || keys.includes(x.dataset.pick)) return;
      keys.push(x.dataset.pick);
      // an item's verdict speaks as the item ("V1 Keep"), its key being the label in lower case
      if (x.dataset.verdict !== undefined) names[x.dataset.pick] = x.closest('[data-item]')?.dataset.item || x.dataset.pick;
    });
    const all = new Set(pickers().map(p => p.key));
    $$('[data-set]', b).forEach(x => qOwn(b, x) && x.dataset.set.trim().split(/\s+/).forEach(kv => {
      const k = kv.split('=')[0];
      if (k && !all.has(k) && !keys.includes(k)) keys.push(k);
    }));
    return keys.map(k => [names[k] || k, say(k)]).filter(([, w]) => w);
  }
  // A part on Change holds the whole question (Mark's C1, r1105): POLISH MORE, and BUILD not pressable until none is.
  const qChange = (b, q) => qParted(b).filter(k => q.verd?.[k] === 'change');
  // What a question's picks are now, for when= and a page's draw code (Mock.q).
  function qPickOf(id, k) {
    const b = qBlock(id), q = qs[id];
    if (!b || !q) return undefined;
    if (k === 'answer') return q.state === 'ideation' ? (b.dataset.shown || 'today') : q.state === 'polishing' ? q.ans : q.picked?.[0];
    return q.ch?.[k] ?? q.val?.[k] ?? q.view?.[k];
  }
  const qName = (b, k) => { const x = b.querySelector(`[data-qo="${CSS.escape(k)}"], .kishow[data-qpick="${CSS.escape(k)}"]`); if (!x) return ''; const c = x.cloneNode(true); c.querySelectorAll('b, .kqtag, .qtoday').forEach(e => e.remove()); return c.textContent.trim(); };
  const qTitle = b => b.querySelector('h3')?.lastChild?.textContent?.trim() || '';
  // Not what I meant's and Close question's words live in notes under these keys (never an item's label, so the
  // state message leaves them out of notes and sends them in the question's back or close).
  const qKey = (id, w) => `${id}:${w}`;
  const qWords = (id, w) => (notes[qKey(id, w)] || '').trim();
  function qInit() {
    $$('.kqrow, .kqwords, .kqpending').forEach(x => x.remove());  // what a run before this one drew (a republish runs the scripts again)
    qBlocks().forEach(b => {
      const id = b.dataset.q, s = b.dataset.qstate;
      if (qs[id]) return;
      b.classList.remove('kqback', 'kqclose');
      if (s === 'ideation') {
        qs[id] = { state: s, picked: [], ...qFinerInit(b) };
        const first = b.querySelector(':scope > .kigrid > .kidea, :scope > .kqlive > .kqstg > .kigrid > .kidea');
        showIdea(b, b.dataset.shown || (first ? first.dataset.show : 'today'));
      } else if (s === 'polishing') {
        qs[id] = { state: s, ans: qOn(b.querySelector('.seg[data-qc="answer"]')), ...qFinerInit(b) };
      } else {
        qs[id] = { state: s, picked: (b.dataset.qpicked || '').split(' ').filter(Boolean), press: null, touched: false, reopen: false };
        b.classList.remove('kqreopen');
        const re = b.querySelector('[data-qact="reopen"]');
        if (re) { re.textContent = 'Reopen'; re.disabled = false; }
        const row = qMk('div', 'kqrow reopen'), read = qMk('span', 'read'), btns = qMk('span', 'btns');
        row.dataset.qrow = id; row.hidden = true;
        QREOPEN[s].forEach(([k, w]) => { const x = qMk('button', 'qbtn', w); x.type = 'button'; x.dataset.qbtn = k; btns.append(x); });
        row.append(read, qMk('span', 'sp'), btns);
        b.after(row);
        return;
      }
      // A question the thread suggests closing (r1095) comes with Close question lit and folds to its line: CONTINUE
      // closes it unless he presses Keep open.
      const sug = !!b.dataset.qsuggest;
      Object.assign(qs[id], { press: null, touched: false, inner: false, back: false, close: sug, sug, peek: false });
      const row = qMk('div', 'kqrow'), read = qMk('span', 'read'), btns = qMk('span', 'btns');
      row.dataset.qrow = id;
      QBTN[s].forEach(([k, w]) => { const x = qMk('button', 'qbtn', w); x.type = 'button'; x.dataset.qbtn = k; btns.append(x); });
      const close = qMk('button', 'qlink', 'Close question'); close.type = 'button'; close.dataset.qclose = '';
      const fold = qMk('button', 'qlink qrefold', 'Fold ▴'); fold.type = 'button'; fold.dataset.qrefold = ''; fold.hidden = true;
      row.append(read, qMk('span', 'sp'), btns, close, fold);
      const did = b.querySelector(':scope > .kqdid');
      b.append(row, qWordsBox(id, 'close', 'CLOSE QUESTION', 'Why close it? Type or dictate…'));
      if (did) did.after(qWordsBox(id, 'back', 'WHAT YOU MEANT', 'What did you mean? Type or dictate…'));
    });
  }
  function qWordsBox(id, w, tag, hint) {
    const box = qMk('div', `kqwords ${w}`), inp = qMk('div', 'ninp'), ta = qMk('textarea'), mic = qMk('button', 'mic');
    box.hidden = true;
    ta.rows = 1; ta.dataset.note = qKey(id, w); ta.dataset.qwords = w; ta.placeholder = hint; ta.setAttribute('aria-label', `${id}: ${tag.toLowerCase()}`);
    mic.type = 'button'; mic.dataset.mic = qKey(id, w); mic.title = 'Dictate (⌘D)'; mic.setAttribute('aria-label', `Dictate ${tag.toLowerCase()} on ${id}`);
    mic.innerHTML = MIC;
    inp.append(ta, mic); box.append(qMk('span', '', tag), inp);
    return box;
  }
  // The button the page lights from his picks (Mark's J4 picks, r1044): ideation with an option picked lights ANSWER
  // (with a note too), with none IDEATE MORE, which a pick inside it (a row, toggle, slider) then rides with: the board
  // refuses ANSWER with no option picked, so the whole round would not send; polishing lights BUILD, or POLISH MORE
  // with a note on the question.
  function qSug(id) {
    const q = qs[id];
    if (!q) return null;
    if (q.reopen) return q.state === 'finalized' ? 'polish' : 'ideate';
    if (q.state === 'ideation') return q.picked.length ? 'answer' : 'ideate';
    const b = qBlock(id), parts = b ? qParted(b) : [];
    if (q.state === 'polishing' && parts.length) {
      if (qChange(b, q).length) return 'polish';
      return parts.every(k => q.verd[k]) ? ((notes[id] || '').trim() ? 'polish' : 'build') : null;
    }
    if (q.state === 'polishing') return !q.touched && !Q_UNTOUCHED_BUILD ? null : (notes[id] || '').trim() ? 'polish' : 'build';
    return null;
  }
  const qBtn = id => { const q = qs[id]; return !q || q.back || q.close || ((q.state === 'finalized' || q.state === 'closed') && !q.reopen) ? null : q.press || qSug(id); };
  const qAnswered = id => { const q = qs[id]; return !!q && (q.back || q.close || !!qBtn(id)); };
  function qDraw(id) {
    const b = qBlock(id), q = qs[id];
    if (!b || !q) return;
    if (q.state === 'ideation') {
      const all = qOpts(b);
      $$('.kishow[data-qpick]', b).forEach(x => {
        const on = q.picked.includes(x.dataset.qpick), tag = x.querySelector('.kqtag');
        x.closest('.kichip').classList.toggle('kqon', on);
        if (tag) { tag.textContent = on ? 'POLISH' : 'drop'; tag.classList.toggle('go', on); }
      });
      $$('.seg[data-qc="answer"] [data-qo]', b).forEach(x => {
        x.setAttribute('aria-pressed', String(q.picked.includes(x.dataset.qo)));
        x.classList.toggle('qshown', x.dataset.qo === (b.dataset.shown || 'today'));
      });
      $$('.seg[data-qc]:not([data-qc="answer"])', b).forEach(seg => $$('[data-qo]', seg).forEach(x => x.setAttribute('aria-pressed', String(x.dataset.qo === q.ch[seg.dataset.qc]))));
      const n = b.querySelector('.kqcount');
      if (n) {
        const k = q.picked.length, nb = qMk('b', '', String(k));
        n.replaceChildren(nb, ` to polish · ${all.length - k} dropped${k ? '' : ' · press the option on show again to polish it'}`);
      }
    } else if (q.state === 'polishing') {
      const lit = { answer: q.ans, ...q.ch };
      $$('.seg[data-qc]', b).forEach(seg => $$('[data-qo]', seg).forEach(x => x.setAttribute('aria-pressed', String(x.dataset.qo === lit[seg.dataset.qc]))));
      // The picture made for what is lit, else the closest: fewest picks it contradicts, then most it matches.
      let best = null, bestS = null;
      $$('.kqprev', b).forEach(p => {
        const conds = (p.dataset.qwhen || '').split(' ').filter(Boolean).map(c => c.split('='));
        const miss = conds.filter(([k, v]) => lit[k] !== v).length, hit = conds.length - miss, sc = [miss, -hit];
        if (!bestS || sc[0] < bestS[0] || (sc[0] === bestS[0] && sc[1] < bestS[1])) { best = p; bestS = sc; }
      });
      $$('.kqprev', b).forEach(p => p.classList.toggle('kshown', p === best));
      const line = b.querySelector('.kqshow');
      if (line) {
        const out = ['Showing ', qMk('b', '', q.ans), ` ${qName(b, q.ans)}`];
        qChoices(b).forEach(seg => out.push(` · ${(seg.dataset.qtitle || seg.dataset.qc).toLowerCase()} `, qMk('b', '', qName(seg, q.ch[seg.dataset.qc]))));
        // A toggle beside the preview says its state too (Mark's E1 capture: `· fill bar on`).
        $$('[data-qtog]', b).forEach(x => out.push(` · ${(x.dataset.qtitle || x.dataset.qtog).toLowerCase()} `, qMk('b', '', q.ch[x.dataset.qtog] === 'on' ? 'on' : 'off')));
        line.replaceChildren(...out);
      }
    }
    if (q.state === 'ideation' || q.state === 'polishing') qFinerDraw(b, q);
    qRowDraw(id);
  }
  function qFinerDraw(b, q) {
    $$('[data-qtog]', b).forEach(x => x.setAttribute('aria-pressed', String(q.ch[x.dataset.qtog] === 'on')));
    qRanges(b).forEach(r => {
      const v = q.val[r.dataset.qr], inp = r.querySelector('input'), out = r.querySelector('output');
      if (Number(inp.value) !== v) inp.value = String(v);
      out.textContent = `${qNum(v)}${r.dataset.unit ? ` ${r.dataset.unit}` : ''}`;
      r.classList.toggle('kqmoved', v !== Number(r.dataset.today));
    });
    $$('.seg[data-qv]', b).forEach(seg => $$('[data-qvo]', seg).forEach(x => x.setAttribute('aria-pressed', String(x.dataset.qvo === q.view[seg.dataset.qv]))));
    $$('.seg[data-qverd]', b).forEach(seg => $$('[data-v]', seg).forEach(x => x.setAttribute('aria-pressed', String(x.dataset.v === q.verd[seg.dataset.qverd]))));
  }
  // The inline row, the did line and the words boxes: what is lit, and Not what I meant or Close question when on.
  function qRowDraw(id) {
    const b = qBlock(id), q = qs[id];
    if (!b || !q) return;
    if (q.state === 'finalized' || q.state === 'closed') return qReopenDraw(b, q);
    const row = b.querySelector(':scope > .kqrow');
    if (!row) return;
    const sug = qSug(id), btn = qBtn(id), read = row.querySelector('.read'), parts = qParted(b), chg = qChange(b, q);
    $$('[data-qbtn]', row).forEach(x => {
      const k = x.dataset.qbtn, solid = q.press === k, dashed = !q.press && sug === k;
      x.classList.toggle('on', solid); x.classList.toggle('sug', dashed);
      x.setAttribute('aria-pressed', String(solid || dashed));
      if (k === 'build') { x.disabled = chg.length > 0; x.classList.toggle('qoff', chg.length > 0); }
      if (k === 'answer') { const off = q.state === 'ideation' && !q.picked.length; x.disabled = off; x.classList.toggle('qoff', off); x.title = off ? 'Pick an option to answer with' : ''; }
    });
    const out = [];
    if (parts.length && !q.back && !q.close) {
      const drop = parts.filter(k => q.verd[k] === 'drop'), left = drop.length ? ` · ${drop.join(', ')} left out of the build` : '';
      if (chg.length) out.push(qMk('i', 'say', `${chg.join(', ')} on Change: the whole question goes round again; BUILD waits until no part is${left}`));
      else if (!parts.every(k => q.verd[k])) out.push(qMk('i', 'say wait', `judge each part: Keep, Change or Drop${left}`));
      else out.push(qMk('i', 'say', `${drop.length ? 'every other part kept' : 'every part kept'}${left}`));
    }
    if ((notes[id] || '').trim()) out.push(qMk('span', 'nt', '✎ your note on this question'));
    const prev = b.querySelector(':scope > .kqdid [data-qback]')?.dataset.qback;
    if (q.back) out.push(qMk('i', 'say', `goes back to ${(QW[prev] || 'where it was').toLowerCase()} with CONTINUE`));
    else if (q.close) out.push(qMk('i', 'say', q.sug ? 'closes with CONTINUE, as the thread suggests' : 'closes with CONTINUE'));
    else if (parts.length) { /* the parts' line above says it */ }
    else if (!btn) out.push(qMk('i', 'say wait', 'nothing lit yet: press one'));
    else if (!q.press) out.push(qMk('i', 'say', 'suggested from your picks'));
    read.replaceChildren(...out);
    row.querySelector('.btns').hidden = q.back || q.close;
    const cl = row.querySelector('[data-qclose]');
    cl.textContent = q.close ? (q.sug ? 'Keep open' : 'Keep it open') : 'Close question'; cl.hidden = q.back;
    b.querySelector(':scope > .kqwords.close').hidden = !q.close || q.sug;
    b.classList.toggle('kqfold', !!(q.sug && q.close));
    const bw = b.querySelector(':scope > .kqwords.back');
    if (bw) bw.hidden = !q.back;
    const bk = b.querySelector(':scope > .kqdid [data-qback]');
    if (bk) bk.textContent = q.back ? 'Keep it' : 'Not what I meant';
    b.classList.toggle('kqback', q.back); b.classList.toggle('kqclose', q.close);
    // Not what I meant shows the question back at the state it had before the thread's move, here on the page.
    const chip = b.querySelector(':scope > .qhd > .qst');
    if (chip) {
      const st = q.back && prev ? prev : q.state;
      chip.className = `qst q-${st}`; chip.replaceChildren(qMark(st), QW[st]);
    }
    qFoldDraw(b, q);
  }
  // A press of ANSWER or IDEATE MORE (ideation) or POLISH MORE folds the question to one quiet line (r1079, Mark's A4
  // and B1): a pink tick, its id and title, the button's word, then his picks and note. Only a press folds, never a
  // dashed suggestion; BUILD, a polishing IDEATE, Close question and Not what I meant leave it open. A tap on the line
  // opens it with the press kept (peek) and a Fold link in its row; a restored press comes back folded (G1). Nothing
  // of it is stored or sent: the board tells folded from the state message's btn and lit.
  const qFoldBtn = q => (q.state === 'ideation' && (q.press === 'answer' || q.press === 'ideate')) || (q.state === 'polishing' && q.press === 'polish');
  const qFolded = id => { const q = qs[id]; return !!q && qFoldBtn(q) && !q.peek && !q.back && !q.close; };
  // What is left on the round: an open question with no press, Not what I meant or Close question (r1079, Mark's E2);
  // a dashed suggestion is still left.
  const qLeft = b => { const q = qs[b.dataset.q]; return !!q && !q.press && !q.back && !q.close; };
  function qFoldSays(b, q) {
    const nm = (h, k) => { const x = h.querySelector(`[data-qo="${CSS.escape(k)}"], .kishow[data-qpick="${CSS.escape(k)}"]`); if (!x) return ''; const c = x.cloneNode(true); c.querySelectorAll('b, .kqtag, .ilabel, .qtoday').forEach(e => e.remove()); return c.textContent.trim(); };
    if (q.state === 'ideation') return [q.picked.length ? q.picked.map(k => `${k} ${nm(b, k)}`).join(' · ') : 'more ideas · nothing picked', ...qFiner(b, q, nm)].join(' · ');
    return [`${q.ans} ${nm(b, q.ans)}`, ...qFiner(b, q, nm)].join(' · ');
  }
  function qFoldDraw(b, q) {
    const id = b.dataset.q, on = qFolded(id), fl = b.querySelector(':scope > .kqrow [data-qrefold]');
    b.querySelector(':scope > .qtick')?.remove();
    b.classList.toggle('kqtick', on);
    if (fl) fl.hidden = !(q.peek && qFoldBtn(q) && !q.back && !q.close);
    if (!on) return;
    const word = qBtnWord(q.state, q.press), note = (notes[id] || '').trim(), title = qTitle(b);
    const line = qMk('div', 'qtick'), ans = qMk('span', 'ans', qFoldSays(b, q)), tick = qMk('i', 'tick', '✓'), car = qMk('i', 'car', '▾');
    if (note) ans.append(qMk('span', 'nt', ` ✎ ${note.length > 46 ? `${note.slice(0, 44)}…` : note}`));
    tick.setAttribute('aria-hidden', 'true'); car.setAttribute('aria-hidden', 'true');
    line.dataset.qopen = ''; line.tabIndex = 0; line.setAttribute('role', 'button'); line.setAttribute('aria-expanded', 'false');
    line.setAttribute('aria-label', `${id} ${title}: ${word}. Open the question`); line.title = 'Open the question again';
    line.append(tick, qMk('b', 'kq', id), qMk('span', 't', title), qMk('span', 'w', word), ans, car);
    b.append(line);
  }
  // The fold's motion (r1079, Mark's D3): the question shrinks to its line, then the page moves on to the next question
  // left, its top just under the frame's; none left, the line stays in view. Each tween ends on its own, unlike
  // Mock.frame, and stops when the page runs again; reduced motion jumps.
  const qStill = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const qEase = u => 1 - (1 - u) ** 3;
  function qTween(ms, fn, done) {
    const t0 = performance.now();
    const step = now => { if (run.signal.aborted) return; const u = Math.max(0, Math.min(1, (now - t0) / ms)); fn(qEase(u)); if (u < 1) requestAnimationFrame(step); else done(); };
    requestAnimationFrame(step);
  }
  function qScrollTo(y, ms, done) {
    const s = document.scrollingElement || document.documentElement, y0 = s.scrollTop, y1 = Math.max(0, Math.min(y, s.scrollHeight - innerHeight));
    if (Math.abs(y1 - y0) < 2 || qStill()) { s.scrollTop = y1; return done(); }
    qTween(ms, u => { s.scrollTop = y0 + (y1 - y0) * u; }, done);
  }
  function qSettle(b) {
    const s = document.scrollingElement || document.documentElement, at = e => e.getBoundingClientRect().top + s.scrollTop;
    const left = qOpen().filter(qLeft), next = left.find(x => b.compareDocumentPosition(x) & Node.DOCUMENT_POSITION_FOLLOWING) || left[0];
    const done = () => { qHold = 0; qWatch(); };
    if (next) return qScrollTo(at(next) - 12, 420, done);
    if (b.getBoundingClientRect().top < 12) return qScrollTo(at(b) - 12, 260, done);
    done();
  }
  function qFoldNow(b, touch = true) {
    const id = b.dataset.q, h0 = b.getBoundingClientRect().height;
    qHold = Date.now() + 2000;
    qChanged(id, touch);
    if (!qFolded(id)) return;
    const h1 = b.getBoundingClientRect().height, end = () => { b.style.height = b.style.overflow = ''; fit(); qSettle(b); };
    if (qStill()) return end();
    b.style.overflow = 'hidden'; b.style.height = `${h0}px`;
    qTween(220, u => { b.style.height = `${h0 + (h1 - h0) * u}px`; }, end);
  }
  function qUnfold(b) {
    const q = qs[b.dataset.q];
    if (!q) return;
    q.peek = true; qDraw(b.dataset.q); fit();
    b.querySelector(':scope > .kqrow [data-qbtn].on')?.focus({ preventScroll: true });
  }
  function qReopenDraw(b, q) {
    const row = b.nextElementSibling && b.nextElementSibling.matches('.kqrow.reopen') ? b.nextElementSibling : null, re = b.querySelector('[data-qact="reopen"]');
    b.classList.toggle('kqreopen', q.reopen);
    if (re && qRound) re.textContent = q.reopen ? 'Keep it' : 'Reopen';
    if (!row) return;
    row.hidden = !q.reopen;
    const sug = qSug(b.dataset.q);
    $$('[data-qbtn]', row).forEach(x => {
      const k = x.dataset.qbtn, solid = q.press === k, dashed = !q.press && sug === k;
      x.classList.toggle('on', solid); x.classList.toggle('sug', dashed); x.setAttribute('aria-pressed', String(solid || dashed));
    });
    row.querySelector('.read').replaceChildren(qMk('i', 'say', `reopens with CONTINUE${q.press ? '' : ' · suggested'}`));
  }
  // What a question's press says: in the summary, the copy text and the standalone bar.
  function qSay(id) {
    const b = qBlock(id), q = qs[id];
    if (!b || !q) return '';
    if (q.back) { const w = qWords(id, 'back'); return `not what I meant${w ? `: "${w}"` : ''}`; }
    if (q.close) { const w = qWords(id, 'close'); return `close question${q.sug ? ' (the thread suggests it)' : ''}${w ? `: "${w}"` : ''}`; }
    const btn = qBtn(id);
    if (!btn) return '';
    const word = qBtnWord(q.state, btn);
    if (q.reopen) return `reopen ${word}`;
    const tools = [...qPicks(b).map(([k, w]) => `${k} ${w}`), ...qTools(b).map(n => hostParts[n]?.said?.() || '').filter(Boolean)];
    if (q.state === 'ideation') return [q.picked.length ? `${word} ${q.picked.join(', ')}` : word, ...(btn === 'answer' ? qFiner(b, q) : []), ...tools].join('; ');
    if (btn === 'ideate') return word;
    return [`${word} ${q.ans}`, ...qFiner(b, q), ...tools].join('; ');
  }
  const qLines = () => qLive().map(b => `${b.dataset.q} ${qTitle(b)}: ${qSay(b.dataset.q) || 'not answered yet'}`);
  function qState() {
    return qBlocks().map(b => {
      const id = b.dataset.q, q = qs[id] || {}, btn = qBtn(id);
      const out = { id, state: b.dataset.qstate, picked: q.state === 'polishing' ? [q.ans] : [...(q.picked || [])], choices: { ...(q.ch || {}) },
        btn, touched: !!q.touched };
      // r1105: each only where the block has that kind of picker, so a page without them sends what it did.
      if (q.val && qRanges(b).length) out.values = { ...q.val };
      if (q.view && b.querySelector('.seg[data-qv]')) out.view = { ...q.view };
      const tools = qTools(b);
      if (tools.length) {
        out.parts = {}; out.said = {};
        tools.forEach(n => { const pt = hostParts[n]; if (!pt) return; out.parts[n] = pt.get(); out.said[n] = pt.said ? pt.said() || '' : ''; });
      }
      const picks = qPicks(b);
      if (picks.length) out.said = { ...Object.fromEntries(picks), ...(out.said || {}) };
      if (q.verd && qParted(b).length) out.verdicts = { ...q.verd };
      // The labels of items inside the block (an item(), a note, a cost chart with item=), so the board files his notes
      // on them under this question; its own options (idea tiles) it knows already, so a page without such items sends as before.
      const items = [...new Set($$('[data-item]', b).filter(it => it !== b && it.dataset.item && !it.classList.contains('kidea')).map(it => it.dataset.item))];
      if (items.length) out.items = items;
      if (btn) out.lit = q.press ? 'pressed' : 'suggested';
      if (q.back) out.back = { text: qWords(id, 'back') };
      if (q.close) out.close = { text: qWords(id, 'close'), ...(q.sug ? { suggested: true } : {}) };
      else if (q.sug && (q.state === 'ideation' || q.state === 'polishing')) out.keep = true;
      if (q.reopen) out.reopen = true;
      return out;
    });
  }
  // The round's last press: every open question on BUILD (or closed), so it says CONTINUE TO BUILD (Mark's W3).
  const qToBuild = () => { const o = qLive().map(b => b.dataset.q); return o.length > 0 && o.some(id => qBtn(id) === 'build') && o.every(id => qBtn(id) === 'build' || qs[id].close); };
  function qChanged(id, touch = true) {
    const q = qs[id], b0 = qBlock(id);
    if (q && touch && !q.touched) q.touched = true;
    if (q && q.press === 'build' && b0 && qChange(b0, q).length) q.press = null;
    if (q && q.press === 'answer' && q.state === 'ideation' && !q.picked.length) q.press = null;
    qArmed = false;
    qDraw(id); qBarDraw();
    if (q) qFollow(id);
    const b = qBlock(id); if (b && b.dataset.item) lastItem = b.dataset.item;
    if (HOSTED) tellShell(); else { const pre = document.querySelector('.picks pre'); if (pre) pre.textContent = picksText(); }
  }
  // A stage that reads a question's picks (when="Q1.answer=R2", Mock.q) follows each change to it.
  function qFollow(id) {
    whenAll();
    listeners.forEach(fn => fn(state, id));
    layout();
  }
  // A pick on anything else inside an open question (a choice row, a toggle, a verdict, a stage action, a part such as
  // a mixer, a cost chart or a number panel) answers it as much as a pick on its own options (r1112, research r1096:
  // those picks left the question untouched, so no button lit and it never counted). Ideation lights ANSWER only once an
  // option is picked: the board refuses ANSWER with none.
  function qInner(id) {
    const q = qs[id];
    if (!q || !(q.state === 'ideation' || q.state === 'polishing')) return;
    qChanged(id);
  }
  // A part hands its changes only to Mock.refresh, with no element: the question it is in is the one his last press,
  // key or typing was in. A part whose state did not change (a refresh at start, a restore) touches nothing.
  let qLastIn = null, qPartsQuiet = false;
  const qPartSeen = {};
  const qPartSnap = pt => { try { return JSON.stringify(pt.get()); } catch (err) { return null; } };
  function qParts() {
    Object.entries(hostParts).forEach(([n, pt]) => {
      const s = qPartSnap(pt);
      const own = document.querySelector(`.kqtool[data-qpart="${CSS.escape(n)}"]`)?.closest('.kqb[data-q]')?.dataset.q;
      if (!qPartsQuiet && (own || qLastIn) && n in qPartSeen && s !== qPartSeen[n]) qInner(own || qLastIn);
      qPartSeen[n] = s;
    });
  }
  function qChip(b, x) {
    const id = b.dataset.q, q = qs[id], k = x.dataset.show;
    if (k !== 'today' && b.dataset.shown === k && x.dataset.qpick) {
      q.picked = q.picked.includes(k) ? q.picked.filter(v => v !== k) : qOpts(b).filter(v => v === k || q.picked.includes(v));
    }
    showIdea(b, k);
    qChanged(id); fit();
  }
  function qOption(b, x) {
    const q = qs[b.dataset.q], c = x.closest('.seg[data-qc]').dataset.qc, k = x.dataset.qo;
    if (!q || !(q.state === 'polishing' || q.state === 'ideation')) return;
    if (q.state === 'polishing' && c === 'answer') q.ans = k;
    else if (c !== 'answer') q.ch[c] = k;
    // The options row (r1105): a press shows that option on the stage and picks or unpicks it; TODAY only shows.
    else {
      if (k !== 'today') q.picked = q.picked.includes(k) ? q.picked.filter(v => v !== k) : qOpts(b).filter(v => v === k || q.picked.includes(v));
      b.dataset.shown = k;
    }
    qChanged(b.dataset.q); fit();
  }
  // A toggle, a slider, a part's Keep / Change / Drop: the answer's own (they touch it); a
  // LOOKING AT setter changes only what is shown and touches nothing (coordinator r1077, q222).
  function qFinerPress(b, x) {
    const id = b.dataset.q, q = qs[id];
    if (!q || !(q.state === 'polishing' || q.state === 'ideation')) return false;
    if (x.matches('[data-qtog]')) q.ch[x.dataset.qtog] = q.ch[x.dataset.qtog] === 'on' ? 'off' : 'on';
    else if (x.matches('.seg[data-qverd] [data-v]')) { const k = x.closest('.seg').dataset.qverd; if (q.verd[k] === x.dataset.v) delete q.verd[k]; else q.verd[k] = x.dataset.v; }
    else if (x.matches('.seg[data-qv] [data-qvo]')) { q.view[x.closest('.seg').dataset.qv] = x.dataset.qvo; qChanged(id, false); return true; }
    else return false;
    qChanged(id); fit();
    return true;
  }
  // A button pressed goes solid; pressed again it lets go, back to what the page suggests.
  function qPress(b, x) {
    const id = b.dataset.q, q = qs[id];
    if (!q) return;
    q.press = q.press === x.dataset.qbtn ? null : x.dataset.qbtn; q.peek = false;
    if (qFolded(id)) return qFoldNow(b);
    qChanged(id);
  }
  // Not what I meant and Close question: the words box opens (dictation in it hosted), and both ride with CONTINUE.
  function qToggle(b, w) {
    const id = b.dataset.q, q = qs[id];
    if (!q) return;
    q[w] = !q[w];
    if (q[w]) q[w === 'back' ? 'close' : 'back'] = false;
    qChanged(id);
    if (q[w] && !(w === 'close' && q.sug)) b.querySelector(`:scope > .kqwords.${w} textarea`)?.focus();
  }
  function qGoto(id) {
    const b = qBlock(id);
    if (!b) return;
    qHold = Date.now() + 900;
    if (qOpen().includes(b)) { qFocus = id; qBarDraw(); if (HOSTED) tellShell(); }
    b.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }
  // The open question in view: the last one whose top is above the upper part of the window, else the first.
  function qWatch() {
    if (Date.now() < qHold) return;
    const open = qOpen();
    let cur = open[0] || null;
    open.forEach(b => { if (b.getBoundingClientRect().top < innerHeight * .45) cur = b; });
    const id = cur ? cur.dataset.q : null;
    if (id === qFocus) return;
    qFocus = id; qBarDraw(); if (HOSTED) tellShell();
  }
  // The board says a send reached the thread: that question folds to a line saying what he sent (P9).
  function qFold(id, act, say) {
    const b = qBlock(id);
    if (!b || b.classList.contains('kqsent')) return;
    const st = b.dataset.qstate, line = qMk('div', `qline q-sent q-${st}`);
    line.append(qMark(st), qMk('b', 'kq', id), qMk('span', 't', qTitle(b)), qMk('span', 'ans', say || `Sent: ${act}`));
    b.classList.add('kqsent'); b.append(line);
    if (qFocus === id) { qFocus = null; qWatch(); }
    qBarDraw(); if (HOSTED) tellShell();
  }
  // NEW (Mark's Q6 note): the amber chip after the state chip, in the question's header and in the chips up top.
  function qNew(id) {
    const b = qBlock(id);
    if (!b) return;
    const at = b.querySelector(':scope > .qhd > .qst') || b.querySelector(':scope > .kq');
    if (at && !(at.nextElementSibling && at.nextElementSibling.matches('.qnew'))) at.after(qMk('i', 'qnew', 'NEW'));
    const chip = document.querySelector(`.kqchips [data-qgo="${CSS.escape(id)}"]`);
    if (chip && !chip.querySelector('.qnew')) chip.append(qMk('i', 'qnew', 'NEW'));
  }
  function qAct(x) {
    const act = x.dataset.qact, b = x.closest('[data-q]'), q = b ? b.dataset.q : null;
    let text = '';
    if (act === 'add') {
      const inp = x.closest('.kqadd')?.querySelector('[data-qadd]');
      text = (inp?.value || '').trim();
      if (!text) { inp?.focus(); return; }
      if (!qRound) { post('act', { act, text }); inp.value = ''; return flash(x, 'SENT'); }
      qAdds.push(text); inp.value = ''; qAddsDraw();
      return qChanged(null);
    }
    if (!qRound) { post('act', { q, act }); x.textContent = 'Reopen sent'; x.disabled = true; return; }
    const qq = qs[q];
    if (!qq) return;
    qq.reopen = !qq.reopen; if (!qq.reopen) qq.press = null;
    qChanged(q);
  }
  // Add a question on the round's board: the words wait on the page, under the box, until CONTINUE carries them.
  function qAddsDraw() {
    const box = document.querySelector('.kqadd');
    if (!box) return;
    let list = box.nextElementSibling && box.nextElementSibling.matches('.kqpending') ? box.nextElementSibling : null;
    if (!list) { list = qMk('div', 'kqpending'); box.after(list); }
    list.hidden = !qAdds.length;
    list.replaceChildren(...qAdds.map((t, i) => {
      const d = qMk('div', ''), x = qMk('button', 'qlink', 'Take back');
      x.type = 'button'; x.dataset.qunadd = String(i);
      d.append(qMk('b', '', 'ADDS WITH CONTINUE'), qMk('span', '', t), x);
      return d;
    }));
  }
  // Standalone, the bar the board draws hosted (Mark's C3 and W3, r1044): how many open questions have a button and
  // what is left, an arrow that opens the per-question list over it, and CONTINUE, which only says what it would send.
  let qBar = null, qPeek = null;
  function qBarMake() {
    if (HOSTED || qBar || !qBlocks().length) return;
    $$('.kqbar, .kqpeek').forEach(x => x.remove());  // the bar a run before this one drew (a republish runs the scripts again)
    qBar = qMk('div', 'kqbar');
    qPeek = qMk('div', 'kqpeek'); qPeek.hidden = true;
    const up = qMk('button', 'sendb more', '▴'), go = qMk('button', 'sendb go', 'CONTINUE');
    up.type = go.type = 'button'; up.dataset.qpeek = ''; go.dataset.qbar = 'continue';
    up.setAttribute('aria-label', 'What each question will say'); up.setAttribute('aria-expanded', 'false');
    qBar.append(qMk('span', 'bnote'), qMk('span', 'sum'), up, go);
    document.querySelector('.page')?.append(qPeek, qBar);
  }
  function qBarDraw() {
    if (!qBar) return;
    const open = qLive(), left = open.filter(qLeft);
    const sum = qBar.querySelector('.sum');
    // What is left, a button per question (r1079, Mark's E2): dashed where a suggestion would go with CONTINUE, amber
    // where nothing would; the phone keeps the count and the next one.
    if (!open.length) sum.replaceChildren(qMk('b', '', `All ${qBlocks().filter(x => x.dataset.qstate !== 'closed').length} decided`));
    else if (!left.length) sum.replaceChildren(qMk('b', '', `All ${open.length} answered`), qMk('span', 'of', ' · ready to send'));
    else sum.replaceChildren(qMk('b', '', `${left.length} left`), ...left.map(b => {
      const id = b.dataset.q, x = qMk('button', `qleft ${qBtn(id) ? 'sg' : 'none'}`);
      x.type = 'button'; x.dataset.qgo = id; x.title = `${qTitle(b)} · ${qBtn(id) ? `${qBtnWord(qs[id].state, qBtn(id))} suggested` : 'no answer yet'}`;
      x.append(qMark(qs[id].state), id);
      return x;
    }), qMk('span', 'of', `of ${open.length}`));
    sum.classList.toggle('warn', qArmed);
    const go = qBar.querySelector('[data-qbar="continue"]');
    go.textContent = qToBuild() ? 'CONTINUE TO BUILD' : 'CONTINUE'; go.classList.toggle('fin', qToBuild()); go.disabled = !open.length;
    qPeek.replaceChildren(...open.map(b => {
      const id = b.dataset.q, q = qs[id], btn = qBtn(id), d = qMk('button', 'pline');
      d.type = 'button'; d.dataset.qgo = id;
      const chip = q.back ? qMk('span', 'rd rd-back', 'NOT WHAT I MEANT') : q.close ? qMk('span', 'rd rd-none', 'CLOSE') : btn ? qMk('span', `rd rd-${btn}${q.press ? '' : ' sug'}`, qBtnWord(q.state, btn)) : qMk('span', 'rd rd-wait', 'NOT ANSWERED YET');
      const what = q.state === 'ideation' ? q.picked.join(', ') : q.state === 'polishing' ? q.ans || '' : q.reopen ? 'reopened' : '';
      d.append(qMark(q.back ? b.querySelector('.kqdid [data-qback]')?.dataset.qback || q.state : q.state), qMk('b', '', id), chip, qMk('span', 'w', q.back || q.close ? (qWords(id, q.back ? 'back' : 'close')) : what));
      return d;
    }));
  }
  // Standalone, what a press would send shows over the bar for a moment.
  function qNote(text) {
    if (!qBar) return;
    const n = qBar.querySelector('.bnote');
    n.textContent = text; n.classList.add('on');
    clearTimeout(n.h); n.h = setTimeout(() => n.classList.remove('on'), 3200);
  }
  // CONTINUE checks first (Mark's B2): with a question not answered it goes there and says so; pressed again it goes
  // ahead and those stay as they are.
  function qBarPress(x) {
    if (x.hasAttribute('data-qpeek')) { qPeek.hidden = !qPeek.hidden; x.textContent = qPeek.hidden ? '▴' : '▾'; x.setAttribute('aria-expanded', String(!qPeek.hidden)); return; }
    if (x.dataset.qbar !== 'continue') return;
    const left = qLive().filter(b => !qAnswered(b.dataset.q)).map(b => b.dataset.q);
    if (left.length && !qArmed) {
      qArmed = true; qBarDraw(); qGoto(left[0]);
      return qNote(`${left.join(', ')} ${left.length > 1 ? 'are' : 'is'} not answered yet: press CONTINUE again to go ahead and leave ${left.length > 1 ? 'them' : 'it'} as ${left.length > 1 ? 'they are' : 'it is'}`);
    }
    qArmed = false; qBarDraw();
    const said = [...qLive().map(b => qSay(b.dataset.q) && `${b.dataset.q} ${qSay(b.dataset.q)}`).filter(Boolean), ...qAdds.map(t => `add "${t}"`)];
    qNote(`On the board, ${qToBuild() ? 'CONTINUE TO BUILD' : 'CONTINUE'} sends this round once: ${said.join(' · ') || 'nothing'}`);
  }
  function wireQuestions() {
    if (!qBlocks().length) return;
    qInit();
    qBarMake();
    Object.keys(qs).forEach(qDraw);
    ['pointerdown', 'keydown', 'input'].forEach(t => document.addEventListener(t, e => { qLastIn = e.target.closest?.('.kqb[data-q]')?.dataset.q || null; }, { capture: true, signal: run.signal }));
    document.addEventListener('click', e => {
      const pk = e.target.closest('.seg[data-pick] button[data-v], .tog[data-pick], [data-set]'), pb = pk && pk.closest('.kqb[data-q]');
      if (pb) return qInner(pb.dataset.q);
      const line = e.target.closest('.qtick[data-qopen]');
      if (line) return qUnfold(line.closest('.kqb[data-q]'));
      const x = e.target.closest('button, a[data-qgo]');
      if (!x) return;
      const b = x.closest('.kqb[data-q]');
      if (x.matches('.kishow') && b && b.dataset.qstate === 'ideation') return qChip(b, x);
      if (x.matches('[data-qo]') && b) return qOption(b, x);
      if (b && qFinerPress(b, x)) return;
      if (x.matches('[data-qbtn]')) { const rb = b || qBlock(x.closest('[data-qrow]')?.dataset.qrow || ''); if (rb) return qPress(rb, x); }
      if (x.matches('[data-qclose]') && b) return qToggle(b, 'close');
      if (x.matches('[data-qrefold]') && b) { qs[b.dataset.q].peek = false; return qFoldNow(b, false); }
      if (x.matches('[data-qback]') && b) return qToggle(b, 'back');
      if (x.matches('[data-qgo]')) { e.preventDefault(); return qGoto(x.dataset.qgo); }
      if (x.matches('[data-qact]')) return qAct(x);
      if (x.matches('[data-qunadd]')) { qAdds.splice(+x.dataset.qunadd, 1); qAddsDraw(); return qChanged(null); }
      if (qBar && qBar.contains(x)) return qBarPress(x);
    }, on);
    document.addEventListener('input', e => {
      const r = e.target.closest?.('.kqrange[data-qr]'), rb = r && r.closest('.kqb[data-q]'), rq = rb && qs[rb.dataset.q];
      if (rq && rq.val) {
        rq.val[r.dataset.qr] = Number(e.target.value);
        return qChanged(rb.dataset.q);
      }
      const k = e.target.dataset && e.target.dataset.note;
      if (!k) return;
      const [id, w] = k.split(':');
      if (!qs[id]) return;
      notes[k] = e.target.value;
      if (w) { e.target.style.height = 'auto'; e.target.style.height = e.target.scrollHeight + 'px'; }
      qChanged(id);
    }, on);
    document.addEventListener('keydown', e => {
      if (e.key === 'Enter' && e.target.matches && e.target.matches('[data-qadd]')) { e.preventDefault(); qAct(e.target.closest('.kqadd').querySelector('[data-qact="add"]')); }
      if ((e.key === 'Enter' || e.key === ' ') && e.target.matches && e.target.matches('.qtick[data-qopen]')) { e.preventDefault(); qUnfold(e.target.closest('.kqb[data-q]')); }
    }, on);
    let queued = false;
    addEventListener('scroll', () => { if (queued) return; queued = true; requestAnimationFrame(() => { queued = false; if (!run.signal.aborted) qWatch(); }); }, { ...on, passive: true });
    qWatch(); qBarDraw();
  }
  // The board's restore: a draft's per-question picks and presses, each kept only where it still names this page's
  // options, and NEW where the board marks a question changed since the last round.
  function qRestore(list, adds) {
    if (Array.isArray(adds)) { qAdds.splice(0, qAdds.length, ...adds.filter(t => typeof t === 'string' && t.trim())); qAddsDraw(); }
    (Array.isArray(list) ? list : []).forEach(r => {
      const b = r && qBlock(String(r.id)), q = b && qs[b.dataset.q];
      if (!q) return;
      if (r.new === true) qNew(b.dataset.q);
      if (q.state === 'ideation' && Array.isArray(r.picked)) q.picked = qOpts(b).filter(k => r.picked.includes(k));
      if (q.state === 'polishing') {
        const p = Array.isArray(r.picked) ? r.picked[0] : null;
        if (p && b.querySelector(`.seg[data-qc="answer"] [data-qo="${CSS.escape(p)}"]`)) q.ans = p;
      }
      if (q.state === 'polishing' || q.state === 'ideation') {
        const e = CSS.escape, has = (sel, v) => !!b.querySelector(sel.replace('@', e(String(v))));
        Object.entries(r.choices || {}).forEach(([c, v]) => {
          if (!(c in q.ch)) return;
          if (b.querySelector(`[data-qtog="${e(c)}"]`) ? v === 'on' || v === 'off' : has(`.seg[data-qc="${e(c)}"] [data-qo="@"]`, v)) q.ch[c] = String(v);
        });
        Object.entries(r.values || {}).forEach(([c, v]) => {
          const inp = b.querySelector(`.kqrange[data-qr="${e(c)}"] input`);
          if (inp && typeof v === 'number' && v >= Number(inp.min) && v <= Number(inp.max)) q.val[c] = v;
        });
        Object.entries(r.view || {}).forEach(([c, v]) => { if (has(`.seg[data-qv="${e(c)}"] [data-qvo="@"]`, v)) q.view[c] = String(v); });
        if (r.verdicts && typeof r.verdicts === 'object') {
          q.verd = {};
          Object.entries(r.verdicts).forEach(([k, v]) => { if (['keep', 'change', 'drop'].includes(v) && b.querySelector(`.seg[data-qverd="${e(k)}"]`)) q.verd[k] = v; });
        }
      }
      if (q.state === 'finalized' || q.state === 'closed') {
        if ('reopen' in r || 'btn' in r) q.reopen = r.reopen === true;
        if ('btn' in r || 'lit' in r) q.press = q.reopen && r.lit === 'pressed' && QREOPEN[q.state].some(([k]) => k === r.btn) ? r.btn : null;
      } else {
        if ('btn' in r || 'lit' in r) { q.press = r.lit === 'pressed' && QBTN[q.state].some(([k]) => k === r.btn) ? r.btn : null; q.peek = false; }
        if (typeof r.touched === 'boolean') q.touched = r.touched;
        ['back', 'close'].forEach(w => {
          if (w === 'close' && q.sug) { q.close = r.keep !== true || !!(r.close && typeof r.close === 'object'); return; }
          if (!(w in r) && !('btn' in r)) return;
          const on = !!(r[w] && typeof r[w] === 'object') && (w !== 'back' || !!b.querySelector(':scope > .kqdid'));
          q[w] = on;
          notes[qKey(b.dataset.q, w)] = on && typeof r[w].text === 'string' ? r[w].text : '';
          const ta = b.querySelector(`:scope > .kqwords.${w} textarea`);
          if (ta) ta.value = notes[qKey(b.dataset.q, w)];
        });
      }
      qDraw(b.dataset.q);
    });
    qBarDraw();
  }

  // Back to Ideas on a Polish page's kept box: hosted, the board puts the card back in the Ideas half; standalone it
  // copies the ask.
  function back(btn) {
    if (HOSTED) return post('back', { to: btn.dataset.back });
    fallback(btn, `${pageName()}\nBack to Ideas: put this prototype back in the Ideas phase.`, '');
  }

  // fn once the kit has started (the stage's canvases sized, the picks read), or now if it has.
  let started = false;
  const readyQ = [];
  function ready(fn) { if (started) fn(); else readyQ.push(fn); }

  // A real sprite from a project's sprite tool ({src, w, h, ox, oy, ppu, design}, nose along +x) drawn with its
  // origin at (x, y), turned `angle`, `len` canvas units long. False until its picture has loaded:
  // await Mock.sprites(list) first, or draw from a frame loop.
  const spriteImgs = {};
  function spriteImg(s) {
    if (!spriteImgs[s.src]) { const im = new Image(); im.src = s.src; spriteImgs[s.src] = im; }
    return spriteImgs[s.src];
  }
  function sprite(c, s, x, y, angle = 0, len = s.design) {
    const im = spriteImg(s);
    if (!im.complete || !im.naturalWidth) return false;
    const k = len / s.design / s.ppu;
    c.save(); c.translate(x, y); c.rotate(angle); c.scale(k, k); c.drawImage(im, -s.ox, -s.oy, s.w, s.h); c.restore();
    return true;
  }
  function sprites(list) {
    return Promise.all(list.map(s => new Promise(done => {
      const im = spriteImg(s);
      if (im.complete && im.naturalWidth) return done();
      im.addEventListener('load', done, { once: true }); im.addEventListener('error', done, { once: true });
    })));
  }

  // fn(seconds) every animation frame until the page runs again; use it, not requestAnimationFrame.
  function frame(fn) {
    const t0 = performance.now();
    // The first frame's timestamp can predate t0 (-0.07 s seen); a negative t makes arc radii throw.
    const tick = now => { if (run.signal.aborted) return; fn(Math.max(0, (now - t0) / 1000)); pulse(); requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
  }

  // Sound clips (pagekit's sounds()): #mock-sounds maps a name to its clip, a data: URI standalone and the round's
  // files/<name> hosted. A hosted frame has no same origin and no connect-src, so it can't fetch a clip's bytes for
  // decodeAudioData; each voice is a crossorigin <audio> fed into Web Audio instead, which plays untainted because the
  // board answers a clip with Access-Control-Allow-Origin: null (report #370). No Web Audio: the element's volume.
  let sndAc = null, sndOut = null, sndClips = null;
  const voices = new Set();
  function clips() {
    if (!sndClips) { const j = document.getElementById('mock-sounds'); sndClips = j ? JSON.parse(j.textContent) : {}; }
    return sndClips;
  }
  // Browsers start sound only after a press: the kit unlocks on the page's first one, and play() from a press always works.
  function unlock() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!sndAc && AC) {
      sndAc = new AC();
      const comp = sndAc.createDynamicsCompressor();
      sndOut = sndAc.createGain(); sndOut.connect(comp); comp.connect(sndAc.destination);
    }
    if (sndAc && sndAc.state === 'suspended') sndAc.resume();
    return sndAc;
  }
  function clipEl(name) {
    const src = clips()[name];
    if (!src) throw new Error(`Mock.sound: no clip "${name}" (pagekit's sounds() names them)`);
    const a = new Audio();
    a.crossOrigin = 'anonymous'; a.preload = 'auto'; a.src = src;
    return a;
  }
  // One voice of a clip: vol (0..), rate (pitch goes with it), at (seconds from now), offset (into the clip), fade
  // (seconds of fade-in), loop. Returns { stop(fade), el }.
  function playClip(name, { vol = 1, rate = 1, at = 0, offset = 0, fade = 0, loop = false, onend = null } = {}) {
    const a = clipEl(name), ac = unlock();
    a.loop = loop; a.playbackRate = rate; a.preservesPitch = false;
    let g = null;
    if (ac) { g = ac.createGain(); ac.createMediaElementSource(a).connect(g); g.connect(sndOut); g.gain.value = fade ? 0 : vol; }
    else a.volume = fade ? 0 : Math.max(0, Math.min(1, vol));
    let timer = 0, done = false;
    const end = () => {
      if (done) return;
      done = true; clearTimeout(timer); voices.delete(v); a.pause();
      if (g) g.disconnect();
      a.removeAttribute('src'); a.load();
      if (onend) onend();
    };
    const v = {
      el: a,
      stop(out = 0.08) {
        if (done) return;
        if (g && out > 0 && !a.paused) {
          g.gain.setTargetAtTime(0, ac.currentTime, out / 3);
          setTimeout(end, out * 1000 + 50);
        } else end();
      },
    };
    const start = () => {
      if (done) return;
      if (offset) a.currentTime = offset;
      a.play().then(() => {
        if (fade && g) { g.gain.setValueAtTime(0, ac.currentTime); g.gain.linearRampToValueAtTime(vol, ac.currentTime + fade); }
        else if (fade) a.volume = Math.max(0, Math.min(1, vol));
      }, e => { if (!done) { end(); if (e.name !== 'AbortError') console.warn(`Mock.sound: ${name} did not start (${e.name}: a press starts sound)`); } });
    };
    a.addEventListener('ended', end, on);
    voices.add(v);
    if (at > 0) timer = setTimeout(start, at * 1000); else start();
    return v;
  }
  function stopClips(out) { [...voices].forEach(v => v.stop(out)); }
  // Loads a clip without playing it: null once it can play, else what went wrong (shot.js checks every clip with it).
  function checkClip(name) {
    return new Promise(done => {
      let a;
      try { a = clipEl(name); } catch (e) { return done(e.message); }
      const t = setTimeout(() => fin(`clip "${name}" did not load in 5 s`), 5000);
      const fin = r => { clearTimeout(t); a.removeAttribute('src'); a.load(); done(r); };
      a.addEventListener('loadedmetadata', () => fin(null), { once: true });
      a.addEventListener('error', () => fin(`clip "${name}" did not load (${a.error ? a.error.message || a.error.code : 'error'})`), { once: true });
    });
  }
  // Videos (pagekit's videos()): #mock-videos maps a name to its video, a data: URI standalone and the round's
  // files/<name> hosted, which the board serves with byte ranges (seeking; Safari's <video> needs a 206) and
  // Access-Control-Allow-Origin: null, so a crossorigin <video> also draws onto a canvas untainted (report #458).
  let vidClips = null;
  function videos() {
    if (!vidClips) { const j = document.getElementById('mock-videos'); vidClips = j ? JSON.parse(j.textContent) : {}; }
    return vidClips;
  }
  // A <video> of the named clip for the page to place, at the clip's own frame rate. Muted it starts by itself;
  // with sound it waits for a press on its controls.
  function videoEl(name, { controls = true, loop = true, autoplay = true, muted = true } = {}) {
    const src = videos()[name];
    if (!src) throw new Error(`Mock.video: no video "${name}" (pagekit's videos() names them)`);
    const v = document.createElement('video');
    v.crossOrigin = 'anonymous'; v.preload = 'auto'; v.playsInline = true;
    v.muted = muted; v.loop = loop; v.controls = controls; v.autoplay = autoplay && muted;
    v.src = src;
    return v;
  }
  // Loads a video without showing it: null once its first frame decodes, else what went wrong (shot.js checks each).
  function checkVideo(name) {
    return new Promise(done => {
      let v;
      try { v = videoEl(name, { autoplay: false }); } catch (e) { return done(e.message); }
      const t = setTimeout(() => fin(`video "${name}" did not load in 5 s`), 5000);
      const fin = r => { clearTimeout(t); v.removeAttribute('src'); v.load(); done(r); };
      v.addEventListener('loadeddata', () => fin(v.videoWidth ? null : `video "${name}" has no picture`), { once: true });
      v.addEventListener('error', () => fin(`video "${name}" did not load (${v.error ? v.error.message || v.error.code : 'error'})`), { once: true });
    });
  }
  ['pointerdown', 'keydown'].forEach(k => addEventListener(k, () => { if (Object.keys(clips()).length) unlock(); }, { ...on, once: true }));
  run.signal.addEventListener('abort', () => { stopClips(0); if (sndAc) sndAc.close(); });

  window.Mock = {
    state, set, say, toast, replay, pickers, holds, fit, frame, layout, overlaps, player, sprite, sprites, ready,
    sound: {
      play: playClip, stop: stopClips, unlock, check: checkClip,
      names: () => Object.keys(clips()),
      volume(v) { if (unlock()) sndOut.gain.value = v; return this; },
    },
    video: Object.assign((name, opts) => videoEl(name, opts), { check: checkVideo, names: () => Object.keys(videos()) }),
    hosted: HOSTED, notes,
    // Redraws the copy box after a change that is not a pick (a page with its own Mock.picks).
    refresh() { qParts(); const pre = document.querySelector('.picks pre'); if (pre) pre.textContent = picksText(); save(); if (HOSTED) tellShell(); },
    // A component whose changes are not picks (a size lineup, a cost chart) hands them to the board so a
    // draft and a sent round carry them: get() a JSON-able value, set(value) puts it back, said() the
    // words for the summary ('' while nothing changed). Counted as one item under label.
    // A question's picks now (r1105): {answer (in ideation the option on show), picked, choices, values, view, verdicts}.
    q(id) { const q = qs[id], b = qBlock(id); return q && b ? { answer: qPickOf(id, 'answer'), picked: q.state === 'polishing' ? [q.ans] : [...(q.picked || [])], choices: { ...(q.ch || {}) }, values: { ...(q.val || {}) }, view: { ...(q.view || {}) }, verdicts: { ...(q.verd || {}) } } : null; },
    hostPart(name, part) { hostParts[name] = part; qPartSeen[name] = qPartSnap(part); return this; },
    // A keep-out for this render only (call it from Mock.on): [x0, y0, x1, y1] in stage pixels.
    keep(box, name, stage) { keepsNow.push({ box, name: name || `keep-out ${box.join(',')}`, st: stage }); return this; },
    ship(x, y, len, name) { return this.keep([x - len * .6, y - len * .6, x + len * .6, y + len * .6], name || 'a ship'); },
    on(fn) { listeners.push(fn); return this; },
    // An Ideas page's draw functions, by the name each idea() card gives: {name: (ctx, t, w, h, ui) => ...}.
    ideas(map) { Object.assign(ideaDraws, map); return this; },
    keys(map) { Object.assign(keymap, map); return this; },
    text: () => picksText(),
    picks: null,
    extras: [],
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, on); else setTimeout(init, 0);
})();
