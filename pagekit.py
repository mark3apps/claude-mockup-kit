"""pagekit: build a review page from function calls, never hand-written HTML.

    import sys; sys.path.insert(0, '/home/user/claude-mockup-kit')   # the kit's clone
    from pagekit import Page
    p = Page('Tether Looks', round=3, sub='3 LOOKS · PICK KEEP, CHANGE OR DROP')
    p.lede('What changes and what stays.')
    p.pitch('E1', 'Vine braid', one='A green-gold braid.', art='shots/vine.png', rows={'What you see': '...'})
    p.picks()
    p.cli()          # page.html (the source build.py inlines), or --hosted DIR, or --publish

Every component in the README's Components table is a method here. Each returns the element it
made, so a caller can nest into it (`with p.into(el):`) or set attributes (`el.attrs[...]`). Text is
escaped. The one place a page writes markup is the drawn mock itself: `stage.mock(markup)` (and
`raw()` for a picture's SVG). Pictures are `img(path, w=...)`: build.py inlines them for a
standalone page; publish() uploads them to the board beside the page.
"""
import argparse
import hashlib
import html
import io
import json
import os
import re
import sys
import urllib.error
import urllib.request
from contextlib import contextmanager
from pathlib import Path

KIT = Path(__file__).resolve().parent
PAGE_MAX = 2 * 1024 * 1024  # the board's body limit for a page's html (handoff: about 2 MB)
FILE_MAX = 8 * 1024 * 1024  # the board's limit for one file beside a page (PG_FILE_MAX)


class raw(str):
    """HTML passed through as written: the drawn mock, or a picture's SVG."""


def esc(v):
    return v if isinstance(v, raw) else html.escape(str(v), quote=True)


class El:
    VOID = {'img', 'input', 'meta', 'link', 'br', 'hr'}

    def __init__(self, tag, *kids, cls=None, **attrs):
        self.tag, self.kids = tag, [k for k in kids if k is not None]
        self.attrs = dict(attrs)
        if cls:
            self.attrs['class'] = cls

    def add(self, *kids):
        kids = [k for k in kids if k is not None]
        self.kids.extend(kids)
        return kids[0] if len(kids) == 1 else self

    def walk(self):
        yield self
        for k in self.kids:
            if isinstance(k, El):
                yield from k.walk()

    def tail(self):
        """Kids drawn after the ones added (an item's pick row stays last)."""
        return []

    def render(self):
        a = ''
        for k, v in self.attrs.items():
            if v is None or v is False:
                continue
            k = k.rstrip('_').replace('_', '-')
            a += f' {k}' if v is True else f' {k}="{esc(v)}"'
        if self.tag in self.VOID:
            return f'<{self.tag}{a}>'
        inner = ''.join(k.render() if isinstance(k, El) else esc(k) for k in self.kids + self.tail())
        return f'<{self.tag}{a}>{inner}</{self.tag}>'


def _texts(e):
    """Every piece of words under an element, scripts and styles left out."""
    if e.tag in ('script', 'style'):
        return
    for k in e.kids:
        if isinstance(k, El):
            yield from _texts(k)
        else:
            yield str(k)


def el(tag, *kids, cls=None, **attrs):
    """Any element, for layout the components do not cover: el('p', 'words', cls='hint')."""
    return El(tag, *kids, cls=cls, **attrs)


def img(path, alt='', w=None, q=None, png=False, webp=False, crop=None, **attrs):
    """A picture from the page's folder: build.py inlines it; on the board it is uploaded beside the page."""
    return el('img', alt=alt, src=raw(f'@@IMG:{imgspec(path, w, q, png, webp, crop)}@@'), **attrs)


def imgspec(path, w=None, q=None, png=False, webp=False, crop=None):
    return (str(path) + (f'|w={w}' if w else '') + (f'|q={q}' if q else '') + ('|png' if png else '')
            + ('|webp' if webp else '') + (f'|crop={",".join(map(str, crop))}' if crop else ''))


# The general-notes box's item label: its words reach the board as notes['ALL'], so a board that only takes notes
# on the page's items takes it with no change to the hosted messages.
GENERAL = 'ALL'
GENERAL_WORDS = 'Anything about the page as a whole: an overall note, or "none of these" if nothing here is right.'


def _verdict_seg(key, verdict):
    seg = el('div', cls='seg', data_pick=key, data_verdict=True)
    if verdict not in (True, ('Keep', 'Change', 'Drop')):
        seg.add(*[el('button', v, data_v=v.lower()) for v in verdict])
    return seg


class Item(El):
    """A note card the reviewer picks on; its Keep / Change / Drop row always draws last."""

    def __init__(self, *a, pickrow=None, **k):
        super().__init__(*a, **k)
        self.pickrow = pickrow

    def tail(self):
        return [self.pickrow] if self.pickrow is not None else []


class Controls(El):
    def choice(self, key, label, options, start=None, when=None):
        """Pick one of several. options: (value, button words[, words in the picks]); start: the value
        picked at first (else the first)."""
        seg = el('div', cls='seg', data_pick=key)
        for o in options:
            v, words, say = (list(o) + [None])[:3]
            seg.add(el('button', words, data_v=v, data_say=words if say is None else say,
                       aria_pressed='true' if v == start else None))
        seg.choice_label = label
        self.add(el('div', el('span', label), seg, cls='ctl', data_when=when))
        return seg

    def toggle(self, key, label, words, on=True, say_on=None, say_off=None, replay=False, when=None):
        """An on/off pick; replay adds the ↻ Replay button that restarts the stage's animations."""
        seg = el('div', el('button', words, cls='tog', data_pick=key, aria_pressed='true' if on else 'false',
                           data_say_on=say_on, data_say_off=say_off), cls='seg')
        if replay:
            seg.add(el('button', '↻ Replay', cls='kbtn', data_replay=True))
        self.add(el('div', el('span', label), seg, cls='ctl', data_when=when))
        return seg


class Stage(El):
    page = None

    def _shows(self, what):
        if self.page is not None:
            self.page._no_capture(what)

    def bg(self, path, when=None, alt='', **kw):
        """The capture under everything (a world effect's bare frame)."""
        self._shows('stage.bg (a capture)')
        return self.add(img(path, alt=alt, cls='bg', data_when=when, **kw))

    def layer(self, kind='fx', id=None):
        """A canvas: fx draws under the HUD, fxtop over it."""
        return self.add(el('canvas', cls=kind, id=id))

    def hud(self, path):
        """The HUD alone over transparency (hudsplit.py), over the fx layer; words keep off it."""
        self._shows('stage.hud (a capture)')
        return self.add(img(path, png=True, cls='hudl', alt=''))

    def word(self, text, at, sub=None, color=None, leader=True, prefer=None, gap=None, when=None):
        """A word over the world on a dark plate, placed clear of the HUD, kept things and other words."""
        return self.add(el('div', text, *([el('small', sub)] if sub else []), cls='wtag', data_anchor=f'{at[0]},{at[1]}',
                           data_leader=leader, data_prefer=prefer, data_gap=gap, data_when=when,
                           style=f'--c:{color}' if color else None))

    def mock(self, *markup, when=None, cls=None, **attrs):
        """The drawn mock: the one place a page writes its own markup (raw HTML strings, or els,
        such as action() buttons)."""
        body = [m if isinstance(m, El) else raw(m) for m in markup]
        return self.add(el('div', *body, cls=cls, data_when=when, **attrs))

    def action(self, words, set=None, toast=None, replay=False, cls='kbtn', when=None):
        """A button inside the stage that sets picks ("sit=report rpt=feature"), flashes a line, or replays."""
        return el('button', words, cls=cls, data_set=set, data_toast=toast, data_replay=replay, data_when=when)

    def view(self, name, cls=None, when=None, **attrs):
        """A box the page's Mock.view(name, (store, picks) => ...) draws, again after every Mock.put() and pick
        (README: Web app pages). Place it with cls and the page's css(), or fill the stage with cls='kfill'."""
        if self.page is not None:
            self.page.webapp()
        return self.add(el('div', cls=cls, data_view=name, data_when=when, **attrs))


# The app views a web app mock-up shows (README: Web app pages): a size preset or "WxH".
SURFACES = {'desktop': '1440x900', 'laptop': '1280x800', 'tv': '1920x1080', 'tablet': '820x1180', 'phone': '390x844'}
PHONE_MAX = 700  # a surface narrower than this is a phone: its menus and dialogs are bottom sheets


class Surfaces(El):
    """A row of app surfaces side by side at one scale: .surface() adds one and returns its Stage."""
    page = None

    def surface(self, name, size='desktop', label=None, sub=None, phone=None, weight=None, keepout=None, **attrs):
        """One app view at its real size: name (lower case) is how script finds it (Mock.surface(name)); size a
        SURFACES preset or "WxH"; label the heading over it; phone=True makes menus and dialogs bottom sheets (default:
        narrower than 700 px); weight its share of the row (default its width, so every surface shows at one scale)."""
        size = SURFACES.get(size, size)
        if not re.fullmatch(r'\d+x\d+', size):
            raise SystemExit(f'surface {name!r}: size {size!r} is not a preset ({", ".join(SURFACES)}) or WxH')
        w = int(size.split('x')[0])
        phone = w < PHONE_MAX if phone is None else phone
        st = Stage('div', cls='stage ksurfstage' + (' kphonesurf' if phone else ''), data_size=size,
                   data_surface=name, data_keepout=keepout, **attrs)
        st.page = self.page
        head = el('div', label or name.upper(), *([el('small', sub)] if sub else []), cls='ksurfname')
        self.row.add(el('div', head, el('div', st, cls='stagebox'), cls='ksurf', style=f'--sw:{weight or w}'))
        return st


QKEY = re.compile(r'[A-Za-z0-9][A-Za-z0-9.-]{0,11}')  # the board's PG_LABEL_RE: a choice, view or part id
QTOOLS = {'mx': 'the mix you leave is your answer', 'costchart': 'the costs you leave are your answer',
          'szq': 'the sizes you leave are your answer'}
QVERDICTS = (('keep', 'Keep'), ('change', 'Change'), ('drop', 'Drop'))


class QBlock(El):
    """An open question's block, as question() returns it (r1105): the mock-up kit's own pickers inside it are its
    answer. row(), toggle() and range() are its finer choices (YOUR ANSWER), view() a LOOKING AT setter that changes
    only what is shown, tool() a mixer, cost chart or size lineup open in it. Anything else put in with `p.into(q)` (a stage, a
    player) is its live stage, beside the answer's rows."""
    page = None
    q = None

    def _open(self, what, key, taken=True):
        q = self.q
        if q['state'] not in ('ideation', 'polishing'):
            raise SystemExit(f'{what} goes in an open question: {q["id"]} is {q["state"]}')
        if not QKEY.fullmatch(str(key)):
            raise SystemExit(f'{q["id"]} {what} {key!r}: a key is up to 12 letters, digits, dots or dashes')
        if taken and (key in {c['id'] for c in q['choices']} | {v['key'] for v in q['views']} or key == 'answer'):
            raise SystemExit(f'{q["id"]}: {key!r} is used twice (choice and view keys are unique, and never "answer")')
        return q

    def _slot(self, q):
        """Where a finer choice goes: beside the preview in polishing, in YOUR ANSWER in ideation."""
        return q['chs'] if q['state'] == 'polishing' else q['ans']

    def row(self, key, label, options, today=None, picked=None):
        """A row of options that is one of the question's finer choices (kind pick): options [(id, name)], picked the
        one lit at first (else the first), today the option the game has now (marked "today"). In ideation, key
        'answer' makes the row the question's options themselves in place of tiles: TODAY first (today= one line on
        what the game does now), several may be picked to polish, and when='Q1.answer=R2' follows the one on show."""
        opts = [tuple(o) for o in options]
        if key == 'answer':
            q = self._open('row()', key, taken=False)
            if q['state'] != 'ideation':
                raise SystemExit(f'{q["id"]} is polishing: its answers are question(answers=...); a row() is a finer choice')
            if q['optrow'] is not None or q['ideas']:
                raise SystemExit(f'{q["id"]}: its options are one row("answer", ...) or today() and idea() calls, once')
            if picked is not None:
                raise SystemExit(f'{q["id"]} answer row: nothing is picked yet in ideation')
            for o, _ in opts:
                if not QKEY.fullmatch(str(o)) or o == 'today' or o in dict(self.page.items_) or o in dict(q['answers']):
                    raise SystemExit(f'{q["id"]} answer row: option {o!r} needs an id of its own (up to 12 letters, digits, dots or dashes)')
            seg = el('div', el('button', el('b', 'TODAY'), type='button', data_qo='today', aria_pressed='false',
                               title=today or None, aria_label='Today: ' + (today or 'what the game does now')),
                     *[el('button', el('b', o), n, type='button', data_qo=o, aria_pressed='false') for o, n in opts],
                     cls='seg kqseg kqopts', data_qc='answer', data_qtitle=label)
            q['answers'] += opts
            q['ideas'] += len(opts)
            q['optrow'] = el('div', el('span', label), seg, cls='kqch')
            return seg
        q = self._open('row()', key)
        if not opts:
            raise SystemExit(f'{q["id"]} row {key}: no options')
        pk = picked if picked is not None else opts[0][0]
        ids = [o for o, _ in opts]
        if pk not in ids or (today is not None and today not in ids):
            raise SystemExit(f'{q["id"]} row {key}: picked and today are ids of its options')
        q['choices'].append({'id': key, 'title': label, 'options': opts, 'picked': pk})
        seg = el('div', *[el('button', n, el('i', 'today', cls='qtoday') if o == today else None, type='button',
                             data_qo=o, aria_pressed=str(o == pk).lower()) for o, n in opts],
                 cls='seg kqseg', data_qc=key, data_qtitle=label)
        self._slot(q).add(el('div', el('span', label), seg, cls='kqch'))
        return seg

    def toggle(self, key, label, words, on=False):
        """An on/off finer choice (kind toggle, on or off): words on the switch, on whether it starts on."""
        q = self._open('toggle()', key)
        q['choices'].append({'id': key, 'title': label, 'kind': 'toggle', 'options': [('on', words), ('off', 'off')],
                             'picked': 'on' if on else 'off'})
        b = el('button', words, cls='tog', type='button', data_qtog=key, data_qtitle=label, aria_pressed=str(bool(on)).lower())
        self._slot(q).add(el('div', el('span', label), el('div', b, cls='seg'), cls='kqch'))
        return b

    def range(self, key, label, min, max, step, unit, today, value=None):
        """A number finer choice (kind range) on a slider: the value he leaves is the answer, with today (the game's
        value now) marked under it. unit is said after the number ('' for none)."""
        q = self._open('range()', key)
        value = today if value is None else value
        nums = (min, max, step, today, value)
        if not all(isinstance(n, (int, float)) and not isinstance(n, bool) for n in nums) or not min < max or step <= 0:
            raise SystemExit(f'{q["id"]} range {key}: min < max, step > 0, today and value numbers')
        if not (min <= today <= max and min <= value <= max):
            raise SystemExit(f'{q["id"]} range {key}: today {today} and value {value} lie between {min} and {max}')
        q['choices'].append({'id': key, 'title': label, 'kind': 'range', 'min': min, 'max': max, 'step': step,
                             'unit': str(unit or ''), 'today': today, 'picked': value})
        at = f'{(today - min) / (max - min):.4f}'
        box = el('div', el('input', type='range', min=min, max=max, step=step, value=value,
                           aria_label=f'{label}{f" ({unit})" if unit else ""}'),
                 el('i', cls='kqrtick', style=f'--at:{at}', title=f'today {today}'),
                 el('div', el('output', f'{value}{f" {unit}" if unit else ""}'), el('small', f'today {today}'), cls='kqnum'),
                 cls='kqrange', data_qr=key, data_qtitle=label, data_unit=unit or None, data_today=today)
        self._slot(q).add(el('div', el('span', label), box, cls='kqch kqrng'))
        return box

    def view(self, key, label, options, picked=None):
        """A LOOKING AT setter: options [(id, name)] change what the stage shows (when='Q1.ship=T2') and travel as what
        he was looking at, never as an answer; picked is the one on at first (else the first)."""
        q = self._open('view()', key)
        opts = [tuple(o) for o in options]
        pk = picked if picked is not None else (opts[0][0] if opts else None)
        if not opts or pk not in [o for o, _ in opts]:
            raise SystemExit(f'{q["id"]} view {key}: options, and picked one of their ids')
        q['views'].append({'key': key, 'label': label, 'options': opts, 'picked': pk})
        seg = el('div', *[el('button', n, type='button', data_qvo=o, aria_pressed=str(o == pk).lower()) for o, n in opts],
                 cls='seg kqvseg', data_qv=key)
        q['look'].add(el('div', el('span', label), seg, cls='kqch'))
        return seg

    def tool(self, component):
        """A mixer, cost chart or size lineup (p.mixer(), p.costs(), p.sizes()) open inside the question under its title:
        the state he leaves it in is part of his answer and travels as the question's parts and said."""
        q = self._open('tool()', 'tool', taken=False)
        kind = component.attrs.get('class') if isinstance(component, El) else None
        if kind not in QTOOLS:
            raise SystemExit(f'{q["id"]} tool(): a p.mixer(), p.costs() or p.sizes()')
        if kind == 'szq':
            if component.kids:
                raise SystemExit(f'{q["id"]} tool(): the size lineup is in a question already')
            self.page._lineup_in(component)
        name = (component.attrs['data_part'] if kind in ('mx', 'szq')
                else f'costs:{component.attrs.get("id") or component.attrs["data_src"]}')
        self.page._detach(component)
        q['tools'].append(el('div', el('p', el('b', 'THIS QUESTION\'S TOOL'), f' · {QTOOLS[kind]}', cls='kqlab'), component,
                             cls='kqtool', data_qpart=name))
        return component


