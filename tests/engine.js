// Runs scroll-feel.js on its own, without a browser: a fake page, a fake clock and invented input. Every run is exact and
// takes milliseconds, so the scrolling rule can be checked against hundreds of different swipes.
const fs = require('fs'), path = require('path'), vm = require('vm');
const SRC = fs.readFileSync(path.join(__dirname, '..', 'scroll-feel.js'), 'utf8');
const STOPS = [981, 2502, 5463, 6156, 6831, 7425, 8376, 8667];   // the real page at 1440 x 900

function make({ y0 = 0, fps = 60, cfg = {}, stops = STOPS } = {}) {
  let now = 0, y = y0, dirty = false, rafs = [], pend = [], n = 0;
  const L = {}, log = [];
  const html = { classList: { contains: () => false }, scrollHeight: 9953 };
  const W = {
    console, Math, Number, Object, JSON, URLSearchParams, location: { search: '' }, innerHeight: 900,
    sessionStorage: { getItem: () => null }, localStorage: { getItem: () => null }, matchMedia: () => ({ matches: false }),
    document: { documentElement: html, body: {} }, performance: { now: () => now }, getComputedStyle: () => ({ overflowY: 'visible' }),
    requestAnimationFrame: f => { rafs.push([++n, f]); return n; }, cancelAnimationFrame: id => { rafs = rafs.filter(r => r[0] !== id); },
    addEventListener: (t, f) => { (L[t] = L[t] || []).push(f); },
    scrollTo: o => { const v = Math.round(o.top * 2) / 2; if (v !== y) { y = v; dirty = true; } },     // browsers round to half pixels
  };
  W.window = W; Object.defineProperty(W, 'scrollY', { get: () => y });
  W.__detents = { page: () => stops.map((s, i) => ({ id: 's' + i, label: 's' + i, y: s })) };
  vm.runInNewContext(SRC, W); Object.assign(W.SCROLL_FEEL, cfg);
  W.__scrollFeel.on((type, d) => log.push({ t: now, type, id: d.id }));
  const S = {
    get y() { return y; }, get now() { return now; }, log, W, api: W.__scrollFeel,
    // input: [{ t, d }] with t in ms from now
    send(list, extra = 0) {
      const t0 = now; pend = list.map(e => ({ t: t0 + e.t, d: e.d })); const end = t0 + (list.length ? list[list.length - 1].t : 0) + extra;
      const trace = []; while (now < end) { S.frame(); trace.push({ t: now, y }); } return trace;
    },
    frame() {
      now += 1000 / fps;
      while (pend.length && pend[0].t <= now) { const e = pend.shift(); L.wheel.forEach(f => f({ deltaY: e.d, deltaX: 0, deltaMode: 0, target: null, timeStamp: e.t, preventDefault() {} })); }
      if (dirty) { dirty = false; (L.scroll || []).forEach(f => f()); }
      const r = rafs; rafs = []; r.forEach(x => x[1](now));
    },
    rest(ms = 4000) { S.send([], 0); const end = now + ms; while (now < end) S.frame(); return y; },
    key(key, repeat = false) { L.keydown.forEach(f => f({ key, repeat, target: {}, timeStamp: now, preventDefault() {} })); },
  };
  return S;
}
// repeatable randomness
const rng = seed => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
// a trackpad swipe: the fingers speed up, then momentum fades. Event timing jitters and some events arrive merged in pairs.
function swipe({ peak = 60, push = 90, hold = 0, fade = 325, rand = Math.random, every = 16, from = 0 } = {}) {
  const out = []; let owed = 0;
  for (let t = 0; ; t += every) {
    const v = t < push ? peak * (t + every) / push : t < push + hold ? peak : peak * Math.exp(-(t - push - hold) / fade);
    if (t > push && v < 0.8) break;
    owed += Math.max(1, Math.round(v * (0.88 + rand() * 0.24)));
    if (rand() < 0.08) continue;
    out.push({ t: from + t + rand() * 5, d: owed }); owed = 0;
  }
  return out;
}
// a mouse wheel turned without a break: equal notches, unevenly spaced
function notches({ n = 30, gap = 60, size = 100, rand = Math.random, from = 0 } = {}) { let t = from; return Array.from({ length: n }, () => { t += gap * (0.6 + rand() * 0.8); return { t, d: size }; }); }
module.exports = { make, swipe, notches, rng, STOPS };
