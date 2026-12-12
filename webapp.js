// Web app pieces for the mock-up kit (README: Web app pages), loaded after kit.js by pagekit's surfaces(),
// store(), view(), steps() and webapp(). A web app mock-up is played, not looked at: its buttons click, its
// menus open, its fields take typing, its lists drag, and what one surface does shows on the others. So:
//   Mock.h(sel, props, ...kids)    builds DOM (never innerHTML with data): h('button.p-button#go', { onclick }, 'Go')
//   Mock.store / Mock.put(patch)   the app's own state, apart from the picks; put() redraws every view
//   Mock.view(target, fn)          fn(store, picks) draws target's contents, again after every put() and pick
//   Mock.menu(anchor, items)       a menu by the anchor; a bottom sheet on a phone surface
//   Mock.dialog({ title, body, actions })   a modal on one surface; a bottom sheet on a phone
//   Mock.notice(at, text, opts)    the app's own toast on one surface
//   Mock.flash(target)             a short glow where a change from another surface landed
//   Mock.sortable(list, opts)      drag (or Alt+arrows) to reorder; Mock.drag(node, opts) drops onto a target
//   Mock.surface(name)             a surface's stage; Mock.hot(node) marks a node clickable for SHOW CLICKABLE
// Menus, dialogs and notices draw in a layer inside the surface's stage, so they scale with it and stay inside
// it, and a redraw of the views never closes them.
(() => {
  const M = window.Mock;
  const run = window.__mockKit;
  if (!M || !run) return;
  const on = { signal: run.signal };
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  // A republish runs the scripts again over the same DOM: drop the last run's open menus and dialogs.
  $$('.klayer').forEach(l => l.remove());

  // ---- h: an element from a selector, props and children. Strings are text, never markup.
  function h(sel, props, ...kids) {
    if (props == null || typeof props !== 'object' || Array.isArray(props) || props instanceof Node) { kids.unshift(props); props = {}; }
    const m = /^([\w-]*)([.#][\w.#-]*)?$/.exec(String(sel || 'div'));
    if (!m) throw new Error(`Mock.h: "${sel}" is not tag.class#id`);
    const e = document.createElement(m[1] || 'div');
    (m[2] || '').split(/(?=[.#])/).filter(Boolean).forEach(p => p[0] === '#' ? (e.id = p.slice(1)) : e.classList.add(p.slice(1)));
    let value;
    for (const [k, v] of Object.entries(props)) {
      if (v == null || v === false) continue;
      if (k === 'class' || k === 'className') [].concat(v).join(' ').split(/\s+/).filter(Boolean).forEach(c => e.classList.add(c));
      else if (k === 'style') {
        if (typeof v === 'string') e.style.cssText = v;
        else Object.entries(v).forEach(([sk, sv]) => sk.startsWith('--') ? e.style.setProperty(sk, sv) : (e.style[sk] = sv));
      }
      else if (k === 'data') Object.entries(v).forEach(([dk, dv]) => { if (dv != null) e.dataset[dk] = dv; });
      else if (k === 'bind') bindField(e, v);
      else if (k === 'value') value = v;
      else if (k === 'checked' || k === 'selected' || k === 'disabled') e[k] = !!v;
      else if (k.startsWith('on') && typeof v === 'function') {
        e.addEventListener(k.slice(2).toLowerCase(), ev => v(ev, e));
        if (k === 'onclick') hot(e);
      }
      else e.setAttribute(k, v === true ? '' : v);
    }
    append(e, kids);
    if (value !== undefined) e.value = value;  // after the kids, so a select has its options
    return e;
  }
  function append(e, kids) {
    kids.flat(Infinity).forEach(k => {
      if (k == null || k === false || k === true) return;
      e.append(k instanceof Node ? k : document.createTextNode(String(k)));
    });
  }

  function hot(node) { if (node && node.classList) node.classList.add('khot'); return node; }

  // ---- the store: the app's state, apart from the picks. Its first value is pagekit's store() (script#mock-store).
  const seed = document.getElementById('mock-store');
  const store = seed ? JSON.parse(seed.textContent) : {};
  const views = [];
  const storeFns = [];
  let drawing = false;
  function put(patch) {
    const p = typeof patch === 'function' ? patch(store) : patch;
    if (p && typeof p === 'object') Object.assign(store, p);
    redraw();
    storeFns.forEach(fn => fn(store));
    return store;
  }
  function find(target) {
    if (target instanceof Node) return [target];
    const named = $$(`[data-view="${CSS.escape(String(target))}"]`);
    return named.length ? named : $$(String(target));
  }
  function view(target, fn) {
    const v = { target, fn };
    views.push(v);
    M.ready(() => draw(v));
    return () => { const i = views.indexOf(v); if (i >= 0) views.splice(i, 1); };
  }
  function draw(v) {
    const nodes = find(v.target);
    if (v.target instanceof Node && !v.target.isConnected) { views.splice(views.indexOf(v), 1); return; }
    nodes.forEach(node => {
      // Typing redraws every view: the field being typed in gets its focus and caret back.
      const f = document.activeElement;
      const keep = f && node.contains(f) && f.dataset && f.dataset.bind ? { key: f.dataset.bind, a: f.selectionStart, b: f.selectionEnd } : null;
      let out;
      try { out = v.fn(store, M.state, node); }
      catch (err) {
        node.replaceChildren(h('div.kviewerr', `VIEW ${typeof v.target === 'string' ? v.target : ''} FAILED: ${err.message}`));
        setTimeout(() => { throw err; });
        return;
      }
      if (out === undefined) return;  // the function drew into node itself
      node.replaceChildren();
      append(node, [out]);
      if (keep) {
        const back = node.querySelector(`[data-bind="${CSS.escape(keep.key)}"]`);
        if (back) { back.focus(); try { back.setSelectionRange(keep.a, keep.b); } catch (e) { /* not a text field */ } }
      }
    });
  }
  function redraw() {
    if (drawing) return;  // a view that puts while drawing draws once
    drawing = true;
    try { views.slice().forEach(draw); } finally { drawing = false; }
  }
  M.on(() => redraw());

  // A field bound to store[key]: its value comes from the store, and every keystroke puts it back.
  function bindField(e, key) {
    e.dataset.bind = key;
    const box = e.type === 'checkbox', radio = e.type === 'radio';
    M.ready(() => {
      if (box) e.checked = !!store[key];
      else if (radio) e.checked = String(store[key]) === e.value;
      else if (store[key] != null) e.value = store[key];
    });
    e.addEventListener(box || radio || e.tagName === 'SELECT' ? 'change' : 'input', () => {
      put({ [key]: box ? e.checked : e.type === 'number' || e.type === 'range' ? Number(e.value) : e.value });
    });
  }

  // ---- surfaces and their layer
  function surface(name) { return document.querySelector(`.stage[data-surface="${CSS.escape(name)}"]`); }
  let lastStage = null;
  document.addEventListener('pointerdown', e => { const st = e.target.closest && e.target.closest('.stage'); if (st) lastStage = st; }, { ...on, capture: true });
  function stageOf(at) {
    if (typeof at === 'string') return surface(at) || document.querySelector(at)?.closest('.stage');
    if (at instanceof Element) return at.closest('.stage');
    return lastStage && lastStage.isConnected ? lastStage : document.querySelector('.stage');
  }
  const isPhone = st => st.classList.contains('kphonesurf') || st.offsetWidth < 700;
  function layer(st) {
    let l = st.querySelector(':scope > .klayer');
    if (!l) { l = h('div.klayer'); st.append(l); }
    return l;
  }
  // A rectangle in the stage's own pixels (the stage is scaled to fit the page).
  function local(st, node) {
    const S = st.getBoundingClientRect(), r = node.getBoundingClientRect(), k = S.width / st.offsetWidth || 1;
    return { left: (r.left - S.left) / k, top: (r.top - S.top) / k, right: (r.right - S.left) / k, bottom: (r.bottom - S.top) / k };
  }

  // ---- what is open: Escape and a press outside close the top one
  const open = [];
  function opened(entry) { open.push(entry); return entry; }
  function closeTop() { const e = open.pop(); if (e) e.close(true); return !!e; }
  function closeAll() { while (open.length) open.pop().close(true); }
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape' || !open.length) return;
    e.preventDefault(); e.stopPropagation(); closeTop();
  }, { ...on, capture: true });
  document.addEventListener('pointerdown', e => {
    const top = open[open.length - 1];
    if (top && top.light && !top.el.contains(e.target) && !(top.anchor && top.anchor.contains(e.target))) closeTop();
  }, { ...on, capture: true });

  // ---- menu: items {label, onSelect, danger, disabled, icon, hint}, {separator: true}, {header: 'Group'}
  function menu(anchor, items, { title, align = 'start' } = {}) {
    if (typeof anchor === 'string') anchor = document.querySelector(anchor);
    const st = stageOf(anchor);
    if (!st) throw new Error('Mock.menu: the anchor is not on a stage');
    const list = typeof items === 'function' ? items() : items;
    const prev = open.find(o => o.anchor === anchor);
    if (prev) { closeTop(); return null; }  // a second press on the trigger closes its menu
    closeAll();
    const sheet = isPhone(st);
    const rows = list.map(it => {
      if (it.separator) return h('div.kmsep', { role: 'separator' });
      if (it.header) return h('div.kmhead', it.header);
      return h('button.kmitem', {
        type: 'button', role: 'menuitem', disabled: it.disabled, class: it.danger ? 'danger' : null,
        onclick: () => { entry.close(); if (it.onSelect) it.onSelect(); },
      }, it.icon ? h('span.kmicon', it.icon) : null, h('span.kmlabel', it.label), it.hint ? h('span.kmhint', it.hint) : null);
    });
    const box = h(sheet ? 'div.ksheet.kmenu' : 'div.kmenu', { role: 'menu' },
      title || sheet ? h('div.kmtitle', title || (anchor.textContent || '').trim()) : null, rows,
      sheet ? h('button.kmitem.kmcancel', { type: 'button', onclick: () => entry.close() }, 'Cancel') : null);
    const l = layer(st);
    const shade = sheet ? h('div.kshade', { onclick: () => entry.close() }) : null;
    if (shade) l.append(shade);
    l.append(box);
    if (!sheet) {
      const a = local(st, anchor), W = st.offsetWidth, H = st.offsetHeight;
      const w = box.offsetWidth, hgt = box.offsetHeight;
      let x = align === 'end' ? a.right - w : a.left, y = a.bottom + 4;
      if (y + hgt > H - 8 && a.top - hgt - 4 > 8) y = a.top - hgt - 4;
      box.style.left = Math.max(8, Math.min(x, W - w - 8)) + 'px';
      box.style.top = Math.max(8, Math.min(y, H - hgt - 8)) + 'px';
    }
    anchor.setAttribute('aria-expanded', 'true');
    const entry = opened({
      el: box, anchor, light: true,
      close(byKey) { box.remove(); if (shade) shade.remove(); anchor.removeAttribute('aria-expanded'); const i = open.indexOf(entry); if (i >= 0) open.splice(i, 1); if (byKey && anchor.isConnected) anchor.focus(); },
    });
    const items_ = () => $$('.kmitem:not(:disabled)', box);
    box.addEventListener('keydown', e => {
      const all = items_(), i = all.indexOf(document.activeElement);
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault(); e.stopPropagation();
        all[(i + (e.key === 'ArrowDown' ? 1 : -1) + all.length) % all.length]?.focus();
      }
    });
    items_()[0]?.focus({ preventScroll: true });
    return entry;
  }

  // ---- dialog: { title, sub, body (a node, a string or an array), actions: [{label, primary, danger, onClick(close)}],
  // width, at (a surface name or a node on it; default the surface last pressed), onClose }. onClick returning false
  // keeps it open. A phone surface gets a bottom sheet.
  function dialog({ title, sub, body, actions = [{ label: 'Close' }], width = 460, at, onClose } = {}) {
    const st = stageOf(at);
    if (!st) throw new Error('Mock.dialog: no stage to show it on');
    const sheet = isPhone(st);
    const close = () => entry.close();
    const btns = actions.map(a => h('button', {
      type: 'button', class: ['kdbtn', a.primary && 'primary', a.danger && 'danger'].filter(Boolean),
      onclick: () => { if (!a.onClick || a.onClick(close) !== false) close(); },
    }, a.label));
    const box = h(sheet ? 'div.ksheet.kdialog' : 'div.kdialog', { role: 'dialog', 'aria-modal': 'true', 'aria-label': title || 'Dialog', style: sheet ? null : { width: width + 'px' } },
      title ? h('div.kdhead', h('div.kdtitle', title), sub ? h('div.kdsub', sub) : null,
        h('button.kdx', { type: 'button', 'aria-label': 'Close', onclick: close }, '×')) : null,
      h('div.kdbody', body == null ? null : body),
      btns.length ? h('div.kdacts', btns) : null);
    const shade = h('div.kshade', { onclick: close });
    const l = layer(st);
    l.append(shade, box);
    const entry = opened({
      el: box, light: false,
      close() { box.remove(); shade.remove(); const i = open.indexOf(entry); if (i >= 0) open.splice(i, 1); if (onClose) onClose(); },
    });
    (box.querySelector('input, textarea, select') || box.querySelector('.kdbtn.primary') || btns[0])?.focus({ preventScroll: true });
    return { close, el: box };
  }

  // ---- notice: the app's own toast on one surface; tone info, good, warn or bad
  function notice(at, text, { tone = 'info', detail, ms = 2600 } = {}) {
    const st = stageOf(at);
    if (!st) return null;
    const l = layer(st);
    let stack = l.querySelector(':scope > .knotices');
    if (!stack) { stack = h('div.knotices'); l.append(stack); }
    const n = h('div.knotice', { class: tone, role: 'status' }, h('div.kntext', text), detail ? h('div.kndetail', detail) : null);
    stack.append(n);
    setTimeout(() => { n.classList.add('out'); setTimeout(() => n.remove(), 300); }, ms);
    return n;
  }

  // ---- flash: a short glow on each match
  function flash(target) {
    const nodes = typeof target === 'string' ? $$(target) : [].concat(target).filter(Boolean);
    nodes.forEach(n => { n.classList.remove('kflash'); void n.offsetWidth; n.classList.add('kflash'); setTimeout(() => n.classList.remove('kflash'), 1300); });
  }

  // ---- sortable: { item: selector of the rows (default [data-id]), handle, onReorder(ids) }. Rows move live
  // under the pointer; ids are each row's data-id in the new order. Alt+arrows move the focused row.
  function sortable(list, { item = '[data-id]', handle, onReorder } = {}) {
    if (typeof list === 'string') list = document.querySelector(list);
    if (!list) return;
    const rows = () => [...list.children].filter(c => c.matches(item));
    const ids = () => rows().map(r => r.dataset.id);
    const row = flexRow(list);
    rows().forEach(r => {
      r.tabIndex = r.tabIndex < 0 ? 0 : r.tabIndex; r.classList.add('ksort'); hot(r);
      r.addEventListener('keydown', e => {
        if (!e.altKey || !/^Arrow(Up|Down|Left|Right)$/.test(e.key)) return;
        e.preventDefault();
        const back = e.key === 'ArrowUp' || e.key === 'ArrowLeft';
        const sib = back ? r.previousElementSibling : r.nextElementSibling;
        if (!sib || !sib.matches(item)) return;
        back ? sib.before(r) : sib.after(r);
        const id = r.dataset.id;
        if (onReorder) onReorder(ids());
        list.querySelector(`[data-id="${CSS.escape(id)}"]`)?.focus();
      });
    });
    list.addEventListener('pointerdown', e => {
      const r = e.target.closest(item);
      if (!r || r.parentElement !== list || (handle && !e.target.closest(handle)) || e.button) return;
      if (e.target.closest('button, input, select, textarea, a') && !(handle && e.target.closest(handle))) return;
      const x0 = e.clientX, y0 = e.clientY;
      let moving = false;
      const move = ev => {
        if (!moving && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 5) return;
        if (!moving) { moving = true; r.classList.add('kdragging'); }
        const at = row ? ev.clientX : ev.clientY;
        const over = rows().find(o => { if (o === r) return false; const b = o.getBoundingClientRect(); return row ? at < b.left + b.width / 2 : at < b.top + b.height / 2; });
        if (over) { if (over !== r.nextElementSibling) over.before(r); } else { const all = rows(); if (all[all.length - 1] !== r) all[all.length - 1].after(r); }
      };
      const up = () => {
        removeEventListener('pointermove', move); removeEventListener('pointerup', up);
        if (!moving) return;
        r.classList.remove('kdragging');
        if (onReorder) onReorder(ids());
      };
      addEventListener('pointermove', move, on); addEventListener('pointerup', up, on);
    });
    return list;
  }
  const flexRow = n => { const s = getComputedStyle(n); return s.display.includes('flex') && s.flexDirection.startsWith('row'); };

  // ---- drag: { to: selector or nodes the node drops on, onDrop(target, node) }. A copy follows the pointer on the
  // node's own surface; the target under the pointer is outlined.
  function drag(node, { to, onDrop } = {}) {
    if (typeof node === 'string') node = document.querySelector(node);
    if (!node) return;
    hot(node); node.classList.add('kdraggable');
    const targets = () => typeof to === 'string' ? $$(to) : [].concat(to).filter(Boolean);
    node.addEventListener('pointerdown', e => {
      if (e.button) return;
      const st = node.closest('.stage');
      if (!st) return;
      const x0 = e.clientX, y0 = e.clientY;
      let ghost = null, over = null;
      const S = st.getBoundingClientRect(), k = S.width / st.offsetWidth || 1, r0 = local(st, node);
      const move = ev => {
        if (!ghost && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 5) return;
        if (!ghost) { ghost = node.cloneNode(true); ghost.classList.add('kghost'); ghost.style.width = (r0.right - r0.left) + 'px'; layer(st).append(ghost); }
        ghost.style.left = r0.left + (ev.clientX - x0) / k + 'px';
        ghost.style.top = r0.top + (ev.clientY - y0) / k + 'px';
        const hit = document.elementsFromPoint(ev.clientX, ev.clientY);
        const t = targets().find(t => hit.includes(t)) || null;
        if (t !== over) { if (over) over.classList.remove('kdropover'); over = t; if (over) over.classList.add('kdropover'); }
      };
      const up = () => {
        removeEventListener('pointermove', move); removeEventListener('pointerup', up);
        if (ghost) ghost.remove();
        if (over) { over.classList.remove('kdropover'); if (onDrop) onDrop(over, node); }
      };
      addEventListener('pointermove', move, on); addEventListener('pointerup', up, on);
    });
    targets().forEach(t => t.classList.add('kdroptarget'));
    return node;
  }

  // ---- steps (pagekit's steps()): buttons that set one state key, with back and next. Not a pick, so not in the send.
  $$('.ksteps[data-steps]').forEach(bar => {
    const key = bar.dataset.steps, vals = $$('button[data-step]', bar).map(b => b.dataset.step);
    if (!(key in M.state)) M.state[key] = vals[0];
    const go = d => { const i = vals.indexOf(String(M.state[key])); const n = vals[Math.max(0, Math.min(vals.length - 1, i + d))]; if (n !== undefined) M.set(key, n); };
    bar.querySelector('[data-step-prev]')?.addEventListener('click', () => go(-1), on);
    bar.querySelector('[data-step-next]')?.addEventListener('click', () => go(1), on);
    $$('button[data-step]', bar).forEach(b => b.addEventListener('click', () => M.set(key, b.dataset.step), on));
    M.on(() => {
      const i = vals.indexOf(String(M.state[key]));
      $$('button[data-step]', bar).forEach(b => b.setAttribute('aria-pressed', String(b.dataset.step === String(M.state[key]))));
      const prev = bar.querySelector('[data-step-prev]'), next = bar.querySelector('[data-step-next]');
      if (prev) prev.disabled = i <= 0;
      if (next) next.disabled = i >= vals.length - 1;
    });
  });

  // ---- SHOW CLICKABLE: outlines everything on a stage that does something, so the reviewer finds what to play.
  // One button, on the first row of surfaces.
  $$('.ksurfaces').slice(0, 1).forEach(row => {
    const bar = row.querySelector(':scope > .ksurfbar');
    if (bar.querySelector('.khintbtn')) return;
    bar.append(h('button.kbtn.khintbtn', { type: 'button', 'aria-pressed': 'false', onclick: (e, b) => {
      const now = !document.body.classList.contains('khints');
      document.body.classList.toggle('khints', now);
      $$('.khintbtn').forEach(x => x.setAttribute('aria-pressed', String(now)));
    } }, 'SHOW CLICKABLE'));
  });

  Object.assign(M, { h, store, put, view, redraw, menu, dialog, notice, flash, sortable, drag, surface, hot, closeAll,
    onStore(fn) { storeFns.push(fn); return M; } });
})();
