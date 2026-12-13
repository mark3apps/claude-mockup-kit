#!/usr/bin/env python3
"""Starter page for a prototype's Ideas round (README: Two phases). Copy it as make.py, rename the title, then
replace every part marked EDIT. One group() per question the round decides, a TODAY tile first, then its ideas: the
page shows them one at a time under a row of switches. A UI idea is built from the app's own classes over a still of today's screen, so it looks like the real UI;
a world idea may be a quick drawing in code. Every idea moves. pagekit refuses films and game renders here, and
fewer than four ideas. `python3 make.py` writes page.html; `python3 make.py --hosted DIR` writes what the board gets."""
import sys
sys.path.insert(0, '/home/user/claude-mockup-kit')  # EDIT if the kit's clone is elsewhere
from pagekit import Page

p = Page('Thruster Ideas', round=1, phase='ideas', sub='IDEAS ROUND 1 · 2 QUESTIONS · LEAVE ON THE ONES TO GO WITH')
p.lede('EDIT: one paragraph on what this prototype is for. The ideas are quick, not the final look: judge how each '
       'one works, against TODAY.')

# EDIT: a UI question. screen is a still of today's real screen (from the store, an earlier round or a capture);
# view crops it to the part the ideas change, shown at 1:1. Each idea's ui is markup from the app's own classes
# (@@APP_CSS@@ through the project's add-on), placed in screen pixels; its draw function moves it.
p.group('Q1', 'Where does the speed readout sit?', why='Read it at a glance mid-burn, without covering the ship.',
        screen='shots/today.png', view='0,560,720,340')
p.today('A small panel in the corner; the number only.', draw='today',
        ui='<div class="panel" style="left:24px;bottom:24px;width:150px"><h2>SPEED</h2><p class="v">0</p></div>')
p.idea('A1', 'A bigger corner panel', 'Number, a bar and the limit, same corner.', draw='bigger',
       ui='<div class="panel" style="left:24px;bottom:24px;width:260px"><h2>SPEED</h2><p class="v">0</p>'
          '<div class="bar"><i></i></div><p class="small">LIMIT 340</p></div>')
p.idea('A2', 'A strip along the bottom', 'A full-width bar; the number rides its end.', draw='strip',
       ui='<div class="panel" style="left:24px;right:24px;bottom:24px;padding:10px 16px"><div class="bar"><i></i></div>'
          '<p class="small v">0</p></div>')
p.idea('A3', 'Beside the ship', 'The number follows the ship, no panel.', draw='beside',
       ui='<p class="small v" style="position:absolute;font-size:16px;color:#fff">0</p>')

# EDIT: a world question, drawn in code: plain shapes, real motion and the numbers that decide it.
p.group('Q2', 'How does the flame show speed?', cols=2)
p.today('Puffs at one size, whatever the speed.', draw='puffs')
p.idea('B1', 'Flame stretches with speed', 'The faster you go, the longer the flame.', draw='stretch')
p.idea('B2', 'A stream, not puffs', 'One steady jet instead of separate particles.', draw='stream')
p.idea('B3', 'Turns show', 'The flame bends away from a turn.', draw='turn')
p.picks(format='THRUSTER IDEAS R1: {verdicts}')

# EDIT: the page's own CSS for its mock-ups, when the app's classes need a part they lack.
p.css('.stage .bar { height: 8px; margin: 6px 0; border-radius: 4px; background: #1a2338; overflow: hidden; }'
      '.stage .bar i { display: block; height: 100%; width: 0; background: #7fe0ff; }'
      '.stage .panel .v { margin: 0; font: 600 28px var(--k-data); color: #fff; }')

