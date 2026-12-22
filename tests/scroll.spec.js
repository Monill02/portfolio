// Scroll feel: the stop registry, the workbench (?tune=1) and the stop behaviour itself.
// The behaviour tests run with reduced motion so the page follows the scroll target immediately (no smoothing): the maths
// of holds, presses and releases is then exact. Wheel input is dispatched in-page, one event per frame.
const { test, expect, ready } = require('./fixtures');

const BUILT_IN = ['hero-cards', 'hero-map', 'hero-case', 'case-2', 'case-3', 'cases-end', 'articles-block'];
const CANDIDATES = ['nav-map', 'nav-work', 'nav-articles', 'nav-testimonials'];

async function boot(page, qs = '') {
  await page.goto('/?fx=off' + qs);
  await ready(page);
  await page.waitForTimeout(800);
  await page.evaluate(() => {
    // n wheel events of dy raw px, one per frame (what a wheel or trackpad delivers); returns scrollY
    window.__w = async (n, dy = 100) => { for (let i = 0; i < n; i++) { document.body.dispatchEvent(new WheelEvent('wheel', { deltaY: dy, cancelable: true, bubbles: true })); await new Promise(r => requestAnimationFrame(r)); } await new Promise(r => requestAnimationFrame(r)); return scrollY; };
    window.__stops = () => __scrollFeel.collect().filter(s => s.on).map(s => ({ id: s.id, y: Math.round(s.y) }));
  });
}
const ids = page => page.evaluate(() => __scrollFeel.collect().map(s => s.id));

test.describe('stop registry', () => {
  test('every stop has an id, a label and a position; the built-in set is intact', async ({ page }) => {
    await boot(page);
    const list = await page.evaluate(() => __scrollFeel.collect());
    expect(list.map(s => s.id)).toEqual(BUILT_IN);
    for (const s of list) { expect(s.label, s.id).toBeTruthy(); expect(Number.isFinite(s.y), s.id).toBe(true); expect(s.on, `${s.id} on by default`).toBe(true); expect(s.strength, `${s.id} strength`).toBe('soft'); }
    const ys = list.map(s => Math.round(s.y));
    [981, 2502, 5463, 6156, 6831, 7425, 8376].forEach((want, i) => expect(Math.abs(ys[i] - want), `${list[i].id} at ${ys[i]}, expected ~${want}`).toBeLessThanOrEqual(4));
  });
  test('candidate stops exist only in tuning mode', async ({ page }) => {
    await boot(page);
    expect(await ids(page)).not.toContain('nav-work');
    await boot(page, '&tune=1');
    expect(await ids(page)).toEqual(expect.arrayContaining([...BUILT_IN, ...CANDIDATES]));
    const cands = await page.evaluate(() => __scrollFeel.collect().filter(s => s.candidate));
    expect(cands.every(s => s.on === false), 'candidates start switched off').toBe(true);
  });
});

test.describe('shipped feel', () => {
  test('the tuned config is what visitors get', async ({ page }) => {
    await page.goto('/?fx=off&tune=0');
    await boot(page);
    const got = await page.evaluate(() => ({ cfg: { ...SCROLL_FEEL }, strengths: Object.fromEntries(__scrollFeel.collect().map(s => [s.id, s.strength])), on: __scrollFeel.collect().filter(s => s.on).length }));
    expect(got.cfg).toEqual({ enabled: true, stops: true, speed: 0.7, maxLead: 0.32, keyLead: 0.9, smoothMs: 230, holdMs: 270, press: 0.15, softHold: 0.15, softPress: 0.2, line: 40, arrow: 90 });
    expect(Object.values(got.strengths).every(x => x === 'soft'), 'every stop is soft').toBe(true);
    expect(got.on, 'the seven built-in stops are on').toBe(7);
  });
  test('candidate stops are soft too (but still off) in tuning mode', async ({ page }) => {
    await boot(page, '&tune=1');
    const c = await page.evaluate(() => __scrollFeel.collect().filter(s => s.candidate).map(s => [s.id, s.strength, s.on]));
    expect(c.length).toBe(4);
    for (const [id, strength, on] of c) { expect(strength, id).toBe('soft'); expect(on, id).toBe(false); }
  });
});

