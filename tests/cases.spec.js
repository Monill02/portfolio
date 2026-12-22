// Case studies: one steady window. Only the content and the video change from case to case.
const { test, expect, ready } = require('./fixtures');

const goTo = async (page, id) => { await page.evaluate(i => __scrollFeel.goTo(i), id); await page.waitForFunction(() => !__scrollFeel.state().moving, null, { timeout: 20_000 }); };
// position and visibility of everything that must never change
const structure = page => page.evaluate(() => {
  const card = document.querySelector('[data-cs-card]');
  return [card, ...card.querySelectorAll('[data-cs-box],[data-cs-nav],[data-hud-screen],[data-cs-tree] > [data-anim]')].map(e => { const r = e.getBoundingClientRect(), cs = getComputedStyle(e); return [r.x, r.y, r.width, r.height].map(Math.round).join(',') + ' ' + cs.visibility + ' ' + (+cs.opacity > 0.99); });
});

test('from case to case the window holds perfectly still while its content changes', async ({ page }) => {
  test.setTimeout(150_000);
  await page.goto('/?fx=off'); await ready(page); await page.waitForTimeout(1500);
  await goTo(page, 'hero-case'); await expect.poll(async () => (await structure(page)).filter(b => !/visible true$/.test(b)), { message: 'the window has opened', timeout: 40_000 }).toEqual([]);
  await page.waitForTimeout(3000);
  const before = await structure(page);
  // watch every frame of the way through all three cases and back
  await page.evaluate(() => {
    const card = window.__card = document.querySelector('[data-cs-card]'), els = [card, ...card.querySelectorAll('[data-cs-box],[data-cs-nav],[data-hud-screen]')];
    const look = () => els.map(e => { const cs = getComputedStyle(e); return e.offsetWidth + 'x' + e.offsetHeight + cs.visibility + cs.opacity + cs.borderTopColor; }).join('|');
    const first = look(); window.__changed = 0; window.__dark = 0; window.__frames = 0;
    (function f() { window.__frames++; if (look() !== first) window.__changed++; const v = [...card.querySelectorAll('[data-cs-video]')]; if (!v.some(x => +getComputedStyle(x).opacity > 0.99)) window.__dark++; requestAnimationFrame(f); })();
  });
  for (const [id, n, title] of [['case-2', 1, 'Enabling customers'], ['case-3', 2, 'AI Operating system'], ['case-2', 1, 'Enabling customers'], ['hero-case', 0, 'Wealth Management']]) {
    await goTo(page, id); await page.waitForFunction(() => !document.querySelector('[data-out]'), null, { timeout: 15_000 }); await page.waitForTimeout(1500);
    expect(await structure(page), `the window at ${id}`).toEqual(before);
    const s = await page.evaluate(() => {
      const card = document.querySelector('[data-cs-card]'), seen = sel => [...card.querySelectorAll(sel)].map((e, i) => [i, e]).filter(([, e]) => +getComputedStyle(e).opacity > 0.99 && getComputedStyle(e).visibility === 'visible').map(([i]) => i);
      const on = [...card.querySelectorAll('[data-cs-layer][data-on="true"]')];
      return { title: on.map(e => e.innerText).join(' '), vids: seen('[data-cs-video]'), layers: seen('[data-cs-layer]').length, same: card === window.__card, stuck: on.flatMap(l => [...l.querySelectorAll('*')]).filter(e => getComputedStyle(e).opacity === '0').length };
    });
    expect(s.title).toContain(title); expect(s.vids, 'one video on show, the right one').toEqual([n]);
    expect(s.layers, 'one case on show').toBe(5); expect(s.same, 'the same window element').toBe(true); expect(s.stuck, 'nothing left invisible').toBe(0);
  }
  const w = await page.evaluate(() => ({ changed: __changed, dark: __dark, frames: __frames }));
  expect(w.frames).toBeGreaterThan(50); expect(w.changed, 'frames in which the window changed').toBe(0); expect(w.dark, 'frames without a video').toBe(0);
  expect(page.problems).toEqual([]);
});

for (const [w, h] of [[1440, 900], [1280, 720], [1920, 1080]]) test(`the window clears the nav and fits the screen (${w} x ${h})`, async ({ page }) => {
  await page.setViewportSize({ width: w, height: h });
  await page.goto('/?fx=off'); await ready(page); await page.waitForTimeout(1500);
  for (const id of ['hero-case', 'case-3']) {
    await goTo(page, id); await page.waitForTimeout(500);
    const r = await page.evaluate(() => { const b = document.querySelector('[data-cs-card]').getBoundingClientRect(); return { top: b.top, bottom: b.bottom }; });
    expect(r.top, id).toBeGreaterThan(45); expect(r.bottom, id).toBeLessThan(h);
    expect(r.bottom - r.top, 'and makes use of it').toBeGreaterThan(h * 0.72);
  }
});

