/* Desktop nav — motion and state (Nav refs 1–9 + Collapsed). Built on the site's HUDMotion primitives so flicker and
   glitch match the hero.

   Layout never changes: the markers are evenly spaced in a fixed rail (first marker 33px after "Hi...!", the last
   segment two-thirds of the others). Hover only slides the labels in, pushing each segment's small ticks along.

   One rule drives the orange fill in every state, so it never jumps or pulls back when the bar collapses or reopens:
     at the very top            the fill is the "Hi...!" box (ref 4–6)
     in section k, f through it  the fill runs from just past section k's label to the next marker:
                                 start = marker k + label (capitals) + pad,  end = marker k+1 (or the bar's end)
                                 so entering a section wraps its label, and the fill crosses each gap at a speed
                                 proportional to that section's length on the page
     after a label is clicked    the page and the fill travel together on one ease-in-out curve: the fill expands or
                                 contracts to wrap that label (refs 7–9) as the page arrives, then holds until the user
                                 scrolls again
   Labels: hovering anywhere on the bar slides every label in from its marker, pushing the small ticks right (never
   hiding them); the label under the pointer brightens; a label that becomes the current one (clicked, or reached by
   scrolling) glitches into capitals, and back to title case when it stops being current.
   Collapsed (while the user scrolls): thin strip, same markers and fill, labels hidden.
   Feedback: a bright edge rides the fill while it moves and strains when a sticky stop holds the page; a marker
   blinks as the fill reaches it.
   Appear: line (ref 1) → bar (2) → end boxes (3) → "Hi...!" (4) and markers (5). */
