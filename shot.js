// Checks a built mock-up page: clicks every pick, shoots the stage for each, then the whole page
// at desktop and phone width. Fails on a script error, an unlabelled item, a copy box
// without COPY, a page that breaks when its scripts run again (a republish into an open
// window), a page that scrolls sideways, or a word on the stage that cannot be read in any pick
// (Mock.overlaps: off the stage, no plate, over a marked thing, the HUD or another word). A web app page also
// shoots each step, fails on a view that draws nothing, and presses everything clickable on its surfaces.
//
//   node $KIT/shot.js PAGE.built.html OUTDIR [--wait MS]
//   node $KIT/shot.js --hosted FRAME.html OUTDIR      the page as the board frames it (below)
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const url = require('url');

// --hosted: FRAME is a frame document (hosted.py over pagekit's bundle) beside its files/. It is served
// over a local http server that closes at the end and framed as the board frames it (sandboxed scripts,
// no same origin). Fails unless the page says ready with its items, every item has a note line, no
// send box of its own shows, and a pick, a note, an ask, Cmd-D and the shell's restore, note and
// listen messages all go through, and the pitch cards pass pitchErrors (no empty .art cell, a .noart card's words span it,
// every card's words keep half its width). Shoots the frame at the board's panel size and at phone size.
// A prototype's round (README: Two phases): an Ideas page has at least four idea cards, each picked yes or no by its
// switch in its question's row and with a canvas that draws and moves once the row shows it (or, over the real screen,
// a mock-up that moves); its switches turn the others of the question off and Keep today turns them all off; a Polish
// page has its KEPT FROM IDEAS box with Back to Ideas. Hosted, ready carries the page's phase and Back to Ideas reaches
// the shell. A page of questions passes questionErrors.
async function phaseErrors(f) {
  const phase = await f.evaluate(() => document.querySelector('meta[name="mock-phase"]')?.content || null);
  const errs = [];
  if (phase === 'ideas') {
    const n = await f.evaluate(() => document.querySelectorAll('.kidea').length);
    if (n < 4) errs.push(`an Ideas page with ${n} ideas: at least 4`);
    for (let i = 0; i < n; i++) {
      const got = await f.evaluate(async i => {
        const card = document.querySelectorAll('.kidea')[i], cv = card.querySelector('canvas.kidraw');
        const ynm = [...card.querySelectorAll('.seg[data-verdict] button[data-v]')].map(b => b.dataset.v).join(' ');
        const g = card.closest('.kigroup'), show = g && g.querySelector(`.kishow[data-show="${CSS.escape(card.dataset.item)}"]`);
        const sw = !!(show && show.closest('.kichip').querySelector(`.kion[data-on="${CSS.escape(card.dataset.item.toLowerCase())}"]`));
        if (show) show.click();
        if (!card.getClientRects().length) return { label: card.dataset.item, ynm, sw, hid: true };
        if (!cv) return { label: card.dataset.item, ynm, sw, none: true };
        cv.scrollIntoView({ block: 'center' });
        const wait = ms => new Promise(r => setTimeout(r, ms));
        await wait(250);
        // Over the real screen the drawing may only move the mock-up, and the still under it is what shows.
        const ui = cv.dataset.field ? cv.parentElement.querySelector('.kui') : null;
        const snap = () => cv.toDataURL() + (ui ? ui.innerHTML : '');
        const a = snap();
        await wait(400);
        const b = snap();
        const c = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data;
        let lit = ui ? 1 : 0;
        for (let k = 0; k < c.length && !lit; k += 4) if (c[k] + c[k + 1] + c[k + 2] > 120) lit++;
        return { label: card.dataset.item, ynm, sw, moves: a !== b, lit };
      }, i);
      if (!got.sw) errs.push(`idea ${got.label} has no button and switch in its question's row`);
      if (got.hid) errs.push(`idea ${got.label} does not show when its button is pressed`);
      else if (got.none) errs.push(`idea ${got.label} has no canvas`);
      else if (!got.lit) errs.push(`idea ${got.label} draws nothing`);
      else if (!got.moves) errs.push(`idea ${got.label} does not move: an idea is a quick animation`);
      if (got.ynm !== 'yes no') errs.push(`idea ${got.label} picks ${got.ynm || 'nothing'}, not yes / no`);
    }
    // The switches: one on puts the others of its question on no, a second joins it, Keep today puts all on no, and
    // pressing it again leaves them unpicked.
    const sw = await f.evaluate(() => {
      const g = [...document.querySelectorAll('.kigroup')].find(x => x.querySelectorAll('.kion[data-on]').length > 1);
      if (!g) return null;
      const [a, b] = g.querySelectorAll('.kion[data-on]'), keep = g.querySelector('.kikeep');
      const now = () => [...g.querySelectorAll('.kion[data-on]')].map(x => Mock.state[x.dataset.on] || '-').join(' ');
      const out = [];
      a.click(); out.push(now()); b.click(); out.push(now()); a.click(); b.click(); out.push(now());
      if (keep) { keep.click(); out.push(now()); keep.click(); out.push(now()); }
      const n = g.querySelectorAll('.kion[data-on]').length, all = v => Array(n).fill(v).join(' ');
      const want = [['yes', ...Array(n - 1).fill('no')].join(' '), ['yes', 'yes', ...Array(n - 2).fill('no')].join(' '), all('-'),
        ...(keep ? [all('no'), all('-')] : [])];
      return { got: out, want, label: g.dataset.item };
    });
    if (sw && sw.got.join(' / ') !== sw.want.join(' / ')) errs.push(`${sw.label}'s switches gave ${sw.got.join(' / ')}, not ${sw.want.join(' / ')}`);
  }
  if (phase === 'polish' && !(await f.$('.kkept [data-back="ideas"]'))) errs.push('a Polish page without its KEPT FROM IDEAS box and Back to Ideas');
  return { phase, errs };
}

