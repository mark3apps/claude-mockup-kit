"""Tests for pagekit and hosted.py: python3 -m unittest test_pagekit (check.sh runs it)."""
import contextlib
import io
import json
import os
import re
import tempfile
import threading
import unittest
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

from PIL import Image

import hosted
import pagekit
from pagekit import Page, el, raw


class Builder(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.dir = Path(self.tmp.name)
        Image.new('RGB', (64, 40), (200, 30, 30)).save(self.dir / 'shot.png')
        self.old = os.environ.get('MOCKUP_ADDONS')
        os.environ['MOCKUP_ADDONS'] = ''

    def tearDown(self):
        if self.old is None:
            os.environ.pop('MOCKUP_ADDONS', None)
        else:
            os.environ['MOCKUP_ADDONS'] = self.old
        self.tmp.cleanup()

    def test_asks_twice(self):
        # Mark 11-25: the choices up top are his picks; an item picking on the same thing again is refused
        p = Page('Looks', round=1, assets=self.dir)
        p.controls().choice('look', 'LOOK', [('A', 'Look A'), ('B', 'Look B')])
        p.item('A', 'Look A', verdict=True)
        with self.assertRaises(SystemExit) as e:
            p.render()
        self.assertIn('asks again what the LOOK choice picks', str(e.exception))
        p = Page('Looks', round=1, assets=self.dir)
        p.controls().choice('look', 'LOOK', [('A', 'Look A'), ('B', 'Look B')])
        p.item('A', 'Look A')
        p.item('E1', 'Ring glow', verdict=True)
        self.assertIn('Ring glow', p.render())

    def test_questions_below_ask_only_what_the_picks_leave_open(self):
        # Mark 11-29: the options up top are his answer; a question below that asks them again is refused
        def page(q=None, verdict=True):
            p = Page('Looks', round=1, assets=self.dir)
            p.controls().choice('look', 'LOOK', [('A', 'A · Braid', 'look A'), ('B', 'B · Arc', 'look B')])
            p.pitch('E1', 'Ring glow', 'One line.', question=q, verdict=verdict)
            return p
        for q in ('Braid or arc?', 'Which look reads best?', 'Which one should ship, the braid?'):
            with self.assertRaises(SystemExit, msg=q) as e:
                page(q).render()
            self.assertIn('the picks above are the answer', str(e.exception))
        with self.assertRaises(SystemExit) as e:
            page(verdict=('A · Braid', 'B · Arc')).render()
        self.assertIn('options again as its verdict', str(e.exception))
        self.assertIn('Should it pulse while towing?', page('Should it pulse while towing?').render())
        self.assertIn('Which one of these stills is blurry?', page('Which one of these stills is blurry?').render())

    def test_every_page_has_a_general_notes_box(self):
        # Mark 11-29: a place for an overall note or "none of these", sent back with the picks as item ALL
        p = self.page()
        h = p.render()
        self.assertEqual(h.count('data-general'), 1)
        self.assertLess(h.index('data-item="ALL"'), h.index('class="picks"'))
        self.assertIn({'label': 'ALL', 'name': 'General notes'}, p.meta()['items'])
        p.render()
        self.assertEqual(p.items().count(('ALL', 'General notes')), 1)
        beside = Page('Beside', assets=self.dir)
        beside.item('A', 'Card')
        beside.picks()
        h = beside.render()
        self.assertLess(h.index('data-item="A"'), h.index('data-item="ALL"'))
        self.assertLess(h.index('data-item="ALL"'), h.index('class="picks"'))
        bare = Page('No picks', assets=self.dir)
        bare.lede('words')
        self.assertIn('data-item="ALL"', bare.render())
        placed = Page('Placed', assets=self.dir)
        placed.general('Say if none of these work.')
        placed.item('E1', 'Arc')
        h = placed.render()
        self.assertLess(h.index('data-item="ALL"'), h.index('data-item="E1"'))
        self.assertIn('Say if none of these work.', h)
        clash = Page('Clash', assets=self.dir)
        clash.item('ALL', 'Everything')
        with self.assertRaises(SystemExit):
            clash.render()

    def page(self):
        p = Page('Looks <&>', round=2, sub='ROUND 2', assets=self.dir)
        p.lede('A & B')
        c = p.controls()
        c.choice('layout', 'LAYOUT', [('A', 'A · Card', 'layout A'), ('B', 'B', '')])
        st = p.stage('1440x900')
        st.bg('shot.png')
        st.mock('<div class="panel">drawn</div>', st.action('GO', set='layout=B'), when='layout=A')
        p.pitch('E1', 'Vine', 'One line.', art='shot.png', verdict=True, asks='more context')
        p.item('E2', 'Arc', ['a point'], verdict=('Build', 'No'))
        p.stats(['SHIP', 'HULL'], [('D1', 'Barge', [('200', '160')])])
        p.picks()
        return p

    def test_text_is_escaped_and_mock_is_not(self):
        h = self.page().render()
        self.assertIn('<title>Looks &lt;&amp;&gt;</title>', h)
        self.assertIn('A &amp; B', h)
        self.assertIn('<div class="panel">drawn</div>', h)
        self.assertIn('data-set="layout=B"', h)

    def test_items_in_page_order(self):
        self.assertEqual(self.page().items(), [('E1', 'Vine'), ('E2', 'Arc'), ('D1', 'Barge'), ('ALL', 'General notes')])

    def test_item_pickrow_stays_last(self):
        p = Page('T', assets=self.dir)
        it = p.item('M1', 'Move', verdict=True)
        with p.into(it):
            p.hint('after the pick row was asked for')
        h = it.render()
        self.assertLess(h.index('class="hint"'), h.index('class="pickrow"'))

    def test_notes_and_picks_share_a_row(self):
        p = Page('T', assets=self.dir)
        p.item('A', 'A')
        p.picks()
        self.assertIn('<div class="below"><div class="notes">', p.render())

    def test_columns_count_top_level_tracks(self):
        p = Page('T', assets=self.dir)
        self.assertEqual(len(p.columns('minmax(0, 1fr) 360px').cells), 2)
        self.assertEqual(len(p.columns('1fr repeat(2, 1fr) 2fr').cells), 3)

    def test_player_runs_after_page_js(self):
        p = Page('T', assets=self.dir)
        p.player('pl', length=3, draw='t => window.draw(t)')
        p.js('window.draw = t => t;')
        h = p.render()
        self.assertLess(h.index('window.draw = t'), h.index("Mock.player('#pl'"))

    def test_web_app_pieces_load_with_surfaces_and_store(self):
        self.assertNotIn('@@WEBAPP_JS@@', self.page().render())  # a page without them never loads them
        p = Page('App', app_css=False)
        host, phone = p.surfaces(('host', 'desktop', 'HOST APP'), ('phone', 'phone', 'PHONE'))
        host.view('host', cls='kfill')
        p.store({'note': '</script><b>'})
        p.steps('step', [(1, 'One'), (2, 'Two')])
        p.picks()
        h = p.render()
        for x in ('@@WEBAPP_CSS@@', '@@WEBAPP_JS@@', 'data-surface="host"', 'data-size="1440x900"', 'data-size="390x844"',
                  'kphonesurf', 'data-view="host"', 'data-steps="step"', 'data-step="2"', '--sw:390'):
            self.assertIn(x, h)
        self.assertEqual(h.count('kphonesurf'), 1)
        # The store's JSON cannot close its script early, and the kit's own script comes before the web app's.
        self.assertIn('\\u003c/script>\\u003cb>', h)
        self.assertLess(h.index('@@KIT_JS@@'), h.index('@@WEBAPP_JS@@'))
        self.assertEqual(h.count('<script type="application/json" id="mock-store">'), 1)
        text, _ = p.bundle(self.dir / 'h')
        self.assertIn('@@WEBAPP_JS@@', text)  # the board fills it, like the kit's other parts
        self.assertNotIn('@@WEBAPP_JS@@', hosted.frame(text))

    def test_surface_size_is_a_preset_or_wxh(self):
        p = Page('App')
        row = p.surfaces()
        self.assertIn('1920x1080', row.surface('tv', 'tv').render())
        self.assertIn('kphonesurf', row.surface('pad', '600x900').render())
        self.assertNotIn('kphonesurf', row.surface('wide', '600x900', phone=False).render())
        with self.assertRaises(SystemExit):
            row.surface('bad', 'huge')

    def test_standalone_source_has_the_kit_and_copy(self):
        h = self.page().render()
        for x in ('<meta charset="utf-8">', '@@KIT_CSS@@', '@@KIT_JS@@', '@@APP_CSS@@', 'data-copy'):
            self.assertIn(x, h)

    def test_bundle_keeps_kit_markers_and_uploads_pictures(self):
        out = self.dir / 'hosted'
        text, files = self.page().bundle(out)
        self.assertIn('@@KIT_CSS@@', text)
        self.assertIn('@@KIT_JS@@', text)
        self.assertNotIn('<meta charset', text)
        self.assertNotIn('data:image', text)
        self.assertEqual(len(files), 2)  # the backdrop as it is, the pitch art at w=680: one file each
        for name in files:
            self.assertRegex(name, r'^shot-[0-9a-f]{8}\.(png|jpg)$')
            self.assertIn(f'files/{name}', text)
            self.assertTrue((out / 'files' / name).is_file())
        meta = json.loads((out / 'page.json').read_text())
        self.assertEqual(meta['round'], 2)
        self.assertEqual([i['label'] for i in meta['items']], ['E1', 'E2', 'D1', 'ALL'])
        self.assertNotRegex(text.lower(), r'<(!doctype|html|head|body)[\s>/]')  # the board refuses a whole document

    def test_sound_clips_inline_standalone_and_upload_hosted(self):
        # report #370: a sound round's clips went inline as base64 against the board's 2 MB page cap
        (self.dir / 'boom.m4a').write_bytes(b'\0\0\0\x20ftypM4A ' + b'\1' * 300)
        p = Page('Sounds', round=1, assets=self.dir)
        p.sounds({'boom': 'boom.m4a'})
        p.item('E1', 'Boom')
        src = self.dir / 'page.html'
        p.save(src)
        import build
        built = build.build(src, self.dir)
        clips = json.loads(built.split('id="mock-sounds">', 1)[1].split('</script>', 1)[0])
        self.assertTrue(clips['boom'].startswith('data:audio/mp4;base64,'))
        text, files = p.bundle()
        name, = files
        self.assertRegex(name, r'^boom-[0-9a-f]{8}\.m4a$')
        self.assertEqual(files[name], (self.dir / 'boom.m4a').read_bytes())
        self.assertIn(f'"boom": "files/{name}"', text)
        self.assertNotIn('data:audio', text)
        self.assertEqual(pagekit.CTYPE['m4a'], 'audio/mp4')
        with self.assertRaises(SystemExit):
            Page('x', round=1).sounds({'x': 'x.flac'})

    def test_videos_inline_standalone_and_upload_hosted(self):
        # report #458: the sound mixer's preview needs a full-frame-rate video, not a 5 fps strip of stills
        (self.dir / 'lap.mp4').write_bytes(b'\0\0\0\x20ftypisom' + b'\1' * 300)
        p = Page('Video', round=1, assets=self.dir)
        p.videos({'lap': 'lap.mp4'})
        p.item('E1', 'Lap')
        src = self.dir / 'page.html'
        p.save(src)
        import build
        built = build.build(src, self.dir)
        vids = json.loads(built.split('id="mock-videos">', 1)[1].split('</script>', 1)[0])
        self.assertTrue(vids['lap'].startswith('data:video/mp4;base64,'))
        text, files = p.bundle()
        name, = files
        self.assertRegex(name, r'^lap-[0-9a-f]{8}\.mp4$')
        self.assertIn(f'"lap": "files/{name}"', text)
        self.assertNotIn('data:video', text)
        self.assertEqual(pagekit.CTYPE['webm'], 'video/webm')
        with self.assertRaises(SystemExit):
            Page('x', round=1).videos({'x': 'x.mov'})
        (self.dir / 'big.webm').write_bytes(b'\x1a\x45\xdf\xa3' + b'\0' * pagekit.FILE_MAX)
        big = Page('Big', round=1, assets=self.dir)
        big.videos({'big': 'big.webm'})
        big.item('E1', 'Big')
        with self.assertRaises(SystemExit):
            big.bundle()

    def test_mixer_bakes_peaks_shares_sounds_and_ships_its_part(self):
        (self.dir / 'a.mp3').write_bytes(b'ID3' + b'\1' * 300)
        (self.dir / 'b.wav').write_bytes(b'RIFF' + b'\1' * 300)
        (self.dir / 'start.json').write_text(json.dumps({'xfade': 0.5, 'tracks': {}}))
        ev = {'name': 'CRUISE', 'lead': 0, 'start': 1, 'end': 4, 'after': 5, 'hold': True, 'why': {'start': 'it starts'}}
        groups = [{'id': 'G1', 'name': 'BED', 'event': ev, 'tracks': [
            {'id': 'A', 'clip': 'a.mp3', 'name': 'Drone', 'at': 1, 'len': 6, 'vol': 50, 'lock': 'end'},
            {'id': 'B', 'clip': 'b.wav', 'name': 'Hit', 'at': 2}]}]
        old = pagekit.clip_peaks
        pagekit.clip_peaks = lambda path: (2.0, [0, 50, 99])  # no ffmpeg needed here
        try:
            p = Page('Mix', round=1, assets=self.dir, app_css=False)
            p.sounds({'ping': 'b.wav'})
            box = p.mixer(groups, start='start.json')
            self.assertEqual(box.attrs['data_part'], 'mix')
            second = p.mixer([dict(groups[0], tracks=[dict(groups[0]['tracks'][1], id='C')])], id='other')
            self.assertEqual(second.attrs['data_part'], 'mix:other')
            h = p.render()
            with self.assertRaises(SystemExit):
                p.mixer([dict(groups[0], tracks=groups[0]['tracks'] * 2)])
            with self.assertRaises(SystemExit):
                p.mixer([dict(groups[0], event=dict(ev, end=0.5))])
        finally:
            pagekit.clip_peaks = old
        self.assertIn('@@MIXER_CSS@@', h)
        self.assertIn('@@MIXER_JS@@', h)
        self.assertEqual(h.count('id="mock-sounds"'), 1)  # the page's clips and the mixer's in one table
        sounds = json.loads(h.split('id="mock-sounds">', 1)[1].split('</script>', 1)[0])
        self.assertEqual(set(sounds), {'ping', 'a.mp3', 'b.wav'})
        data = json.loads(h.split('id="mix-data">', 1)[1].split('</script>', 1)[0])
        a, b = data['groups'][0]['tracks']
        self.assertEqual((a['clip'], a['len'], a['lock'], a['peaks']), ('a.mp3', 6, 'end', [0, 50, 99]))
        self.assertEqual((b['len'], b['vol'], b['dur']), (2.0, 100, 2.0))  # a track plays its clip once by default
        self.assertEqual(data['start']['xfade'], 0.5)
        self.assertTrue(data['groups'][0]['event']['hold'])
        doc = hosted.frame(p.bundle()[0])
        self.assertNotIn('@@MIXER_', doc)
        self.assertIn("Mock.hostPart(part", doc)

    def test_mixer_video_goes_through_videos_with_its_thumbnails(self):
        (self.dir / 'a.mp3').write_bytes(b'ID3' + b'\1' * 300)
        (self.dir / 'v.mp4').write_bytes(b'\0' * 300)
        (self.dir / 'strip.jpg').write_bytes(b'\xff\xd8' + b'\1' * 300)
        ev = {'name': 'CRUISE', 'lead': 0, 'start': 1, 'end': 4, 'after': 5}
        groups = [{'id': 'G1', 'name': 'BED', 'event': ev, 'tracks': [{'id': 'A', 'clip': 'a.mp3', 'name': 'Drone', 'at': 1}]}]
        stubs = {'clip_peaks': lambda path: (2.0, [0, 99]),
                 'video_info': lambda path: {'len': 40.7, 'fps': 30, 'w': 1280, 'h': 720},
                 'video_thumbs': lambda path, length: (self.dir / 'strip.jpg', 82, 0.5)}
        old = {k: getattr(pagekit, k) for k in stubs}
        for k, f in stubs.items():
            setattr(pagekit, k, f)  # no ffmpeg needed here
        try:
            p = Page('Mix', round=1, assets=self.dir, app_css=False)
            p.videos({'other': 'v.mp4'})
            p.mixer(groups, video={'clip': 'v.mp4', 'name': 'Fast travel'})
            h = p.render()
        finally:
            for k, f in old.items():
                setattr(pagekit, k, f)
        self.assertEqual(h.count('id="mock-videos"'), 1)  # the page's videos and the mixer's in one table
        vids = json.loads(h.split('id="mock-videos">', 1)[1].split('</script>', 1)[0])
        self.assertEqual(set(vids), {'other', 'mix-video'})
        v = json.loads(h.split('id="mix-data">', 1)[1].split('</script>', 1)[0])['video']
        self.assertEqual((v['video'], v['name'], v['len'], v['fps'], v['n'], v['step']), ('mix-video', 'Fast travel', 40.7, 30, 82, 0.5))
        self.assertTrue(v['thumbs'].startswith('@@IMG:') and 'strip.jpg' in v['thumbs'])

    def test_video_thumbs_cuts_a_strip_from_a_real_video(self):
        path = Path(__file__).resolve().parent / 'examples/mixer/video/fast-travel.mp4'
        try:
            info = pagekit.video_info(path)
            strip, n, step = pagekit.video_thumbs(path, info['len'])
        except SystemExit as e:
            self.skipTest(str(e))  # no ffmpeg on this machine
        self.assertEqual((info['fps'], info['w'], info['h'], n, step), (30, 1280, 720, 82, 0.5))
        from PIL import Image
        with Image.open(strip) as im:
            self.assertEqual(im.width, pagekit.THUMB_W)
            self.assertEqual(im.height, n * 72)

    def test_clip_peaks_reads_a_real_clip(self):
        clip = Path(__file__).resolve().parent / 'examples/mixer/clips/co5.mp3'
        try:
            d, pk = pagekit.clip_peaks(clip)
        except SystemExit as e:
            self.skipTest(str(e))  # no ffmpeg on this machine
        self.assertGreater(d, 0.5)
        self.assertEqual(max(pk), 99)
        self.assertAlmostEqual(len(pk), d * pagekit.PEAK_RATE, delta=2)

    def test_frame_fills_the_kit_and_marks_it_hosted(self):
        text, _ = self.page().bundle()
        doc = hosted.frame(text, base='/p/c/s/r2/')
        self.assertIn('<meta name="mock-host" content="board">', doc)
        self.assertIn('<base href="/p/c/s/r2/">', doc)
        self.assertNotIn('@@KIT_', doc)
        self.assertIn('window.Mock', doc)
        self.assertLess(doc.index('--k-page'), doc.index('max-width'))  # the kit's CSS before the page's

    def ideas(self, n=4):
        p = Page('Thrusters', round=1, assets=self.dir, phase='ideas')
        p.group('Q1', 'How does the flame show speed?')
        for i in range(n):
            p.idea(f'I{i + 1}', f'Idea {i + 1}', 'One line.', draw=f'd{i}')
        return p

    def test_ideas_sit_in_groups_on_the_real_screen(self):
        p = Page('Readout', round=1, assets=self.dir, phase='ideas')
        with self.assertRaises(SystemExit) as e:
            p.idea('A1', 'Corner', 'x', draw='a')
        self.assertIn('p.group(', str(e.exception))
        p.group('Q1', 'Where does the speed sit?', why='Read it mid-burn.', screen='shot.png', view='0,560,720,340')
        p.today('A small panel.', draw='t', ui='<div class="panel">SPEED</div>')
        for i in range(3):
            p.idea(f'A{i + 1}', f'Idea {i + 1}', 'x', draw=f'a{i}', ui='<div class="panel">SPEED</div>')
        with self.assertRaises(SystemExit):
            p.today('again', draw='t')
        p.group('Q2', 'How does the flame show speed?', cols=3)
        with self.assertRaises(SystemExit):
            p.group('Q2', 'twice')
        p.idea('B1', 'Stretch', 'x', draw='b')
        h = p.render()
        self.assertEqual(h.count('class="kidea"'), 4)
        self.assertEqual(h.count('class="kitoday"'), 1)
        self.assertIn('class="kiqs"', h)  # two questions: links to each
        self.assertIn('href="#kq-Q2"', h)
        self.assertIn('data-size="720x340"', h)  # the view at 1:1
        self.assertIn('data-field="1440x900"', h)  # drawn over the whole screen
        self.assertIn('left:0px;top:-560px', h)
        self.assertIn('@@IMG:shot.png@@', h)
        self.assertIn('--cols:3', h)
        self.assertLess(h.index('Where does the speed sit?'), h.index('How does the flame'))
        # today is no option; a question is an item for its note on the whole thing
        self.assertEqual([lab for lab, _ in p.items()], ['Q1', 'A1', 'A2', 'A3', 'Q2', 'B1', 'ALL'])
        with self.assertRaises(SystemExit) as e:
            p.idea('Q1', 'Clash', 'x', draw='c')
        self.assertIn('already has that label', str(e.exception))
        p.group('Q3', 'Nothing here yet')
        with self.assertRaises(SystemExit) as e:
            p.render()
        self.assertIn('Q3 has no ideas', str(e.exception))

    def test_ideas_page_draws_its_cards_and_says_its_phase(self):
        h = self.ideas().render()
        self.assertIn('<meta name="mock-phase" content="ideas">', h)
        self.assertEqual(h.count('class="kidea"'), 4)
        self.assertIn('data-draw="d3"', h)
        self.assertIn('IDEAS', h)
        for v in ('yes', 'no'):
            self.assertIn(f'data-v="{v}"', h)
        self.assertNotIn('data-v="maybe"', h)
        self.assertIn('data-asks="clarify"', h)

    def test_a_question_shows_one_idea_at_a_time_under_its_switches(self):
        # r913: a question's ideas are variations of one thing: a row above one big view switches between them, and
        # each one's switch turns it on; the question takes a note on the whole thing.
        p = Page('Readout', round=1, assets=self.dir, phase='ideas')
        p.group('Q1', 'Where does the speed sit?')
        p.today('A small panel.', draw='t')
        for i in range(4):
            p.idea(f'A{i + 1}', f'Idea {i + 1}', 'x', draw=f'a{i}')
        h = p.render()
        row = h[h.index('class="kiswitch"'):h.index('class="kigrid"')]
        self.assertLess(row.index('data-show="today"'), row.index('data-show="A1"'))  # TODAY first
        self.assertEqual(row.count('class="kion"'), 4)
        self.assertIn('data-on="a3"', row)  # an idea's switch sets its pick
        self.assertIn('kion kikeep', row)  # Keep today: none of these
        self.assertIn('data-show="A2" class="kidea"', h)
        self.assertIn('data-item="Q1" data-name="Where does the speed sit?" data-asks=""', h)
        self.assertIn('<div hidden class="pickrow"><div data-pick="a1" data-verdict', h)
        self.assertIn('class="kbtn kilayout"', h)  # SIDE BY SIDE
        self.assertNotIn('mock-phase', self.page().render())  # a page with no phase is as it was

    def test_ideas_page_refuses_captures_films_renders_and_too_few_ideas(self):
        (self.dir / 'clip.mp4').write_bytes(b'not a real video')
        refused = [lambda p: p.stage('500x280').bg('shot.png'), lambda p: p.stage('500x280').hud('shot.png'),
                   lambda p: p.compare('shot.png', 'shot.png'), lambda p: p.stills([('shot.png', 'A', 'a')]),
                   lambda p: p.flip('shot.png', 4, 10), lambda p: p.videos({'v': 'clip.mp4'}),
                   lambda p: p.inset('shot.png'), lambda p: p.mixer([], video='clip.mp4')]
        for i, call in enumerate(refused):
            with self.assertRaises(SystemExit, msg=i) as e:
                call(self.ideas())
            self.assertIn('an Ideas page shows quick animations drawn in code', str(e.exception))
        p = self.ideas()
        p.inset(at=(10, 10), live=True)  # a close-up of its own drawing is no capture
        p.render()
        with self.assertRaises(SystemExit) as e:
            self.ideas(3).render()
        self.assertIn('at least 4 ideas', str(e.exception))
        with self.assertRaises(SystemExit):
            Page('X', phase='sketch')
        with self.assertRaises(SystemExit):
            Page('X').idea('I1', 'A', 'b', draw='d')

    def test_polish_page_keeps_what_ideas_kept(self):
        p = Page('Thrusters', round=1, assets=self.dir, phase='polish')
        p.stage('500x280').bg('shot.png')  # the real game's renders are what a Polish page is for
        with self.assertRaises(SystemExit) as e:
            p.render()
        self.assertIn('kept(', str(e.exception))
        p.item('I1', 'FLAME', ['Long.'], verdict=True)
        p.kept([('I1', 'Flame'), ('I2', 'Stream')], dropped=[('I5', 'Ring')], notes='never past two lengths', rounds=2)
        h = p.render()
        self.assertIn('<meta name="mock-phase" content="polish">', h)
        self.assertIn('KEPT FROM IDEAS · 2 ROUNDS', h)
        self.assertIn('<s>I5 Ring</s> dropped', h)
        self.assertIn('Your notes: never past two lengths', h)
        self.assertIn('data-back="ideas"', h)
        self.assertLess(h.index('POLISH'), h.index('KEPT FROM IDEAS'))
        self.assertLess(h.index('KEPT FROM IDEAS'), h.index('class="stagebox"'))  # pinned under the bar, wherever called
        self.assertEqual(sorted(lab for lab, _ in p.items()), ['ALL', 'I1'])  # the kept list is no item to pick on again

    def test_phase_in_meta_and_page_json(self):
        out = self.dir / 'hosted'
        p = self.ideas()
        text, _ = p.bundle(out)
        self.assertIn('<meta name="mock-phase" content="ideas">', text)
        self.assertEqual(json.loads((out / 'page.json').read_text())['phase'], 'ideas')
        self.assertEqual(p.meta()['phase'], 'ideas')
        self.assertNotIn('phase', self.page().meta())  # absent means today's behaviour

    def questions(self):
        p = Page('Thruster Look', round=3, assets=self.dir, app_css=False)
        p.question('Q1', 'Where is the readout?', 'finalized', answers=[('A1', 'Corner'), ('A2', 'Strip')], picked=['A2'],
                   art='shot.png', choices=[('len', 'LENGTH', [('1', 'short'), ('2', 'long')], '2')])
        p.question('Q2', 'Does the flame read?', 'polishing', answers=[('B1', 'Stretch'), ('B2', 'Stream')],
                   choices=[('core', 'CORE', [('white', 'white'), ('blue', 'blue')])])
        p.preview('shot.png', answer='B1')
        p.preview('shot.png', answer='B2', when={'core': 'blue'})
        p.question('Q3', 'How does a turn show?', 'ideation', why='At a glance.')
        p.today('Straight back.', draw='t')
        for k in ('C1', 'C2', 'C3'):
            p.idea(k, f'Idea {k}', 'One line.', draw='d')
        p.question('Q4', 'Does it light the hull?', 'closed', why='The lighting build covers it.')
        return p

    def test_questions_page_draws_each_state_in_order(self):
        h = self.questions().render()
        self.assertNotIn('mock-phase', h)
        self.assertIn('ROUND 3 · 2 QUESTIONS OPEN · 1 FINALIZED', h)
        order = [h.index(s) for s in ('class="kqchips"', 'id="kq-Q1"', 'id="kq-Q2"', 'id="kq-Q3"', 'id="kq-Q4"', 'class="kqadd"', 'data-general')]
        self.assertEqual(order, sorted(order))
        self.assertIn('Strip · length long', h)  # a finalized line: the answer with its finer picks, and Reopen
        self.assertEqual(h.count('data-qact="reopen"'), 2)
        self.assertIn('Closed: The lighting build covers it.', h)
        self.assertIn('data-qwhen="answer=B2 core=blue"', h)
        self.assertIn('data-qc="core"', h)
        self.assertIn('aria-pressed="false" class="kishow"><span class="ktag">TODAY</span>What it does now</button></div>', h)  # shown, never picked
        self.assertNotIn('kikeep', h)
        self.assertIn('data-qpick="C1"', h)
        self.assertIn('3 quick options', h)

    def test_polishing_preview_of_real_ui_needs_no_view(self):
        # report #840: the previews box sat under q['view'], so a ui preview without view= split an El as its crop
        p = Page('X', round=1, assets=self.dir, app_css=False)
        p.question('Q1', 'T', 'polishing', answers=[('A1', 'a')])
        p.preview(ui='<div class="hud">HUD</div>', draw='d', screen='shot.png', size='400x200')
        h = p.render()
        self.assertIn('data-size="400x200"', h)
        self.assertIn('class="kqprevs"', h)

    def test_questions_in_meta_and_page_json(self):
        out = self.dir / 'hosted'
        p = self.questions()
        p.bundle(out)
        qs = json.loads((out / 'page.json').read_text())['questions']
        self.assertEqual([(q['id'], q['state']) for q in qs], [('Q1', 'finalized'), ('Q2', 'polishing'), ('Q3', 'ideation'), ('Q4', 'closed')])
        self.assertEqual(qs[0]['picked'], ['A2'])
        self.assertEqual(qs[0]['choices'], [{'id': 'len', 'title': 'LENGTH', 'options': [{'id': '1', 'name': 'short'}, {'id': '2', 'name': 'long'}], 'picked': '2'}])
        self.assertEqual(qs[1]['picked'], ['B1', 'B2'])  # a polishing question's picked is what it was narrowed to
        self.assertEqual(qs[2]['answers'], [{'id': k, 'name': f'Idea {k}'} for k in ('C1', 'C2', 'C3')])
        self.assertEqual(qs[2]['picked'], [])
        self.assertEqual([lab for lab, _ in p.items()], ['Q2', 'Q3', 'C1', 'C2', 'C3', 'ALL'])  # open questions take notes
        self.assertNotIn('questions', self.page().meta())

    def test_question_holds_the_kits_own_pickers(self):
        # r1105: an ideation question's options as a row beside one live stage, its finer rows and toggle in YOUR
        # ANSWER, LOOKING AT under the stage; a polishing one's slider and parts beside the preview; a tool inside
        p = Page('X', round=1, assets=self.dir, app_css=False)
        q1 = p.question('Q1', 'T', 'ideation', shown='a live stage, because the choices change each other')
        q1.row('answer', 'HOW HARD', [('R1', 'Solid'), ('R2', 'Breaker'), ('R3', 'Ball')], today='Shoves only.')
        q1.row('part', 'PART-FILLED', [('Z1', 'Half'), ('Z2', 'Small count more')], today='Z1')
        q1.toggle('plow', 'A KILL', 'Punch through')
        q1.view('ship', 'YOUR SHIP', [('T0', 'Bruiser'), ('T2', 'Breaker')], picked='T2')
        with p.into(q1):
            p.stage('400x200').word('hit', at=(10, 10), when='Q1.answer=R2 Q1.ship=T2')
        self.record()
        q2 = p.question('Q2', 'U', 'polishing', answers=[('B1', 'b')], parts=[('K1', 'Core', 'hot'), ('K2', 'Fringe', 'frays')])
        q2.range('gap', 'GAP', 0, 1, 0.05, 'u', 0.45, value=0.3)
        p.preview('shot.png', answer='B1')
        h = p.render()
        live = h[h.index('class="kqlive kqlive-ans"'):]
        self.assertLess(live.index('class="kqstg"'), live.index('class="kqans"'))
        self.assertLess(live.index('data-when="Q1.answer=R2 Q1.ship=T2"'), live.index('class="kqans"'))  # the stage left
        self.assertLess(live.index('class="kqans"'), live.index('class="kqlook"'))
        self.assertLess(h.index('data-qc="answer"'), h.index('data-qc="part"'))  # the options row first
        self.assertIn('data-qo="today"', h)
        self.assertNotIn('class="kiswitch"', h[h.index('id="kq-Q1"'):h.index('id="kq-Q2"')])  # no tiles
        self.assertIn('<b>SHOWN AS</b>', h)
        self.assertIn('data-qtog="plow"', h)
        self.assertIn('data-qv="ship"', h)
        self.assertIn('data-qr="gap"', h)
        self.assertIn('data-qverd="K2"', h)
        qs = {q['id']: q for q in p.questions()}
        self.assertEqual(qs['Q1']['answers'], [{'id': 'R1', 'name': 'Solid'}, {'id': 'R2', 'name': 'Breaker'}, {'id': 'R3', 'name': 'Ball'}])
        self.assertEqual(qs['Q1']['choices'], [
            {'id': 'part', 'title': 'PART-FILLED', 'options': [{'id': 'Z1', 'name': 'Half'}, {'id': 'Z2', 'name': 'Small count more'}], 'picked': 'Z1'},
            {'id': 'plow', 'title': 'A KILL', 'kind': 'toggle', 'options': [{'id': 'on', 'name': 'Punch through'}, {'id': 'off', 'name': 'off'}], 'picked': 'off'}])
        self.assertEqual(qs['Q1']['views'], [{'key': 'ship', 'label': 'YOUR SHIP', 'options': [{'id': 'T0', 'name': 'Bruiser'}, {'id': 'T2', 'name': 'Breaker'}], 'picked': 'T2'}])
        self.assertEqual(qs['Q1']['shown'], 'a live stage, because the choices change each other')
        self.assertEqual(qs['Q2']['choices'], [{'id': 'gap', 'title': 'GAP', 'kind': 'range', 'min': 0, 'max': 1, 'step': 0.05, 'unit': 'u', 'today': 0.45, 'picked': 0.3}])
        self.assertEqual(qs['Q2']['parts'], [{'id': 'K1', 'name': 'Core', 'one': 'hot'}, {'id': 'K2', 'name': 'Fringe', 'one': 'frays'}])
        self.assertNotIn('views', qs['Q2'])

    def test_question_tool_takes_a_cost_chart_inside(self):
        p = Page('X', round=1, assets=self.dir, app_css=False)
        p.lede('first')
        q = p.question('Q1', 'T', 'polishing', answers=[('D1', 'd')], shown='the cost chart, because it is prices')
        q.tool(p.costs({'title': 't', 'rows': []}, id='c1', src='c1-data'))
        h = p.render()
        self.assertEqual(h.count('class="costchart"'), 1)
        block = h[h.index('id="kq-Q1"'):]
        self.assertIn('data-qpart="costs:c1" class="kqtool"', block)
        self.assertLess(block.index('class="kqtool"'), block.index('class="costchart"'))
        self.assertIn('class="kqside kqside-one" hidden', block)  # no preview: the tool is the answer
        q1 = p.questions()[0]  # the board takes a polishing question with no previews only when it names its tools
        self.assertEqual((q1['tools'], q1['previews']), (['costs:c1'], []))
        self.assertNotIn('tools', Page('Y', round=1, app_css=False).question('Q1', 'T', 'ideation').page.questions()[0])

    def test_question_tool_takes_the_size_lineup_inside(self):
        (self.dir / 'sprites.json').write_text(json.dumps({'items': [{'id': 'D1', 'name': 'Dart', 'use': 'scout'}]}))
        p = Page('X', round=1, assets=self.dir, app_css=False)
        p.lede('first')
        q = p.question('Q1', 'T', 'polishing', answers=[('B1', 'b')], shown='the size lineup, because it is sizes')
        q.tool(p.sizes('words'))
        h = p.render()
        block = h[h.index('id="kq-Q1"'):]
        self.assertIn('data-qpart="sizes" class="kqtool"', block)
        self.assertIn('class="szq"', block)
        self.assertIn('class="szpicks sfloat"', block)
        self.assertIn('id="sizes"', block)
        self.assertIn('class="lede"', h)  # the page keeps its body
        self.assertNotIn('class="picks sfloat"', h)
        self.assertIn('@@SIZES_JS@@', h)
        self.assertEqual(p.items(), [('Q1', 'T'), ('ALL', 'General notes')])  # the sprites are not page items in a question
        with self.assertRaises(SystemExit) as e:
            p.sizes('again')
        self.assertIn('one size lineup', str(e.exception))

    def test_question_pickers_refuse_what_the_card_would(self):
        def q(state='ideation'):
            p = Page('X', round=1, assets=self.dir, app_css=False)
            return p, p.question('Q1', 'T', state, **({'answers': [('B1', 'b')]} if state == 'polishing' else {}))
        cases = [
            (lambda: q()[1].row('a b', 'X', [('1', 'one')]), 'a key is up to 12'),
            (lambda: (lambda b: (b.row('k', 'X', [('1', 'a')]), b.toggle('k', 'Y', 'w')))(q()[1]), 'used twice'),
            (lambda: q('polishing')[1].row('answer', 'X', [('1', 'a')]), 'its answers are question(answers=...)'),
            (lambda: (lambda b: (b.row('answer', 'X', [('R1', 'a')]), b.row('answer', 'X', [('R2', 'a')])))(q()[1]), 'once'),
            (lambda: q()[1].range('g', 'G', 0, 1, 0.1, 'u', 2), 'lie between'),
            (lambda: q()[1].view('v', 'V', [('a', 'A')], picked='b'), 'picked one of their ids'),
            (lambda: q()[1].tool(None), 'p.mixer(), p.costs() or p.sizes()'),
            (lambda: Page('X', round=1).question('Q1', 'T', 'closed', why='w').row('k', 'K', [('1', 'a')]), 'goes in an open question'),
            (lambda: Page('X', round=1).question('Q1', 'T', 'ideation', parts=[('K1', 'a', 'b')]), "a polishing answer's"),
            (lambda: Page('X', round=1).question('Q1', 'T', 'ideation', shown='x' * 241), 'up to 240'),
        ]
        for fn, words in cases:
            with self.assertRaises(SystemExit, msg=words) as e:
                fn()
            self.assertIn(words, str(e.exception))

    def record(self, name='shot.png', kind='game-render', sha=None):
        data = (self.dir / name).read_bytes()
        (self.dir / f'{name}.real.json').write_text(json.dumps({'kind': kind, 'sha256': sha or __import__('hashlib').sha256(data).hexdigest(),
                                                                'by': 'mj-1', 't': 5}))

    def test_did_line_new_chip_and_stamp(self):
        # r1043: the thread's move says itself under the title with Not what I meant, NEW marks a change, and a
        # polishing preview's stamp comes from its capture record, kind only
        self.record()
        Image.new('RGB', (64, 40), (0, 0, 0)).save(self.dir / 'bare.png')
        p = Page('X', round=2, assets=self.dir, app_css=False)
        p.question('Q1', 'T', 'polishing', answers=[('A1', 'a')], did=('MOVED TO POLISHING', 'You answered A1.'), new=True)
        p.preview('shot.png', answer='A1')
        p.preview('bare.png', answer='A1')
        h = p.render()
        self.assertIn('<b>MOVED TO POLISHING</b><span class="w">You answered A1.</span>', h)
        self.assertIn('data-qback="ideation"', h)
        self.assertEqual(h.count('<i class="qnew">NEW</i>'), 2)  # the header and the chips up top
        self.assertEqual(h.count('class="kqstamp"'), 1)
        self.assertIn('✓ GAME RENDER', h)
        self.assertNotIn('REAL GAME RENDER', h)
        out = self.dir / 'hosted'
        p.bundle(out)
        q = json.loads((out / 'page.json').read_text())['questions'][0]
        self.assertEqual(q['did'], {'head': 'MOVED TO POLISHING', 'why': 'You answered A1.'})
        self.assertTrue(q['new'])
        stamped, bare = q['previews']
        self.assertEqual((stamped['src'], stamped['kind'], stamped['by'], stamped['t']), ('shot.png', 'game-render', 'mj-1', 5))
        self.assertEqual(stamped['sha256'], __import__('hashlib').sha256((self.dir / 'shot.png').read_bytes()).hexdigest())
        self.assertTrue((out / 'files' / stamped['file']).is_file())
        self.assertIsNone(bare['kind'])

    def test_polishing_preview_can_be_a_game_film(self):
        # report #848: macq.py fetch records every fetched film, but a preview shot was always an <img>
        (self.dir / 'run.mp4').write_bytes(b'\x00\x00\x00\x18ftypmp42 stand-in film')
        self.record('run.mp4', kind='game-film')
        p = Page('X', round=1, assets=self.dir, app_css=False)
        p.question('Q1', 'T', 'polishing', answers=[('A1', 'a')])
        p.preview('run.mp4', answer='A1')
        h = p.render()
        self.assertIn('<video src="@@VID:run.mp4@@" autoplay loop muted playsinline', h)
        self.assertIn('data-qkind="game-film"', h)
        self.assertIn('✓ GAME FILM', h)
        out = self.dir / 'hosted'
        text, _ = p.bundle(out)
        film = json.loads((out / 'page.json').read_text())['questions'][0]['previews'][0]
        self.assertEqual((film['src'], film['kind']), ('run.mp4', 'game-film'))
        self.assertTrue(film['file'].endswith('.mp4') and (out / 'files' / film['file']).is_file())
        self.assertIn(f'src="files/{film["file"]}"', text)

    def test_previews_refuse_cap_and_a_record_of_another_picture(self):
        p = Page('X', round=1, assets=self.dir, app_css=False)
        p.question('Q1', 'T', 'polishing', answers=[('A1', 'a')])
        with self.assertRaises(SystemExit) as e:
            p.preview('shot.png', cap='REAL GAME RENDER')
        self.assertIn('capture record', str(e.exception))
        self.record(sha='0' * 64)
        with self.assertRaises(SystemExit) as e:
            p.preview('shot.png')
        self.assertIn('records another picture', str(e.exception))
        self.record(kind='typed')
        with self.assertRaises(SystemExit):
            p.preview('shot.png')

    def test_preview_tools_live_ui_and_their_records(self):
        # r1105 D1 and E1: AGAINST TODAY, CLOSE-UPS and MORE ANGLES as tabs over the preview, a live UI over a stamped
        # capture; every picture in them carries its record, and the upload names each as a preview record's shape
        for n in ('today.png', 'side.png', 'hud.png'):
            Image.new('RGB', (64, 40), (len(n), 0, 0)).save(self.dir / n)
        for n in ('shot.png', 'today.png', 'side.png', 'hud.png'):
            self.record(n)
        p = Page('X', round=1, assets=self.dir, app_css=False)
        p.question('Q1', 'T', 'polishing', answers=[('A1', 'a')])
        p.preview('shot.png', answer='A1', before='today.png', insets=[((30, 20), 3, 'the hull')], extra=[('side.png', 'side on')])
        q2 = p.question('Q2', 'U', 'polishing', answers=[('B1', 'b')])
        q2.row('corner', 'CORNER', [('tl', 'top left'), ('tr', 'top right')])
        p.preview('hud.png', answer='B1', live=el('div', 'SPEED', data_when='Q2.corner=tl'))
        h = p.render()
        for tab in ('THIS ROUND', 'AGAINST TODAY', 'CLOSE-UPS', 'MORE ANGLES'):
            self.assertIn(f'>{tab}</button>', h)
        self.assertIn('data-before="TODAY" data-after="THIS ROUND" class="compare"', h)
        self.assertIn('the hull at 3 ×', h)
        self.assertIn('<b class="kqlive1">LIVE</b><b>OVER A GAME RENDER</b>', h)
        self.assertIn('data-when="Q2.corner=tl"', h)
        out = self.dir / 'hosted'
        p.bundle(out)
        tooled, live = (q['previews'][0] for q in json.loads((out / 'page.json').read_text())['questions'])
        self.assertEqual(tooled['before']['src'], 'today.png')
        self.assertEqual(tooled['before']['kind'], 'game-render')
        self.assertTrue((out / 'files' / tooled['before']['file']).is_file())
        self.assertEqual(tooled['insets'], [{'at': [30, 20], 'zoom': 3, 'cap': 'the hull'}])
        self.assertEqual([x['src'] for x in tooled['extra']], ['side.png'])
        self.assertTrue((out / 'files' / tooled['extra'][0]['file']).is_file())
        self.assertNotIn('live', tooled)
        self.assertEqual((live['live'], live['src'], live['kind']), (True, 'hud.png', 'game-render'))
        self.assertTrue((out / 'files' / live['file']).is_file())

    def test_preview_tools_and_live_refuse_what_the_gate_would(self):
        Image.new('RGB', (64, 40), (9, 0, 0)).save(self.dir / 'bare.png')
        (self.dir / 'run.mp4').write_bytes(b'\x00\x00\x00\x18ftypmp42 stand-in film')
        self.record('run.mp4', kind='game-film')
        self.record()
        p = Page('X', round=1, assets=self.dir, app_css=False)
        p.question('Q1', 'T', 'polishing', answers=[('A1', 'a')])
        cases = [
            (lambda: p.preview('shot.png', before='bare.png'), 'no capture record'),
            (lambda: p.preview('shot.png', extra=['bare.png']), 'no capture record'),
            (lambda: p.preview('bare.png', live='<i></i>'), 'no capture record'),
            (lambda: p.preview('run.mp4', live='<i></i>'), 'never a film'),
            (lambda: p.preview('run.mp4', before='shot.png'), 'a film has no compare line'),
            (lambda: p.preview('shot.png', live='<i></i>', before='shot.png'), 'no AGAINST TODAY'),
            (lambda: p.preview('shot.png', insets=[((1, 2), 1)]), 'zoom over 1'),
        ]
        for fn, words in cases:
            with self.assertRaises(SystemExit, msg=words) as e:
                fn()
            self.assertIn(words, str(e.exception))

    def test_pitch_card_options_behind_the_chips(self):
        # r1105 F1: an ideation option with nothing to draw is a pitch card, switched and picked by the same chips
        p = Page('X', round=1, app_css=False)
        p.question('Q1', 'T', 'ideation', shown='pitch cards, because a plan has nothing to draw')
        p.today('Draws each flame fresh.', kind='pitch', rows={'Costs': '2 ms'})
        p.idea('P1', 'Bake', 'Drawn once.', kind='pitch', tags=[('RECOMMENDED', 'rec')], rows={'Get': 'fast'})
        p.idea('P2', 'Fewer', 'Halve them.', kind='pitch')
        p.idea('P3', 'Share', 'One per hull.', kind='pitch', art='shot.png')
        h = p.render()
        self.assertEqual(h.count('class="kidea pitch'), 3)
        self.assertIn('class="kitoday pitch noart"', h)
        self.assertIn('<span class="tag rec">RECOMMENDED</span>', h)
        self.assertIn('<dt>Get</dt><dd>fast</dd>', h)
        self.assertIn('data-qpick="P1"', h)
        self.assertNotIn('kidraw', h)
        self.assertEqual([a['id'] for a in p.questions()[0]['answers']], ['P1', 'P2', 'P3'])
        with self.assertRaises(SystemExit) as e:
            p2 = Page('Y', round=1)
            p2.question('Q1', 'T', 'ideation')
            p2.idea('P1', 'a', 'b', kind='pitch', draw='x')
        self.assertIn('never draw=', str(e.exception))
        with self.assertRaises(SystemExit) as e:
            p3 = Page('Z', round=1)
            p3.question('Q1', 'T', 'ideation')
            p3.idea('P1', 'a', 'b')
        self.assertIn('draw= names', str(e.exception))

    def test_a_question_added_after_round_one_says_ask(self):
        # report #885: the board takes a question new after round 1 only with ask: true on it
        p = Page('X', round=2, app_css=False)
        p.question('Q1', 'Old', 'ideation')
        for k in ('A1', 'A2', 'A3'):
            p.idea(k, k, 'one', kind='pitch')
        p.question('Q2', 'New', 'ideation', ask=True)
        for k in ('B1', 'B2', 'B3'):
            p.idea(k, k, 'one', kind='pitch')
        old, new = p.questions()
        self.assertNotIn('ask', old)
        self.assertIs(new['ask'], True)
        with self.assertRaises(SystemExit) as e:
            Page('Y', round=2).question('Q1', 'T', 'polishing', answers=[('A1', 'a')], ask=True)
        self.assertIn('starts in ideation', str(e.exception))

    def test_did_refuses_a_move_the_state_does_not_show(self):
        for state, did, words in (('ideation', ('MOVED TO POLISHING', 'w'), 'leaves it in polishing'),
                                  ('polishing', ('MOVED', 'w'), 'head is one of'),
                                  ('ideation', ('STAYS IN IDEATION', ''), 'one sentence'),
                                  ('closed', ('STAYS IN IDEATION', 'w'), 'leaves it in ideation')):
            p = Page('X', round=1, assets=self.dir, app_css=False)
            with self.assertRaises(SystemExit, msg=words) as e:
                p.question('Q1', 'T', state, why='w', answers=[('A1', 'a')] if state == 'polishing' else (), did=did)
            self.assertIn(words, str(e.exception))

    def test_questions_refuse_what_the_card_would(self):
        def page():
            return Page('X', round=1, assets=self.dir, app_css=False)
        cases = [
            (lambda p: p.question('3', 'T', 'ideation'), 'Q and its number'),
            (lambda p: p.question('Q1', 'T', 'sketch'), 'ideation, polishing'),
            (lambda p: p.question('Q1', 'T', 'closed'), 'why='),
            (lambda p: p.question('Q1', 'T', 'finalized', answers=[('A1', 'a'), ('A2', 'b')]), 'picked='),
            (lambda p: p.question('Q1', 'T', 'polishing', answers=[('A1', 'a'), ('A2', 'b'), ('A3', 'c')]), 'one or two'),
            (lambda p: p.question('Q1', 'T', 'ideation', answers=[('A1', 'a')]), 'nothing is picked yet'),
            (lambda p: (p.question('Q1', 'T', 'closed', why='w'), p.question('Q1', 'U', 'closed', why='w')), 'two questions'),
            (lambda p: (p.question('Q1', 'T', 'closed', why='w'), p.idea('A1', 'a', 'one', draw='d')), 'ideation question'),
            (lambda p: (p.question('Q1', 'T', 'polishing', answers=[('A1', 'a')]), p.preview('shot.png', answer='Z9')), 'not one of its answers'),
            (lambda p: (p.question('Q1', 'T', 'polishing', answers=[('A1', 'a')]), p.render()), 'no preview()'),
            (lambda p: (p.question('Q1', 'T', 'ideation'), p.idea('A1', 'a', 'one', draw='d'), p.render()), 'give it 3'),
            (lambda p: (p.question('Q1', 'T', 'ideation'), [p.idea(f'A{i}', 'a', 'one', draw='d') for i in range(1, 7)], p.render()),
             'with 6 ideas: give it 3 to 5'),
        ]
        for fn, words in cases:
            with self.assertRaises(SystemExit, msg=words) as e:
                fn(page())
            self.assertIn(words, str(e.exception))
        with self.assertRaises(SystemExit):
            Page('X', phase='ideas').question('Q1', 'T', 'closed', why='w')

    def test_lineup_page_parts(self):
        (self.dir / 'sprites.json').write_text(json.dumps({'items': [{'id': 'D1', 'name': 'Dart', 'use': 'scout'}]}))
        p = Page('Sizes', round=1, assets=self.dir, app_css=False)
        p.sizes('words')
        h = p.render()
        self.assertIn('@@SIZES_CSS@@', h)
        self.assertIn('@@SIZES_JS@@', h)
        self.assertIn('id="sdock"', h)
        self.assertEqual(p.items(), [('D1', 'Dart · scout'), ('ALL', 'General notes')])

    def test_publish_gives_the_full_link(self):
        # report #50: the bare relative view ended up on the board's API host, which 404s for the reviewer
        answer = {}

        class H(BaseHTTPRequestHandler):
            def do_PUT(self):
                self.rfile.read(int(self.headers['Content-Length']))
                self.send_response(200)
                self.send_header('Content-Type', 'application/json')
                self.end_headers()
                self.wfile.write(json.dumps(answer).encode())

            def log_message(self, *a):
                pass

        srv = HTTPServer(('127.0.0.1', 0), H)
        t = threading.Thread(target=srv.serve_forever, daemon=True)
        t.start()
        old = {k: os.environ.pop(k, None) for k in ('KANBAN_VIEW', 'KANBAN_URL', 'KANBAN_TOKEN')}
        pub = lambda: self.page().publish('looks', 'pick', card='c', board=f'http://127.0.0.1:{srv.server_port}/api', token='t')
        try:
            answer.update(ok=True, view='/p/c/looks?r=2')
            self.assertNotIn('link', pub(), 'no url and no KANBAN_VIEW: no link on the API host')
            os.environ.update(KANBAN_URL=f'http://127.0.0.1:{srv.server_port}/api', KANBAN_TOKEN='t')
            out, err = io.StringIO(), io.StringIO()
            with contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
                self.page().cli(['--publish', 'looks', '--ask', 'pick', '--card', 'c'])
            self.assertEqual(len(out.getvalue().splitlines()), 1, 'only the JSON answer')
            self.assertIn('KANBAN_VIEW', err.getvalue())
            answer.update(ok=True, view='/p/c/looks?r=2', url='https://board.example:8443/p/c/looks?r=2')
            self.assertEqual(pub()['link'], 'https://board.example:8443/p/c/looks?r=2')
            answer.pop('url')
            os.environ['KANBAN_VIEW'] = 'https://view.example:8443/'
            self.assertEqual(pub()['link'], 'https://view.example:8443/p/c/looks?r=2')
            os.environ.update(KANBAN_URL=f'http://127.0.0.1:{srv.server_port}/api', KANBAN_TOKEN='t')
            out = io.StringIO()
            with contextlib.redirect_stdout(out):
                self.page().cli(['--publish', 'looks', '--ask', 'pick', '--card', 'c'])
        finally:
            for k, v in old.items():
                os.environ.pop(k, None)
                if v is not None:
                    os.environ[k] = v
            srv.shutdown()
            srv.server_close()
            t.join(5)
        lines = out.getvalue().splitlines()
        self.assertEqual(lines[0], 'https://view.example:8443/p/c/looks?r=2')
        self.assertEqual(json.loads(lines[-1])['link'], lines[0])

    def test_publish_needs_board_token_and_card(self):
        for k in ('KANBAN_URL', 'KANBAN_TOKEN', 'KANBAN_CARD'):
            os.environ.pop(k, None)
        with self.assertRaises(SystemExit):
            self.page().publish('looks', 'pick one')

    def test_publish_refuses_a_bad_slug(self):
        with self.assertRaises(SystemExit):
            self.page().publish('Bad Slug', 'x', card='c', board='http://127.0.0.1:9', token='t')

    def test_publish_sends_pictures_then_the_page(self):
        seen = []

        class H(BaseHTTPRequestHandler):
            def do_PUT(self):
                body = self.rfile.read(int(self.headers['Content-Length']))
                seen.append((self.path, self.headers['Authorization'], self.headers['Content-Type'], body))
                self.send_response(200)
                self.send_header('Content-Type', 'application/json')
                self.end_headers()
                self.wfile.write(b'{"ok": true, "view": "/p/cmsg_1/looks?r=2"}')

            def log_message(self, *a):
                pass

        srv = HTTPServer(('127.0.0.1', 0), H)
        t = threading.Thread(target=srv.serve_forever, daemon=True)
        t.start()
        try:
            got = self.page().publish('looks', 'Round 2: pick a braid', card='cmsg_1', by='cmsg_1',
                                      board=f'http://127.0.0.1:{srv.server_port}/api', token='tok')
        finally:
            srv.shutdown()
            srv.server_close()
            t.join(5)
        self.assertEqual(got['view'], '/p/cmsg_1/looks?r=2')
        self.assertEqual(len(seen), 3)
        for path, auth, ctype, _ in seen[:2]:
            self.assertRegex(path, r'^/api/pages/cmsg_1/looks/files/shot-[0-9a-f]{8}\.(png|jpg)\?r=2$')
            self.assertEqual(auth, 'Bearer tok')
        path, _, ctype, body = seen[2]
        self.assertEqual(path, '/api/pages/cmsg_1/looks')
        self.assertEqual(ctype, 'application/json')
        b = json.loads(body)
        self.assertEqual((b['title'], b['round'], b['ask'], b['by']), ('Looks <&>', 2, 'Round 2: pick a braid', 'cmsg_1'))
        self.assertEqual(b['items'][0], {'label': 'E1', 'name': 'Vine'})
        self.assertIn('@@KIT_JS@@', b['html'])

    def report(self, rev=2):
        p = Page('Why it held', kind='report', rev=rev, assets=self.dir, sub='From the speed check')
        p.summary([raw('It <b>held</b>.'), 'The fix passed.'])
        p.section('What it measured')
        p.text('Seven marks, one flight.')
        p.figure('shot.png', 'The mark.', name='Before.')
        p.stats(['Mark', 'ms'], [(None, 'cards', ['8.3'])], pick_rows=False)
        p.section('Why', changed='Says when it happens.' if rev > 1 else None)
        p.text(['One margin off.', 'Only when centred.'])
        p.bars([('before', 0.7), ('after', 0.01)], title='Layout a frame')
        return p

    @staticmethod
    def block(page):
        m = re.search(r'<script type="application/json" id="mock-report">(.*?)</script>', page, re.S)
        return json.loads(m.group(1))

    def test_report_block_names_every_section(self):
        # Contract A (r1078): the board reads this block, never the markup
        b = self.block(self.report().render())
        self.assertEqual((b['v'], b['title'], b['rev']), (1, 'Why it held', 2))
        self.assertEqual(b['summary'], ['It held.', 'The fix passed.'])
        self.assertEqual(b['sections'], [{'id': 's1', 'title': 'What it measured', 'changed': None},
                                         {'id': 's2', 'title': 'Why', 'changed': 'Says when it happens.'}])
        self.assertEqual(b['has'], {'pictures': 1, 'clips': 0, 'sounds': 0, 'tables': 1, 'charts': 1})
        self.assertGreater(b['words'], 10)

    def test_report_draws_contents_and_changed_marks_once(self):
        p = self.report()
        p.render()
        page = p.render()  # bundle renders again: one contents list, one block
        self.assertEqual(page.count('class="krptoc"'), 1)
        self.assertEqual(page.count('id="mock-report"'), 1)
        self.assertIn('href="#s2" data-rpgo="s2"', page)
        self.assertIn('CHANGED IN REV 2', page)
        self.assertIn('<em>CHANGED</em>', page)
        self.assertIn('REPORT · REV 2', page)
        self.assertIn('1 min read · 1 picture · 1 table · 1 chart', page)
        self.assertNotIn('kgeneral', page)
        self.assertIn('@@REPORT_JS@@', page)

    def test_report_refuses_picks_and_misuse(self):
        p = self.report()
        p.item('E1', 'Vine')
        with self.assertRaises(SystemExit):
            p.render()
        with self.assertRaises(SystemExit):
            Page('R', kind='report', round=2)
        with self.assertRaises(SystemExit):
            Page('R', rev=2)
        with self.assertRaises(SystemExit):
            Page('R', kind='report').section('A', changed='rev 1 changes nothing')
        with self.assertRaises(SystemExit):
            Page('R', kind='report').render()  # no section
        q = Page('R', kind='report')
        q.section('A')
        with self.assertRaises(SystemExit):
            q.summary(['after a section'])
        with self.assertRaises(SystemExit):
            Page('Looks', round=1).summary(['not a report'])

    def test_report_meta_and_hosted_fonts(self):
        p = self.report()
        m = p.meta()
        self.assertEqual((m['kind'], m['rev'], m['round'], m['items']), ('report', 2, 2, []))
        self.assertIn('fonts.googleapis.com', p.render(hosted=True))
        self.assertNotIn('fonts.googleapis.com', p.render())  # a local check has no network to wait on

    def test_report_publish_skips_items_and_asks_with_its_title(self):
        seen = []

        class H(BaseHTTPRequestHandler):
            def do_PUT(self):
                seen.append((self.path, self.rfile.read(int(self.headers['Content-Length']))))
                self.send_response(200)
                self.send_header('Content-Type', 'application/json')
                self.end_headers()
                self.wfile.write(b'{"ok": true}')

            def log_message(self, *a):
                pass

        srv = HTTPServer(('127.0.0.1', 0), H)
        t = threading.Thread(target=srv.serve_forever, daemon=True)
        t.start()
        try:
            self.report().publish('why-it-held', '', card='cmsg_1', board=f'http://127.0.0.1:{srv.server_port}/api', token='t')
        finally:
            srv.shutdown()
            srv.server_close()
            t.join(5)
        path, body = seen[-1]
        self.assertEqual(path, '/api/pages/cmsg_1/why-it-held')
        b = json.loads(body)
        self.assertEqual((b['kind'], b['round'], b['items'], b['ask']), ('report', 2, [], 'Why it held'))
        self.assertEqual(self.block(b['html'])['sections'][1]['id'], 's2')

    def test_pitch_without_art_has_no_art_cell(self):
        p = Page('T', assets=self.dir)
        p.pitch('E1', 'V', 'one')
        p.pitch('E2', 'W', 'two', cap='a caption only')
        h = p.render()
        self.assertIn('class="pitch noart"', h)
        self.assertEqual(h.count('class="art"'), 1)

    def test_raw_svg_art_is_kept(self):
        p = Page('T', assets=self.dir)
        p.pitch('E1', 'V', 'one', art=raw('<svg viewBox="0 0 1 1"></svg>'))
        self.assertIn('<svg viewBox="0 0 1 1"></svg>', p.render())


if __name__ == '__main__':
    unittest.main()