PHASES = ('ideas', 'polish')
IDEAS_MIN = 4  # an Ideas round has at least this many ideas (r380)
IDEAS_WORDS = ('Quick animations on today\'s screen, not the final look. Each question shows one idea at a time: '
               'switch between them above the view, and leave on the ones to go with (Keep today for none).')
POLISH_WORDS = 'Rendered by the real game. Moving this round forward hands it off to build.'
# A prototype's questions each move on their own (r1021, replacing the two phases): the board's words for each state.
QSTATES = {'ideation': 'Ideation', 'polishing': 'Polishing', 'finalized': 'Finalized', 'closed': 'Closed'}
QIDEAS_MIN = 3  # the board refuses an ideation question with fewer options (r1021 contract)
QIDEAS_MAX = 5  # Mark's ask (r1021): an ideation question shows four to five options
QPOLISH_MAX = 2  # a polishing question is narrowed to one or two answers (r1021 contract)
QSHOWN_MAX = 240  # the board's cap on a question's SHOWN AS line (upload shapes, coordinator r1077)
# The thread's move on a question, said on the next round under its title (r1043 contract): each head and the state
# the question had before it, which Not what I meant puts it back to.
QDID = {'MOVED TO POLISHING': ('polishing', 'ideation'), 'STAYS IN IDEATION': ('ideation', 'ideation'),
        'BACK TO IDEATION': ('ideation', 'polishing')}
# A polishing preview's capture record (<picture>.real.json, written by the capture step, never typed): its kinds and
# the stamp each puts under the picture, kind only (Mark's G4, r1044).
QKINDS = {'game-render': '✓ GAME RENDER', 'game-film': '✓ GAME FILM', 'page-capture': '✓ REAL PAGE CAPTURE'}
VIDEO_EXTS = ('mp4', 'webm')  # a polishing preview shot with one of these is a film (build.py's VIDEO)
# A report (Page(kind='report')): a write-up the board holds its job on until the reviewer opens it (README: Reports).
KINDS = (None, 'report')
READ_WPM = 220  # words a minute for a report's reading time; the board's card shows the same sum (Contract B, r1078)
REPORT_V = 1  # the version of the #mock-report block the board reads
# What a report holds, by the words its header and the board's card use for each count.
HAS = (('pictures', 'picture'), ('clips', 'clip'), ('sounds', 'sound'), ('tables', 'table'), ('charts', 'chart'))
FONTS = ('<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Oxanium:wght@500;700'
         '&family=IBM+Plex+Sans:wght@400;500;600&family=IBM+Plex+Mono:wght@500&display=swap">\n')


