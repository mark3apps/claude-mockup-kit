#!/usr/bin/env python3
"""Starter page for a prototype round (README: Questions). Copy it as make.py, rename the title, then replace every
part marked EDIT. The page lists the prototype's questions in order, each in its state on the card: ideation
(quick options drawn in code, TODAY first), polishing (the one or two answers kept, in the real look, with finer
choices beside one preview), finalized and closed (one line each). Mark presses a button under each open question
(ANSWER, IDEATE MORE and POLISH MORE fold it to a line) and sends the whole round with one CONTINUE; the next round
says what the thread did with each (did=), and the board takes a polishing preview only with its capture record
beside it (<shot>.real.json). `python3 make.py` writes
page.html; `python3 make.py --hosted DIR` writes what the board gets."""
import sys
sys.path.insert(0, '/home/user/claude-mockup-kit')  # EDIT if the kit's clone is elsewhere
from pagekit import Page

p = Page('Thruster Look', round=3, app_css=False)
p.lede('EDIT: one paragraph on what this prototype settles. Each question below is at its own stage: quick ideas '
       'first, then the real look for the ones you keep.')

# EDIT: a finalized question: one line with the answer and a small picture of it.
p.question('Q1', 'Where does the speed readout sit?', 'finalized', answers=[('A2', 'A strip along the bottom')],
           art='shots/a2.png')

# EDIT: a polishing question: the answers it was narrowed to, its finer choices, and a real render or film (.mp4,
# played looping) per combination, each with the capture record the capture step wrote beside it. did= says what the thread did with his last press.
p.question('Q2', 'Does the flame read at speed?', 'polishing', why='The preview on the left, every choice beside it.',
           did=('MOVED TO POLISHING', 'You answered with B1 and B2 and left no note.'), new=True,
           answers=[('B1', 'Flame stretches with speed'), ('B2', 'A stream, not puffs')],
           choices=[('len', 'LONGEST', [('1', '1 ship length'), ('2', '2 ship lengths')], '2'),
                    ('core', 'CORE', [('white', 'white'), ('blue', 'blue')])])
for a in ('B1', 'B2'):
    for n in ('1', '2'):
        p.preview(f'shots/{a.lower()}-{n}.{"mp4" if (a, n) == ("B2", "2") else "png"}', answer=a, when={'len': n})

# EDIT: an ideation question: TODAY, then three to five quick options drawn in code.
q3 = p.question('Q3', 'How does the flame show a turn?', 'ideation', why='Read the turn at a glance, without a readout.',
                did=('STAYS IN IDEATION', 'You asked for more ideas: these four are new.'), new=True)
# EDIT: any picker inside a question (a choice row, a toggle, a verdict, a part) is his pick on it too: it lights
# ANSWER as an option picked does, and its value rides in the page's state.
with p.into(q3):
    p.controls().choice('turn', 'TURN', [('soft', 'Gentle'), ('hard', 'Hard')], start='soft')
p.today('The flame points straight back, whatever the turn.', draw='straight')
p.idea('C1', 'The jet bends', 'The flame lags the turn and bends away from it.', draw='bend')
p.idea('C2', 'One side flares', 'The outer nozzle burns brighter in a turn.', draw='flare')
p.idea('C3', 'Sparks fly wide', 'Sparks spray to the outside of the turn.', draw='sparks')

# EDIT: a closed question, with why it was closed.
p.question('Q4', 'Does the flame light the hull?', 'closed', why='The lighting build covers it.')

# EDIT: an open question that went out of date (his notes made it moot, another covers it): suggest closing it with one
# sentence of why. It stays at its state, folded to that line with Keep open; his CONTINUE closes it unless he keeps it.
p.question('Q5', 'Does the flame flicker at rest?', 'ideation', suggest_close='Your note on Q3 keeps the flame steady at rest, so this is moot.')
p.today('The flame holds steady at rest.', draw='straight')
p.idea('E1', 'A slow pulse', 'The flame breathes in and out at rest.', draw='flare')
p.idea('E2', 'A flicker', 'The flame jitters at rest.', draw='bend')
p.idea('E3', 'Out at rest', 'The flame goes out when the ship coasts.', draw='sparks')
p.picks(format='THRUSTER LOOK R3: {items}')

# EDIT: the draw functions, one per idea and today tile, each on a 300 x 150 field.
p.js('''const W = 300, H = 150;
const sky = c => { c.fillStyle = '#070b17'; c.fillRect(0, 0, W, H); for (let i = 0; i < 26; i++) { c.fillStyle = 'rgba(200,215,255,.5)'; c.fillRect((i * 97) % W, (i * 53 + 11) % H, 1, 1); } };
const ship = (c, a) => { c.save(); c.translate(170, 75); c.rotate(a); c.fillStyle = '#d9dee8'; c.beginPath(); c.moveTo(22, 0); c.lineTo(-14, -13); c.lineTo(-8, 0); c.lineTo(-14, 13); c.closePath(); c.fill(); c.restore(); };
const jet = (c, a, bend, len, col) => { c.save(); c.translate(170 - Math.cos(a) * 10, 75 - Math.sin(a) * 10); c.rotate(a); c.strokeStyle = col; c.lineCap = 'round';
  for (let k = 0; k < 3; k++) { c.lineWidth = 9 - k * 3; c.globalAlpha = .35 + k * .3; c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(-len / 2, 0, -len, bend * len * .5); c.stroke(); } c.restore(); };
const turn = t => Math.sin(t * 1.3) * (Mock.state.turn === 'hard' ? 1 : .6);
Mock.ideas({
  straight(c, t) { sky(c); const a = turn(t); ship(c, a); jet(c, a, 0, 60, '#8fd4ff'); },
  bend(c, t) { sky(c); const a = turn(t); ship(c, a); jet(c, a, -Math.cos(t * 1.3) * .8, 60, '#8fd4ff'); },
  flare(c, t) { sky(c); const a = turn(t); ship(c, a); jet(c, a, 0, 60 + Math.abs(a) * 50, a > 0 ? '#ffd27a' : '#8fd4ff'); },
  sparks(c, t) { sky(c); const a = turn(t); ship(c, a); jet(c, a, 0, 60, '#8fd4ff'); c.fillStyle = '#ffd27a';
    for (let i = 0; i < 14; i++) { const u = (t * .9 + i / 14) % 1; c.globalAlpha = 1 - u; c.fillRect(150 - u * 70, 75 + Math.sign(a || 1) * u * 40 * ((i % 3) + 1) / 2, 2, 2); } c.globalAlpha = 1; },
});''')

p.cli()
