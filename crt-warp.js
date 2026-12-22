/* CRT warp — bends the whole rendered page like the curved glass of a tube, without touching any component.
   An SVG displacement filter on <html> (the root is the one element whose filter does not trap position:fixed
   children, so the nav, the glass and every fixed layer keep working). The displacement field is pinned to the
   viewport: content bulges as it scrolls under the screen, exactly like the computer screen's picture
   (same mapping as computer-entrance.js: each point samples from c * (1 + k * 4 * c.yx²)).
   Hit-testing is not bent: at strong curves a click near the corners lands up to k/2 of the screen away from what
   you see, so keep the curve subtle.
   TUNING: set to true for a small panel (bottom centre) with a slider to adjust the curve live; the value is
   remembered in that browser while tuning. Off: the curve is CFG.curve for everyone.
   OUTLINE: the picture ends in a clean curved edge with rounded corners; beyond it the screen is pitch black.
   QUALITY: this filter is the most expensive effect on the page (the browser re-filters the whole viewport on every
   scroll frame), so weaker machines get it at half quality: lite (2 taps) instead of full (4). The choice is made ONCE,
   here, from what the machine is, before the page shows, and never changes during a visit: a curve that switches itself
   off halfway down the page is far more noticeable than a slightly softer one. Every desktop has a curve. Touch screens
   use off: the glass layer's own curve (crt-glass.js) does the job there.
   Compare the three with ?fx=full | lite | off. */