class Page:
    def __init__(self, title, round=None, sub=None, heading=None, width=None, app_css=None, assets='.', phase=None,
                 kind=None, rev=None):
        """title: the browser title and the page's name in every send; round: the review round (a new
        one starts the saved picks afresh); sub: the line under the heading; app_css: the project's
        @@APP_CSS@@ (its add-on) for mocks drawn from the app's own classes (default on, off on a report);
        assets: the folder pictures and files are read from; phase: 'ideas' or 'polish' for a prototype's
        round (README: Two phases), None for any other page; kind='report' with rev=N: a report, revision N
        (README: Reports), whose sections and summary take the place of picks."""
        if phase not in (None, *PHASES):
            raise SystemExit(f'phase {phase!r}: ideas, polish or None')
        if kind not in KINDS:
            raise SystemExit(f'kind {kind!r}: report or None')
        if kind == 'report':
            if round is not None or phase:
                raise SystemExit('a report counts revisions, not rounds: Page(title, kind="report", rev=N)')
            rev = 1 if rev is None else rev
            if not isinstance(rev, int) or rev < 1:
                raise SystemExit(f'rev {rev!r}: a whole number from 1')
            round = rev
        elif rev is not None:
            raise SystemExit('rev= is a report\'s: Page(title, kind="report", rev=N)')
        self.kind, self.rev = kind, rev
        self.secs_, self.sum_ = [], None
        app_css = (kind != 'report') if app_css is None else app_css
        self.phase = phase
        self.ideas_, self.kept_, self.groups_ = None, None, []
        self.qs_, self.q_, self.qdone = [], None, False
        self.sub = sub
        self.title, self.round_n, self.assets = title, round, Path(assets)
        self.css_, self.js_, self.late_, self.head_, self.parts, self.app_css = [], [], [], [], [], app_css
        self.lineup, self.lineup_items, self.lineup_q = None, [], False
        self.root = el('div', cls='page krp' if kind else 'page', style=f'max-width:{width}px' if width else None)
        if kind == 'report':
            self.part('REPORT')
            self.rph = self.root.add(el('header', el('p', cls='krpkk'), cls='krph'))
            self.h1 = self.rph.add(el('h1', heading or title))
            if sub:
                self.rph.add(el('p', sub, cls='krpfrom'))
        else:
            self.h1 = self.root.add(el('h1', heading or title.upper(), *([el('small', sub)] if sub else [])))
        if phase == 'polish':
            self.root.add(el('div', el('b', 'POLISH'), el('span', POLISH_WORDS), cls='kphase polish'))
        self.at = [self.root]
        self.items_ = []
        self.general_ = None
        self.questions_ = []
        self.sounds_, self.sound_el = {}, None
        self.videos_, self.video_el = {}, None
        self.store_ = None
        self.picnames_ = {}  # each picture's spec (a film's path) -> its uploaded name under files/, once bundle() ran

    # ---- where things go
    @property
    def here(self):
        return self.at[-1]

    def add(self, *kids):
        """Anything built with el(), at the current place."""
        return self.here.add(*kids)

    @contextmanager
    def into(self, box):
        """Components called inside the block go into box (a column, an item, a box of your own)."""
        self.at.append(box)
        try:
            yield box
        finally:
            self.at.pop()

    def columns(self, template='minmax(0, 1fr) 360px'):
        """Side-by-side columns (one under another on a narrow page). Returns the row; row.cells holds
        one box per column, for `with p.into(row.cells[0]):`."""
        n = len(re.findall(r'(?:[\w.%-]+\([^)]*\)|[^\s()]+)', template))
        row = self.add(el('div', cls='kcols', style=f'--cols:{template}'))
        row.cells = [row.add(el('div')) for _ in range(n)]
        return row

    def part(self, name):
        if name not in self.parts:
            self.parts.append(name)

    # ---- words
    def lede(self, text):
        """The intro paragraph: what changes, what can be clicked, which numbers are examples."""
        return self.add(el('p', text, cls='lede'))

    def h2(self, text):
        """A section head."""
        return self.add(el('h2', text))

    def hint(self, text):
        return self.add(el('p', text, cls='hint'))

    def text(self, words):
        """Running text: a paragraph, or a bullet list from a list of lines. raw() keeps <b> and <i> in it."""
        if isinstance(words, (list, tuple)):
            return self.add(el('ul', *[el('li', w) for w in words], cls='ktext'))
        return self.add(el('p', words, cls='ktext'))

    # ---- reports (README: Reports)
    def _report(self, what):
        if self.kind != 'report':
            raise SystemExit(f'{what} is a report\'s: Page(title, kind="report", rev=N)')

    def summary(self, lines):
        """A report's SUMMARY box, before its first section: what the reviewer should take away, a line each.
        The board shows the first line on the card while the report waits."""
        self._report('summary()')
        if self.sum_ is not None or self.secs_:
            raise SystemExit('a report has one summary, before its first section')
        if isinstance(lines, str) or not lines:
            raise SystemExit('summary() takes a list of lines')
        self.sum_ = list(lines)
        return self.root.add(el('section', el('h4', 'Summary'), el('ul', *[el('li', ln) for ln in lines]), cls='krpsum'))

    def section(self, title, changed=None):
        """A report's next section, numbered and in its contents list; what follows goes into it, up to the next one.
        changed: on a later revision, what this revision changed in it (marked CHANGED IN REV N). Returns its body."""
        self._report('section()')
        if len(self.at) > 1 + bool(self.secs_):
            raise SystemExit('section() starts a section at the top of a report, never inside a with p.into() block')
        if changed and self.rev == 1:
            raise SystemExit('changed= marks what a later revision changed: rev 1 has nothing before it')
        n = len(self.secs_) + 1
        sid = f's{n}'
        sec = self.root.add(el('section', el('h2', el('i', str(n)), title), cls='krps krpchg' if changed else 'krps', id=sid))
        body = sec.add(el('div', cls='krpin'))
        if changed:
            body.add(el('p', el('b', f'CHANGED IN REV {self.rev}'), el('span', changed), cls='krpct'))
        self.secs_.append((sid, title, changed or None))
        self.at = [self.root, body]
        return body

    def figure(self, path, caption='', name=None, w=720):
        """One picture or clip (.mp4, .webm: plays muted on a loop, with its controls) at the column's width, with a
        caption; name is the caption's bold lead (Before.)."""
        cap = el('figcaption', *([el('b', name), ' '] if name else []), caption) if (caption or name) else None
        if str(path).rsplit('.', 1)[-1].lower() in VIDEO_EXTS:
            key = self._clipkey(path, self.videos_)
            self.videos({key: path})
            return self.add(el('figure', el('div', cls='kvid', data_video=key), cap, cls='kfig'))
        return self.add(el('figure', img(path, alt=name or caption or Path(str(path)).stem, w=w), cap, cls='kfig'))

    def sound(self, path, name, caption=''):
        """A sound clip as a row: a play button, its name and a line on when it plays. Plays on press."""
        key = self._clipkey(path, self.sounds_)
        self.sounds({key: path})
        return self.add(el('div', el('button', type='button', data_sound=key, aria_label=f'Play {name}'), el('b', name),
                           el('i', cls='wave'), el('small', caption), cls='ksound'))

    @staticmethod
    def _clipkey(path, have):
        stem = re.sub(r'[^a-z0-9]+', '-', Path(str(path)).stem.lower()).strip('-') or 'clip'
        key, n = stem, 1
        while key in have and have[key] != path:
            n += 1
            key = f'{stem}-{n}'
        return key

    def _report_body(self):
        """The report's header line, contents list and #mock-report block, once per render."""
        if self.items_ or self.qs_ or self.ideas_ or self.kept_ or any('picks' == e.attrs.get('class') for e in self.root.walk()):
            raise SystemExit('a report has no picks, items or questions: it is read, and the reviewer answers in the card\'s chat')
        if not self.secs_:
            raise SystemExit('a report needs at least one section()')
        for e in self.root.walk():
            if getattr(e, 'krpdrawn', False):
                return
        body = [self.sum_ and next(e for e in self.root.kids if isinstance(e, El) and e.attrs.get('class') == 'krpsum')]
        body += [e for e in self.root.kids if isinstance(e, El) and e.attrs.get('id') in {s for s, _, _ in self.secs_}]
        words = sum(len(re.findall(r"[\w'’.%#/-]+", re.sub(r'<[^>]+>', ' ', t))) for b in body if b for t in _texts(b))
        has = dict.fromkeys((k for k, _ in HAS), 0)
        for e in self.root.walk():
            c = str(e.attrs.get('class', '')).split()
            src = str(e.attrs.get('src', ''))
            has['pictures'] += e.tag == 'img' and src.startswith('@@IMG:')
            has['clips'] += bool(e.attrs.get('data_video')) or 'flip' in c
            has['sounds'] += 'ksound' in c
            has['tables'] += e.tag == 'table'
            has['charts'] += 'bars' in c or 'costchart' in c
        mins = max(1, -(-words // READ_WPM))
        line = ' · '.join(f'{n} {one if n == 1 else many}' for many, one in HAS for n in [has[many]] if n)
        self.rph.kids[0].kids = [el('b', 'REPORT' + (f' · REV {self.rev}' if self.rev > 1 else '')),
                                 el('small', f'{mins} min read' + (f' · {line}' if line else ''))]
        toc = el('nav', el('h4', 'Contents'), el('ol', *[
            el('li', el('a', el('i', str(i + 1)), t, *([el('em', 'CHANGED')] if ch else []), href=f'#{sid}', data_rpgo=sid),
               cls='krpchg' if ch else None) for i, (sid, t, ch) in enumerate(self.secs_)]), cls='krptoc')
        toc.krpdrawn = True
        first = next(i for i, e in enumerate(self.root.kids) if isinstance(e, El) and e.attrs.get('id') == 's1')
        self.root.kids.insert(first, toc)
        flat = lambda t: re.sub(r'\s+', ' ', re.sub(r'<[^>]+>', '', html.unescape(str(t)))).strip()
        block = {'v': REPORT_V, 'title': self.title, 'rev': self.rev, 'summary': [flat(s) for s in self.sum_ or []],
                 'words': words, 'has': has,
                 'sections': [{'id': sid, 'title': flat(t), 'changed': ch} for sid, t, ch in self.secs_]}
        self.root.add(el('script', raw(json.dumps(block).replace('<', '\\u003c')), type='application/json', id='mock-report'))

    def round(self, changed='', new='', dropped='', words=None):
        """The round banner: what changed since the last round, by label; each label jumps to its item."""
        return self.add(el('div', *([el('p', words)] if words else []), cls='round', data_round=self.round_n,
                           data_changed=changed, data_new=new, data_dropped=dropped))

    # ---- pickers and the stage
    def controls(self, sticky=False):
        """A row of pickers: .choice() and .toggle() on what it returns."""
        return self.add(Controls('div', cls='controls sticky' if sticky else 'controls'))

    def stage(self, size='1440x900', keepout=None, bar=True, cls=None, **attrs):
        """The app's window at 1:1 (size "WxH"), fit to narrow pages. Draw into it with .bg, .layer,
        .hud, .word and .mock. keepout: "x0,y0,x1,y1;..." boxes no word may cover."""
        st = Stage('div', cls='stage' + (f' {cls}' if cls else ''), data_size=size, data_keepout=keepout, **attrs)
        st.page = self
        self.add(el('div', st, cls='stagebox', data_nobar=not bar))
        return st

    # ---- web app pages (README: Web app pages)
    def webapp(self):
        """Loads the web app pieces (webapp.js): Mock.h, the store and views, menus, dialogs, notices, flash, sortable
        and drag. surfaces(), store(), view() and steps() load them for you; call it for a page that uses them alone."""
        self.part('WEBAPP')
        return self

    def surfaces(self, *sizes):
        """A row of app surfaces side by side at one scale, with SHOW CLICKABLE. Add each with .surface(name, size,
        label); or pass (name, size, label) tuples and get their stages back in order."""
        self.webapp()
        box = self.add(Surfaces('div', el('div', cls='ksurfbar'), cls='ksurfaces'))
        box.page = self
        box.row = box.add(el('div', cls='ksurfrow'))
        if sizes:
            return [box.surface(*s) for s in sizes]
        return box

    def store(self, data):
        """The app's state at the start, as Mock.store (JSON-able). Mock.put(patch) changes it and redraws every view."""
        self.webapp()
        self.store_ = data
        return self

    def steps(self, key, steps, label='STEP'):
        """The moments of a flow, one at a time: steps is [(value, words)]; the shown one is Mock.state[key], so
        when="key=2" shows a thing at that step. Not a pick: it never reaches the send."""
        self.webapp()
        bar = el('div', el('span', label), el('button', '‹', cls='kbtn', type='button', data_step_prev=True,
                                              aria_label='Back a step'),
                 *[el('button', w, type='button', data_step=str(v)) for v, w in steps],
                 el('button', '›', cls='kbtn', type='button', data_step_next=True, aria_label='Next step'),
                 cls='ksteps', data_steps=key)
        return self.add(bar)

    def player(self, id='player', length=10, speeds=(1,), speed=None, phases=(), draw=None):
        """Play once, pause, speeds, a scrub bar and a caption per phase. draw: the JS of a function
        that draws the stage at t seconds, e.g. "t => window.draw(t)"; it runs after the page's js()."""
        box = self.add(el('div', id=id))
        opts = {'length': length, 'speeds': list(speeds), 'speed': speed or speeds[0], 'phases': [list(p) for p in phases]}
        js = json.dumps(opts)[:-1] + (f', "draw": {draw}' if draw else '') + '}'
        self.late_.append(f"Mock.player('#{id}', {js});")
        return box

    # ---- items
    def item(self, label, name, points=(), asks='more', when=None, today=False, verdict=False, words=None):
        """A note card the reviewer picks on: its label, what it is, the asks that fit (more clarify
        context animate, or ''), and verdict=True for Keep / Change / Drop (or your own words)."""
        host = self.here
        last = host.kids[-1] if host.kids else None
        notes = last if isinstance(last, El) and last.attrs.get('class') == 'notes' else host.add(el('div', cls='notes'))
        pickrow = el('div', _verdict_seg(label.lower(), verdict), cls='pickrow') if verdict else None
        n = Item('div', el('h3', name), cls='note today' if today else 'note', data_item=label, data_asks=asks,
                 data_when=when, pickrow=pickrow)
        if words:
            n.add(el('p', words))
        if points:
            n.add(el('ul', *[el('li', p) for p in points]))
        self.items_.append((label, name))
        return notes.add(n)

    def pitch(self, label, name, one, rows=None, art=None, cap=None, tags=(), question=None, asks='more',
              verdict=('Build', 'Later', 'No'), bars=None, when=None):
        """One idea per card: a picture (a path, img(), or raw SVG) beside What/How/Get rows, an open
        question and a verdict (Build / Later / No by default; True for Keep / Change / Drop).
        tags: (words, 'rec' | 'big' | '') chips by the name. With no art and no cap the card is .noart, its
        words the whole width; a cap alone keeps the picture column, for a caption that stands in for a picture."""
        host = self.here
        last = host.kids[-1] if host.kids else None
        box = last if isinstance(last, El) and last.attrs.get('class') == 'pitches' else host.add(el('div', cls='pitches'))
        body = el('div', el('header', el('h3', name), *[el('span', t, cls='tag ' + c if c else 'tag') for t, c in tags]),
                  el('p', one, cls='one'), cls='body')
        if bars:
            body.add(self._bars(bars))
        if rows or question:
            dl = body.add(el('dl'))
            for k, v in (rows or {}).items():
                dl.add(el('dt', k), el('dd', v))
            if question:
                dl.add(el('dt', 'Open question', cls='q'), el('dd', question))
                self.questions_.append((label, question))
        if verdict:
            body.add(el('div', el('span', name.upper()), _verdict_seg(label.lower(), verdict), cls='pickrow'))
        # No picture and no caption: no .art cell, and .noart gives the body the whole card (r592: a page
        # that hid the empty cell dropped the words into hosted kit.css's 250 px column).
        a = None
        if art is not None or cap:
            a = el('div', cls='art')
            if art is not None:
                a.add(art if isinstance(art, (El, raw)) else img(art, alt=name, w=680))
            if cap:
                a.add(el('p', cap, cls='cap'))
        self.items_.append((label, name))
        return box.add(el('article', *([a] if a is not None else []), body, cls='pitch noart' if a is None else 'pitch',
                          data_item=label, data_asks=asks, data_when=when))

    def answer(self, item, title, steps, tag='CLARIFIED'):
        """Under an item, after a Clarify (steps) or Show me in context (tag='IN CONTEXT ADDED') press.
        A step is words, or (words, picture path)."""
        lis = [el('li', s[0], img(s[1], w=640)) if isinstance(s, tuple) else el('li', s) for s in steps]
        return item.add(el('section', el('h4', title, ' ', el('span', tag, cls='tag done')),
                           el('ol', *lis, cls='steps'), cls='answer'))

    def general(self, words=GENERAL_WORDS, name='General notes'):
        """The general-notes box: one note on the whole page, for an overall thought or "none of these".
        Every page gets one (Mark 11-29): call this to place it, else render() puts it just before the
        picks. Its words go back with the picks, as the note of item ALL."""
        box = self._general_box(words, name)
        return box if self.lineup else self.add(box)

    def _general_box(self, words=GENERAL_WORDS, name='General notes'):
        if self.general_ is not None:
            raise SystemExit('a page has one general-notes box')
        if GENERAL in dict(self.items_):
            raise SystemExit(f'item label {GENERAL} is the general-notes box\'s: give the item another label')
        self.general_ = el('section', el('h3', name.upper()), el('p', words), cls='kgeneral', data_item=GENERAL,
                           data_name=name, data_asks='', data_general=True)
        self.items_.append((GENERAL, name))
        return self.general_

    def _place_general(self):
        """The general-notes box where the page placed none: after the notes beside the picks, else just
        before the picks, else at the end. A size lineup has no page body, so its box sits in the SIZE CHANGES panel."""
        if self.general_ is not None or self.kind == 'report':
            return
        box = self._general_box()
        if self.lineup:
            return

        def find(host):
            for i, k in enumerate(host.kids):
                if isinstance(k, El) and k.attrs.get('class') == 'below':  # the notes beside the picks: last of them
                    return k.kids[0], len(k.kids[0].kids)
                if isinstance(k, El) and k.attrs.get('class') == 'picks':
                    return host, i
                if isinstance(k, El) and (got := find(k)):
                    return got
            return None
        host, i = find(self.root) or (self.root, len(self.root.kids))
        host.kids.insert(i, box)

    # ---- numbers
    def _bars(self, rows, good=False, title=None):
        top = max(abs(float(r[1])) for r in rows) or 1
        out = el('div', *([el('h5', title)] if title else []), cls='bars good' if good else 'bars')
        for r in rows:
            n, v = r[0], float(r[1])
            shown = r[2] if len(r) > 2 and r[2] is not None else r[1]
            out.add(el('div', el('span', n), el('div', el('i', style=f'--v:{round(100 * abs(v) / top)}%'), cls='bar'),
                       el('b', shown), cls='row', data_when=r[3] if len(r) > 3 else None))
        return out

    def bars(self, rows, good=False, title=None):
        """One number across options, a row each: (name, value[, words shown[, when]]); title heads the chart."""
        return self.add(self._bars(rows, good, title))

    def stats(self, head, rows, pick_rows=True):
        """A stat table. rows: (label, name, [value or (value, was), ...][, asks]); a value differing
        from its was shows "was → now", marked; pick_rows gives each labelled row Keep / Change / Drop."""
        body = el('tbody')
        for r in rows:
            label, name, vals = r[:3]
            tr = body.add(el('tr', el('th', name), data_item=label, data_asks=r[3] if len(r) > 3 else None))
            for v in vals:
                tr.add(el('td', v[0], data_was=v[1]) if isinstance(v, tuple) else el('td', v))
            if label:
                self.items_.append((label, name))
        return self.add(el('table', el('thead', el('tr', *[el('th', h) for h in head])), body, cls='stats',
                           data_pick_rows=pick_rows))

    # ---- pictures and motion
    def compare(self, before, after, labels=('TODAY', 'MOCK-UP'), w=1440):
        """A drag slider between two captures."""
        self._no_capture('compare (captures)')
        return self.add(el('div', img(before, alt=labels[0], w=w), img(after, alt=labels[1], w=w), cls='compare',
                           data_before=labels[0], data_after=labels[1]))

    def stills(self, shots):
        """A gallery that opens each still at 1:1. shots: (path, NAME, caption)."""
        self._no_capture('stills')
        return self.add(el('div', *[el('figure', el('img', alt=n, src=raw(f'@@IMG:{p}|w=720@@'), data_full=raw(f'@@IMG:{p}@@')),
                                       el('figcaption', el('b', n), c)) for p, n, c in shots], cls='stills'))

    def flip(self, strip, frames, fps, alt=''):
        """Real frames of the app (strip.py) played once at their own rate; Animate on its item plays it."""
        self._no_capture('flip (recorded frames)')
        return self.add(el('div', cls='flip', data_src=raw(f'@@IMG:{strip}|q=82@@'), data_frames=frames, data_fps=fps, data_alt=alt))

    def inset(self, shot=None, at=(0, 0), zoom=4, size='720x360', cap=None, live=False, stage=None, id=None):
        """A close-up of a capture round one stage spot; live=True follows the first stage (or stage="#id")
        every frame instead. A canvas.fx inside takes drawing over it."""
        if shot is not None:
            self._no_capture('inset(shot=...) (a capture)')
        box = el('div', cls='inset live' if live else 'inset', data_at=f'{at[0]},{at[1]}', data_zoom=zoom,
                 data_size=size, data_stage=stage, id=id)
        if not live:
            box.add(img(shot, png=True), el('canvas', cls='fx'))
        if cap:
            box.add(el('span', cap, cls='cap'))
        return self.add(box)

    # ---- the two phases (README: Two phases)
    def _no_capture(self, what):
        if self.phase == 'ideas':
            raise SystemExit(f'an Ideas page shows quick animations drawn in code, never {what}: a still of today\'s '
                             'screen goes under the ideas (group(screen=...) or idea(screen=...)); captures of new '
                             'looks, films and game renders wait for the Polish phase')

    def ideas(self, words=IDEAS_WORDS):
        """The Ideas box: the IDEAS bar, then one group() per question. group() makes it when the page has not."""
        if self.phase != 'ideas':
            raise SystemExit('ideas() is for an Ideas page: Page(..., phase="ideas"); a page with questions puts its '
                             'ideas in an ideation question (question(id, title, "ideation"))')
        if self.ideas_ is not None:
            raise SystemExit('an Ideas page has one ideas box')
        self.ideas_ = self.add(el('div', el('div', el('b', 'IDEAS'), el('span', words),
                                             el('button', 'SIDE BY SIDE', cls='kbtn kilayout', type='button',
                                                aria_pressed='false', title='Every idea at once, in a grid'),
                                             cls='kphase ideas'), cls='kideas'))
        return self.ideas_

    def group(self, label, question, why=None, cols=2, screen=None, size='1440x900', view=None):
        """One question the round decides: its ideas are variations of one thing, shown one at a time in one big
        view (r913: a grid did not show which ideas were variations of the same thing). A row of buttons above the
        view switches between them, TODAY first, and each idea's switch turns it on: the ideas left on are the ones
        to go with, more than one when they combine, and Keep today turns them all off. The question is an item of
        its own (label, its note line under the view) for a note on the thing as a whole. SIDE BY SIDE on the IDEAS
        bar shows every idea at once, cols across. label is short (Q1), question is what Mark decides, why what
        decides it. screen: a still of today's real screen that this group's ideas sit on, at size; view "x,y,w,h"
        shows only that part of it at 1:1 (the HUD corner an idea changes). today() and idea() after it land in
        this group."""
        box = self.ideas_ if self.ideas_ is not None else self.ideas()
        if any(g['label'] == label for g in self.groups_):
            raise SystemExit(f'two groups labelled {label}')
        if label in dict(self.items_):
            raise SystemExit(f'group {label}: an item already has that label')
        sec = box.add(el('section', el('h3', el('b', label, cls='kq'), question), cls='kigroup', id=f'kq-{label}',
                         data_item=label, data_name=question, data_asks=''))
        if why:
            sec.add(el('p', why, cls='why'))
        g = {'label': label, 'question': question, 'screen': screen, 'size': size, 'view': view,
             'switch': sec.add(el('div', cls='kiswitch', role='group', aria_label=f'{label}: the variations')),
             'grid': sec.add(el('div', cls='kigrid', style=f'--cols:{cols}')), 'ideas': 0}
        self.groups_.append(g)
        self.items_.append((label, question))
        return g['grid']

    def _group(self, what):
        if self.q_ is not None:
            if self.q_['state'] != 'ideation':
                raise SystemExit(f'{what} goes in an ideation question: {self.q_["id"]} is {self.q_["state"]}')
            return self.q_
        if self.qs_:
            raise SystemExit(f'{what} goes in an ideation question: call it right after question(id, title, "ideation")')
        if self.phase != 'ideas':
            raise SystemExit(f'{what} is for an Ideas page: Page(..., phase="ideas")')
        if not self.groups_:
            raise SystemExit(f'{what} goes in a group: call p.group("Q1", "the question it answers") first (r444: ideas '
                             'are grouped by the question they answer, never one big grid)')
        return self.groups_[-1]

    def _screen(self, g, draw, ui, screen, size, view, name, bar=False):
        """What an idea or today tile shows: a canvas drawn in code, or the real screen (a still of today under
        markup from the app's own classes, @@APP_CSS@@) with the draw function animating over it."""
        screen = screen if screen is not None else g['screen']
        size, view = size or g['size'], view if view is not None else g['view']
        if not screen and not ui:
            return el('canvas', cls='kidraw', data_draw=draw, aria_label=name)
        W, H = (int(n) for n in size.split('x'))
        x, y, w, h = (int(n) for n in view.split(',')) if view else (0, 0, W, H)
        mk = [m if isinstance(m, El) else raw(m) for m in ([ui] if isinstance(ui, (str, El)) else (ui or ()))]
        sv = el('div', *([img(screen, alt='', cls='bg')] if screen else []), el('div', *mk, cls='kui'),
                el('canvas', cls='kidraw', data_draw=draw, data_field=f'{W}x{H}', width=W, height=H, aria_label=name) if draw else None,
                cls='kview', style=f'--w:{W}px;--h:{H}px;left:{-x}px;top:{-y}px')
        return el('div', el('div', sv, cls='stage kistage', data_size=f'{w}x{h}'), cls='stagebox', data_nobar=not bar or None)

    def today(self, one, draw=None, ui=None, screen=None, size=None, view=None, kind=None, rows=None, tags=(), art=None):
        """The group's TODAY tile, first in its row: what the game does now, on the same screen as the ideas, to
        judge them against. No verdict: it is no option. kind='pitch' makes it a pitch card as idea() does."""
        g = self._group('today()')
        look = self._ideaface('today', 'What the game does now', one, draw, ui, screen, kind, rows, tags, art)
        if g['ideas'] or g.get('today'):
            raise SystemExit(f'today() comes first in group {g["label"]}, once')
        g['today'] = True
        show = el('button', el('span', 'TODAY', cls='ktag'), 'What it does now', cls='kishow', type='button',
                  data_show='today', aria_pressed='false')
        if 'id' in g:  # a question's TODAY is there to compare against: shown, never picked
            g['switch'].add(el('div', show, cls='kichip ktoday'))
        else:
            g['switch'].add(el('div', show, el('button', el('i'), 'Keep today', cls='kion kikeep', type='button',
                                               aria_pressed='false', title='None of these: keep what it does now'),
                               cls='kichip ktoday'))
        if look is not None:
            look[1].kids[0].kids[0].kids.insert(0, el('span', 'TODAY', cls='ktag'))
            return g['grid'].add(el('article', *look, cls='kitoday pitch' + (' noart' if look[0] is None else ''),
                                    data_show='today'))
        body = el('div', el('h3', el('span', 'TODAY', cls='ktag'), 'What the game does now'), el('p', one, cls='one'),
                  cls='body')
        return g['grid'].add(el('article', self._screen(g, draw, ui, screen, size, view, 'today'), body, cls='kitoday',
                                data_show='today'))

    def _ideaface(self, label, name, one, draw, ui, screen, kind, rows, tags, art):
        """An option that is not a drawing (r1105 F1): a pitch card, (its picture cell or None, its body), picked by the
        same chips; None for an option drawn in code. rows {What: words} (What / Get / Costs), tags (words, 'rec' |
        'big' | '') chips by the name, art a picture (a path, img(), or raw SVG)."""
        if kind is None:
            if draw is None:
                raise SystemExit(f'{label}: draw= names its Mock.ideas function (or kind="pitch" for a card)')
            if rows or tags or art is not None:
                raise SystemExit(f'{label}: rows=, tags= and art= are a pitch card\'s: kind="pitch"')
            return None
        if kind != 'pitch':
            raise SystemExit(f'{label}: kind is "pitch" or left out')
        if draw is not None or ui is not None or screen is not None:
            raise SystemExit(f'{label}: a pitch card is words and a picture (art=), never draw=, ui= or screen=')
        head = el('header', el('h3', name), *[el('span', t, cls='tag ' + c if c else 'tag') for t, c in tags])
        body = el('div', head, el('p', one, cls='one'), cls='body')
        if rows:
            body.add(el('dl', *[x for k, v in rows.items() for x in (el('dt', k), el('dd', v))]))
        a = None
        if art is not None:
            a = el('div', art if isinstance(art, (El, raw)) else img(art, alt=name, w=680), cls='art')
        return a, body

    def idea(self, label, name, one, draw=None, asks='clarify', ui=None, screen=None, size=None, view=None, kind=None,
             rows=None, tags=(), art=None):
        """One idea in the current group: its look over a gold label and name, one line, its switch (on or off) and the note
        line. draw names the page's Mock.ideas({K: (c, t, w, h, ui) => ...}) function, run every frame. Without a
        screen or ui it draws the whole picture on a 300 × 150 canvas. With them (or the group's screen) the card
        holds the real screen: screen a still of today, ui markup from the app's own classes laid over it in screen
        pixels, and draw animates a canvas over both at the screen's size (w × h); its ui argument is the markup's
        box, for moving or rewording the mock-up every frame. A UI idea is drawn this way, never in flat shapes.
        kind='pitch' (r1105 F1): a plan with nothing to draw is a pitch card in place of the drawing, art (a picture
        left, a still of today or a capture), the name with tags ((words, 'rec' | 'big' | '')), one line and rows
        ({'How': ..., 'Get': ..., 'Costs': ...}); the chips switch and pick it as any option."""
        g = self._group('idea()')
        if label in dict(self.items_):
            raise SystemExit(f'idea {label}: an item already has that label')
        look = self._ideaface(label, name, one, draw, ui, screen, kind, rows, tags, art)
        if look is None:
            face, cls = [self._screen(g, draw, ui, screen, size, view, f'{label} {name}'),
                         el('div', el('h3', name), el('p', one, cls='one'), cls='body')], 'kidea'
        else:
            face, cls = list(look), 'kidea pitch' + (' noart' if look[0] is None else '')
        if 'id' in g:  # an ideation question: its chip ends in POLISH or drop, set by pressing the chip it shows
            g['switch'].add(el('div', el('button', el('b', label, cls='ilabel'), name, el('span', 'drop', cls='kqtag'),
                                         cls='kishow', type='button', data_show=label, data_qpick=label,
                                         aria_pressed='false', aria_label=f'{label} {name}'), cls='kichip kqopt'))
            g['answers'].append((label, name))
        else:
            # Its pick is on (Yes) or off (No, once another idea of its question is on or Keep today is): the switch in
            # the row above the view sets it, so the seg itself stays hidden.
            face[1].add(el('div', _verdict_seg(label.lower(), ('Yes', 'No')), cls='pickrow', hidden=True))
            g['switch'].add(el('div', el('button', el('b', label, cls='ilabel'), name, cls='kishow', type='button',
                                         data_show=label, aria_pressed='false'),
                               el('button', el('i'), el('span', 'On', cls='kon'), el('span', 'Off', cls='koff'), cls='kion',
                                  type='button', data_on=label.lower(), aria_pressed='false',
                                  aria_label=f'Go with {label} {name}'), cls='kichip'))
        self.items_.append((label, name))
        g['ideas'] += 1
        return g['grid'].add(el('article', *face, cls=cls, data_item=label, data_asks=asks, data_show=label))

    # ---- questions (README: Questions)
    def question(self, id, title, state, why=None, answers=(), picked=None, choices=(), art=None, screen=None,
                 size='1440x900', view=None, did=None, new=False, suggest_close=None, shown=None, parts=(), ask=False):
        """One question the prototype settles, in its state on the card (r1021): the thread never moves a state
        itself, it builds each question as the board holds it. id is Q1, Q2... as the card numbers them; title is
        what Mark decides.
        - 'ideation': its options are the today() and idea() calls after it (TODAY first, then at least three
          ideas); each chip ends in POLISH or drop. why says what decides it.
        - 'polishing': answers, the one or two (id, name) Mark narrowed it to; choices, the finer choices beside the
          preview, each (id, title, [(option id, name)], picked option id or None for the first); the preview() calls
          after it give the picture for each combination. why says what to look for.
        - 'finalized': one line with the answer: answers (at least the one picked), picked [its id], art a small
          picture of it, choices as above with the picks he made.
        - 'closed': one struck line, why the reason it was closed.
        screen, size and view are an ideation question's still of today, as group() takes them.
        did is the thread's move on an open question since the last round, (head, why): head MOVED TO POLISHING,
        STAYS IN IDEATION or BACK TO IDEATION, why one sentence in Mark's terms; the line under the title says it,
        with Not what I meant. new draws the NEW chip (the board also marks it, from what changed since last round).
        suggest_close is the thread's proposal to close an open question that went out of date, one sentence of why in
        Mark's terms: the question stays at its state, folded to one line with Keep open, and his CONTINUE closes it
        unless he keeps it (r1095).
        shown is one line under the title on why the question is shown this way (SHOWN AS ..., r1105 H4): give it
        whenever the question holds more than option tiles and previews. parts are a polishing answer's parts, each
        (id, name, one line), judged Keep / Change / Drop beside the preview: any part on Change suggests POLISH MORE
        and greys BUILD, and BUILD is suggested only once every part is judged with none on Change (r1105 C1).
        ask=True marks a question the thread adds after the prototype's first round (report #885): the board takes a
        new question then only with ask: true on it and the page's ask (publish(slug, ask)) naming its id and why; it
        starts in ideation.
        The block it returns takes the question's own pickers (QBlock): q.row(), q.toggle(), q.range(), q.view(),
        q.tool(), and `with p.into(q):` a live stage beside them."""
        if self.phase:
            raise SystemExit('a page with questions has no phase: drop phase= (README: Questions)')
        if self.groups_:
            raise SystemExit('a page has either Ideas groups (phase="ideas") or questions, not both')
        if not re.fullmatch(r'Q[1-9][0-9]{0,2}', str(id)):
            raise SystemExit(f'question {id!r}: Q and its number on the card (Q1, Q2...)')
        if state not in QSTATES:
            raise SystemExit(f'question {id} state {state!r}: {", ".join(QSTATES)}')
        if any(q['id'] == id for q in self.qs_) or id in dict(self.items_):
            raise SystemExit(f'two questions or items labelled {id}')
        answers = [tuple(a) for a in answers]
        ids = [a for a, _ in answers]
        if len(set(ids)) != len(ids):
            raise SystemExit(f'question {id}: two answers with one id')
        chs = []
        for c in choices:
            cid, ctitle, opts, *pk = c
            opts = [tuple(o) for o in opts]
            if not opts:
                raise SystemExit(f'question {id} choice {cid}: no options')
            pk = pk[0] if pk and pk[0] is not None else opts[0][0]
            if pk not in [o for o, _ in opts]:
                raise SystemExit(f'question {id} choice {cid}: {pk!r} is not one of its options')
            chs.append({'id': cid, 'title': ctitle, 'options': opts, 'picked': pk})
        if len({c['id'] for c in chs}) != len(chs) or any(c['id'] == 'answer' for c in chs):
            raise SystemExit(f'question {id}: choice ids are unique and never "answer"')
        if did is not None:
            head, dwhy = did
            if head not in QDID:
                raise SystemExit(f'question {id} did: head is one of {", ".join(QDID)}')
            if QDID[head][0] != state:
                raise SystemExit(f'question {id} did: {head} leaves it in {QDID[head][0]}, not {state}')
            if not str(dwhy or '').strip():
                raise SystemExit(f'question {id} did: one sentence of why, in Mark\'s terms')
            did = {'head': head, 'why': str(dwhy).strip()}
        if suggest_close is not None:
            suggest_close = str(suggest_close).strip()
            if not suggest_close:
                raise SystemExit(f'question {id} suggest_close: one sentence of why it is out of date, in Mark\'s terms')
            if state not in ('ideation', 'polishing'):
                raise SystemExit(f'question {id} is {state}: suggest_close is for an open question')
            if did:
                raise SystemExit(f'question {id}: suggest_close takes no did= (a question you suggest closing makes no move)')
        if ask and state != 'ideation':
            raise SystemExit(f'question {id} ask=True: a question added after round 1 is new, so it starts in ideation')
        if shown is not None:
            shown = str(shown).strip()
            if not shown or len(shown) > QSHOWN_MAX:
                raise SystemExit(f'question {id} shown: one line on why it is shown this way, up to {QSHOWN_MAX} characters')
        pts = [tuple(x) for x in parts]
        if pts:
            if state != 'polishing':
                raise SystemExit(f'question {id} is {state}: parts= (Keep / Change / Drop) are a polishing answer\'s')
            pids = [x[0] for x in pts]
            if any(len(x) != 3 or not QKEY.fullmatch(str(x[0])) for x in pts) or len(set(pids)) != len(pids):
                raise SystemExit(f'question {id} parts: each (id, name, one line), ids unique, up to 12 letters, digits, dots or dashes')
        q = {'id': id, 'title': title, 'state': state, 'answers': answers, 'picked': [], 'choices': chs,
             'ideas': 0, 'previews': 0, 'prevs_': [], 'screen': screen, 'size': size, 'view': view, 'host': self.here,
             'did': did, 'new': bool(new), 'ask': bool(ask), 'suggest': suggest_close, 'shown': shown, 'parts': pts, 'views': [],
             'tools': [], 'optrow': None, 'look': el('div', cls='kqlookin'), 'ans': el('div', cls='kqansin')}
        word = QSTATES[state]
        mark = lambda: el('i', cls=f'qg q-{state}')
        newchip = lambda: el('i', 'NEW', cls='qnew') if new else None
        self.q_ = None
        if state in ('finalized', 'closed'):
            if state == 'closed' and (picked is not None or chs):
                raise SystemExit(f'question {id} is closed: it has no pick and no finer choices')
            if state == 'closed' and not why:
                raise SystemExit(f'question {id} is closed: why= says why, as the card holds it')
            if state == 'finalized':
                picked = list(picked) if picked else ids[:1] if len(ids) == 1 else []
                if len(picked) != 1 or picked[0] not in ids:
                    raise SystemExit(f'question {id} is finalized: picked=[its answer], one of answers')
                q['picked'] = picked
                name = dict(answers)[picked[0]]
                more = ''.join(f' · {c["title"].lower()} {dict(c["options"])[c["picked"]]}' for c in chs)
                ans = el('span', el('b', picked[0]), name + more, cls='ans')
            else:
                ans = el('span', f'{word}: {why}', cls='ans')
            if did:
                raise SystemExit(f'question {id} is {state}: did= is for an open question the thread moved or kept')
            if pts:
                raise SystemExit(f'question {id} is {state}: parts= are a polishing answer\'s')
            line = QBlock('div', mark(), el('b', id, cls='kq'), newchip(), el('span', title, cls='t'),
                          img(art, alt='', w=256) if art and state == 'finalized' else None, ans,
                          el('button', 'Reopen', cls='qlink', type='button', data_qact='reopen'),
                          cls=f'kqb qline q-{state}', id=f'kq-{id}', data_q=id, data_qstate=state,
                          data_qpicked=' '.join(q['picked']))
            line.page, line.q = self, q
            q['el'] = self.add(line)
            self.qs_.append(q)
            return q['el']
        head = el('div', el('span', mark(), word, cls=f'qst q-{state}'), newchip(), el('span', cls='qmeta'), cls='qhd')
        sec = QBlock('section', head, el('h3', el('b', id, cls='kq'), title), cls=f'kqb q-{state}', id=f'kq-{id}',
                     data_q=id, data_qstate=state, data_item=id, data_name=title, data_asks='', data_qsuggest=suggest_close)
        sec.page, sec.q = self, q
        self.add(sec)
        if shown:
            sec.add(el('p', el('b', 'SHOWN AS'), el('span', shown, cls='w'), cls='kqshown'))
        if suggest_close:
            sec.add(el('p', el('b', 'THREAD SUGGESTS CLOSING'), el('span', suggest_close, cls='w'), cls='kqsugl'))
        if did:
            sec.add(el('div', el('b', did['head']), el('span', did['why'], cls='w'),
                       el('button', 'Not what I meant', cls='qback', type='button', data_qback=QDID[did['head']][1]),
                       cls='kqdid' + (' mv' if did['head'] != 'STAYS IN IDEATION' else '')))
        if why:
            sec.add(el('p', why, cls='why'))
        q['el'], q['meta'] = sec, head.kids[-1]
        if state == 'ideation':
            if answers or picked:
                raise SystemExit(f'question {id} is in ideation: its options are the idea() calls after it (or '
                                 'q.row("answer", ...)), and nothing is picked yet')
            for c in chs:
                q['ans'].add(el('div', el('span', c['title']), el('div', *[
                    el('button', n, type='button', data_qo=o, aria_pressed=str(o == c['picked']).lower())
                    for o, n in c['options']], cls='seg kqseg', data_qc=c['id'], data_qtitle=c['title']), cls='kqch'))
            q['switch'] = sec.add(el('div', cls='kiswitch', role='group', aria_label=f'{id}: the options'))
            q['count'] = sec.add(el('p', cls='kqcount'))
            q['grid'] = sec.add(el('div', cls='kigrid'))
        else:
            if not 1 <= len(answers) <= QPOLISH_MAX:
                raise SystemExit(f'question {id} is polishing: answers are the one or two it was narrowed to')
            q['picked'] = ids
            box = el('div', el('span', 'ANSWER'), el('div', *[
                el('button', el('b', a), n, type='button', data_qo=a, aria_pressed=str(i == 0).lower())
                for i, (a, n) in enumerate(answers)], cls='seg kqseg', data_qc='answer'), cls='kqch')
            rows = [el('div', el('span', c['title']), el('div', *[
                el('button', n, type='button', data_qo=o, aria_pressed=str(o == c['picked']).lower())
                for o, n in c['options']], cls='seg kqseg', data_qc=c['id'], data_qtitle=c['title']), cls='kqch')
                for c in chs]
            q['prevs'] = el('div', cls='kqprevs')
            q['chs'] = el('div', box, *rows, cls='kqchs')
            if pts:
                q['chs'].add(el('div', el('span', 'PARTS OF THIS ANSWER'), *[
                    el('div', el('b', pid, cls='ilabel'), el('h4', pname), el('p', one, cls='w'),
                       el('div', *[el('button', w, type='button', data_v=v, aria_pressed='false') for v, w in QVERDICTS],
                          cls='seg kqverd', data_qverd=pid, role='group', aria_label=f'{pid} {pname}: keep, change or drop'),
                       cls='kqpt') for pid, pname, one in pts], cls='kqch kqparts'))
            sec.add(el('div', el('div', q['prevs'], el('p', cls='kqshow'), cls='kqview'), q['chs'], cls='kqside'))
        q['base'] = len(sec.kids)
        self.items_.append((id, title))
        self.qs_.append(q)
        self.q_ = q
        return sec

    def preview(self, shot=None, answer=None, when=None, ui=None, draw=None, screen=None, size='1440x900', view=None,
                cap=None, before=None, insets=(), extra=(), live=None):
        """One picture of the polishing question above it: the real look of answer (its id) with the finer choices
        in when ({choice id: option id}); either left out means any. The preview shows the picture made for what is
        lit, else the one closest to it. shot is a render or capture; or real UI as an idea draws it: ui markup from
        the app's own classes over the still screen, draw animating it. A shot that is a film (.mp4, .webm) plays
        looping and muted in place of a picture. A shot with a capture record beside it
        (<shot>.real.json, which the capture step writes: macq.py fetch, the page-capture helper) gets the stamp
        under it naming its kind, and meta() carries the record; with none it has no stamp, and the board refuses it.
        Its tools (r1105 D1), a strip of tabs over the picture, one at a time: before, a stamped capture of today, makes
        AGAINST TODAY (the compare slider, TODAY against THIS ROUND); insets, [(at (x, y) in the shot's pixels, zoom,
        cap)], CLOSE-UPS of the shot; extra, stamped stills (a path or (path, caption)), MORE ANGLES. A film gets play,
        pause and a scrub line. live is UI markup (the app's own classes, in the shot's pixels, `when=` on its parts
        to follow the question's picks) drawn live over shot, a stamped capture of the screen it sits on (r1105 E1):
        stamped LIVE · OVER A <its kind>, and draw may animate it. Every picture in it needs its capture record."""
        if cap is not None:
            raise SystemExit('preview(cap=) is gone: the stamp under a preview comes from its capture record, '
                             '<shot>.real.json (README: Questions)')
        q = self.q_
        if q is None or q['state'] != 'polishing':
            raise SystemExit('preview() goes in a polishing question: call it right after question(id, title, "polishing")')
        if answer is not None and answer not in [a for a, _ in q['answers']]:
            raise SystemExit(f'preview of {q["id"]}: {answer!r} is not one of its answers')
        cond = [f'answer={answer}'] if answer else []
        for k, v in (when or {}).items():
            c = next((c for c in q['choices'] if c['id'] == k), None)
            if c is None or v not in [o for o, _ in c.get('options', ())]:
                raise SystemExit(f'preview of {q["id"]}: {k}={v} is not one of its finer choices')
            cond.append(f'{k}={v}')
        rec, film = None, bool(shot) and Path(shot).suffix.lower().lstrip('.') in VIDEO_EXTS
        where = f'preview of {q["id"]}'
        if live is not None:
            if not shot or film:
                raise SystemExit(f'{where}: live= draws UI over a stamped capture of its screen, shot= a picture (never a '
                                 'film: a world look, a film or a render stays a capture)')
            if ui is not None or screen is not None:
                raise SystemExit(f'{where}: live= is the markup and shot= the screen under it; no ui= or screen=')
            rec = self._needs_record(shot, f'{where}: live= over {shot}')
            if rec and rec['kind'] == 'game-film':
                raise SystemExit(f'{where}: live= goes over a still capture, not a game film')
            if before is not None or insets:
                raise SystemExit(f'{where}: a live preview takes no AGAINST TODAY or CLOSE-UPS (they would show the '
                                 'capture without the live UI); extra= stills are fine')
            node = self._screen(q, draw or '', live, shot, size, view, q['id'], bar=True)
        elif shot and film:
            build_media_type(shot, video=True)
            node, rec = el('video', src=raw(f'@@VID:{shot}@@'), autoplay=True, loop=True, muted=True, playsinline=True,
                           aria_label=f'{q["id"]} {" ".join(cond)}'), self._record(shot)
        elif shot:
            node, rec = img(shot, alt=f'{q["id"]} {" ".join(cond)}'), self._record(shot)
        elif ui or draw:
            node = self._screen(q, draw or '', ui, screen, size, view, q['id'])
        else:
            raise SystemExit(f'{where}: a shot, or ui markup over a screen')
        tools = []  # (tab key, TAB WORDS, label over it, pane)
        extras = {}
        if before is not None:
            if not shot or film:
                raise SystemExit(f'{where}: before= is compared with a picture shot= (a film has no compare line)')
            brec = self._needs_record(before, f'{where}: before={before}')
            extras['before'] = self._shotrec(before, brec)
            tools.append(('today', 'AGAINST TODAY', 'AGAINST TODAY · DRAG THE LINE', el(
                'div', img(before, alt='TODAY'), img(shot, alt='THIS ROUND'), cls='compare', data_before='TODAY',
                data_after='THIS ROUND'), el('p', el('b', 'TODAY'), el('b', QKINDS[brec['kind']]), cls='kqstamp kqtoday') if brec else None))
        if insets:
            if not shot or film:
                raise SystemExit(f'{where}: insets= are close-ups of a picture shot=')
            boxes, ins = [], []
            for x in insets:
                at, zoom, *rest = x
                cap_ = rest[0] if rest else None
                if len(at) != 2 or not zoom or zoom <= 1:
                    raise SystemExit(f'{where}: an inset is ((x, y) in the shot\'s pixels, zoom over 1, caption)')
                ins.append({'at': [int(at[0]), int(at[1])], 'zoom': zoom, 'cap': cap_})
                boxes.append(el('div', img(shot, png=True), el('canvas', cls='fx'),
                                el('span', f'{cap_} at {zoom:g} ×' if cap_ else f'at {zoom:g} ×', cls='cap'),
                                cls='inset', data_at=f'{int(at[0])},{int(at[1])}', data_zoom=zoom, data_size='960x540'))
            extras['insets'] = ins
            tools.append(('close', 'CLOSE-UPS', 'CLOSE-UPS', el('div', *boxes, cls='kqcloses')))
        if extra:
            figs, recs = [], []
            for x in extra:
                path, words = (x, '') if isinstance(x, (str, Path)) else tuple(x)
                xrec = self._needs_record(path, f'{where}: extra={path}')
                recs.append(self._shotrec(path, xrec))
                figs.append(el('figure', img(path, alt=words or Path(str(path)).stem, data_full=None),
                               el('figcaption', el('b', QKINDS[xrec['kind']], cls='kqst') if xrec else None, words)))
            extras['extra'] = recs
            tools.append(('more', 'MORE ANGLES', 'MORE ANGLES · TAP ONE FOR 1:1', el('div', *figs, cls='stills kqangles')))
        q['previews'] += 1
        q['prevs_'].append({'src': str(shot) if shot else None, 'answer': answer, 'when': dict(when or {}),
                            **({k: rec.get(k) for k in ('kind', 'sha256', 'by', 't')} if rec else {'kind': None}),
                            **({'live': True} if live is not None else {}), **extras})
        if live is not None and rec:
            stamp = el('p', el('b', 'LIVE', cls='kqlive1'), el('b', 'OVER A ' + QKINDS[rec['kind']].lstrip('✓ ')),
                       cls='kqstamp')
        else:
            stamp = el('p', el('b', QKINDS[rec['kind']]), cls='kqstamp') if rec else None
        if tools:
            strip = el('div', el('button', 'THIS ROUND', type='button', data_qtool='round', aria_pressed='true'),
                       *[el('button', w, type='button', data_qtool=k, aria_pressed='false') for k, w, *_ in tools],
                       cls='kqtools', role='group', aria_label=f'{q["id"]}: the preview\'s tools')
            panes = [el('div', node, stamp, cls='kqtp', data_qtp='round')]
            for k, _, lab, *pane in tools:
                panes.append(el('div', el('p', lab, cls='kqlab'), *pane, cls='kqtp', data_qtp=k, hidden=True))
            return q['prevs'].add(el('div', strip, *panes, cls='kqprev kqtooled', data_qwhen=' '.join(cond),
                                     data_qkind=rec['kind'] if rec else None, data_qlive=live is not None or None))
        return q['prevs'].add(el('div', node, stamp, cls='kqprev', data_qwhen=' '.join(cond),
                                 data_qkind=rec['kind'] if rec else None, data_qlive=live is not None or None))

    def _needs_record(self, shot, what):
        """A picture a preview's tools or live UI stand on: its capture record, or a refusal (every picture in a
        preview is a real capture, r1105)."""
        if not shot or Path(str(shot)).suffix.lower().lstrip('.') in VIDEO_EXTS:
            raise SystemExit(f'{what}: a picture (png, jpg, webp), not a film')
        rec = self._record(shot)
        if rec is None and (self.assets / shot).is_file():
            raise SystemExit(f'{what}: no capture record ({shot}.real.json, written by the capture step): every picture '
                             'in a preview is a real capture with its record')
        return rec  # None only while the picture is not there yet (a starter written without its shots)

    def _shotrec(self, shot, rec):
        """A tool picture's entry in the upload: a preview record's shape ({file, src, kind, sha256, by, t})."""
        return {'file': None, 'src': str(shot), **({k: rec.get(k) for k in ('kind', 'sha256', 'by', 't')} if rec else {'kind': None})}

    def _record(self, shot):
        """The capture record beside a preview's shot, checked against the shot's bytes, or None."""
        path = self.assets / shot
        side = next((x for x in (path.with_name(path.name + '.real.json'), path.with_suffix('.real.json')) if x.is_file()),
                    None)
        if side is None:
            return None
        try:
            rec = json.loads(side.read_text())
        except ValueError as e:
            raise SystemExit(f'{side}: not a capture record ({e})')
        if not isinstance(rec, dict) or rec.get('kind') not in QKINDS:
            raise SystemExit(f'{side}: kind is one of {", ".join(QKINDS)}')
        if rec.get('sha256') != hashlib.sha256(path.read_bytes()).hexdigest():
            raise SystemExit(f'{side} records another picture than {shot}: capture it again')
        return rec

    def _questions(self):
        """Once, before the page is drawn: the state chips over the first question, Add a question after the last,
        the counts each question shows and the h1's line."""
        if not self.qs_ or self.qdone:
            return
        for q in self.qs_:
            if q['state'] == 'ideation' and not QIDEAS_MIN <= q['ideas'] <= QIDEAS_MAX:
                raise SystemExit(f'question {q["id"]} is in ideation with {q["ideas"]} ideas: give it {QIDEAS_MIN} to {QIDEAS_MAX}')
            if q['state'] == 'polishing' and not q['previews'] and not q['tools']:
                raise SystemExit(f'question {q["id"]} is polishing with no preview(): show each answer in the real look '
                                 '(or put the tool that is its answer in it, q.tool())')
        self.qdone = True
        for q in self.qs_:
            self._qlayout(q)
        for q in self.qs_:
            if q['state'] == 'ideation':
                q['meta'].add(f'{q["ideas"]} quick options')
            elif q['state'] == 'polishing':
                n = len(q['answers'])
                q['meta'].add(f'narrowed to {n}, in the real look' if n > 1 else 'one answer, in the real look')
        first, last = self.qs_[0], self.qs_[-1]
        chips = el('nav', *[el('a', el('i', cls=f'qg q-{q["state"]}'), el('b', q['id']), ' ', QSTATES[q['state']],
                                el('i', 'NEW', cls='qnew') if q['new'] else None, href=f'#kq-{q["id"]}', data_qgo=q['id'], cls=f'q-{q["state"]}') for q in self.qs_],
                   cls='kqchips', aria_label='The questions')
        h = first['host']
        h.kids.insert(h.kids.index(first['el']), chips)
        h = last['host']
        h.kids.insert(h.kids.index(last['el']) + 1, el(
            'div', el('input', type='text', data_qadd=True, placeholder='Something else this prototype should settle?',
                      aria_label='A question to add'),
            el('button', 'Add a question', cls='kbtn', type='button', data_qact='add'), el('span', cls='ok'),
            cls='kqadd'))
        if self.sub is None:
            n = lambda *s: sum(q['state'] in s for q in self.qs_)
            o, f = n('ideation', 'polishing'), n('finalized')
            line = (f'ROUND {self.round_n} · ' if self.round_n is not None else '') + \
                f'{o} QUESTION{"S" * (o != 1)} OPEN · {f} {QSTATES["finalized"].upper()}'
            self.h1.add(el('small', line))

    def _qlayout(self, q):
        """An open question's own pickers in their places (r1105): ideation with rows or setters puts its stage (what
        `p.into(q)` added, or its option tiles) left and YOUR ANSWER right (Mark's A2), LOOKING AT under the stage;
        polishing keeps its rows beside the preview and puts LOOKING AT under both. Its tools go after, full width."""
        if q['state'] not in ('ideation', 'polishing'):
            return
        sec = q['el']
        look = el('div', el('p', el('b', 'LOOKING AT'), ' · changes the view, never your answer', cls='kqlab'), q['look'],
                  cls='kqlook') if q['views'] else None
        if q['state'] == 'polishing' and not q['previews']:
            # A question whose tool is its answer has no picture: its view goes, and with one answer and nothing else
            # beside it, the answer's column hides too (Mark's M1 capture); the kit still reads the lit answer there.
            side = next(k for k in sec.kids if isinstance(k, El) and k.attrs.get('class') == 'kqside')
            side.kids.pop(0)
            side.attrs['class'] = 'kqside kqside-one'
            if len(q['answers']) == 1 and len(q['chs'].kids) == 1:
                side.attrs['hidden'] = True
        at, put = q['base'], [look]
        if q['state'] == 'ideation' and (q['optrow'] or q['ans'].kids or q['views']):
            extra = sec.kids[at:]
            tiles = [q['switch'], q['count'], q['grid']]
            at = sec.kids.index(q['switch'])
            sec.kids[at:] = []
            if q['optrow']:
                q['ans'].kids.insert(0, q['optrow'])
            ans = el('div', el('p', el('b', 'YOUR ANSWER'), cls='kqlab'), q['ans'], cls='kqans') if q['ans'].kids else None
            stage = el('div', *([] if q['optrow'] else tiles), *extra, cls='kqstg')
            put = [el('div', stage, ans, look, cls='kqlive' + (' kqlive-ans' if ans else ''))]
        sec.kids[at:at] = [k for k in [*put, *q['tools']] if k is not None]

    def _detach(self, node):
        """Take node out of wherever on the page it was added."""
        for e in self.root.walk():
            if any(k is node for k in e.kids):
                e.kids[:] = [k for k in e.kids if k is not node]
                return

    def questions(self):
        """The questions as page.json and the upload carry them (r1021 contract): id, title, state, answers,
        picked and choices, each as the card stores it; a polishing question's previews, each {file (its uploaded name
        under files/, once bundle() ran), src (the shot as given to preview()), answer, when, kind, sha256, by, t} from
        its capture record (kind None with no record; sha256 is the source shot's, as the record has it, since the
        upload re-encodes pictures); did and new where given (r1043 contract); suggest_close, the thread's why, where
        given (r1095). r1105: a toggle or range choice carries its kind (a pick none), a range {min, max, step, unit,
        today} and a number picked in place of options; views [{key, label, options, picked}], parts [{id, name, one}]
        and shown where given; tools, the parts of the tools open in it (mix, sizes, costs:ID), which stand in for a
        polishing question's previews."""
        def choice(c):
            if c.get('kind') == 'range':
                return {k: c[k] for k in ('id', 'title', 'kind', 'min', 'max', 'step', 'unit', 'today', 'picked')}
            return {'id': c['id'], 'title': c['title'], **({'kind': c['kind']} if c.get('kind') else {}),
                    'options': [{'id': o, 'name': n} for o, n in c['options']], 'picked': c['picked']}
        return [{'id': q['id'], 'title': q['title'], 'state': q['state'],
                 'answers': [{'id': a, 'name': n} for a, n in q['answers']], 'picked': list(q['picked']),
                 'choices': [choice(c) for c in q['choices']],
                 **({'views': [{'key': v['key'], 'label': v['label'], 'options': [{'id': o, 'name': n} for o, n in v['options']],
                                'picked': v['picked']} for v in q['views']]} if q['views'] else {}),
                 **({'parts': [{'id': i, 'name': n, 'one': o} for i, n, o in q['parts']]} if q['parts'] else {}),
                 **({'tools': [t.attrs['data_qpart'] for t in q['tools']]} if q['tools'] else {}),
                 **({'shown': q['shown']} if q['shown'] else {}),
                 **({'previews': [self._prevout(v) for v in q['prevs_']]}
                    if q['state'] == 'polishing' else {}),
                 **({'did': q['did']} if q['did'] else {}), **({'new': True} if q['new'] else {}),
                 **({'suggest_close': q['suggest']} if q['suggest'] else {}), **({'ask': True} if q['ask'] else {})}
                for q in self.qs_]

    def _prevout(self, v):
        """One preview as the upload carries it: each picture's file is its uploaded name, once bundle() ran."""
        f = lambda r: {**r, 'file': self.picnames_.get(r['src'])}
        out = {'file': self.picnames_.get(v['src']) if v['src'] else None, **v}
        if 'before' in out:
            out['before'] = f(out['before'])
        if 'extra' in out:
            out['extra'] = [f(r) for r in out['extra']]
        return out

    def kept(self, kept, dropped=(), notes='', rounds=None):
        """The KEPT FROM IDEAS box under the POLISH bar, on every Polish round: kept and dropped are
        (label, name) from the Ideas phase, notes the reviewer's words on them, rounds how many Ideas
        rounds it took. Back to Ideas in it asks the board to put the card back in the Ideas half."""
        if self.phase != 'polish':
            raise SystemExit('kept() is for a Polish page: Page(..., phase="polish")')
        if self.kept_ is not None:
            raise SystemExit('a Polish page has one kept box')
        head = 'KEPT FROM IDEAS' + (f' · {rounds} ROUND{"S" if rounds != 1 else ""}' if rounds else '')
        ul = el('ul', *[el('li', el('b', lab), ' ', n) for lab, n in kept],
                *[el('li', el('s', f'{lab} {n}'), ' dropped', cls='gone') for lab, n in dropped])
        p = el('p', *([f'Your notes: {notes}'] if notes else []),
               el('button', 'Back to Ideas', cls='kback', type='button', data_back='ideas'), el('span', cls='ok'))
        self.kept_ = el('div', el('h4', head), ul, p, cls='kkept')
        bar = next(i for i, k in enumerate(self.root.kids) if isinstance(k, El) and 'kphase' in k.attrs.get('class', ''))
        self.root.kids.insert(bar + 1, self.kept_)
        return self.kept_

    def _phase_check(self):
        if self.phase == 'ideas':
            n = sum(1 for e in self.root.walk() if e.attrs.get('class') == 'kidea')
            if n < IDEAS_MIN:
                raise SystemExit(f'an Ideas page has at least {IDEAS_MIN} ideas a round: this one has {n}')
            if lone := [g['label'] for g in self.groups_ if not g['ideas']]:
                raise SystemExit(f'group {", ".join(lone)} has no ideas')
            if len(self.groups_) > 1 and not any('kiqs' in k.attrs.get('class', '') for k in self.ideas_.kids
                                                 if isinstance(k, El)):
                self.ideas_.kids.insert(1, el('nav', *[el('a', el('b', g['label']), ' ', g['question'],
                                                           href=f'#kq-{g["label"]}') for g in self.groups_], cls='kiqs'))
        if self.phase == 'polish' and self.kept_ is None:
            raise SystemExit('a Polish page shows what was kept from Ideas: call kept(kept, dropped, notes, rounds)')

    # ---- the starters' components
    def sprites(self, path='sprites.json', id='sprites'):
        """A project's baked sprites (sprites.json) for Mock.sprites / Mock.sprite on any canvas."""
        return self.add(el('script', raw(f'@@FILE:{path}@@'), type='application/json', id=id))

    def sounds(self, clips):
        """Sound clips for Mock.sound.play(name): clips is {name: path} to .m4a, .mp3, .ogg or .wav files.
        Standalone they are inlined; hosted, publish() uploads each as a file beside the page, so clips
        no longer count against the board's page cap."""
        for path in clips.values():
            build_media_type(path)
        self.sounds_.update(clips)
        body = raw(json.dumps({k: f'@@SND:{v}@@' for k, v in self.sounds_.items()}).replace('</', '<\\/'))
        if self.sound_el is None:  # one #mock-sounds for every call, the mixer's clips among them
            self.sound_el = self.add(el('script', type='application/json', id='mock-sounds'))
        self.sound_el.kids = [body]
        return self.sound_el

    def videos(self, clips):
        """Videos for Mock.video(name): clips is {name: path} to .mp4 or .webm files (H.264 .mp4 plays everywhere,
        Safari too). Standalone they are inlined; hosted, publish() uploads each as a file beside the page (8 MB
        each at most), served with byte ranges so the reviewer can seek."""
        self._no_capture('videos (a film)')
        for path in clips.values():
            build_media_type(path, video=True)
        self.videos_.update(clips)
        body = raw(json.dumps({k: f'@@VID:{v}@@' for k, v in self.videos_.items()}).replace('</', '<\\/'))
        if self.video_el is None:  # one #mock-videos for every call, a mixer's video among them
            self.video_el = self.add(el('script', type='application/json', id='mock-videos'))
        self.video_el.kids = [body]
        return self.video_el

    def costs(self, data, id='chart', src='costs', item=None, name=None):
        """A cost chart: data is the chart's JSON (a dict, or a path to a .json file); item labels it."""
        self.part('COSTS')
        body = raw(f'@@FILE:{data}@@') if isinstance(data, (str, Path)) else raw(json.dumps(data).replace('</', '<\\/'))
        box = self.add(el('div', cls='costchart', id=id, data_src=src, data_item=item, data_name=name))
        self.add(el('script', body, type='application/json', id=src))
        if item:
            self.items_.append((item, name or (data.get('title', '') if isinstance(data, dict) else '')))
        return box

    def mixer(self, groups, start=None, xfade=0.27, master=80, id='mix', label='SOUND MIX', video=None):
        """A sound mixer (README: Sound mixer). groups: [{id, name, event, tracks}], each group tied to a game event
        {name, lead, start, end, after (s), hold (the game decides its length), why: {lead|start|end|after: what fires
        it}}; tracks: [{id, clip (a path), name, at (s), len (s; longer than the clip loops it; default the clip),
        vol (0-100), lock (None or the trigger point it is held until), fi, fo (fade in and out, s)}]. Track ids are
        unique across the mixer. start: a mix a send carried (a dict, or a path to its .json) to open on; xfade: the
        loop crossfade (s); master: the master level. Each clip's waveform is baked here with ffmpeg (a hosted page
        can't read a clip's bytes) and the clips go through sounds(). The mix is the page's hosted part `mix`
        (`mix:ID` for a second mixer), labelled label. video: a recording of the game to play in step with the
        playhead, a path to an H.264 .mp4 (or {'clip': path, 'name': words}); it goes through videos(), and its
        VIDEO row's thumbnails are baked here with ffmpeg (README: Sound mixer)."""
        self.part('MIXER')
        if video is not None:
            self._no_capture('a mixer video (a film)')
        n = sum(1 for e in self.root.walk() if e.attrs.get('class') == 'mx')
        gids, tids, clips, data = set(), set(), {}, {'rate': PEAK_RATE, 'xfade': xfade, 'master': master, 'groups': []}
        for g in groups:
            ev = dict(g['event'])
            if g['id'] in gids:
                raise SystemExit(f'mixer: group {g["id"]} twice')
            gids.add(g['id'])
            if not ev['lead'] <= ev['start'] <= ev['end'] <= ev['after']:
                raise SystemExit(f'mixer: {g["id"]} {ev["name"]} needs lead <= start <= end <= after')
            out = {'id': g['id'], 'name': g['name'], 'event': {k: ev.get(k) for k in ('name', 'lead', 'start', 'end', 'after')}, 'tracks': []}
            out['event'].update(hold=bool(ev.get('hold')), why=dict(ev.get('why') or {}))
            for t in g['tracks']:
                if t['id'] in tids:
                    raise SystemExit(f'mixer: track {t["id"]} twice (track ids are unique across the mixer)')
                tids.add(t['id'])
                if t.get('lock') not in (None, 'lead', 'start', 'end', 'after'):
                    raise SystemExit(f'mixer: {t["id"]} lock {t["lock"]!r}: None or lead, start, end, after')
                build_media_type(t['clip'])
                d, pk = clip_peaks(self.assets / t['clip'])
                clips[str(t['clip'])] = t['clip']
                out['tracks'].append({'id': t['id'], 'clip': str(t['clip']), 'name': t['name'], 'dur': d, 'peaks': pk,
                                      'at': t.get('at', 0), 'len': t.get('len') or d, 'vol': t.get('vol', 100),
                                      'lock': t.get('lock'), 'fi': t.get('fi', 0), 'fo': t.get('fo', 0)})
            data['groups'].append(out)
        if start is not None:
            data['start'] = start if isinstance(start, dict) else json.loads((self.assets / start).read_text())
        self.sounds(clips)
        if video is not None:
            v = video if isinstance(video, dict) else {'clip': video}
            build_media_type(v['clip'], video=True)
            info = video_info(self.assets / v['clip'])
            strip, n, step = video_thumbs(self.assets / v['clip'], info['len'])
            vname = f'{id}-video'
            self.videos({vname: v['clip']})
            data['video'] = dict(info, video=vname, name=v.get('name') or Path(v['clip']).stem,
                                 thumbs=f'@@IMG:{strip}|q=80@@', n=n, step=step)
        src = f'{id}-data'
        box = self.add(el('div', cls='mx', id=id, data_src=src, data_part='mix' if not n else f'mix:{id}', data_label=label))
        self.add(el('script', raw(json.dumps(data, separators=(',', ':')).replace('</', '<\\/')), type='application/json', id=src))
        return box

    def perf(self, data, logs=None, passes=()):
        """A perf comparison: data is the JSON (targets, pairs); logs {script id: log path} for the
        pairs' runs; passes: (log path, scene name, where measured) pass-skip sweeps. Scene rows are
        items S1, S2... in data order."""
        self.part('PERF')
        self.add(el('div', cls='ptargets'), el('div', id='perfTiles'))
        self.h2('EVERY SCENE')
        self.add(el('div', id='perfTable'))
        self.h2('ONE SCENE, FRAME BY FRAME')
        self.add(el('div', cls='controls', id='perfPicks'), el('div', id='perfDetail'))
        if passes:
            self.h2('WHERE THE TIME GOES')
            self.add(el('div', id='perfPasses'))
        self.add(el('script', raw(json.dumps(data, indent=1).replace('</', '<\\/')), type='application/json', id='perf'))
        for sid, path in (logs or {}).items():
            self.add(el('script', raw(f'@@FILE:{path}@@'), type='text/plain', cls='perflog', id=sid))
        for path, scene, measured in passes:
            self.add(el('script', raw(f'@@FILE:{path}@@'), type='text/plain', cls='perfpasses', data_scene=scene, data_measured=measured))
        for i, pr in enumerate(data.get('pairs', [])):
            self.items_.append((pr.get('item') or f'S{i + 1}', pr.get('scene', '')))

    def sizes(self, words, sprites='sprites.json', heading='SIZE LINEUP'):
        """A size lineup: the whole page is every item at true scale (README: Size lineups). It takes
        the place of every other component; words is the line under the heading. Put in a question instead,
        q.tool(p.sizes(...)), it is a box inside that question and the page keeps its body (README: Questions)."""
        if self.lineup or self.lineup_q:
            raise SystemExit('a page has one size lineup')
        self.part('SIZES')
        self.lineup = (words, sprites, heading)
        n = len(self.items_)
        try:
            d = json.loads((self.assets / sprites).read_text())
            self.items_ += [(i['id'], ' · '.join(x for x in (i.get('name'), i.get('use')) if x)) for i in d.get('items', [])]
        except (OSError, ValueError, KeyError):
            pass  # bundle() reads the file again and fails there with the reason
        self.lineup_items = self.items_[n:]
        return el('div', cls='szq', data_part='sizes', data_label='SIZES')

    def _lineup_in(self, box):
        """The lineup as a box inside a question (q.tool): no page of its own, so its sprites are not page items (their
        labels would take a question's answer ids) and the page's own copy box carries its changes."""
        words, sprites, heading = self.lineup
        self.lineup, self.lineup_q = None, True
        self.items_ = [i for i in self.items_ if i not in self.lineup_items]
        self.lineup_items = []
        zoom = el('div', el('button', '−', cls='kbtn', id='zout', type='button', aria_label='Zoom out'), el('output', id='zread'),
                  el('button', '+', cls='kbtn', id='zin', type='button', aria_label='Zoom in'),
                  el('button', 'FIT ALL', cls='kbtn', id='zfit', type='button'),
                  el('button', 'Names', cls='tog', id='znames', type='button', aria_pressed='true'), cls='szoom', role='group', aria_label='View')
        dock = el('section', el('div', el('b', cls='ilabel'), el('div', el('h2', id='sname'), el('div', cls='suse', id='suse')), cls='shead'),
                  el('div', el('input', id='sk', type='range', min='-200', max='200', step='1', value='0', aria_label='Size, ×¼ to ×4'),
                     el('input', id='slen', type='number', min='0.1', step='0.1', aria_label='Length in world units'), cls='srow'),
                  el('div', id='snums'),
                  el('div', el('button', cls='kbtn', id='ssame', type='button', hidden=True), el('button', cls='kbtn', id='smatch', type='button', hidden=True),
                     el('button', 'Add on tap', cls='tog', id='smulti', type='button', aria_pressed='false'), cls='srow', id='smrow'),
                  el('div', el('button', 'RESET', cls='kbtn', id='sreset', type='button'), el('button', 'HIDE ITEM', cls='kbtn', id='shideit', type='button'),
                     el('button', 'CLOSE', cls='kbtn', id='sclose', type='button', style='margin-left:auto'), cls='srow'),
                  cls='sfloat', id='sdock', hidden=True, aria_live='polite')
        picks = el('div', el('div', el('h3', 'SIZE CHANGES'), el('button', 'HIDE', cls='kbtn shide', id='sfold', type='button', aria_expanded='true'), cls='srow'),
                   el('pre'), el('div', el('button', 'UNDO ALL', cls='kbtn', id='sundo', type='button'), cls='row'), cls='szpicks sfloat')
        box.kids = [el('canvas', id='sky', aria_label='Every item at true scale. Drag to pan, pinch or Ctrl-scroll to zoom, click one to resize it.'),
                    el('div', el('div', el('h3', heading), el('p', words), cls='sbrand'), zoom, cls='stop'), dock, picks,
                    el('script', raw(f'@@FILE:{sprites}@@'), type='application/json', id='sizes')]

    def _lineup(self):
        words, sprites, heading = self.lineup
        zoom = el('div', el('button', '−', cls='kbtn', id='zout', type='button', aria_label='Zoom out'), el('output', id='zread'),
                  el('button', '+', cls='kbtn', id='zin', type='button', aria_label='Zoom in'),
                  el('button', 'FIT ALL', cls='kbtn', id='zfit', type='button'),
                  el('button', 'Names', cls='tog', id='znames', type='button', aria_pressed='true'), cls='szoom', role='group', aria_label='View')
        dock = el('section', el('div', el('b', cls='ilabel'), el('div', el('h2', id='sname'), el('div', cls='suse', id='suse')), cls='shead'),
                  el('div', el('input', id='sk', type='range', min='-200', max='200', step='1', value='0', aria_label='Size, ×¼ to ×4'),
                     el('input', id='slen', type='number', min='0.1', step='0.1', aria_label='Length in world units'), cls='srow'),
                  el('div', id='snums'),
                  el('div', el('button', cls='kbtn', id='ssame', type='button', hidden=True), el('button', cls='kbtn', id='smatch', type='button', hidden=True),
                     el('button', 'Add on tap', cls='tog', id='smulti', type='button', aria_pressed='false'), cls='srow', id='smrow'),
                  el('div', el('button', 'RESET', cls='kbtn', id='sreset', type='button'), el('button', 'HIDE ITEM', cls='kbtn', id='shideit', type='button'),
                     el('span', el('button', 'Tell me more', cls='kbtn kask', type='button', data_ask='more'), el('span', cls='ok'), cls='kasks'),
                     el('button', 'CLOSE', cls='kbtn', id='sclose', type='button', style='margin-left:auto'), cls='srow'),
                  cls='sfloat', id='sdock', data_item='', data_name='', data_asks='more', hidden=True, aria_live='polite')
        picks = el('div', el('div', el('h3', 'SIZE CHANGES'), el('button', 'HIDE', cls='kbtn shide', id='sfold', type='button', aria_expanded='true'), cls='srow'),
                   el('pre'), self.general_, el('div', el('button', 'COPY', cls='kbtn gold', data_copy=True), el('button', 'UNDO ALL', cls='kbtn', id='sundo', type='button'),
                                  el('span', cls='ok'), cls='row'), cls='picks sfloat')
        return (el('canvas', id='sky', aria_label='Every item at true scale. Drag to pan, scroll or pinch to zoom, click one to resize it.').render()
                + el('div', el('div', el('h1', heading), el('p', words), cls='sbrand'), zoom, cls='stop').render()
                + dock.render() + picks.render()
                + el('script', raw(f'@@FILE:{sprites}@@'), type='application/json', id='sizes').render())

    # ---- the copy box, and the page's own extras
    def picks(self, format=None, heading='YOUR PICKS'):
        """The picks. Standalone it is the copy box with COPY; on the board the board's own send bar
        takes its place. format: "THING: {layout}; {motion}" ({items} by default)."""
        box = el('div', el('h3', heading), el('pre', data_format=format),
                 el('div', el('button', 'COPY', cls='kbtn gold', data_copy=True), el('span', cls='ok'), cls='row'),
                 cls='picks')
        host = self.here
        last = host.kids[-1] if host.kids else None
        if isinstance(last, El) and last.attrs.get('class') == 'notes':
            host.kids.pop()
            return host.add(el('div', last, box, cls='below')).kids[-1]
        return host.add(box)

    def css(self, text):
        """The page's own CSS, after the kit's (new rules only: mocks use the app's classes)."""
        self.css_.append(text)

    def js(self, text):
        """The page's own script, run after the kit, inside its own (() => { ... })()."""
        self.js_.append(text)

    def head(self, markup):
        """Markup for the head, such as a font link."""
        self.head_.append(markup)

    def items(self):
        """[(label, name)] of every item, in page order, the general-notes box (ALL) among them."""
        self._questions()
        self._place_general()
        return list(self.items_)

    def asks_twice(self):
        """[why] for each item pick or open question that asks again what a choice already picks. Mark (11-25): the choices
        that drive the preview are his picks; a page that then asked "look B: Keep / Change / Drop" below them
        asked the same thing twice, and the two answers disagreed."""
        words = lambda e: ' '.join(k for k in e.kids if isinstance(k, str)).strip().lower()
        choices = []
        for e in self.root.walk():
            if e.attrs.get('class') == 'seg' and e.attrs.get('data_pick') and not e.attrs.get('data_verdict') \
                    and not e.attrs.get('data_item'):
                said = {e.attrs['data_pick'].lower(), str(getattr(e, 'choice_label', '')).lower()}
                for b in e.kids:
                    if isinstance(b, El):
                        said |= {str(b.attrs.get('data_v', '')).lower(), words(b)}
                choices.append((getattr(e, 'choice_label', e.attrs['data_pick']), said - {''}))
        names = dict(self.items_)
        out = []
        for e in self.root.walk():
            lab = e.attrs.get('data_item')
            if not lab:
                continue
            picks = any(k.attrs.get('data_verdict') for k in e.walk() if k is not e) or \
                (isinstance(e, Item) and e.pickrow is not None)
            if not picks:
                continue
            mine = {lab.lower(), str(names.get(lab, '')).lower()}
            segs = [*e.walk(), *(e.pickrow.walk() if isinstance(e, Item) and e.pickrow is not None else ())]
            verdict = {words(b) for k in segs if k.attrs.get('data_verdict') for b in k.kids if isinstance(b, El)}
            for label, said in choices:
                if mine & said:
                    out.append(f'item {lab} ({names.get(lab, "")}) asks again what the {label} choice picks: the choice '
                               'is the pick and its words go in the send. Give the item verdict=None (a note line only), '
                               'or drop the choice')
                elif len(verdict & said) >= 2:
                    out.append(f'item {lab} ({names.get(lab, "")}) offers the {label} choice\'s options again as its '
                               'verdict: the choice is the pick. Ask below only what the picks leave open')
        # Mark 11-29: pages showed the options up top, then asked the same question again below them. An open
        # question naming two of a choice's options, or asking "which <choice>", is that question again.
        flat = lambda t: ' ' + re.sub(r'[^a-z0-9]+', ' ', t.lower()).strip() + ' '
        for lab, q in self.questions_:
            for label, said in choices:
                named = {w for w in said if any(len(x.strip()) > 2 and flat(x) in flat(q)
                                                for x in [w, *w.split('·')[1:]])}  # 'A · Braid' is named as Braid
                which = re.search(rf'\bwhich {re.escape(str(label).lower())}\b', q.lower()) or \
                    named and re.search(r'\bwhich one\b', q.lower())  # "which one" alone may be about anything
                if len(named) >= 2 or which:
                    out.append(f'{lab}\'s open question asks again what the {label} choice picks ("{q}"): the picks '
                               'above are the answer. Ask below only what they leave open')
        return out

    # ---- output
    def render(self, hosted=False):
        """The page source with placeholders. hosted=True leaves out the head a framing board writes."""
        self._questions()
        self._place_general()
        self._phase_check()
        if self.kind == 'report':
            self._report_body()
        if twice := self.asks_twice():
            raise SystemExit('; '.join(twice))
        parts = [p for p in ('WEBAPP', 'PERF', 'SIZES', 'COSTS', 'MIXER', 'REPORT') if p in self.parts]
        css = '\n'.join(['@@APP_CSS@@'] * bool(self.app_css) + ['@@KIT_CSS@@'] + [f'@@{p}_CSS@@' for p in parts] + self.css_)
        page_js = ''.join(f'\n<script>\n(() => {{\n{j}\n}})();\n</script>' for j in self.js_ + self.late_)
        body = self._lineup() if self.lineup else self.root.render()
        if self.store_ is not None:  # no </script> inside: every < goes as \u003c
            body += ('\n<script type="application/json" id="mock-store">'
                     + json.dumps(self.store_).replace('<', '\\u003c') + '</script>')
        top = '' if hosted else '<meta charset="utf-8">\n'
        return (f'{top}<title>{esc(self.title)}</title>\n'
                + ('' if hosted else '<meta name="claude:viewport-fit-sides" content="cover">\n')
                + (f'<meta name="mock-round" content="{esc(self.round_n)}">\n' if self.round_n is not None else '')
                + (f'<meta name="mock-phase" content="{self.phase}">\n' if self.phase else '')
                + (FONTS if hosted and self.kind == 'report' else '')  # the board's own type; a framed page may load it
                + ''.join(self.head_) + f'<style>\n{css}\n</style>\n\n' + body + '\n\n<script>\n@@KIT_JS@@\n</script>'
                + ''.join(f'\n<script>\n@@{p}_JS@@\n</script>' for p in parts) + page_js + '\n')

    def save(self, path='page.html'):
        """The standalone source: `python3 $KIT/build.py page.html` inlines it for shot.js."""
        Path(path).write_text(self.render())
        return path

    def bundle(self, out=None, addons=()):
        """The hosted content and its pictures: (html, {name: bytes}). With out, also written there as
        content.html, files/ and page.json (what publish() sends)."""
        sys.path.insert(0, str(KIT))
        import build
        files = {}

        def picture(spec, base):
            path, *opts = spec.split('|')
            kw = {'png': 'png' in opts, 'webp': 'webp' in opts}
            for o in opts:
                k, _, v = o.partition('=')
                if k in ('w', 'q'):
                    kw[k] = int(v)
                elif k == 'crop':
                    kw['crop'] = tuple(int(n) for n in v.split(','))
            data, ext = picture_bytes(base / path, **kw)
            stem = re.sub(r'[^a-z0-9]+', '-', Path(path).stem.lower()).strip('-')[:60] or 'pic'
            name = f'{stem}-{hashlib.sha1(data).hexdigest()[:8]}.{ext}'
            files[name] = data
            self.picnames_[spec] = name
            return f'files/{name}'

        def clip(path, base):
            data = (base / path).read_bytes()
            stem = re.sub(r'[^a-z0-9]+', '-', Path(path).stem.lower()).strip('-')[:60] or 'clip'
            name = f'{stem}-{hashlib.sha1(data).hexdigest()[:8]}{Path(path).suffix.lower()}'
            if len(data) > FILE_MAX:
                raise SystemExit(f'{path} is {len(data) // 1024} KB, over the board\'s {FILE_MAX // 1024} KB a file')
            files[name] = data
            self.picnames_[str(path)] = name
            return f'files/{name}'

        text = build.expand(self.render(hosted=True), self.assets / 'page.html', self.assets, addons, img=picture,
                            keep=build.KIT_PARTS, snd=clip, vid=clip)
        if len(text.encode()) > PAGE_MAX:
            raise SystemExit(f'the hosted page is {len(text.encode()) // 1024} KB, over the board\'s {PAGE_MAX // 1024} KB: '
                             'move big data into pictures or trim it')
        if out:
            out = Path(out)
            (out / 'files').mkdir(parents=True, exist_ok=True)
            (out / 'content.html').write_text(text)
            for n, b in files.items():
                (out / 'files' / n).write_bytes(b)
            (out / 'page.json').write_text(json.dumps(self.meta(), indent=1))
        return text, files

    def meta(self, ask='', by=''):
        self._questions()
        self._place_general()
        m = {'title': self.title, 'round': self.round_n,
             'items': [{'label': lab, 'name': n} for lab, n in self.items_], 'ask': ask, 'by': by}
        if self.kind:
            m.update(kind=self.kind, rev=self.rev)
        if self.phase:
            m['phase'] = self.phase
        if self.qs_:
            m['questions'] = self.questions()
        return m

    def publish(self, slug, ask, card=None, by=None, board=None, token=None, addons=()):
        """Uploads the page to the board for review: its pictures, then the page. The board is
        $KANBAN_URL (its API base) with $KANBAN_TOKEN; card is the calling thread's card (else
        $KANBAN_CARD); slug names the page across rounds; ask is the one line the card shows
        ("Pick on the page: <ask>"). Returns the board's answer with `link`, the full page link for the
        thread's Picks line: the board's own `url`, else $KANBAN_VIEW (where the board's pages are viewed)
        with the answer's relative `view`. With neither there is no `link`: the API's own host may not
        serve pages (report #50)."""
        board = (board or os.environ.get('KANBAN_URL', '')).rstrip('/')
        token = token or os.environ.get('KANBAN_TOKEN', '').strip()
        card = card or os.environ.get('KANBAN_CARD', '').strip()
        if not board or not token or not card:
            raise SystemExit('publish needs the board (KANBAN_URL), its token (KANBAN_TOKEN) and the card (card= or KANBAN_CARD)')
        if not re.fullmatch(r'[a-z0-9][a-z0-9-]{0,59}', slug):
            raise SystemExit(f'slug {slug!r}: lower-case letters, digits and dashes')
        if self.round_n is None:
            raise SystemExit('publish needs Page(round=N)')
        self._questions()
        self._place_general()
        bad = [lab for lab, _ in self.items_ if not re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9.-]{0,11}', lab)]
        if self.kind == 'report':
            self.render()  # refuses a report with picks or no sections before anything goes up
            ask = ask or self.title  # the card's line for a waiting report is its title (Contract B, r1078)
        elif bad or not 1 <= len(self.items_) <= 40:
            raise SystemExit(f'the board takes 1 to 40 items with short labels (E1, S2, A), the GENERAL NOTES box '
                             f'(ALL) among them: {bad or len(self.items_)}')
        text, files = self.bundle(addons=addons)
        base = f'{board}/pages/{card}/{slug}'
        for name, data in files.items():
            _call('PUT', f'{base}/files/{name}?r={self.round_n}', token, data, CTYPE[name.rsplit('.', 1)[1]])
        body = dict(self.meta(ask, by or os.environ.get('KANBAN_BY', '') or card), html=text)
        got = _call('PUT', base, token, json.dumps(body).encode(), 'application/json')
        view = os.environ.get('KANBAN_VIEW', '').strip().rstrip('/')
        if isinstance(got, dict) and not got.get('link') and (got.get('url') or (view and got.get('view'))):
            got['link'] = got.get('url') or view + got['view']
        return got

    def cli(self, argv=None):
        """The end of a make.py: no arguments writes page.html beside it; --out FILE writes the source
        there; --hosted DIR writes what publish sends; --publish SLUG --ask WORDS [--card ID] uploads."""
        ap = argparse.ArgumentParser()
        ap.add_argument('--out', default='page.html')
        ap.add_argument('--hosted')
        ap.add_argument('--publish', metavar='SLUG')
        ap.add_argument('--ask', default='')
        ap.add_argument('--card')
        a = ap.parse_args(argv)
        if a.publish:
            got = self.publish(a.publish, a.ask, card=a.card)
            if got.get('link'):
                print(got['link'])
            else:  # a relative view put on the board's API host 404'd for the reviewer (report #50)
                print('publish: uploaded, but the board gave no full page link and KANBAN_VIEW is not set, so there '
                      'is no link to post; set KANBAN_VIEW to where the board serves its pages', file=sys.stderr)
            print(json.dumps(got))
        elif a.hosted:
            self.bundle(a.hosted)
            print(a.hosted)
        else:
            print(self.save(a.out))


PEAK_RATE = 50  # waveform columns per second of clip, baked by clip_peaks()


def clip_peaks(path):
    """(seconds, [0-99 per column]): a clip's length and its loudest sample per 1/PEAK_RATE s, scaled to its own
    loudest, for the mixer's waveforms. Needs ffmpeg."""
    import array
    import subprocess
    try:
        pcm = subprocess.run(['ffmpeg', '-v', 'error', '-i', str(path), '-ac', '1', '-ar', '8000', '-f', 'f32le', '-'],
                             capture_output=True, check=True).stdout
    except FileNotFoundError:
        raise SystemExit('mixer: ffmpeg is needed to bake each clip\'s waveform')
    except subprocess.CalledProcessError as e:
        raise SystemExit(f'mixer: ffmpeg could not read {path}: {e.stderr.decode(errors="replace").strip()}')
    a = array.array('f')
    a.frombytes(pcm[:len(pcm) // 4 * 4])
    step = 8000 // PEAK_RATE
    cols = [max((abs(x) for x in a[i:i + step]), default=0) for i in range(0, len(a), step)]
    top = max(cols, default=0) or 1
    return round(len(a) / 8000, 3), [round(99 * c / top) for c in cols]


THUMB_W, THUMB_STEP, THUMB_MAX = 128, 0.5, 400  # the VIDEO row's thumbnails: px wide, one per THUMB_STEP s, at most


def video_info(path):
    """{len (s), fps, w, h} of a video, read with ffprobe."""
    import subprocess
    try:
        out = subprocess.run(['ffprobe', '-v', 'error', '-select_streams', 'v:0', '-show_entries',
                              'stream=width,height,r_frame_rate:format=duration', '-of', 'json', str(path)],
                             capture_output=True, text=True, check=True).stdout
    except FileNotFoundError:
        raise SystemExit('mixer: ffprobe (with ffmpeg) is needed to read the video')
    except subprocess.CalledProcessError as e:
        raise SystemExit(f'mixer: ffprobe could not read {path}: {e.stderr.strip()}')
    pr = json.loads(out)
    if not pr.get('streams'):
        raise SystemExit(f'mixer: {path} has no video stream')
    vs = pr['streams'][0]
    num, _, den = vs['r_frame_rate'].partition('/')
    return {'len': round(float(pr['format']['duration']), 2), 'fps': round(int(num) / int(den or 1)),
            'w': vs['width'], 'h': vs['height']}


def video_thumbs(path, length):
    """(strip path, tiles, s per tile): one THUMB_W px frame every THUMB_STEP s (wider apart past THUMB_MAX tiles),
    stacked top to bottom in one JPEG, baked once per video into the temp folder."""
    import math
    import subprocess
    import tempfile
    step = THUMB_STEP
    while math.ceil(length / step) > THUMB_MAX:
        step *= 2
    n = max(1, math.ceil(length / step))
    data = Path(path).read_bytes()
    stem = re.sub(r'[^a-z0-9]+', '-', Path(path).stem.lower()).strip('-')[:40] or 'video'
    out = Path(tempfile.gettempdir()) / 'mockup-kit-thumbs' / f'{stem}-thumbs-{hashlib.sha1(data).hexdigest()[:12]}-{step:g}.jpg'
    if not out.exists():
        out.parent.mkdir(parents=True, exist_ok=True)
        tmp = out.with_suffix('.part.jpg')
        try:
            subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', str(path), '-vf',
                            f'fps={1 / step},scale={THUMB_W}:-2,tile=1x{n}', '-frames:v', '1', '-q:v', '5', str(tmp)],
                           capture_output=True, check=True)
        except FileNotFoundError:
            raise SystemExit('mixer: ffmpeg is needed to bake the video\'s thumbnails')
        except subprocess.CalledProcessError as e:
            raise SystemExit(f'mixer: ffmpeg could not cut thumbnails from {path}: {e.stderr.decode(errors="replace").strip()}')
        tmp.replace(out)
    return out, n, step


CTYPE = {'png': 'image/png', 'jpg': 'image/jpeg', 'webp': 'image/webp', 'json': 'application/json', 'txt': 'text/plain',
         'm4a': 'audio/mp4', 'mp3': 'audio/mpeg', 'ogg': 'audio/ogg', 'wav': 'audio/wav',
         'mp4': 'video/mp4', 'webm': 'video/webm'}


def build_media_type(path, video=False):
    sys.path.insert(0, str(KIT))
    import build
    return build.video_type(path) if video else build.audio_type(path)


def picture_bytes(path, w=None, q=84, crop=None, png=False, webp=False):
    """A picture as build.py would inline it, as (bytes, extension)."""
    from PIL import Image
    im = Image.open(path)
    if crop:
        x, y, cw, ch = crop
        im = im.crop((x, y, x + cw, y + ch))
    if w and im.width != w:
        im = im.resize((w, round(w * im.height / im.width)), Image.LANCZOS)
    b = io.BytesIO()
    if webp:
        im.save(b, 'WEBP', quality=q or 84, method=4)
    elif png:
        im.save(b, 'PNG', optimize=True)
    else:
        im.convert('RGB').save(b, 'JPEG', quality=q or 84)
    return b.getvalue(), 'webp' if webp else 'png' if png else 'jpg'


def _call(method, url, token, data, ctype):
    req = urllib.request.Request(url, method=method, data=data,
                                 headers={'Authorization': 'Bearer ' + token, 'Content-Type': ctype})
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            return json.loads(r.read() or b'null')
    except urllib.error.HTTPError as e:
        said = e.read()[:400].decode('utf-8', 'replace')
        raise SystemExit(f'{method} {url.split("/pages/", 1)[-1]}: the board answered {e.code}: {said}')
