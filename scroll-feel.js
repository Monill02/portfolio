/* Scroll feel — the one place that moves the page.

   THE RULE: one swipe never passes a stop, and the next swipe always leaves it.

   A "swipe" is one trackpad gesture with all of its momentum, one burst of the mouse wheel, or one key press. A swipe that
   reaches a stop ends there: what is left of its momentum is dropped. The next swipe moves on at once, even if the page is
   still gliding in. If you simply keep scrolling without a pause, the page rests on the stop for a moment (settleMs) and
   then carries on. Between stops the page follows the wheel. The settings, all in DEFAULTS:
     speed      share of the wheel's movement the page makes
     smoothMs   how softly the page follows (0 = stiff)
     settleMs   how long continuous scrolling rests on a stop
     notchPx, tickVol   the sound of the dial: px of page per tick, loudness (played by sound.js)

   POSITIONS: components list them in window.__detents[group] = () => [{ id, label, y, link? }, ...] (y: number or a function
   returning one). Every position is a sticky stop, and also the landing point for links: nav labels and the case-study
   squares call __scrollFeel.goTo(id), so a link and a swipe always arrive at the same place. link: true = landing point only.

   Touch scrolling stays native (stops don't apply; links still use goTo).
   TUNING: ?tune=1 opens the scroll workbench (scroll-tune.js, loaded only then); ?tune=0 leaves it. */
