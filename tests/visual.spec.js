// Visual regression: screenshots at 3 screen sizes and fixed scroll positions, compared with the committed baselines.
// Runs with reduced motion + ?fx=off so every animated layer settles into its static state and the pictures are stable;
// this guards LAYOUT, spacing, type and section composition. (The motion itself is guarded by smoke + perf specs.)
// Update the baselines after an intentional design change:  npm run test:update
const { test, expect, ready } = require('./fixtures');
const fs = require('fs'), path = require('path');
const GEO_FILE = path.join(__dirname, 'layout-baseline.json');
const GEO_TOL = 3;   // px

// Walk to a scroll position in screen-sized hops so every section's scroll-driven reveal fires on the way, like a visitor
// scrolling (the damped wheel is far too slow for this).
async function stepTo(page, y) {
  const vh = await page.evaluate(() => innerHeight);
  for (let cur = await page.evaluate(() => scrollY); Math.abs(cur - y) > 2;) {
    cur = Math.abs(y - cur) <= vh * 0.6 ? y : cur + Math.sign(y - cur) * vh * 0.6;
    await page.evaluate(v => window.scrollTo(0, v), cur);
    await page.waitForTimeout(90);
  }
}

const SIZES = [
  { name: 'desktop', width: 1440, height: 900 },
  { name: 'tablet', width: 820, height: 1100 },
  { name: 'mobile', width: 390, height: 844, mobile: true },
];
// the page top, then the top of each section just under the nav (a hero position would be a mid-sequence frame)
const STOPS = [['top', null], ['work', '#work'], ['articles', '#articles'], ['testimonials', '#testimonials'], ['contact', '#contact']];

const HIDE = `video,[data-crt-noise],canvas[data-thread],#crt-glass,[data-figure-mount]{visibility:hidden !important}
[data-ticker]{transform:none !important}   /* the tickers drift under JS, not CSS: pin them */
*,*::before,*::after{animation:none !important;transition:none !important;caret-color:transparent !important}`;

for (const sz of SIZES) {
  test.describe(sz.name, () => {
    test.use({ viewport: { width: sz.width, height: sz.height }, reducedMotion: 'reduce', hasTouch: !!sz.mobile, isMobile: !!sz.mobile, deviceScaleFactor: 1 });
    test(`sections at ${sz.width}px`, async ({ page }) => {
      await page.goto('/?fx=off');
      await ready(page);
      await page.addStyleTag({ content: HIDE });
      await page.waitForTimeout(2500);
      for (const [name, sel] of STOPS) {
        const y = sel ? await page.evaluate(q => {
          const max = document.documentElement.scrollHeight - innerHeight;
          return Math.max(0, Math.min(max, Math.round(document.querySelector(q).getBoundingClientRect().top + scrollY - 70)));
        }, sel) : 0;
        await stepTo(page, y);
        await page.waitForTimeout(1200);
        await expect(page).toHaveScreenshot(`${sz.name}-${name}.png`, { fullPage: false, maxDiffPixelRatio: 0.03 });
      }
    });
  });
}

// Layout geometry: where every section starts and how tall it is. The screenshots above are anchored to each section's
// top, so a change in the spacing BETWEEN sections would not show up there; this does.
test.describe('layout geometry', () => {
  for (const sz of SIZES) {
    test(`section positions at ${sz.width}px`, async ({ browser, baseURL }) => {
      const ctx = await browser.newContext({ viewport: { width: sz.width, height: sz.height }, reducedMotion: 'reduce', hasTouch: !!sz.mobile, isMobile: !!sz.mobile });
      await ctx.addInitScript(() => { try { sessionStorage.setItem('computer-entered', '1'); } catch (e) {} });
      const page = await ctx.newPage();
      await page.goto(baseURL + '/?fx=off');
      await ready(page);
      await page.addStyleTag({ content: HIDE });
      await page.waitForTimeout(3000);
      const geo = await page.evaluate(() => {
        const r = {}; const sy = scrollY;
        for (const id of ['work', 'articles', 'testimonials', 'contact']) { const e = document.getElementById(id); if (e) { const b = e.getBoundingClientRect(); r[id] = { top: Math.round(b.top + sy), height: Math.round(b.height) }; } }
        r.page = { top: 0, height: document.documentElement.scrollHeight };
        return r;
      });
      await ctx.close();
      const all = fs.existsSync(GEO_FILE) ? JSON.parse(fs.readFileSync(GEO_FILE, 'utf8')) : {};
      if (process.argv.includes('--update-snapshots') || !all[sz.name]) { all[sz.name] = geo; fs.writeFileSync(GEO_FILE, JSON.stringify(all, null, 2) + '\n'); return; }
      for (const [id, want] of Object.entries(all[sz.name])) {
        expect(geo[id], `${sz.name}: #${id} exists`).toBeTruthy();
        expect(Math.abs(geo[id].top - want.top), `${sz.name}: #${id} top moved from ${want.top} to ${geo[id].top}`).toBeLessThanOrEqual(GEO_TOL);
        expect(Math.abs(geo[id].height - want.height), `${sz.name}: #${id} height changed from ${want.height} to ${geo[id].height}`).toBeLessThanOrEqual(GEO_TOL);
      }
    });
  }
});
