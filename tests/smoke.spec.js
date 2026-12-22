const { test, expect, ready, wheelTo } = require('./fixtures');

// (#toolkit is intentionally off: index.html has showToolkit:false)
const SECTIONS = ['work', 'articles', 'testimonials', 'contact'];

test.describe('page boots and stays healthy', () => {
  test('loads with no errors and makes no third-party requests', async ({ page }) => {
    await page.goto('/');
    await ready(page);
    await page.waitForTimeout(2500);   // let the intros, the figure and the glass boot
    expect(page.problems, 'console errors / failed requests').toEqual([]);
    expect(page.external, 'third-party requests (React, three.js and fonts must be served from /assets/vendor)').toEqual([]);
  });

  test('every section exists and the whole page can be scrolled through', async ({ page }) => {
    await page.goto('/');
    await ready(page);
    for (const id of SECTIONS) await expect(page.locator('#' + id).first(), `#${id}`).toBeAttached();
    const total = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
    // wheel the page top to bottom: every scroll-driven reveal runs, and the end is reachable
    const end = await wheelTo(page, total, { step: 220, gap: 16, max: 900 });
    expect(end, 'reached the bottom of the page').toBeGreaterThan(total - 40);
    expect(await page.locator('#contact').first().isVisible()).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'no horizontal overflow').toBe(true);
    expect(page.problems).toEqual([]);
  });

  test('page is content-complete: case studies, tickers and footer have real content', async ({ page }) => {
    await page.goto('/');
    await ready(page);
    expect(await page.locator('#work video').count(), 'case study videos').toBeGreaterThanOrEqual(1);
    expect(await page.locator('#articles a, #articles [data-ticker]').count()).toBeGreaterThan(0);
    expect(await page.locator('#testimonials img').count()).toBeGreaterThan(0);
  });
});

test.describe('nav', () => {
  test('each desktop nav link scrolls to its section', async ({ page }) => {
    await page.goto('/');
    await ready(page);
    await page.waitForTimeout(4500);   // the nav's boot-in
    const ids = await page.locator('[data-nv="item"]').evaluateAll(els => els.map(e => e.getAttribute('data-nv-id')));
    expect(ids).toEqual(['stats', 'map', 'work', 'articles', 'testimonials', 'contact']);
    let last = -1;
    for (const id of ['work', 'articles', 'testimonials', 'contact']) {
      await page.locator(`[data-nv="item"][data-nv-id="${id}"]`).click({ force: true });
      await page.waitForTimeout(2200);   // click travel is eased over ~1-2 s
      const y = await page.evaluate(() => scrollY);
      const top = await page.evaluate(i => document.getElementById(i).getBoundingClientRect().top, id);
      expect(y, `scrollY after ${id}`).toBeGreaterThan(last);
      expect(top, `#${id} is on screen after clicking its link`).toBeLessThan(900);
      expect(top).toBeGreaterThan(-700);
      last = y;
    }
  });
});

test.describe('hero figure', () => {
  test('renders its canvas', async ({ page }) => {
    await page.goto('/');
    await ready(page);
    await page.waitForFunction(() => window.FIGURE || document.querySelector('[data-figure-fallback]'), null, { timeout: 30_000 });
    expect(await page.locator('[data-figure-fallback]').count(), 'figure must not have fallen back in a healthy run').toBe(0);
    expect(await page.locator('[data-figure-mount] canvas').count(), 'figure canvas mounted').toBe(1);
    expect(await page.evaluate(() => window.FIGURE.state.phase)).toMatch(/pre|intro|scroll/);
  });

  test('falls back to the portrait when three.js cannot load', async ({ page }) => {
    await page.route('**/assets/vendor/three/build/**', r => r.abort());
    await page.goto('/');
    await ready(page);
    await page.waitForSelector('[data-figure-fallback]', { timeout: 30_000 });
    const ok = await page.locator('[data-figure-fallback]').evaluate(im => new Promise(res => (im.complete ? res(im.naturalWidth > 0) : im.addEventListener('load', () => res(im.naturalWidth > 0)))));
    expect(ok, 'fallback portrait loaded').toBe(true);
  });
});

