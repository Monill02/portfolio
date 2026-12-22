// Shared test setup. Every page in these tests runs with ALL third-party network blocked: the site must be fully
// self-contained (that is what the vendored React / three.js / fonts are for), and any attempt to reach out is recorded.
const base = require('@playwright/test');
const { expect } = base;

const test = base.test.extend({
  // skipEntrance: false -> first-visit flow with the 3D computer
  skipEntrance: [true, { option: true }],
  page: async ({ page, skipEntrance, baseURL }, use) => {
    const host = new URL(baseURL).host;
    page.external = [];      // third-party requests the page tried to make
    page.problems = [];      // console errors, uncaught exceptions, failed same-origin requests
    await page.route('**/*', route => {
      const u = new URL(route.request().url());
      if (u.host !== host && u.protocol.startsWith('http')) { page.external.push(route.request().url()); return route.abort(); }
      return route.continue();
    });
    page.on('console', m => { if (m.type() === 'error') page.problems.push('console.error: ' + m.text().slice(0, 200)); });
    page.on('pageerror', e => page.problems.push('pageerror: ' + String(e.message).slice(0, 200)));
    page.on('response', r => { if (r.status() >= 400 && new URL(r.url()).host === host) page.problems.push(`HTTP ${r.status()} ${r.url()}`); });
    if (skipEntrance) await page.addInitScript(() => { try { sessionStorage.setItem('computer-entered', '1'); } catch (e) {} });
    await use(page);
  },
});

// Wait until the runtime has rendered the nav and the page content (React booted from the vendored copy).
async function ready(page) {
  await page.waitForSelector('[data-role="nav"]', { state: 'attached' });
  await page.waitForFunction(() => document.documentElement.scrollHeight > innerHeight * 4 && document.querySelector('#work') && document.querySelector('#contact'));
}
// Scroll like a visitor: wheel steps, so scroll-feel.js and every scroll-driven reveal behave as in real use.
// The page eases towards its scroll target (smoothing), so the position lags what has been asked for; steering by the
// position would overshoot and oscillate. Steer by the engine's target instead, and wait for the page to settle at the end.
async function wheelTo(page, y, { step = 140, gap = 22, max = 600 } = {}) {
  const where = () => page.evaluate(() => (window.__scrollFeel ? __scrollFeel.state().target : scrollY));
  await page.mouse.move(720, 450);
  for (let i = 0; i < max; i++) {
    const cur = await where();
    if (Math.abs(cur - y) < 8) break;
    // push exactly what is still missing (the engine applies `speed` to the raw delta), at most `step` per event
    const sp = await page.evaluate(() => (window.__scrollFeel ? __scrollFeel.cfg.speed : 1));
    await page.mouse.wheel(0, Math.sign(y - cur) * Math.min(step, Math.max(1, Math.abs(y - cur) / sp)));
    await page.waitForTimeout(gap);
  }
  await page.waitForFunction(() => !window.__scrollFeel || !__scrollFeel.state().moving, null, { timeout: 15_000 }).catch(() => {});
  return page.evaluate(() => scrollY);
}
module.exports = { test, expect, ready, wheelTo };