test.describe('workbench', () => {
  test.beforeEach(async ({ page }) => { await page.goto('/?fx=off&tune=0'); });   // leave any tuning mode a previous test set

  test('visitors never get the workbench (not even the file)', async ({ page }) => {
    const reqs = []; page.on('request', r => reqs.push(r.url()));
    await boot(page);
    expect(await page.locator('#st-panel').count()).toBe(0);
    expect(reqs.some(u => u.includes('scroll-tune.js')), 'scroll-tune.js must not be requested').toBe(false);
  });

  test('?tune=1 shows the panel, the map and a row per stop', async ({ page }) => {
    await boot(page, '&tune=1');
    await expect(page.locator('#st-panel')).toBeVisible();
    await expect(page.locator('#st-map')).toBeVisible();
    await expect(page.locator('#st-rows .st')).toHaveCount(BUILT_IN.length + CANDIDATES.length);
    expect(await page.locator('#st-rows .st:not(.cand) input[data-f="on"]:checked').count()).toBe(BUILT_IN.length);
    expect(await page.locator('#st-rows .st.cand input[data-f="on"]:checked').count()).toBe(0);
    expect(await page.locator('#st-map .tk').count()).toBe(BUILT_IN.length + CANDIDATES.length);
    expect(page.problems).toEqual([]);
  });

  test('a slider changes the live value, survives a reload while tuning, and is ignored for visitors', async ({ page }) => {
    await boot(page, '&tune=1');
    await page.locator('#st-panel input[data-k="speed"]').evaluate(el => { el.value = '0.9'; el.dispatchEvent(new Event('input', { bubbles: true })); });
    expect(await page.evaluate(() => SCROLL_FEEL.speed)).toBeCloseTo(0.9);
    await page.reload(); await ready(page);                                       // still tuning (session flag)
    expect(await page.evaluate(() => SCROLL_FEEL.speed)).toBeCloseTo(0.9);
    await page.goto('/?fx=off&tune=0'); await ready(page);                         // left tuning mode
    expect(await page.evaluate(() => SCROLL_FEEL.speed)).toBeCloseTo(await page.evaluate(() => __scrollFeel.DEFAULTS.speed));
    expect(await page.locator('#st-panel').count()).toBe(0);
  });

  test('stop on/off, strength and offset from the panel reach the engine; Reset restores the code defaults', async ({ page }) => {
    await boot(page, '&tune=1');
    const row = id => page.locator(`#st-rows .st:has([data-sid="${id}"])`).first();
    await row('nav-work').locator('[data-f="on"]').check();
    await row('hero-map').locator('select').selectOption('soft');
    await row('hero-cards').locator('[data-f="offset"]').fill('100');
    const s = await page.evaluate(() => Object.fromEntries(__scrollFeel.collect().map(x => [x.id, x])));
    expect(s['nav-work'].on).toBe(true);
    expect(s['hero-map'].strength).toBe('soft');
    expect(s['hero-cards'].y - s['hero-cards'].baseY).toBe(100);
    await page.locator('#st-panel button[data-a="reset"]').click();
    const r = await page.evaluate(() => ({ o: __scrollFeel.overrides.stops, s: SCROLL_FEEL.speed }));
    expect(r.o).toEqual({}); expect(r.s).toBeCloseTo(await page.evaluate(() => __scrollFeel.DEFAULTS.speed));
  });

  test('the CRT warp can be switched from the panel (it bends the panel itself)', async ({ page }) => {
    await boot(page, '&tune=1');
    await page.locator('#st-panel select[data-a="warp"]').selectOption('lite');
    expect(await page.evaluate(() => __crtWarpTier())).toBe('lite');
    await page.locator('#st-panel select[data-a="warp"]').selectOption('off');
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).filter)).toBe('none');
  });

  test('config JSON: exported with every parameter, and applying edited JSON changes the engine', async ({ page }) => {
    await boot(page, '&tune=1');
    const conf = JSON.parse(await page.locator('#st-json').inputValue());
    expect(Object.keys(conf.cfg).sort()).toEqual(['arrow', 'enabled', 'holdMs', 'keyLead', 'line', 'maxLead', 'press', 'smoothMs', 'softHold', 'softPress', 'speed', 'stops']);
    conf.cfg.speed = 0.85; conf.stops = { 'hero-case': { on: false } };
    await page.locator('#st-json').fill(JSON.stringify(conf));
    await page.locator('#st-panel button[data-a="apply"]').click();
    expect(await page.evaluate(() => SCROLL_FEEL.speed)).toBeCloseTo(0.85);
    expect(await page.evaluate(() => __scrollFeel.collect().find(s => s.id === 'hero-case').on)).toBe(false);
  });

  test('a share link applies its settings (and bad input is ignored)', async ({ page }) => {
    await boot(page, '&tune=1&scroll=' + encodeURIComponent(JSON.stringify({ cfg: { speed: 0.9, holdMs: 'x', bogus: 1 }, stops: { 'case-2': { strength: 'soft' } } })));
    expect(await page.evaluate(() => SCROLL_FEEL.speed)).toBeCloseTo(0.9);
    expect(await page.evaluate(() => SCROLL_FEEL.holdMs === __scrollFeel.DEFAULTS.holdMs), 'a mistyped value is ignored').toBe(true);
    expect(await page.evaluate(() => 'bogus' in SCROLL_FEEL)).toBe(false);
    expect(await page.evaluate(() => __scrollFeel.collect().find(s => s.id === 'case-2').strength)).toBe('soft');
  });
});

