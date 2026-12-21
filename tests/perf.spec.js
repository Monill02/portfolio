// Performance budget. CI machines have no GPU, so absolute frame rates mean nothing here. What IS stable and meaningful
// regardless of hardware is how much work the page makes the browser do: script time, style recalcs and layouts per second
// (the usual signature of a runaway loop or a forced-layout thrash), long tasks, and how many loops keep running when idle.
// Measured baseline (software GL): idle ~6-15 ms/s script, ~2 layouts/s, ~9-16 recalcs/s; scrolling ~9-40 ms/s, ~5-10 layouts/s. The budgets sit 3-5x above that: they catch a real regression, not noise.
// Frame times are reported in the test output for trend-watching but are not asserted.
const { test, expect, ready, wheelTo } = require('./fixtures');

const BUDGET = {
  idle:   { scriptMsPerS: 40, layoutsPerS: 8, styleRecalcsPerS: 40 },
  scroll: { scriptMsPerS: 90, layoutsPerS: 25, styleRecalcsPerS: 80 },
  maxLongTaskMs: 1200,          // a single main-thread block this long is visible as a freeze (software rendering is slow, so generous)
};

async function metrics(cdp) {
  return Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(m => [m.name, m.value]));
}
async function measure(page, cdp, fn, ms) {
  await page.evaluate(() => {
    window.__lt = []; window.__ft = []; let l = performance.now();
    try { new PerformanceObserver(es => es.getEntries().forEach(e => window.__lt.push(e.duration))).observe({ entryTypes: ['longtask'] }); } catch (e) {}
    (function f(t) { window.__ft.push(t - l); l = t; requestAnimationFrame(f); })(l);
  });
  const a = await metrics(cdp), t0 = Date.now();
  await fn(); await page.waitForTimeout(ms);
  const s = (Date.now() - t0) / 1000, b = await metrics(cdp);
  const d = k => (b[k] - a[k]) / s;
  const lt = await page.evaluate(() => window.__lt), ft = (await page.evaluate(() => window.__ft)).slice(3).sort((x, y) => x - y);
  return {
    seconds: +s.toFixed(1), scriptMsPerS: +(d('ScriptDuration') * 1000).toFixed(1), layoutsPerS: +d('LayoutCount').toFixed(1),
    styleRecalcsPerS: +d('RecalcStyleCount').toFixed(1), longTasks: lt.length, longTasksPerS: +(lt.length / s).toFixed(2), maxLongTaskMs: Math.round(Math.max(0, ...lt)),
    frameP50: Math.round(ft[Math.floor(ft.length * 0.5)] || 0), frameP95: Math.round(ft[Math.floor(ft.length * 0.95)] || 0),
  };
}

test('main-thread work stays inside budget (idle and while scrolling)', async ({ page, context }) => {
  await page.goto('/?fx=full');
  await ready(page);
  await page.waitForTimeout(5000);   // intros finish
  const cdp = await context.newCDPSession(page); await cdp.send('Performance.enable');

  const idle = await measure(page, cdp, async () => {}, 4000);
  const scroll = await measure(page, cdp, async () => { await wheelTo(page, 3200, { step: 120, gap: 25, max: 400 }); }, 500);
  const idleMid = await measure(page, cdp, async () => {}, 3000);
  console.log('PERF idle      ', JSON.stringify(idle));
  console.log('PERF scroll    ', JSON.stringify(scroll));
  console.log('PERF idle (mid)', JSON.stringify(idleMid));
  test.info().annotations.push({ type: 'perf', description: JSON.stringify({ idle, scroll, idleMid }) });

  for (const [label, m, b] of [['idle top', idle, BUDGET.idle], ['idle mid-page', idleMid, BUDGET.idle], ['scrolling', scroll, BUDGET.scroll]]) {
    expect(m.scriptMsPerS, `${label}: script ms/s`).toBeLessThan(b.scriptMsPerS);
    expect(m.layoutsPerS, `${label}: layouts/s`).toBeLessThan(b.layoutsPerS);
    expect(m.styleRecalcsPerS, `${label}: style recalcs/s`).toBeLessThan(b.styleRecalcsPerS);
    expect(m.maxLongTaskMs, `${label}: longest main-thread block`).toBeLessThan(BUDGET.maxLongTaskMs);
  }
  // (long-task COUNT and frame times depend on the GPU, so they are reported above but not asserted)
});

test('a tier forced with ?fx= is never changed by scrolling', async ({ page }) => {
  await page.goto('/?fx=off');           // forced: governor disabled, tier must stay put
  await ready(page);
  await wheelTo(page, 1800, { step: 120, gap: 20 });
  expect(await page.evaluate(() => window.__crtWarpTier())).toBe('off');
});