test.describe('CRT curve', () => {
  const filter = page => page.evaluate(() => getComputedStyle(document.documentElement).filter);

  test('?fx= forces a tier', async ({ page }) => {
    for (const [fx, on, taps] of [['full', true, 4], ['lite', true, 2], ['off', false, 0]]) {
      await page.goto('/?fx=' + fx);
      await ready(page);
      await page.waitForTimeout(800);
      expect(await page.evaluate(() => window.__crtWarpTier()), fx).toBe(fx);
      expect(/crt-warp/.test(await filter(page)), `${fx}: filter on <html>`).toBe(on);
      expect(await page.locator('#crt-warp feDisplacementMap, svg filter feDisplacementMap').count(), `${fx}: displacement taps`).toBe(taps);
    }
  });

  test('the curve never changes during a visit, even on a machine that struggles', async ({ page }) => {
    test.setTimeout(150_000);
    // what an earlier version of the site may have left behind in this tab
    await page.addInitScript(() => { try { sessionStorage.setItem('crt-tier', 'off'); } catch (e) {} });
    await page.goto('/');
    await ready(page);
    await page.waitForTimeout(1500);
    const look = () => page.evaluate(() => [__crtWarpTier(), getComputedStyle(document.documentElement).filter, document.querySelectorAll('svg filter feDisplacementMap').length].join(' '));
    const start = await look();
    expect(start, 'a desktop has a curve').toMatch(/^(full|lite) .*crt-warp/);
    // every frame burns 60 ms while the visitor goes through all the case studies and on to the end
    await page.evaluate(() => { (function burn() { requestAnimationFrame(() => { const t = performance.now(); while (performance.now() - t < 60); burn(); }); })(); });
    for (const id of ['hero-case', 'case-2', 'case-3', 'cases-end', 'articles-block', 'bottom', 'case-2']) {
      await page.evaluate(i => __scrollFeel.goTo(i), id);
      await page.waitForFunction(() => !__scrollFeel.state().moving, null, { timeout: 30_000 });
      expect(await look(), `the curve at ${id}`).toBe(start);
    }
    await page.reload(); await ready(page); await page.waitForTimeout(800);
    expect(await look(), 'the curve after a reload').toBe(start);
  });

  test('touch screens start on off (the glass layer supplies the curve)', async ({ browser, baseURL }) => {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
    await ctx.addInitScript(() => { try { sessionStorage.setItem('computer-entered', '1'); } catch (e) {} });
    const page = await ctx.newPage();
    await page.goto(baseURL + '/');
    await page.waitForSelector('[data-role="nav"]', { state: 'attached' });
    await page.waitForTimeout(1500);
    expect(await page.evaluate(() => window.__crtWarpTier())).toBe('off');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'no horizontal overflow on mobile').toBe(true);
    await ctx.close();
  });
});

// The entrance hands keyboard focus to the hero <main> (accessibility); that must not paint a browser focus ring around the page.
async function expectNoFocusRing(page) {
  await page.waitForTimeout(400);
  const r = await page.evaluate(() => {
    const el = document.activeElement, cs = el && getComputedStyle(el);
    return { tag: el && el.tagName, focusVisible: !!el && el.matches(':focus-visible'), outlineStyle: cs && cs.outlineStyle, outlineWidth: cs && cs.outlineWidth };
  });
  expect(r.tag, 'focus lands on the page, not the removed entrance button').toBe('MAIN');
  expect(r.outlineStyle === 'none' || parseFloat(r.outlineWidth) === 0, `no focus ring on the hero after the entrance (got ${JSON.stringify(r)})`).toBe(true);
}

