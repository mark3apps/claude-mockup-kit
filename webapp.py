#!/usr/bin/env python3
"""Starter page for a web app mock-up (README: Web app pages). Copy it as make.py, rename the title, then replace
every part marked EDIT. Each surface of the app (the desk app, a big screen, a phone) is a stage at its real size,
side by side at one scale. The mock-up is played, not looked at: the app's state lives in the store, each surface
draws itself from it with Mock.view, and every control the proposal adds or changes is wired (menus, dialogs,
typing, drag), so a press on one surface shows on the others. `python3 make.py` writes page.html;
`python3 make.py --hosted DIR` writes what the board gets."""
import sys
sys.path.insert(0, '/home/user/claude-mockup-kit')  # EDIT if the kit's clone is elsewhere
from pagekit import Page

p = Page('Reveal Flow Mock-ups', round=1, sub='ROUND 1 · 2 LOOKS · PLAY IT: EVERY BUTTON ON EVERY SURFACE WORKS')
p.lede('EDIT: one paragraph on what changes and what stays. Here: the host prepares cards in the desk app and reveals '
       'them, by the ⋯ menu or by dragging one onto ON SCREEN; the big screen shows it in the picked look, and the '
       'phone keeps it in its journal. Drag the queue to reorder it, and press NEW CARD to type one. SHOW CLICKABLE '
       'outlines everything that works.')

# The picks: what the reviewer answers. A choice up top is the answer; items below ask only what it leaves open.
c = p.controls(sticky=True)
c.choice('look', 'BIG SCREEN LOOK', [('A', 'A · Centre card', 'look A'), ('B', 'B · Lower banner', 'look B')])
c.toggle('confirm', 'REVEAL', 'Ask before revealing', on=False, say_on='ask before revealing', say_off='reveal at once')

# Steps: moments of the flow, one at a time (not a pick). The page puts each step's state into the store below.
p.steps('step', [('1', '1 · Before'), ('2', '2 · First reveal'), ('3', '3 · Later')])

# The surfaces, one row each or side by side at one scale. EDIT: the app's own views and sizes (presets: desktop,
# laptop, tv, tablet, phone, or "WxH").
host, phone = p.surfaces(('host', 'desktop', 'HOST APP'), ('phone', 'phone', 'PHONE · SAM'))
host.view('host', cls='kfill')
phone.view('phone', cls='kfill')
(screen,) = p.surfaces(('screen', 'tv', 'BIG SCREEN'))
screen.view('screen', cls='kfill')

# The app's state at the start (EDIT): the views draw from it; Mock.put() changes it.
p.store({
    'cards': [
        {'id': 'c1', 'title': 'The map is a forgery', 'text': 'The ink is fresh; the seal was lifted from another letter.'},
        {'id': 'c2', 'title': 'The bridge is out', 'text': 'Washed away in last week\'s storm. The ford is a day north.'},
        {'id': 'c3', 'title': 'Someone is following you', 'text': 'A grey cloak, three streets back, since the market.'},
    ],
    'shown': None, 'journal': [], 'draftTitle': '', 'draftText': '',
})

p.item('A', 'CENTRE CARD', ['The card fills the middle of the big screen, then fades after a few seconds.'],
       asks='more context', when='look=A')
p.item('B', 'LOWER BANNER', ['A banner along the bottom; the scene behind it stays in view.'], asks='more context',
       when='look=B')
p.item('Q', 'QUEUE BY DRAG', ['Cards wait in the host\'s queue in the order they will be revealed; drag to reorder.'],
       asks='more clarify', verdict=True)
p.picks(format='REVEAL: {look}; {confirm}; {items}')