test.describe('stop behaviour', () => {
  test.use({ reducedMotion: 'reduce' });
  test.beforeEach(async ({ page }) => { await page.goto('/?fx=off&tune=0'); await boot(page); });

  test('the page stops exactly on the first stop and stays there while the hold lasts', async ({ page }) => {
    const first = (await page.evaluate(() => __stops()))[0].y;
    await page.evaluate(() => { SCROLL_FEEL.holdMs = 600000; });
    const y = await page.evaluate(() => __w(40));
    expect(y).toBe(first);
    expect((await page.evaluate(() => __scrollFeel.state())).hold.id).toBe('hero-cards');
    expect(await page.evaluate(() => __w(20)), 'still there after 20 more wheel events').toBe(first);
  });

  test('after the hold, a hard stop needs `press` of fresh input to release; a soft stop needs less', async ({ page }) => {
    const need = async strength => {
      // arrive with a very long hold (so the approach itself can't release the stop), then drop the hold to 0 and count
      await page.evaluate(s => { __scrollFeel.reset(); __scrollFeel.apply({ cfg: { holdMs: 600000 }, stops: { 'hero-cards': { strength: s } } }); scrollTo(0, 0); }, strength);
      await page.waitForTimeout(200);
      await page.evaluate(() => __w(40));                                            // arrive and hold
      expect((await page.evaluate(() => __scrollFeel.state())).hold, `holding (${strength})`).toBeTruthy();
      await page.evaluate(() => { SCROLL_FEEL.holdMs = 0; });
      return page.evaluate(async () => { let n = 0; while (__scrollFeel.state().hold && n < 40) { await __w(1); n++; } return n; });
    };
    const hard = await need('hard'), soft = await need('soft');
    // each wheel event moves 100 x speed px; leaving needs press x 900px (hard) or press x softPress x 900px (soft) of it
    const c = await page.evaluate(() => ({ ...__scrollFeel.DEFAULTS, vh: innerHeight }));
    const events = share => Math.ceil(c.press * share * c.vh / (100 * c.speed) - 1e-9);
    expect(hard).toBe(events(1));
    expect(soft).toBe(events(c.softPress));
    expect(hard, 'a hard stop is stickier than a soft one').toBeGreaterThan(soft);
  });

  test('a stop is caught even when the page is a fraction of a pixel short of it (it used to slip by)', async ({ page }) => {
    // put the first stop at a fractional position and the page ~0.9 px short of it (what a 70 px wheel step can land on)
    const info = await page.evaluate(() => {
      __scrollFeel.apply({ cfg: { holdMs: 600000 }, stops: { 'hero-cards': { offset: 20.3 } } });
      const s = __scrollFeel.collect()[0]; scrollTo(0, Math.floor(s.y)); return { stop: s.y };
    });
    await page.waitForTimeout(200);
    const gap = info.stop - await page.evaluate(() => scrollY);
    expect(gap, `page is ${gap.toFixed(2)} px short of the stop`).toBeGreaterThan(0.51);
    expect(gap).toBeLessThan(1);
    await page.evaluate(() => __w(1));
    expect((await page.evaluate(() => __scrollFeel.state())).hold, 'the stop caught the page').toBeTruthy();
  });

  test('a released stop is not caught again while the page is still sitting on it', async ({ page }) => {
    await page.evaluate(() => { SCROLL_FEEL.holdMs = 600000; });
    await page.evaluate(() => __w(40));                                            // arrive at the first stop
    await page.evaluate(() => { SCROLL_FEEL.holdMs = 0; });
    const holds = await page.evaluate(async () => { let n = 0; __scrollFeel.on(t => { if (t === 'hold') n++; }); await __w(3); return n; });
    expect(holds, 'no second hold on the stop it just left').toBe(0);
    expect(await page.evaluate(() => scrollY)).toBeGreaterThan((await page.evaluate(() => __scrollFeel.collect()[0].y)) + 50);
  });

  test('reversing direction escapes a stop at once', async ({ page }) => {
    const first = (await page.evaluate(() => __stops()))[0].y;
    await page.evaluate(() => { SCROLL_FEEL.holdMs = 600000; });
    await page.evaluate(() => __w(40));
    const y = await page.evaluate(() => __w(3, -100));
    expect(y).toBeLessThan(first);
    expect((await page.evaluate(() => __scrollFeel.state())).hold).toBeNull();
  });

  test('a switched-off stop is passed straight through; an offset moves where the page stops', async ({ page }) => {
    await page.evaluate(() => __scrollFeel.apply({ stops: { 'hero-cards': { on: false } } }));
    await page.evaluate(() => { SCROLL_FEEL.holdMs = 600000; });
    const next = (await page.evaluate(() => __stops()))[0];     // the first stop that is still on
    expect(next.id).toBe('hero-map');
    expect(await page.evaluate(() => __w(70)), 'went past the first stop and is holding at the next').toBe(next.y);
    await page.evaluate(() => { __scrollFeel.apply({ stops: { 'hero-cards': { offset: 120 } } }); scrollTo(0, 0); });
    await page.waitForTimeout(200);
    const first = (await page.evaluate(() => __stops()))[0];
    expect(await page.evaluate(() => __w(40))).toBe(first.y);
    expect(first.y - (await page.evaluate(() => __scrollFeel.collect()[0].baseY))).toBeCloseTo(120, 0);   // (__stops() rounds)
  });

  test('stops can be switched off as a whole, and custom scrolling can be left to the browser', async ({ page }) => {
    await page.evaluate(() => { SCROLL_FEEL.stops = false; });
    const first = (await page.evaluate(() => { __scrollFeel.cfg.holdMs = 600000; return __scrollFeel.collect()[0].y; }));
    expect(await page.evaluate(() => __w(40)), 'no stop to hold on').toBeGreaterThan(first + 100);
    const prevented = enabled => page.evaluate(en => { SCROLL_FEEL.enabled = en; const e = new WheelEvent('wheel', { deltaY: 100, cancelable: true, bubbles: true }); document.body.dispatchEvent(e); return e.defaultPrevented; }, enabled);
    expect(await prevented(true), 'engine takes the wheel').toBe(true);
    expect(await prevented(false), 'native scrolling when disabled').toBe(false);
  });
});
