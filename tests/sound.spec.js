const { test, expect, ready, wheelTo } = require('./fixtures');

// sound.js writes the name of every sound it plays to window.__sndLog when that array exists.
// No assertion here listens to audio: these check what plays, when, and what must stay silent.
const log = page => page.evaluate(() => { const l = window.__sndLog; window.__sndLog = []; return l; });
const nav = id => `[data-nv="item"][data-nv-id="${id}"]`;
async function open(page) {
  await page.addInitScript(() => { window.__sndLog = []; });
  await page.goto('/'); await ready(page); await page.waitForTimeout(4500);
}
const unlock = page => page.mouse.click(720, 860);   // any click: browsers allow no sound before one

test('silent until the first click, then nav, scroll and the map have their sounds', async ({ page }) => {
  await open(page);
  await wheelTo(page, 500); await wheelTo(page, 0);
  expect(await log(page), 'nothing before a click').toEqual([]);
  await unlock(page); await log(page);
  await wheelTo(page, 900);
  expect((await log(page)).some(n => n.startsWith('zoomIn')), 'scroll detent').toBe(true);
  await wheelTo(page, 0); await page.waitForTimeout(1500); await log(page);
  await page.locator(nav('map')).click({ force: true });
  await expect.poll(async () => page.evaluate(() => window.__sndLog.filter(n => n === 'arrival').length + window.__sndLog.filter(n => n === 'navForward').length), { timeout: 30_000 }).toBeGreaterThan(0);
  const l = await log(page);
  expect(l.filter(n => n === 'navForward')).toHaveLength(1);
  expect(l.filter(n => /^zoom/.test(n)), 'a nav jump plays no detents').toEqual([]);
  expect(page.problems).toEqual([]);
});

test('Work Map boots its nine cards only (labels are not counted as cards)', async ({ page }) => {
  await open(page); await unlock(page);
  await page.evaluate(() => { const b = HUDMotion.bootUp; window.__boots = new Set(); HUDMotion.bootUp = function (e, n, o) { if (n.matches('[data-workmap] [data-node]')) window.__boots.add(n); return b.call(this, e, n, o); }; });
  await page.locator(nav('map')).click({ force: true });
  await expect.poll(() => page.evaluate(() => window.__boots.size), { timeout: 30_000 }).toBe(9);
  await page.waitForTimeout(2500);
  expect(await page.evaluate(() => window.__boots.size)).toBe(9);
});

test('Sound off is silent, is remembered, and Sound on brings it back', async ({ page }) => {
  await open(page); await unlock(page);
  const btn = page.locator('[data-nv="snd"]');
  await expect(btn).toHaveText('Sound on');
  await btn.click(); await expect(btn).toHaveText('Sound off'); await log(page);
  await wheelTo(page, 900); expect(await log(page)).toEqual([]);
  await page.reload(); await ready(page); await expect(btn).toHaveText('Sound off');
  await btn.click(); await expect(btn).toHaveText('Sound on');
});

test.describe('phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  test('scrolling is silent, taps are not', async ({ page }) => {
    await open(page);
    await page.locator('[aria-label="Open menu"]').tap();
    expect(await log(page)).toEqual(['click']);
    await page.locator('[aria-label="Close menu"]').tap(); await log(page);
    for (let y = 0; y < 3000; y += 100) { await page.evaluate(v => scrollTo(0, v), y); await page.waitForTimeout(20); }
    expect(await log(page)).toEqual([]);
  });
});
