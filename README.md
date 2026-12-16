# Mock-up kit

Use this to build interactive mock-up pages that a thread uploads to its project's review board for
review. A mock-up is one page. It draws the app's window at its real size over a capture from the
real app, and has clickable options and toggles. It shows every still on the same page; on the board
every item gets a pick row and a note line, every page a GENERAL NOTES box for an overall note or
"none of these", and the board sends the picks and notes back to the thread (Hosted pages). Labels on the page must match the words the picks use, so a sent pick maps
straight onto the build. The kit also has starters for pages with no stage: a size lineup, a cost chart and a perf
comparison; and one for a web app, whose surfaces (a desk app, a big screen, a phone) sit side by side and are played, not
looked at (Web app pages).

Pages are built with `pagekit.py`: one function per component, so a page is a short Python script
(`make.py`) and never hand-written HTML. The drawn mock inside a stage is the one place a page writes
markup (`stage.mock`). The same script writes the hosted content a review board frames (Hosted
pages), and a standalone page that `build.py` and `shot.js` check locally. Only the board version is
ever shown to a reviewer.

## Using it in a Claude project

Attach this repo to the Claude project as a second repo, beside the app's own. Every thread then has
a clone (here `KIT=/home/user/claude-mockup-kit`), and pages build straight from it: never copy the
kit into a project or a shared folder, so every project runs the same kit. A fix or a new component
comes back here as a PR.

What belongs to one project stays in that project's repo: how to capture the app, its sprite baker,
its examples, and an add-on that gives pages the app's own look (below). Work on a page in a scratch
folder, such as the project's shared folder, and keep the page source and its captures there.

## Project add-ons

A project gives pages its app's CSS, icons and fonts through placeholders of its own, defined in
`.claude/mockup-addon.py` in its repo:

```python
# .claude/mockup-addon.py: placeholders this project's pages can use
from pathlib import Path
import stage_css  # the kit's; build.py puts the kit on the path

REPO = Path(__file__).resolve().parents[1]

def app_css(arg, base):  # @@APP_CSS@@ or @@APP_CSS:REGEX@@ (only selectors matching REGEX)
    return stage_css.scoped((REPO / 'ui/app.css').read_text(), keep=arg or None)

PLACEHOLDERS = {'APP_CSS': app_css}
```

Each function takes the text after the colon (`''` for none) and the page's asset folder, and
returns the text to put in. `--addon FILE` (repeatable) and `$MOCKUP_ADDONS` (path-separated;
set but empty means none) name the add-ons outright. With neither, `build.py` takes
`.claude/mockup-addon.py` from the page's folder and every folder above it, then from every repo
beside the kit's clone (`/home/user/*/`); the first to define a name wins, and a clash prints a
warning (pass `--addon` to choose). An add-on is Python and runs at build time: only clone repos
you trust beside the kit. `@@APP_CSS@@` is the one name the kit's own pages use; without an add-on it
gives `standin.css`, so the template builds anywhere. `stage_css.scoped(css)` prefixes every rule
with `.stage`, turns `:root`/`html`/`body` into the stage (dropping their width and height, min/max
and logical forms included, so the stage keeps its own size), keeps `@keyframes` and `@media`, drops
`@font-face`, and rewrites `vw`/`vh` against the stage size. The page palette is `kit.css`'s
`--k-*` variables; an add-on can return a `:root { --k-... }` block to restyle it.

## Files

| File | What it is |
|---|---|
| `pagekit.py` | The builder: `Page` and one method per component (Components), `save`, `bundle`, `publish`, `cli` |
| `template.py` | The starter page. Copy it as `make.py`, then fill in every part marked EDIT |
| `perf.py` + `perf.css` + `perf.js` | The starter page for a perf comparison: fps and frame times before and after a fix, against a frame-rate floor and aim (see Perf pages) |
| `sizes.py` + `sizes.css` + `sizes.js` | The starter page for a size lineup: every item at true world scale, resizable, the changes sent as picks (see Size lineups) |
| `mixer.css` + `mixer.js` | The sound mixer component, loaded by `mixer()` (see Sound mixer) |
| `costs.py` + `costs.css` + `costs.js` | The starter page for a cost chart: prices as bars split by resource and part, every number editable on the chart (see Cost charts) |
| `webapp.py` | The starter page for a web app: three surfaces side by side, a store their views draw from, a menu, dialogs, typing, drag to reorder and drop, notices and steps, all played; needs no captures (see Web app pages) |
| `webapp.js` + `webapp.css` | The web app pieces, loaded by `surfaces()`, `store()`, `view()`, `steps()` and `webapp()` (see Web app pages) |
| `ideas.py` | The starter page for a prototype's Ideas round: six idea cards, each a quick animation drawn in code (see Two phases) |
| `polish.py` | The starter page for a prototype's Polish round: the POLISH bar and the KEPT FROM IDEAS box over a stage of the game's renders (see Two phases) |
| `report.py` + `report.css` + `report.js` | The starter page for a report: a summary, numbered sections in a contents list, words, a picture, a table and a chart; no picks (see Reports) |
| `questions.py` | The starter page for a prototype round in questions: a finalized line, a polishing question with finer choices beside its preview, an ideation question drawn in code, a closed line, a question the thread suggests closing, the kit's pickers in questions, a preview with its tools, a live UI preview and pitch-card options (see Questions) |
| `template.html`, `perf.html`, `sizes.html`, `costs.html`, `ideas.html`, `polish.html`, `questions.html`, `report.html`, `webapp.html` | What each starter writes (`python3 template.py --out template.html`); `check.sh` fails when one is stale |
| `hosted.py` | Stdlib only: `frame(content, base)` turns hosted content into the document a board frames |
| `kit.css` | The page around the stage (pickers, notes, copy box, compare slider, stills, pitch cards) |
| `kit.js` | Reads the markup and runs the pickers, `data-when`, the copy box and the stage fit. Exposes `window.Mock` |
| `build.py` | Inlines the kit, the add-ons' placeholders and the pictures into one HTML file |
| `stage_css.py` | Scopes an app's CSS to `.stage`, for an add-on |
| `standin.css` | What `@@APP_CSS@@` gives without an add-on |
| `hudsplit.py` | Lifts the HUD off a capture into its own transparent picture, from a capture with the HUD and one without |
| `strip.py` | Stacks recorded frames into one tall picture for a flipbook |
| `check.sh` | Builds every starter and example through pagekit and runs `shot.js` on each, standalone and hosted, plus the tests: run it before a kit PR |
| `shot.js` | Checks a built page in Playwright: clicks every pick, shoots the stage, flags errors, sideways scroll and a page missing the review standard; `--hosted` checks a framed page's messages |
| `examples/pitch/make.py` | Three pitch cards with Build / Later / No verdicts, one without art; needs no captures |
| `examples/components/make.py` | A round banner, columns, a player driving a drawn stage with a sound clip, a live close-up and a stat table; needs no captures |
| `examples/mixer/make.py` | A sound mixer over twelve clips in three event groups and a fast travel video, opening on a sent mix (`start-r7.json`) |
| `examples/report/make.py` | A report at rev 2: a speed check write-up with a table, pictures, a clip, a sound, a chart and two changed sections; its pictures are drawn stand-ins |
| `examples/sizes/` | Four made-up sprites the `sizes.py` starter is checked over |
| `examples/perf/` | Made-up frame logs the `perf.py` starter is checked over |

## Components

Build from these before writing anything new. Markup and script details are under Markup below.

