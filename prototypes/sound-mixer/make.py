#!/usr/bin/env python3
"""Sound mixer, round 2: a working mixer and timeline for the mock-up kit, over real fast-travel clips.
Waveforms are baked here with ffmpeg (a hosted page can't read a clip's bytes), so the page only plays."""
import json
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, '/home/user/claude-mockup-kit')
from pagekit import Page, el, raw  # noqa: E402

RATE = 50  # waveform columns per second of clip


def peaks(path):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', str(path), '-ac', '1', '-ar', '8000', '-f', 'f32le', '-'],
                         capture_output=True, check=True).stdout
    import array
    a = array.array('f'); a.frombytes(raw)
    step = 8000 // RATE
    cols = [max((abs(x) for x in a[i:i + step]), default=0) for i in range(0, len(a), step)]
    top = max(cols) or 1
    return round(len(a) / 8000, 3), [round(99 * c / top) for c in cols]


# The layout round 3 opened on; round 4 opens on Mark's round 3 send (start-r4.json) on top of it.
# event: game event, lead-up, start, end, after (s), whether the game decides its length, what fires each point;
# sound: id, clip file, name, start, loop to (abs s; 0 = once), level, held until a trigger point (or None), fades
GROUPS = [
    ('G1', 'CHARGE AND KICK', ('DRIVE ENGAGES', 0.0, 4.9, 5.6, 7.0, False,
                               ('the drive starts charging', 'the drive kicks in', 'the ship is up to speed', 'the kick has settled')), [
        ('CH3', 'ch3', 'Five second build', 0.0, 0, 85, None, 0, 0),
        ('GE3', 'ge3', 'Sub drop, crack and sweep', 4.9, 0, 100, None, 0, 0),
        ('GE4', 'ge4', 'Sub thump', 5.0, 0, 45, None, 0, 0),
    ]),
    ('G2', 'CRUISE BED', ('CRUISE', 3.4, 4.5, 12.1, 13.5, True,
                          ('the last gear is coming', 'the ship reaches cruise speed', 'the drive cuts for arrival', 'the cruise sound has died away')), [
        ('CR1', 'cr1-loop', 'Sub drone, beating', 4.5, 15.6, 55, None, 0.5, 1.5),
        ('CR2', 'cr2-loop', 'Drive growl, pulsing', 4.5, 13.5, 70, 'after', 0, 0),
        ('CR3', 'cr3-loop', 'Low rumble', 4.8, 16.5, 30, None, 0, 0),
        ('CR7', 'cr7-loop', 'Airy pad', 4.7, 13.5, 35, 'after', 0, 0),
    ]),
    ('G3', 'CUT AND BRAKE', ('ARRIVAL', 12.2, 14.4, 20.6, 22.4, False,
                             ('the drive cuts', 'the braking burn begins', 'the ship berths', 'the clamps have settled')), [
        ('CU1', 'cu1', 'Wind-down', 12.2, 0, 90, None, 0, 0),
        ('CO3', 'co3', 'Turn jets, two bursts', 13.0, 0, 70, None, 0, 0),
        ('CO5', 'co5', 'Swell into the burn', 13.6, 0, 50, None, 0, 0),
        ('BR3', 'br3', 'Thump and roar', 14.4, 0, 80, None, 0, 0),
        ('BE3', 'be3', 'Two clamps', 20.6, 0, 90, None, 0, 0),
    ]),
]

data = {'rate': RATE, 'xfade': 0.27, 'groups': []}
clips = {}
for gid, gname, (ev, lead, start, end, after, hold, why), tracks in GROUPS:
    g = {'id': gid, 'name': gname, 'event': {'name': ev, 'lead': lead, 'start': start, 'end': end, 'after': after, 'hold': hold,
                                           'why': dict(zip(('lead', 'start', 'end', 'after'), why))}, 'tracks': []}
    for tid, f, name, at, to, vol, lock, fi, fo in tracks:
        dur, pk = peaks(HERE / 'clips' / f'{f}.mp3')
        clips[f] = f'clips/{f}.mp3'
        g['tracks'].append({'id': tid, 'clip': f, 'name': name, 'dur': dur, 'peaks': pk, 'at': at,
                            'len': round(to - at, 3) if to else dur, 'vol': vol, 'lock': lock, 'fi': fi, 'fo': fo})
    data['groups'].append(g)
data['start'] = json.loads((HERE / 'start-r4.json').read_text())

p = Page('Sound Mixer', round=4, sub='ROUND 4 · SNAPPING, FADES INSIDE THE CLIP, MOVING WHOLE EVENTS', width=1320, app_css=False, assets=HERE)
p.round(changed='', new='E4 E5', words='Round 3\'s parts are kept and this round opens on your round 3 mix. New: a clip\'s '
        'start, end and both fade points snap to LEAD-UP, START, END and AFTER; a fade always sits inside the clip, so '
        'adding one never makes it longer, held clips included; the ✕ is gone (Delete only); and you can drag a whole '
        'event by its band.')
p.lede('Each group sits on a game event with four trigger points the game fires: LEAD-UP, START, END and AFTER '
       '(hover a flag for what fires it). Drag the band between them to move the whole event with all its sounds; '
       'drag one flag to retime just that point. ∞ on a group means the game decides how long the event runs, so '
       'START to END is a preview.')
p.add(el('div', cls='mx', id='mx', data_look='A'))
p.hint('Space plays and stops the mix; a group\'s ▶ plays its event. On a clip: drag the middle to move it, a top '
       'corner to fade it, the left or right edge to trim or lengthen it (past its end it loops). Every one of these '
       'snaps to the event\'s trigger points and to 0.1 s; hold Shift to place freely. ⌘-drag (Ctrl or Alt on '
       'Windows) copies a clip on its row; click one and press Delete to remove it; double-click an empty spot to '
       'put the sound there.')

p.h2('THIS ROUND')
p.item('E4', 'SNAPPING, AND FADES INSIDE THE CLIP', points=(
    'A clip\'s start, its end, the end of its fade in and the start of its fade out each snap to the event\'s '
    'LEAD-UP, START, END and AFTER as you drag near them (the tip says which).',
    'A fade always comes into the clip: dragging a corner never makes the clip longer. A clip held on END ends on '
    'END, and its fade-out runs up to it, silent when END fires.'), verdict=True)
p.item('E5', 'MOVING A WHOLE EVENT', points=(
    'Drag the band on a group\'s row to slide the whole event, all four points and every sound hung on them, '
    'along the timeline.',
    'Drag a single flag (its label or line) to move just that point; the flags are wider to grab.'), verdict=True)
p.sounds(clips)
p.picks()
p.add(el("script", raw(json.dumps(data, separators=(",", ":")).replace("</", "<\\/")), type='application/json', id='mxdata'))
p.css((HERE / 'mixer.css').read_text())
p.js((HERE / 'mixer.js').read_text())
p.cli()
