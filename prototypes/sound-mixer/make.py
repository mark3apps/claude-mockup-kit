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
data['start'] = json.loads((HERE / 'start-r5.json').read_text())
data['video'] = {'frames': 185, 'fps': 5, 'w': 544, 'h': 340, 'name': 'Fast travel today, recorded in the game'}

p = Page('Sound Mixer', round=5, sub='ROUND 5 · A VIDEO PREVIEW IN STEP WITH THE SOUND', width=1320, app_css=False, assets=HERE)
p.round(changed='', new='V1', words='Opens on your round 4 mix. New: a video preview above the timeline, playing the '
        'game\'s own fast-travel recording in step with the playhead, with its own row on the timeline so you can line '
        'it up with the events.')
p.lede('Press PLAY MIX and the preview shows the game at the playhead while you hear the mix; drag the ruler to scrub '
       'both. Beside it, each game event shows where it is right now. The VIDEO row holds the recording: drag it to '
       'line it up (it snaps to every event\'s trigger points), or drag its left edge to start it later in.')
p.add(el('div', cls='mx', id='mx', data_look='A'))
p.add(img('video/fast-travel.jpg', id='mxstrip', alt='', style='display:none'))
p.hint('This recording is today\'s fast travel at 5 frames a second, 37 s from open space to the berth, so its '
       'arrival lands well after the mix\'s ARRIVAL: slide the video, or the events, to match. In the kit a page '
       'passes a video file the same way it passes sound clips, at its full frame rate.')

p.h2('THIS ROUND')
p.item('V1', 'VIDEO PREVIEW, IN STEP WITH THE SOUND', points=(
    'The preview draws the video\'s frame at the playhead every frame, so playing, stopping, scrubbing and a '
    'group\'s ▶ all move picture and sound together.',
    'The VIDEO row sits under the ruler: drag to move the video along the mix, drag its left edge to trim its start; '
    'both snap to trigger points.',
    'Beside the picture, each game event lights up while it runs and reads which point it is past ("CRUISE START '
    '+3.2 s").'), verdict=True)
p.sounds(clips)
p.picks()
p.add(el("script", raw(json.dumps(data, separators=(",", ":")).replace("</", "<\\/")), type='application/json', id='mxdata'))
p.css((HERE / 'mixer.css').read_text())
p.js((HERE / 'mixer.js').read_text())
p.cli()