// A page of questions (README: Questions): an ideation question's chip pressed twice ends in POLISH and its count
// says so, TODAY never does, and ANSWER lights dashed under it; a polishing question's options light, its preview and
// words follow them and its row lights BUILD once touched; a button pressed goes solid; Not what I meant and Close
// question open their words; a stamped preview names its kind; ANSWER, IDEATE MORE and POLISH MORE pressed fold the
// question to its line and move the page on, never a dashed suggestion or BUILD, the line opens it with the press
// kept and Fold folds it back; standalone the round's bar counts what is left, checks first and opens its list.
// Hosted (p is the shell's page): the state message carries questions (btn, lit, touched, back, close) and q, Reopen
// and Add a question reach the shell as act until it says round, then ride in the state (reopen, adds), and the
// shell's goto, sent and restore (presses, NEW, folded with no motion) go through.
async function questionErrors(f, p) {
  const errs = [];
  const ids = await f.evaluate(() => [...document.querySelectorAll('.kqb[data-q]')].map(b => [b.dataset.q, b.dataset.qstate]));
  if (!ids.length) return errs;
  const last = t => p.evaluate(x => window.got.filter(m => m.type === x).pop(), t);
  errs.push(...await innerPickErrors(f, p, last));
  errs.push(...await componentErrors(f, p, last));
  errs.push(...await previewToolErrors(f, p, last));
  // Every stage on show is fitted to its box, one inside a box a pick just showed too (report #887).
  const wide = await f.evaluate(() => [...document.querySelectorAll('.kqb .stagebox')].filter(b => b.getClientRects().length).map(b => {
    const st = b.querySelector('.stage'), w = Number((st.dataset.size || '1440x900').split('x')[0]);
    return st.getBoundingClientRect().width > b.clientWidth + 2 ? `${w} wide shown ${Math.round(st.getBoundingClientRect().width)} in ${b.clientWidth}` : null;
  }).filter(Boolean));
  if (wide.length) errs.push(`a stage on show is not fitted to its box: ${wide.join('; ')}`);
  // The first ideation question with option tiles (one with q.row('answer', ...) has none, report #887, and the
  // components check covers it), never one folded on the thread's suggested close.
  const tiled = await f.evaluate(() => [...document.querySelectorAll('.kqb[data-qstate="ideation"]:not([data-qsuggest])')].find(b => b.querySelector('.kishow[data-qpick]'))?.dataset.q || null);
  const idea = tiled && [tiled];
  if (idea) {
    const [q] = idea, sel = `.kqb[data-q="${q}"]`;
    const opt = await f.evaluate(s => document.querySelector(`${s} .kishow[data-qpick]`)?.dataset.qpick, sel);
    await f.click(`${sel} .kishow[data-show="today"]`).catch(() => {});
    if (await f.evaluate(s => document.querySelector(`${s} .ktoday.kqon, ${s} .ktoday .kqtag`), sel)) errs.push(`${q}'s TODAY can be picked`);
    await f.click(`${sel} .kishow[data-qpick="${opt}"]`); await f.click(`${sel} .kishow[data-qpick="${opt}"]`); await f.waitForTimeout(200);
    const got = await f.evaluate(([s, o]) => ({ tag: document.querySelector(`${s} .kishow[data-qpick="${o}"] .kqtag`)?.textContent,
      shown: document.querySelector(`${s}`).dataset.shown, count: document.querySelector(`${s} .kqcount`)?.textContent }), [sel, opt]);
    if (got.tag !== 'POLISH' || got.shown !== opt || !/^1 to polish/.test(got.count || '')) errs.push(`pressing ${q}'s ${opt} twice did not pick it for polishing (${JSON.stringify(got)})`);
    const lit = await f.evaluate(s => [...document.querySelectorAll(`${s} > .kqrow [data-qbtn]`)].map(x => x.dataset.qbtn + (x.classList.contains('sug') ? ':sug' : x.classList.contains('on') ? ':on' : '')).join(' '), sel);
    if (lit !== 'ideate answer:sug') errs.push(`${q} with an option picked does not light ANSWER dashed under it (${lit})`);
    if (await f.evaluate(s => document.querySelector(s).classList.contains('kqtick'), sel)) errs.push(`${q}'s dashed ANSWER folded it: only a press folds`);
    errs.push(...await foldErrors(f, q, 'answer', 'ANSWER'));
    if (p) {
      const s = await last('state'), mine = s && (s.questions || []).find(x => x.id === q);
      if (!mine || !mine.picked.includes(opt) || mine.btn !== 'answer' || mine.lit !== 'suggested' || mine.touched !== true
        || !s.summary.split(' · ').some(x => x.startsWith(`${q} ANSWER ${opt}`))) errs.push(`${q}'s pick and its ANSWER did not reach the shell (${s && JSON.stringify(mine)} ${s && s.summary})`);
      await p.evaluate(([x, o]) => window.tell({ type: 'restore', state: {}, notes: {}, questions: [{ id: x, picked: [] }] }), [q, opt]); await p.waitForTimeout(200);
      const back = await last('state');
      if ((back.questions.find(x => x.id === q) || {}).picked?.length) errs.push(`the shell's restore did not put back ${q}'s picks`);
    }
  }
  const pol = ids.find(([, s]) => s === 'polishing');
  if (pol) {
    const [q] = pol, sel = `.kqb[data-q="${q}"]`;
    const before = await f.evaluate(s => document.querySelector(`${s} .kqshow`)?.textContent, sel);
    const btn = await f.evaluate(s => { const b = [...document.querySelectorAll(`${s} .seg[data-qc] [data-qo]`)].find(x => x.getAttribute('aria-pressed') !== 'true'); if (b) b.setAttribute('data-shot-q', ''); return !!b; }, sel);
    if (btn) {
      await f.click(`${sel} [data-shot-q]`); await f.waitForTimeout(200);
      const now = await f.evaluate(s => ({ line: document.querySelector(`${s} .kqshow`)?.textContent, lit: document.querySelector(`${s} [data-shot-q]`).getAttribute('aria-pressed'),
        shown: document.querySelectorAll(`${s} .kqprev.kshown`).length }), sel);
      if (now.lit !== 'true' || now.line === before || now.shown !== 1) errs.push(`a finer choice on ${q} did not light, change the words under the preview, or show one preview (${JSON.stringify(now)})`);
      if (p) { const s = await last('state'); if (!s || !(s.questions || []).some(x => x.id === q && x.picked.length === 1 && x.btn === 'build' && x.lit === 'suggested')) errs.push(`${q}'s lit answer and its BUILD did not reach the shell`); }
    }
    await f.click(`${sel} > .kqrow [data-qbtn="build"]`); await f.waitForTimeout(150);
    const build = await f.evaluate(s => ({ on: document.querySelector(`${s} > .kqrow [data-qbtn="build"]`).classList.contains('on'), fold: document.querySelector(s).classList.contains('kqtick') }), sel);
    if (!build.on || build.fold) errs.push(`pressing BUILD on ${q} did not go solid with the question open (${JSON.stringify(build)})`);
    await f.click(`${sel} > .kqrow [data-qbtn="build"]`); await f.waitForTimeout(100);
    await f.click(`${sel} > .kqrow [data-qbtn="polish"]`); await f.waitForTimeout(150);
    const solid = await f.evaluate(s => document.querySelector(`${s} > .kqrow [data-qbtn="polish"]`).classList.contains('on'), sel);
    if (!solid) errs.push(`pressing POLISH MORE on ${q} did not make it solid`);
    if (p) { const m = ((await last('state')).questions || []).find(x => x.id === q); if (!m || m.btn !== 'polish' || m.lit !== 'pressed') errs.push(`${q}'s pressed POLISH MORE did not reach the shell (${JSON.stringify(m)})`); }
    errs.push(...await foldErrors(f, q, 'polish', 'POLISH MORE'));
  }
  // Not what I meant puts the question back here and opens its words; pressed again it keeps the thread's move.
  const did = await f.evaluate(() => document.querySelector('.kqb[data-q] > .kqdid [data-qback]')?.closest('.kqb').dataset.q);
  if (did) {
    const sel = `.kqb[data-q="${did}"]`;
    await f.click(`${sel} > .kqdid [data-qback]`); await f.waitForTimeout(150);
    await f.fill(`${sel} > .kqwords.back textarea`, 'Keep it in ideas'); await f.waitForTimeout(150);
    const b = await f.evaluate(s => ({ back: document.querySelector(s).classList.contains('kqback'), btns: document.querySelector(`${s} > .kqrow .btns`).hidden,
      chip: document.querySelector(`${s} > .qhd > .qst`).textContent, prev: document.querySelector(`${s} > .kqdid [data-qback]`).dataset.qback }), sel);
    if (!b.back || !b.btns || b.chip.toLowerCase() !== b.prev) errs.push(`Not what I meant on ${did} did not show it back where it was (${JSON.stringify(b)})`);
    if (p) { const m = ((await last('state')).questions || []).find(x => x.id === did); if (!m || !m.back || m.back.text !== 'Keep it in ideas' || m.btn !== null) errs.push(`${did}'s Not what I meant did not reach the shell (${JSON.stringify(m)})`); }
    await f.click(`${sel} > .kqdid [data-qback]`); await f.waitForTimeout(100);
    if (await f.evaluate(s => document.querySelector(s).classList.contains('kqback'), sel)) errs.push(`pressing Keep it on ${did} did not undo Not what I meant`);
  }
  const open1 = ids.find(([, s]) => s === 'ideation' || s === 'polishing');
  if (open1) {
    const sel = `.kqb[data-q="${open1[0]}"]`;
    await f.click(`${sel} > .kqrow [data-qclose]`); await f.waitForTimeout(150);
    const c = await f.evaluate(s => ({ words: !document.querySelector(`${s} > .kqwords.close`).hidden, say: document.querySelector(`${s} > .kqrow .read`).textContent }), sel);
    if (!c.words || !/closes with CONTINUE/.test(c.say)) errs.push(`Close question on ${open1[0]} did not open its words (${JSON.stringify(c)})`);
    if (p) { const m = ((await last('state')).questions || []).find(x => x.id === open1[0]); if (!m || !m.close) errs.push(`${open1[0]}'s Close question did not reach the shell`); }
    await f.click(`${sel} > .kqrow [data-qclose]`); await f.waitForTimeout(100);
  }
  // A question the thread suggests closing (r1095): folded with Close question lit; Keep open unfolds it and says keep.
  const sugq = await f.evaluate(() => document.querySelector('.kqb[data-qsuggest]')?.dataset.q);
  if (sugq) {
    const sel = `.kqb[data-q="${sugq}"]`;
    const look = () => f.evaluate(s => { const b = document.querySelector(s); return { fold: b.classList.contains('kqfold'), say: b.querySelector(':scope > .kqrow .read').textContent,
      btn: b.querySelector(':scope > .kqrow [data-qclose]').textContent, why: !!b.querySelector(':scope > .kqsugl')?.getClientRects().length,
      hid: [...b.children].filter(x => !x.matches('.qhd, h3, .kqsugl, .kqrow')).every(x => !x.getClientRects().length) }; }, sel);
    let l = await look();
    if (!l.fold || !l.hid || !l.why || !/as the thread suggests/.test(l.say) || l.btn !== 'Keep open') errs.push(`${sugq}, suggested for closing, is not folded to its line with Keep open (${JSON.stringify(l)})`);
    if (p) { const m = ((await last('state')).questions || []).find(x => x.id === sugq); if (!m || !m.close || m.close.suggested !== true || m.keep) errs.push(`${sugq}'s suggested close did not reach the shell (${JSON.stringify(m)})`); }
    await f.click(`${sel} > .kqrow [data-qclose]`); await f.waitForTimeout(150);
    l = await look();
    if (l.fold || l.hid || l.btn !== 'Close question') errs.push(`Keep open on ${sugq} did not unfold it (${JSON.stringify(l)})`);
    if (p) { const m = ((await last('state')).questions || []).find(x => x.id === sugq); if (!m || m.close || m.keep !== true) errs.push(`${sugq}'s Keep open did not reach the shell as keep (${JSON.stringify(m)})`); }
    await f.click(`${sel} > .kqrow [data-qclose]`); await f.waitForTimeout(150);
    if (!(await look()).fold) errs.push(`Close question on ${sugq} after Keep open did not fold it again`);
  }
  const stamps = await f.evaluate(() => [...document.querySelectorAll('.kqprev')].map(x => [x.dataset.qkind || '', x.querySelector('.kqstamp')?.textContent || '', 'qlive' in x.dataset]));
  stamps.forEach(([k, t, live]) => { if (!!k !== !!t || (k && !(live ? /^LIVE\s*OVER A [A-Z ]+$/ : /^✓ [A-Z ]+$/).test(t))) errs.push(`a preview's stamp does not follow its capture record (${k}: ${t})`); });
  if (!p) {
    const bar = await f.evaluate(() => ({ bar: !!document.querySelector('.kqbar'), sum: document.querySelector('.kqbar .sum')?.textContent || '' }));
    if (!bar.bar) errs.push('a page of questions without its bar standalone');
    else if (ids.some(([, s]) => s === 'ideation' || s === 'polishing')) {
      if (!/^(\d+ left|All \d+ answered)/.test(bar.sum)) errs.push(`the bar does not count what is left (${bar.sum})`);
      await f.click('.kqbar [data-qpeek]'); await f.waitForTimeout(100);
      const n = await f.evaluate(() => document.querySelector('.kqpeek').hidden ? -1 : document.querySelectorAll('.kqpeek .pline').length);
      if (n !== ids.filter(([, s]) => s === 'ideation' || s === 'polishing').length) errs.push(`the bar's arrow did not open one line per open question (${n})`);
      await f.click('.kqbar [data-qpeek]');
      if (await f.$('.kqbar .qleft.none')) {
        await f.click('.kqbar [data-qbar="continue"]'); await f.waitForTimeout(100);
        if (!(await f.evaluate(() => document.querySelector('.kqbar .sum').classList.contains('warn')))) errs.push('CONTINUE with a question not answered did not check first');
      }
    }
    return errs;
  }
  if (await f.evaluate(() => { const b = document.querySelector('.kqbar'); return !!(b && b.getClientRects().length); })) errs.push('the kit draws its own bar on the board: the board draws it');
  const open = ids.filter(([, s]) => s === 'ideation' || s === 'polishing').map(([q]) => q);
  if (!('q' in (await last('state')))) errs.push('the state message has no q (the question in view)');
  if (open.length) {
    const to = open[open.length - 1];
    await p.evaluate(x => window.tell({ type: 'goto', q: x }), to); await p.waitForTimeout(1200);
    if ((await last('state')).q !== to) errs.push(`the shell's goto ${to} did not bring it into view`);
    await p.evaluate(x => window.tell({ type: 'sent', q: x, act: 'revise', say: 'Sent: another round' }), to); await p.waitForTimeout(300);
    const fold = await f.evaluate(x => document.querySelector(`.kqb[data-q="${x}"] .qline.q-sent .ans`)?.textContent, to);
    if (fold !== 'Sent: another round') errs.push(`the shell's sent did not fold ${to} to its line (${fold})`);
  }
  const re = await f.$('.qline [data-qact="reopen"]');
  if (re) {
    await re.click(); await p.waitForTimeout(150);
    const m = await last('act');
    if (!m || m.act !== 'reopen' || !m.q) errs.push('Reopen did not reach the shell');
  }
  const add = await f.$('[data-qadd]');
  if (!add) errs.push('a page of questions without Add a question');
  else {
    await add.fill('Does it need a sound?'); await f.click('[data-qact="add"]'); await p.waitForTimeout(150);
    const m = await last('act');
    if (!m || m.act !== 'add' || m.text !== 'Does it need a sound?') errs.push('Add a question did not reach the shell');
  }
  // The round's board: Reopen and Add a question wait on the page and ride in the state message.
  await p.evaluate(() => window.tell({ type: 'round' })); await p.waitForTimeout(150);
  const acts = (await p.evaluate(() => window.got.filter(m => m.type === 'act').length));
  const re2 = await f.$('.qline [data-qact="reopen"]:not([disabled])');
  if (re2) {
    const id = await re2.evaluate(x => x.closest('[data-q]').dataset.q);
    await re2.click(); await p.waitForTimeout(150);
    const m = ((await last('state')).questions || []).find(x => x.id === id);
    if (!m || m.reopen !== true || !m.btn) errs.push(`Reopen on the round's board did not ride in the state with a button (${JSON.stringify(m)})`);
  }
  if (add) {
    await add.fill('Is it loud enough?'); await f.click('[data-qact="add"]'); await p.waitForTimeout(150);
    const s = await last('state');
    if (!(s.adds || []).includes('Is it loud enough?') || !(await f.$('.kqpending'))) errs.push(`Add a question on the round's board did not wait on the page (${JSON.stringify(s.adds)})`);
  }
  if ((await p.evaluate(() => window.got.filter(m => m.type === 'act').length)) !== acts) errs.push('the page sent act on the round\'s board');
  if (open.length) {
    const q = open[0];
    const pressed = await f.evaluate(x => [...document.querySelectorAll(`.kqb[data-q="${x}"] > .kqrow [data-qbtn]`)].map(b => b.dataset.qbtn)[0], q);
    await p.evaluate(([x, k]) => window.tell({ type: 'restore', state: {}, notes: {}, questions: [{ id: x, btn: k, lit: 'pressed', new: true }] }), [q, pressed]); await p.waitForTimeout(200);
    const m = ((await last('state')).questions || []).find(x => x.id === q);
    if (!m || m.btn !== pressed || m.lit !== 'pressed') errs.push(`the shell's restore did not put back ${q}'s pressed ${pressed} (${JSON.stringify(m)})`);
    if (!(await f.evaluate(x => document.querySelector(`.kqb[data-q="${x}"] .qnew`), q))) errs.push(`the shell's restore new: true did not mark ${q} NEW`);
    // A restored ANSWER, IDEATE MORE or POLISH MORE comes back folded, as he left it, with no motion and no scroll.
    const st = ids.find(([x]) => x === q)[1], k = st === 'ideation' ? 'ideate' : 'polish';
    await p.evaluate(([x, b]) => window.tell({ type: 'restore', state: {}, notes: {}, questions: [{ id: x, btn: b, lit: 'pressed' }] }), [q, k]); await p.waitForTimeout(60);
    const r = await f.evaluate(x => { const b = document.querySelector(`.kqb[data-q="${x}"]`); return { fold: b.classList.contains('kqtick'), h: b.style.height }; }, q);
    if (!r.fold || r.h) errs.push(`the shell's restore of ${q}'s pressed ${k} did not come back folded at once (${JSON.stringify(r)})`);
    await p.evaluate(x => window.tell({ type: 'restore', state: {}, notes: {}, questions: [{ id: x, btn: null }] }), q); await p.waitForTimeout(60);
  }
  return errs;
}