test('old text leaves to the left, new text arrives from the left, boxes follow, nothing fades', async ({ page }) => {
  await page.goto('/?fx=off'); await ready(page); await page.waitForTimeout(1500);
  await goTo(page, 'hero-case');
  await expect.poll(async () => (await structure(page)).filter(b => !/visible true$/.test(b)), { timeout: 40_000 }).toEqual([]); await page.waitForTimeout(3000);
  const log = await page.evaluate(async () => {
    const card = document.querySelector('[data-cs-card]'), stack = card.querySelectorAll('[data-cs-tree] [data-cs-stack]')[0], L = [...stack.querySelectorAll('[data-cs-layer]')];
    const row = i => L[i].querySelectorAll('[data-anim]')[1], shown = i => { const e = row(i), c = getComputedStyle(e); if (c.visibility === 'hidden') return 0; const m = c.clipPath.match(/^inset\(\S+ ([\d.]+)%/); return m ? 100 - m[1] : 100; };
    const out = []; let faded = 0; scrollTo(0, __scrollFeel.collect().find(s => s.id === 'case-2').y);
    for (let i = 0; i < 400; i++) { await new Promise(r => requestAnimationFrame(r)); out.push([shown(0), shown(1)]); if (L.some(l => [l, ...l.querySelectorAll('[data-anim]')].some(e => getComputedStyle(e).opacity !== '1'))) faded++; if (out.length > 5 && shown(0) === 0 && shown(1) === 100 && !card.querySelector('[data-out]')) break; }
    return { out, faded, text: row(1).innerText };
  });
  const a = log.out.map(x => x[0]), b = log.out.map(x => x[1]);
  expect(a.every((v, i) => !i || v <= a[i - 1]), `old line only ever shrinks: ${a}`).toBe(true); expect(b.every((v, i) => !i || v >= b[i - 1]), `new line only ever grows: ${b}`).toBe(true);
  expect(a.some(v => v > 0 && v < 100) || b.some(v => v > 0 && v < 100), 'seen partway').toBe(true);
  expect(a[a.length - 1]).toBe(0); expect(b[b.length - 1]).toBe(100); expect(log.out.some(([x, y]) => x > 0 && y > 0), 'never both at once').toBe(false);
  expect(log.faded).toBe(0); expect(log.text).toContain('Increase the NPS score');
});

test('racing back and forth ends clean on the last case', async ({ page }) => {
  await page.goto('/?fx=off'); await ready(page); await page.waitForTimeout(1500);
  await goTo(page, 'hero-case'); await page.waitForTimeout(5000);
  await page.evaluate(async () => { const y = Object.fromEntries(__scrollFeel.collect().map(s => [s.id, s.y])); for (const id of ['case-2', 'case-3', 'case-2', 'hero-case', 'case-3']) { scrollTo(0, y[id]); await new Promise(r => setTimeout(r, 350)); } });
  await page.waitForTimeout(6000);
  const s = await page.evaluate(() => { const c = document.querySelector('[data-cs-card]'), all = [...c.querySelectorAll('[data-cs-layer] [data-anim],[data-cs-layer] [data-rv]')];
    return { out: c.querySelectorAll('[data-out]').length, clipped: all.filter(e => e.style.clipPath || e.style.visibility).length, on: [...c.querySelectorAll('[data-cs-layer]')].filter(e => getComputedStyle(e).visibility === 'visible').map(e => [...e.parentElement.children].indexOf(e)),
      wrong: all.flatMap(e => [e, ...e.querySelectorAll('*')]).filter(e => e.__scr && [...e.__scr.vis.textContent].join('') !== e.__scr.text).length }; });
  expect(s).toEqual({ out: 0, clipped: 0, on: [2, 2, 2, 2, 2], wrong: 0 });
});

test('switching while the window is still opening leaves nothing half drawn', async ({ page }) => {
  await page.goto('/?fx=off'); await ready(page); await page.waitForTimeout(1500);
  await goTo(page, 'hero-case'); await page.waitForTimeout(700); await goTo(page, 'case-2'); await page.waitForTimeout(3500);
  expect(await page.evaluate(() => { const c = document.querySelector('[data-cs-card]'); return [...c.querySelectorAll('[data-cs-nav],[data-hud-screen],[data-hud-arm],[data-cs-layer][data-on="true"],[data-cs-layer][data-on="true"] *')].filter(e => getComputedStyle(e).opacity === '0').length + c.querySelectorAll('[data-cs-edge]').length; })).toBe(0);
});
