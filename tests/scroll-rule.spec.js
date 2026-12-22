// The scrolling rule, checked on scroll-feel.js by itself (see engine.js: no browser, fake clock, invented swipes):
// one swipe never passes a stop, and the next swipe always leaves it.
const { test, expect } = require('@playwright/test');
const { make, swipe, notches, rng, STOPS } = require('./engine');

const RUNS = 120, SPEEDS = [120, 60, 25, 8];      // frames per second: a fast screen, a normal one, a struggling one, a crawling one
const someSwipe = r => ({ peak: 60 + r() * 140, push: 50 + r() * 150, hold: r() * 150, fade: 250 + r() * 200, every: r() < 0.5 ? 8 : 16, rand: r });
const up = list => list.map(e => ({ t: e.t, d: -e.d }));

for (const fps of SPEEDS) test(`one swipe never passes a stop, however hard (${fps} fps)`, () => {
  for (let n = 1; n <= RUNS; n++) {
    const r = rng(n * 7919), i = Math.floor(r() * (STOPS.length - 1)), o = someSwipe(r);
    const down = make({ y0: STOPS[i], fps }); down.send(swipe(o), 1500);
    expect(down.y, `swipe ${n} down from ${STOPS[i]}`).toBeLessThanOrEqual(STOPS[i + 1]);
    expect(down.y, `swipe ${n} moved the page`).toBeGreaterThan(STOPS[i] + 50);
    const back = make({ y0: STOPS[i + 1], fps }); back.send(up(swipe(o)), 1500);
    expect(back.y, `swipe ${n} up from ${STOPS[i + 1]}`).toBeGreaterThanOrEqual(STOPS[i]);
    expect(back.y).toBeLessThan(STOPS[i + 1] - 50);
  }
});

for (const gap of [350, 500, 800, 1500]) test(`the next swipe always leaves the stop, momentum or not (a swipe every ${gap} ms)`, () => {
  let missed = 0;
  for (let n = 1; n <= RUNS; n++) {
    const r = rng(n * 104729), o = { ...someSwipe(r), hold: 0, push: 80 + r() * 40, peak: 110 + r() * 90 };
    let ev = [];
    for (let k = 0; k < 3; k++) ev = ev.filter(e => e.t < k * gap - 20).concat(swipe({ ...o, from: k * gap }));   // fingers touching down end the momentum
    const S = make({ y0: 5463 }); S.send(ev, 2500);
    if (Math.abs(S.y - 7425) > 1) missed++;            // case 1 -> case 2 -> case 3 -> end: three swipes, three stops
  }
  expect(missed, `of ${RUNS} runs of three swipes, how many did not make exactly three stops`).toBeLessThanOrEqual(RUNS * 0.02);
});

test('scrolling on without a pause is never ignored for long, and never skips a stop', () => {
  for (const gap of [30, 50, 80, 120]) for (let n = 1; n <= 40; n++) {
    const S = make({ y0: 5463 }), trace = S.send(notches({ n: Math.ceil(5000 / gap), gap, rand: rng(n * 31) }));
    let still = 0, worst = 0, last = 5463;
    for (const p of trace) { still = p.y - last < 1 ? still + 1000 / 60 : 0; last = p.y; if (p.y < 8950) worst = Math.max(worst, still); }
    expect(worst, `longest standstill with a notch every ~${gap} ms`).toBeLessThan(400);
    const passed = STOPS.filter(y => y > 5463 && y <= S.y).length;
    expect(S.log.filter(e => e.type === 'stop').length, 'every stop passed was a stop made').toBeGreaterThanOrEqual(passed);
  }
});

test('settle: a longer value rests longer on a stop', () => {
  const time = settleMs => { const S = make({ y0: 5463, cfg: { settleMs } }); const tr = S.send(notches({ n: 200, gap: 40, rand: () => 0.5 })); return tr.find(p => p.y > 6156 + 60).t; };
  expect(time(800) - time(100)).toBeGreaterThan(450);
});

test('a swipe that would fall just short of a stop goes to it', () => {
  const S = make({ y0: 5463 }); S.send([{ t: 1, d: (6156 - 5463 - 40) / 0.7 }], 3000);
  expect(S.y).toBe(6156);
});

test('two stops almost on top of each other count as one', () => {
  const S = make({ y0: 1000, stops: [1000, 1020, 2000] }); S.send(swipe({ peak: 150, push: 120, hold: 120, rand: rng(6) }), 2000);
  expect(S.y).toBe(2000);
});

test('turning round leaves a stop at once', () => {
  const S = make({ y0: 5463 }); S.send(swipe({ peak: 150, rand: rng(1) }), 0); const a = S.y;
  S.send([{ t: 1, d: -100 }, { t: 60, d: -100 }], 600);
  expect(a).toBeLessThanOrEqual(6156); expect(S.y).toBeLessThan(6156 - 60);
});

test('each key press is a swipe of its own; holding the key keeps going', () => {
  const S = make({ y0: 5463 });
  S.key('PageDown'); S.rest(); expect(S.y).toBe(6156);
  S.key('PageDown'); S.key('PageDown'); S.rest(); expect(S.y).toBe(7425);        // two quick presses: two stops
  const H = make({ y0: 5463 }); H.key('ArrowDown'); for (let i = 0; i < 150; i++) { H.send([], 0); H.rest(33); H.key('ArrowDown', true); }
  expect(H.y).toBeGreaterThan(7425);
});

test('a link lands exactly on its stop; leftover momentum does not stop it, a new swipe does', () => {
  const S = make({ y0: 0 }); S.send(swipe({ peak: 120, rand: rng(3) }).filter(e => e.t < 200));
  S.api.goTo('s2'); S.send(swipe({ peak: 40, push: 1, rand: rng(4) }), 2500);
  expect(S.y).toBe(STOPS[2]);
  S.api.goTo('s0'); S.rest(500); S.send([{ t: 1, d: 100 }], 2500);
  expect(S.log.some(e => e.type === 'cancel')).toBe(true); expect(S.y).toBeGreaterThan(STOPS[0]);
});

test('without stops, or with them switched off one by one, the page runs through', () => {
  const run = f => { const S = make({ y0: 5463 }); f(S.api); S.send(swipe({ peak: 180, push: 150, hold: 150, rand: rng(5) }), 2000); return S.y; };
  expect(run(() => {})).toBe(6156);
  expect(run(a => a.apply({ cfg: { stops: false } }))).toBeGreaterThan(6500);
  expect(run(a => a.apply({ stops: { s3: { on: false } } }))).toBe(6831);
  expect(run(a => a.apply({ stops: { s3: { offset: 50 } } }))).toBe(6206);
});