// A pick inside an open question that is not one of its own options (a choice row, a toggle, a verdict; a part such as
// a mixer, which reports only through Mock.refresh) touches it as its options do: ideation keeps IDEATE MORE dashed
// and ANSWER unpressable until an option is picked (the board refuses ANSWER with none), polishing lights BUILD, and hosted it reaches the shell as touched with that button suggested. Runs first, on untouched
// questions.
async function innerPickErrors(f, p, last) {
  const errs = [];
  const lit = q => f.evaluate(x => [...document.querySelectorAll(`.kqb[data-q="${x}"] > .kqrow [data-qbtn]`)].filter(b => b.classList.contains('sug') || b.classList.contains('on')).map(b => b.dataset.qbtn).join(' '), q);
  const want = st => st === 'ideation' ? 'ideate' : 'build';
  const shell = async (q, k, how) => {
    if (!p) return;
    const m = ((await last('state'))?.questions || []).find(x => x.id === q);
    if (!m || m.touched !== true || m.btn !== k || m.lit !== 'suggested') errs.push(`${how} inside ${q} did not reach the shell as touched with ${k} suggested (${JSON.stringify(m)})`);
  };
  const pick = await f.evaluate(() => {
    const b = [...document.querySelectorAll('.kqb[data-q]:not(.kqfold):not(.kqtick)')].find(x => (x.dataset.qstate === 'ideation' || x.dataset.qstate === 'polishing') && x.querySelector('.seg[data-pick] button[data-v]:not([aria-pressed="true"]), .tog[data-pick]'));
    if (!b) return null;
    const x = b.querySelector('.seg[data-pick] button[data-v]:not([aria-pressed="true"]), .tog[data-pick]');
    x.setAttribute('data-shot-inner', '');
    return [b.dataset.q, b.dataset.qstate];
  });
  if (pick) {
    const [q, st] = pick, was = await lit(q);
    await f.click('[data-shot-inner]'); await f.waitForTimeout(200);
    const now = await lit(q);
    if (st === 'ideation' && !await f.evaluate(x => document.querySelector(`.kqb[data-q="${x}"] > .kqrow [data-qbtn="answer"]`).disabled, q)) errs.push(`${q}: ANSWER can be pressed with no option picked`);
    if (now !== want(st) || (was === now && st !== 'ideation')) errs.push(`a picker inside ${q} did not light ${want(st).toUpperCase()} dashed (${was || 'none'} → ${now || 'none'})`);
    if (await f.evaluate(x => document.querySelector(`.kqb[data-q="${x}"]`).classList.contains('kqtick'), q)) errs.push(`a picker inside ${q} folded it: only a press folds`);
    await shell(q, want(st), 'a picker');
  }
  const part = await f.evaluate(() => {
    const b = [...document.querySelectorAll('.kqb[data-q]:not(.kqfold):not(.kqtick)')].find(x => x.dataset.qstate === 'polishing' && !x.querySelector('[data-shot-inner]'));
    if (!b) return null;
    let v = 0;
    Mock.hostPart('shotprobe', { label: '', get: () => ({ v }), set: o => { v = o && o.v || 0; }, said: () => '' });
    window.shotProbe = () => { v++; Mock.refresh(); };
    return b.dataset.q;
  });
  if (part) {
    const was = await lit(part);
    await f.evaluate(() => Mock.refresh()); await f.waitForTimeout(100);
    if (await lit(part) !== was) errs.push(`a part's refresh with nothing changed touched ${part}`);
    await f.click(`.kqb[data-q="${part}"] h3`);
    await f.evaluate(() => window.shotProbe()); await f.waitForTimeout(200);
    const now = await lit(part);
    if (now !== 'build' || was === now) errs.push(`a part changed inside ${part} did not light BUILD dashed (${was || 'none'} → ${now || 'none'})`);
    await shell(part, 'build', 'a part');
  }
  return errs;
}

