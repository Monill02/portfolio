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
  expect((await log(page)).filter(n => n === 'zoomIn').length, 'dial ticks').toBeGreaterThan(2);
  await wheelTo(page, 0); await page.waitForTimeout(1500); await log(page);
  await page.locator(nav('map')).click({ force: true });
  await expect.poll(async () => page.evaluate(() => window.__sndLog.filter(n => n === 'arrival').length + window.__sndLog.filter(n => n === 'navForward').length), { timeout: 30_000 }).toBeGreaterThan(0);
  const l = await log(page);
  expect(l.filter(n => n === 'navForward')).toHaveLength(1);
  expect(l.filter(n => /^zoom|lock/.test(n)), 'a nav jump plays no detents').toEqual([]);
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

// moves the page in small steps, a fixed number of px per ms, and returns the ticks with the time each is heard (audio clock)
const spin = (page, from, to, speed) => page.evaluate(async ([from, to, speed]) => {
  scrollTo(0, from); await new Promise(r => setTimeout(r, 400));
  const heard = [], start = AudioBufferSourceNode.prototype.start; AudioBufferSourceNode.prototype.start = function (w) { if ([126, 49].some(ms => Math.abs(this.buffer.duration * 1000 - ms) < 2)) heard.push(w * 1000); return start.apply(this, arguments); };
  window.__sndLog = []; const t0 = performance.now(), dir = Math.sign(to - from);
  for (let y = from; y !== to;) { await new Promise(requestAnimationFrame); y = from + dir * Math.min(Math.abs(to - from), (performance.now() - t0) * speed); scrollTo(0, y); }
  const ms = performance.now() - t0; await new Promise(r => setTimeout(r, 250)); AudioBufferSourceNode.prototype.start = start;
  return { heard, ms, log: window.__sndLog.filter(n => /^zoom/.test(n)) };
}, [from, to, speed]);
async function dial(page) { await page.addInitScript(() => { window.__sndLog = []; }); await page.goto('/?fx=off'); await ready(page); await page.waitForTimeout(3000); await unlock(page); await page.waitForTimeout(1200); }

test('the dial: one tick per notch, down and up; fast scrolling ticks faster but never goes silent or buzzes', async ({ page }) => {
  await dial(page);
  const at = await page.evaluate(() => Math.ceil(__scrollFeel.collect().find(s => s.id === 'articles-block').y / 120) * 120 + 60 - 1200);
  const down = await spin(page, at, at + 960, 0.6), up = await spin(page, at + 960, at, 0.6);
  expect(down.log).toEqual(Array(8).fill('zoomIn')); expect(up.log).toEqual(Array(8).fill('zoomOut'));
  const slow = await spin(page, at, at + 960, 0.35), fast = await spin(page, 200, 5200, 4);
  const rate = r => r.heard.length / r.ms * 1000; expect(rate(fast), 'faster page, faster ticks').toBeGreaterThan(rate(slow) * 3);
  const gaps = fast.heard.slice(1).map((t, i) => t - fast.heard[i]); expect(Math.min(...gaps), 'space between two ticks (ms)').toBeGreaterThan(33);
});

test('a swipe locks on its stop with one firm click', async ({ page }) => {
  await dial(page); await page.evaluate(() => { window.__sndLog = []; });
  await page.evaluate(async () => { for (let i = 0; i < 30; i++) { document.body.dispatchEvent(new WheelEvent('wheel', { deltaY: 150 * Math.exp(-i / 9), cancelable: true, bubbles: true })); await new Promise(r => setTimeout(r, 14)); } });
  await expect.poll(() => page.evaluate(() => window.__sndLog.filter(n => n === 'lock').length), { timeout: 10_000 }).toBe(1);
  await page.waitForTimeout(800); const l = await log(page); expect(l.filter(n => n === 'lock')).toHaveLength(1); expect(l.filter(n => n === 'zoomIn').length).toBeGreaterThan(3);
});

test('case studies: a square sounds like a swipe, once, and skipping over a case adds nothing', async ({ page }) => {
  await dial(page); await page.evaluate(() => scrollTo(0, __scrollFeel.collect().find(s => s.id === 'hero-case').y)); await page.waitForTimeout(8000); await log(page);
  for (const [i, n] of [[2, 1], [1, 1], [0, 1]]) { await page.locator('[data-cs-nav] button').nth(i).evaluate(e => e.click()); await page.waitForTimeout(2800); expect(await log(page), `square ${i + 1}`).toEqual(['click', ...Array(n).fill('navSwitch')]); }
  await page.evaluate(() => scrollTo(0, __scrollFeel.collect().find(s => s.id === 'case-2').y)); await page.waitForTimeout(1500);
  expect((await log(page)).filter(n => n === 'navSwitch')).toHaveLength(1);
});

test('map logos stop sounding once the visitor has left the map', async ({ page }) => {
  await dial(page); await page.evaluate(() => { const S = SiteSound.logo; window.__logos = 0; SiteSound.logo = el => { window.__logos++; S(el); }; });
  await page.evaluate(() => scrollTo(0, __scrollFeel.collect().find(s => s.id === 'hero-map').y)); await page.waitForTimeout(150);
  await page.evaluate(() => { window.__sndLog = []; scrollTo(0, __scrollFeel.collect().find(s => s.id === 'hero-case').y); });
  await expect.poll(() => page.evaluate(() => window.__logos), { timeout: 20_000 }).toBeGreaterThan(5);
  expect((await log(page)).filter(n => n === 'arrival')).toEqual([]);
});

test('files: small, only after the page is up, and sounds start without a silent gap', async ({ page }) => {
  const got = []; page.on('response', async r => { if (/assets\/sounds/.test(r.url())) got.push([r.status(), +r.headers()['content-length']]); });
  await page.goto('/?fx=off'); await ready(page); expect(got.length, 'none during the opening').toBe(0);
  await expect.poll(() => got.length, { timeout: 20_000 }).toBe(12);
  expect(got.every(g => g[0] === 200)).toBe(true); expect(got.reduce((s, g) => s + g[1], 0)).toBeLessThan(60_000);
  await page.evaluate(() => { window.__off = []; const st = AudioBufferSourceNode.prototype.start; AudioBufferSourceNode.prototype.start = function (w, o) { window.__off.push([this.buffer, o]); return st.apply(this, arguments); }; });
  await unlock(page); await page.waitForTimeout(1000);
  const lag = await page.evaluate(() => { SiteSound.play('navForward'); SiteSound.play('close'); return window.__off.slice(-2).map(([b, o]) => { const d = b.getChannelData(0), top = d.reduce((m, v) => Math.max(m, Math.abs(v)), 0); let i = (o * b.sampleRate) | 0; while (Math.abs(d[i]) < top * 0.2) i++; return (i / b.sampleRate - o) * 1000; }); });
  for (const ms of lag) expect(ms).toBeLessThan(3);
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