(() => {
  const DEFAULTS = {
    enabled: true,    // false: native scrolling, to compare against
    stops: true,      // false: no stops
    speed: 0.7, smoothMs: 230, settleMs: 160,
    notchPx: 120, tickVol: 1,          // the dial (sound.js): px of page per tick; how loud the ticks are
  };
  const FIXED = {
    line: 40, arrow: 90, page: 0.85,    // px per wheel line (mice that report lines) / arrow key; share of the screen per page key
    pauseMs: 200,                       // no input for this long: the next input is a new swipe
    near: 0.06,                         // a swipe that would end this close (x screen) short of a stop goes to the stop
    goMs: [650, 1500],                  // link travel time, grows with the distance
  };
  const CFG = window.SCROLL_FEEL = Object.assign({}, DEFAULTS);
  const OV = { stops: {} };             // workbench overrides per stop: { [id]: { on, offset } }
  const hooks = [];
  const emit = (type, data) => { for (const h of hooks) { try { h(type, data); } catch (e) {} } };
  const rm = matchMedia('(prefers-reduced-motion: reduce)').matches, html = document.documentElement;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const maxY = () => Math.max(0, html.scrollHeight - innerHeight), locked = () => html.classList.contains('ce-on');

  // cur: where the page is; target: where it is heading; at: the stop it is on or heading to; trip: a link's travel
  let cur = scrollY, target = scrollY, raf = 0, last = 0, frame = 16, at = null, trip = null, tune = false;

  /* ---- positions ---- */
  function collect(stopsOnly) {
    const D = window.__detents || {}, out = [];
    for (const g in D) {
      let v; try { v = D[g]() || []; } catch (e) { continue; }
      for (const o of v) {
        if (!o || !o.id || (stopsOnly && o.link)) continue;
        const baseY = typeof o.y === 'function' ? o.y() : o.y, ov = OV.stops[o.id] || {};
        if (!Number.isFinite(baseY)) continue;
        out.push({ id: o.id, group: g, label: o.label || o.id, link: !!o.link, on: !o.link && ov.on !== false, baseY, y: clamp(baseY + (ov.offset || 0), 0, maxY()) });
      }
    }
    return out.sort((a, b) => a.y - b.y);
  }
  // the first stop a move from a to b meets. The stop the page is on doesn't count, nor one right beside it (on narrow
  // windows two can fall almost together): a swipe must never be spent on a few pixels.
  function nextStop(a, b) {
    if (!CFG.stops) return null;
    const dir = Math.sign(b - a), on = d => Math.abs(d.y - a) < 0.6 || (at && Math.abs(at.y - a) < 8 && Math.abs(d.y - at.y) < FIXED.near * innerHeight);
    const hit = collect(true).filter(d => d.on && !on(d) && (dir > 0 ? d.y > a && d.y <= b : d.y < a && d.y >= b));
    return hit.length ? (dir > 0 ? hit[0] : hit[hit.length - 1]) : null;
  }

  /* ---- telling swipes apart ---- */
  // Momentum keeps sending input long after the fingers have left, so "is this a new swipe?" can't be answered by silence
  // alone. The input's strength (px over the last 100 ms, which evens out jittery event timing) shows it: momentum only ever
  // fades; a rise after a fade is a new swipe; an even strength is somebody still scrolling. (A rise also has to show in the
  // size of the single steps: mouse-wheel notches are all the same size, however unevenly they arrive.)
  const input = { ev: [], dir: 0, t: -1e9, peak: 0, low: Infinity, size: 0 };
  function strength(t, from, to) { let s = 0, n = 0; for (const e of input.ev) if (e.t > t - to && e.t <= t - from) { s += e.d; n++; } return { sum: s, size: n ? s / n : 0 }; }
  function read(dy, t, press) {        // -> 'new' | 'steady' | 'fading'
    const dir = Math.sign(dy), pause = Math.max(FIXED.pauseMs, frame * 2.5);   // (a slow frame delays input; that is no pause)
    const fresh = press || dir !== input.dir || t - input.t > pause;
    if (fresh) { input.ev = []; input.peak = 0; input.low = Infinity; }
    input.dir = dir; input.t = t; input.ev.push({ t, d: Math.abs(dy) });
    while (input.ev[0].t < t - 400) input.ev.shift();
    if (fresh) return 'new';
    const now = strength(t, 0, 100);
    input.peak = Math.max(input.peak, now.sum);
    if (now.sum < input.peak * 0.7 && now.sum < input.low) { input.low = now.sum; input.size = now.size; }
    if (now.sum > input.low * 1.5 + 40 && now.size > input.size * 1.4) { input.peak = now.sum; input.low = Infinity; return 'new'; }
    return now.sum > 40 && strength(t, 0, 200).sum >= strength(t, 200, 400).sum * 0.95 ? 'steady' : 'fading';
  }

  /* ---- moving ---- */
  let linked = false, ended = false, restAt = 0;       // ended: this swipe has reached its stop; restAt: when the page came to rest there
  function push(dy, t, press) {
    const kind = read(dy, t, press), now = performance.now();
    if (kind === 'new') ended = false;
    else if (ended && kind === 'steady' && restAt && now - restAt >= CFG.settleMs) ended = false;
    if (ended) return;
    if (trip) { trip = null; target = cur; emit('cancel', {}); }
    if (at) emit('leave', { id: at.id, y: at.y });
    const dir = Math.sign(dy), end = maxY();
    let to = clamp(target + dy, 0, end);
    const stop = nextStop(target, clamp(to + dir * FIXED.near * innerHeight, 0, end));
    if (stop) { to = stop.y; at = stop; ended = true; linked = false; restAt = 0; emit('stop', { id: stop.id, y: stop.y }); }
    else if (at && Math.abs(to - at.y) >= 8) at = null;
    target = to;
    if (!raf) { last = now; raf = requestAnimationFrame(tick); }
  }
  const ease = t => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const progress = now => (trip ? ease(clamp((now - trip.t0) / trip.ms, 0, 1)) : 1);
  function tick(now) {
    raf = 0;
    const dt = clamp(now - last, 0, 200); last = now; frame = dt || frame;
    if (trip) {
      const e = progress(now); cur = trip.from + (target - trip.from) * e;
      if (e >= 1) { cur = target; trip = null; emit('arrive', {}); }
    } else cur += (target - cur) * (rm || CFG.smoothMs <= 0 ? 1 : 1 - Math.exp(-dt / CFG.smoothMs));
    if (Math.abs(target - cur) < 0.5) cur = target;
    // the last few pixels of a glide are too slow to see: that already counts as resting
    if (ended && !restAt && Math.abs(target - cur) < innerHeight * 0.03) { restAt = now; if (!linked && at) emit('rest', { id: at.id, y: at.y }); }
    window.scrollTo({ top: cur, behavior: 'instant' });
    if (cur !== target) raf = requestAnimationFrame(tick);
  }
  // go to a position by id (or to a scrollY): every link on the page uses this one motion
  function goTo(where) {
    const p = typeof where === 'number' ? { y: where } : collect().find(d => d.id === where);
    if (!p) return false;
    cancelAnimationFrame(raf);
    cur = scrollY; target = clamp(p.y, 0, maxY()); at = p.id ? p : null;
    ended = linked = true; restAt = 0;  // momentum left over from before the click must not stop the trip
    const d = Math.abs(target - cur), [a, b] = FIXED.goMs;
    last = performance.now(); trip = rm || d < 1 ? null : { from: cur, t0: last, ms: clamp(a + 320 * Math.log2(1 + d / innerHeight), a, b) };
    if (trip) { emit('go', { y: target }); raf = requestAnimationFrame(tick); } else { raf = 0; cur = target; window.scrollTo({ top: target, behavior: 'instant' }); }
    return true;
  }
  function drop() { cancelAnimationFrame(raf); raf = 0; cur = target = scrollY; at = null; ended = false; if (trip) { trip = null; emit('cancel', {}); } }

  /* ---- input ---- */
  function innerScroller(el, dy) {
    for (; el && el.nodeType === 1 && el !== document.body && el !== html; el = el.parentElement) {
      const oy = getComputedStyle(el).overflowY;
      if ((oy === 'auto' || oy === 'scroll') && el.scrollHeight > el.clientHeight + 1 && (dy > 0 ? el.scrollTop + el.clientHeight < el.scrollHeight - 1 : el.scrollTop > 0)) return true;
    }
    return false;
  }
  addEventListener('wheel', e => {
    if (e.ctrlKey || e.defaultPrevented || locked() || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
    if (!CFG.enabled) { if (trip) drop(); return; }
    const dy = e.deltaY * (e.deltaMode === 1 ? FIXED.line : e.deltaMode === 2 ? innerHeight : 1);
    if (!dy || innerScroller(e.target, dy)) return;
    e.preventDefault();
    push(dy * CFG.speed, e.timeStamp);
  }, { passive: false });
  addEventListener('keydown', e => {
    if (e.defaultPrevented || locked() || e.altKey || e.ctrlKey || e.metaKey) return;
    const tg = e.target || {}, tag = tg.tagName || '', k = e.key;
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(tag) || tg.isContentEditable || (k === ' ' && /^(BUTTON|A)$/.test(tag))) return;
    const pg = innerHeight * FIXED.page;
    const dy = k === 'ArrowDown' ? FIXED.arrow : k === 'ArrowUp' ? -FIXED.arrow : k === 'PageDown' || (k === ' ' && !e.shiftKey) ? pg : k === 'PageUp' || (k === ' ' && e.shiftKey) ? -pg : 0;
    if (!dy) { if (trip && (k === 'Home' || k === 'End')) drop(); return; }
    if (!CFG.enabled) { if (trip) drop(); return; }
    e.preventDefault();
    push(dy, e.timeStamp, !e.repeat);
  });
  addEventListener('touchstart', () => { if (raf) drop(); }, { passive: true });
  // moved by something else (scrollbar, Home / End, browser find, touch): follow it
  addEventListener('scroll', () => { if (Math.abs(scrollY - cur) > (raf ? 60 : 2)) drop(); }, { passive: true });

  /* ---- workbench API ---- */
  // a (partial) config: { cfg: {...}, stops: { id: { on, offset } } }. Unknown or mistyped keys (older configs) are ignored.
  function apply(conf) {
    if (!conf || typeof conf !== 'object') return;
    const c = conf.cfg || {};
    for (const k in DEFAULTS) if (typeof c[k] === typeof DEFAULTS[k] && (typeof c[k] !== 'number' || Number.isFinite(c[k]))) CFG[k] = c[k];
    if (conf.stops && typeof conf.stops === 'object') {
      OV.stops = {};
      for (const id in conf.stops) {
        const s = conf.stops[id] || {}, o = {};
        if (s.on === false) o.on = false;
        if (Number.isFinite(s.offset) && s.offset !== 0) o.offset = s.offset;
        if (Object.keys(o).length) OV.stops[id] = o;
      }
    }
  }
  function reset() { Object.assign(CFG, DEFAULTS); OV.stops = {}; }
  window.__scrollFeel = {
    DEFAULTS, FIXED, cfg: CFG, overrides: OV, apply, reset, collect: () => collect(), goTo, progress,
    on: fn => { hooks.push(fn); return () => { const i = hooks.indexOf(fn); if (i >= 0) hooks.splice(i, 1); }; },
    state: () => ({ y: scrollY, cur, target, moving: !!raf, going: !!trip, maxY: maxY(), at: at ? at.id : null, ended }),
    get tuning() { return tune; },
  };

  /* ---- tuning mode (?tune=1): remembered for the session, ?tune=0 leaves it ---- */
  try {
    const q = new URLSearchParams(location.search);
    if (q.has('tune')) { if (q.get('tune') === '0') sessionStorage.removeItem('scroll-tune-on'); else sessionStorage.setItem('scroll-tune-on', '1'); }
    tune = sessionStorage.getItem('scroll-tune-on') === '1';
    if (tune) {
      const raw = q.get('scroll') || localStorage.getItem('scroll-tune-2');   // (-2: settings saved by the first workbench don't fit this engine)
      if (raw) apply(JSON.parse(raw));
      const load = () => { const s = document.createElement('script'); s.src = 'scroll-tune.js'; document.head.appendChild(s); };
      if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', load); else load();
    }
  } catch (e) {}
})();
