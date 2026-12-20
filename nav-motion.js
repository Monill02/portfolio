/* Desktop nav — motion and state. Built on the site's HUDMotion primitives so flicker and glitch match the hero.

   One model drives everything: the page is split into sections (stats, map, work, articles, testimonials, contact),
   each with a start scrollY (window.__navY). Progress = (section k, fraction f through it). Every layout of the rail
   draws that same progress, so the fill always agrees with the markers.

   Layouts (blended by m, 0 → 1, stepped like the rest of the CRT motion):
     m = 0  true to scale — at rest and while scrolling. Each marker sits where its section really starts, so the fill
            moves at one steady speed through the whole page. The section you're in shows its label in capitals
            (its segment widens just enough for the label when the section is short).
     m = 1  labelled index — on hover / keyboard focus (ref 5) and after a click (ref 6). Markers glide to the evenly
            spaced layout, labels slide in pushing the ticks; the fill covers the current label and runs on to the
            next marker as the section completes.
   Collapsed (while the user scrolls): true to scale, labels hidden, thin strip.
   Feedback: a bright beam edge rides the fill while it moves; when the page holds at a sticky stop and the user keeps
   pushing, the edge strains (flickers) so the input is visibly felt; a marker blinks as the fill crosses it.
   Appear: line (ref 1) → full bar (2) → end boxes (3) → markers, fill out to "Hi...!", "Hi...!" glitches in (4). */
