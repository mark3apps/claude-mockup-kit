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
from pagekit import Page, el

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
# A film gets play, pause and a scrub line. EDIT: a preview's tools (r1105), a strip of tabs over it, one at a time:
# before= a stamped capture of today (AGAINST TODAY, a line to drag), insets= close-ups of the shot ((x, y) in its
# pixels, zoom, caption), extra= more stamped stills (MORE ANGLES). Every picture in them carries its capture record.
for a in ('B1', 'B2'):
    for n in ('1', '2'):
        tools = dict(before='shots/today.png', insets=[((300, 200), 3, 'the nozzle'), ((700, 330), 3, 'the tail')],
                     extra=[('shots/side.png', 'from the side'), ('shots/back.png', 'from behind')]) if (a, n) == ('B1', '1') else {}
        p.preview(f'shots/{a.lower()}-{n}.{"mp4" if (a, n) == ("B2", "2") else "png"}', answer=a, when={'len': n}, **tools)

# EDIT: an ideation question: TODAY, then three to five quick options drawn in code.
q3 = p.question('Q3', 'How does the flame show a turn?', 'ideation', why='Read the turn at a glance, without a readout.',
                did=('STAYS IN IDEATION', 'You asked for more ideas: these four are new.'), new=True)
# EDIT: any picker inside a question (a choice row, a toggle, a verdict, a part) is his pick on it too: it lights
# ANSWER as an option picked does, and it travels with the question, as its key and words ("turn Gentle", "trail clean").
with p.into(q3):
    ctl = p.controls()
    ctl.choice('turn', 'TURN', [('soft', 'Gentle'), ('hard', 'Hard')], start='soft')
    ctl.toggle('trail', 'TRAIL', 'Smoke trail', on=False, say_on='smoke', say_off='clean')
    p.item('V1', 'THE BEND TODAY', points=('The jet bends a little in a hard turn.',), verdict=True)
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
p.idea('E1', 'A slow pulse', 'The flame breathes in and out at rest.', kind='pitch', rows={'Get': 'A ship at rest looks alive.'})
p.idea('E2', 'A flicker', 'The flame jitters at rest.', kind='pitch', rows={'Get': 'Reads as idling.'})
p.idea('E3', 'Out at rest', 'The flame goes out when the ship coasts.', kind='pitch', rows={'Get': 'A calm sky.'})
# EDIT: a question whose answer is the kit's own pickers beside one live stage (r1105). shown= says in one line why it is
# shown this way. q.row('answer', ...) is the options themselves in place of tiles (TODAY first, several may be picked
# to polish); q.row() and q.toggle() are finer choices in YOUR ANSWER; q.view() is LOOKING AT, which changes only what
# the stage shows and is never his answer. when='Q6.answer=G2 Q6.speed=fast' shows a layer for those picks.
q6 = p.question('Q6', 'How long does the flame trail?', 'ideation', why='Long enough to read speed, short enough to see past.',
                shown='a live stage, because the trail, its tint and the sparks change each other')
q6.row('answer', 'TRAIL', [('G1', 'Short'), ('G2', 'Long'), ('G3', 'Fades out')], today='A fixed short flame.')
q6.row('tint', 'TINT', [('blue', 'Blue'), ('gold', 'Gold')], today='blue')
q6.toggle('sparks', 'AT THE TIP', 'Sparks')
q6.view('speed', 'SPEED', [('slow', 'Cruising'), ('fast', 'Full burn')])
with p.into(q6):
    st = p.stage('600x220', bar=False)
    st.layer('fx', id='trail')
    st.word('full burn', at=(470, 40), when='Q6.speed=fast')
    # EDIT: a box shown only for some picks may hold a stage of its own: the kit fits it when it shows.
    with p.into(p.add(el('div', data_when='Q6.speed=fast'))):
        p.stage('1440x200', bar=False).layer('fx', id='burnwide')

# EDIT: a polishing answer judged part by part (parts=, Keep / Change / Drop): a part on Change sends the whole question
# round again and greys BUILD; a Drop leaves that part out of the build. Numbers are q.range() sliders beside the
# preview (the value he leaves is the answer, today's value marked), an on/off a q.toggle().
q7 = p.question('Q7', 'Is the stretched flame ready to build?', 'polishing', why='Judge each part against the render.',
                shown='parts to judge, because the look is three changes at once', answers=[('B1', 'Flame stretches with speed')],
                parts=[('K1', 'The core', 'white-hot near the nozzle'), ('K2', 'The fringe', 'a blue edge that frays'),
                       ('K3', 'Heat shimmer', 'the stars bend behind the flame')])