(() => {
  if (window.__crtWarp) return; window.__crtWarp = true;
  const TUNING = false;   // the tuning slider; the curve was chosen at 0.035
  const CFG = { curve: 0.035, min: 0, max: 0.12, step: 0.005, mapW: 256, key: 'crt-curve',
    corner: 0.035,      // the picture's rounded corners, as a share of the short side
    soft: 1.2,          // px: anti-aliased edge of the picture
    // supersampling: the browser's displacement filter copies the nearest pixel, so on its own a bent line moves in
    // whole-pixel jumps (straight, step, straight). The page is bent once per offset below and the results averaged.
    // The offsets form a rook pattern: each axis gets four distinct quarter-pixel positions, so every line bends
    // continuously through each pixel step, like an analog picture.
    tiers: { full: [[-0.375, -0.125], [-0.125, 0.375], [0.125, -0.375], [0.375, 0.125]],
             lite: [[-0.25, 0.125], [0.25, -0.125]], off: [] } };
  const root = document.documentElement;
  // a machine without a real graphics chip, or with very few cores / little memory, gets the lighter version
  function weak() {
    if ((navigator.hardwareConcurrency || 8) <= 4 || (navigator.deviceMemory || 8) <= 4) return true;
    try {
      const gl = document.createElement('canvas').getContext('webgl'); if (!gl) return true;
      const inf = gl.getExtension('WEBGL_debug_renderer_info'), name = String(gl.getParameter(inf ? inf.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
      const lose = gl.getExtension('WEBGL_lose_context'); if (lose) lose.loseContext();
      return /swiftshader|llvmpipe|softpipe|software|basic render/i.test(name);
    } catch (e) { return false; }
  }
  const tier = (() => {
    const q = new URLSearchParams(location.search).get('fx');
    if (Object.keys(CFG.tiers).includes(q)) return q;
    return matchMedia('(pointer: coarse)').matches ? 'off' : weak() ? 'lite' : 'full';
  })();
  const taps = () => CFG.tiers[tier];
  window.__crtWarpTier = () => tier;
  const NS = 'http://www.w3.org/2000/svg';
  let k = CFG.curve;
  window.__crtWarpK = k;   // the computer entrance dives into a tube of exactly this curve
  // a value saved by the tuning slider applies only while tuning is on; otherwise every visitor gets CFG.curve
  if (TUNING) try { const v = parseFloat(localStorage.getItem(CFG.key)); if (isFinite(v)) k = Math.max(CFG.min, Math.min(CFG.max, v)); } catch (e) {}

  let svg = null, filt, img, disp, outline, vw = 0, vh = 0, on = false;

  function build() {
    svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('aria-hidden', 'true'); svg.setAttribute('width', '0'); svg.setAttribute('height', '0');
    svg.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden;pointer-events:none;';
    const T = taps().length;
    let fx = `<feFlood flood-color="rgb(128,128,128)" result="flat"></feFlood>`;
    for (let t = 0; t < T; t++) fx += `<feImage preserveAspectRatio="none" x="0" y="0" width="100" height="100" result="img${t}"></feImage>
      <feMerge result="field${t}"><feMergeNode in="flat"></feMergeNode><feMergeNode in="img${t}"></feMergeNode></feMerge>
      <feDisplacementMap in="SourceGraphic" in2="field${t}" scale="0" xChannelSelector="R" yChannelSelector="G" result="w${t}"></feDisplacementMap>`;
    // average the taps pairwise (arithmetic composite: k2·A + k3·B)
    let layer = 'w0';
    for (let t = 1; t < T; t++) { fx += `<feComposite in="${layer}" in2="w${t}" operator="arithmetic" k1="0" k2="${(t / (t + 1)).toFixed(4)}" k3="${(1 / (t + 1)).toFixed(4)}" k4="0" result="avg${t}"></feComposite>`; layer = 'avg' + t; }
    // the tube's outline: wherever the bend reaches past the page view, pitch black (end to end, no crevices)
    fx += `<feImage preserveAspectRatio="none" x="0" y="0" width="100" height="100" result="outline"></feImage>
      <feFlood flood-color="#000000" result="black"></feFlood>
      <feMerge><feMergeNode in="black"></feMergeNode><feMergeNode in="${layer}"></feMergeNode><feMergeNode in="outline"></feMergeNode></feMerge>`;
    svg.innerHTML = `<defs><filter id="crt-warp" filterUnits="userSpaceOnUse" primitiveUnits="userSpaceOnUse" color-interpolation-filters="sRGB" x="0" y="0" width="100" height="100">${fx}</filter></defs>`;
    document.body.appendChild(svg);
    filt = svg.querySelector('filter'); img = Array.from(svg.querySelectorAll('feImage')); disp = Array.from(svg.querySelectorAll('feDisplacementMap'));
    outline = img.pop();
  }

  // the displacement field for the current viewport and curve, encoded as an image (R = x, G = y, 0.5 = no shift)
  function field() {
    if (!svg) return;
    vw = innerWidth; vh = innerHeight;
    const W = CFG.mapW, H = Math.max(2, Math.round(W * vh / vw));
    const S = Math.ceil(k * Math.max(vw, vh)) + 4;           // largest shift is k/2 of the screen (+ the taps)
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const x = cv.getContext('2d'), id = x.createImageData(W, H), d = id.data;
    taps().forEach(([ox, oy], t) => {
      for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
        const cx = (i + 0.5) / W - 0.5, cy = (j + 0.5) / H - 0.5;
        const dx = cx * k * 4 * cy * cy * vw + ox, dy = cy * k * 4 * cx * cx * vh + oy;
        const o = (j * W + i) * 4;
        d[o] = Math.round(255 * (0.5 + dx / S)); d[o + 1] = Math.round(255 * (0.5 + dy / S)); d[o + 2] = 128; d[o + 3] = 255;
      }
      x.putImageData(id, 0, 0);
      img[t].setAttribute('href', cv.toDataURL('image/png'));
      img[t].setAttribute('width', vw); img[t].setAttribute('height', vh);
      disp[t].setAttribute('scale', S);
    });
    drawOutline();
    region(); place();
  }
  // black where a screen point would sample outside the page view, with rounded corners and a soft edge.
  // Drawn at full screen resolution so the edge stays crisp.
  function drawOutline() {
    const W = Math.round(vw), H = Math.round(vh), r = CFG.corner * Math.min(vw, vh);
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const x = cv.getContext('2d'), id = x.createImageData(W, H), d = id.data;
    const sd = (px, py) => {   // signed distance (px) of a source point to the page view's rounded rectangle
      const qx = Math.abs(px) - (vw / 2 - r), qy = Math.abs(py) - (vh / 2 - r);
      return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
    };
    for (let j = 0; j < H; j++) {
      const cy = (j + 0.5) / H - 0.5;
      for (let i = 0; i < W; i++) {
        const cx = (i + 0.5) / W - 0.5;
        const sx = cx * (1 + k * 4 * cy * cy) * vw, sy = cy * (1 + k * 4 * cx * cx) * vh;   // where this point samples
        // fast path: a point that samples well inside the page view's straight edges (where its rounded corner can't
        // reach) is fully clear. That is nearly every pixel, so the distance maths below only runs along the edge band.
        if (Math.abs(sx) < vw / 2 - r - CFG.soft && Math.abs(sy) < vh / 2 - r - CFG.soft) continue;
        const a = Math.max(0, Math.min(1, (sd(sx, sy) + CFG.soft) / (2 * CFG.soft)));
        d[(j * W + i) * 4 + 3] = Math.round(255 * a);
      }
    }
    x.putImageData(id, 0, 0);
    outline.setAttribute('href', cv.toDataURL('image/png'));
    outline.setAttribute('width', vw); outline.setAttribute('height', vh);
  }
  // the filter works on the visible screen only (plus a margin for the corners' reach), moving with the scroll:
  // a page-tall region exceeds GPU texture limits on long pages and renders blank, and costs far more
  function region() {}
  function place() {
    if (!svg) return;
    const m = Math.ceil(k * Math.max(vw, vh)) + 4, x = Math.round(scrollX), y = Math.round(scrollY);
    filt.setAttribute('x', x - m); filt.setAttribute('y', y - m); filt.setAttribute('width', vw + 2 * m); filt.setAttribute('height', vh + 2 * m);
    img.concat([outline]).forEach(im => { im.setAttribute('x', x); im.setAttribute('y', y); });
  }

  function apply() {
    const want = k > 0 && tier !== 'off' && !root.classList.contains('ce-on');
    if (want && !svg) { build(); field(); }
    if (want !== on) { on = want; root.style.filter = on ? 'url(#crt-warp)' : ''; }
    // the glass then needs no curve of its own: the warp bends it with everything else
    dispatchEvent(new CustomEvent('crt:warp', { detail: { k: on ? k : 0 } }));
  }

  let raf = 0;
  const onScroll = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; if (on) place(); }); };

  function panel() {
    if (!TUNING) return;
    try { if (sessionStorage.getItem('crt-tune-hidden') === '1') return; } catch (e) {}
    const p = document.createElement('div');
    p.setAttribute('role', 'region'); p.setAttribute('aria-label', 'CRT curve tuning');
    p.style.cssText = 'position:fixed;left:50%;bottom:16px;transform:translateX(-50%);z-index:450;display:flex;align-items:center;gap:12px;padding:10px 14px;background:#1c1c1c;border:1px solid #cf5c36;color:#ececec;font:13px/1 "Redaction",Georgia,serif;';
    p.innerHTML = `<label for="crt-curve" style="white-space:nowrap;">CRT curve</label>
      <input id="crt-curve" type="range" min="${CFG.min}" max="${CFG.max}" step="${CFG.step}" value="${k}" style="width:220px;accent-color:#cf5c36;">
      <output for="crt-curve" style="min-width:42px;font-variant-numeric:tabular-nums;">${k.toFixed(3)}</output>
      <button type="button" data-a="reset" style="background:none;border:1px solid #6d6d6d;color:#ececec;padding:4px 8px;font:inherit;cursor:pointer;">Reset</button>
      <button type="button" data-a="hide" aria-label="Hide tuning panel" style="background:none;border:1px solid #6d6d6d;color:#ececec;padding:4px 8px;font:inherit;cursor:pointer;">Hide</button>`;
    const r = p.querySelector('input'), out = p.querySelector('output');
    const set = v => { k = v; out.textContent = k.toFixed(3); try { localStorage.setItem(CFG.key, String(k)); } catch (e) {} field(); apply(); };
    r.addEventListener('input', () => set(parseFloat(r.value)));
    p.querySelector('[data-a="reset"]').addEventListener('click', () => { r.value = CFG.curve; set(CFG.curve); });
    p.querySelector('[data-a="hide"]').addEventListener('click', () => { p.remove(); try { sessionStorage.setItem('crt-tune-hidden', '1'); } catch (e) {} });
    document.body.appendChild(p);
  }

  function boot() {
    if (!document.body) return requestAnimationFrame(boot);
    if (tier !== 'off') { build(); field(); }
    apply(); panel();
    addEventListener('scroll', onScroll, { passive: true });
    // Rebuilding the displacement fields re-encodes several images, so a burst of resize events (dragging a window edge, a
    // phone's address bar sliding in and out while scrolling) is collapsed into one rebuild shortly after the last one.
    let rz = 0;
    addEventListener('resize', () => { clearTimeout(rz); rz = setTimeout(() => { rz = 0; field(); apply(); }, 150); });
    // off while the 3D computer is showing; on as the page tunes in
    new MutationObserver(apply).observe(root, { attributes: true, attributeFilter: ['class'] });
    window.__crtWarpSet = v => { k = v; window.__crtWarpK = v; field(); apply(); };
  }
  boot();
})();
