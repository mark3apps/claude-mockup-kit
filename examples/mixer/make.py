#!/usr/bin/env python3
"""A sound mixer over twelve synth clips in three groups, each tied to a game event, opening on a mix a reviewer
sent (start-r7.json): the drive charging and kicking in, the cruise bed the game holds as long as it likes, and the
cut and brake on arrival. Beside it plays a recording of fast travel from the game (video/fast-travel.mp4)."""
import sys
from pathlib import Path
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[1]))
from pagekit import Page


def ev(name, lead, start, end, after, why, hold=False):
    return {'name': name, 'lead': lead, 'start': start, 'end': end, 'after': after, 'hold': hold,
            'why': dict(zip(('lead', 'start', 'end', 'after'), why))}


def tr(id, clip, name, at, to=0, vol=100, lock=None, fi=0, fo=0):
    """to: where a looped sound stops (s on the timeline; 0 plays the clip once)."""
    return {'id': id, 'clip': f'clips/{clip}.mp3', 'name': name, 'at': at, 'len': round(to - at, 3) if to else None,
            'vol': vol, 'lock': lock, 'fi': fi, 'fo': fo}


GROUPS = [
    {'id': 'G1', 'name': 'CHARGE AND KICK',
     'event': ev('DRIVE ENGAGES', 0.0, 4.9, 5.6, 7.0, ('the drive starts charging', 'the drive kicks in',
                                                      'the ship is up to speed', 'the kick has settled')),
     'tracks': [tr('CH3', 'ch3', 'Five second build', 0.0, vol=85),
                tr('GE3', 'ge3', 'Sub drop, crack and sweep', 4.9),
                tr('GE4', 'ge4', 'Sub thump', 5.0, vol=45)]},
    {'id': 'G2', 'name': 'CRUISE BED',
     'event': ev('CRUISE', 3.4, 4.5, 12.1, 13.5, ('the last gear is coming', 'the ship reaches cruise speed',
                                                 'the drive cuts for arrival', 'the cruise sound has died away'), hold=True),
     'tracks': [tr('CR1', 'cr1-loop', 'Sub drone, beating', 4.5, 15.6, 55, fi=0.5, fo=1.5),
                tr('CR2', 'cr2-loop', 'Drive growl, pulsing', 4.5, 13.5, 70, lock='after'),
                tr('CR3', 'cr3-loop', 'Low rumble', 4.8, 16.5, 30),
                tr('CR7', 'cr7-loop', 'Airy pad', 4.7, 13.5, 35, lock='after')]},
    {'id': 'G3', 'name': 'CUT AND BRAKE',
     'event': ev('ARRIVAL', 12.2, 14.4, 20.6, 22.4, ('the drive cuts', 'the braking burn begins', 'the ship berths',
                                                    'the clamps have settled')),
     'tracks': [tr('CU1', 'cu1', 'Wind-down', 12.2, vol=90),
                tr('CO3', 'co3', 'Turn jets, two bursts', 13.0, vol=70),
                tr('CO5', 'co5', 'Swell into the burn', 13.6, vol=50),
                tr('BR3', 'br3', 'Thump and roar', 14.4, vol=80),
                tr('BE3', 'be3', 'Two clamps', 20.6, vol=90)]},
]

p = Page('Sound Mixer', round=1, sub='A SOUND MIX FOR FAST TRAVEL', width=2000, app_css=False, assets=HERE)
p.lede('Press PLAY MIX (or Space) to hear the whole mix, ▶ on a group for that event alone, or ▶ on a sound for that '
       'sound alone. Drag a sound to move it, ⌘ or Ctrl-drag to copy it, its top corners to fade it, its edges to '
       'trim or loop it; drag a group\'s band or its trigger points to retime the event. Delete removes the selected '
       'sound. The video plays the game at the playhead; drag the VIDEO row to line it up, or its left edge to start '
       'it later in.')
p.mixer(GROUPS, start='start-r7.json',
        video={'clip': 'video/fast-travel.mp4', 'name': 'Fast travel, recorded from the game at 30 fps'})
p.item('M1', 'THE FAST TRAVEL MIX', points=(
    'The cruise bed is held by the game: it runs as long as the trip does, and the sounds held until END stretch '
    'with it.',
    'Every looped sound shares one crossfade at its seams.'), verdict=True)
p.picks()
p.cli()