// The kit's own pickers inside a question (README: Questions, r1105): an ideation options row picks what it shows
// (TODAY only shows) and lights ANSWER; LOOKING AT changes what is shown (its when= layer follows) and never touches
// the question; a toggle and a slider touch it and ride in its state (choices on/off, values); a polishing part on
// Change lights POLISH MORE and greys BUILD, every part judged with none on Change lights BUILD, and a Drop says it is
// left out; a tool's change touches its own question and rides as that question's parts and said; each says SHOWN AS.
async function componentErrors(f, p, last) {
  const errs = [];
  const mine = async q => ((await last('state'))?.questions || []).find(x => x.id === q);
  const lit = q => f.evaluate(x => [...document.querySelectorAll(`.kqb[data-q="${x}"] > .kqrow [data-qbtn]`)].filter(b => b.classList.contains('sug') || b.classList.contains('on')).map(b => b.dataset.qbtn).join(' '), q);
  const q = sel => f.evaluate(s => document.querySelector(s)?.closest('.kqb[data-q]')?.dataset.q || null, sel);
  const row = await q('.kqb[data-qstate="ideation"] .seg[data-qc="answer"]');
  if (row) {
    const sel = `.kqb[data-q="${row}"]`;
    if (!(await f.$(`${sel} > .kqshown`))) errs.push(`${row} holds the kit's pickers but has no SHOWN AS line`);
    const view = await f.evaluate(s => { const x = document.querySelector(`${s} .seg[data-qv] [data-qvo][aria-pressed="false"]`); if (!x) return null; x.setAttribute('data-shot-view', ''); return [x.closest('.seg').dataset.qv, x.dataset.qvo]; }, sel);
    if (view) {
      const was = await lit(row);
      await f.click('[data-shot-view]'); await f.waitForTimeout(150);
      const got = await f.evaluate(([s, k, v]) => ({ on: document.querySelector('[data-shot-view]').getAttribute('aria-pressed'),
        layer: [...document.querySelectorAll(`${s} [data-when="${s.match(/"(Q\d+)"/)[1]}.${k}=${v}"]`)].every(e => e.classList.contains('k-on')) }), [sel, ...view]);
      if (got.on !== 'true' || !got.layer) errs.push(`LOOKING AT ${view.join('=')} on ${row} did not light or show its layer (${JSON.stringify(got)})`);
      if (await lit(row) !== was) errs.push(`a LOOKING AT press on ${row} changed its button: it is never his answer`);
      if (p) { const m = await mine(row); if (!m || m.touched || m.view?.[view[0]] !== view[1]) errs.push(`${row}'s LOOKING AT did not reach the shell as its view, untouched (${JSON.stringify(m)})`); }
    }
    await f.click(`${sel} .seg[data-qc="answer"] [data-qo="today"]`); await f.waitForTimeout(100);
    if (await f.evaluate(s => document.querySelector(`${s} .seg[data-qc="answer"] [data-qo="today"]`).getAttribute('aria-pressed') === 'true', sel)) errs.push(`${row}'s TODAY can be picked`);
    const opt = await f.evaluate(s => document.querySelector(`${s} .seg[data-qc="answer"] [data-qo]:not([data-qo="today"])`).dataset.qo, sel);
    await f.click(`${sel} .seg[data-qc="answer"] [data-qo="${opt}"]`); await f.waitForTimeout(150);
    const got = await f.evaluate(([s, o]) => ({ on: document.querySelector(`${s} [data-qo="${o}"]`).getAttribute('aria-pressed'), shown: document.querySelector(s).dataset.shown }), [sel, opt]);
    if (got.on !== 'true' || got.shown !== opt || await lit(row) !== 'answer') errs.push(`${row}'s option ${opt} pressed did not pick it, show it and light ANSWER (${JSON.stringify(got)} ${await lit(row)})`);
    if (p) { const m = await mine(row); if (!m || !m.picked.includes(opt) || m.btn !== 'answer' || !m.touched) errs.push(`${row}'s options row did not reach the shell (${JSON.stringify(m)})`); }
  }
  const tq = await q('.kqb [data-qtog]');
  if (tq) {
    const t = `.kqb[data-q="${tq}"] [data-qtog]`, k = await f.evaluate(x => document.querySelector(x).dataset.qtog, t);
    const was = await f.evaluate(x => document.querySelector(x).getAttribute('aria-pressed'), t);
    await f.click(t); await f.waitForTimeout(150);
    const now = await f.evaluate(x => document.querySelector(x).getAttribute('aria-pressed'), t);
    if (now === was) errs.push(`${tq}'s toggle ${k} did not switch`);
    if (p) { const m = await mine(tq); if (!m || !m.touched || m.choices[k] !== (now === 'true' ? 'on' : 'off')) errs.push(`${tq}'s toggle did not reach the shell as ${k} on/off (${JSON.stringify(m)})`); }
  }
  const rq = await q('.kqb .kqrange[data-qr]');
  if (rq) {
    const r = `.kqb[data-q="${rq}"] .kqrange[data-qr]`;
    const got = await f.evaluate(x => {
      const box = document.querySelector(x), inp = box.querySelector('input'), v = Number(inp.max);
      inp.value = String(v); inp.dispatchEvent(new Event('input', { bubbles: true }));
      return { k: box.dataset.qr, v, out: box.querySelector('output').textContent };
    }, r);
    await f.waitForTimeout(150);
    if (!got.out.startsWith(String(got.v))) errs.push(`${rq}'s slider ${got.k} did not say its value (${got.out})`);
    if (p) { const m = await mine(rq); if (!m || !m.touched || m.values?.[got.k] !== got.v) errs.push(`${rq}'s slider did not reach the shell as values.${got.k} = ${got.v} (${JSON.stringify(m)})`); }
  }
  const pq = await q('.kqb[data-qstate="polishing"] .seg[data-qverd]');
  if (pq) {
    const sel = `.kqb[data-q="${pq}"]`, ids = await f.evaluate(s => [...document.querySelectorAll(`${s} .seg[data-qverd]`)].map(x => x.dataset.qverd), sel);
    const v = (id, w) => f.click(`${sel} .seg[data-qverd="${id}"] [data-v="${w}"]`).then(() => f.waitForTimeout(100));
    const read = () => f.evaluate(s => document.querySelector(`${s} > .kqrow .read`).textContent, sel);
    const build = () => f.evaluate(s => document.querySelector(`${s} > .kqrow [data-qbtn="build"]`).disabled, sel);
    if (!/judge each part/.test(await read())) errs.push(`${pq} with no part judged does not ask to judge each part (${await read()})`);
    await v(ids[0], 'change');
    if (await lit(pq) !== 'polish' || !(await build()) || !/on Change/.test(await read())) errs.push(`${pq} with ${ids[0]} on Change did not light POLISH MORE and grey BUILD (${await lit(pq)} ${await read()})`);
    if (p) { const m = await mine(pq); if (!m || m.verdicts?.[ids[0]] !== 'change' || m.btn !== 'polish') errs.push(`${pq}'s Change did not reach the shell (${JSON.stringify(m)})`); }
    for (const id of ids) await v(id, 'keep');
    await v(ids[ids.length - 1], 'drop');
    if (await lit(pq) !== 'build' || await build() || !/left out of the build/.test(await read())) errs.push(`${pq} with every part judged and none on Change did not light BUILD and say the Drop (${await lit(pq)} ${await read()})`);
    if (p) { const m = await mine(pq); if (!m || m.verdicts?.[ids[ids.length - 1]] !== 'drop' || m.btn !== 'build') errs.push(`${pq}'s verdicts did not reach the shell (${JSON.stringify(m)})`); }
  }
  const oq = await q('.kqb .kqtool[data-qpart] .costchart');
  if (oq) {
    const name = await f.evaluate(x => document.querySelector(`.kqb[data-q="${x}"] .kqtool`).dataset.qpart, oq);
    const was = await lit(oq);
    const step = await f.evaluateHandle(x => [...document.querySelectorAll(`.kqb[data-q="${x}"] .kqtool .cstep`)].find(g => g.textContent.trim() === '+'), oq);
    if (step.asElement()) { await step.asElement().click(); await f.waitForTimeout(200); }
    if (await lit(oq) === was) errs.push(`a change on ${oq}'s tool did not touch it (${was || 'none'})`);
    if (p) { const m = await mine(oq); if (!m || !m.touched || !m.parts || !(name in m.parts) || typeof m.said?.[name] !== 'string') errs.push(`${oq}'s tool did not reach the shell as its parts and said (${JSON.stringify(m)})`); }
  }
  // The page's own pickers inside a question (p.controls() under p.into(q), r1131): each press says its key and words
  // in the question's own line and reaches the shell as the question's said, never as a line beside the questions.
  for (const k of await f.evaluate(() => [...document.querySelectorAll('.kqb[data-q] .seg[data-pick], .kqb[data-q] .tog[data-pick]')].map(x => x.dataset.pick))) {
    const pq = await q(`[data-pick="${k}"]`), sel = `.kqb[data-q="${pq}"]`;
    const n = await f.evaluate(k => { const x = document.querySelector(`.seg[data-pick="${k}"][data-verdict]`); return x ? x.closest('[data-item]').dataset.item : k; }, k);
    const hit = await f.evaluate(([s, k]) => {
      const tog = document.querySelector(`${s} .tog[data-pick="${k}"]`);
      const b = tog || document.querySelector(`${s} .seg[data-pick="${k}"] button[data-v]:not([aria-pressed="true"])`);
      if (!b) return null;
      b.setAttribute('data-shot-pick', '');
      return true;
    }, [sel, k]);
    if (!hit) continue;
    await f.click('[data-shot-pick]'); await f.waitForTimeout(150);
    const w = await f.evaluate(k => {
      const tog = document.querySelector(`.tog[data-pick="${k}"]`);
      if (tog) return (tog.getAttribute('aria-pressed') === 'true' ? tog.dataset.sayOn ?? tog.textContent.trim() : tog.dataset.sayOff ?? '') || null;
      const b = document.querySelector(`.seg[data-pick="${k}"] button[aria-pressed="true"]`);
      return b ? b.dataset.say ?? b.textContent.trim() : null;
    }, k);
    await f.evaluate(() => document.querySelector('[data-shot-pick]').removeAttribute('data-shot-pick'));
    const text = await f.evaluate(() => Mock.text());
    const line = text.split('\n').find(l => l.startsWith(`${pq} `)) || '';
    if (w && !line.includes(`${n} ${w}`)) errs.push(`${pq}'s picker ${k} is not in its question's line as "${n} ${w}" (${line})`);
    if (p) {
      const st = await last('state'), m = (st?.questions || []).find(x => x.id === pq);
      if (!m || !m.touched || (w && m.said?.[n] !== w)) errs.push(`${pq}'s picker ${k} did not reach the shell as its said (${JSON.stringify(m)})`);
      const beside = String(st?.summary || '').split(' · ').filter(l => !/^Q\d+ /.test(l) && w && l.includes(w));
      if (beside.length) errs.push(`${pq}'s picker ${k} is beside the questions in the summary (${beside.join(' · ')})`);
    }
  }
  // A note on an item inside a question still says so in the summary (only its picks moved into the question's line).
  const ni = await f.evaluate(() => [...document.querySelectorAll('.kqb[data-q] [data-item]')].map(x => x.dataset.item).find(l => l && document.querySelector(`[data-note="${l}"]`)) || null);
  if (ni && p) {
    await f.fill(`[data-note="${ni}"]`, 'shot note'); await f.waitForTimeout(300);
    const st = await last('state');
    if (!String(st?.summary || '').split(' · ').includes(`${ni} note`)) errs.push(`a note on ${ni} inside its question is not in the summary (${st?.summary})`);
    await f.fill(`[data-note="${ni}"]`, ''); await f.waitForTimeout(200);
  }
  // A size lineup in a question (q.tool(p.sizes(...))): a box drawn inside its question, never over the page; a click on
  // an item opens its dock, a resize there touches the question, lists in its SIZE CHANGES and the page's copy text,
  // and reaches the shell as the question's `sizes` part with its said line.
  const zq = await q('.kqb .kqtool[data-qpart] .szq');
  if (zq) {
    const sel = `.kqb[data-q="${zq}"] .szq`;
    await f.evaluate(s => document.querySelector(s).scrollIntoView({ block: 'center' }), sel); await f.waitForTimeout(250);
    const box = await f.evaluate(s => {
      const z = document.querySelector(s), c = z.querySelector('#sky'), r = c.getBoundingClientRect(), b = z.getBoundingClientRect();
      // Hosted, the sprites come from another origin: a canvas they taint has drawn them.
      let drawn = true;
      try {
        const px = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, seen = new Set();
        for (let i = 0; i < px.length && seen.size < 3; i += 4 * 97) seen.add(`${px[i]},${px[i + 1]},${px[i + 2]}`);
        drawn = seen.size > 1;
      } catch (err) { /* tainted */ }
      return { w: Math.round(r.width), h: Math.round(r.height), inside: r.left >= b.left - 1 && r.right <= b.right + 1 && r.top >= b.top - 1 && r.bottom <= b.bottom + 1, drawn };
    }, sel);
    if (!box.w || !box.h || !box.inside || !box.drawn) errs.push(`${zq}'s size lineup is not a drawn box inside its question (${JSON.stringify(box)})`);
    const was = await lit(zq);
    const id = await f.evaluate(s => JSON.parse(document.querySelector(`${s} script#sizes`).textContent).items[0].id, sel);
    const at = await f.evaluate(([s, i]) => { const r = document.querySelector(`${s} #sky`).getBoundingClientRect(), a = Mock.sizeAt(i); return a && { x: a.x - r.left, y: a.y - r.top - 4 }; }, [sel, id]);
    if (at) await f.locator(`${sel} #sky`).click({ position: at });
    await f.waitForTimeout(150);
    const dock = await f.evaluate(s => !document.querySelector(`${s} #sdock`).hidden, sel);
    if (!dock) errs.push(`a click on ${id} in ${zq}'s size lineup did not open its dock`);
    await f.evaluate(s => { const k = document.querySelector(`${s} #sk`); k.value = '100'; k.dispatchEvent(new Event('input', { bubbles: true })); }, sel);
    await f.waitForTimeout(200);
    const got = await f.evaluate(s => ({ panel: document.querySelector(`${s} .szpicks pre`).textContent, copy: document.querySelector('.picks pre')?.textContent || '' }), sel);
    if (!dock) { /* the resize needs the dock */ } else if (await lit(zq) === was) errs.push(`a resize in ${zq}'s size lineup did not touch it (${was || 'none'})`);
    else if (!got.panel.includes(id)) errs.push(`${zq}'s SIZE CHANGES does not list the resize of ${id} (${got.panel})`);
    else if (!p && !/^SIZES$/m.test(got.copy)) errs.push(`the copy text does not carry ${zq}'s size changes under SIZES (${got.copy})`);
    if (dock && p) { const m = await mine(zq); if (!m || !m.touched || !m.parts?.sizes || !Object.keys(m.parts.sizes).length || !/size change/.test(m.said?.sizes || '')) errs.push(`${zq}'s size lineup did not reach the shell as its sizes part and said (${JSON.stringify(m)})`); }
  }
  return errs;
}

