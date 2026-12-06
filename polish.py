#!/usr/bin/env python3
"""Starter page for a prototype's Polish round (README: Two phases). Copy it next to the game's renders as make.py,
rename the title, then replace every part marked EDIT. A Polish round shows only the ideas kept from the Ideas phase,
in the real game's look: the POLISH bar and the KEPT FROM IDEAS box come first, then the page as any other round.
`python3 make.py` writes page.html; `python3 make.py --hosted DIR` writes what the board gets."""
import sys
sys.path.insert(0, '/home/user/claude-mockup-kit')  # EDIT if the kit's clone is elsewhere
from pagekit import Page

p = Page('Thruster Rework', round=1, phase='polish', width=1200, app_css=False,
         sub='POLISH ROUND 1 · THE 4 IDEAS YOU KEPT, IN THE REAL GAME')
# EDIT: what the Ideas phase kept and dropped (label, name), the reviewer's notes on them, and how many Ideas rounds
# it took. It sits under the POLISH bar on every Polish round, with Back to Ideas.
p.kept([('I1', 'Flame stretches with speed'), ('I2', 'A stream, not puffs'), ('I3', 'Turns show'), ('I4', 'Two lances on the Scout')],
       dropped=[('I5', 'Afterburner ring'), ('I6', 'Smoke when damaged')],
       notes='the flame should never be longer than two ship lengths; the bend settles within half a second.', rounds=2)

# EDIT: the views, each a render or capture from the real game.
c = p.controls(sticky=True)
c.choice('view', 'VIEW', [('cruise', 'Cruise', ''), ('burn', 'Afterburner', ''), ('turn', 'Half turn', ''), ('weave', 'Weave', '')])
st = p.stage('500x280')
for k in ('cruise', 'burn', 'turn', 'weave'):
    st.bg(f'shots/{k}.png', when=f'view={k}', alt=k)

# EDIT: one item per kept idea, with Keep / Change / Drop.
p.item('I1', 'FLAME STRETCHES WITH SPEED', ['1.0 ship lengths at cruise, 2.0 on the afterburner.'], verdict=True, asks='clarify animate')
p.item('I2', 'A STREAM, NOT PUFFS', ['One jet per nozzle with a bright core.'], verdict=True, asks='clarify animate')
p.item('I3', 'TURNS SHOW', ['The jet trails the turn and settles in 0.4 s.'], verdict=True, asks='clarify animate')
p.item('I4', 'TWO LANCES ON THE SCOUT', ['Twin jets 6 px apart.'], verdict=True, asks='clarify animate')
p.picks(format='THRUSTERS POLISH R1: {verdicts}')

p.cli()
