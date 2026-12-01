#!/usr/bin/env python3
"""Sound mixer, round 2: a working mixer and timeline for the mock-up kit, over real fast-travel clips.
Waveforms are baked here with ffmpeg (a hosted page can't read a clip's bytes), so the page only plays."""
import json
import subprocess
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, '/home/user/claude-mockup-kit')
from pagekit import Page, el, img, raw  # noqa: E402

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


# The layout round 3 opened on; round 5 opens on Mark's round 4 send (start-r5.json) on top of it.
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
data['start'] = json.loads((HERE / 'start-r5.json').read_text())  # round 5 sent no mix changes
data['video'] = {'frames': 185, 'fps': 5, 'w': 544, 'h': 340, 'name': 'Fast travel today, recorded in the game'}

p = Page('Sound Mixer', round=6, sub='ROUND 6 · SMOOTHER VIDEO THAT STAYS ON SCREEN', width=2600, app_css=False, assets=HERE)
p.round(changed='V1', words='Why the video did not look real time: it is in step (measured: after 6 s of play the playhead '
        'and the video both read 6.0 s), but the recording has only 5 pictures a second, so each one holds for a fifth '
        'of a second and the ship jumps between them, which reads as slow and jerky. Now it blends each picture into the '
        'next (SMOOTH 5 FPS, on by default), and each frame is cut out of the recording once instead of drawn from the '
        'whole 63,000 px strip every time. The video now stays on screen: beside the timeline on a wide screen, pinned '
        'above it on a narrower one.')
p.lede('Press PLAY MIX and the preview shows the game at the playhead while you hear the mix; drag the ruler to scrub '
       'both. The VIDEO row holds the recording: drag it to line it up (it snaps to every event\'s trigger points), '
       'or drag its left edge to start it later in.')
p.add(el('div', cls='mx', id='mx', data_look='A'))
p.add(img('video/fast-travel.jpg', id='mxstrip', alt='', style='display:none'))
p.hint('The recording is today\'s fast travel, 37 s from open space to the berth, captured at 5 frames a second. A '
       'recording made for this tool would be a real video at the game\'s frame rate, which the kit would play as a '
       'video file in step with the playhead; this one is the 5 fps capture an earlier round made.')

p.h2('THIS ROUND')
p.item('V1', 'VIDEO PREVIEW, IN STEP WITH THE SOUND', points=(
    'The picture at the playhead is drawn every frame; with SMOOTH on, each of the recording\'s 5 pictures a second '
    'blends into the next, so the ship glides instead of jumping.',
    'The preview stays on screen while you scroll: on a screen 1,500 px or wider it sits in the empty space to the '
    'left of the timeline at full height; narrower, it is pinned above the timeline.',
    'Beside it each game event lights up while it runs, and the VIDEO row lines the recording up with the events.'),
    verdict=True)
p.sounds(clips)
p.picks()
p.add(el("script", raw(json.dumps(data, separators=(",", ":")).replace("</", "<\\/")), type='application/json', id='mxdata'))
p.css((HERE / 'mixer.css').read_text())
p.js((HERE / 'mixer.js').read_text())
p.cli()