// A polishing preview's tools and the other r1105 preview kinds (README: Questions): each tab of the strip shows its
// pane alone and is never a pick (the question's button and touched stay as they were); AGAINST TODAY is the compare
// line, CLOSE-UPS draws its insets, MORE ANGLES each still with its stamp; a film has play / pause and a scrub line
// that work; a live preview is stamped LIVE · OVER A <kind> and its markup follows the question's picks; a pitch-card
// option shows its card when its chip is pressed.
async function previewToolErrors(f, p, last) {
  const errs = [];
  const mine = async q => ((await last('state'))?.questions || []).find(x => x.id === q);
  const lit = q => f.evaluate(x => [...document.querySelectorAll(`.kqb[data-q="${x}"] > .kqrow [data-qbtn]`)].filter(b => b.classList.contains('sug') || b.classList.contains('on')).map(b => b.dataset.qbtn).join(' '), q);
  const tq = await f.evaluate(() => {
    // A folded question (suggested closing, or pressed) hides its pickers: skip it (report #885).
    const x = document.querySelector('.kqb:not([data-qsuggest]):not(.kqfold):not(.kqtick) .kqprev.kqtooled');
    if (!x) return null;
    const b = x.closest('.kqb[data-q]');
    // Light what this preview is made for, so it is the one on show.
    (x.dataset.qwhen || '').split(' ').filter(Boolean).map(c => c.split('=')).forEach(([k, v]) => b.querySelector(`.seg[data-qc="${k}"] [data-qo="${v}"]`)?.click());
    return b.dataset.q;
  });
  if (tq) {
    await f.waitForTimeout(150);
    const sel = `.kqb[data-q="${tq}"] .kqprev.kqtooled`;
    if (!(await f.evaluate(s => document.querySelector(s).classList.contains('kshown'), sel))) errs.push(`${tq}'s preview with tools is not on show once its picks are lit`);
    const was = [await lit(tq), p ? (await mine(tq))?.touched : null];
    const tabs = await f.evaluate(s => [...document.querySelectorAll(`${s} > .kqtools [data-qtool]`)].map(b => b.dataset.qtool), sel);
    for (const t of [...tabs.slice(1), 'round']) {
      await f.click(`${sel} > .kqtools [data-qtool="${t}"]`); await f.waitForTimeout(250);
      const got = await f.evaluate(([s, k]) => ({ pressed: [...document.querySelectorAll(`${s} > .kqtools [aria-pressed="true"]`)].map(b => b.dataset.qtool),
        shown: [...document.querySelectorAll(`${s} > .kqtp`)].filter(x => x.getClientRects().length).map(x => x.dataset.qtp),
        cmp: !!document.querySelector(`${s} > .kqtp[data-qtp="today"] .compare .cbox input`),
        zoom: [...document.querySelectorAll(`${s} .kqcloses canvas.zoom`)].length,
        stills: [...document.querySelectorAll(`${s} .kqangles figure`)].map(x => x.querySelector('.kqst')?.textContent || '') }), [sel, t]);
      if (got.pressed.join() !== t || got.shown.join() !== t) errs.push(`${tq}'s ${t} tab did not show its pane alone (${JSON.stringify(got)})`);
      if (t === 'today' && !got.cmp) errs.push(`${tq}'s AGAINST TODAY has no compare line`);
      if (t === 'close' && got.zoom < 1) errs.push(`${tq}'s CLOSE-UPS drew no inset`);
      if (t === 'more' && (!got.stills.length || got.stills.some(s => !/^✓ [A-Z ]+$/.test(s)))) errs.push(`${tq}'s MORE ANGLES stills lack their stamps (${got.stills})`);
    }
    const now = [await lit(tq), p ? (await mine(tq))?.touched : null];
    if (now.join() !== was.join()) errs.push(`a tab of ${tq}'s preview tools changed the question (${was} → ${now}): it is never a pick`);
  }
  const film = await f.evaluate(async () => {
    const v = document.querySelector('.kqprev video'), bar = v && v.nextElementSibling;
    if (!v) return null;
    if (!bar || !bar.classList.contains('kqfilm')) return { bar: false };
    const btn = bar.querySelector('button'), r = bar.querySelector('input');
    v.pause(); await new Promise(res => setTimeout(res, 50));
    const paused = btn.textContent;
    btn.click(); await new Promise(res => setTimeout(res, 300));
    const playing = !v.paused && btn.textContent;
    btn.click(); await new Promise(res => setTimeout(res, 50));
    r.value = '500'; r.dispatchEvent(new Event('input', { bubbles: true })); await new Promise(res => setTimeout(res, 300));
    return { bar: true, paused, playing, stopped: v.paused, at: v.duration ? Math.round(v.currentTime / v.duration * 10) : -1 };
  });
  if (film && (!film.bar || !/PLAY/.test(film.paused) || !/PAUSE/.test(film.playing || '') || !film.stopped || film.at !== 5)) errs.push(`a film preview's play / pause / scrub line does not work (${JSON.stringify(film)})`);
  const lq = await f.evaluate(() => document.querySelector('.kqb:not([data-qsuggest]):not(.kqfold):not(.kqtick) .kqprev[data-qlive]')?.closest('.kqb[data-q]')?.dataset.q || null);
  if (lq) {
    const sel = `.kqb[data-q="${lq}"]`;
    const stamp = await f.evaluate(s => document.querySelector(`${s} .kqprev[data-qlive] .kqstamp`)?.textContent || '', sel);
    if (!/^LIVE\s*OVER A [A-Z ]+$/.test(stamp)) errs.push(`${lq}'s live preview is not stamped LIVE · OVER A <kind> (${stamp})`);
    // A part may follow a finer choice (.seg[data-qc]) or a LOOKING AT setter (.kqvseg[data-qv], report #879): for each
    // key a part follows, press whichever of this question's setters names it; a part no setter here reaches is skipped.
    const picks = await f.evaluate(s => {
      const b = document.querySelector(s), id = b.dataset.q, out = [];
      for (const e of b.querySelectorAll('.kqprev[data-qlive] [data-when]')) {
        const m = !e.classList.contains('k-on') && e.dataset.when.match(/^(Q\d+)\.([\w.-]+)=([\w.-]+)$/);
        if (!m || m[1] !== id || out.some(([k]) => k === m[2])) continue;
        const x = b.querySelector(`.seg[data-qc="${CSS.escape(m[2])}"] [data-qo="${CSS.escape(m[3])}"], .seg[data-qv="${CSS.escape(m[2])}"] [data-qvo="${CSS.escape(m[3])}"]`);
        if (!x) continue;
        x.setAttribute('data-shot-live', String(out.length));
        out.push([m[2], m[3]]);
      }
      return out;
    }, sel);
    for (const [i, pick] of picks.entries()) {
      await f.click(`${sel} [data-shot-live="${i}"]`); await f.waitForTimeout(150);
      if (!(await f.evaluate(([s, k, v]) => document.querySelector(`${s} .kqprev[data-qlive] [data-when$=".${k}=${v}"]`).classList.contains('k-on'), [sel, ...pick]))) errs.push(`${lq}'s live UI did not follow ${pick.join('=')}`);
    }
  }
  const pt = await f.evaluate(() => { const a = document.querySelector('.kqb:not([data-qsuggest]):not(.kqfold):not(.kqtick) .kigrid > .kidea.pitch'); return a ? [a.closest('.kqb[data-q]').dataset.q, a.dataset.show] : null; });
  if (pt) {
    const sel = `.kqb[data-q="${pt[0]}"]`;
    await f.click(`${sel} .kishow[data-show="${pt[1]}"]`); await f.waitForTimeout(150);
    const got = await f.evaluate(([s, k]) => { const a = document.querySelector(`${s} .kigrid > [data-show="${k}"]`); return { shown: !!a.getClientRects().length, h3: a.querySelector('h3')?.textContent, rows: a.querySelectorAll('dl dt').length }; }, [sel, pt[1]]);
    if (!got.shown || !got.h3 || !got.rows) errs.push(`${pt[0]}'s pitch card ${pt[1]} did not show with its name and rows (${JSON.stringify(got)})`);
  }
  return errs;
}

