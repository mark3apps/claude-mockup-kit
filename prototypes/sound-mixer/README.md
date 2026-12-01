# Prototype: sound mixer and timeline (never merge)

What this explores: a mock-up kit piece for sound rounds. Sounds sit in groups, and each group is tied to a game
event with four trigger points (LEAD-UP, START, END, AFTER). Clips go on a timeline where they can be moved,
copied, trimmed, faded and looped, and one loop crossfade setting applies to every seam. A video preview plays in
sync with the playhead. Playback uses crossorigin `<audio>` elements through Web Audio, because a hosted page
can't read clip bytes. Waveforms are baked at build time with ffmpeg.

Card: board request r56, "Prototype a sound mixer tool". Rounds go up with
`slinger_hooks.py page <thread> make.py sound-mixer "<ask>"` from a folder that holds these files.
This branch is the prototype's code for reference. It is never readied or merged.
