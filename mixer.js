// Sound mixer: sound clips in groups, each group tied to a game event with four trigger points (LEAD-UP, START,
// END, AFTER), on a timeline to move, copy, trim, fade and loop them, played as the whole mix, one group or one
// sound. The mix is a hosted part, so a send carries it whole and says each change in words (README: Sound mixer).
// Each `.mx[data-src="ID"]` reads `script#ID` (pagekit's mixer()); its clips come from pagekit's sounds(). Load after kit.js.
(() => {
  if (!window.Mock) throw new Error('mixer: load kit.js before mixer.js');
  const run = window.__mockKit;
  const sig = { signal: run.signal };
  const MK = ['lead', 'start', 'end', 'after'], MKN = { lead: 'LEAD-UP', start: 'START', end: 'END', after: 'AFTER' };
  // SNAP: the grid a drag lands on (s); MAG: how near a trigger point (px) pulls a drag onto it; AHEAD: how early a
  // voice is made before its clip starts (s); DRIFT: how far an <audio> may wander from the playhead before it is
  // put back (s); CLICK: the shortest fade-out, so a cut never clicks.
  const SNAP = 0.1, AHEAD = 1.0, TAIL = 0.5, DRIFT = 0.12, MAG = 10, MINLEN = 0.1, CLICK = 0.015;
  // VSEEK: how far the video may be off the playhead before it is sought (s); VNUDGE: how far its rate may move off 1
  // to catch up (round 7 measured it within 0.01 s of the playhead after 5 s of play).
  const VSEEK = 0.25, VNUDGE = 0.1;
  const mk = (tag, cls, txt) => { const e = document.createElement(tag); if (cls) e.className = cls; if (txt != null) e.textContent = txt; return e; };
  const btn = (cls, txt, title) => { const b = mk('button', cls, txt); b.type = 'button'; if (title) { b.title = title; b.setAttribute('aria-label', title); } return b; };
  const fmt = t => { t = Math.max(0, t); const m = Math.floor(t / 60), s = t - m * 60; return `${String(m).padStart(2, '0')}:${s.toFixed(2).padStart(5, '0')}`; };
  const f1 = x => (Math.round(x * 10) / 10).toFixed(1);
  const sg1 = x => `${x < 0 ? '−' : '+'}${f1(Math.abs(x))}`;
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const dpr = () => Math.min(2, window.devicePixelRatio || 1);
  const mixers = [];
  let active = null;

  function mixer(root) {
    const D = JSON.parse(document.getElementById(root.dataset.src).textContent);
    const SRC = JSON.parse(document.getElementById('mock-sounds')?.textContent || '{}');
    const css = getComputedStyle(root);
    const COL = ['--g1', '--g2', '--g3'].map(v => css.getPropertyValue(v).trim() || '#ffc964');
    const colOf = gi => COL[gi % COL.length];

    // ---- the mix: every group is a game event with four trigger points the game fires; a sound row holds any
    // number of clips, each hung on a trigger point (its start keeps its offset from it) and optionally held on one
    // (it runs until that point fires, its fade-out ending there). A clip: at, len, in (trimmed off its start), fi, fo.
    // The video (pagekit's mixer(video=...)), when there is one, sits on its own row: at (s on the timeline) and in
    // (trimmed off its start).
    const T = {}, S = { xfade: D.xfade, master: D.master, groups: {}, tracks: {} };
    const VID = D.video || null, VLEN = VID ? VID.len : 0;
    if (VID) S.video = { at: 0, in: 0 };
    let uid = 1;
    D.groups.forEach((g, gi) => {
      S.groups[g.id] = { vol: 100, mute: false, solo: false, ev: { lead: g.event.lead, start: g.event.start, end: g.event.end, after: g.event.after, hold: !!g.event.hold } };
      g.tracks.forEach(t => {
        T[t.id] = { ...t, g: g.id, gi };
        S.tracks[t.id] = { vol: t.vol, mute: false, solo: false, clips: [{ u: uid++, at: t.at, len: t.len, in: 0, fi: t.fi || 0, fo: t.fo || 0, on: null, off: 0, lock: t.lock || null }] };
      });
    });
    const IDS = Object.keys(T);
    const EV = id => S.groups[T[id].g].ev;
    const gname = gid => D.groups.find(g => g.id === gid).event.name;
    function hang(id, c) {
      const ev = EV(id);
      let m = 'lead';
      for (const k of MK) if (ev[k] <= c.at + 1e-6) m = k;
      c.on = m; c.off = c.at - ev[m];
    }
    const dur = id => T[id].dur;
    const piece = (id, c) => dur(id) - c.in;
    const looped = (id, c) => c.len > piece(id, c) + 1e-3;
    const endOf = c => c.at + c.len;
    const xOf = (id, c) => Math.min(S.xfade, piece(id, c) * 0.45);
    // A held clip runs until its trigger point fires; its fade-out sits inside it, ending on that point (a fade
    // never makes a clip longer).
    const holdLen = (id, c) => Math.max(MINLEN, EV(id)[c.lock] - c.at);
    function tidy(id, c) {
      c.in = clamp(Number(c.in) || 0, 0, Math.max(0, dur(id) - MINLEN));
      c.len = Math.max(MINLEN, Number(c.len) || piece(id, c));
      c.fi = clamp(Number(c.fi) || 0, 0, c.len); c.fo = clamp(Number(c.fo) || 0, 0, c.len - c.fi);
      if (!MK.includes(c.lock)) c.lock = null;
      if (!MK.includes(c.on)) hang(id, c);
      c.off = Number(c.off) || 0;
      uid = Math.max(uid, (c.u || 0) + 1);
    }
    function load(v) {
      if (!v) return;
      if (v.xfade != null) S.xfade = clamp(Number(v.xfade) || 0, 0, 1);
      if (v.master != null) S.master = clamp(Number(v.master) || 0, 0, 100);
      if (VID && v.video) {
        const i = clamp(Number(v.video.in) || 0, 0, Math.max(0, VLEN - 1));
        S.video = { at: Math.max(0, Number(v.video.at) || 0), in: i };
      }
      Object.entries(v.groups || {}).forEach(([k, g]) => { if (S.groups[k]) Object.assign(S.groups[k], g, { ev: { ...S.groups[k].ev, ...(g.ev || {}) } }); });
      Object.entries(v.tracks || {}).forEach(([k, t]) => {
        if (!S.tracks[k]) return;
        const was = S.tracks[k].clips;
        Object.assign(S.tracks[k], t);
        if (!Array.isArray(S.tracks[k].clips)) S.tracks[k].clips = was;
        S.tracks[k].clips = S.tracks[k].clips.map(c => ({ ...c }));
        S.tracks[k].clips.forEach(c => { if (!c.u) c.u = uid++; tidy(k, c); });
      });
    }
    IDS.forEach(id => S.tracks[id].clips.forEach(c => hang(id, c)));
    load(D.start); // the page opens on the reviewer's last sent mix
    const snap = () => JSON.parse(JSON.stringify(S));
    const START = snap();
    const allClips = () => IDS.flatMap(id => S.tracks[id].clips.map(c => [id, c]));
    const vEnd = () => (VID ? S.video.at + VLEN - S.video.in : 0);
    const mixLen = () => Math.max(8, Math.ceil((Math.max(0, vEnd(), ...allClips().map(([, c]) => endOf(c)), ...D.groups.map(g => S.groups[g.id].ev.after)) + 1) * 2) / 2);
    function follow(gid) {
      IDS.filter(id => T[id].g === gid).forEach(id => S.tracks[id].clips.forEach(c => {
        c.at = Math.max(0, EV(id)[c.on] + c.off);
        if (c.lock) c.len = holdLen(id, c);
        c.fi = Math.min(c.fi, c.len); c.fo = Math.min(c.fo, c.len - c.fi);
      }));
    }

    // A looped clip plays as copies of its piece, each one crossfade earlier than the last ended (at most 400).
    function segs(id, c) {
      const d = piece(id, c);
      if (!looped(id, c)) return [{ k: 0, a: c.at, b: c.at + c.len, last: true, loop: false, X: 0, step: d, c }];
      const X = xOf(id, c), step = d - X, end = c.at + c.len, out = [];
      for (let k = 0; k < 400; k++) {
        const a = c.at + k * step;
        if (a >= end - 0.02) break;
        out.push({ k, a, b: Math.min(a + d, end), last: false, loop: true, X, step, c });
      }
      out[out.length - 1].last = true;
      return out;
    }
    // Equal power everywhere: a loop seam crosses sin in with cos out, and a clip's own fades use the same curves.
    function env(sg, t) {
      if (t < sg.a || t > sg.b) return 0;
      const c = sg.c;
      let g = 1;
      if (sg.loop && sg.X > 0.001) {
        if (sg.k > 0 && t < sg.a + sg.X) g *= Math.sin((t - sg.a) / sg.X * Math.PI / 2);
        if (!sg.last && t > sg.a + sg.step) g *= Math.cos(clamp((t - sg.a - sg.step) / sg.X, 0, 1) * Math.PI / 2);
      }
      if (c.fi > 0.001 && t < c.at + c.fi) g *= Math.sin(clamp((t - c.at) / c.fi, 0, 1) * Math.PI / 2);
      const e = c.at + c.len, fo = Math.max(c.fo, CLICK);
      if (t > e - fo) g *= Math.cos(clamp((t - (e - fo)) / fo, 0, 1) * Math.PI / 2);
      return g;
    }
    const anySolo = () => IDS.some(id => S.tracks[id].solo) || D.groups.some(g => S.groups[g.id].solo);
    function heard(id, mode) {
      const t = S.tracks[id], g = S.groups[T[id].g];
      if (mode && mode.kind === 'track') return id === mode.id;
      if (mode && mode.kind === 'group' && T[id].g !== mode.id) return false;
      if (t.mute || g.mute) return false;
      if ((!mode || mode.kind === 'mix') && anySolo() && !(t.solo || g.solo)) return false;
      return true;
    }
    const level = id => (S.tracks[id].vol / 100) * (S.groups[T[id].g].vol / 100);

    // ---- sound: every copy is a crossorigin <audio> through its own gain (a hosted page can't fetch or decode a
    // clip's bytes); a gain and analyser per group, then the master gain, a compressor and the master analyser.
    let ac = null, out = null, mAn = null;
    const gIn = {}, gAn = {};
    function audio() {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!ac && AC) {
        ac = new AC();
        out = ac.createGain(); out.gain.value = S.master / 100;
        const comp = ac.createDynamicsCompressor(); mAn = ac.createAnalyser(); mAn.fftSize = 1024;
        out.connect(comp); comp.connect(mAn); mAn.connect(ac.destination);
        D.groups.forEach(g => { const n = ac.createGain(), an = ac.createAnalyser(); an.fftSize = 512; n.connect(an); an.connect(out); gIn[g.id] = n; gAn[g.id] = an; });
      }
      if (ac && ac.state === 'suspended') ac.resume();
      return ac;
    }
    const voices = new Map();
    let play = null, head = 0;
    const now = () => (play && ac ? play.from + (ac.currentTime - play.t0) : head);
    const posIn = (id, sg, p) => sg.c.in + clamp(p - sg.a, 0, piece(id, sg.c));
    function voice(id, sg, p) {
      const el = new Audio();
      el.crossOrigin = 'anonymous'; el.preload = 'auto'; el.src = SRC[T[id].clip];
      let g = null;
      if (ac) { g = ac.createGain(); g.gain.value = 0; ac.createMediaElementSource(el).connect(g); g.connect(gIn[T[id].g]); } else el.volume = 0;
      const v = { id, sg, el, g, on: false, dead: false, timer: 0 };
      // A voice starts at its level: ramped up from 0 by the scheduler, a 20 ms tick ended before it was heard (#889).
      const go = () => {
        if (v.dead) return;
        el.currentTime = posIn(id, sg, now());
        const g0 = env(v.sg, at(v)) * level(id);
        if (g) g.gain.setValueAtTime(g0, ac.currentTime); else el.volume = clamp(g0, 0, 1);
        el.play().then(() => { v.on = true; }, () => {});
      };
      const lead = sg.a - p;
      if (lead > 0.01) v.timer = setTimeout(go, lead * 1000); else go();
      return v;
    }
    // Where on the timeline a voice's element is: it starts later than the clock, by more than a short clip lasts.
    const at = v => v.sg.a + (v.el.currentTime - v.sg.c.in);
    const ringing = (v, p) => v.on && !v.dead && !v.el.paused && !v.el.ended && at(v) < v.sg.b && p < v.sg.b + TAIL;
    function kill(v, fade = 0.04) {
      if (v.dead) return;
      v.dead = true; clearTimeout(v.timer);
      const fin = () => { v.el.pause(); if (v.g) v.g.disconnect(); v.el.removeAttribute('src'); v.el.load(); };
      if (v.g && ac && v.on && ac.state === 'running') { v.g.gain.setTargetAtTime(0, ac.currentTime, fade / 3); setTimeout(fin, fade * 1000 + 60); } else fin();
    }
    function retake(id) { for (const [k, v] of voices) if (!id || v.id === id) { kill(v, 0.03); voices.delete(k); } }
    function stop() { retake(); play = null; ui(); }
    function start(mode, from, to) {
      retake();
      if (!audio()) return;
      play = { mode, from, to, t0: ac.currentTime };
      head = from; ui();
    }
    // Every play has an end: the mix stops at its last sound, a group at its AFTER point, a sound at its last clip.
    function toggle(mode) {
      const same = play && play.mode.kind === mode.kind && play.mode.id === mode.id;
      if (same) { head = play.mode.kind === 'mix' ? now() : head; stop(); return; }
      if (mode.kind === 'mix') { const L = mixLen(); return start(mode, head >= L - 0.1 ? 0 : head, L); }
      const cs = mode.kind === 'track' ? S.tracks[mode.id].clips : IDS.filter(id => T[id].g === mode.id && !S.tracks[id].mute).flatMap(id => S.tracks[id].clips);
      let a = cs.length ? Math.min(...cs.map(c => c.at)) : Infinity, b = cs.length ? Math.max(...cs.map(endOf)) : -Infinity;
      if (mode.kind === 'group') { const ev = S.groups[mode.id].ev; a = Math.min(a, ev.lead); b = Math.max(b, ev.after); }
      if (!isFinite(a)) return;
      start(mode, a, b + 0.05);
    }
    // Voices are made AHEAD of their clip, their gain envelope set every frame, and put back when they drift.
    function schedule() {
      if (!play || !ac) return;
      const p = now();
      if (p >= play.to && !(p < play.to + TAIL && [...voices.values()].some(v => ringing(v, p)))) { head = play.mode.kind === 'mix' ? play.from : head; stop(); return; }
      const live = new Set();
      for (const id of IDS) {
        const on = heard(id, play.mode), lv = level(id);
        for (const c of S.tracks[id].clips) for (const sg of segs(id, c)) {
          const key = `${id}:${c.u}:${sg.k}`;
          let v = voices.get(key);
          const want = on && p + AHEAD > sg.a && (p < sg.b || (!!v && ringing(v, p)));
          if (want) live.add(key);
          if (want && !v) { v = voice(id, sg, p); voices.set(key, v); }
          if (!want && v) { kill(v); voices.delete(key); continue; }
          if (!v || !v.on) continue;
          v.sg = sg;
          const g = env(sg, v.el.paused ? p : at(v)) * lv;
          if (v.g) v.g.gain.setTargetAtTime(g, ac.currentTime, 0.012); else v.el.volume = clamp(g, 0, 1);
          const wt = posIn(id, sg, p);
          if (!v.el.paused && p - sg.a < piece(id, c) - 0.05 && Math.abs(v.el.currentTime - wt) > DRIFT) v.el.currentTime = wt;
        }
      }
      for (const [k, v] of voices) if (!live.has(k)) { kill(v); voices.delete(k); }
    }

    // ---- the panel
    let pps = 60, fitMode = true, sel = null;
    const groupBoxes = {}, rows = {}, lanesOf = {}, flags = {}, meters = {};
    root.tabIndex = -1;
    // Delete must reach the page: a pointerdown that prevents default does not move focus.
    const hold = () => { active = api; try { root.focus({ preventScroll: true }); } catch (err) { /* old browsers */ } };
    const top_ = mk('div', 'mx-top');
    const bPlay = btn('mx-play', '▶', 'Play the whole mix (Space)');
    const bHome = btn('', '⏮', 'Back to the start');
    const time = mk('div', 'mx-time');
    const xf = mk('input'); Object.assign(xf, { type: 'range', min: 0, max: 1000, step: 10 }); xf.setAttribute('aria-label', 'Loop crossfade, every looped sound');
    const xfv = mk('span', 'mx-xfv');
    const curve = mk('canvas', 'mx-curve');
    const mv = mk('input'); Object.assign(mv, { type: 'range', min: 0, max: 100, step: 1 }); mv.setAttribute('aria-label', 'Master level');
    const mMeter = mk('canvas', 'mx-meter');
    {
      const tp = mk('div', 'mx-tp'); tp.append(bHome, bPlay, mk('div', 'mx-playlab', 'PLAY MIX'));
      const xfBox = mk('div', 'mx-ctl mx-xf'); xfBox.append(mk('span', 'mx-lab', 'LOOP CROSSFADE'), xf, xfv, curve);
      const mBox = mk('div', 'mx-ctl mx-master'); mBox.append(mk('span', 'mx-lab', 'MASTER'), mv, mMeter);
      top_.append(tp, time, mk('div', 'mx-sp'), xfBox, mBox);
    }
    const body = mk('div', 'mx-body'), heads = mk('div', 'mx-heads'), lanes = mk('div', 'mx-lanes'), track = mk('div', 'mx-track');
    const hrul = mk('div', 'mx-hrul');
    const bFit = btn('', 'FIT', 'Fit the whole mix'), bOut = btn('', '−', 'Zoom out'), bIn = btn('', '+', 'Zoom in');
    { const z = mk('div', 'mx-ctl'); z.append(bOut, bFit, bIn); hrul.append(mk('span', 'mx-lab', 'EVENTS AND SOUNDS'), z); }
    heads.append(hrul);
    const ruler = mk('canvas', 'mx-ruler'), rulBox = mk('div', 'mx-rul');
    rulBox.append(ruler); track.append(rulBox);
    // The video: a real <video> at its own frame rate (Mock.video), muted, told where to be by the playhead; beside it
    // IN THE GAME NOW lights each event while it runs. Its row's thumbnails come from a strip pagekit baked.
    let view = null, vid = null, vmsg = null, pvSide = null, vclip = null, vcv = null, vle = null, vl = null, thumbs = null;
    if (VID) {
      view = mk('div', 'mx-view');
      const pvBox = mk('div', 'mx-pvbox');
      vid = Mock.video(VID.video, { controls: false, loop: false, autoplay: false, muted: true });
      vid.className = 'mx-pv'; vid.preload = 'auto';
      vmsg = mk('div', 'mx-vmsg', 'LOADING THE VIDEO'); pvSide = mk('div', 'mx-pvside');
      pvBox.append(vid, vmsg); view.append(pvBox, pvSide);
      const vh = mk('div', 'mx-vh'), n = mk('div', 'mx-tn');
      n.append(mk('b', '', 'VIDEO'), mk('span', '', VID.name));
      vh.append(mk('i', 'mx-vic', '▶'), n); heads.append(vh);
      vl = mk('div', 'mx-vl'); vclip = mk('div', 'mx-vclip'); vcv = mk('canvas'); vle = mk('div', 'mx-edge mx-edge-l');
      vle.title = 'Drag to trim the start of the video'; vclip.title = 'Drag to line the video up with the sound';
      vclip.append(vcv, vle); vl.append(vclip); track.append(vl);
      thumbs = new Image(); thumbs.decoding = 'async'; thumbs.src = VID.thumbs;
    }
    const ph = mk('div', 'mx-ph'), range = mk('div', 'mx-range'), tip = mk('div', 'mx-tip');
    const slider = (lo, hi, val, label) => { const i = mk('input'); Object.assign(i, { type: 'range', min: lo, max: hi, step: 1, value: val }); i.setAttribute('aria-label', label); return i; };

    D.groups.forEach((g, gi) => {
      const hb = mk('div', 'mx-grp'), lb = mk('div', 'mx-grp');
      hb.style.setProperty('--gc', colOf(gi)); lb.style.setProperty('--gc', colOf(gi));
      const gh = mk('div', 'mx-gh'), fold = btn('mx-fold', '▾', `Fold ${g.name}`);
      const gp = btn('gp', '▶', `Play the ${g.event.name} event`), gm = btn('m', 'M', `Mute ${g.name}`), gs = btn('s', 'S', `Solo ${g.name}`);
      const gh_ = btn('hold', '∞', `The game decides how long ${g.event.name} runs`);
      const gv = slider(0, 100, 100, `${g.name} level`), gmt = mk('canvas', 'mx-meter');
      meters[g.id] = gmt;
      const nm = mk('div', 'mx-gn'); nm.append(mk('b', '', g.name), mk('span', '', `ON ${g.event.name}`));
      gh.append(fold, nm, gp, gh_, gm, gs, gv, gmt);
      hb.append(gh);
      const gl = mk('div', 'mx-gl'), band = mk('div', 'mx-band'), held = mk('span', 'mx-hold'), guides = mk('div', 'mx-guides');
      band.append(held); gl.append(band);
      lb.append(gl, guides);
      flags[g.id] = {};
      MK.forEach(k => {
        const f = mk('div', `mx-flag mx-flag-${k}`);
        f.append(mk('span', '', MKN[k])); f.title = `${MKN[k]}: ${(g.event.why || {})[k] || 'a trigger point'}. Drag to retime.`;
        const line = mk('i', `mx-guide mx-guide-${k}`);
        guides.append(line); gl.append(f);
        flags[g.id][k] = { f, line };
        dragFlag(g.id, k, f);
      });
      groupBoxes[g.id] = { hb, lb, gl, band, held, gp, gm, gs, gv, gh_ };
      band.title = `Drag to move the whole ${g.event.name} event and its sounds`;
      dragEvent(g.id, band);
      fold.addEventListener('click', () => { const fo = !hb.classList.contains('folded'); hb.classList.toggle('folded', fo); lb.classList.toggle('folded', fo); fold.textContent = fo ? '▸' : '▾'; });
      gp.addEventListener('click', () => toggle({ kind: 'group', id: g.id }));
      gh_.addEventListener('click', () => { S.groups[g.id].ev.hold = !S.groups[g.id].ev.hold; changed(); layout(false); });
      gm.addEventListener('click', () => { S.groups[g.id].mute = !S.groups[g.id].mute; changed(); });
      gs.addEventListener('click', () => { S.groups[g.id].solo = !S.groups[g.id].solo; changed(); });
      gv.addEventListener('input', () => { S.groups[g.id].vol = Number(gv.value); changed(true); });
      gv.addEventListener('change', () => changed());
      g.tracks.forEach(t => {
        const th = mk('div', 'mx-th');
        const tp = btn('mx-solo1', '▶', `Hear ${t.id} ${t.name} alone`), led = mk('i', 'mx-led');
        const tn = mk('div', 'mx-tn'); tn.append(mk('b', '', t.id), mk('span', '', t.name)); tn.title = t.name;
        const tm = btn('m', 'M', `Mute ${t.id}`), ts = btn('s', 'S', `Solo ${t.id}`), tl = btn('lp', '⟲', `Loop ${t.id}`);
        const tv = slider(0, 100, t.vol, `${t.id} ${t.name} level`);
        th.append(tp, led, tn, tm, ts, tl, tv);
        hb.append(th);
        const lane = mk('div', 'mx-tl');
        lb.insertBefore(lane, guides);
        lanesOf[t.id] = { lane, els: new Map() };
        rows[t.id] = { th, tp, led, tm, ts, tl, tv };
        tp.addEventListener('click', () => toggle({ kind: 'track', id: t.id }));
        tm.addEventListener('click', () => { S.tracks[t.id].mute = !S.tracks[t.id].mute; changed(); });
        ts.addEventListener('click', () => { S.tracks[t.id].solo = !S.tracks[t.id].solo; changed(); });
        // ⟲ loops every clip on the row to twice its piece (less one seam), or back to one piece
        tl.addEventListener('click', () => {
          const cs = S.tracks[t.id].clips, any = cs.some(c => looped(t.id, c));
          cs.forEach(c => { c.lock = null; c.len = any ? piece(t.id, c) : 2 * piece(t.id, c) - xOf(t.id, c); c.fo = Math.min(c.fo, c.len - c.fi); });
          retake(t.id); changed();
        });
        tv.addEventListener('input', () => { S.tracks[t.id].vol = Number(tv.value); changed(true); });
        tv.addEventListener('change', () => changed());
        // a double-click on an empty spot puts the sound there
        lane.addEventListener('dblclick', e => {
          if (e.target !== lane) return;
          const at = snapT(t.id, (e.clientX - lane.getBoundingClientRect().left) / pps, e.shiftKey)[0];
          const c = { u: uid++, at: Math.max(0, at), len: dur(t.id), in: 0, fi: 0, fo: 0, on: null, off: 0, lock: null };
          hang(t.id, c); S.tracks[t.id].clips.push(c); sel = { id: t.id, u: c.u }; changed();
        });
      });
      heads.append(hb); track.append(lb);
    });
    track.append(range, ph, tip);
    lanes.append(track); body.append(heads, lanes);
    const foot = mk('div', 'mx-foot');
    root.classList.toggle('has-video', !!VID);
    root.replaceChildren(...[top_, view, body, foot].filter(Boolean));

    // ---- a clip on its row: its element, kept in step with S
    function clipEl(id, c) {
      const L = lanesOf[id];
      let e = L.els.get(c.u);
      if (e) return e;
      const clip = mk('div', 'mx-clip'), cv = mk('canvas'), lbl = mk('span', 'nm');
      const lh = mk('div', 'mx-edge mx-edge-r'), le = mk('div', 'mx-edge mx-edge-l');
      const fi = mk('div', 'mx-fh mx-fh-in'), fo = mk('div', 'mx-fh mx-fh-out');
      lh.title = 'Drag to shorten, lengthen or loop; drop on a trigger point to hold it there';
      le.title = 'Drag to trim the start'; fi.title = 'Drag to fade in'; fo.title = 'Drag to fade out';
      clip.append(cv, lbl, le, lh, fi, fo); L.lane.append(clip);
      e = { clip, cv, lbl, lh, le, fi, fo, u: c.u };
      L.els.set(c.u, e);
      dragClip(id, e);
      return e;
    }
    function syncEls(id) {
      const L = lanesOf[id], alive = new Set(S.tracks[id].clips.map(c => c.u));
      for (const [u, e] of L.els) if (!alive.has(u)) { e.clip.remove(); L.els.delete(u); }
      S.tracks[id].clips.forEach(c => place(id, c));
    }
    // Where a dragged time snaps: a trigger point of the sound's own group within MAG px, else the SNAP grid
    // (Shift: no grid).
    function snapT(id, t, free) {
      const ev = EV(id);
      for (const k of MK) if (Math.abs(ev[k] - t) * pps <= MAG) return [ev[k], k];
      return [free ? t : Math.round(t / SNAP) * SNAP, null];
    }
    // The video lines up with any group's trigger points.
    function snapAny(t, free) {
      for (const g of D.groups) { const ev = S.groups[g.id].ev; for (const k of MK) if (Math.abs(ev[k] - t) * pps <= MAG) return [ev[k], `${g.event.name} ${MKN[k]}`]; }
      return [free ? t : Math.round(t / SNAP) * SNAP, null];
    }
    // One drag: down on el, then move(event) until up; the tip hides and done() runs at the end.
    function drag(el, e0, move, done) {
      el.setPointerCapture(e0.pointerId); e0.preventDefault();
      const up = () => { el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up); tip.style.display = 'none'; done(); };
      el.addEventListener('pointermove', move);
      el.addEventListener('pointerup', up);
      el.addEventListener('pointercancel', up);
    }
    // Drag the video to line it up, or its left edge to start it later in (its end stays put).
    if (VID) vclip.addEventListener('pointerdown', e0 => {
      if (e0.button !== 0) return;
      hold();
      const trim = e0.target === vle, x0 = e0.clientX, o = { ...S.video }, v = S.video;
      vclip.classList.add('drag');
      drag(vclip, e0, e => {
        const [t, k] = snapAny(o.at + (e.clientX - x0) / pps, e.shiftKey);
        if (trim) {
          const d = clamp(t - o.at, -o.in, VLEN - o.in - 1);
          v.at = o.at + d; v.in = o.in + d;
          say(`video starts ${f1(v.in)} s in${k ? ` · on ${k}` : ''}`, v.at, null, null, vl);
        } else {
          v.at = Math.max(0, t);
          say(`video at ${f1(v.at)} s${k ? ` · on ${k}` : ''}`, v.at, null, null, vl);
        }
        layout(false);
      }, () => { vclip.classList.remove('drag'); changed(); });
    });
    function dragClip(id, e) {
      const { clip, lh, le, fi, fo } = e;
      clip.addEventListener('pointerdown', ev0 => {
        if (ev0.button !== 0) return;
        hold();
        const c = S.tracks[id].clips.find(x => x.u === e.u);
        if (!c) return;
        const zone = ev0.target === lh ? 'len' : ev0.target === le ? 'trim' : ev0.target === fi ? 'fi' : ev0.target === fo ? 'fo' : 'move';
        const x0 = ev0.clientX, o = { ...c };
        if (zone === 'move' && (ev0.metaKey || ev0.ctrlKey || ev0.altKey)) {
          // the one left behind keeps its identity; the one moving is the new copy
          const cp = { ...c }, L = lanesOf[id];
          c.u = uid++; e.u = c.u; L.els.delete(cp.u); L.els.set(c.u, e);
          S.tracks[id].clips.push(cp);
          place(id, cp);
          clip.classList.add('copying');
        }
        sel = { id, u: c.u }; ui();
        clip.classList.add('drag', `z-${zone}`);
        drag(clip, ev0, ev => {
          const dt = (ev.clientX - x0) / pps;
          if (zone === 'len') {
            const [t, k] = snapT(id, o.at + o.len + dt, ev.shiftKey);
            c.lock = k && t - o.at > 0.3 ? k : null;
            c.len = c.lock ? holdLen(id, c) : Math.max(MINLEN, t - o.at);
            c.fi = Math.min(c.fi, c.len); c.fo = Math.min(c.fo, c.len - c.fi);
            const n = looped(id, c) ? 1 + (c.len - piece(id, c)) / (piece(id, c) - xOf(id, c)) : 0;
            say(c.lock ? `held until ${MKN[c.lock]}` : n ? `loops to ${f1(endOf(c))} s · ×${n.toFixed(1)}` : `${f1(c.len)} s`, endOf(c), id);
          } else if (zone === 'trim') {
            const [t] = snapT(id, o.at + dt, ev.shiftKey);
            const d = clamp(t - o.at, -o.in, Math.min(dur(id) - o.in - MINLEN, o.len - MINLEN));
            c.at = o.at + d; c.in = o.in + d; c.len = o.len - d;
            c.fi = Math.min(c.fi, c.len); c.fo = Math.min(c.fo, c.len - c.fi); hang(id, c);
            say(c.in > 0.001 ? `starts ${f1(c.in)} s into the sound` : 'from the top', c.at, id);
          } else if (zone === 'fi') {
            const [t, k] = snapT(id, c.at + o.fi + dt, ev.shiftKey);
            c.fi = clamp(t - c.at, 0, c.len - c.fo);
            say(`fade in ${f1(c.fi)} s${k ? ` · full by ${MKN[k]}` : ''}`, c.at + c.fi, id);
          } else if (zone === 'fo') {
            const [t, k] = snapT(id, endOf(c) - o.fo + dt, ev.shiftKey);
            c.fo = clamp(endOf(c) - t, 0, c.len - c.fi);
            say(`fade out ${f1(c.fo)} s${k ? ` · from ${MKN[k]}` : ''}${c.lock ? ` · silent at ${MKN[c.lock]}` : ''}`, endOf(c) - c.fo, id);
          } else {
            const [t] = snapT(id, Math.max(0, o.at + dt), ev.shiftKey);
            c.at = Math.max(0, t);
            if (c.lock) { c.len = holdLen(id, c); c.fi = Math.min(c.fi, c.len); c.fo = Math.min(c.fo, c.len - c.fi); }
            hang(id, c);
            say(`${f1(c.at)} s · @${MKN[c.on]} ${sg1(c.off)}`, c.at, id);
          }
          place(id, c); layout(false);
        }, () => {
          clip.classList.remove('drag', 'copying', `z-${zone}`);
          if (zone === 'move') hang(id, c);
          retake(id); changed();
        });
      });
    }
    function dragFlag(gid, k, f) {
      f.addEventListener('pointerdown', e0 => {
        if (e0.button !== 0) return;
        hold();
        const ev = S.groups[gid].ev, x0 = e0.clientX, t0 = ev[k], i = MK.indexOf(k);
        f.classList.add('drag');
        drag(f, e0, e => {
          const lo = i ? ev[MK[i - 1]] : 0, hi = i < 3 ? ev[MK[i + 1]] : 600;
          let t = t0 + (e.clientX - x0) / pps;
          if (!e.shiftKey) t = Math.round(t / SNAP) * SNAP;
          ev[k] = clamp(t, lo, hi);
          follow(gid);
          say(ev.hold && (k === 'end' || k === 'after') ? `${gname(gid)} ${MKN[k]} · preview at ${f1(ev[k])} s` : `${gname(gid)} ${MKN[k]} ${f1(ev[k])} s`, ev[k], null, gid);
          IDS.filter(id => T[id].g === gid).forEach(id => S.tracks[id].clips.forEach(c => place(id, c)));
          layout(false);
        }, () => { f.classList.remove('drag'); IDS.filter(id => T[id].g === gid).forEach(retake); changed(); });
      });
    }
    // Dragging the band moves the whole event: its four points and every clip hung on them.
    function dragEvent(gid, el) {
      el.addEventListener('pointerdown', e0 => {
        if (e0.button !== 0 || e0.target.closest('.mx-flag')) return;
        hold();
        const ev = S.groups[gid].ev, x0 = e0.clientX, o = { ...ev };
        el.classList.add('drag');
        drag(el, e0, e => {
          let d = (e.clientX - x0) / pps;
          if (!e.shiftKey) d = Math.round(d / SNAP) * SNAP;
          d = Math.max(-o.lead, d);
          MK.forEach(k => { ev[k] = o[k] + d; });
          follow(gid);
          say(`${gname(gid)} ${sg1(d)} s · LEAD-UP at ${f1(ev.lead)} s`, ev.lead, null, gid);
          IDS.filter(id => T[id].g === gid).forEach(id => S.tracks[id].clips.forEach(c => place(id, c)));
          layout(false);
        }, () => { el.classList.remove('drag'); IDS.filter(id => T[id].g === gid).forEach(retake); changed(); });
      });
    }
    function say(text, t, id, gid, el) {
      const ref = el || (id ? lanesOf[id].lane : groupBoxes[gid].gl);
      const top = ref.getBoundingClientRect().top - track.getBoundingClientRect().top;
      tip.textContent = text; tip.style.display = 'block'; tip.style.left = `${t * pps}px`; tip.style.top = `${Math.max(14, top)}px`;
    }
    ruler.addEventListener('pointerdown', e => {
      hold();
      const at = ev => { const r = ruler.getBoundingClientRect(); return clamp((ev.clientX - r.left) / pps, 0, mixLen()); };
      const wasMix = play && play.mode.kind === 'mix';
      if (play) stop();
      head = at(e); ui();
      drag(ruler, e, ev => { head = at(ev); ui(); }, () => { if (wasMix) toggle({ kind: 'mix' }); });
    });

    // ---- drawing
    function place(id, c) {
      const { clip, lbl } = clipEl(id, c);
      clip.style.left = `${c.at * pps}px`; clip.style.width = `${Math.max(6, c.len * pps)}px`;
      clip.style.setProperty('--fi', `${c.fi * pps}px`); clip.style.setProperty('--fo', `${c.fo * pps}px`);
      const n = looped(id, c) ? 1 + (c.len - piece(id, c)) / (piece(id, c) - xOf(id, c)) : 0;
      lbl.replaceChildren(id);
      if (n) lbl.append(mk('i', '', c.lock ? '⟲ ∞' : `⟲ ×${n.toFixed(1)}`));
      lbl.append(mk('em', '', `@${MKN[c.on]} ${sg1(c.off)}${c.lock ? ` → ${MKN[c.lock]}` : ''}`));
      clip.classList.toggle('off', !heard(id, null));
      clip.classList.toggle('held', !!c.lock);
      clip.classList.toggle('sel', !!(sel && sel.id === id && sel.u === c.u));
      wave(id, c);
    }
    // The waveform from the peaks pagekit baked, shaped by the clip's envelope; loop seams and fades drawn over it.
    function wave(id, c) {
      const { cv } = clipEl(id, c), t = T[id], k = dpr();
      const w = Math.max(6, c.len * pps), h = cv.parentElement.clientHeight || 44;
      const W = Math.min(8000, Math.round(w * k)), sx = W / w;
      cv.width = W; cv.height = Math.round(h * k);
      const x = cv.getContext('2d'); x.setTransform(sx, 0, 0, k, 0, 0); x.clearRect(0, 0, w, h);
      const col = colOf(t.gi), mid = h / 2 + 6, amp = (h - 22) / 2;
      for (const sg of segs(id, c)) {
        x.beginPath();
        const x0 = (sg.a - c.at) * pps, x1 = (sg.b - c.at) * pps, ys = [];
        for (let px = x0; px <= x1; px += 1) {
          const tt = c.at + px / pps, u = c.in + tt - sg.a, pk = t.peaks[Math.min(t.peaks.length - 1, Math.floor(u * D.rate))] || 0;
          ys.push([px, (pk / 99) * amp * env(sg, tt) + 0.5]);
        }
        ys.forEach(([px, y], i) => (i ? x.lineTo(px, mid - y) : x.moveTo(px, mid - y)));
        for (let i = ys.length - 1; i >= 0; i--) x.lineTo(ys[i][0], mid + ys[i][1]);
        x.closePath();
        const gr = x.createLinearGradient(0, mid - amp, 0, mid + amp);
        gr.addColorStop(0, col); gr.addColorStop(0.5, '#ffffff'); gr.addColorStop(1, col);
        x.fillStyle = gr; x.globalAlpha = sg.loop ? 0.5 : 0.7; x.fill();
      }
      x.globalAlpha = 1; x.lineWidth = 1.5;
      const y0 = 16, y1 = h - 3;
      const arc = (a, b, fn, s) => { x.strokeStyle = s; x.beginPath(); for (let i = 0; i <= 24; i++) { const f = i / 24, y = y1 - (y1 - y0) * fn(f * Math.PI / 2); i ? x.lineTo(a + f * (b - a), y) : x.moveTo(a, y); } x.stroke(); };
      for (const sg of segs(id, c)) {
        if (!sg.loop || sg.last || sg.X < 0.01) continue;
        const a = (sg.a + sg.step - c.at) * pps, b = a + sg.X * pps;
        x.fillStyle = 'rgba(255,255,255,.08)'; x.fillRect(a, 0, b - a, h);
        arc(a, b, Math.cos, '#ffffff'); arc(a, b, Math.sin, col);
      }
      // the clip's own fades: shade above the curve so the fade reads as a slope
      const shade = (a, b, fn) => {
        x.fillStyle = 'rgba(0,0,0,.38)'; x.beginPath(); x.moveTo(a, 0);
        for (let i = 0; i <= 24; i++) { const f = i / 24; x.lineTo(a + f * (b - a), y1 - (y1 - y0) * fn(f * Math.PI / 2)); }
        x.lineTo(b, 0); x.closePath(); x.fill();
      };
      if (c.fi > 0.01) { const b = c.fi * pps; shade(0, b, Math.sin); arc(0, b, Math.sin, '#ffffff'); }
      if (c.fo > 0.01) { const a = (c.len - c.fo) * pps; shade(a, w, Math.cos); arc(a, w, Math.cos, '#ffffff'); }
    }
    function drawRuler() {
      const L = mixLen(), w = Math.max(lanes.clientWidth, L * pps), h = 30, k = dpr();
      ruler.width = Math.round(w * k); ruler.height = h * k; ruler.style.width = `${w}px`;
      const c = ruler.getContext('2d'); c.setTransform(k, 0, 0, k, 0, 0); c.clearRect(0, 0, w, h);
      const ink = css.getPropertyValue('--dim').trim() || '#999';
      const step = pps > 120 ? 0.5 : pps > 40 ? 1 : pps > 18 ? 2 : 5;
      c.font = '600 10px ui-monospace, Menlo, monospace'; c.fillStyle = ink; c.strokeStyle = ink;
      for (let t = 0; t * pps < w; t += step / 2) {
        const x = Math.round(t * pps) + 0.5, major = Math.abs(t / step - Math.round(t / step)) < 1e-6;
        c.globalAlpha = major ? 0.9 : 0.35; c.beginPath(); c.moveTo(x, major ? 14 : 21); c.lineTo(x, h); c.stroke();
        if (major) c.fillText(`${t}s`, x + 3, 11);
      }
      c.globalAlpha = 0.18; c.fillStyle = ink; c.fillRect(L * pps, 0, w - L * pps, h);
    }
    function drawEvent(gid) {
      const ev = S.groups[gid].ev, b = groupBoxes[gid];
      b.band.style.left = `${ev.lead * pps}px`; b.band.style.width = `${(ev.after - ev.lead) * pps}px`;
      b.band.style.setProperty('--s', `${(ev.start - ev.lead) * pps}px`);
      b.band.style.setProperty('--e', `${(ev.end - ev.lead) * pps}px`);
      b.band.classList.toggle('holds', ev.hold); b.gh_.classList.toggle('on', ev.hold);
      b.held.style.left = `${(ev.start - ev.lead) * pps}px`; b.held.style.width = `${(ev.end - ev.start) * pps}px`;
      b.held.textContent = ev.hold ? `∞ GAME DECIDES · PREVIEW ${f1(ev.end - ev.start)} S` : '';
      MK.forEach(k => { const f = flags[gid][k]; f.f.style.left = `${ev[k] * pps}px`; f.line.style.left = `${ev[k] * pps}px`; });
    }
    // The video's row: its thumbnails at the zoom, one strip tile per VID.step s.
    function placeVideo() {
      if (!VID) return;
      const w = Math.max(6, (VLEN - S.video.in) * pps), h = 44, k = dpr();
      vclip.style.left = `${S.video.at * pps}px`; vclip.style.width = `${w}px`;
      const W = Math.min(8000, Math.round(w * k));
      vcv.width = W; vcv.height = h * k;
      const c = vcv.getContext('2d'); c.setTransform(W / w, 0, 0, k, 0, 0); c.clearRect(0, 0, w, h);
      if (!thumbs.complete || !thumbs.naturalWidth) return;
      const th = thumbs.naturalHeight / VID.n, tw = h * VID.w / VID.h;
      for (let x = 0; x < w; x += tw + 2) {
        const i = Math.min(VID.n - 1, Math.floor((S.video.in + x / pps) / VID.step));
        c.drawImage(thumbs, 0, i * th, thumbs.naturalWidth, th, x, 0, tw, h);
      }
    }
    // Where the video should be at the playhead (s into the file), or -1 where it has none.
    const vAt = p => { const vt = p - S.video.at + S.video.in; return vt >= S.video.in && vt < VLEN ? vt : -1; };
    let lastP = -1, lastSide = 0;
    // Keeps the <video> where the timeline says: playing while the mix plays, put back by a seek when it is more than
    // VSEEK s off, else its rate nudged within VNUDGE of 1 (a seek stalls a frame or two; a nudge never shows), and
    // sought while stopped so a scrub shows the right frame.
    function drawView(force) {
      if (!VID) return;
      const p = now(), vt = vAt(p);
      if (vt < 0) {
        if (!vid.paused) vid.pause();
        vmsg.textContent = 'NO VIDEO AT THIS POINT'; vmsg.hidden = false;
      } else {
        vmsg.hidden = vid.readyState >= 2; vmsg.textContent = 'LOADING THE VIDEO';
        if (play) {
          const d = vt - vid.currentTime;
          if (vid.paused || Math.abs(d) > VSEEK) {
            if (!vid.seeking) vid.currentTime = vt;
            if (vid.paused) vid.play().catch(() => {});
          } else vid.playbackRate = clamp(1 + d * 0.8, 1 - VNUDGE, 1 + VNUDGE);
        } else {
          if (!vid.paused) vid.pause();
          if (Math.abs(vid.currentTime - vt) > 0.02 && !vid.seeking) vid.currentTime = vt;
        }
      }
      if (!force && p === lastP) return;
      lastP = p;
      const t = performance.now();
      if (!force && t - lastSide < 100) return;
      lastSide = t;
      const lines = [mk('b', '', 'IN THE GAME NOW')];
      D.groups.forEach((g, gi) => {
        const ev = S.groups[g.id].ev;
        let k = null;
        for (const m of MK) if (p >= ev[m]) k = m;
        const over = p > ev.after + 0.5, r = mk('div', `mx-evnow${k && !over ? ' on' : ''}`);
        r.style.setProperty('--gc', colOf(gi));
        r.title = k && !over ? `${MKN[k]}: ${(g.event.why || {})[k] || ''}` : '';
        r.append(mk('span', '', g.event.name), mk('em', '', !k ? `in ${f1(ev.lead - p)} s` : over ? 'over' : `${MKN[k]} ${sg1(p - ev[k])} s`));
        lines.push(r);
      });
      lines.push(mk('small', '', vt >= 0 ? `VIDEO ${fmt(vt)} · ${VID.fps} FPS · ${VID.w}×${VID.h}` : 'VIDEO NOT PLAYING HERE'));
      pvSide.replaceChildren(...lines);
    }
    function layout(full = true) {
      const L = mixLen();
      if (fitMode) pps = clamp((lanes.clientWidth - 16) / L, lanes.clientWidth < 500 ? 36 : 8, 400);
      track.style.width = `${Math.max(lanes.clientWidth, L * pps)}px`;
      if (full) IDS.forEach(syncEls);
      D.groups.forEach(g => drawEvent(g.id));
      placeVideo(); drawRuler(); ui(); drawView(true);
    }
    function drawCurve() {
      const k = dpr(), w = 76, h = 34, c = curve.getContext('2d');
      curve.width = w * k; curve.height = h * k; c.setTransform(k, 0, 0, k, 0, 0); c.clearRect(0, 0, w, h);
      const acc = css.getPropertyValue('--acc').trim(), f = S.xfade;
      const a = 6 + (w - 12) * (0.5 - 0.5 * Math.max(0.04, f)), b = 6 + (w - 12) * (0.5 + 0.5 * Math.max(0.04, f));
      c.lineWidth = 1.6;
      const line = (fn, col) => { c.strokeStyle = col; c.beginPath(); for (let x = 0; x <= w; x++) { const y = h - 4 - (h - 8) * fn(clamp((x - a) / (b - a), 0, 1)); x ? c.lineTo(x, y) : c.moveTo(x, y); } c.stroke(); };
      line(u => Math.cos(u * Math.PI / 2), 'rgba(255,255,255,.75)');
      line(u => Math.sin(u * Math.PI / 2), acc);
    }
    const ld = {};
    function meter(cv, an, key) {
      const k = dpr(), w = cv.clientWidth || 10, h = cv.clientHeight || 40;
      if (cv.width !== Math.round(w * k)) { cv.width = Math.round(w * k); cv.height = Math.round(h * k); }
      const c = cv.getContext('2d'); c.setTransform(k, 0, 0, k, 0, 0); c.clearRect(0, 0, w, h);
      let lv = 0;
      if (an && play) { const buf = new Float32Array(an.fftSize); an.getFloatTimeDomainData(buf); let s = 0; for (const x of buf) s += x * x; lv = Math.sqrt(s / buf.length); }
      const db = lv > 0 ? 20 * Math.log10(lv) : -90, f = clamp((db + 48) / 48, 0, 1);
      const st = ld[key] || (ld[key] = { v: 0, pk: 0 });
      if (!play && st.v < 0.002) return;
      st.v = Math.max(f, st.v * 0.86); st.pk = Math.max(st.v, st.pk - 0.008);
      const g = c.createLinearGradient(0, h, 0, 0);
      g.addColorStop(0, '#3ee08a'); g.addColorStop(0.7, '#ffd24a'); g.addColorStop(1, '#ff5a4a');
      c.fillStyle = g; c.fillRect(0, h * (1 - st.v), w, h * st.v);
      c.fillStyle = '#fff'; c.fillRect(0, Math.round(h * (1 - st.pk)), w, 1.5);
    }
    function ui() {
      const p = now(), L = mixLen();
      ph.style.left = `${p * pps}px`;
      const pm = play && play.mode;
      const what = !pm ? 'STOPPED' : pm.kind === 'mix' ? 'PLAYING THE MIX' : pm.kind === 'group' ? `PLAYING ${gname(pm.id)}` : `PLAYING ${pm.id} ALONE`;
      time.replaceChildren(document.createTextNode(fmt(p)), mk('small', '', `OF ${fmt(L)} · ${what}`));
      bPlay.classList.toggle('on', !!(pm && pm.kind === 'mix')); bPlay.textContent = pm && pm.kind === 'mix' ? '■' : '▶';
      if (pm && pm.kind !== 'mix') { range.style.display = 'block'; range.style.left = `${play.from * pps}px`; range.style.width = `${(play.to - play.from) * pps}px`; } else range.style.display = 'none';
      D.groups.forEach(g => {
        const b = groupBoxes[g.id], s = S.groups[g.id], on = !!(pm && pm.kind === 'group' && pm.id === g.id);
        b.gp.classList.toggle('on', on); b.gp.textContent = on ? '■' : '▶';
        b.gm.classList.toggle('on', s.mute); b.gs.classList.toggle('on', s.solo);
      });
      IDS.forEach(id => {
        const r = rows[id], s = S.tracks[id], on = !!(pm && pm.kind === 'track' && pm.id === id);
        r.tp.classList.toggle('on', on); r.tp.textContent = on ? '■' : '▶';
        r.tm.classList.toggle('on', s.mute); r.ts.classList.toggle('on', s.solo); r.tl.classList.toggle('on', s.clips.some(c => looped(id, c)));
        r.th.classList.toggle('off', !heard(id, null) || !s.clips.length);
        for (const [u, e] of lanesOf[id].els) e.clip.classList.toggle('sel', !!(sel && sel.id === id && sel.u === u));
      });
    }

    // ---- what goes back: every change from where the page started, in words
    function said() {
      const o = [], a = START;
      if (Math.abs(S.xfade - a.xfade) > 1e-6) o.push(`crossfade ${Math.round(a.xfade * 1000)} → ${Math.round(S.xfade * 1000)} ms`);
      if (S.master !== a.master) o.push(`master ${a.master} → ${S.master}`);
      if (VID && (Math.abs(S.video.at - a.video.at) > 1e-3 || Math.abs(S.video.in - a.video.in) > 1e-3)) o.push(`video at ${f1(S.video.at)} s${S.video.in > 1e-3 ? `, from ${f1(S.video.in)} s in` : ''}`);
      const cd = (id, c) => {
        const w = [`${f1(c.at)} s @${MKN[c.on]} ${sg1(c.off)}`];
        if (c.lock) w.push(`held until ${MKN[c.lock]}`);
        else if (looped(id, c)) w.push(`loops to ${f1(endOf(c))} s`);
        else if (c.len < piece(id, c) - 1e-3) w.push(`cut to ${f1(c.len)} s`);
        if (c.in > 1e-3) w.push(`starts ${f1(c.in)} s in`);
        if (c.fi > 1e-3) w.push(`fade in ${f1(c.fi)} s`);
        if (c.fo > 1e-3) w.push(`fade out ${f1(c.fo)} s`);
        return w.join(', ');
      };
      D.groups.forEach(g => {
        const s = S.groups[g.id], og = a.groups[g.id], w = [];
        if (s.ev.hold !== og.ev.hold) w.push(s.ev.hold ? 'length set by the game' : 'fixed length');
        MK.forEach(k => { if (Math.abs(s.ev[k] - og.ev[k]) > 1e-3) w.push(`${MKN[k]} ${f1(og.ev[k])} → ${f1(s.ev[k])} s`); });
        if (w.length) o.push(`${g.event.name} ${w.join(', ')}`);
        const w1 = [];
        if (s.vol !== og.vol) w1.push(`level ${og.vol} → ${s.vol}`);
        if (s.mute) w1.push('muted');
        if (s.solo) w1.push('solo');
        if (w1.length) o.push(`${g.name} ${w1.join(', ')}`);
        g.tracks.forEach(t => {
          const s2 = S.tracks[t.id], o2 = a.tracks[t.id], w2 = [];
          const was = new Map(o2.clips.map(c => [c.u, c]));
          s2.clips.forEach(c => {
            const p = was.get(c.u);
            if (!p) { w2.push(`new at ${cd(t.id, c)}`); return; }
            if (['at', 'len', 'in', 'fi', 'fo'].some(k => Math.abs(p[k] - c[k]) > 1e-3) || p.lock !== c.lock) w2.push(`now ${cd(t.id, c)}`);
          });
          o2.clips.forEach(c => { if (!s2.clips.some(x => x.u === c.u)) w2.push(`the one at ${f1(c.at)} s removed`); });
          if (s2.vol !== o2.vol) w2.push(`level ${o2.vol} → ${s2.vol}`);
          if (s2.mute) w2.push('muted');
          if (s2.solo) w2.push('solo');
          if (w2.length) o.push(`${t.id} ${t.name} ${w2.join(', ')}`);
        });
      });
      return o.join('; ');
    }
    let tellT = 0;
    function changed(quiet) {
      if (!quiet) IDS.forEach(syncEls);
      ui(); foot.replaceChildren(mk('span', '', 'WILL SEND:'), mk('b', '', said() || 'no changes yet'));
      clearTimeout(tellT); tellT = setTimeout(() => { if (!run.signal.aborted) Mock.refresh(); }, quiet ? 250 : 0);
    }
    function sync() {
      xf.value = Math.round(S.xfade * 1000); xfv.textContent = `${Math.round(S.xfade * 1000)} ms`; mv.value = S.master;
      D.groups.forEach(g => { groupBoxes[g.id].gv.value = S.groups[g.id].vol; });
      IDS.forEach(id => { rows[id].tv.value = S.tracks[id].vol; });
      if (out) out.gain.value = S.master / 100;
      drawCurve();
    }
    // A draft or a sent round puts the whole mix back (README: Hosted pages).
    function apply(v) {
      if (!v) return;
      load(v);
      sel = null; sync(); retake(); layout(); changed();
    }
    function remove() {
      if (!sel || !S.tracks[sel.id]) return;
      S.tracks[sel.id].clips = S.tracks[sel.id].clips.filter(c => c.u !== sel.u);
      retake(sel.id); sel = null; changed();
    }
    xf.addEventListener('input', () => {
      S.xfade = Number(xf.value) / 1000; sync();
      IDS.forEach(id => S.tracks[id].clips.forEach(c => { if (looped(id, c)) place(id, c); }));
      layout(false); changed(true);
    });
    xf.addEventListener('change', () => { IDS.forEach(id => { if (S.tracks[id].clips.some(c => looped(id, c))) retake(id); }); changed(); });
    mv.addEventListener('input', () => { S.master = Number(mv.value); sync(); changed(true); });
    bPlay.addEventListener('click', () => { active = api; toggle({ kind: 'mix' }); });
    bHome.addEventListener('click', () => { const was = play && play.mode.kind === 'mix'; if (play) stop(); head = 0; if (was) toggle({ kind: 'mix' }); ui(); });
    bFit.addEventListener('click', () => { fitMode = true; layout(); });
    bOut.addEventListener('click', () => { fitMode = false; pps = clamp(pps * 0.8, 8, 400); layout(); });
    bIn.addEventListener('click', () => { fitMode = false; pps = clamp(pps * 1.25, 8, 400); layout(); });
    lanes.addEventListener('pointerdown', e => { hold(); if (!e.target.closest('.mx-clip') && sel) { sel = null; ui(); } });
    addEventListener('resize', () => layout(), sig);
    run.signal.addEventListener('abort', () => {
      retake(); play = null; if (ac) ac.close();
      if (vid) { vid.pause(); vid.removeAttribute('src'); vid.load(); }
    });
    if (VID) {
      thumbs.addEventListener('load', placeVideo, { once: true, ...sig });
      vid.addEventListener('loadeddata', () => drawView(true), sig);
    }

    const part = root.dataset.part || 'mix';
    Mock.hostPart(part, { label: root.dataset.label || 'SOUND MIX', get: snap, set: apply, said });
    sync(); layout(); changed(true);
    Mock.frame(() => {
      schedule();
      if (play) ui();
      drawView();
      meter(mMeter, mAn, 'M');
      D.groups.forEach(g => meter(meters[g.id], gAn[g.id], g.id));
      const p = now();
      IDS.forEach(id => {
        let lit = false;
        if (play) for (const v of voices.values()) if (v.id === id && v.on && env(v.sg, p) * level(id) > 0.02) { lit = true; break; }
        rows[id].led.classList.toggle('lit', lit);
      });
    });
    const api = {
      root, label: root.dataset.label || 'SOUND MIX', said, remove,
      space: () => toggle({ kind: 'mix' }),
      // for a page's own script and checks: the mix now, and where the playhead is
      state: snap, playing: () => !!play, at: now, video: () => vid,
    };
    return api;
  }

  document.querySelectorAll('.mx[data-src]').forEach(b => mixers.push(mixer(b)));
  active = mixers[0] || null;
  if (!mixers.length) return;
  // Space plays and stops, Delete or Backspace removes the selected clip, in the mixer last pressed on.
  Mock.keys({ Space: () => active?.space(), Delete: () => active?.remove(), Backspace: () => active?.remove() });
  if (Mock.extras) Mock.extras.push(() => mixers.map(m => `${m.label}: ${m.said() || 'not changed'}`).join('\n'));
  Mock.mixer = id => (id ? mixers.find(m => m.root.id === id) : mixers[0]) || null;
})();