// A press of `btn` on question q (already made, solid): the question folds to its line saying `word`, and the page
// moves on to the next question left, or keeps the line in view; a tap on the line opens it with the press kept and
// Fold in its row, Fold folds it again, and the press let go leaves it open.
async function foldErrors(f, q, btn, word) {
  const errs = [], sel = `.kqb[data-q="${q}"]`;
  if (!(await f.evaluate(s => document.querySelector(`${s} > .kqrow [data-qbtn].on`), sel))) await f.click(`${sel} > .kqrow [data-qbtn="${btn}"]`);
  await f.waitForTimeout(900);
  const got = await f.evaluate(s => {
    const b = document.querySelector(s), l = b.querySelector(':scope > .qtick'), r = l && l.getBoundingClientRect();
    return { fold: b.classList.contains('kqtick'), word: l?.querySelector('.w')?.textContent, ans: l?.querySelector('.ans')?.textContent,
      shown: !!r && r.height > 0 && r.height < 60, row: !!b.querySelector(':scope > .kqrow').getClientRects().length, h: b.style.height,
      // The block holds its line: a rule for another .kqtick (a slider's today mark once had the name) pinned it at 7 px,
      // and on a phone the wrapped lines ran over each other.
      held: !!r && b.getBoundingClientRect().height >= r.height - 1 };
  }, sel);
  if (!got.fold || !got.shown || got.row || got.word !== word || !got.ans || got.h || !got.held) errs.push(`pressing ${word} on ${q} did not fold it to its line (${JSON.stringify(got)})`);
  const next = await f.evaluate(s => {
    const b = document.querySelector(s), open = [...document.querySelectorAll('.kqb[data-q]:not(.kqsent):not(.kqtick)')].filter(x => x.querySelector(':scope > .kqrow [data-qbtn]') && !x.querySelector(':scope > .kqrow [data-qbtn].on') && !x.classList.contains('kqback') && !x.classList.contains('kqclose'));
    const n = open.find(x => b.compareDocumentPosition(x) & Node.DOCUMENT_POSITION_FOLLOWING) || open[0], se = document.scrollingElement;
    return n ? { id: n.dataset.q, top: Math.round(n.getBoundingClientRect().top), end: se.scrollTop >= se.scrollHeight - innerHeight - 2, start: se.scrollTop <= 0 } : null;
  }, sel);
  if (next && Math.abs(next.top - 12) > 3 && !(next.top > 12 && next.start) && !(next.top < 12 && next.end)) errs.push(`folding ${q} did not move the page on to ${next.id} (its top at ${next.top})`);
  await f.click(`${sel} > .qtick`); await f.waitForTimeout(150);
  const open = await f.evaluate(s => { const b = document.querySelector(s); return { fold: b.classList.contains('kqtick'), on: b.querySelector(':scope > .kqrow .on')?.dataset.qbtn, link: !b.querySelector(':scope > .kqrow [data-qrefold]').hidden }; }, sel);
  if (open.fold || open.on !== btn || !open.link) errs.push(`a tap on ${q}'s line did not open it with ${word} kept and Fold in its row (${JSON.stringify(open)})`);
  await f.click(`${sel} > .kqrow [data-qrefold]`); await f.waitForTimeout(900);
  if (!(await f.evaluate(s => document.querySelector(s).classList.contains('kqtick'), sel))) errs.push(`Fold on ${q} did not fold it again`);
  await f.click(`${sel} > .qtick`); await f.waitForTimeout(150);
  await f.click(`${sel} > .kqrow [data-qbtn="${btn}"]`); await f.waitForTimeout(150);
  const gone = await f.evaluate(s => { const b = document.querySelector(s); return { fold: b.classList.contains('kqtick'), on: !!b.querySelector(':scope > .kqrow .on'), link: !b.querySelector(':scope > .kqrow [data-qrefold]').hidden }; }, sel);
  if (gone.fold || gone.on || gone.link) errs.push(`letting go of ${word} on ${q} did not leave it open with nothing pressed (${JSON.stringify(gone)})`);
  return errs;
}

// Every clip pagekit's sounds() and videos() named loads (Mock.sound.check, Mock.video.check): a clip the frame's CSP
// or the server refuses is silent or blank.
// A report (README: Reports): its #mock-report block names every section in order with what changed, the counts in it
// match the page, it has no picks, its contents list scrolls each section to the top without leaving the page (hosted,
// the frame's <base> would load another page for a plain #s2 link), and an address naming a section goes to it.
async function reportErrors(f) {
  const got = await f.evaluate(() => {
    const blk = document.getElementById('mock-report');
    if (!document.querySelector('.krp')) return blk ? { errs: ['a #mock-report block on a page that is not a report'] } : null;
    const errs = [];
    let r = null;
    try { r = JSON.parse(blk.textContent); } catch (e) { return { errs: [`no readable #mock-report block (${e.message})`] }; }
    if (r.v !== 1) errs.push(`#mock-report v ${r.v}, not 1`);
    const secs = [...document.querySelectorAll('section.krps')];
    const named = secs.map((s, i) => [s.id, s.querySelector('h2').textContent.replace(/^\d+/, '').trim(), s.classList.contains('krpchg')]);
    if (secs.length !== (r.sections || []).length) errs.push(`#mock-report lists ${(r.sections || []).length} sections, the page has ${secs.length}`);
    named.forEach(([id, t, ch], i) => {
      const b = (r.sections || [])[i] || {};
      if (id !== `s${i + 1}` || b.id !== id) errs.push(`section ${i + 1} is #${id}, the block says ${b.id}`);
      if (b.title !== t) errs.push(`section ${id} is "${t}", the block says "${b.title}"`);
      if (!!b.changed !== ch) errs.push(`section ${id} ${ch ? 'is' : 'is not'} marked changed, the block says ${b.changed}`);
      if (ch && !secs[i].querySelector('.krpct')?.textContent.includes(`CHANGED IN REV ${r.rev}`)) errs.push(`changed section ${id} has no CHANGED IN REV ${r.rev}`);
    });
    const toc = [...document.querySelectorAll('.krptoc a[data-rpgo]')].map(a => a.dataset.rpgo);
    if (toc.join(' ') !== named.map(n => n[0]).join(' ')) errs.push(`the contents list ${toc.join(' ')}, the sections are ${named.map(n => n[0]).join(' ')}`);
    const n = { pictures: document.querySelectorAll('.krp img').length, clips: document.querySelectorAll('.krp [data-video], .krp .flip').length,
      sounds: document.querySelectorAll('.krp .ksound').length, tables: document.querySelectorAll('.krp table').length,
      charts: document.querySelectorAll('.krp .bars, .krp .costchart').length };
    for (const k in n) if ((r.has || {})[k] !== n[k]) errs.push(`#mock-report has ${(r.has || {})[k]} ${k}, the page ${n[k]}`);
    if (!(r.words > 0)) errs.push('#mock-report counts no words');
    if (!(r.summary || []).length) errs.push('a report with no summary lines');
    if (document.querySelector('[data-item], .picks')) errs.push('a report with picks or items on it');
    return { errs, ids: toc };
  });
  if (!got) return [];
  const errs = got.errs;
  const href = await f.evaluate(() => location.href);
  for (const id of got.ids || []) {
    await f.click(`.krptoc a[data-rpgo="${id}"]`);
    await f.waitForTimeout(150);
    const at = await f.evaluate(i => ({ href: location.href, top: document.getElementById(i)?.getBoundingClientRect().top,
      bottom: innerHeight + scrollY >= document.documentElement.scrollHeight - 2 }), id);
    if (at.href !== href) { errs.push(`the contents' ${id} left the page for ${at.href}`); break; }
    if (!(at.top >= -2 && at.top < 60) && !at.bottom) errs.push(`the contents' ${id} left #${id} at ${Math.round(at.top)} px`);
  }
  const last = (got.ids || []).slice(-1)[0];
  if (last) {
    await f.evaluate(() => scrollTo(0, 0));
    await f.evaluate(i => { location.hash = i; }, last);
    await f.waitForTimeout(200);
    const y = await f.evaluate(() => scrollY);
    if (!(y > 0)) errs.push(`the address #${last} did not go to its section`);
    await f.evaluate(() => { history.replaceState(null, '', location.pathname + location.search); scrollTo(0, 0); }).catch(() => {});
  }
  return errs;
}

async function clipErrors(f) {
  return (await f.evaluate(() => Promise.all([...Mock.sound.names().map(n => Mock.sound.check(n)),
    ...Mock.video.names().map(n => Mock.video.check(n))]))).filter(Boolean);
}

// Pitch cards (r592): an art-less card kept an empty .art cell, and a page that hid it dropped the words into hosted
// kit.css's 250 px column. So: no empty .art cell, a .noart card's words span the card, and any card's words keep
// at least half its width.
async function pitchErrors(f, name) {
  return (await f.evaluate(() => [...document.querySelectorAll('.pitch')].filter(c => c.getClientRects().length).map(c => {
    const id = c.dataset.item || 'a pitch', art = c.querySelector(':scope > .art'), b = c.querySelector(':scope > .body');
    const cw = c.clientWidth, bw = b ? b.getBoundingClientRect().width : 0;
    if (art && !art.children.length) return `${id} has an empty .art cell`;
    if (c.classList.contains('noart') && (art || bw < cw - 2)) return `${id} is .noart but its words are ${Math.round(bw)} px of a ${cw} px card`;
    return bw < cw / 2 ? `${id}'s words are ${Math.round(bw)} px of a ${cw} px card` : '';
  }).filter(Boolean))).map(e => `${name}: ${e}`);
}

