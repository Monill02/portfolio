/* Scroll feel — damped wheel/keyboard scrolling with sticky stops.
   Input moves the page at a reduced rate and can only run a short way ahead of the page, so a hard flick can't jump a
   section. Components register stop points via window.__detents[group] = () => [stop, ...] where a stop is either a
   scrollY number or { id, label, y, strength?, candidate? }. The page settles on a stop and only moves on after a short
   hold plus fresh input in the same direction. Touch scrolling stays native.

   TUNING: open the page with ?tune=1 for the scroll workbench (scroll-tune.js, loaded only then): live sliders for every
   parameter below, a switch/offset/strength for every stop, a map of the page with the stops on it, and a live readout.
   Values are remembered in that browser while tuning (?tune=0 leaves tuning mode); everyone else gets DEFAULTS.
   When you are happy, "Copy config" gives the JSON to paste back into DEFAULTS / the stops.
     stops: a "hard" stop uses holdMs / press as they are; a "soft" stop scales them by softHold / softPress.
     candidate stops (a section's nav landing point) exist only in tuning mode, switched off until you turn them on. */
(() => {
  const DEFAULTS = {
    enabled: true,    // false: native scrolling (no damping, no stops): for comparing against
    stops: true,      // false: damping only, no sticky stops
    speed: 0.7,       // share of the raw wheel delta applied
    maxLead: 0.32,    // wheel target may run at most this share of the viewport ahead of the page
    keyLead: 0.9,     // same cap for keyboard steps
    smoothMs: 230,    // easing time constant
    holdMs: 270,      // minimum stay on a stop
    press: 0.15,      // fresh input (share of viewport) needed after holdMs to leave a stop
    softHold: 0.15,   // a "soft" stop: holdMs x this   (every stop is soft today: see the strength on each stop)
    softPress: 0.2,   //                press  x this
    line: 40, arrow: 90,
  };
  const CFG = window.SCROLL_FEEL = Object.assign({}, DEFAULTS);
  const OV = { stops: {} };          // per-stop overrides from the workbench: { [id]: { on, strength, offset } }
  const hooks = [];
  const emit = (type, data) => { for (const h of hooks) { try { h(type, data); } catch (e) {} } };
  const rm = matchMedia('(prefers-reduced-motion: reduce)').matches, html = document.documentElement;
  let cur = scrollY, target = scrollY, raf = 0, last = 0, hold = null, left = null, tune = false;   // left: the stop just released / escaped, so it isn't caught again while still sitting on it

  /* ---- stops ---- */
  function collect() {
    const D = window.__detents || {}, out = [];
    for (const g in D) {
      let v; try { v = D[g]() || []; } catch (e) { continue; }
      v.forEach((s, i) => {
        const o = typeof s === 'number' ? { y: s } : s;
        if (!o || !Number.isFinite(o.y)) return;
        const id = o.id || g + '-' + (i + 1), ov = OV.stops[id] || {}, candidate = !!o.candidate;
        out.push({ id, group: g, label: o.label || id, baseY: o.y, y: o.y + (Number.isFinite(ov.offset) ? ov.offset : 0),
          candidate, on: ov.on !== undefined ? !!ov.on : !candidate, baseStrength: o.strength || 'hard', strength: ov.strength || o.strength || 'hard' });
      });
    }
    return out.sort((a, b) => a.y - b.y);
  }
  const active = () => (CFG.stops === false ? [] : collect().filter(s => s.on && Number.isFinite(s.y)));
  const holdOf = s => (s && s.strength === 'soft' ? CFG.softHold : 1), pressOf = s => (s && s.strength === 'soft' ? CFG.softPress : 1);

  const maxY = () => Math.max(0, html.scrollHeight - innerHeight);
  const locked = () => html.classList.contains('ce-on');
  function innerScroller(el, dy) {
    for (; el && el.nodeType === 1 && el !== document.body && el !== html; el = el.parentElement) {
      const oy = getComputedStyle(el).overflowY;
      if ((oy === 'auto' || oy === 'scroll') && el.scrollHeight > el.clientHeight + 1 && (dy > 0 ? el.scrollTop + el.clientHeight < el.scrollHeight - 1 : el.scrollTop > 0)) return el;
    }
    return null;
  }
  function sync() { if (!raf) { cur = target = scrollY; } }
  function push(dy, lead, now) {
    const vh = innerHeight, dir = Math.sign(dy);
    if (hold) {
      if (dir !== hold.dir) { emit('cancel', { id: hold.id, y: hold.y }); left = { id: hold.id, y: hold.y }; hold = null; }
      else {
        if (now >= hold.at + CFG.holdMs * hold.hm) hold.p += Math.abs(dy);
        if (hold.p < CFG.press * vh * hold.pm) return;
        emit('release', { id: hold.id, y: hold.y }); left = { id: hold.id, y: hold.y }; hold = null;
      }
    }
    const L = lead * vh;
    let t = Math.max(cur - L, Math.min(cur + L, target + dy));
    t = Math.max(0, Math.min(maxY(), t));
    let best = null;
    for (const d of active()) {
      // A stop is skipped only if the page is already sitting on it: within half a pixel (scrollY is rounded), or within 2 px
      // of the one just released. (A flat 1 px guard used to let a stop slip by whenever the page happened to be 1 px short
      // of it as the next wheel event arrived.)
      const tol = left && d.id === left.id && Math.abs(cur - left.y) < 2 ? 2 : 0.51;
      const crosses = dir > 0 ? d.y > cur + tol && d.y <= t : d.y < cur - tol && d.y >= t;
      if (crosses && (best === null || Math.abs(d.y - cur) < Math.abs(best.y - cur))) best = d;
    }
    if (best !== null) { t = best.y; hold = { dir, at: now, hm: holdOf(best), pm: pressOf(best), p: 0, id: best.id, y: best.y }; emit('hold', { id: best.id, y: best.y }); }
    target = t; kick();
  }
  function kick() { if (!raf) { last = performance.now(); raf = requestAnimationFrame(tick); } }
  function tick(now) {
    raf = 0;
    const dt = Math.min(64, now - last); last = now;
    cur += (target - cur) * (rm || CFG.smoothMs <= 0 ? 1 : 1 - Math.exp(-dt / CFG.smoothMs));
    if (Math.abs(target - cur) < 0.5) cur = target;
    window.scrollTo({ top: cur, behavior: 'instant' });
    if (cur !== target) raf = requestAnimationFrame(tick);
  }
  addEventListener('wheel', e => {
    if (!CFG.enabled || e.ctrlKey || e.defaultPrevented || locked() || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
    const dy = e.deltaY * (e.deltaMode === 1 ? CFG.line : e.deltaMode === 2 ? innerHeight : 1);
    if (!dy || innerScroller(e.target, dy)) return;
    e.preventDefault(); sync();
    push(dy * CFG.speed, CFG.maxLead, performance.now());
  }, { passive: false });
  addEventListener('keydown', e => {
    if (!CFG.enabled || e.defaultPrevented || locked() || e.altKey || e.ctrlKey || e.metaKey) return;
    const tg = e.target || {};
    if (/INPUT|TEXTAREA|SELECT|BUTTON|A/.test(tg.tagName || '') && e.key === ' ' || /INPUT|TEXTAREA|SELECT/.test(tg.tagName || '') || tg.isContentEditable) return;
    const vh = innerHeight, k = e.key;
    const dy = k === 'ArrowDown' ? CFG.arrow : k === 'ArrowUp' ? -CFG.arrow : k === 'PageDown' || (k === ' ' && !e.shiftKey) ? vh * 0.85 : k === 'PageUp' || (k === ' ' && e.shiftKey) ? -vh * 0.85 : 0;
    if (!dy) return;
    e.preventDefault(); sync();
    push(dy, CFG.keyLead, performance.now());
  });
  // anchor jumps, scrollbar drags, touch: follow them
  addEventListener('scroll', () => {
    if (Math.abs(scrollY - cur) > (raf ? 60 : 2)) { cancelAnimationFrame(raf); raf = 0; cur = target = scrollY; hold = null; left = null; }
  }, { passive: true });

  /* ---- workbench API ---- */
  // apply a (partial) config: { cfg: {...}, stops: { id: { on, strength, offset } } }. Unknown or mistyped keys are ignored.
  function apply(conf) {
    if (!conf || typeof conf !== 'object') return;
    const c = conf.cfg || {};
    for (const k in DEFAULTS) if (k in c && typeof c[k] === typeof DEFAULTS[k] && (typeof c[k] !== 'number' || Number.isFinite(c[k]))) CFG[k] = c[k];
    if (conf.stops && typeof conf.stops === 'object') {
      OV.stops = {};
      for (const id in conf.stops) {
        const s = conf.stops[id] || {}, o = {};
        if (typeof s.on === 'boolean') o.on = s.on;
        if (s.strength === 'hard' || s.strength === 'soft') o.strength = s.strength;
        if (Number.isFinite(s.offset) && s.offset !== 0) o.offset = s.offset;
        if (Object.keys(o).length) OV.stops[id] = o;
      }
    }
    hold = null; left = null;
  }
  function reset() { Object.assign(CFG, DEFAULTS); OV.stops = {}; hold = null; left = null; }
  window.__scrollFeel = {
    DEFAULTS, cfg: CFG, overrides: OV, apply, reset, collect,
    on: fn => { hooks.push(fn); return () => { const i = hooks.indexOf(fn); if (i >= 0) hooks.splice(i, 1); }; },
    state: () => ({ y: scrollY, cur, target, moving: !!raf, maxY: maxY(), hold: hold ? { id: hold.id, y: hold.y, dir: hold.dir, p: hold.p, need: CFG.press * innerHeight * hold.pm, waitMs: Math.max(0, hold.at + CFG.holdMs * hold.hm - performance.now()) } : null }),
    get tuning() { return tune; },
  };

  /* ---- tuning mode (?tune=1): remembered for the session, ?tune=0 leaves it ---- */
  try {
    const q = new URLSearchParams(location.search);
    if (q.has('tune')) { if (q.get('tune') === '0') sessionStorage.removeItem('scroll-tune-on'); else sessionStorage.setItem('scroll-tune-on', '1'); }
    tune = sessionStorage.getItem('scroll-tune-on') === '1';
    if (tune) {
      const raw = q.get('scroll') || localStorage.getItem('scroll-tune');
      if (raw) apply(JSON.parse(raw));
      const load = () => { const s = document.createElement('script'); s.src = 'scroll-tune.js'; document.head.appendChild(s); };
      if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', load); else load();
    }
  } catch (e) {}
})();