# EDIT: the app's look. With a project's add-on the mock uses the app's own classes; these are stand-ins.
p.css('''.stage .kfill { position: absolute; inset: 0; }
.stage .app { position: absolute; inset: 0; display: grid; grid-template-columns: 340px 1fr; background: var(--wa-bg); color: var(--wa-fg); font: var(--wa-font); }
.stage .side { border-right: 1px solid var(--wa-line); padding: 18px; display: grid; align-content: start; gap: 10px; }
.stage .side h3, .stage .main h3 { margin: 0; font-size: 12px; letter-spacing: .12em; color: var(--wa-dim); }
.stage .queue { display: grid; gap: 8px; margin: 0; padding: 0; list-style: none; }
.stage .qcard { display: flex; align-items: center; gap: 10px; padding: 10px 12px; border: 1px solid var(--wa-line); border-radius: var(--wa-radius); background: var(--wa-raise); }
.stage .qcard b { flex: 1; font-weight: 600; }
.stage .qcard.shown { border-color: var(--wa-accent); }
.stage .ibtn { width: 30px; height: 30px; border: 0; border-radius: 6px; background: none; color: var(--wa-dim); font-size: 18px; cursor: pointer; }
.stage .ibtn:hover { background: var(--wa-hover); color: var(--wa-fg); }
.stage .btn { padding: 9px 14px; border-radius: 6px; border: 1px solid var(--wa-line); background: var(--wa-raise); color: var(--wa-fg); font: inherit; font-weight: 600; cursor: pointer; }
.stage .btn.primary { background: var(--wa-accent); border-color: var(--wa-accent); color: var(--wa-accent-fg); }
.stage .main { padding: 24px; display: grid; align-content: start; gap: 14px; }
.stage .drop { height: 150px; display: grid; place-items: center; border: 2px dashed var(--wa-line); border-radius: 12px; color: var(--wa-dim); }
.stage .drop.has { border-style: solid; border-color: var(--wa-accent); color: var(--wa-fg); }
.stage .tv { position: absolute; inset: 0; background: radial-gradient(70% 70% at 50% 40%, #1d2433, #07090e); color: #f4f1e8; font-family: Georgia, serif; }
.stage .tv .card { position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%); width: 900px; padding: 48px 56px; background: #f1e7cf; color: #2a2116; border-radius: 10px; box-shadow: 0 30px 80px rgba(0,0,0,.6); }
.stage .tv .card h1 { margin: 0 0 16px; font-size: 54px; }
.stage .tv .card p, .stage .tv .banner p { margin: 0; font-size: 30px; line-height: 1.4; }
.stage .tv .banner { position: absolute; left: 0; right: 0; bottom: 0; padding: 36px 80px; background: linear-gradient(transparent, rgba(0,0,0,.85) 30%); }
.stage .tv .banner h1 { margin: 0 0 8px; font-size: 44px; }
.stage .tv .idle { position: absolute; inset: 0; display: grid; place-items: center; font-size: 28px; opacity: .4; }
.stage .ph { position: absolute; inset: 0; background: var(--wa-bg); color: var(--wa-fg); font: var(--wa-font); padding: 54px 16px 16px; display: grid; align-content: start; gap: 10px; }
.stage .ph h2 { margin: 0 0 4px; font-size: 22px; }
.stage .jrow { padding: 14px; border-radius: 12px; background: var(--wa-raise); border: 1px solid var(--wa-line); cursor: pointer; }
.stage .muted { color: var(--wa-dim); }''')