async function hosted(frameDoc, out, settle) {
  const http = require('http');
  const dir = path.dirname(path.resolve(frameDoc));
  const types = { '.html': 'text/html', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.json': 'application/json', '.txt': 'text/plain',
    '.m4a': 'audio/mp4', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.wav': 'audio/wav', '.mp4': 'video/mp4', '.webm': 'video/webm' };
  const shell = '<!doctype html><meta charset="utf-8"><style>html,body{margin:0;height:100%;background:#07060f}iframe{border:0;width:100%;height:100%;display:block}</style>'
    + '<iframe sandbox="allow-scripts" src="/frame"></iframe><script>window.got=[];addEventListener("message",e=>{if(e.data&&e.data.mockkit===1)window.got.push(e.data)});'
    + 'window.tell=m=>document.querySelector("iframe").contentWindow.postMessage(Object.assign({mockshell:1},m),"*");</script>';
  const srv = http.createServer((req, res) => {
    const u = decodeURIComponent(req.url.split('?')[0]);
    if (u === '/') { res.writeHead(200, { 'content-type': 'text/html' }); return res.end(shell); }
    if (u === '/frame') { res.writeHead(200, { 'content-type': 'text/html' }); return res.end(fs.readFileSync(path.resolve(frameDoc))); }
    const f = path.join(dir, path.normalize(u).replace(/^(\.\.[/\\])+/, ''));
    if (!f.startsWith(dir + path.sep) || !fs.existsSync(f)) { res.writeHead(404); return res.end(); }
    const head = { 'content-type': types[path.extname(f)] || 'application/octet-stream' };
    if (/^(audio|video)\//.test(head['content-type'])) head['access-control-allow-origin'] = 'null'; // as the board serves a clip
    // Byte ranges as the board serves them (a 206 per Range): without them Chromium cannot seek a film, and the film
    // preview's scrub line would sit at 0.
    const data = fs.readFileSync(f), m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
    if (m && (m[1] || m[2])) {
      const a = m[1] ? Number(m[1]) : Math.max(0, data.length - Number(m[2])), z = m[1] && m[2] ? Math.min(Number(m[2]), data.length - 1) : data.length - 1;
      res.writeHead(206, { ...head, 'accept-ranges': 'bytes', 'content-range': `bytes ${a}-${z}/${data.length}` });
      return res.end(data.subarray(a, z + 1));
    }
    res.writeHead(200, { ...head, 'accept-ranges': 'bytes' });
    res.end(data);
  });
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${srv.address().port}/`;
  const errs = [];
  const b = await chromium.launch({ ignoreDefaultArgs: ['--hide-scrollbars'] });
  try {
    const run = async (vw, vh, name, steps) => {
      const p = await b.newPage({ viewport: { width: vw, height: vh } });
      p.on('pageerror', e => errs.push(`${name}: ${e.message}`));
      p.on('console', m => { if (m.type() === 'error' && !/favicon/.test(m.text())) errs.push(`${name}: ${m.text()}`); });
      await p.goto(base);
      await p.waitForFunction(() => window.got.some(m => m.type === 'ready'), null, { timeout: 8000 }).catch(() => errs.push(`${name}: no ready message from the page`));
      const f = p.frames().find(x => x !== p.mainFrame());
      await p.waitForTimeout(settle);
      if (steps) await steps(p, f);
      await p.screenshot({ path: path.join(out, `hosted-${name}.png`) });
      await p.close();
    };
    await run(1220, 960, 'panel', async (p, f) => {
      errs.push(...await pitchErrors(f, 'panel'));
      for (const e of await clipErrors(f)) errs.push(`panel: ${e}`);
      const got = () => p.evaluate(() => window.got);
      const ready = (await got()).find(m => m.type === 'ready');
      const ph = await phaseErrors(f);
      errs.push(...ph.errs.map(e => `panel: ${e}`));
      if (ready && (ready.phase || null) !== ph.phase) errs.push(`ready says phase ${ready.phase}, the page is ${ph.phase}`);
      errs.push(...(await questionErrors(f, p)).map(e => `panel: ${e}`));
      errs.push(...(await reportErrors(f)).map(e => `panel: ${e}`));
      const backBtn = await f.$('[data-back]');
      if (backBtn) {
        await backBtn.click(); await p.waitForTimeout(150);
        const m = (await got()).filter(x => x.type === 'back').pop();
        if (!m || m.to !== 'ideas') errs.push('Back to Ideas did not reach the shell');
      }
      await f.evaluate(() => scrollTo(0, 0));
      const dom = await f.evaluate(() => ({
        labels: [...document.querySelectorAll('[data-item]')].map(i => i.dataset.item).filter(Boolean),
        own: [...document.querySelectorAll('[data-item]:not([data-general])')].map(i => i.dataset.item).filter(Boolean),
        bare: [...document.querySelectorAll('[data-item]')].filter(i => i.dataset.item && !(i.matches('tr') ? i.nextElementSibling?.matches('.knrow') : i.querySelector('.knline'))).map(i => i.dataset.item),
        send: [...document.querySelectorAll('.picks [data-copy], .picks:not(.sfloat) pre')].some(e => e.getClientRects().length),
        hosted: document.documentElement.classList.contains('khosted'),
      }));
      if (!dom.hosted) errs.push('the page did not turn hosted (meta mock-host)');
      if (ready && ready.items.map(i => i.label).join(' ') !== dom.labels.join(' ')) errs.push(`ready lists ${ready.items.map(i => i.label).join(' ')}, the page has ${dom.labels.join(' ')}`);
      if (dom.bare.length) errs.push(`items without a note line: ${dom.bare.join(' ')}`);
      if (dom.send) errs.push('the page shows a send box of its own: the board sends');
      if (!dom.labels.length) return;
      const first = dom.own[0] || dom.labels[0];  // the general-notes box is checked on its own below
      const last = m => p.evaluate(t => window.got.filter(x => x.type === t).pop(), m);
      // An idea's pick is set by its switch above the view; its own seg stays hidden.
      const pick = await f.$(`[data-item="${first}"] .seg[data-pick] button[data-v]:visible`)
        || (await f.$(`.kion[data-on="${first.toLowerCase()}"]`));
      if (pick) {
        await pick.click(); await p.waitForTimeout(200);
        const s = await last('state');
        if (!s || !s.summary.startsWith(first + ' ') || s.summary.startsWith(first + ' not picked')) errs.push(`a pick on ${first} did not reach the shell (${s && s.summary})`);
      }
      // An idea's switch reaches the shell as its pick (the board moves the ideas on yes forward).
      const on = await f.$('.kion[data-on]');
      if (on) {
        const key = await on.getAttribute('data-on');
        const lab = await f.evaluate(k => document.querySelector(`.kidea .seg[data-pick="${k}"]`)?.closest('[data-item]')?.dataset.item, key);
        if (await on.getAttribute('aria-pressed') === 'true') { await on.click(); await p.waitForTimeout(100); }
        await on.click(); await p.waitForTimeout(200);
        const s = await last('state');
        if (!s || s.state[key] !== 'yes' || !s.summary.split(' · ').includes(`${lab} Yes`)) errs.push(`an idea's switch did not reach the shell (${s && s.summary})`);
      }
      const ta = await f.$(`[data-note="${first}"]`);
      if (ta && await ta.isVisible()) {
        await ta.click(); await ta.type('Thicker at the ship end'); await p.waitForTimeout(250);
        const s = await last('state');
        if (!s || s.notes[first] !== 'Thicker at the ship end') errs.push(`a note on ${first} did not reach the shell`);
        await p.keyboard.press('Meta+d'); await p.waitForTimeout(150);
        const mic = await last('mic');
        if (!mic || mic.item !== first) errs.push(`Cmd-D in ${first}'s note did not ask the shell to dictate into it`);
        // Held, the key's repeats post nothing more, and letting go of Cmd posts one `up` (a held dictation's end).
        const mics = () => p.evaluate(() => window.got.filter(m => m.type === 'mic').length);
        const n0 = await mics();
        await p.keyboard.down('Meta'); await p.keyboard.down('d'); await p.keyboard.down('d'); await p.keyboard.down('d');
        await p.waitForTimeout(150);
        if (await mics() !== n0 + 1) errs.push(`Cmd-D held posted ${await mics() - n0} mic presses, not one`);
        await p.keyboard.up('Meta'); await p.keyboard.up('d'); await p.waitForTimeout(150);
        const up = await last('mic');
        if (await mics() !== n0 + 2 || !up || !up.up || !up.key) errs.push('letting go of a held Cmd-D did not post one mic up');
      } else if (ta) errs.push(`${first}'s note line is not on show`);
      // Every page has the general-notes box (Mark 11-29): its words reach the shell as that item's note.
      const gen = await f.$('[data-general][data-item] [data-note]');
      if (!gen) errs.push('no general-notes box with a note line (pagekit puts one on every page)');
      else if (!(await gen.isVisible())) errs.push('the general-notes box is not on show');
      else {
        const gl = await gen.getAttribute('data-note');
        await gen.fill(''); await gen.type('None of these'); await p.waitForTimeout(250);
        const s = await last('state');
        if (!s || s.notes[gl] !== 'None of these' || !s.summary.split(' · ').includes(`${gl} note`)) errs.push(`the general note did not reach the shell (${s && s.summary})`);
      }
      const ask = await f.$('[data-item] .kask:not([data-ask="animate"])');
      if (ask && await ask.isVisible()) {
        await ask.click(); await p.waitForTimeout(150);
        if (!(await last('ask'))) errs.push('an ask press did not reach the shell');
      }
      await p.evaluate(([l]) => { window.tell({ type: 'restore', state: {}, notes: { [l]: 'From the board' } }); window.tell({ type: 'listen', item: l }); }, [dom.labels[dom.labels.length - 1]]);
      await p.waitForTimeout(300);
      const back = await f.evaluate(l => ({ v: document.querySelector(`[data-note="${l}"]`)?.value, live: !!document.querySelector(`[data-note="${l}"]`)?.closest('.ninp.live') }), dom.labels[dom.labels.length - 1]);
      if (back.v !== 'From the board') errs.push('the shell\'s restore did not fill the note');
      if (!back.live) errs.push('the shell\'s listen did not light the note box');
      await p.evaluate(() => window.tell({ type: 'listen', item: null }));
      const free = await f.evaluate(() => {
        const b = [...document.querySelectorAll('.seg[data-pick] button[data-v][data-say]')].find(x => !x.closest('[data-item]') && x.dataset.say);
        if (!b) return null;
        b.setAttribute('data-shot-free', ''); return b.dataset.say;
      });
      if (free) {
        await f.click('[data-shot-free]'); await p.waitForTimeout(200);
        const s = await last('state');
        if (!s || !s.summary.split(' · ').includes(free)) errs.push(`a choice outside the items ("${free}") is not in the send text (${s && s.summary})`);
      }
      // a toggle outside the items says its on or off words too
      if (await f.$('.tog[data-pick]:not([data-item] .tog)')) {
        await f.click('.tog[data-pick]:not([data-item] .tog)'); await p.waitForTimeout(200);
        const want = await f.evaluate(() => { const t = document.querySelector('.tog[data-pick]:not([data-item] .tog)');
          return t.getAttribute('aria-pressed') === 'true' ? (t.dataset.sayOn ?? t.textContent.trim()) : (t.dataset.sayOff ?? ''); });
        const s = await last('state');
        if (want && (!s || !s.summary.split(' · ').includes(want))) errs.push(`a toggle outside the items ("${want}") is not in the send text (${s && s.summary})`);
      }
    });
    // A change a component reports through Mock.refresh (a size, a cost) must reach the shell, and its
    // hostPart state must come back on restore in a fresh page, as a reopened round does.
    let sent = null;
    await run(1220, 960, 'parts', async (p, f) => {
      const last = () => p.evaluate(() => window.got.filter(x => x.type === 'state').pop());
      await f.evaluate(() => { Mock.extras.push(() => 'X1 probe'); Mock.refresh(); });
      await p.waitForTimeout(250);
      if (!((await last())?.picks || '').includes('X1 probe')) errs.push('a change through Mock.refresh did not reach the shell');
      const parts = await f.evaluate(() => {
        const out = {};
        const sz = document.querySelector('script#sizes');
        if (sz) { const it = JSON.parse(sz.textContent).items[0]; out.sizes = { [`${it.key}|${it.use || ''}|${it.len}`]: 2 }; }
        document.querySelectorAll('.costchart[data-src]').forEach(b => {
          const D = JSON.parse(document.getElementById(b.dataset.src).textContent);
          const s = D.rows.flatMap(r => r.segs).find(x => !x.fixed && !x.placeholder);
          out[`costs:${b.id || b.dataset.src}`] = { [`${s.id}|${D.resources[0].key}`]: (s.costs?.[D.resources[0].key] || 0) + 25 };
        });
        return out;
      });
      if (!Object.keys(parts).length) return;
      await p.evaluate(m => window.tell({ type: 'restore', state: {}, notes: {}, parts: m }), parts);
      await p.waitForTimeout(400);
      sent = await last();
      const miss = Object.keys(parts).filter(n => JSON.stringify(sent?.parts?.[n]) !== JSON.stringify(parts[n]));
      if (miss.length) errs.push(`restore did not put back ${miss.join(', ')}`);
      if (!sent || !sent.picked) errs.push(`a restored change is not counted as picked (${sent && sent.summary})`);
    });
    // The board frames a page up to 2,400 px wide; a picture sized to the page's width must still fit the frame's
    // height (r255: a square one was 2,300 px tall).
    await run(2560, 1200, 'wide', async (p, f) => {
      const tall = await f.evaluate(() => [...document.querySelectorAll('.page img, .page video, .flipview')]
        .filter(e => e.getClientRects().length && !e.closest('.stage, .inset') && e.getBoundingClientRect().height > innerHeight)
        .map(e => `${e.alt || e.className || e.tagName.toLowerCase()} ${Math.round(e.getBoundingClientRect().height)} px tall`));
      for (const t of tall) errs.push(`wide: a picture is taller than the ${await f.evaluate(() => innerHeight)} px frame: ${t}`);
      errs.push(...await pitchErrors(f, 'wide'));
    });
    // A phone stacks a polishing question's preview over its choices: a rule for a side with a slider once kept two
    // columns there and squeezed the preview to 70 px.
    await run(390, 728, 'phone', async (p, f) => {
      const thin = await f.evaluate(() => [...document.querySelectorAll('.kqside:not([hidden])')].filter(s => s.getClientRects().length)
        .filter(s => [...s.children].some(c => c.getClientRects().length && c.getBoundingClientRect().width < s.getBoundingClientRect().width * .8))
        .map(s => s.closest('.kqb[data-q]')?.dataset.q || '?'));
      if (thin.length) errs.push(`phone: a polishing question's preview and choices sit side by side: ${thin.join(', ')}`);
    });
  } finally {
    await b.close();
    srv.close();
  }
  console.log(errs.length ? errs.join('\n') : 'no errors');
  process.exit(errs.length ? 1 : 0);
}