| Component | pagekit | Hook | What it gives you |
|---|---|---|---|
| Page chrome | `Page(title, round, sub)`, `lede`, `h2`, `hint` | `.page`, `h1 small`, `h2`, `.lede`, `kbd` | Title, section heads and the intro paragraph in the kit's palette |
| Picker row | `controls(sticky)` | `.controls` (`.sticky`), `.ctl > span` | A labelled row of pickers; sticky keeps it on screen while scrolling |
| Choice | `controls().choice(key, label, options)` | `.seg[data-pick]` + `button[data-v]` | Pick one of several; each value lands in the copy box as its `data-say` |
| Toggle | `controls().toggle(key, label, words)` | `.tog[data-pick]` | An on/off pick with `data-say-on` / `data-say-off` |
| Stage | `stage(size)`, `.bg(path)` | `.stagebox > .stage[data-size]` + `img.bg` | The app's window at 1:1 over a capture, fit to narrow pages, with a VIEW 1:1 bar (on a phone: ZOOM 2×, VIEW 1:1, FIT, centred on what is drawn) |
| Phone layout | (automatic) | automatic under 700 px wide | Each stage stays pinned at the top of the screen while everything up to the next stage scrolls under it (headings just above a stage scroll in with it), then the next stage slides up to replace it, so a pick or note and its stage show together. The first stage moves above the `.controls` before it; the last lets go after the copy box; typing lets every stage go. Each keeps its own ZOOM / VIEW 1:1 bar. Controls are 44 px high on touch screens, and text fields are 16 px so focusing one does not zoom the page |
| Conditional | `when=` on every function | `data-when="k=a,b !t"` (`"Q2.answer=B1 Q2.len=2 Q2.ship=T2"`) | Shows any element only while the picks match; `Q2.<key>` reads a question's lit answer (in ideation the option on show), finer choices and LOOKING AT setters |
| Stage actions | `stage.action(words, set, toast, replay)` | `data-set`, `data-toast`, `data-replay` | In-stage buttons that change picks, flash a line, or restart animations |
| App look | `Page(app_css=True)`, `stage.mock(markup)` | `@@APP_CSS@@` and the add-on's other placeholders | The app's own classes (`.panel`, `.menubtn`, ...) and icons inside the stage |
| Notes | `item(label, name, points)` | `.below > .notes > .note` (`.today`) | One card per option saying what changes; `.today` marks the app as it is |
| Item | `item`, `pitch`, `stats` rows | `[data-item="E2"]` (`data-name`) + `{items}` | Every thing the reviewer picks on: a gold label on its heading and a line in the copy box that starts with the label |
| Asks | `asks=` on `item`, `pitch`, `stats` rows | `data-asks="more clarify context animate"` on an item | The asks that fit the item: Tell me more, Clarify, Show me in context, Animate. Default `more`; `""` for none |
| Picks | `picks(format)` | `.picks pre[data-format]`, `.picks .row` | Hosted: nothing on the page (the board's send bar holds the picks and sends them). In the standalone check build: the picks as text with a COPY row, which `shot.js` checks |
| Answer box | `answer(item, title, steps, tag)` | `section.answer > h4` + `ol.steps`, `.tag.done` | Where a thread answers Clarify (steps) or Show me in context on the item, marked CLARIFIED / IN CONTEXT ADDED |
| Before/after | `compare(before, after, labels)` | `.compare[data-before][data-after]` with two `img` | A drag slider between two captures |
| Stills | `stills(shots)` | `.stills > figure > img[data-full]` | A gallery that opens each still at 1:1 |
| World effect layers | `stage.bg`, `stage.layer(kind)`, `stage.hud(path)` | `.bg` bare, `canvas.fx`, `img.hudl`, `canvas.fxtop` | An effect drawn into the world under the real HUD, and anything over it; see World effects |
| Pitch card | `pitch(label, name, one, rows, art, tags, question)` | `.pitches > article.pitch` (`.art`, `.body`, `.tag.rec/.big`, `.one`, `dl`, `dt.q`, `.pickrow`) | One idea per card for a feature pitch: a picture beside What/How/Get rows and an open question; with no `art` or `cap` the card is `.pitch.noart` and its words take the whole width (a `cap` alone keeps the picture column) |
| Verdict | `verdict=` on `item`, `pitch` | `.seg[data-verdict]` (empty: Keep / Change / Drop; or your own buttons, as Build / Later / No) | A pick per item that starts unpicked; pressing the picked one again clears it. Never on an item a choice already picks (look B under a LOOK choice): the choice is the pick, its words go in the send, and pagekit refuses the page that asks twice. `{verdicts}` groups them as "Build A, B. Later C." |
| Inset | `inset(shot, at, zoom, size, cap)` | `.inset[data-at="x,y"][data-zoom]` + `img`, optional `canvas.fx`, `.cap` | A close-up of a capture round one spot (a small thing is a few pixels at 1:1), with a caption and room to draw over it |
| Live close-up | `inset(at=..., live=True)` | `.inset.live[data-at][data-zoom]` (`data-stage`) | The same close-up of an animated stage, redrawn every frame; move `data-at` to follow something |
| Player | `player(id, length, speeds, phases, draw)` | `Mock.player(el, { length, speeds, phases, draw })` | Play once to the end, pause, speeds, a scrub bar and a caption per phase for a scripted animation |
| Sound clips | `sounds({name: path})` (.m4a, .mp3, .ogg, .wav) | `script#mock-sounds`, `Mock.sound.play(name, { vol, rate, at, offset, fade, loop, onend })` → `{ stop(fade) }`, `Mock.sound.stop(fade)`, `.volume(v)` | Real clips for a sound round. Standalone they are inlined; published, each goes up as a file beside the page, so clips never count against the board's 2 MB page cap. Each voice is an `<audio>` through Web Audio (a gain per voice, one compressor); sound starts after the reviewer's first press. Never fetch or `decodeAudioData` a clip yourself: the hosted frame can't read its bytes. `shot.js` checks every clip loads |
| Videos | `videos({name: path})` (.mp4, .webm; H.264 .mp4 plays everywhere, Safari too) | `script#mock-videos`, `Mock.video(name, { controls, loop, autoplay, muted })` → a `<video>` to place | A preview at full frame rate, never a strip of stills. Standalone inlined; published, each goes up as a file (8 MB at most) that the board serves with byte ranges, so the reviewer can seek. Muted it plays by itself; it is crossorigin, so it can also be drawn onto a canvas. `shot.js` checks every video loads a frame |
| Sound mixer | `mixer(groups, start, xfade, master, video)` | `.mx[data-src=ID]` + `script#ID` JSON, `Mock.mixer(id)` | Sound clips in groups, each group a game event with LEAD-UP, START, END and AFTER points, on a timeline: PLAY MIX, a group or one sound, mute, solo, levels and meters; drag, copy, trim, fade, loop and hold clips, retime an event; with `video`, a recording of the game plays in step on screen; the mix is a hosted part and its changes the picks; see Sound mixer |
| Flipbook | `flip(strip, frames, fps)` | `.flip[data-src][data-frames][data-fps]` | Real frames of the app (`strip.py`) played once at their own rate, with pause and step; Animate on its item plays it |
| Stat table | `stats(head, rows, pick_rows)` | `table.stats` (`data-pick-rows`), `tr[data-item]`, `td[data-was]` | Numbers with yours beside the new values, changed cells marked, a label, pick and asks per row |
| Round banner | `round(changed, new, dropped, words)` | `.round[data-round][data-changed][data-new][data-dropped]` | What changed since the last round by label; each label jumps to its item, which gets a CHANGED / NEW tag |
| Bars | `bars(rows, good, title)`, `bars=` on `pitch` | `.bars > .row` (`span`, `.bar > i[style="--v:50%"]`, `b`), `.bars > h5` | One number compared across options, a row each; `.bars.good` turns the bars green; `title` heads the chart |
| Perf comparison | `perf(data, logs, passes)` | `perf.html`: `script#perf` JSON, `script.perflog`, `script.perfpasses` | Every scene's before → after on one axis, one scene's runs frame by frame, and the ms each pass costs; see Perf pages |
| Size lineup | `sizes(words, sprites)` | `sizes.html`: `script#sizes` JSON from the project's sprite baker | Every item at true scale in group rows, pan and zoom, a dock to resize one, reference lines, and the changes as picks; see Size lineups |
| Cost chart | `costs(data, item)` | `.costchart[data-src=ID]` (`data-item`) + `script#ID` JSON | A price per row as a bar split by resource and part, grouped by tier, with drag handles, a chip palette, salvage squares, zoom and an editor; the changes are the picks; see Cost charts |
| Real sprites | `sprites(path)` | `Mock.sprite(ctx, sprite, x, y, angle, len)`, `Mock.sprites(list)` | The app's own pictures drawn on any canvas from `sprites.json`, instead of copied drawing code that drifts from the app |
| Words over the world | `stage.word(text, at, sub, color)` | `.wtag[data-anchor="x,y"]` (`data-leader`, `data-prefer`, `data-gap`, `--c`), `Mock.ship`, `Mock.keep`, `data-keepout`, `[data-keep]` | A name or note on a dark plate, placed clear of moving things, the HUD and other words; see Readable words |
| Keys and hooks | `js(text)`, `css(text)` | `Mock.on/set/keys/toast/replay/text/picks/extras/frame/layout/overlaps/player` | Script for behaviour the markup cannot express |
| General notes | `general(words, name)` (automatic) | `section.kgeneral[data-item="ALL"][data-general]` | One note on the whole page, for an overall thought or "none of these". Every page gets it: `render()` puts it after the notes beside the picks (else just before the picks, else last; a size lineup's in its SIZE CHANGES panel) unless the page places it. Standalone its words close the copy text; hosted it is item `ALL` with the board's note line and mic, so the words go back as `notes.ALL` with the picks. No page may label its own item `ALL`, and it counts as one of the board's 40 items |
| Hosted note line | (automatic on the board) | `.knline > .ninp > textarea[data-note] + button.mic` | A note line under every item, with a mic and ⌘D; see Hosted pages |
| Columns | `columns(template)`, `into(box)` | `.kcols` (`--cols`) | Side-by-side boxes, one under another on a narrow page |
| Phase | `Page(phase='ideas' \| 'polish')` | `meta[name="mock-phase"]`, `.kphase.ideas` / `.kphase.polish` | A prototype's round says its phase: in `meta()`, `page.json`, the upload and the `ready` message. A Polish page opens with the filled POLISH bar; see Two phases |
| Idea group | `ideas(words)`, `group(label, question, why, cols, screen, size, view)`, `today(one, draw, ui, screen, size, view)` | `.kideas > .kphase.ideas (button.kilayout) + nav.kiqs + section.kigroup#kq-Q1[data-item]` (`h3 > b.kq`, `p.why`, `.kiswitch > .kichip` (`button.kishow[data-show]`, `button.kion[data-on]` or `.kion.kikeep`), `.kigrid`), `article.kitoday[data-show="today"]` | The IDEAS bar with SIDE BY SIDE, links to each question, then one group per question: its label and question, what decides it, a row of buttons (TODAY first, with Keep today; then each idea with its switch) over one big view of the idea pressed, and its note line, a note on the question as a whole (it is item `Q1`). SIDE BY SIDE shows every idea at once, `cols` across (one column under 760 px). `screen` is a still of today's screen the group's ideas sit on, `view` "x,y,w,h" the part of it shown at 1:1 |
| Idea card | `idea(label, name, one, draw, asks, ui, screen, size, view)` | `article.kidea[data-item]` (`canvas.kidraw[data-draw]` or `.stagebox > .stage.kistage > .kview` with `img.bg`, `.kui`, `canvas.kidraw[data-field]`; `.body`), `Mock.ideas({name: (c, t, w, h, ui) => ...})` | One idea in the current group: a canvas drawn every frame on a 300 × 150 field, or the real screen (a still of today under `ui` markup from the app's own classes) with the draw function animating over it at the screen's size and moving the markup through `ui`; a gold label and name, one line, Clarify and its note. Its pick (`a1`: `yes`, `no` or unpicked) is set by its switch in the row above, its own seg hidden |
| Surfaces | `surfaces((name, size, label), ...)` or `surfaces().surface(name, size, label, sub, phone, weight)` | `.ksurfaces > .ksurfrow > .ksurf` (`--sw`) + `.stage[data-surface]` (`.kphonesurf`) | A web app's views side by side at one scale, each a stage at its real size (`desktop` 1440 × 900, `laptop`, `tv` 1920 × 1080, `tablet`, `phone` 390 × 844, or "WxH"), one under another on a narrow page, with SHOW CLICKABLE; see Web app pages |
| Store and views | `store(data)`, `stage.view(name, cls)` | `script#mock-store`, `[data-view]`, `Mock.store`, `Mock.put(patch)`, `Mock.view(name, (store, picks) => node)`, `Mock.h(sel, props, ...kids)` | The app's own state apart from the picks; each view draws a surface from it and draws again after every `put()` and pick, so a press on one surface shows on all; `bind:` fields keep their caret |
| App widgets | (script) `webapp()` | `Mock.menu(anchor, items)`, `Mock.dialog({ title, body, actions, at })`, `Mock.notice(at, text, { tone })`, `Mock.flash(target)`, `Mock.sortable(list, { onReorder })`, `Mock.drag(node, { to, onDrop })`, `Mock.closeAll()` | A menu by its trigger, a modal, the app's own toast, a glow where a change landed, drag to reorder and drag onto a target, inside the surface and at its scale; on a phone surface menus and dialogs are bottom sheets. Escape and a press outside close them |
| Steps | `steps(key, [(value, words)], label)` | `.ksteps[data-steps] > button[data-step]`, `data-when="step=2"` | The moments of a flow one at a time, with back and next; not a pick, so it never reaches the send |
| Text | `text(words)` | `p.ktext`, `ul.ktext > li` | Running text: a paragraph, or a bullet list from a list of lines; `raw()` keeps `<b>` in it |
| Figure | `figure(path, caption, name, w)` | `figure.kfig` (`img`, or `.kvid[data-video]` that kit.js fills with the clip's `<video>`; `figcaption > b`) | One picture, or one clip (`.mp4`, `.webm`: muted, looping, with controls), at the column's width with a caption led by `name` in bold |
| Sound row | `sound(path, name, caption)` | `.ksound > button[data-sound]` (`.on` while playing), `b`, `i.wave`, `small` | One clip as a row: press to play, press again to stop |
| Report | `Page(title, kind='report', rev=N, sub)` | `.page.krp`, `header.krph` (`p.krpkk`, `h1`, `p.krpfrom`), `script#mock-report` | A write-up the board holds the job on until the reviewer opens it; the header line counts its reading time and what is in it; see Reports |
| Summary | `summary(lines)` | `section.krpsum > h4 + ul > li` | A report's SUMMARY box, before its first section, a line each |
| Section | `section(title, changed)` | `section.krps#s1` (`h2 > i`, `.krpin`; `.krpchg` with `p.krpct > b` CHANGED IN REV N) | A report's next numbered section; everything after it goes in, up to the next; `changed` on a later revision says what it changed, with a green bar down its body |
| Contents | (automatic in a report) | `nav.krptoc > ol > li > a[data-rpgo="s1"]` (`li.on`, `em` CHANGED) | Every section by number and title before the first, CHANGED beside a changed one; it marks the section in view and scrolls to the one pressed |
| Question | `question(id, title, state, why, answers, picked, choices, art, screen, size, view, did, new, suggest_close, shown, parts)` → its block; `today()` and `idea()` after an ideation one | `nav.kqchips > a[data-qgo]`, `.kqb[data-q][data-qstate]` (`section.kqb` with `.qhd > .qst` (`i.qnew`), `h3 > b.kq`, `.kqdid > button[data-qback]`, `p.why`, `.kqrow` (`button.qbtn[data-qbtn]`, `button[data-qclose]`), `.kqwords.back/.close`, `p.kqsugl` (`.kqb[data-qsuggest].kqfold` while folded); `div.kqb.qline` with `.t`, `.ans`, `button.qlink[data-qact="reopen"]`), `.kqadd` (`input[data-qadd]`, `button[data-qact="add"]`), `.kqbar` + `.kqpeek` | One question of a prototype in its state on the card: ideation (option chips over one view, each chip ending POLISH or drop, TODAY first and never picked, the count under them), polishing (the preview left, ANSWER and each finer choice right), finalized or closed (one line with Reopen). Each open one ends in its row of buttons (IDEATE MORE / ANSWER, or IDEATE / POLISH MORE / BUILD) and Close question; `did` puts the thread's move under its title with Not what I meant, `new` the NEW chip, `suggest_close` folds it with Close question lit and Keep open. The state chips go over the first, Add a question after the last; standalone the kit draws the board's round bar under the page. Its picks, its button and the question in view travel in the state message; see Questions |
| Answer rows | `q.row(key, label, options, today, picked)`, `q.toggle(key, label, words, on)`, `q.range(key, label, min, max, step, unit, today, value)` on the block `question()` returns; `with p.into(q):` its live stage | `.kqb .kqlive` (`.kqstg`, `.kqans > .kqansin > .kqch`), `.seg.kqseg[data-qc]` (`[data-qc="answer"]` the options row, `i.qtoday`), `.tog[data-qtog]`, `.kqrange[data-qr][data-unit][data-today]` (`input`, `i.kqrtick`, `.kqnum > output + small`) | A question's own pickers are its answer (r1105): finer choices of kind pick, toggle (on/off) and range (a number on a slider, today's value ticked), beside the preview in polishing and in YOUR ANSWER beside the live stage in ideation; `q.row('answer', ...)` is an ideation question's options in place of tiles, TODAY first; see Questions |
| View setter | `q.view(key, label, options, picked)` | `.kqlook > .kqlookin > .kqch > .seg.kqvseg[data-qv] > button[data-qvo]` | LOOKING AT under the stage: changes what is shown (`when="Q1.ship=T2"`), travels as the question's `view`, never touches it or lights a button |
| Question tool | `q.tool(p.mixer(...))`, `q.tool(p.costs(...))`, `q.tool(p.sizes(...))` | `.kqb > .kqtool[data-qpart]` (`p.kqlab`) | A mixer, cost chart or size lineup open in the question under THIS QUESTION'S TOOL: the state left in it is the answer, sent as the question's `parts` and `said`; a polishing question with one needs no preview |
| Size lineup in a question | `q.tool(p.sizes(words, sprites))` | `.kqtool > .szq` (`#sky`, `.stop`, `#sdock`, `.szpicks`) | The lineup as a box in the question, the page keeping its body: its SIZE CHANGES panel is `.szpicks`, its changes follow the page's copy text under SIZES, and they travel as the question's `sizes` part; see Size lineups |
| Part verdicts | `question(..., 'polishing', parts=[(id, name, one)])` | `.kqchs > .kqparts > .kqpt` (`b.ilabel`, `h4`, `p.w`, `.seg.kqverd[data-qverd] > button[data-v]`) | Keep / Change / Drop on each part of a polishing answer: a part on Change lights POLISH MORE and greys BUILD, BUILD lights only once every part is judged with none on Change, a Drop is left out of the build (Mark's C1) |
| Shown as | `question(..., shown=why)` | `.kqb > p.kqshown` (`b`, `.w`) | One line under the title on why the question is shown this way (`a live stage, because the four choices change each other`), whenever it holds more than tiles and previews |
| Polishing preview | `preview(shot, answer, when, ui, draw, screen, size, view, before, insets, extra, live)` | `.kqprevs > .kqprev[data-qwhen="answer=B1 len=2"][data-qkind]` (`img`, `video` or `.stagebox`, `p.kqstamp`), `p.kqshow` | One picture of the polishing question above it: the real look of an answer with given finer choices. The preview shows the one made for what is lit, else the closest (fewest lit picks it contradicts), and says what is showing under it. A shot with its capture record beside it (`<shot>.real.json`) carries the stamp naming its kind (✓ GAME RENDER, ✓ GAME FILM, ✓ REAL PAGE CAPTURE) |
| Preview tools | `preview(..., before=today_shot, insets=[((x, y), zoom, cap)], extra=[shot or (shot, caption)])` | `.kqprev.kqtooled > .kqtools > button[data-qtool]` (`round`, `today`, `close`, `more`), `.kqtp[data-qtp]` (`.compare`, `.kqcloses > .inset`, `.stills.kqangles > figure` with `b.kqst`) | A strip of tabs over a polishing preview, one at a time in its place (Mark's D1): THIS ROUND, AGAINST TODAY (the compare line, TODAY against THIS ROUND), CLOSE-UPS (insets of the shot) and MORE ANGLES (more stills, each stamped). A tab is a way of looking, never a pick. Every picture in them carries its capture record |
| Film controls | (automatic on a film preview) | `.kqprev video + .kqfilm` (`button`, `input[type=range]`, `span`) | A film preview still plays looping and muted, with PLAY / PAUSE and a scrub line under it |
| Live UI preview | `preview(shot, live=markup, draw=...)` | `.kqprev[data-qlive] > .stagebox` (`img.bg`, `.kui`), `p.kqstamp > b.kqlive1 + b` | UI drawn live over a stamped capture of its screen (Mark's E1): the markup in the shot's pixels, its parts following the question's picks with `when=`; stamped LIVE · OVER A GAME RENDER. Only UI goes live: a world look, a film or a render stays a capture |
| Pitch-card option | `idea(label, name, one, kind='pitch', rows, tags, art)`, `today(one, kind='pitch', rows)` | `.kigrid > article.kidea.pitch` (`.art`, `.body > header > h3 + .tag`, `p.one`, `dl`) | An option that is a plan with nothing to draw (Mark's F1): a pitch card behind the chips, picked as any option |
| Kept box | `kept(kept, dropped, notes, rounds)` | `.kkept` (`h4`, `ul > li`, `li.gone > s`, `button.kback[data-back="ideas"]`) | Under the POLISH bar on every Polish round: the ideas kept with their labels, the dropped ones struck through, the reviewer's notes and Back to Ideas |

### Picks above are the answer

The choices and picks at the top of a page are the reviewer's answer (Mark 11-29). A question further
down asks only what those picks leave open: never "which look?" under a LOOK choice, never a verdict
that offers the choice's options again, never an open question naming two of its options. pagekit
refuses such a page (`asks_twice`); anything the reviewer wants to say beyond the picks goes in that
item's note or the GENERAL NOTES box.

### Adding a component

When a mock-up needs something the kit lacks, build it inside your own page first, so the round is
not blocked. Once a second page wants it, generalise it into the kit in a PR to this repo: add it to
this table and to a starter or an example, and run `./check.sh`.

## Steps

1. **Capture.** Take stills (and, for motion, recorded frames) from the real app with the
   project's own capture tool; its repo says how. Capture the scene without the element being
   replaced where the tool can hide it, and a HUD-on and HUD-off pair for a world effect (World
   effects).
2. **Write the page.** Copy `$KIT/template.py` (or `webapp.py` for a web app, `perf.py`, `sizes.py`, `costs.py`, `ideas.py`, `polish.py` for a prototype's round, `report.py` for a report) next to the
   captures as `make.py` and build the page from its calls; `python3 make.py` writes `page.html`.
   Draw the mock-ups in `stage.mock()` from the app's own classes (from the project's add-on), so
   they look like the app without extra CSS, and add only the rules that are new with `p.css()`.
   Put each question once: what a choice up top picks is answered there, so items below ask only
   what the picks leave open (Picks above are the answer). The GENERAL NOTES box comes with the page.
3. **Build.** Run `python3 $KIT/build.py page.html`, which writes `page.built.html` and prints its
   size. The page must stay under 16 MB, so shrink stills with `|w=720`.
4. **Check.** Run `node $KIT/shot.js page.built.html out/`, then look at `out/*.png`. The run fails
   on a script error, when the page scrolls sideways at phone width, or when a page with a copy box
   has no `[data-item]`, an item without its label or asks, or a copy box without COPY.
5. **Upload.** End `make.py` with `p.cli()` and upload it with the project's page command where its
   workflow kit has one (`slinger_hooks.py page cmsg_THREAD make.py SLUG "the ask"`, or `card.py page
   make.py SLUG "the ask"` in a personal session), else `python3 make.py --publish SLUG --ask "the ask"
   --card CARD` (Hosted pages). The upload puts the card in Needs Mark, and the first line printed is
   the page's full board link (when the board or `$KANBAN_VIEW` gives one; else it says so): paste
   that line, as printed, into the thread's **Picks:** or **Question:** line, never a `/p/...` path
   or a link with its host or port changed. The next round is the
   same command with `Page(round=N+1)`.
6. **Answer.** The reviewer's picks, notes and asks come back as notes on the thread's board card,
   which its hooks show it at its next step. Tell me more: answer in chat, label first. Clarify and
   Show me in context: add an `answer()` to the item, tagged CLARIFIED / IN CONTEXT ADDED, and upload
   the next round. Animate: give the item a flipbook in the next round.

## The builder (`pagekit.py`)

```python
import sys; sys.path.insert(0, '/home/user/claude-mockup-kit')
from pagekit import Page, el, img, raw
p = Page('Tether Looks', round=3, sub='3 LOOKS · PICK KEEP, CHANGE OR DROP')
p.lede('What changes and what stays.')
c = p.controls(); c.choice('look', 'LOOK', [('A', 'A · Braid', 'look A'), ('B', 'B · Arc', 'look B')])
st = p.stage('1440x900'); st.bg('shots/01.png'); st.mock('<div class="panel">…</div>', when='look=A')
p.pitch('E1', 'Vine braid', 'A green-gold braid.', art='shots/vine.png', verdict=True, asks='more context')
p.picks()
p.cli()
```

- Every method returns what it made. Components called inside `with p.into(box):` go into that
  box (an item, a column from `p.columns('minmax(0, 1fr) 360px').cells[0]`); `el(tag, ...)` makes
  any other element. Text is escaped; `raw()` passes markup through (a picture's SVG).
- Pictures are `img(path, w=...)` or a path argument; `Page(assets=DIR)` is where they are read
  from (default: the folder `make.py` runs in).
- `p.cli()` ends a `make.py`: no arguments writes `page.html` (`--out FILE` elsewhere); `--hosted
  DIR` writes what a board gets (`content.html`, `files/`, `page.json`); `--publish SLUG --ask
  WORDS [--card ID]` uploads it and prints the page's full link, then the board's answer as JSON.

## Hosted pages

A review board hosts every page: the thread uploads it, the board frames
it beside its own send bar, and the board sends the picks and notes back to the thread.

- `p.publish(slug, ask, card=None, by=None)` uploads to `$KANBAN_URL` (the board's API base) with
  `$KANBAN_TOKEN`: each picture to `PUT pages/<card>/<slug>/files/<name>?r=<round>`, then
  `PUT pages/<card>/<slug>` with `{title, round, html, items: [{label, name}], ask, by}`. `card`
  defaults to `$KANBAN_CARD`; `slug` (lower case, digits, dashes) names the page across rounds;
  `ask` is the one line the card shows. The board takes 1 to 40 items with short labels. Its answer
  gains `link`, the full page link: the board's own `url`, else `$KANBAN_VIEW` plus the answer's
  `view`. `$KANBAN_VIEW` is the origin the board serves its pages on (scheme, host and port, as
  `https://board.example:8443`), which may differ from the API's: a project sets it in its threads'
  environment or its page command. With neither, publish gives no link rather than guess one.
- The `html` is the page with every placeholder filled except the kit's own (`@@KIT_CSS@@`,
  `@@KIT_JS@@` and the web app, perf, sizes, costs, mixer and report parts), and pictures as relative `files/<name>`. No
  pictures inlined, so no 16 MB limit; the page itself stays under 2 MB.
- The board serves the kit from this repo's main: The round is in `<meta name="mock-round">`. `hosted.frame(content, base)` fills those
  placeholders, adds `<meta name="mock-host" content="board">` and a `<base>` where `files/` is
  served. The board frames that document sandboxed (scripts, no same origin), so page script never
  reaches the board, and has no storage.
- A component whose changes are not picks registers `Mock.hostPart(name, {label, get, set, said})`
  (sizes.js and costs.js do), so its state travels in `parts` and comes back on `restore`.
- Hosted, kit.js shows no copy box (a size lineup keeps its list and UNDO ALL), puts
  the asks on each item's pick row, and gives every labelled item a note line with a mic (⌘D on a
  desktop). It talks to its parent only by `postMessage`:

| Way | Message | When |
|---|---|---|
| page → board | `{mockkit: 1, type: 'ready', v: 1, title, round, items: [{label, name}], phase}` | once the kit has started; `phase` (`ideas` or `polish`) only on a page that declares one (Two phases) |
| page → board | `{type: 'state', picks, state, notes: {label: words}, parts, summary, picked, total, focus, questions, q, adds}` | after every pick, note and component change; on a page of questions (Questions) also `questions` (`[{id, state, picked, choices: {choice id: option id}, btn, lit, touched, back, close, reopen}]`, every question on the page: `btn` the button lit under it, `ideate` or `answer` in ideation, `ideate`, `polish` or `build` in polishing, `null` with none; `lit` `suggested` (dashed, from his picks) or `pressed` (solid), absent with no `btn`; `touched` true once he picked, lit, typed or pressed anything in it (a LOOKING AT press excepted); where the block holds them (r1105), `values` (`{range key: number}`), `view` (`{view key: option}`), `parts` and `said` (each tool's state and its line, by its part name) and `verdicts` (`{part id: keep|change|drop}`), toggles riding in `choices` as `on`/`off`; `back: {text}` after Not what I meant and `close: {text}` after Close question, with his words (`close: {text, suggested: true}` on a question the thread suggests closing, until he presses Keep open, then `keep: true`); `reopen: true` on a finalized or closed one reopened on the page, its `btn` from its row), `q`, the open question in view (`null` with none), and `adds`, the questions added on the page (on the round's board, below); each open or reopened question counts in `picked`/`total` once it has a button (or back or close) and says it in `summary` (`Q3 ANSWER D1, D3 · Q4 IDEATE MORE · Q2 BUILD B2; reach near the blow · Q5 not what I meant: "..."`); Not what I meant's and Close question's words never go in `notes`; the GENERAL NOTES box is item `ALL`, so its words are `notes.ALL` and `ALL note` in `summary`; `summary` reads `E1 Keep · E2 Change · E3 not picked yet · layout B`, each choice outside the items adding its `data-say` words at the end, so the board's send text carries every pick; `parts` is each component's own state (a size lineup's sizes, a cost chart's edits), which the board keeps with the draft and the sent round; `picked`/`total` count items with pickers plus one per such component; `focus` is the item dictation would write into |
| page → board | `{type: 'ask', item, name, ask, words, text}` | an ask pressed (Animate on an item with a flipbook plays it instead) |
| page → board | `{type: 'mic', item, key, up}` | the mic pressed, or ⌘D anywhere in the page (`key: true`, once per press, never for the key's repeats); `up: true` when that ⌘D is let go, which the board reads as the end of a held dictation |
| page → board | `{type: 'key', key: 'Escape'}` | Esc the page itself does not use |
| page → board | `{type: 'back', to: 'ideas'}` | Back to Ideas pressed in a Polish page's kept box: the board puts the card back in the Ideas half |
| page → board | `{type: 'act', q, act: 'reopen'}`, `{type: 'act', act: 'add', text}` | Reopen on a finalized or closed question's line; Add a question with its words; only until the board says `round` |
| board → page | `{mockshell: 1, type: 'round'}` | once after `ready`, from a board that sends a round with one CONTINUE: from then on Reopen and Add a question wait on the page and ride in the state message (`reopen`, `adds`), never as `act` |
| board → page | `{mockshell: 1, type: 'restore', state, notes, parts, questions, adds}` | a draft or a sent round's picks, notes and component state; `questions` as the state message sends them, each kept only where it names this page's options and buttons, plus `new: true` on a question the board marks changed since the last round (the NEW chip) |
| board → page | `{type: 'goto', q}` | scroll that question into view (the bar's arrows and marks) |
| board → page | `{type: 'sent', q, act, say}` | a per-question send reached the thread (the board before `round`): it folds to one line saying `say` |
| board → page | `{type: 'note', item, text}` | dictated words: the note's whole text so far; `item` `Q3:back` or `Q3:close` is Not what I meant's or Close question's words box (its mic posts that item too) |
| board → page | `{type: 'listen', item}` | that note box shows listening (red); `item: null` stops |
| board → page | `{type: 'mic', why}` | why dictation cannot work here (the mics dim and say it); `why: ''` clears it |
| board → page | `{type: 'asked', item, ask}` | the ask reached the thread: its button gets a ✓ |

`node $KIT/shot.js --hosted FRAME.html OUT/` frames a page this way over a local server that closes
when it ends, sends each of these, and fails when one does not go through.

## Web app pages

For an app that runs in a browser, on several screens at once (a desk app, a big screen or TV, the phones in
the room), start from `webapp.py`. Its mock-ups are played, not looked at: every control the proposal adds
or changes clicks, opens, takes typing or drags, and what one surface does shows on the others.

- **Surfaces.** `host, tv = p.surfaces(('host', 'desktop', 'DM APP'), ('tv', 'tv', 'TV'))` puts each view at
  its real size, side by side at one scale (a row's surfaces share its width by their widths; `weight=`
  changes a share). Put a phone beside one desktop surface, or give the phones a row of their own: three
  surfaces in one row leave a phone too small to read. A surface narrower than 700 px is a phone: its menus
  and dialogs open as bottom sheets. Draw on a surface as on any stage (`bg`, `mock`, `word`).
- **State.** `p.store({...})` is the app's state at the start, apart from the picks. Each surface draws
  itself in `Mock.view('host', (store, picks, node) => ...)` over a `stage.view('host', cls='kfill')` box,
  and draws again after every `Mock.put(patch)` (or `put(s => patch)`) and every pick. So a press puts, and
  every surface follows; nothing is copied by hand between surfaces. A view returns its nodes, or draws into
  `node` and returns nothing.
- **DOM.** Build with `Mock.h('button.btn.primary#go', { onclick: (e, el) => ..., data: { id }, style }, 'Go')`:
  strings are text, never markup, so data can't inject HTML. `bind: 'title'` ties a field to
  `store.title` as it is typed in (checkboxes and radios too), and a redraw keeps its focus and caret. An
  element with `onclick` is marked clickable (`Mock.hot(node)` marks another), and SHOW CLICKABLE outlines
  them all for the reviewer.
- **Widgets.** Call them from a click: `Mock.menu(button, [{ label, icon, hint, danger, disabled, onSelect },
  { separator: true }, { header: 'Group' }], { align: 'end' })` (a second press closes it; arrow keys move);
  `Mock.dialog({ title, sub, body, actions: [{ label, primary, danger, onClick(close) }], width, at })`
  (`onClick` returning false keeps it open; `at` is a surface name or a node on it, default the surface last
  pressed); `Mock.notice('phone', 'New in your journal', { tone: 'good', detail })`; `Mock.flash(selector)`
  after a put, to show where it landed; `Mock.sortable(list, { item: '[data-id]', onReorder: ids => put(...) })`
  (Alt+arrows by keyboard); `Mock.drag(node, { to: [zone], onDrop: (target, node) => ... })`. They draw in a
  layer inside the surface, so a redraw never closes them. Call `sortable` and `drag` on the nodes a view
  returns, each time it draws.
- **Look.** Widgets take their colours from `--wa-*` variables on `.stage` (`--wa-bg`, `--wa-raise`,
  `--wa-fg`, `--wa-accent`, `--wa-line`, `--wa-radius`, `--wa-font`...). A project's add-on points them at
  its app's own tokens (`.stage { --wa-accent: var(--accent) }`), and the views use the app's own classes.
- **Steps.** `p.steps('step', [('1', '1 · Before'), ('2', '2 · Revealed')])` walks a flow a moment at a
  time: `when='step=2'` shows a thing at that step, and `Mock.on((s, key) => key === 'step' && put(...))`
  sets the store for it. It is not a pick and never reaches the send.
- The picks stay what the reviewer answers: put each direction on a choice up top (`look A`, `look B`) and
  let the views read `picks.look`; the played state is not sent.
- `shot.js` shoots each step, fails on a view that draws nothing, and presses everything clickable on the
  surfaces, failing on any error.

## Questions

A prototype's page lists its questions in order, each in the state the card holds for it (r1021): **ideation**
(four or five quick options), **polishing** (narrowed to one or two, in the real look), **finalized** or **closed**.
Under each open question one row of buttons says what Mark wants of it (r1043): IDEATE MORE or ANSWER in ideation,
IDEATE, POLISH MORE or BUILD in polishing, and a quiet Close question. The page lights the likely one dashed from his
picks ("suggested from your picks"): ideation with an option picked lights ANSWER (a note too), with none IDEATE
MORE; polishing lights BUILD once he touched it, POLISH MORE with a note on it, and nothing while untouched. Any
other picker inside the question block (a choice row, toggle, verdict or stage action put there with `p.into(q)`, or a
part such as a mixer, cost chart or number panel, which counts once it changes after his last press in that block)
touches it the same way. Its value rides in the page's `state` and `parts`, and its words travel with the question
(r1131): in its summary line and as the question's `said` ("turn Hard", an item's verdict as "V1 Keep", a stage action's
key as "lean hard"), so the thread reads it under that question and never beside the questions. In ideation ANSWER stays IDEATE MORE
and can't be pressed until an option is picked, since the board refuses ANSWER with none. A press
makes it solid; pressed again it lets go. A press of ANSWER, IDEATE MORE or POLISH MORE also folds the question to one
quiet line (r1079): a pink tick, its id and title, the button's word and his picks; the page then moves on to the next
question with no press. A tap on the line opens it with the press kept and a Fold link in its row; BUILD, a polishing
IDEATE, Close question, Not what I meant and a dashed suggestion never fold, and a round restored from the board's
draft opens folded, with no motion. Nothing of the fold is stored or sent. Nothing leaves the page until the round's one CONTINUE in the board's bar,
which sends every question's button at once; BUILD finalizes there. The thread then chooses an ANSWERed ideation
question's next state (polishing, or another ideation round) and says so on the next round with `did`; Not what I
meant on that line shows the question back where it was, opens a words box (dictation hosted) and rides with
CONTINUE. The thread never finalizes, closes or reopens: the board refuses an upload that does. A question that went
out of date it suggests closing instead (r1095): `suggest_close=` folds it to its title and the why with Close
question lit and Keep open, and his CONTINUE closes it unless he pressed Keep open. Start from `questions.py`.

- `question(id, title, state, ...)` once per question, in the card's order and with its ids (Q1, Q2...). A page has
  questions or a phase, never both.
- **Ideation**: `today()` then three to five `idea()` calls after it, drawn as on an Ideas page (code, or the app's
  own classes over a still of today with `screen`). The chips show one option at a time; pressing the option on show
  picks it (POLISH) or drops it again, and TODAY is there to compare against, never picked.
- **Polishing**: `answers` the one or two it was narrowed to, `choices` the finer choices beside the preview
  (`[(id, TITLE, [(option id, name)], picked)]`, none is fine), then a `preview()` per answer and combination worth
  showing, each a real capture (`shot`: a picture, or a film, `.mp4` or `.webm`, which plays looping and
  muted) with its capture record beside it: `<shot>.real.json`, `{kind: game-render |
  game-film | page-capture, sha256: of the shot's bytes, by, t}`, which the capture step writes (`macq.py fetch`,
  the page-capture helper), never the thread. The stamp under it names the kind only; pagekit refuses a record of
  another picture, and the board refuses a polishing preview with none. Everything lit is his pick.
- `did=(head, why)` on an open question the thread moved or kept since the last round: head `MOVED TO POLISHING`,
  `STAYS IN IDEATION` or `BACK TO IDEATION`, why one sentence in his terms (`You took on D1 and D3 with no notes.`).
  `new=True` draws the NEW chip; the board also marks it, from what changed since the last round.
- `ask=True` on a question the thread adds after the prototype's first round: the board takes a new question then only
  with `ask: true` on it and the page's ask (`publish(slug, ask)`) naming its id and why. It starts in ideation.
- `suggest_close=why` on an open question his notes made moot or another question covers: one sentence in his terms
  (`Your general note replaced the story's order, so this is moot.`), never with `did`. It stays at its state on the
  card; the board closes it at his CONTINUE ("closed on the thread's suggestion") unless he kept it, and then tells
  you he kept it open: don't suggest it again without something new.
- **The kit's own pickers** (r1105). `question()` returns the block: `q.row(key, label, [(id, name)], today=)`,
  `q.toggle(key, label, words)` and `q.range(key, label, min, max, step, unit, today)` are finer choices (picking in
  one touches the question, lights its suggested button and rides in its `choices`, a toggle as `on`/`off`, a slider's
  number in `values`), beside the preview in polishing and in YOUR ANSWER in ideation. In ideation, `q.row('answer',
  label, [(id, name)], today='one line on today')` is the options themselves in place of tiles: TODAY first and never
  picked, a press shows that option on the stage and picks it to polish (or lets it go). `with p.into(q):` adds the live
  stage (a stage, a player) left of YOUR ANSWER (above it on a phone), which follows the picks through
  `when="Q1.answer=R2 Q1.tint=gold"` or `Mock.q('Q1')` (`{answer, picked, choices, values, view, verdicts}`, answer
  the option on show) in its draw code. `q.view(key, label, options)` is LOOKING AT, under the stage: it changes what is
  shown and travels as `view`, never as an answer, and touches nothing. `q.tool(p.mixer(...))`, `q.tool(p.costs(...))` or
  `q.tool(p.sizes(...))` opens that tool in the question; what he leaves in it rides as the question's `parts` and
  `said` (the lineup's part is `sizes`). `parts=[(id, name, one)]` on a polishing question puts Keep / Change / Drop on each part
  (`verdicts`): any part on Change suggests POLISH MORE and BUILD can't be pressed until none is; BUILD is suggested
  once every part is judged; a Drop is said as left out of the build. `shown=` is the SHOWN AS line: say why whenever a
  question holds more than tiles and previews. No table says which way fits which question: choose, and say it there.
- **A preview's tools** (r1105). `before=` a stamped capture of today makes AGAINST TODAY, the compare line;
  `insets=[((x, y), zoom, caption)]` (x, y in the shot's pixels) CLOSE-UPS of it; `extra=[(path, caption)]` MORE ANGLES,
  more stamped stills. They sit as tabs over the preview, THIS ROUND first, one at a time. A film preview gets play,
  pause and a scrub line. `live=markup` draws UI (the app's own classes, in the shot's pixels, `when="Q9.corner=tl"` on
  its parts) live over `shot`, a stamped capture of the screen it sits on: stamped LIVE · OVER A GAME RENDER, and BUILD
  may go on it. Live is for UI over a still capture only (never a game film); it takes `extra=` but no `before=` or
  `insets=`, which would show the capture without the UI. pagekit refuses any of these pictures without its capture
  record. **Pitch cards**: `idea(..., kind='pitch', art=, tags=, rows={'How': ..., 'Get': ..., 'Costs': ...})` (and
  `today(one, kind='pitch', rows=)`) for options with nothing to draw; the chips switch and pick them as any option.
- **Finalized**: `answers` with the one in `picked`, `art` a small picture of it, `choices` with the picks he made.
  **Closed**: `why` the reason. Both are one line with Reopen.
- `meta()`, `page.json` and the upload carry `questions` (`[{id, title, state, answers: [{id, name}], picked,
  choices: [{id, title, options: [{id, name}], picked}], previews, did, new, suggest_close, ask, views, parts, shown}]` (a toggle
  choice adds `kind: 'toggle'` with options `on`/`off`, a range `{id, title, kind: 'range', min, max, step, unit, today,
  picked: number}` with no options; `views` `[{key, label, options, picked}]`, `parts` `[{id, name, one}]`, each only where
  given), `previews` on a polishing one as
  `[{file, src, answer, when, kind, sha256, by, t}]`, `file` its name under files/, `sha256` the source shot's, plus
  `live: true` on a live one (its own file and record are the base capture's), `before` and `extra` (each that same
  `{file, src, kind, sha256, by, t}` shape) and `insets` (`[{at: [x, y], zoom, cap}]`) where given); the h1's line counts what is open and finalized unless
  `sub` is given. Open questions are items (a note on each as a whole), and so are an ideation question's ideas.
- Standalone the kit draws the board's round bar itself under the page: how many open questions are left (no press,
  Close question or Not what I meant) with a button jumping to each, an arrow opening one line per question (its button as a chip and what is picked), and CONTINUE
  (CONTINUE TO BUILD when every open question is on BUILD), which checks first while one has no button and only says
  what it would send. Hosted the board draws it. `shot.js` checks the chips, the choices, the preview, the row, the
  did line, the stamps, the fold, the bar, the kit's own pickers in a question, a preview's tools, film controls, a live preview
  and a pitch-card option, and hosted, every message above.

## Reports

A report is a write-up a job puts in front of the reviewer when a question or a short message can't hold it: why a
check failed and the fix, what a review found. The board puts it on the job's card as REPORT FOR YOU and holds the
job until the reviewer opens it; it reads on the card pop-up's Report tab, about 740 px wide, beside the card's chat,
where the reviewer's questions and the job's answers go. It has no picks, notes or send. Start from `report.py`.

- `Page(title, kind='report', rev=N, sub=...)`: the title the card shows, the revision (1 first; a later upload of the
  same report is N+1 and replaces it), `sub` the line under the title (where it comes from). No `round=`, `phase=` or
  `app_css` (off by default: the report is in the board's own palette and type, `report.css`).
- `summary([...])` once, before the first section: the lines the reviewer should take away. The card shows the first.
- `section(title, changed=None)` starts section `s1`, `s2`, ... (addressable as `#s2`; the page goes there on load
  and on a hash change). What follows goes into it: `text()`, `figure()`, `sound()`, `stills()`, `stats(...,
  pick_rows=False)` with `None` labels, `bars(..., title=)`, `columns()`. On a later revision, `changed=` says what that
  revision changed in the section: CHANGED IN REV N over a green bar down its body, and CHANGED beside it in the contents.
- The header line (`REPORT · REV 2  6 min read · 2 pictures · 1 clip · 1 table`) and the contents list are drawn when
  the page renders. Reading time is words / 220, rounded up.
- Every report carries one block the board reads instead of the markup (Contract A of the board's reports build):
  `<script type="application/json" id="mock-report">{"v": 1, "title", "rev", "summary": [plain lines], "words",
  "has": {"pictures", "clips", "sounds", "tables", "charts"}, "sections": [{"id": "s1", "title", "changed": null or
  words}]}</script>`.
- `publish()` sends `kind: 'report'`, `rev`, `round` = rev, `items: []` and `ask` = the title when none is given; the
  workflow's report command runs it. pagekit refuses a report with picks, items, questions or no section.
- Hosted, the frame has a `<base>` where its files are served, so `report.js` scrolls the contents' links itself; a
  plain `href="#s2"` would load that folder in the frame. `shot.js` checks the block against the page, every contents
  link, the address and the clips, standalone and hosted.

## Two phases

Pages with `questions` (above) replace the two phases for a new prototype; a page that declares a phase builds as
before.

A prototype goes through two phases, **Ideas** then **Polish**, and each round's page says which with
`Page(..., phase='ideas')` or `phase='polish'`. The phase travels in `meta()`, `page.json`, the upload and the
`ready` message; a page with no phase is any other page and works as before.

- **Ideas** (`ideas.py`). At least four ideas a round, grouped by the question each answers: one `group()` per
  question (Q1 Where does the speed sit?), a `today()` tile first so each idea is judged against what the game does
  now, then its `idea()` cards. A question's ideas are variations of one thing, so the page shows them one at a time
  in one big view under a row of buttons, TODAY first (r913: in a grid the reviewer could not tell which ideas were
  variations of the same thing); SIDE BY SIDE on the IDEAS bar lays them out at once. Every idea is a quick animation run by a draw function in
  `Mock.ideas({...})`. An idea about the UI (a panel, a readout, a card, a button) is built from the app's own
  classes (`@@APP_CSS@@`, the project's add-on) laid over a still of today's screen, cropped with `view` to the part
  it changes and shown at 1:1, so it looks like the real UI and the reviewer can judge it as UI (r444: flat shapes
  could not be judged as UI, and one big grid of ideas could not be read). An idea about the world may be a plain
  drawing in code: flat shapes, a gradient jet, fading particles, a readout bar, with real motion and the numbers
  that decide it, over today's screen where that helps. No art pass and no hand-drawn styling: a drawing too bare
  to decide on is as wrong as a finished one. The answer is the switches: each idea left on is one to go with (its pick
  `yes`), more than one when they combine; once one is on, the rest of its question are `no`; Keep today puts them all
  on `no`, and with none on they stay unpicked. MOVE FORWARD takes the ideas on `yes`. Each idea, each question as a
  whole and the page take a note on what is missing or
  wrong. pagekit refuses an idea outside a group, a group with no ideas, fewer than four ideas, and anything that
  shows a capture of a new look, a film or a render (`stage.bg`, `stage.hud`, `compare`, `stills`, `flip`,
  `videos`, a mixer's video, `inset(shot=...)`); a still of today goes only under the ideas, as `screen`.
- **Polish** (`polish.py`). Only the ideas kept, in the real game's look: renders, captures and films. The POLISH
  bar comes with the phase; `kept()` is required and sits under it on every round, with Back to Ideas. The rest of
  the page is any round's page, its items on Keep / Change / Drop.

The board draws the two buttons that end a round (Revise and Move forward) in its send bar; the page has none.
`shot.js` checks an Ideas page's cards show from their buttons, draw and move, and that the switches set yes and no,
and a Polish page's kept box.

## Markup

What pagekit writes, for reading a built page or adding a component.

```html
<div class="seg" data-pick="layout">                    <!-- one choice; first button (or aria-pressed="true") starts picked -->
  <button data-v="A" data-say="layout A">A · Corner card</button>
</div>
<button class="tog" data-pick="motion" aria-pressed="true" data-say-on="motion on" data-say-off="no motion">Slide in</button>

<div class="stagebox"><div class="stage" data-size="1440x900">   <!-- 1:1, fits narrow pages; VIEW 1:1 scrolls -->
  <img class="bg" data-when="layout!=today" src="@@IMG:shots/01-today.png@@" alt="">
  <div class="panel mk" data-when="layout=A,B motion">...</div>
</div></div>

<div class="picks"><h3>COPY FOR THE CHAT</h3>
  <pre data-format="THING: {layout}; {motion}"></pre>
  <div class="row"><button class="kbtn gold" data-copy>COPY</button><span class="ok"></span></div></div>

<div class="note" data-item="A" data-asks="more clarify" data-when="layout=A"><h3>CORNER CARD</h3>   <!-- gets "A" and two asks -->
  <div class="pickrow"><div class="seg" data-pick="a" data-verdict></div></div></div>      <!-- Keep / Change / Drop, none picked -->
```

- An item is any element with `data-item="E2"`: a pitch card, a note, a table row, a scene row.
  The kit puts the label in a gold chip before its `h3`/`h2` (a row: its first cell) and its asks at
  the end of its `.body` or itself (a row: its last cell). Its name is `data-name`, else that
  heading. Keep labels short and unique on the page (E1, E2; A, B; S1...), since the reviewer names
  them in the chat. A page that draws items after load builds its own `.ilabel` and `.kasks`, as `perf.js`
  does for scene rows.
- Asks: offer only those that fit (a number gets Tell me more, a new look Show me in context, a
  dense idea Clarify, a still Animate). Each sends `Title · E2 Name` and what the ask means. Animate
  on an item holding a `.flip` plays it on the page with no send. Where the page cannot send, an ask
  copies its text for the chat instead.
- `{items}` is the default `data-format`: one line per item that holds picks, `E2 Name: Later`.
  Only `{items}` and `{verdicts}` add labels for you; a custom `data-format` or `Mock.picks` names
  them itself, as in `data-say="layout A"`.
- The standalone build's `.picks` row (COPY) exists for local checks only; a hosted page hides it
  and the board's send bar sends.
- `{verdicts}` in a `data-format` (or `say('verdicts')` in a custom `Mock.picks`) groups every
  `.seg[data-verdict]` by its pick in button order. Each is named by its item's label and name,
  else `data-verdict="..."`, else its card's `h3`.
- `data-when="layout=A,B bg!=dim motion !cheat"`: every space-separated term must hold. Notes,
  backdrops and mock panels all use it. Use it for anything that depends on a pick.
- Every `.stage` carries each pick as `data-<key>`, so CSS can target picks, as in
  `.stage[data-bg="blur"] .bg { filter: blur(6px) }`. A pick (or `data-set` key) cannot share a name
  with the stage's own attributes: `size`, and any `data-*` written on the `.stage` in the markup.
  The page stops with a red bar naming the pick, so rename it (`scale`, `panel-size`).
- In the copy box, `data-format` splits into items on `;`. Each `{key}` becomes that pick's
  `data-say` (or its label). An item whose key gives no words is dropped.
- Inside the stage, `data-set="sit=report rpt=feature"` sets state, which is useful for tabs
  inside the mock. `data-toast="OPENS SETTINGS"` flashes a line, and `data-replay` restarts the stage's
  animations.
- `<div class="compare" data-before="TODAY" data-after="LAYOUT A">` with two `<img>` gives a
  before/after slider. `<div class="stills">` with `<figure><img data-full="...">` builds a gallery
  that opens each still at 1:1.
- In script, `Mock.state` holds the picks, `Mock.set(k, v)` changes one, and
  `Mock.on((state, key) => ...)` runs after every change. `Mock.keys({ Escape: fn })` skips keys
  pressed while typing. `Mock.frame(t => ...)` animates, `Mock.toast(t)`, `Mock.replay()` and `Mock.text()` (the copy text) are also
  available. `Mock.picks = (state, say) => '...'` replaces the format. To keep state that is not a
  pick, set it on `Mock.state` before the page loads, as in `Mock.state.open = false`.

### Insets

```html
<div class="inset" data-at="725.8,459.8" data-zoom="4" data-size="720x360">
  <img alt="" src="@@IMG:shots/04-close.png|png@@">   <!-- the full capture; kit.js draws the crop -->
  <canvas class="fx"></canvas>                        <!-- optional: draw over the close-up -->
  <span class="cap">THE DOCK AT 4 ×</span>
</div>
```

`data-at` is the stage spot to centre on. A stage point lands in the
inset's canvas at `(x - at.x) * zoom + w/2`, `(y - at.y) * zoom + h/2`.

`.inset.live` (no `img`) copies the stage's `img.bg`, canvases and `img.hudl` every frame, so an
animation drawn on `canvas.fx` can be watched up close. It redraws when a player or `Mock.frame`
step, a pick or `data-at` changes, and only while on screen, so draw through those. Set `data-at` from your draw function to
follow something; `data-stage="#id"` picks a stage other than the first. DOM mock panels and
`.wtag` plates are not copied.

### Motion

Every animation stops on its own: it plays once per press and holds its last frame.

```js
Mock.player('#player', {           // an empty <div id="player"> under the stage
  length: 12, speeds: [0.25, 1, 4], speed: 1,
  phases: [[0, 'It leaves the lane.'], [4, 'The sun bends it round.']],
  draw: t => { /* draw the stage at t seconds */ },
});                                 // returns { play, pause, seek(t), t, playing }
```

A flipbook plays real frames of the app. Record them with the project's capture tool, stack them, and
point a `.flip` at the strip:

```sh
python3 $KIT/strip.py pics/fling.jpg out/frames/*.png --record 6 --w 640 [--crop x,y,w,h]   # every 6th of 60 frames: 10 a second
```

```html
<div class="flip" data-src="@@IMG:pics/fling.jpg|q=82@@" data-frames="84" data-fps="10" data-alt="The Fling plate"></div>
```

`strip.py` prints the `data-frames` and `data-fps` to use. JPEG stops at 65,500 px tall, so lower
`--w` or raise `--every` for long clips.

### Tables and rounds

```html
<div class="round" data-round="7" data-changed="E2 E5" data-new="E8" data-dropped="E4"><p>Optional words.</p></div>

<table class="stats" data-pick-rows>
  <thead><tr><th>CRAFT</th><th>HULL</th></tr></thead>
  <tbody><tr data-item="D2"><th>Barge</th><td data-was="160">200</td></tr></tbody>
</table>
```

A cell whose text differs from its `data-was` shows `160 → 200` and is marked. `data-pick-rows`
adds a PICK column with Keep / Change / Drop on every labelled row; the pick key is `row-` and the
label in lower case. A wide table scrolls inside its box, never the page. A new `data-round` also
starts the saved picks afresh.

### World effects

A storm, a fog or a field drawn into the world has to sit under the HUD. Capture each shot twice,
with the HUD shown and with it hidden, and `python3 $KIT/hudsplit.py BARE FULL OUT` turns each pair into the bare world (`NAME-bare.png`) and the HUD alone over transparency
(`NAME-hud.png`). Laid back over the bare frame, the HUD reproduces `NAME.png` to within a level.
Then stack the layers:

```html
<div class="stage" data-size="1440x900">
  <img class="bg" alt="" src="@@IMG:shots/front-bare.png@@">
  <canvas class="fx"></canvas>                                   <!-- the effect, under the HUD -->
  <img class="hudl" alt="" src="@@IMG:shots/front-hud.png|png@@">  <!-- |png keeps the alpha -->
  <canvas class="fxtop"></canvas>                                <!-- warnings, labels over the HUD -->
</div>
```

A canvas with no `width`/`height` gets the stage's size. To line the effect up with the world, have
the capture tool report the camera and where things sit on screen, and map world points to the stage
with it.

### Readable words

Every word over the app's world must stay readable: on a dark plate, and never over a moving thing,
the HUD or another word. The kit enforces it.

```html
<div class="wtag" data-anchor="812,430" data-leader style="--c:#7fe0ff">ORLA<small>CARGO BARGE</small></div>
```

```js
Mock.on(() => { Mock.ship(812, 430, 40, 'Orla'); Mock.ship(640, 520, 30, 'the patrol'); });
```

- `data-anchor` is the stage spot the word belongs to. After every pick the kit puts the plate in
  the nearest free spot round it: `data-prefer` orders the sides (default `right,left,below,above`),
  `data-gap` is the distance from the anchor (default 14), and `data-leader` draws a line back in
  the plate's `--c` colour.
- The HUD keeps itself clear: every opaque pixel of `img.hudl` (World effects) is out of bounds.
  Without a split capture, list the HUD's boxes on the stage as `data-keepout="x0,y0,x1,y1;..."`.
- `Mock.ship(x, y, len, name)` keeps a thing of that length round (x, y) clear for one render; `Mock.keep([x0,y0,x1,y1], name)`
  does the same for any box; `[data-keep]` keeps an element's own box. Call them from `Mock.on`, so
  they move with the picks.
- `Mock.overlaps()` lists every word that runs off the stage, has no plate (a background, or a
  filled SVG shape, at least .55 opaque), found no free spot, or sits over a kept box, the HUD or
  another word. `shot.js` runs it at start and after every pick, and fails with the list.
  `data-over-hud` lets a word sit on the HUD (a HUD mock-up's own text); `data-noplate` excuses one
  word from the plate rule.

## Size lineups

Getting sizes right is hard on a still, so a lineup puts every thing side by side at true world
scale.

A project bakes its sprites with its own tool, writing
`s/*.png` and `sprites.json` into a page folder; copy `$KIT/sizes.py` there as `make.py`, retitle
it, edit the EDIT words and build. `examples/sizes/` is a small made-up one.

- `sprites.json` holds `sprites` (`{src, w, h, ox, oy, ppu, design}`: picture size, the sprite's
  origin in it, px per unit, and the length it shows) and `items` (`{id, key, name, use, len, group,
  mine}`, one per use of a sprite, with a short unique label; `mine` marks the player's own). `ref` names
  the item the dock compares to; `lines` adds a row of dashed reference lengths. Add or relabel
  items there by hand for anything else with a size, giving each a `type`.
- FILTER opens a small menu: one tab per facet (`facets`, `[{key, name}]`, the item fields it
  offers), each value an item holds a chip. Chips in one facet widen (Pods or Haulers), facets
  narrow (and Stations), and a narrowed facet drops items without that field; the first pick switches ROWS from
  the `group` rows (Rows as set) to One row, smallest first; a row per facet value is the third
  choice. HIDE ITEM in the dock takes items off, listed in the menu to bring back. With no `facets`,
  `type` (or the group) is the filter; the reference `lines` always show. `view` (`{filt, rowsBy}`) is where a viewer
  with nothing saved starts and where RESET returns; the first chip picked from it starts afresh. The filter and hidden items are kept per viewer; the baker chooses the facets.
- The sky is a world grid; the bar shows its small square's size. FIT ALL wraps long rows and stands
  each line's items on one floor (a small craft sits at a moon's foot), picking the wrap that shows
  everything largest beside the open changes panel; with many rows or on a phone it fits the width
  and pans down. Zoom runs from whole skies to close-ups; far out, the tags and heads hide.
- Click an item for the dock: a slider ×¼ to ×4, the exact length, what it was and its ratio to
  `ref`, Reset, Hide item and Tell me more. Shift-, Ctrl- or Cmd-click (Add on tap on a touch screen)
  picks several: the slider scales them together, a length sets them all to it, SAME SIZE AS
  matches the rest to the first, and ALL N OF THESE picks every use of one sprite. SIZE
  CHANGES lists `N12 Name · use: 14.5 → 18.0 u (×1.24)` per
  change; COPY and the board's send bar carry it like any picks, and the sizes stay in the viewer's browser
  until Undo all, kept by sprite, use and length (so a new bake that renumbers labels cannot move them) and
  started afresh by a new `data-round`.
  `Mock.sizeAt(id)` gives an item's screen point, for a test to click it.
- In a question, `q.tool(p.sizes(words, sprites))` puts the same lineup in a box of that question (one lineup a page):
  the page keeps its body and copy box, the lineup's sprites are not page items (no Tell me more), its changes list in
  the box's SIZE CHANGES and under SIZES in the copy text, and hosted they travel as that question's `sizes` part with
  its said line. Plain scrolling scrolls the page past it; a pinch or Ctrl-scroll zooms. Folded, the box refits when
  the question opens.
- The sprites draw nose along +x. On any other page, put `sprites.json` in a `script` tag
  (`@@FILE:sprites.json@@`), then `Mock.sprites(list).then(() => Mock.ready(draw))`, where draw
  calls `Mock.sprite(ctx, sprites.KEY, x, y, angle, len)` for each: origin at (x, y), `len`
  canvas units long. Use it in place of a hand copy of the app's drawing code. `Mock.ready(fn)` runs fn once
  the kit has sized the stage's canvases (which clears them), or at once if it has.

## Cost charts

A cost chart lays every price out as bars, so a dear tier or a cheap outlier shows at a glance,
and the reviewer tunes the numbers on the chart itself. Copy `$KIT/costs.py`, or call `p.costs(data)` on any kit
page. Each `.costchart[data-src="ID"]` reads
`script#ID` (give the chart and the script different ids); several charts share one page and one
copy box.

- The JSON: `resources` (`{key, name, color}`, the pieces' order), `pips` (`{key, color, rarity,
  where}`, salvage drawn as squares under a part), `group` (`{name, min, max}`, the tier rows sort
  into), `kinds` (`{name, color}` per part kind, the line under each part and the legend), and
  `rows`: `{id, name, sub, group, segs}`, each part `{id, kind, label, group, costs, pips}`. A part
  with its own `group` is an Mk with its own tier (the row sorts by its first). A `fixed` part
  follows a rule (upgrade levels) and draws as one block in its kind's colour with no handles; a
  `placeholder` part is a dashed box with that word (found, never bought). `weights` counts a
  resource as that many of the first in totals; `pipWeight` gives salvage a length on the bar.
- On the chart: drag a piece's end to change that resource (to nothing removes it), the knob above
  a part to scale all of it, a run of squares' end to change the count; − and + move a row (every
  Mk) a tier; drop a palette chip on a part to add a resource or one salvage; click a name to type
  every number. Hold and drag the empty chart to zoom (up and down) and slide; a finger only
  slides, and − + FIT ALL zoom. Narrower than STACK_W, each name sits over its bar.
- Each change is a line, `REFINERY research ORE: 100 → 120`, under the chart's label when it is an
  item; COPY and the board's send bar carry them. Edits stay per viewer until UNDO ALL, keyed by the chart and
  the round banner's round, and an edit whose row or part left the data is dropped.
  The lines follow the page's own picks (`Mock.extras`), so a chart sits beside pickers and verdicts.
  `Mock.costAt(chart, id, what)` gives a row's name, or a part's `end`, `knob` or resource piece, on
  screen, for a test to press.

## Sound mixer

A sound round where the reviewer arranges the sounds: `p.mixer(groups, start=...)` on any kit page puts a
mixer there; `examples/mixer/make.py` is a worked one.

- Each group belongs to a game event `{name, lead, start, end, after, hold, why}`: four trigger points in
  seconds (LEAD-UP, START, END, AFTER), and `why` says what fires each, shown as its tooltip. `hold: True` means
  the game decides the event's length (a cruise): the band reads GAME DECIDES with the END given as a preview.
- Each track is `{id, clip, name, at, len, vol, lock, fi, fo}`: `clip` a path from the page's folder, `len`
  longer than the clip loops it, `lock` a trigger point it is held until (it stretches with the event),
  `fi`/`fo` fades. Track ids are unique across the mixer; they label the sounds in the send.
- pagekit bakes each clip's waveform with ffmpeg (50 columns a second), so ffmpeg must be on the build
  machine, and puts the clips through `sounds()`: each voice is a crossorigin `<audio>` into Web Audio,
  never a fetch.
- `start` is the mix a send carried (the board returns it as the round's `parts.mix`), as a dict or a
  `.json` path: the next round opens on it, and the send says only what changed since.
- On the page: drag a clip to move it (it hangs on the nearest trigger point at or before its start, as
  `@START +0.3`), ⌘/Ctrl-drag to copy it, its top corners to fade, its edges to trim or lengthen (past the
  clip's own length it loops; dropped on a trigger point it is held there); double-click an empty row to add
  the sound. Starts, ends and fades snap to the group's trigger points, else to 0.1 s (Shift: free). Drag an
  event's band to move it and every clip hung on it, or one point to retime it. One LOOP CROSSFADE sets the
  equal-power seam of every looped clip. Space plays and stops the mix; Delete or Backspace removes the
  selected clip.
- The mix is the page's hosted part `mix` (`Mock.hostPart`), labelled SOUND MIX, so a draft and a sent
  round carry it whole, and the send's words list each change: `CR1 Sub drone, beating now 4.1 s @LEAD-UP
  +0.7, loops to 13.0 s, fade in 0.9 s, fade out 5.0 s`. Standalone the same line closes the copy box.
  `Mock.mixer(id)` gives a mixer's `state()`, `playing()` and `at()` (the playhead), for a test.
- Every play stops by itself: the mix at its last sound, a group at its AFTER point, a sound at its last clip.
- `video=` a recording of the game (an H.264 .mp4 at the game's frame rate, or `{'clip': path, 'name': words}`)
  plays in step with the playhead: a real `<video>` through `videos()` (8 MB at most hosted), never a strip of
  stills. While the mix plays it is sought when more than 0.25 s off, else its rate is nudged between 0.9 and 1.1;
  stopped, it shows the frame at the playhead. A VIDEO row holds it on the timeline: drag it to line it up (it snaps
  to every event's trigger points) or its left edge to start it later in; the send says `video at 1.2 s, from 0.5 s
  in`. Beside the video, IN THE GAME NOW lights each event while it runs. The view stays on screen while scrolling:
  left of the timeline at 1,500 px wide or more, pinned above it narrower. pagekit reads the video with ffprobe and
  bakes the row's thumbnails with ffmpeg (one 128 px frame every 0.5 s, cached in the temp folder).
  `Mock.mixer(id).video()` gives the `<video>`.

## Perf pages

A perf comparison starts from `perf.py`, not `template.py`. It has no stage: the numbers are
the page. Copy it next to your logs as `make.py`, fill in the EDIT parts, build and check it the
same way. `examples/perf/` is filled with made-up logs.

- `script#perf` holds the data as JSON. `targets` (`{ "floor": 90, "aim": 120 }` unless set) is the
  frame-rate floor and aim; the ms budgets follow from them.
- Each entry in `pairs` is one scene, before against after. Give the numbers (`"unit": "fps"` or
  `"ms"`, `before`, `after`; `before: null` is a fix still open), or give `runs`: per-frame logs,
  each `{ "side": "before" | "after", "label", "log": "<script id>" }`, whose pooled median is the
  headline. `"part": true` marks an ms number that is one piece of a frame (one pass, one draw), so
  it gets no budget chip. `fix`, `measured` and `when` print under the name; `note` above the detail.
  Every pair says where it was measured: numbers from different sessions are not comparable.
- `script.perflog` holds one frame log as is (`@@FILE:logs/x.txt@@`): a `# frames N | CPU work ms
  median ... | GPU wait ms median ...` summary line, then `cpu_ms [gpu_ms]` a frame. With the GPU
  column the page offers CPU WORK, GPU WAIT and CPU + GPU. A summary line that carries the present
  interval shows it in the run table as fps.
- Runs give the frame-time trace (point at it to read a frame), the percentile curve with the tail
  stretched, and a table per run, so the spread between runs shows beside the change. Take them
  from release builds in one session, before and after alternated.
- `script.perfpasses` holds a pass-skip sweep, one `<pass>: <summary line>` a line,
  and draws the ms saved with each pass skipped. The `none` line (or `data-base`) is the full
  frame; `data-metric` is `work`, `gpu` or `total`.
- Each scene row is an item, `S1`, `S2`... in data order (or the pair's `item`). The copy box gives
  the picked scene's change, its label first, and how many scenes meet each line.

## Placeholders (`build.py`)

`@@KIT_CSS@@` `@@KIT_JS@@`, `@@PERF_CSS@@` `@@PERF_JS@@`, `@@SIZES_CSS@@` `@@SIZES_JS@@`,
`@@COSTS_CSS@@` `@@COSTS_JS@@`, `@@MIXER_CSS@@` `@@MIXER_JS@@`, `@@WEBAPP_CSS@@` `@@WEBAPP_JS@@`, `@@APP_CSS@@` (see Project add-ons), any placeholder an add-on
defines, `@@IMG:path|w=960|q=84|crop=x,y,w,h|png|webp@@`, `@@SND:path@@` (a sound clip as a data: URI;
hosted, a file), `@@VID:path@@` (a video, the same way), and `@@FILE:path@@` (a text file inlined, its own placeholders filled). Paths resolve from the page's folder, or from `--assets DIR`. A
placeholder left unfilled fails the build. For custom picture work, such as a composite, run
`from build import uri` in your own script.

## Gotchas

- Check a page as a phone, not only at a narrow width: a local check of `page.built.html` in a phone emulator needs `<meta name="viewport" content="width=device-width,initial-scale=1">` added first, or it lays the page out 980 px wide. `shot.js`'s phone shot (390 px wide) covers the layout but not touch sizes.
- The board can load a page into a frame the reviewer already has open and run its scripts again. Keep the page's own script inside the template's `(() => { ... })()`, since a
  top-level `const` or `let` throws "already declared" there and the page goes dead. Animate with
  `Mock.frame(t => ...)` rather than `requestAnimationFrame`, so the old round's loop stops.
  `shot.js` runs the scripts a second time and fails if they throw.

- Inside the stage, `position: fixed` means fixed to the stage, because the stage always carries a
  transform. An app panel that is fixed and centred needs `top`, `left` and `transform` reset to sit
  somewhere else.
- On the board a page runs up to 2,400 px wide, so a picture styled `width: 100%` would be as tall as the page is wide. The kit caps every `img` and `video` outside a stage at `--k-maxh` (80vh) with `object-fit: contain`; a page's own `max-height` wins. `shot.js --hosted` fails a picture taller than its 2,560 px wide frame.
- `vw` and `vh` in an add-on's scoped CSS are rewritten against the stage size, not the browser's.
- The kit's fonts are a system stack (Avenir Next and SF Mono on a Mac); a cloud container
  substitutes its own, so text widths in a cloud check run slightly off.