(() => {
  if (window.__navMotion) return; window.__navMotion = true;
  const CFG = {
    line: { w: 0.169, h: 6 },             // ref 1: share of the bar's width, height (px)
    lineOn: 0, growAt: 180, growMs: 460, growSteps: 10,
    boxesAt: 720, fillAt: 820, fillMs: 420, hiAt: 1180, markersAt: 1300, markerStagger: 45,
    hiPad: 8,                             // "Hi...!" box padding (60px box at the design size)
    lead: 33,                             // gap between "Hi...!" and the first marker
    tail: 0.67,                           // the last segment (Contact → end) as a share of the others
    labGap: 10, labAfter: 16, pad: 9,     // label spacing (ref 6) and the fill's run-on past a label (refs 7–9)
    hoverMs: 220, hoverStagger: 26, revealSteps: 6,
    tau: 85,                              // ms: how quickly the fill follows (frame-rate independent)
    step: 1,                              // fill moves in whole pixels
    heldMs: 140,
  };
  const root = document.documentElement;
  const rm = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  const clamp01 = x => Math.max(0, Math.min(1, x));
  const ease = t => 1 - Math.pow(1 - t, 3);
  const qz = (v, n) => Math.round(v * n) / n;
  const GLYPHS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789#%/_';
  const mctx = document.createElement('canvas').getContext('2d');

  let H = null, eng = null, wrap = null, rail = null, shell = null;
  let phase = 'pre', t0 = 0, wanted = false, introFill = 0;
  let hovering = false, hiOn = true, hiBusy = false, clickLock = false, clicked = -1;
  let fe = -1, lastFe = -1, lastT = 0, current = 0, lastK = 0;
  let wheelAt = -1e9, wheelY = 0, movedAt = 0;
  let ptr = null, focusIn = false;          // pointer position (client px); hover is decided from it every frame
  let lastMark = 0, markK = 0, markY = 0;   // scroll detents (sound.js)
  let go = null;                            // click travel: { y0, y1, t0, dur, f0 }
  let fonts = '', hiTextW = 44;
  const rs = new Map();

  root.classList.add('nv-pre');
  const setV = (k, v) => root.style.setProperty(k, v);
  const header = () => wrap && wrap.closest('[data-role="nav"]');
  const collapsed = () => { const h = header(); return !!(h && h.getAttribute('data-collapsed') === '1'); };
  const items = () => rail ? Array.from(rail.querySelectorAll('[data-nv="item"]')) : [];
  const hiTxt = () => wrap && wrap.querySelector('[data-nv="hi"] > [data-nv-txt]');
  const attr = (el, k, on) => { if (!el) return; if (on) { if (el.getAttribute(k) !== '1') el.setAttribute(k, '1'); } else if (el.hasAttribute(k)) el.removeAttribute(k); };

  function find() {
    const w = document.querySelector('[data-nv="wrap"]');
    if (w !== wrap) { wrap = w; rail = w && w.querySelector('[data-nv="rail"]'); shell = w && w.querySelector('[data-nv="shell"]'); rs.clear(); fonts = ''; fe = -1; if (w) bind(w); }
    return wrap;
  }
  function engine() {
    if (!H && window.HUDMotion) { H = window.HUDMotion; eng = new H.Engine(); eng.reduced = rm; eng.start(); }
    return eng;
  }
  function bind(w) {
    // hover is not taken from enter/leave events: a click makes the page jump and redraw under a still pointer,
    // which fires a stray 'leave'. Instead every frame asks whether the pointer is over the bar.
    w.addEventListener('focusin', () => { focusIn = true; });
    w.addEventListener('focusout', e => { if (!w.contains(e.relatedTarget)) focusIn = false; });
    w.addEventListener('click', e => {
      const a = e.target.closest('[data-nv="item"]'); if (!a) return;
      const i = items().indexOf(a); if (i < 0) return;
      if (window.SiteSound) window.SiteSound.playAt(i >= (hiOn ? 0 : current) ? 'navForward' : 'navBack', a);
      clickLock = true; clicked = i; current = i;          // the fill wraps this label now, whatever the scroll does
    }, true);
  }
  addEventListener('pointermove', e => { ptr = { x: e.clientX, y: e.clientY }; }, { passive: true });
  addEventListener('pointerdown', e => { ptr = { x: e.clientX, y: e.clientY }; }, { passive: true });
  document.addEventListener('pointerleave', () => { ptr = null; });
  addEventListener('blur', () => { ptr = null; });
  function overBar() {
    if (!ptr || !wrap || collapsed()) return false;
    const r = wrap.getBoundingClientRect();
    return ptr.x >= r.left && ptr.x <= r.right && ptr.y >= r.top - 2 && ptr.y <= r.bottom + 2;
  }
  // a scroll the user drives releases the click and lets "Hi...!" return. While a clicked link is still travelling only the
  // scroll engine can say so ('cancel'): momentum left over from before the click is not the user scrolling.
  const release = () => { clickLock = false; clicked = -1; go = null; };
  const userInput = () => { wheelAt = performance.now(); if (!(SF && SF.state().going)) release(); };
  ['wheel', 'touchmove', 'keydown'].forEach(ev => addEventListener(ev, userInput, { passive: true }));

  /* ---- click travel: scroll-feel.js moves the page (goTo); the fill rides the same ease-in-out ---- */
  const SF = window.__scrollFeel;
  if (SF) SF.on(type => { if (type === 'go') go = { f0: fe }; else if (type === 'arrive') go = null; else if (type === 'cancel') release(); });

  /* ---- where each section starts on the page (read fresh every frame: the page grows as its parts load) ---- */
  function sections() {
    const its = items(), maxY = Math.max(1, root.scrollHeight - innerHeight);
    let prev = 0;
    const sy = its.map((a, i) => {
      let y = window.__navY ? window.__navY(a.getAttribute('data-nv-id')) : null;
      if (y == null) y = prev;
      // the footer can't reach the 40% line: a section that starts past the end counts as reached just before it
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

  /* ---- label widths from the font itself: title case for the index, capitals for the current one ---- */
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
    hiTextW = Math.ceil(mctx.measureText('Hi...!').width);
    setV('--nv-hiw', (hiTextW + 2 * CFG.hiPad) + 'px');
  }

  /* ---- the fixed rail: even markers ---- */
  function geometry(wr) {
    const sr = shell.getBoundingClientRect();
    // while the bar is still growing in (intro), lay out against its resting size, not the animating line
    let barL = sr.left - wr.left, barW = sr.width;
    if (phase === 'intro') { barL = 52; barW = wr.width - 104; }
    const barR = barL + barW;
    const hiW = hiTextW + 2 * CFG.hiPad, first = hiW + CFG.lead;
    const n = items().length || 6, seg = (barW - first) / (n - 1 + CFG.tail);
    const majors = Array.from({ length: n }, (_, i) => barL + first + i * seg);
    // Labels open: every segment gets the same room for its four ticks, so the tick spacing matches everywhere
    // (a long label like "Testi-Monils" no longer squeezes its ticks). The markers ease over by the labels'
    // reveal amount and settle back on the even rail when the labels close.
    const its = items();
    if (its.length === n && n > 1 && its.every(a => a.__lw)) {
      // driven by hover only: the current section's own label (open at rest) doesn't move anything
      let R = 0, m = 0; its.forEach((a, i) => { if (!hiOn && i === current) return; const st = rs.get(a); R += st ? st.r : 0; m++; }); R = m ? R / m : 0;
      if (R > 0.001) {
        const c = its.slice(0, n - 1).map(a => 2 + CFG.labGap + ((a.__caps ? a.__lc : a.__lw) + 3) + CFG.labAfter);
        const A = ((n - 1) * seg - c.reduce((x, y) => x + y, 0)) / (n - 1);
        if (A > 24) { let x = barL + first; for (let i = 1; i < n; i++) { x += c[i - 1] + A; majors[i] += (x - majors[i]) * R; } }
      }
    }
    return { barL, barW, barR, hiW, seg, majors, n };
  }

  /* ---- label reveal (--r per item) ---- */
  function setCaps(a, on) {
    const el = a.querySelector('[data-nv="txt"]'), name = a.getAttribute('data-nv-label') || (el ? el.textContent.trim() : '');
    if (!el || !name || a.__caps === on) return;
    a.__caps = on;
    if (eng) eng.cancel(el);
    el.textContent = on ? name.toUpperCase() : name;
    // the capitals glitch in like the rest of the page's text (HUDMotion scramble)
    if (on && H && phase === 'live' && !rm) H.textScramble(eng, el, { tag: el });
  }
  function driveLabels(now, g) {
    const its = items(), col = collapsed();
    its.forEach((a, i) => {
      const on = !col && !hiOn && i === current;
      attr(a, 'data-nv-on', on);
      attr(a, 'data-nv-past', !col && !hiOn && i < current);
      setCaps(a, !hiOn && i === current);
      a.style.setProperty('--lc', (((a.__caps ? a.__lc : a.__lw) || 0) + 3) + 'px');   // + room for the glitch's letter boxes
      const want = col ? 0 : (hovering || on) ? 1 : 0;
      let st = rs.get(a); if (!st) { st = { r: 0, from: 0, to: 0, at: 0 }; rs.set(a, st); }
      if (st.to !== want) { st.from = st.r; st.to = want; st.at = now + (want ? i * CFG.hoverStagger : (its.length - 1 - i) * CFG.hoverStagger * 0.5); }
      const k = rm ? 1 : clamp01((now - st.at) / CFG.hoverMs);
      st.r = st.from + (st.to - st.from) * qz(ease(k), CFG.revealSteps);
      a.style.setProperty('--r', st.r.toFixed(3));
      a.style.width = (i === its.length - 1 ? g.seg * CFG.tail : g.majors[i + 1] - g.majors[i]).toFixed(1) + 'px';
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
    if (!find() || !engine() || !rail || !shell) return false;
    if (phase === 'intro' && performance.now() - t0 < 3000) return true;
    measureLabels();
    const s = sections();
    hiOn = scrollY <= 2; current = at(scrollY, s).k; lastK = current; fe = -1;
    root.classList.remove('nv-pre');
    const logo = wrap.querySelector('[data-nv="logo"]'), icon = wrap.querySelector('[data-nv="icon"]');
    const hiBox = wrap.querySelector('[data-nv="hi"]');
    if (rm) {
      [logo, icon, shell, rail].forEach(e => e && (e.style.opacity = '1'));
      root.style.removeProperty('--nv-sl'); root.style.removeProperty('--nv-sh');
      const hi = hiTxt(); if (hi) { if (hiOn) H.finishText(hi); else blank(hi); }
      introFill = 1; phase = 'live'; return true;
    }
    [logo, icon, shell, rail].forEach(e => e && (e.style.opacity = '0'));
    const fillEl = wrap.querySelector('[data-nv="fill"]'); if (fillEl) { fillEl.style.opacity = '0'; eng.add({ delay: CFG.fillAt, dur: 0, onEnd: () => { fillEl.style.opacity = ''; } }); }
    const wr = wrap.getBoundingClientRect();
    setV('--nv-sl', (wr.width * (1 - CFG.line.w) / 2).toFixed(1) + 'px'); setV('--nv-sh', CFG.line.h + 'px');
    const hi = hiTxt(); if (hi) blank(hi);
    H.flickerOn(eng, shell, { delay: CFG.lineOn });
    H.flickerOn(eng, [logo, icon], { delay: CFG.boxesAt });
    H.flickerOn(eng, rail, { delay: CFG.markersAt });
    if (hi && hiOn) H.textScramble(eng, hi, { delay: CFG.hiAt, tag: hi });
    introFill = 0; t0 = performance.now(); phase = 'intro';
    return true;
  }
  function introFrame(now, wr) {
    const t = now - t0, g = qz(ease(clamp01((t - CFG.growAt) / CFG.growMs)), CFG.growSteps);
    const full = 40 + 12;                                    // the bar's resting inset (end box + gap)
    const w0 = wr.width * CFG.line.w, wFull = wr.width - 2 * full, wNow = w0 + (wFull - w0) * clamp01(g * 1.6);
    setV('--nv-sl', ((wr.width - wNow) / 2).toFixed(1) + 'px');
    setV('--nv-sh', (CFG.line.h + (40 - CFG.line.h) * clamp01((g - 0.45) / 0.55)).toFixed(1) + 'px');
    if (t > CFG.growAt + CFG.growMs) { root.style.removeProperty('--nv-sl'); root.style.removeProperty('--nv-sh'); }
    introFill = ease(clamp01((t - CFG.fillAt) / CFG.fillMs));
    if (t > CFG.markersAt + 900) phase = 'live';
  }

  /* ---- frame loop ---- */
  function frame(now) {
    requestAnimationFrame(frame);
    if (!find() || !rail || !shell) return;
    if (wanted && start()) wanted = false;
    if (phase === 'pre') return;
    const dt = Math.min(100, Math.max(0, now - (lastT || now))); lastT = now;
    const wr = wrap.getBoundingClientRect(); if (wr.width < 200) return;
    measureLabels();
    if (phase === 'intro') introFrame(now, wr);

    // keyboard focus opens the labels like hover; the focus a mouse click leaves behind does not
    const kb = focusIn && document.activeElement && wrap.contains(document.activeElement) && (() => { try { return document.activeElement.matches(':focus-visible'); } catch (e) { return false; } })();
    hovering = phase === 'live' && (overBar() || kb);
    const travelE = go ? SF.progress(now) : 1;
    if (window.SiteSound) window.SiteSound.travel = !!go;
    const col = collapsed(), s = sections(), g = geometry(wr);
    const pos = at(scrollY, s);
    if (phase === 'live') {
      // "Hi...!" leaves as soon as the page leaves the top or a label is clicked; it returns at the very top
      setHi(scrollY <= 2 && !clickLock);
      if (!clickLock) current = pos.k;
    }
    rail.style.left = (g.majors[0] - 0).toFixed(1) + 'px';
    driveLabels(now, g);

    // the fill: one rule for every state
    const its = items(), wrapAt = k => {
      const a = its[k]; return g.majors[k] + 2 + CFG.labGap + ((a && a.__lc) || 0) + CFG.pad;
    };
    let goal;
    if (hiOn && !clickLock) goal = g.barL + g.hiW;
    else if (clickLock && clicked >= 0) goal = wrapAt(clicked);
    else {
      const from = wrapAt(pos.k), to = pos.k + 1 < g.n ? g.majors[pos.k + 1] : g.barR;
      goal = Math.min(from, to) + Math.max(0, to - from) * pos.f;
    }
    if (phase === 'intro') goal = g.barL + (goal - g.barL) * introFill;
    goal = Math.max(g.barL, Math.min(g.barR, goal));
    // sound: a detent as the fill passes a marker, only while the page itself is scrolling
    if (phase === 'live') {
      let mark = 0;
      for (let i = 0; i < g.n; i++) { const a = g.majors[i], sp = i < g.n - 1 ? (g.majors[i + 1] - a) / 5 : 0; for (let j = 0; j < (sp ? 5 : 1); j++) if (goal >= a + j * sp - 0.5) mark = i * 5 + j + 1; }
      const dy = scrollY - markY;
      if (mark !== lastMark && Math.abs(dy) > 0.5 && !clickLock && window.SiteSound) window.SiteSound.detent(dy, pos.k !== markK, pos.k, wr.left + goal);
      lastMark = mark; markK = pos.k; markY = scrollY;
    }
    if (fe < 0 || rm || phase === 'intro') fe = goal;
    else if (go && clickLock) fe = go.f0 + (goal - go.f0) * travelE;          // clicked: the fill rides the page's ease-in-out
    else { fe += (goal - fe) * (1 - Math.exp(-dt / CFG.tau)); if (Math.abs(goal - fe) < 0.4) fe = goal; }
    const px = Math.round(fe / CFG.step) * CFG.step;
    if (px !== lastFe) { setV('--nv-fe', px + 'px'); lastFe = px; }

    // a marker blinks as the fill reaches a new section
    if (phase === 'live' && pos.k !== lastK && (go || clickLock)) lastK = pos.k;   // no blinking while a click travels
    if (phase === 'live' && pos.k !== lastK) {
      const m = its[Math.max(pos.k, lastK)];
      if (m && !rm) { m.removeAttribute('data-nv-blip'); void m.offsetWidth; m.setAttribute('data-nv-blip', '1'); }
      lastK = pos.k;
    }
    // beam edge: lit while the fill moves; strains while input pushes against a sticky stop
    if (Math.abs(scrollY - wheelY) >= 1) { movedAt = now; wheelY = scrollY; }
    const held = now - wheelAt < 200 && now - movedAt > CFG.heldMs && scrollY > 2;
    attr(wrap, 'data-nv-moving', phase === 'live' && Math.abs(goal - fe) > 3 && !rm && !go);
    attr(wrap, 'data-nv-held', phase === 'live' && held && !rm);
  }

  addEventListener('computer:back', () => { wanted = false; phase = 'pre'; root.classList.add('nv-pre'); });
  addEventListener('computer:release', () => { wanted = true; });
  addEventListener('resize', () => { fonts = ''; });
  const boot = () => { if (!window.__computerHold) wanted = true; };
  const ff = document.fonts && document.fonts.load ? Promise.all(['700 21px "Redaction"'].map(f => document.fonts.load(f).catch(() => {}))) : Promise.resolve();
  Promise.race([ff, new Promise(r => setTimeout(r, 2500))]).then(() => { fonts = ''; boot(); });
  requestAnimationFrame(frame);
})();