(async () => {
  const args = process.argv.slice(2);
  const [page, out] = args.filter((a, i) => !a.startsWith('--') && args[i - 1] !== '--wait');
  if (!page || !out) { console.log('usage: node shot.js [--hosted] PAGE.html OUTDIR [--wait MS]'); process.exit(2); }
  const wi = process.argv.indexOf('--wait');
  const settle = wi > 0 ? Number(process.argv[wi + 1]) : 600;
  fs.mkdirSync(out, { recursive: true });
  if (args.includes('--hosted')) return hosted(page, out, settle);
  // Headless Chromium hides scrollbars unless told not to; the page's own must show.
  const b = await chromium.launch({ ignoreDefaultArgs: ['--hide-scrollbars'] });
  const p = await b.newPage({ viewport: { width: 1500, height: 1100 } });
  const errs = [];
  p.on('pageerror', e => errs.push(e.message));
  p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  // A file: URL built from the operator's own argument, so the page can only be a local file.
  await p.goto(url.pathToFileURL(path.resolve(page)).href); // nosemgrep: playwright-goto-injection
  await p.waitForFunction(() => window.Mock && document.querySelector('[aria-pressed], .picks [data-copy], .krp'));
  await p.waitForTimeout(settle);
  errs.push(...await clipErrors(p.mainFrame()));
  errs.push(...(await phaseErrors(p.mainFrame())).errs);
  errs.push(...await questionErrors(p.mainFrame(), null));
  errs.push(...await reportErrors(p.mainFrame()));
  errs.push(...await pitchErrors(p.mainFrame(), 'desktop'));
  await p.evaluate(() => scrollTo(0, 0));

  const stage = async name => {
    const st = await p.$$('.stage');
    for (const [i, s] of st.entries()) {
      if (await s.isVisible()) await s.screenshot({ path: path.join(out, `${name}${st.length > 1 ? '-' + i : ''}.png`) });
    }
  };
  // Every word on a stage must stay readable in every state: on a plate, clear of the HUD, the
  // things Mock.keep marks and other words (kit.js Mock.overlaps).
  const clash = new Map();
  const check = async name => {
    const o = await p.evaluate(() => (Mock.overlaps ? Mock.overlaps() : []));
    o.forEach(x => { if (!clash.has(x)) clash.set(x, name); });
  };
  await check('at start');
  const start = await p.evaluate(() => ({ ...Mock.state }));
  const pickers = await p.evaluate(() => Mock.pickers());
  for (const pk of pickers) {
    for (const v of pk.values) {
      const sel = pk.kind === 'tog' ? `.tog[data-pick="${pk.key}"]` : `.seg[data-pick="${pk.key}"] button[data-v="${v}"]`;
      if (pk.kind === 'tog' && (await p.evaluate(k => Mock.state[k], pk.key)) === v) continue;
      // A hidden choice (a page's own "none yet" button) is set, not clicked: a click would wait for it to show.
      if (await p.isVisible(sel)) await p.click(sel); else await p.evaluate(([k, x]) => Mock.set(k, x), [pk.key, v]);
      await p.waitForTimeout(settle);
      await stage(`${pk.key}-${v}`);
      await check(`${pk.key}=${v}`);
    }
    await p.evaluate(([k, v]) => Mock.set(k, v), [pk.key, start[pk.key]]);
  }
  // A web app page (README: Web app pages) is played: every view draws something, each step is shot, and pressing
  // everything on its surfaces that does something (menus, dialogs, rows) throws nothing.
  const app = await p.evaluate(() => ({ views: [...document.querySelectorAll('[data-view]')].map(v => v.dataset.view),
    empty: [...document.querySelectorAll('[data-view]')].filter(v => !v.childNodes.length).map(v => v.dataset.view),
    steps: [...document.querySelectorAll('.ksteps[data-steps]')].map(b => [b.dataset.steps, [...b.querySelectorAll('button[data-step]')].map(x => x.dataset.step)]) }));
  if (app.empty.length) errs.push(`views that draw nothing: ${app.empty.join(' ')} (Mock.view(name, fn) for each stage.view(name))`);
  for (const [key, vals] of app.steps) {
    for (const v of vals) {
      await p.click(`.ksteps[data-steps="${key}"] button[data-step="${v}"]`);
      await p.waitForTimeout(settle);
      await stage(`${key}-${v}`);
    }
    await p.click(`.ksteps[data-steps="${key}"] button[data-step="${vals[0]}"]`);
  }
  if (app.views.length) {
    const hot = await p.evaluate(() => [...document.querySelectorAll('.stage .khot')].filter(e => e.getClientRects().length).length);
    for (let i = 0; i < Math.min(hot, 40); i++) {
      const el = (await p.$$('.stage .khot')).filter(Boolean)[i];
      if (!el || !(await el.isVisible())) continue;
      await el.click({ timeout: 2000 }).catch(() => {});
      await p.waitForTimeout(60);
      await p.evaluate(() => Mock.closeAll && Mock.closeAll());
    }
  }
  await p.waitForTimeout(settle);
  await p.screenshot({ path: path.join(out, 'page.png'), fullPage: true });
  // The general-notes box: what is typed there closes the copy text, so "none of these" reaches the reader.
  const gen = await p.$('[data-general][data-item] textarea[data-general-text]');
  const report = !!(await p.$('.krp'));  // a report is read, not picked: no general-notes box (README: Reports)
  if (report) { if (gen) errs.push('a report with a general-notes box'); }
  else if (!gen) errs.push('no general-notes box (pagekit puts one on every page)');
  else if (await gen.isVisible()) {
    await gen.fill(''); await gen.type('None of these');
    const said = await p.evaluate(() => Mock.text());
    if (!said.split('\n').some(l => l.endsWith(': None of these'))) errs.push(`the general note is not in the copy text (${said})`);
    await gen.fill(''); await gen.dispatchEvent('input');
  } else errs.push('the general-notes box is not on show');
  const text = await p.evaluate(() => Mock.text());
  // The review standard: every item labelled, its asks drawn, and COPY in the copy box.
  const std = await p.evaluate(() => ({
    items: document.querySelectorAll('[data-item]').length,
    bare: [...document.querySelectorAll('[data-item]')].filter(i => !i.querySelector('.ilabel, .kqb > h3 > .kq') || (i.dataset.asks !== '' && !i.querySelector('.kasks'))).map(i => i.dataset.item),
    copy: !!document.querySelector('.picks [data-copy]'),
    picks: !!document.querySelector('.picks'),
  }));
  if (std.picks && !std.items) errs.push('no [data-item]: label every item the reviewer picks on');
  if (std.bare.length) errs.push(`items without a label or their asks: ${std.bare.join(' ')}`);
  if (std.picks && !std.copy) errs.push('no COPY button: copy the .picks .row from template.html');

  // A republish swaps the new page into the open window and runs its scripts again: they must not
  // throw, and a pick must still land once.
  await p.evaluate(() => document.querySelectorAll('script').forEach(s => {
    const n = document.createElement('script'); [...s.attributes].forEach(a => n.setAttribute(a.name, a.value)); n.textContent = s.textContent; s.replaceWith(n);
  }));
  await p.waitForTimeout(settle);
  // The first picker on show: an Ideas page's idea picks hide behind their switches.
  let pk = null;
  for (const x of pickers) if (x.kind === 'tog' ? await p.isVisible(`.tog[data-pick="${x.key}"]`) : await p.isVisible(`.seg[data-pick="${x.key}"] button[data-v]`)) { pk = x; break; }
  if (pk) {
    const was = await p.evaluate(k => Mock.state[k], pk.key);
    const v = pk.kind === 'tog' ? !was : pk.values.find(x => x !== was);
    const sel = pk.kind === 'tog' ? `.tog[data-pick="${pk.key}"]` : `.seg[data-pick="${pk.key}"] button[data-v="${v}"]`;
    if (v !== undefined) {
      await p.click(sel);
      const now = await p.evaluate(k => Mock.state[k], pk.key);
      if (now !== v) errs.push(`after the scripts ran again, clicking ${pk.key} left it at ${now}, not ${v}`);
    }
  }

  await p.setViewportSize({ width: 390, height: 900 });
  await p.waitForTimeout(settle);
  const wide = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  await p.screenshot({ path: path.join(out, 'phone.png'), fullPage: true });

  await b.close();

  console.log(`picks: ${pickers.map(k => `${k.key}(${k.values.length})`).join(' ')}`);
  console.log(`copy text: ${text}`);
  if (wide > 0) errs.push(`page scrolls sideways by ${wide}px at phone width`);
  if (clash.size) errs.push(`${clash.size} word${clash.size > 1 ? 's' : ''} on the stage cannot be read:\n` + [...clash].map(([x, at]) => `  ${at}: ${x}`).join('\n'));
  console.log(errs.length ? errs.join('\n') : 'no errors');
  process.exit(errs.length ? 1 : 0);
})();
