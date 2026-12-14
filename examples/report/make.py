#!/usr/bin/env python3
"""A report at its second revision: a speed check write-up (why the check held a build, and the fix), with a summary,
five sections in the contents, a table, two pictures, a clip, a sound and a bar chart, and two sections marked as
changed in rev 2. Its pictures are drawn stand-ins; the clip and the sound are the components example's."""
import sys
from pathlib import Path
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[1]))
from pagekit import Page, raw

p = Page('Why the strip speed check held, and the fix', kind='report', rev=2, assets=HERE,
         sub='From Speed check: strip upgrades · second check passed')
p.summary([raw('The first check, on the Mac mini at 5120x1440, <b>held</b> the build. Every mark ran at the 120 Hz cap, '
               'but a picked card flew one margin to the right of the speed dial.'),
           'Cause: the flier used screen pixels as its left and top inside the HUD, and the centred wide-screen HUD is '
           'inset by its left margin. Moving left and top also laid the HUD out again every frame.',
           raw('Fix: the flier moves with a transform from the HUD\'s own left edge. The second check, on the MacBook '
               'Pro, <b>passed</b>: flight layout 0.73 ms a frame down to 0.01.')])

p.section('What the check measured')
p.text('One flight with seven marks along it: the price card up, the cards dealt, a pick flying to the dial, the bar, '
       'the price, ready, and the refit. Each ran on main and on the build, back to back, on the Mac mini at 5120x1440.')
p.stats(['Mark', 'Main · median / p95 ms', 'The build · median / p95 ms'],
        [(None, m, [a, b]) for m, a, b in (
            ('cards', '8.28 / 10.17', '8.36 / 11.08'), ('flight', '8.33 / 11.75', '8.36 / 11.90'),
            ('dealt', '8.31 / 11.85', '8.40 / 11.95'), ('bar', '8.33 / 12.37', '8.31 / 11.59'),
            ('price', '8.33 / 12.17', '8.32 / 11.55'), ('ready', '8.32 / 11.88', '8.31 / 11.43'),
            ('refit', '8.33 / 11.54', '8.34 / 11.61'))], pick_rows=False)
p.text('8.33 ms is the screen\'s 120 Hz cap. Nothing got slower: main and the build sit on the cap at every mark.')

p.section('Why it still held', changed='Says when it happens: only with the HUD centred, the default on wide screens.')
p.text(raw('The picked card flies from the strip to its moon on the speed dial. It was placed with left and top in screen '
           'pixels, but it lives inside the HUD. <b>Only when the HUD is centred</b> is the HUD inset by its left margin, '
           'so only there did it land one margin to the right of the dial. With the HUD not centred the old maths was right.'))
p.figure('shots/before.png', 'The flight mark on the build as it was checked.', name='Before.')

p.section('What it cost', changed='Adds the Mac mini\'s number beside the MacBook\'s.')
p.text('Moving left and top makes the HUD lay itself out again on every frame of the flight. The frame still fit under '
       'the cap, so it never showed as a slower frame, only as work that should not be there.')
p.bars([('Mac mini · before', 0.56, '0.56 ms'), ('MacBook · before', 0.73, '0.73 ms'), ('MacBook · after', 0.01, '0.01 ms')],
       title='HUD layout per frame while a card flies')

p.section('The fix')
p.text('The flier now moves with a transform measured from the HUD\'s own left edge, and its left and top stay at zero. '
       'A transform moves the card without laying anything out again.')
row = p.columns('minmax(0, 1fr) minmax(0, 1fr)')
with p.into(row.cells[0]):
    p.figure('shots/after.png', 'The same mark with the fix.', name='After.')
with p.into(row.cells[1]):
    p.figure('../components/clips/lap.mp4', 'A pick flying to the dial.', name='Clip.')
p.sound('../components/clips/ping.wav', 'Sound', 'the refit cue after a pick')

p.section('What is left')
p.text(['The final run is due when the whole build is ready for its performance check.',
        'The scene\'s fourth pick fails softly: tier 2 deals three cards, not four.',
        'The MacBook\'s screen has no wide margin, so the wide-screen fix is shown by a headless still, not by that run.'])
p.cli()
