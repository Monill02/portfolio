/* Sound for the landing page. The "Flight" set from HELIOS by Sun Chuánqí, MIT (assets/sounds/LICENSE.txt).
   Scrolling is a dial: a tick for every notch the page passes, faster scrolling = ticks closer together, and a firmer
   click when a swipe settles on a stop. Everything else marks something clicking into place.
   Tune it here: MIX is each sound's loudness (0–1), scroll quietest, then hover, then click, then the landing. Notch
   spacing and tick loudness are `notchPx` and `tickVol` in scroll-feel.js, so the workbench (?tune=1) has sliders for them. */
(() => {
  if (window.SiteSound) return;
  const DIR = 'assets/sounds/flight/', KEY = 'pov2:sound';
  const MASTER = 0.9;
  const MIX = {
    zoomIn: 0.10, zoomOut: 0.12,            // the dial: down / up (× tickVol; the lock at a stop × LOCK)
    'hover-tick-only': 0.16, hover: 0.18,   // small controls / cards
    arrival: 0.12,                          // map logos landing
    click: 0.36, navForward: 0.42, navBack: 0.42,
    navSwitch: 0.26,                        // a new case study
    open: 0.24, close: 0.24,                // figure → bio, bio → figure, back to the computer
    hero: 0.75,                             // the zoom lands on the page
  };
  const LOCK = 1.9, TICK_GAP = 0.034;        // s between two ticks at most speed: a ratchet, never a buzz
  const GAP = { 'hover-tick-only': 45, hover: 45, arrival: 60, open: 900, close: 900 };   // ms between repeats
  const FLAC = ['zoomIn', 'zoomOut', 'arrival'];                               // the sharpest clicks stay lossless; the rest is mp3
  const FIRST = ['hover', 'click', 'hero', 'zoomIn', 'zoomOut'];               // needed on the computer screen and right after it

  const preview = /[?&]ty-preview\b/.test(location.search);   // the copy inside the Type System page stays silent
  const touch = !!(window.matchMedia && matchMedia('(hover: none)').matches);
  let on = true; try { on = localStorage.getItem(KEY) !== 'off'; } catch (e) {}
  let ctx = null, out = null, unlocked = false, travel = false;
  const buf = {}, last = {}, lead = {}, hit = {};   // lead / hit: s from the file's start to its first sound / its main click

  const loads = {}, root = document.documentElement, atComputer = () => root.classList.contains('ce-on');
  const loadOne = n => loads[n] || (loads[n] = (async () => {
    try {
      const OC = window.OfflineAudioContext || window.webkitOfflineAudioContext, b = await (await fetch(DIR + n + (FLAC.includes(n) ? '.flac' : '.mp3'), { priority: 'low' })).arrayBuffer();
      const a = await new Promise((r, j) => { const p = new OC(2, 1, 48000).decodeAudioData(b, r, j); if (p && p.catch) p.catch(j); });
      // the silence in front of a sound (its own, or the decoder's) would be heard as lag: play() starts after it
      const d = a.getChannelData(0); let top = 0; for (let i = 0; i < d.length; i++) top = Math.max(top, Math.abs(d[i]));
      const from = k => { let i = 0; while (i < d.length && Math.abs(d[i]) < top * k) i++; return Math.max(0, i / a.sampleRate - 0.0015); };
      lead[n] = from(0.2); hit[n] = from(0.6); buf[n] = a;
    } catch (e) { /* a missing sound is silence, never an error */ }
  })());
  const load = () => Promise.all((atComputer() ? FIRST : Object.keys(MIX)).map(loadOne));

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
  // at: when, on the audio clock (0 = now); from: seconds into the file (default: where it starts to sound)
  function voice(n, gain, rate, pan, at, from) {
    const s = ctx.createBufferSource(), g = ctx.createGain(); s.buffer = buf[n]; s.playbackRate.value = rate; g.gain.value = MIX[n] * gain * 2;   // files peak at 0.5
    s.connect(g);
    if (pan && ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = pan; g.connect(p); p.connect(out); } else g.connect(out);
    s.start(at, from === undefined ? lead[n] : from);
    return { s, g };
  }
  const live = () => on && unlocked && ctx && !document.hidden;
  const note = n => { if (window.__sndLog) window.__sndLog.push(n); };
  function play(n, { pan = 0, gain = 1, rate = 1 } = {}) {
    if (!live()) return false;
    const now = performance.now(); if (now - (last[n] || -1e9) < (GAP[n] || 0)) return false;
    last[n] = now; note(n);
    if (buf[n]) voice(n, gain, rate, pan, 0); else loadOne(n).then(() => { if (buf[n] && live() && performance.now() - now < 250) voice(n, gain, rate, pan, 0); });
    return true;
  }
  const playAt = (n, el, o) => { const r = el && el.getBoundingClientRect(); return play(n, { ...o, pan: r ? panOf(r.left + r.width / 2) : 0 }); };

  /* ---- the dial ---- */
  // Notches sit at fixed places down the page, notchPx apart. All the notches passed in one frame are spread over that
  // frame on the audio clock, so a fast swipe is an even ratchet and not a burst per frame. Silent on touch, on the
  // computer screen, while a link carries the page, and when the page jumps (Home / End) instead of scrolling.
  const FEEL = () => window.SCROLL_FEEL || { notchPx: 120, tickVol: 1 };
  let sy = scrollY, st = performance.now(), nextTick = 0;
  function tick(dir, at, gain) {
    const n = dir > 0 ? 'zoomIn' : 'zoomOut'; if (!buf[n]) { loadOne(n); return; }
    note(n); voice(n, gain, 0.98 + Math.random() * 0.04, 0, at, hit[n]);         // (a hair of variation, like a real ratchet)
  }
  addEventListener('scroll', () => {
    const y = scrollY, t = performance.now(), dy = y - sy, dt = Math.max(16, Math.min(120, t - st)), F = FEEL(), a = Math.floor(sy / F.notchPx), b = Math.floor(y / F.notchPx); sy = y; st = t;
    if (a === b || touch || travel || !live() || Math.abs(dy) > innerHeight * 1.5 || atComputer()) return;
    const count = Math.abs(b - a), now = ctx.currentTime, busy = now - nextTick < 0.05 ? 0.8 : 1;   // a run of ticks adds up: each a little softer
    for (let i = 0; i < count; i++) {
      const when = Math.max(now + dt / 1000 * i / count, nextTick); if (when > now + dt / 1000 + 0.02) break;
      tick(dy, when, F.tickVol * busy); nextTick = when + TICK_GAP;
    }
  }, { passive: true });
  // a swipe has settled on a stop: the dial locks (the whole double click)
  let way = 1;
  function lock() {
    const n = way > 0 ? 'zoomIn' : 'zoomOut'; if (touch || !live() || !buf[n]) return;
    note('lock'); voice(n, LOCK * FEEL().tickVol, 0.92, 0, nextTick = Math.max(nextTick, ctx.currentTime), 0); nextTick += TICK_GAP;
  }
  const follow = () => window.__scrollFeel && window.__scrollFeel.on((type, d) => {
    if (type === 'go') travel = true; else if (type === 'cancel') travel = false;
    else if (type === 'arrive') setTimeout(() => (travel = !!window.__scrollFeel.state().going), 80);   // the trip's last scroll event is still to come
    else if (type === 'stop') way = d.y >= scrollY ? 1 : -1; else if (type === 'rest') lock();
  });
  if (window.__scrollFeel) follow(); else document.addEventListener('DOMContentLoaded', follow, { once: true });
  // cues that scrolling sets off (never on touch, never while a link carries the page past them)
  const scrollCue = (n, el) => { if (!touch && !travel) return playAt(n, el); };
  // a map logo landing: only while the visitor is still at the map
  function logo(el) {
    const m = window.__scrollFeel && window.__scrollFeel.collect().find(s => s.id === 'hero-map');
    if (!m || scrollY < m.y + innerHeight * 0.25) scrollCue('arrival', el);
  }
  // the case-study text glitching out, then in (seconds until it comes in; 0 = no glitch, one sound). A new switch cuts off the last one.
  let sw = [];
  function caseSwitch(inAt, linked) {
    if (!live() || (travel && !linked) || (touch && !linked)) return;
    const t = ctx.currentTime; sw.forEach(v => { try { v.g.gain.setTargetAtTime(0, t, 0.01); v.s.stop(t + 0.06); } catch (e) {} }); sw = [];
    if (!buf.navSwitch) { loadOne('navSwitch'); return; }
    note('navSwitch'); sw.push(voice('navSwitch', 0.85, 0.94, 0, 0)); if (inAt) sw.push(voice('navSwitch', 1, 1.08, 0, t + inAt));
  }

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
    if (b.matches('[data-nv="item"], [data-snd-toggle], [data-nv="cmp"], #ce-enter')) return;   // these have their own sound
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
  // Files wait until the page is up and quiet: the few the computer needs first, the rest once its landing animation is over.
  if (on && !preview) {
    // (with a timeout: a page this animated may never be idle)
    const idle = ms => setTimeout(() => on && (window.requestIdleCallback || (f => f()))(() => load(), { timeout: 1500 }), ms), up = () => idle(atComputer() ? 1500 : 4000);
    if (document.readyState === 'complete') up(); else addEventListener('load', up, { once: true });
    addEventListener('computer:release', () => idle(2500));
  }

  window.SiteSound = { play, playAt, scrollCue, logo, caseSwitch, set, toggle: () => set(!on), get on() { return on; }, MIX };
})();
