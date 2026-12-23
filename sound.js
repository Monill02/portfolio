/* Sound for the landing page. The "Flight" set from HELIOS by Sun Chuánqí, MIT (assets/sounds/LICENSE.txt).
   Idea: a sound marks something clicking into place. It never plays just because the page is moving.
   Tune it here: MIX is each sound's loudness (0–1), scroll quietest, then hover, then click, then the landing. */
(() => {
  if (window.SiteSound) return;
  const DIR = 'assets/sounds/flight/', KEY = 'pov2:sound';
  const MASTER = 0.9;
  const MIX = {
    zoomIn: 0.10, zoomOut: 0.12,            // scroll detents (small ticks; a section marker plays at × MAJOR)
    'hover-tick-only': 0.16, hover: 0.18,   // small controls / cards
    arrival: 0.12,                          // map logos landing
    click: 0.36, navForward: 0.42, navBack: 0.42,
    navSwitch: 0.26,                        // a new case study
    open: 0.24, close: 0.24,                // figure → bio, bio → figure, back to the computer
    hero: 0.75,                             // the zoom lands on the page
  };
  const MAJOR = 1.9;
  const GAP = { zoomIn: 55, zoomOut: 55, 'hover-tick-only': 45, hover: 45, arrival: 60, navSwitch: 260, open: 900, close: 900 };   // ms between repeats
  const FAST = 4.5;                          // px per ms (on a 900px-tall view): scrolling faster than this is silent, so detents never buzz
  const FILE = { hero: 'hero.mp3' };

  const preview = /[?&]ty-preview\b/.test(location.search);   // the copy inside the Type System page stays silent
  const touch = !!(window.matchMedia && matchMedia('(hover: none)').matches);
  let on = true; try { on = localStorage.getItem(KEY) !== 'off'; } catch (e) {}
  let ctx = null, out = null, unlocked = false, loading = null, travel = false;
  const buf = {}, last = {};

  const load = () => loading || (loading = Promise.all(Object.keys(MIX).map(async n => {
    try {
      const OC = window.OfflineAudioContext || window.webkitOfflineAudioContext, b = await (await fetch(DIR + (FILE[n] || n + '.wav'), { priority: 'low' })).arrayBuffer();
      buf[n] = await new Promise((r, j) => { const p = new OC(2, 1, 48000).decodeAudioData(b, r, j); if (p && p.catch) p.catch(j); });
    } catch (e) { /* a missing sound is silence, never an error */ }
  })));

  // browsers only allow sound after a click, tap or key press
  function unlock() {
    if (!on || preview) return;
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
      try { ctx = new AC({ latencyHint: 'interactive' }); } catch (e) { return; }
      out = ctx.createGain(); out.gain.value = MASTER; out.connect(ctx.destination);
    }
    load(); unlocked = true;
    if (ctx.state !== 'running') ctx.resume().catch(() => {});
  }
  ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown'].forEach(e => addEventListener(e, unlock, { capture: true, passive: true }));

  const panOf = x => Math.max(-0.5, Math.min(0.5, (x / Math.max(1, innerWidth) - 0.5)));
  function play(n, { pan = 0, gain = 1, rate = 1 } = {}) {
    if (!on || !unlocked || !ctx || document.hidden) return false;
    const now = performance.now(); if (now - (last[n] || -1e9) < (GAP[n] || 0)) return false;
    last[n] = now; if (window.__sndLog) window.__sndLog.push(n + (gain > 1 ? '!' : ''));
    const go = () => {
      const s = ctx.createBufferSource(), g = ctx.createGain(); s.buffer = buf[n]; s.playbackRate.value = rate; g.gain.value = MIX[n] * gain * 2;   // files peak at 0.5
      s.connect(g);
      if (pan && ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = pan; g.connect(p); p.connect(out); } else g.connect(out);
      s.start();
    };
    if (buf[n]) go(); else load().then(() => { if (buf[n] && on && performance.now() - now < 250) go(); });
    return true;
  }
  const playAt = (n, el, o) => { const r = el && el.getBoundingClientRect(); return play(n, { ...o, pan: r ? panOf(r.left + r.width / 2) : 0 }); };

  /* ---- scroll: the page turns like a dial ---- */
  let sy = scrollY, st = performance.now(), speed = 0;
  addEventListener('scroll', () => { const t = performance.now(), dt = Math.max(1, t - st), v = Math.abs(scrollY - sy) / dt; speed = dt > 200 ? v : speed + (v - speed) * 0.3; sy = scrollY; st = t; }, { passive: true });
  // called by nav-motion.js when the orange fill passes a marker
  function detent(dir, major, section, x) {
    if (touch || travel || speed > FAST * innerHeight / 900) return;
    const n = dir > 0 ? 'zoomIn' : 'zoomOut';
    play(n, { gain: major ? MAJOR : 1, rate: Math.pow(1.035, section - 2) * (major ? 1.06 : 1), pan: panOf(x) * 0.6 });
  }
  // cues that scrolling sets off (never on touch, never while a nav click carries the page past them)
  const scrollCue = (n, el) => { if (!touch && !travel) return playAt(n, el); };

  /* ---- hover ---- */
  const HOVER = [
    ['[data-workmap] [data-node], [data-ft-folder]', 'hover'],
    ['[data-nv="item"], [data-nv="logo"], [data-nv="icon"], [data-nv="cmp"], [data-nv="snd"], [data-cs-nav] button, #articles a, #testimonials article, footer a', 'hover-tick-only'],
  ];
  let over = null, mx = -1, my = -1, movedAt = -1e9;
  addEventListener('pointermove', e => { if (e.clientX !== mx || e.clientY !== my) { mx = e.clientX; my = e.clientY; movedAt = performance.now(); hoverAt(e); } }, { passive: true });
  function hoverAt(e) {
    if (e.pointerType === 'touch' || !e.target || !e.target.closest) return;
    let el = null, n = null;
    for (const [sel, name] of HOVER) { el = e.target.closest(sel); if (el) { n = name; break; } }
    if (el === over) return;                     // only a pointer that moved onto something counts: cards drifting under a still one are silent
    over = el; if (el) play(n, { pan: panOf(e.clientX) });
  }

  /* ---- click ---- */
  document.addEventListener('click', e => {
    const b = e.target.closest && e.target.closest('a, button'); if (!b) return;
    if (b.matches('[data-nv="item"], [data-snd-toggle], [data-nv="cmp"], #ce-enter') || (b.closest('[data-cs-nav]') && b.getAttribute('aria-current') !== 'true')) return;   // these have their own sound
    playAt(b.matches('[data-nv="logo"]') ? 'navBack' : 'click', b);
  }, true);

  /* ---- the computer ---- */
  let dived = false;
  addEventListener('computer:hot', () => play('hover'));
  addEventListener('computer:dive', () => { dived = true; play('click', { gain: 1.2 }); });
  addEventListener('computer:release', () => { if (dived) play('hero'); dived = false; });
  addEventListener('computer:back', () => play('close', { gain: 1.3 }));

  /* ---- on / off ---- */
  function set(v) {
    on = !!v; try { localStorage.setItem(KEY, on ? 'on' : 'off'); } catch (e) {}
    if (on) unlock();
    if (out) out.gain.setTargetAtTime(on ? MASTER : 0, ctx.currentTime, 0.02);
    if (on) play('click');
    dispatchEvent(new CustomEvent('sound:change', { detail: on }));
  }
  document.addEventListener('visibilitychange', () => { if (ctx && unlocked) (document.hidden ? ctx.suspend() : ctx.resume()).catch(() => {}); });
  if (on && !preview) { const idle = () => (window.requestIdleCallback || (f => setTimeout(f, 600)))(load); if (document.readyState === 'complete') idle(); else addEventListener('load', idle, { once: true }); }

  window.SiteSound = { play, playAt, detent, scrollCue, set, toggle: () => set(!on), get on() { return on; }, set travel(v) { travel = v; }, MIX };
})();