q7.range('flick', 'FLICKER', 0, 1, 0.05, 's', 0.45)
q7.toggle('glow', 'HULL', 'Lights the hull', on=True)
p.preview('shots/b1-1.png', answer='B1')

# EDIT: a big tool open inside a question (q.tool(): a mixer or a cost chart): the state he leaves it in is his answer,
# and it travels as the question's parts. A polishing question with a tool needs no preview.
q8 = p.question('Q8', 'What should a flame upgrade cost?', 'polishing', answers=[('D1', 'One piece per level')],
                shown='the cost chart, because the answer is a set of prices')
q8.tool(p.costs({'title': 'Flame upgrades', 'unit': '', 'group': {'name': 'TIER', 'min': 0, 'max': 3},
                 'resources': [{'key': 'ore', 'name': 'ORE', 'color': 'rgb(255,180,94)'}, {'key': 'pyre', 'name': 'PYRE', 'color': 'rgb(255,122,77)'}],
                 'kinds': {'up': {'name': 'An upgrade, a piece per level', 'color': '#9b8cff'}},
                 'rows': [{'id': 'flame', 'name': 'FLAME', 'group': 1, 'segs': [
                     {'id': 'flame.L1', 'kind': 'up', 'costs': {'ore': 20, 'pyre': 5}},
                     {'id': 'flame.L2', 'kind': 'up', 'costs': {'ore': 40, 'pyre': 15}}]}]},
                id='flamecost', src='flamecost-data'))
# EDIT: a UI drawn live over a stamped capture of its screen (r1105 E1): live= markup from the app's own classes in the
# screen's pixels, its parts following the question's picks with when=; stamped LIVE · OVER A GAME RENDER. Only UI
# goes live: a world look, a film or a render stays a capture.
q9 = p.question('Q9', 'Where does the speed readout sit?', 'polishing', answers=[('H1', 'A panel in the corner')],
                shown='a live panel over a captured screen, because its place and size are easier tried than captured')
q9.row('corner', 'CORNER', [('tl', 'top left'), ('tr', 'top right')], picked='tr')
q9.toggle('bar', 'FILL BAR', 'Fill bar', on=True)
q9.view('ship', 'SHIP', [('scout', 'Scout'), ('hauler', 'Hauler')])
panel = 'position:absolute;top:40px;width:340px;padding:18px 24px;border:2px solid #5ec8ff;border-radius:10px;background:rgba(7,11,23,.86);color:#e6ebf3;font:700 40px system-ui'
p.preview('shots/hud.png', answer='H1', live=[
    el('div', 'SPEED 412', el('div', el('i', style='display:block;width:62%;height:100%;background:#5ec8ff'),
                              style='height:10px;margin-top:10px;background:#1b2440', data_when='Q9.bar'),
       style=f'{panel};{side}:40px', data_when=f'Q9.corner={k}') for k, side in (('tl', 'left'), ('tr', 'right'))]
    + [el('div', 'HAULER', style=f'{panel};bottom:40px;left:40px;top:auto;color:#ffd27a',
          data_when='Q9.ship=hauler')])

# EDIT: options that are plans with nothing to draw: pitch cards behind the chips (r1105 F1), each a picture, the name
# with tags, one line and its rows; the chips switch and pick them as any option.
# ask=True: a question the thread adds after round 1 (the board takes it only so, with the page's ask naming it and why:
# publish(slug, 'Q10 is new: ...')). EDIT: drop ask= on a question set in the prototype's first round.
p.question('Q10', 'How do the flames get cheaper to draw?', 'ideation', ask=True,
           shown='pitch cards, because a plan has nothing to draw')
p.today('Every flame is drawn fresh each frame.', kind='pitch', rows={'Costs': 'About 2 ms a frame with ten ships.'})
p.idea('P1', 'Bake the flames', 'Each flame is drawn once a second and stretched between.', kind='pitch',
       art='shots/a2.png', tags=[('RECOMMENDED', 'rec')],
       rows={'How': 'A picture per ship, stretched by speed.', 'Get': 'Under 0.3 ms a frame.', 'Costs': 'One part of work.'})
p.idea('P2', 'Fewer sparks', 'Halve the sparks past five ships.', kind='pitch',
       rows={'Get': 'About 1 ms a frame.', 'Costs': 'Busy fights look thinner.'})
p.idea('P3', 'Share one flame', 'Every ship of one hull draws the same flame.', kind='pitch', tags=[('2 PARTS', 'big')],
       rows={'Get': 'About 0.5 ms a frame.', 'Costs': 'Two parts of work; flames stop differing.'})

