#!/usr/bin/env python3
"""Starter page for a report (README: Reports): a write-up the board puts on the job's card and holds the job on until
the reviewer opens it. Copy it as make.py, then replace every part marked EDIT. A report has no picks: a summary,
then numbered sections in a contents list, each with words, pictures, clips, sounds, tables and charts. The reviewer's
questions come in the card's chat; a new revision (rev=N+1) marks what it changed with section(..., changed=).
`python3 make.py` writes page.html; `python3 make.py --hosted DIR` writes what the board gets."""
import sys
sys.path.insert(0, '/home/user/claude-mockup-kit')  # EDIT if the kit's clone is elsewhere
from pagekit import Page, raw

# EDIT: the title the card shows, the revision, and the line under the title (where it comes from).
p = Page('Why the dock light flickers', kind='report', rev=1, sub='From Fix the dock light · found while testing')

# EDIT: what the reader should take away, a line each; the card shows the first while the report waits.
p.summary(['The dock light flickers when two ships wait at one dock.',
           raw('Cause: each ship turns the light on and off for itself, so the second one <b>undoes</b> the first.'),
           'Fix: the dock counts the ships waiting and lights while any is.'])

# EDIT: one section() per part of the story; what follows goes into it, up to the next one.
p.section('What happens')
p.text('Bring two ships to one dock. As the second lines up, the light blinks off and on every frame until one docks.')
p.figure('shots/a.png', 'Two ships waiting; the light is off in this frame.', name='Today.')

p.section('Why')
p.text(['Each ship sets the light on when it lines up and off when it is not lined up.',
        'With two ships, one sets it on and the other sets it off in the same frame.'])
p.stats(['Ships waiting', 'Frames lit', 'Frames dark'],
        [(None, 'one', ['60', '0']), (None, 'two', ['31', '29'])], pick_rows=False)

p.section('The fix')
p.text('The dock keeps a count of the ships lined up, and the light is on while the count is above zero.')
p.bars([('before', 29, '29 dark'), ('after', 0, '0 dark')], good=True, title='Dark frames a second, two ships waiting')
p.cli()