# EDIT: the behaviour. Each view draws a surface from the store (Mock.h builds the DOM; never innerHTML with data),
# and runs again after every Mock.put() and pick. Every control the proposal adds or changes is wired.
p.js('''const { h, put, view, menu, dialog, notice, flash, sortable, drag } = Mock;
const card = id => Mock.store.cards.find(c => c.id === id);
function reveal(id) {
  const go = () => {
    put(s => ({ shown: id, journal: s.journal.includes(id) ? s.journal : [...s.journal, id] }));
    notice('host', `Revealed: ${card(id).title}`, { tone: 'good' });
    notice('phone', 'New in your journal', { detail: card(id).title });
    flash('.stage[data-surface="screen"] .card, .stage[data-surface="screen"] .banner');
  };
  if (!Mock.state.confirm) return go();
  dialog({ at: 'host', title: 'Reveal this card?', sub: card(id).title, body: 'Everyone sees it on the big screen and in their journal.',
    actions: [{ label: 'Cancel' }, { label: 'Reveal', primary: true, onClick: go }] });
}
function editCard(id) {
  const c = id ? card(id) : { title: '', text: '' };
  // bind: the field reads and writes the store as it is typed in (every view redraws; the caret stays).
  put({ draftTitle: c.title, draftText: c.text });
  const body = [h('label', 'Title', h('input', { bind: 'draftTitle' })),
    h('label', 'What the players learn', h('textarea', { rows: 4, bind: 'draftText' }))];
  dialog({ at: 'host', title: id ? 'Edit card' : 'New card', body, actions: [{ label: 'Cancel' }, { label: 'Save', primary: true, onClick: () => {
    const d = { title: Mock.store.draftTitle, text: Mock.store.draftText };
    if (!d.title.trim()) { notice('host', 'A card needs a title', { tone: 'warn' }); return false; }
    put(s => ({ cards: id ? s.cards.map(x => x.id === id ? { ...x, ...d } : x) : [...s.cards, { id: 'c' + Date.now(), ...d }] }));
  } }] });
}

view('host', s => {
  const list = h('ul.queue', s.cards.map(c => h('li.qcard', { data: { id: c.id }, class: s.shown === c.id ? 'shown' : null },
    h('b', c.title),
    h('button.ibtn', { 'aria-label': 'More', onclick: (e, b) => menu(b, [
      { label: 'Reveal', icon: '👁', onSelect: () => reveal(c.id) },
      { label: 'Edit', icon: '✎', onSelect: () => editCard(c.id) },
      { separator: true },
      { label: 'Delete', icon: '🗑', danger: true, onSelect: () => put(t => ({ cards: t.cards.filter(x => x.id !== c.id) })) },
    ], { align: 'end' }) }, '⋯'))));
  sortable(list, { onReorder: ids => put(t => ({ cards: ids.map(i => t.cards.find(x => x.id === i)) })) });
  const zone = h('div.drop', { class: s.shown ? 'has' : null }, s.shown ? `ON SCREEN: ${card(s.shown)?.title || ''}` : 'DRAG A CARD HERE TO REVEAL IT');
  list.querySelectorAll('.qcard').forEach(li => drag(li, { to: [zone], onDrop: () => reveal(li.dataset.id) }));
  return h('div.app',
    h('div.side', h('h3', 'REVEAL QUEUE'), list, h('button.btn.primary', { onclick: () => editCard(null) }, 'New card')),
    h('div.main', h('h3', 'ON SCREEN'), zone,
      s.shown ? h('button.btn', { onclick: () => put({ shown: null }) }, 'Clear the screen') : null));
});

view('screen', (s, picks) => {
  const c = s.shown && card(s.shown);
  if (!c) return h('div.tv', h('div.idle', 'The scene'));
  return h('div.tv', h(picks.look === 'B' ? 'div.banner' : 'div.card', h('h1', c.title), h('p', c.text)));
});

view('phone', s => h('div.ph', h('h2', 'Journal'),
  s.journal.length ? s.journal.map(id => card(id)).filter(Boolean).map(c => h('div.jrow', {
    onclick: () => dialog({ at: 'phone', title: c.title, body: c.text, actions: [{ label: 'Done', primary: true }] }),
  }, h('b', c.title))) : h('p.muted', 'Nothing yet. What the host reveals lands here.')));

// Each step of the flow puts its own state (EDIT).
const STEPS = { 1: { shown: null, journal: [] }, 2: { shown: 'c1', journal: ['c1'] }, 3: { shown: null, journal: ['c1', 'c2'] } };
Mock.on((s, key) => { if (key === 'step') { Mock.closeAll(); put(STEPS[s.step]); } });''')

p.cli()