# EDIT: the size lineup open inside a question (q.tool(p.sizes(...))): every item at true scale in a box of the page,
# the sizes he leaves its answer, sent as the question's `sizes` part. sprites.json and s/ from the project's sprite tool.
q11 = p.question('Q11', 'How big should the flame ships be?', 'polishing', answers=[('Z1', 'Today\'s sizes, tuned')],
                 shown='the size lineup, because the answer is a set of sizes')
q11.tool(p.sizes('Every ship at true scale. Click one to resize it; pinch or Ctrl-scroll to zoom.', sprites='sprites.json'))

p.picks(format='THRUSTER LOOK R3: {items}')

# EDIT: the draw functions, one per idea and today tile, each on a 300 x 150 field.
p.js('''const W = 300, H = 150;
const sky = c => { c.fillStyle = '#070b17'; c.fillRect(0, 0, W, H); for (let i = 0; i < 26; i++) { c.fillStyle = 'rgba(200,215,255,.5)'; c.fillRect((i * 97) % W, (i * 53 + 11) % H, 1, 1); } };
const ship = (c, a) => { c.save(); c.translate(170, 75); c.rotate(a); c.fillStyle = '#d9dee8'; c.beginPath(); c.moveTo(22, 0); c.lineTo(-14, -13); c.lineTo(-8, 0); c.lineTo(-14, 13); c.closePath(); c.fill(); c.restore(); };
const jet = (c, a, bend, len, col) => { c.save(); c.translate(170 - Math.cos(a) * 10, 75 - Math.sin(a) * 10); c.rotate(a); c.strokeStyle = col; c.lineCap = 'round';
  for (let k = 0; k < 3; k++) { c.lineWidth = 9 - k * 3; c.globalAlpha = .35 + k * .3; c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(-len / 2, 0, -len, bend * len * .5); c.stroke(); } c.restore(); };
const turn = t => Math.sin(t * 1.3) * (Mock.state.turn === 'hard' ? 1 : .6);
// Q6's live stage follows its picks: Mock.q('Q6') is what is lit (answer: the option on show), every frame.
const trail = document.getElementById('trail');
Mock.frame(t => {
  const q = Mock.q('Q6'), c = trail.getContext('2d'), w = trail.width, h = trail.height;
  if (!q) return;
  const len = { today: .2, G1: .25, G2: .5, G3: .4 }[q.answer] * (q.view.speed === 'fast' ? 1.25 : 1) * w;
  c.fillStyle = '#070b17'; c.fillRect(0, 0, w, h);
  const x0 = w * .82, y = h / 2, g = c.createLinearGradient(x0, 0, x0 - len, 0), col = q.choices.tint === 'gold' ? '255,210,122' : '143,212,255';
  g.addColorStop(0, `rgba(${col},1)`); g.addColorStop(1, `rgba(${col},${q.answer === 'G3' ? 0 : .5})`);
  c.fillStyle = g; c.beginPath(); c.moveTo(x0, y - 10); c.lineTo(x0 - len, y - 3 - Math.sin(t * 9) * 2); c.lineTo(x0 - len, y + 3 + Math.sin(t * 7) * 2); c.lineTo(x0, y + 10); c.fill();
  c.fillStyle = '#d9dee8'; c.beginPath(); c.moveTo(x0 + 44, y); c.lineTo(x0, y - 18); c.lineTo(x0 + 8, y); c.lineTo(x0, y + 18); c.fill();
  if (q.choices.sparks === 'on') { c.fillStyle = '#ffd27a'; for (let i = 0; i < 16; i++) { const u = (t * .8 + i / 16) % 1; c.fillRect(x0 - len - u * 50, y + Math.sin(i * 7.3) * u * 30, 2, 2); } }
});
Mock.ideas({
  straight(c, t) { sky(c); const a = turn(t); ship(c, a); jet(c, a, 0, 60, '#8fd4ff'); },
  bend(c, t) { sky(c); const a = turn(t); ship(c, a); jet(c, a, -Math.cos(t * 1.3) * .8, 60, '#8fd4ff'); },
  flare(c, t) { sky(c); const a = turn(t); ship(c, a); jet(c, a, 0, 60 + Math.abs(a) * 50, a > 0 ? '#ffd27a' : '#8fd4ff'); },
  sparks(c, t) { sky(c); const a = turn(t); ship(c, a); jet(c, a, 0, 60, '#8fd4ff'); c.fillStyle = '#ffd27a';
    for (let i = 0; i < 14; i++) { const u = (t * .9 + i / 14) % 1; c.globalAlpha = 1 - u; c.fillRect(150 - u * 70, 75 + Math.sign(a || 1) * u * 40 * ((i % 3) + 1) / 2, 2, 2); } c.globalAlpha = 1; },
});''')

p.cli()
