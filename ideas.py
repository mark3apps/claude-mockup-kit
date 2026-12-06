#!/usr/bin/env python3
"""Starter page for a prototype's Ideas round (README: Two phases). Copy it as make.py, rename the title, then
replace every part marked EDIT. Each idea is a quick animation drawn in code: plain shapes, real motion and the
numbers that decide it, written in minutes. pagekit refuses captures, films and game renders here, and fewer than
four ideas. `python3 make.py` writes page.html; `python3 make.py --hosted DIR` writes what the board gets."""
import sys
sys.path.insert(0, '/home/user/claude-mockup-kit')  # EDIT if the kit's clone is elsewhere
from pagekit import Page

p = Page('Thruster Ideas', round=1, phase='ideas', sub='IDEAS ROUND 1 · 6 IDEAS · YES, MAYBE OR NO TO EACH')
p.lede('EDIT: one paragraph on what this prototype is for. The animations are quick drawings in code, not the '
       'final look: judge how each idea works.')

# EDIT: one idea() per idea, at least four: its label, its name, one line, and the name of its draw function in
# Mock.ideas below. Each card gets Yes / Maybe / No, Clarify and (on the board) a note line.
p.idea('I1', 'Flame stretches with speed', 'The faster you go, the longer the flame.', draw='stretch')
p.idea('I2', 'A stream, not puffs', 'One steady jet instead of separate particles.', draw='stream')
p.idea('I3', 'Turns show', 'The flame bends away from a turn.', draw='turn')
p.idea('I4', 'Two lances on the Scout', 'Twin thin jets instead of one.', draw='lances')
p.idea('I5', 'Afterburner ring', 'A shock ring pops when the burner lights.', draw='ring')
p.idea('I6', 'Smoke when damaged', 'A hurt ship trails dark smoke.', draw='smoke')
p.picks(format='THRUSTER IDEAS R1: {verdicts}')

