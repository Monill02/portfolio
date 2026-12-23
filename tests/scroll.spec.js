// The page's positions (stops and link targets), the workbench (?tune=1), and scrolling on the real page.
// The scrolling rule itself is checked in scroll-rule.spec.js, without a browser.
const { test, expect, ready } = require('./fixtures');

const STOPS = ['hero-cards', 'hero-map', 'hero-case', 'case-2', 'case-3', 'cases-end', 'articles-block', 'testimonials'];
const AT = [981, 2502, 5463, 6156, 6831, 7425, 8376, 8670];   // 1440 x 900

async function boot(page, qs = '') {
  await page.goto('/?fx=off' + qs);
  await ready(page);
  await page.waitForTimeout(800);
}
const settled = page => page.waitForFunction(() => !__scrollFeel.state().moving, null, { timeout: 20_000 });
const posOf = (page, id) => page.evaluate(i => __scrollFeel.collect().find(s => s.id === i).y, id);

test.describe('positions', () => {
  test('the stops: complete, in order, where they belong', async ({ page }) => {
    await boot(page);
    const list = await page.evaluate(() => __scrollFeel.collect().filter(s => !s.link));
    expect(list.map(s => s.id)).toEqual(STOPS);
    list.forEach((s, i) => { expect(s.label, s.id).toBeTruthy(); expect(s.on, `${s.id} on`).toBe(true); expect(Math.abs(s.y - AT[i]), `${s.id} at ${s.y}, expected ~${AT[i]}`).toBeLessThanOrEqual(6); });
  });

  test('every nav link lands exactly on its stop, and the nav names the section it is in', async ({ page }) => {
    test.setTimeout(120_000);
    await boot(page); await page.waitForTimeout(4500);
    for (const [nav, id] of [['map', 'hero-map'], ['work', 'hero-case'], ['articles', 'articles-block'], ['testimonials', 'testimonials'], ['contact', 'bottom'], ['stats', 'top']]) {
      await page.locator(`[data-nv="item"][data-nv-id="${nav}"]`).click({ force: true });
      await page.waitForFunction(() => __scrollFeel.state().going, null, { timeout: 5000 }); await settled(page);
      expect(Math.abs(await page.evaluate(() => scrollY) - await posOf(page, id)), `${nav} -> ${id}`).toBeLessThanOrEqual(1);
      // a scroll event makes the nav work out the section from the position alone: it must agree with the link
      await page.evaluate(() => scrollBy(0, scrollY > 0 ? -1 : 1)); await page.waitForTimeout(400);
      if (nav !== 'stats') expect(await page.evaluate(() => { const e = document.querySelector('[data-nv="item"][aria-current="page"]'); return e && e.getAttribute('data-nv-id'); }), `nav at ${id}`).toBe(nav);
    }
  });

  test('every case-study square lands exactly on its stop and shows its case', async ({ page }) => {
    await boot(page);
    await page.evaluate(() => scrollTo(0, __scrollFeel.collect().find(s => s.id === 'hero-case').y)); await page.waitForTimeout(1500);
    for (const n of [3, 2, 1]) {
      await page.locator(`#work [aria-label="Case study ${n}"]`).first().evaluate(e => e.click());
      await settled(page);
      expect(Math.abs(await page.evaluate(() => scrollY) - await posOf(page, n === 1 ? 'hero-case' : 'case-' + n)), `square ${n}`).toBeLessThanOrEqual(1);
    }
  });

  test('only scroll-feel.js moves the page (one motion everywhere)', async () => {
    const fs = require('fs'), path = require('path'), root = path.join(__dirname, '..');
    for (const f of ['index.html', 'nav-motion.js', 'CaseStudies.dc.html', 'WorkMap.dc.html', 'Tickers.dc.html', 'Footer.dc.html', 'glyph-figure.js', 'hud-motion.js'])
      expect(/scrollTo\(|scrollBy\(|scrollIntoView\(/.test(fs.readFileSync(path.join(root, f), 'utf8')), `${f} scrolls the page by itself`).toBe(false);
  });
});

test.describe('scrolling the real page', () => {
  test('a hard wheel burst ends on the next stop, the next one leaves it', async ({ page }) => {
    await boot(page);
    const burst = async () => { await page.evaluate(async () => { for (let i = 0; i < 14; i++) { document.body.dispatchEvent(new WheelEvent('wheel', { deltaY: 200 * Math.pow(0.8, i), cancelable: true, bubbles: true })); await new Promise(r => setTimeout(r, 12)); } }); await page.waitForFunction(() => !__scrollFeel.state().moving); await settled(page); return page.evaluate(() => scrollY); };
    await page.evaluate(() => scrollTo(0, __scrollFeel.collect().find(s => s.id === 'hero-case').y)); await page.waitForTimeout(600);
    expect(Math.abs(await burst() - await posOf(page, 'case-2'))).toBeLessThanOrEqual(1);
    await page.waitForTimeout(400);
    expect(Math.abs(await burst() - await posOf(page, 'case-3'))).toBeLessThanOrEqual(1);
  });
  test('native scrolling when switched off', async ({ page }) => {
    await boot(page);
    const taken = on => page.evaluate(en => { SCROLL_FEEL.enabled = en; const e = new WheelEvent('wheel', { deltaY: 100, cancelable: true, bubbles: true }); document.body.dispatchEvent(e); return e.defaultPrevented; }, on);
    expect(await taken(true)).toBe(true); expect(await taken(false)).toBe(false);
  });
});

test.describe('reduced motion', () => {
  test.use({ reducedMotion: 'reduce' });
  test('links and wheel move the page without gliding', async ({ page }) => {
    await boot(page);
    const y = await page.evaluate(() => { __scrollFeel.goTo('case-2'); return scrollY; });
    expect(Math.abs(y - AT[3])).toBeLessThanOrEqual(6);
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
    await expect(page.locator('#st-rows .st')).toHaveCount(STOPS.length);
    expect(await page.locator('#st-rows .st input[data-f="on"]:checked').count()).toBe(STOPS.length);
    expect(await page.locator('#st-map .tk').count()).toBe(STOPS.length);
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

  test('stop on/off and offset from the panel reach the engine; Reset restores the code defaults', async ({ page }) => {
    await boot(page, '&tune=1');
    const row = id => page.locator(`#st-rows .st:has([data-sid="${id}"])`).first();
    await row('case-2').locator('[data-f="on"]').uncheck();
    await row('hero-cards').locator('[data-f="offset"]').fill('100');
    const s = await page.evaluate(() => Object.fromEntries(__scrollFeel.collect().map(x => [x.id, x])));
    expect(s['case-2'].on).toBe(false);
    expect(s['hero-cards'].y - s['hero-cards'].baseY).toBe(100);
    await page.locator('#st-panel button[data-a="reset"]').click();
    const r = await page.evaluate(() => ({ o: __scrollFeel.overrides.stops, s: SCROLL_FEEL.speed }));
    expect(r.o).toEqual({}); expect(r.s).toBeCloseTo(await page.evaluate(() => __scrollFeel.DEFAULTS.speed));
  });

  test('tuning shows the real page: same curve as a visitor gets', async ({ page }) => {
    await page.goto('/?tune=1'); await ready(page); await page.waitForTimeout(800);
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).filter)).toContain('crt-warp');
    expect(await page.locator('#st-panel input[type=range]').count(), 'five sliders').toBe(5);
  });

  test('config JSON: exported with every parameter, and applying edited JSON changes the engine', async ({ page }) => {
    await boot(page, '&tune=1');
    const conf = JSON.parse(await page.locator('#st-json').inputValue());
    expect(Object.keys(conf.cfg).sort()).toEqual(['enabled', 'notchPx', 'settleMs', 'smoothMs', 'speed', 'stops', 'tickVol']);
    conf.cfg.speed = 0.85; conf.stops = { 'hero-case': { on: false } };
    await page.locator('#st-json').fill(JSON.stringify(conf));
    await page.locator('#st-panel button[data-a="apply"]').click();
    expect(await page.evaluate(() => SCROLL_FEEL.speed)).toBeCloseTo(0.85);
    expect(await page.evaluate(() => __scrollFeel.collect().find(s => s.id === 'hero-case').on)).toBe(false);
  });

  test('a share link applies its settings (and bad input is ignored)', async ({ page }) => {
    await boot(page, '&tune=1&scroll=' + encodeURIComponent(JSON.stringify({ cfg: { speed: 0.9, settleMs: 'x', holdMs: 270, bogus: 1 }, stops: { 'case-2': { strength: 'soft', offset: 30 } } })));
    expect(await page.evaluate(() => SCROLL_FEEL.speed)).toBeCloseTo(0.9);
    expect(await page.evaluate(() => SCROLL_FEEL.settleMs === __scrollFeel.DEFAULTS.settleMs), 'a mistyped value is ignored').toBe(true);
    expect(await page.evaluate(() => 'bogus' in SCROLL_FEEL || 'holdMs' in SCROLL_FEEL)).toBe(false);
    expect(await page.evaluate(() => __scrollFeel.overrides.stops), 'settings of the first workbench are tolerated').toEqual({ 'case-2': { offset: 30 } });
  });
});