test.describe('first visit: computer entrance', () => {
  test.use({ skipEntrance: false });
  test('shows the entrance, enters, and releases the page', async ({ page }) => {
    await page.goto('/');
    const btn = page.locator('button', { hasText: /click to enter/i }).first();
    await expect(btn).toBeVisible({ timeout: 45_000 });
    await expect(btn).toBeEnabled({ timeout: 45_000 });
    await btn.click();
    await page.waitForFunction(() => !document.documentElement.classList.contains('ce-on'), null, { timeout: 30_000 });
    await ready(page);
    expect(await page.evaluate(() => sessionStorage.getItem('computer-entered'))).toBe('1');
    await expectNoFocusRing(page);
    expect(page.external).toEqual([]);
    expect(page.problems).toEqual([]);
  });
});

test.describe('first visit: skipping the entrance with Esc', () => {
  test.use({ skipEntrance: false });
  test('leaves no focus ring on the hero', async ({ page }) => {
    await page.goto('/');
    const btn = page.locator('button', { hasText: /click to enter/i }).first();
    await expect(btn).toBeEnabled({ timeout: 45_000 });
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.documentElement.classList.contains('ce-on'), null, { timeout: 30_000 });
    await ready(page);
    await expectNoFocusRing(page);
  });
});

test.describe('CRT layers: robustness and cost', () => {
  test('a lost and restored WebGL context leaves exactly one glass layer', async ({ page }) => {
    await page.goto('/?fx=off');
    await ready(page);
    await page.waitForSelector('#crt-glass.on');
    await page.evaluate(() => { const gl = document.getElementById('crt-glass').getContext('webgl'); window.__lose = gl.getExtension('WEBGL_lose_context'); window.__lose.loseContext(); });
    await page.waitForTimeout(300);
    await page.evaluate(() => window.__lose.restoreContext());
    await page.waitForFunction(() => document.querySelectorAll('#crt-glass').length === 1 && document.getElementById('crt-glass').classList.contains('on'), null, { timeout: 8000 });
    expect(await page.locator('#crt-glass').count(), 'one glass canvas').toBe(1);
    expect(page.problems).toEqual([]);
  });

  test('a burst of 30 resize events rebuilds the warp once, not 30 times', async ({ page }) => {
    await page.goto('/?fx=full');
    await ready(page);
    await page.waitForTimeout(800);
    await page.evaluate(() => { window.__enc = 0; const o = HTMLCanvasElement.prototype.toDataURL; HTMLCanvasElement.prototype.toDataURL = function () { window.__enc++; return o.apply(this, arguments); }; });
    // a burst of 30 resize events in one go (what dragging a window edge or a phone's sliding address bar produces)
    await page.evaluate(() => { for (let i = 0; i < 30; i++) dispatchEvent(new Event('resize')); });
    await page.waitForTimeout(1500);
    const enc = await page.evaluate(() => window.__enc);
    // one rebuild = 4 field images + 1 outline = 5 encodes. Un-debounced it would be 30 x 5 = 150.
    expect(enc, `image encodes after 30 resize events (got ${enc})`).toBeLessThanOrEqual(10);
    expect(enc).toBeGreaterThanOrEqual(5);
  });

});

test.describe('first visit: the glass while the entrance is showing', () => {
  test.use({ skipEntrance: false });
  test('does not draw while the computer entrance holds the page', async ({ page }) => {
    await page.addInitScript(() => { window.__glDraws = 0; const o = WebGLRenderingContext.prototype.drawArrays; WebGLRenderingContext.prototype.drawArrays = function () { if (this.canvas && this.canvas.id === 'crt-glass') window.__glDraws++; return o.apply(this, arguments); }; });
    await page.goto('/');
    await page.locator('button', { hasText: /click to enter/i }).first().waitFor({ state: 'visible', timeout: 45_000 });
    const a = await page.evaluate(() => window.__glDraws);
    await page.waitForTimeout(2000);
    const b = await page.evaluate(() => window.__glDraws);
    expect(b - a, 'glass draws during 2 s on the entrance').toBeLessThanOrEqual(2);
  });
});