# EDIT: the draw functions. Each gets the canvas context, t (seconds) and a 300 x 150 field, every frame. Keep them
# plain: flat shapes, a gradient jet, fading particles, a readout bar, a label; today beside the idea where that
# helps decide. The helpers (sky, jet, label, bar) carry over to any subject; ship is this example's own.
p.js('''const W = 300, H = 150;
const stars = Array.from({ length: 26 }, (_, i) => [(i * 97) % W, (i * 53 + 11) % H, .4 + (i % 3) * .3]);
const sky = (c, t, v = 40) => { c.fillStyle = '#070b17'; c.fillRect(0, 0, W, H);
  for (const [x, y, d] of stars) { const X = ((x - t * v * d) % W + W) % W; c.fillStyle = `rgba(200,215,255,${.25 + d * .4})`; c.fillRect(X, y, Math.max(1, v * d / 60), 1); } };
const ship = (c, x, y, a = 0, hurt = false) => { c.save(); c.translate(x, y); c.rotate(a);
  c.fillStyle = hurt ? '#9a8f8f' : '#d9dee8'; c.beginPath(); c.moveTo(22, 0); c.lineTo(-10, -7); c.lineTo(-14, -15); c.lineTo(-18, -6); c.lineTo(-16, 0); c.lineTo(-18, 6); c.lineTo(-14, 15); c.lineTo(-10, 7); c.closePath(); c.fill();
  c.fillStyle = '#39c6c6'; c.beginPath(); c.arc(2, 0, 3.2, 0, 7); c.fill(); c.restore(); };
// a jet from (x, y) pointing back along angle a: len long, w wide, bent by bend (radians over its length)
const jet = (c, x, y, len, w, t, a = 0, bend = 0) => { const n = 14; c.save(); c.translate(x, y); c.rotate(a);
  for (const [k, col] of [[1, 'rgba(60,170,255,.35)'], [.55, 'rgba(140,225,255,.8)'], [.22, '#fff']]) { c.beginPath();
    const pt = (u, s) => { const b = bend * u * u, f = 1 + Math.sin(t * 30 + u * 9) * .08; return [-(len * u * f) * Math.cos(b), -(len * u * f) * Math.sin(b) + s * w * k * (1 - u) * .5]; };
    for (let i = 0; i <= n; i++) { const [X, Y] = pt(i / n, -1); i ? c.lineTo(X, Y) : c.moveTo(X, Y); } for (let i = n; i >= 0; i--) { const [X, Y] = pt(i / n, 1); c.lineTo(X, Y); }
    c.fillStyle = col; c.fill(); } c.restore(); };
const label = (c, s, x = 10, y = 141, col = '#9fb0d0') => { c.fillStyle = col; c.font = '600 10px ui-monospace, Menlo, monospace'; c.fillText(s, x, y); };
const bar = (c, v, x, y, w, name) => { c.fillStyle = '#1a2338'; c.fillRect(x, y, w, 5); c.fillStyle = '#7fe0ff'; c.fillRect(x, y, w * v, 5); label(c, name, x, y - 4); };
Mock.ideas({
  stretch(c, t) { const v = .5 - .5 * Math.cos(t * 1.3); sky(c, t, 20 + v * 260); ship(c, 190, 66); jet(c, 172, 66, 14 + v * 62, 9, t); bar(c, v, 10, 132, 110, `SPEED ${Math.round(v * 340)}`); label(c, `flame ${(0.4 + v * 1.6).toFixed(1)} ship lengths`, 150); },
  stream(c, t) { sky(c, t, 90); ship(c, 200, 42); for (let i = 0; i < 6; i++) { const u = (t * 1.1 + i / 6) % 1; c.fillStyle = `rgba(140,225,255,${.7 * (1 - u)})`; c.beginPath(); c.arc(182 - u * 95, 42 + Math.sin(i * 5) * 2, 3 + u * 4, 0, 7); c.fill(); }
    label(c, 'TODAY · PUFFS', 10, 22); ship(c, 200, 104); jet(c, 182, 104, 70, 9, t); label(c, 'IDEA · ONE STREAM', 10, 141); },
  turn(c, t) { sky(c, t, 70); const a = Math.sin(t * 1.4) * .7, w = Math.cos(t * 1.4) * 1.4 * .7; ship(c, 175, 72, a); jet(c, 175 - Math.cos(a) * 17, 72 - Math.sin(a) * 17, 62, 9, t, a, -w * .9); label(c, `turn ${Math.round(w * 57)}°/s · the jet lags it`); },
  lances(c, t) { sky(c, t, 150); ship(c, 205, 72); jet(c, 190, 66, 80, 4.5, t); jet(c, 190, 78, 80, 4.5, t + 1); label(c, 'two jets, 12 px apart'); },
  ring(c, t) { const u = (t % 3) / 3, lit = u > .25, k = lit ? Math.min(1, (u - .25) * 6) : 0; sky(c, t, 60 + k * 240); ship(c, 195, 72); jet(c, 178, 72, 34 + k * 56, 9 + k * 3, t);
    if (lit && u < .6) { const r = (u - .25) / .35; c.strokeStyle = `rgba(190,240,255,${1 - r})`; c.lineWidth = 2.5 - r * 1.5; c.beginPath(); c.ellipse(170 - r * 40, 72, 3 + r * 9, 8 + r * 34, 0, 0, 7); c.stroke(); }
    label(c, lit ? 'AFTERBURNER · ring pops as it lights' : 'cruise', 10, 141, lit ? '#ffc964' : '#9fb0d0'); },
  smoke(c, t) { sky(c, t, 80); const hp = .5 + .5 * Math.cos(t * .9), hurt = hp < .5; for (let i = 0; i < 9 && hurt; i++) { const u = (t * .55 + i / 9) % 1; c.fillStyle = `rgba(70,66,74,${.75 * (1 - u)})`; c.beginPath(); c.arc(176 - u * 130, 70 - u * 16 + Math.sin(i * 4) * 4, 4 + u * 13, 0, 7); c.fill(); }
    ship(c, 195, 72, 0, hurt); jet(c, 178, 72, hurt ? 26 : 50, 9, t); bar(c, hp, 10, 132, 110, 'HULL'); label(c, hurt ? 'under half: dark smoke' : 'healthy: none', 150); },
});''')

p.cli()