# EDIT: the draw functions, one per idea and today tile: (c, t, w, h, ui). On a screen, c draws over it at its size
# and ui is the mock-up's box, to reword and move it; without one, c is a 300 x 150 field.
p.js('''const speed = t => Math.round(170 - 170 * Math.cos(t * 1.1));
const set = (ui, t) => { const v = speed(t); ui.querySelectorAll('.v').forEach(e => { e.textContent = v; });
  ui.querySelectorAll('.bar i').forEach(e => { e.style.width = `${v / 3.4}%`; }); return v; };
const shipAt = (c, x, y) => { c.fillStyle = '#d9dee8'; c.beginPath(); c.moveTo(x + 22, y); c.lineTo(x - 14, y - 13); c.lineTo(x - 8, y); c.lineTo(x - 14, y + 13); c.closePath(); c.fill(); };
const W = 300, H = 150;
const stars = Array.from({ length: 26 }, (_, i) => [(i * 97) % W, (i * 53 + 11) % H, .4 + (i % 3) * .3]);
const sky = (c, t, v = 40) => { c.fillStyle = '#070b17'; c.fillRect(0, 0, W, H);
  for (const [x, y, d] of stars) { const X = ((x - t * v * d) % W + W) % W; c.fillStyle = `rgba(200,215,255,${.25 + d * .4})`; c.fillRect(X, y, Math.max(1, v * d / 60), 1); } };
const ship = (c, x, y, a = 0) => { c.save(); c.translate(x, y); c.rotate(a); shipAt(c, 0, 0); c.restore(); };
// a jet from (x, y) pointing back along angle a: len long, w wide, bent by bend (radians over its length)
const jet = (c, x, y, len, w, t, a = 0, bend = 0) => { const n = 14; c.save(); c.translate(x, y); c.rotate(a);
  for (const [k, col] of [[1, 'rgba(60,170,255,.35)'], [.55, 'rgba(140,225,255,.8)'], [.22, '#fff']]) { c.beginPath();
    const pt = (u, s) => { const b = bend * u * u, f = 1 + Math.sin(t * 30 + u * 9) * .08; return [-(len * u * f) * Math.cos(b), -(len * u * f) * Math.sin(b) + s * w * k * (1 - u) * .5]; };
    for (let i = 0; i <= n; i++) { const [X, Y] = pt(i / n, -1); i ? c.lineTo(X, Y) : c.moveTo(X, Y); } for (let i = n; i >= 0; i--) { const [X, Y] = pt(i / n, 1); c.lineTo(X, Y); }
    c.fillStyle = col; c.fill(); } c.restore(); };
const label = (c, s, x = 10, y = 141, col = '#9fb0d0') => { c.fillStyle = col; c.font = '600 10px ui-monospace, Menlo, monospace'; c.fillText(s, x, y); };
Mock.ideas({
  today(c, t, w, h, ui) { set(ui, t); },
  bigger(c, t, w, h, ui) { set(ui, t); },
  strip(c, t, w, h, ui) { const v = set(ui, t), e = ui.querySelector('.v'); e.style.marginLeft = `${Math.min(v / 3.4, 94)}%`; },
  beside(c, t, w, h, ui) { set(ui, t); const x = 360 + Math.sin(t * .7) * 140, y = 700 + Math.cos(t * .9) * 60; shipAt(c, x, y);
    const e = ui.querySelector('.v'); e.style.left = `${x + 30}px`; e.style.top = `${y - 34}px`; },
  puffs(c, t) { sky(c, t, 90); ship(c, 190, 72); for (let i = 0; i < 6; i++) { const u = (t * 1.1 + i / 6) % 1; c.fillStyle = `rgba(140,225,255,${.7 * (1 - u)})`; c.beginPath(); c.arc(172 - u * 95, 72 + Math.sin(i * 5) * 2, 3 + u * 4, 0, 7); c.fill(); } },
  stretch(c, t) { const v = .5 - .5 * Math.cos(t * 1.3); sky(c, t, 20 + v * 260); ship(c, 190, 66); jet(c, 172, 66, 14 + v * 62, 9, t); label(c, `SPEED ${Math.round(v * 340)} · flame ${(0.4 + v * 1.6).toFixed(1)} ship lengths`); },
  stream(c, t) { sky(c, t, 90); ship(c, 190, 72); jet(c, 172, 72, 70, 9, t); label(c, 'one stream'); },
  turn(c, t) { sky(c, t, 70); const a = Math.sin(t * 1.4) * .7, w = Math.cos(t * 1.4) * 1.4 * .7; ship(c, 175, 72, a); jet(c, 175 - Math.cos(a) * 17, 72 - Math.sin(a) * 17, 62, 9, t, a, -w * .9); label(c, `turn ${Math.round(w * 57)}°/s · the jet lags it`); },
});''')

p.cli()