(() => {
  if (window.__navMotion) return; window.__navMotion = true;
  const CFG = {
    line: { w: 0.158, h: 7 },
    lineOn: 0, growAt: 180, growMs: 460, growSteps: 10,
    boxesAt: 720, markersAt: 1000, markerStagger: 45, fillAt: 1080, fillMs: 520, hiAt: 1640,
    morphMs: 260, morphSteps: 6,          // rail glide between true-to-scale and labelled
    hoverMs: 220, hoverStagger: 26, revealSteps: 6,
    lead: 34,                             // gap between "Hi...!" and the first marker in the labelled layout
    labGap: 16, labAfter: 18, pad: 9,     // label spacing (ref 5), fill run-on past the current label (ref 6)
    tau: 90,                              // ms: how quickly the fill follows the page (frame-rate independent)
    widthTau: 70,                         // ms: segment width smoothing when a short section widens for its label
    step: 2,                              // fill moves in 2px steps
    minTickSeg: 96,                       // segments narrower than this hide their small ticks
    heldMs: 140,                          // input with no page movement for this long = held at a sticky stop
  };
  const root = document.documentElement;
  const rm = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  const clamp01 = x => Math.max(0, Math.min(1, x));
  const ease = t => 1 - Math.pow(1 - t, 3);
  const qz = (v, n) => Math.round(v * n) / n;
  const lerp = (a, b, t) => a + (b - a) * t;
  const GLYPHS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789#%/_';
  const mctx = document.createElement('canvas').getContext('2d');

  let H = null, eng = null, wrap = null, rail = null;
  let phase = 'pre', t0 = 0, wanted = false, introFill = 0;
  let hovering = false, hiOn = true, hiBusy = false, engaged = false, clickLock = false, holdLabels = false;
  let m = 0, mFrom = 0, mTo = 0, mAt = 0;
  let ps = 0, lastFe = -1, lastT = 0, current = 0, lastK = 0;
  let W = null;                              // displayed segment widths (smoothed)
  let wheelAt = -1e9, wheelY = 0, movedAt = 0, heldOn = false;
  const rs = new Map();
  let fonts = '';

  root.classList.add('nv-pre');
  const setV = (k, v) => root.style.setProperty(k, v);
  const header = () => wrap && wrap.closest('[data-role="nav"]');
  const collapsed = () => { const h = header(); return !!(h && h.getAttribute('data-collapsed') === '1'); };
  const items = () => rail ? Array.from(rail.querySelectorAll('[data-nv="item"]')) : [];
  const hiTxt = () => wrap && wrap.querySelector('[data-nv="hi"] > [data-nv-txt]');
  const attr = (el, k, on) => { if (!el) return; if (on) { if (el.getAttribute(k) !== '1') el.setAttribute(k, '1'); } else if (el.hasAttribute(k)) el.removeAttribute(k); };

  function find() {
    const w = document.querySelector('[data-nv="wrap"]');
    if (w !== wrap) { wrap = w; rail = w && w.querySelector('[data-nv="rail"]'); rs.clear(); W = null; fonts = ''; if (w) bind(w); }
    return wrap;
  }
  function engine() {
    if (!H && window.HUDMotion) { H = window.HUDMotion; eng = new H.Engine(); eng.reduced = rm; eng.start(); }
    return eng;
  }
  function bind(w) {
    w.addEventListener('pointerenter', () => { hovering = true; });
    w.addEventListener('pointerleave', () => { hovering = false; holdLabels = false; });
    w.addEventListener('focusin', () => { hovering = true; });
    w.addEventListener('focusout', e => { if (!w.contains(e.relatedTarget)) { hovering = false; holdLabels = false; } });
    w.addEventListener('click', e => {
      const a = e.target.closest('[data-nv="item"]'); if (!a) return;
      engaged = true; clickLock = true; holdLabels = true;
      const i = items().indexOf(a); if (i >= 0) current = i;
    }, true);
  }
  // a scroll the user drives (not the smooth scroll a click starts) lets "Hi...!" come back at the top
  const userInput = e => {
    clickLock = false;
    if (e.type === 'wheel' || e.type === 'touchmove' || e.type === 'keydown') { wheelAt = performance.now(); }
  };
  ['wheel', 'touchmove', 'keydown'].forEach(ev => addEventListener(ev, userInput, { passive: true }));

  /* ---- section geometry, read fresh every frame: the page grows as its parts load ---- */
  function sections() {
    const its = items(), maxY = Math.max(1, root.scrollHeight - innerHeight);
    // the footer can't reach the 40% line: a section that starts past the end counts as reached just before it
    let prev = 0;
    const sy = its.map((a, i) => {
      let y = window.__navY ? window.__navY(a.getAttribute('data-nv-id')) : null;
      if (y == null) y = prev;
      y = i === 0 ? 0 : Math.max(prev, Math.min(y, maxY - innerHeight * 0.2));
      prev = y; return y;
    });
    return { sy, maxY };
  }
  function at(y, s) {
    let k = 0; s.sy.forEach((v, i) => { if (y >= v - 0.5) k = i; });
    const a = s.sy[k], b = k + 1 < s.sy.length ? s.sy[k + 1] : s.maxY;
    return { k, f: b > a ? clamp01((y - a) / (b - a)) : 1 };
  }

  /* ---- label widths, measured from the font itself (title case for the index, capitals for the current one) ---- */
  function measureLabels() {
    const its = items(); if (!its.length) return;
    const t = its[0].querySelector('[data-nv="txt"]'); if (!t) return;
    const cs = getComputedStyle(t), f = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    if (f === fonts && its.every(a => a.__lw)) return;
    fonts = f; mctx.font = f;
    its.forEach(a => {
      const s = (a.querySelector('[data-nv="txt"]') || a).textContent.trim();
      a.__lw = Math.ceil(mctx.measureText(s).width); a.__lc = Math.ceil(mctx.measureText(s.toUpperCase()).width);
    });
  }

  /* ---- layouts: segment widths for true-to-scale (S) and labelled (L) ---- */
  function layouts(s, wr, hiEnd, labelK) {
    const its = items(), n = its.length, end = wr.width - 40;
    // S: marker i at hiEnd + share of the scroll where section i starts
    const span = end - hiEnd, S = [];
    for (let i = 0; i < n; i++) {
      const x0 = hiEnd + span * (s.sy[i] / s.maxY), x1 = i + 1 < n ? hiEnd + span * (s.sy[i + 1] / s.maxY) : end;
      S.push(Math.max(0, x1 - x0));
    }
    // the section you're in widens just enough for its label, borrowing evenly from the rest
    if (labelK >= 0 && its[labelK]) {
      const need = 2 + CFG.labGap + its[labelK].__lc + CFG.labAfter + 12, have = S[labelK];
      if (need > have) {
        const rest = S.reduce((a, w, i) => a + (i === labelK ? 0 : w), 0), d = need - have;
        if (rest > d) for (let i = 0; i < n; i++) S[i] = i === labelK ? need : S[i] * (1 - d / rest);
      }
    }
    // L: evenly spaced index — each segment = its label + an equal share of the space left (as in refs 4–6)
    const lStart = hiEnd + CFG.lead, lSpan = end - lStart, lw = its.map(a => a.__lw || 60);
    const extra = (lSpan - lw.reduce((a, b) => a + b, 0)) / n, L = lw.map(w => w + extra);
    return { S, L, sStart: hiEnd, lStart, end };
  }

  /* ---- label reveal (--r per item) ---- */
  function driveLabels(now, labelK) {
    const its = items(), col = collapsed();
    its.forEach((a, i) => {
      const on = !col && labelK === i;
      attr(a, 'data-nv-on', on);
      attr(a, 'data-nv-past', i < current && !hiOn);   // labels the fill has passed read white on orange
      a.style.setProperty('--lc', ((on ? a.__lc : a.__lw) || 0) + 'px');
      const want = col ? 0 : (m > 0.5 && (hovering || holdLabels)) || on ? 1 : 0;
      let st = rs.get(a); if (!st) { st = { r: 0, from: 0, to: 0, at: 0 }; rs.set(a, st); }
      if (st.to !== want) { st.from = st.r; st.to = want; st.at = now + (want ? i * CFG.hoverStagger : (its.length - 1 - i) * CFG.hoverStagger * 0.5); }
      const k = rm ? 1 : clamp01((now - st.at) / CFG.hoverMs);
      st.r = st.from + (st.to - st.from) * qz(ease(k), CFG.revealSteps);
      a.style.setProperty('--r', st.r.toFixed(3));
    });
  }

  /* ---- "Hi...!" ---- */
  function scrambleOut(el, onEnd) {
    const st = H.prepScramble(el); if (!st || eng.reduced) { if (st) st.chars.forEach(c => (c.span.textContent = '\u00a0')); onEnd && onEnd(); return; }
    const n = st.chars.length, plan = st.chars.map((c, i) => ({ c, gone: (n - 1 - i) * 30 + (3 + (Math.random() * 3 | 0)) * 40, k: -1 }));
    eng.add({ dur: Math.max(...plan.map(p => p.gone)), tag: el,
      fn: t => plan.forEach(p => { if (t >= p.gone) p.c.span.textContent = '\u00a0'; else { const k = (t / 40) | 0; if (k !== p.k) { p.k = k; p.c.span.textContent = GLYPHS[(Math.random() * GLYPHS.length) | 0]; } } }),
      onEnd: () => { plan.forEach(p => (p.c.span.textContent = '\u00a0')); onEnd && onEnd(); } });
  }
  const blank = el => { const st = H.prepScramble(el); if (st) st.chars.forEach(c => (c.span.textContent = '\u00a0')); };
  function setHi(want) {
    if (want === hiOn || hiBusy) return;
    const el = hiTxt(); hiOn = want; if (!el) return;
    eng.cancel(el); hiBusy = true;
    if (want) { H.textScramble(eng, el, { tag: el }); eng.add({ dur: 650, onEnd: () => { hiBusy = false; } }); }
    else scrambleOut(el, () => { hiBusy = false; });
  }

  /* ---- appear ---- */
  function start() {
    if (!find() || !engine() || !rail) return false;
    if (phase === 'intro' && performance.now() - t0 < 3000) return true;
    measureLabels();
    const s = sections(); ps = scrollY;
    hiOn = scrollY <= 2; engaged = !hiOn; current = at(scrollY, s).k; lastK = current;
    root.classList.remove('nv-pre');
    const logo = wrap.querySelector('[data-nv="logo"]'), icon = wrap.querySelector('[data-nv="icon"]'), sh = wrap.querySelector('[data-nv="shell"]');
    if (rm) {
      [logo, icon, sh].forEach(e => e && (e.style.opacity = '1')); items().forEach(a => (a.style.opacity = '1'));
      root.style.removeProperty('--nv-sl'); root.style.removeProperty('--nv-sh');
      const hi = hiTxt(); if (hi) { if (hiOn) H.finishText(hi); else blank(hi); }
      introFill = 1; phase = 'live'; return true;
    }
    [logo, icon, sh].forEach(e => e && (e.style.opacity = '0')); items().forEach(a => (a.style.opacity = '0'));
    setV('--nv-sl', '0px'); setV('--nv-sh', CFG.line.h + 'px'); setV('--nv-fe', '40px'); lastFe = 40;
    const hi = hiTxt(); if (hi) blank(hi);
    H.flickerOn(eng, sh, { delay: CFG.lineOn });
    H.flickerOn(eng, [logo, icon], { delay: CFG.boxesAt });
    items().forEach((a, i) => H.flickerOn(eng, a, { delay: CFG.markersAt + i * CFG.markerStagger }));
    if (hi && hiOn) H.textScramble(eng, hi, { delay: CFG.hiAt, tag: hi });
    introFill = 0; t0 = performance.now(); phase = 'intro';
    return true;
  }
  function introFrame(now, w) {
    const t = now - t0, g = qz(ease(clamp01((t - CFG.growAt) / CFG.growMs)), CFG.growSteps);
    setV('--nv-sl', ((1 - (CFG.line.w + (1 - CFG.line.w) * clamp01(g * 1.6))) * w / 2).toFixed(1) + 'px');
    setV('--nv-sh', (CFG.line.h + (40 - CFG.line.h) * clamp01((g - 0.45) / 0.55)).toFixed(1) + 'px');
    introFill = ease(clamp01((t - CFG.fillAt) / CFG.fillMs));
    if (t > CFG.hiAt + 900) { phase = 'live'; root.style.removeProperty('--nv-sl'); root.style.removeProperty('--nv-sh'); }
  }

  /* ---- frame loop ---- */
  function frame(now) {
    requestAnimationFrame(frame);
    if (!find() || !rail) return;
    if (wanted && start()) wanted = false;
    if (phase === 'pre') return;
    const dt = Math.min(100, Math.max(0, now - (lastT || now))); lastT = now;
    const wr = wrap.getBoundingClientRect(); if (wr.width < 200) return;
    measureLabels();
    if (phase === 'intro') introFrame(now, wr.width);

    const col = collapsed(), s = sections();
    // follow the page: frame-rate independent, so the fill glides the same at 30, 60 or 120 fps
    ps += (scrollY - ps) * (rm ? 1 : 1 - Math.exp(-dt / CFG.tau));
    if (Math.abs(scrollY - ps) < 0.5) ps = scrollY;
    const pos = at(ps, s);

    if (phase === 'live') {
      if (scrollY > 2) engaged = true;
      if (scrollY <= 2 && !clickLock) engaged = false;
      setHi(!engaged);
      if (!clickLock || scrollY > 2) current = at(scrollY, s).k;
    }
    const labelK = !hiOn && !col ? current : -1;

    // m: true to scale ↔ labelled index
    const wantM = !col && (hovering || holdLabels) ? 1 : 0;
    if (wantM !== mTo) { mFrom = m; mTo = wantM; mAt = now; }
    m = rm ? mTo : mFrom + (mTo - mFrom) * qz(ease(clamp01((now - mAt) / CFG.morphMs)), CFG.morphSteps);

    const hi = wrap.querySelector('[data-nv="hi"]'), hw = hi ? hi.getBoundingClientRect().width : 74;
    setV('--nv-hw', Math.round(hw) + 'px');
    const hiEnd = 40 + hw, Lo = layouts(s, wr, hiEnd, labelK);
    const n = Lo.S.length, target = Lo.S.map((w, i) => lerp(w, Lo.L[i], m));
    if (!W || W.length !== n) W = target.slice();
    const kw = rm ? 1 : 1 - Math.exp(-dt / CFG.widthTau);
    for (let i = 0; i < n; i++) W[i] = m > 0 && m < 1 ? target[i] : W[i] + (target[i] - W[i]) * kw;
    const railLeft = lerp(Lo.sStart, Lo.lStart, m);
    rail.style.left = railLeft.toFixed(1) + 'px';
    items().forEach((a, i) => {
      a.style.width = Math.max(0, W[i]).toFixed(1) + 'px';
      // the small ticks need room: whatever the segment has left after its label (if shown)
      const r = rs.get(a) ? rs.get(a).r : 0, room = W[i] - 2 - r * (CFG.labGap + ((a.getAttribute('data-nv-on') === '1' ? a.__lc : a.__lw) || 0) + CFG.labAfter);
      attr(a, 'data-nv-thin', room < (r > 0.05 ? CFG.minTickSeg * 0.75 : CFG.minTickSeg));
    });
    driveLabels(now, labelK);

    // fill: section k at fraction f, drawn in the current layout
    let x0 = railLeft; for (let i = 0; i < pos.k; i++) x0 += W[i];
    const x1 = x0 + W[pos.k];
    const a = items()[pos.k];
    const labEnd = a && labelK === pos.k ? x0 + 2 + CFG.labGap + (a.__lc || 0) + CFG.pad : x0;
    const from = lerp(x0, Math.min(labEnd, x1), m);
    let fe = from + (x1 - from) * pos.f;
    if (hiOn) fe = Math.max(fe, hiEnd);
    if (phase === 'intro') fe = 40 + (fe - 40) * introFill;
    fe = Math.min(fe, wr.width - 40);
    const px = Math.round(fe / CFG.step) * CFG.step;
    if (px !== lastFe) { setV('--nv-fe', px + 'px'); lastFe = px; }

    // marker blink as the fill crosses into a new section
    if (phase === 'live' && pos.k !== lastK) {
      const crossed = items()[Math.max(pos.k, lastK)];
      if (crossed && !rm) { crossed.removeAttribute('data-nv-blip'); void crossed.offsetWidth; crossed.setAttribute('data-nv-blip', '1'); }
      lastK = pos.k;
    }
    // beam edge: lit while the fill moves; strains when input is pushing against a sticky stop
    const moving = Math.abs(scrollY - ps) > 6;
    if (Math.abs(scrollY - wheelY) >= 1) { movedAt = now; wheelY = scrollY; }
    // held: the user is still giving input but the page hasn't moved for a beat (a sticky stop is holding it)
    heldOn = now - wheelAt < 200 && now - movedAt > CFG.heldMs && scrollY > 2;
    attr(wrap, 'data-nv-moving', phase === 'live' && moving && !rm);
    attr(wrap, 'data-nv-held', phase === 'live' && heldOn && !rm);
  }

  addEventListener('computer:back', () => { wanted = false; phase = 'pre'; root.classList.add('nv-pre'); });
  addEventListener('computer:release', () => { wanted = true; });
  addEventListener('resize', () => { fonts = ''; });
  const boot = () => { if (!window.__computerHold) wanted = true; };
  const ff = document.fonts && document.fonts.load ? Promise.all(['700 24px "Redaction"'].map(f => document.fonts.load(f).catch(() => {}))) : Promise.resolve();
  Promise.race([ff, new Promise(r => setTimeout(r, 2500))]).then(() => { fonts = ''; boot(); });
  requestAnimationFrame(frame);
})();
