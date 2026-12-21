/* CRT glass — the computer screen's treatment laid over the whole landing page, like looking at it on an old monitor.
   One fixed, click-through WebGL layer above the page (the page itself is untouched; the old grain stays underneath).
   The curve is suggested by the glass, not by bending the content: scanlines, the aperture grille and the phosphor
   cells follow a barrel-bent copy of the screen, and the picture falls away into warm brown along a bowed edge —
   sides bulging, corners pulling in — so the glass reads as a deep, curved tube (no bezel, no reflections).
   Same ingredients and colours as the computer screen (computer-entrance.js FRAG): warm phosphor wash, pixel
   dispersion that shimmers at 10 fps, scanlines, a slow refresh band, faint dust, and a 55 Hz flicker.
   Output is premultiplied: darkening = black at some alpha, light = warm white at some alpha, so no blend modes. */
(() => {
  if (window.__crtGlass) return; window.__crtGlass = true;
  const CFG = {
    bend: 0.045,          // barrel curve of the glass (computer screen: 0.055)
    depthBend: 0.05,      // how strongly the dark edge bows (tube depth): sides bulge, corners pull in
    depth: 0.66,          // darkness at the very edge of the tube
    depthW: 0.05,         // reach of the edge falloff, as a share of the short side
    edgeTint: [0.1, 0.055, 0.02], // the falloff goes warm brown, not black (amber tube, as in the reference)
    scanPeriod: 3,        // px between scanlines
    scan: 0.15,           // scanline darkness
    grille: 0.025,        // aperture grille darkness
    vignette: 0.26,       // dark falloff towards the corners
    wash: 0.045,          // phosphor glow in the middle of the tube
    grain: 0.028,         // pixel dispersion strength
    cell: 3,              // px: phosphor cell size
    band: 0.022,          // refresh band
    refl: 0.0,            // glass reflections (off: no window or sheen on the glass)
    flicker: 0.012,
    fadeMs: 700,          // fades in as the page tunes in after the computer
    maxDpr: 1.5,          // render scale cap: scanlines and cells are 3 css px, so 1.5x keeps them smooth at a 44% cheaper fill than 2x
    maxDprSlow: 1,        // when the warp governor has stepped down to 'off' (a weak or touch device)
  };
  const rm = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);

  const style = document.createElement('style');
  style.textContent = `#crt-glass{position:fixed;inset:0;width:100vw;height:100vh;pointer-events:none;z-index:400;opacity:0;transition:opacity ${CFG.fadeMs}ms steps(7);}
#crt-glass.on{opacity:1;}
html.ce-on #crt-glass{opacity:0;transition:none;}
/* diving into the computer: the glass comes on over the 3D screen (opacity set by computer-entrance.js), and stays
   on top until the entrance has gone, so the same layer carries straight on over the page */
html.ce-dive #crt-glass{z-index:2147483002;}
html.ce-on.ce-dive #crt-glass{opacity:var(--ce-glass,0);transition:none;}
@media print{#crt-glass{display:none;}}`;
  document.head.appendChild(style);

  const VERT = `attribute vec2 p; void main(){ gl_Position = vec4(p, 0.0, 1.0); }`;
  const FRAG = `precision highp float;
uniform vec2 uRes; uniform vec3 uTint; uniform float uDpr, uTime, uBend, uDBend, uDepth, uDepthW, uScanP, uScan, uGrille, uVig, uWash, uGrain, uCell, uBand, uRefl, uFlick;
float h12(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h12(i), h12(i + vec2(1.0, 0.0)), f.x), mix(h12(i + vec2(0.0, 1.0)), h12(i + vec2(1.0, 1.0)), f.x), f.y); }
float sdRB(vec2 p, vec2 b, float r){ vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
void main(){
  vec2 px = vec2(gl_FragCoord.x, uRes.y * uDpr - gl_FragCoord.y) / uDpr;     // css px, top-left origin
  vec2 c = px / uRes - 0.5;
  // the glass: same per-axis bow as the computer screen, so lines near the edges bend and the corners swell
  vec2 b = c * (1.0 + uBend * vec2(4.0 * c.y * c.y, 4.0 * c.x * c.x));
  vec2 bp = (b + 0.5) * uRes;                                                  // bent css px
  float dark = 0.0, light = 0.0;
  // depth: the picture sits on a curved tube, so light falls away towards every edge along a bowed shape —
  // the sides bulge out, the corners pull in — and the falloff takes a warm brown cast instead of going black
  vec2 db = c * (1.0 + uDBend * vec2(4.0 * c.y * c.y, 4.0 * c.x * c.x));
  float m = min(uRes.x, uRes.y);
  // sides carry the full depth; the top and bottom edges (where the nav sits) take a thinner, softer shade;
  // where they meet, the shades multiply, so the corners stay darkest
  vec2 dEdge = 0.5 * uRes - abs(db * uRes);                                     // px to the bowed edge, per axis
  float ex = 1.0 - smoothstep(0.0, uDepthW * m, dEdge.x);
  float ey = 1.0 - smoothstep(0.0, uDepthW * m * 0.55, dEdge.y);
  ex = ex * ex * ex; ey = ey * ey * ey * 0.7;
  float depth = uDepth * (1.0 - (1.0 - ex) * (1.0 - ey));
  depth += 0.28 * uDepth * smoothstep(0.55, 1.5, length(db * 2.0));             // a broad falloff to the corners

  // scanlines (thinner where the page is bright is impossible to know here, so a steady, gentle line) + grille
  float scan = 0.5 + 0.5 * sin(bp.y * 6.28318 / uScanP);
  dark += uScan * scan;
  dark += uGrille * (0.5 + 0.5 * sin(bp.x * 6.28318 / uScanP));
  // phosphor wash: brightest in the middle, falling off along the bulge
  float rr = length(b * vec2(1.0, 1.1) * 2.0);
  light += uWash * (1.0 - smoothstep(0.0, 1.3, rr));
  // pixel dispersion: every phosphor cell a little different, shimmering at 10 fps
  vec2 cell = floor(bp / uCell);
  float fr = floor(uTime * 10.0);
  float g = mix(h12(cell + fr * 0.71), h12(cell * 1.37 + 5.0), 0.4) - 0.5;
  light += max(g, 0.0) * uGrain * 2.0; dark += max(-g, 0.0) * uGrain * 2.0;
  // slow refresh band drifting down the glass
  float roll = 1.0 - smoothstep(0.0, 0.09, abs(fract(b.y * 0.5 - uTime * 0.05 + 0.5) - 0.5));
  light += uBand * roll;
  // curved dark falloff to the corners, and the bezel's shade just inside the edge
  dark += uVig * smoothstep(0.62, 1.45, length(b * 2.0));
  // faint smudge and dust on the glass (window reflection and sheen removed)
  vec2 rp = c * vec2(uRes.x / uRes.y, 1.0);
  float asp = uRes.x / uRes.y;
  float smudge = vn(rp * 4.0 + 3.1) * (0.4 + 0.6 * vn(rp * 13.0 + 7.7));
  float dust = step(0.9985, h12(floor(px / 2.0) + 11.0));
  light += uRefl * (smudge * 0.01 + dust * 0.06);
  // a faint 55 Hz flicker, like the tube
  dark += uFlick * (0.5 + 0.5 * sin(uTime * 55.0));
  dark = clamp(dark, 0.0, 0.92); light = clamp(light, 0.0, 0.3); depth = clamp(depth, 0.0, 0.9);
  vec3 lc = vec3(1.0, 0.95, 0.86);                                            // aged white phosphor, as on the computer
  // premultiplied: the page shows through by (1 - a); scanlines etc. darken to black, the depth to warm brown
  float a = clamp(dark + light + depth, 0.0, 1.0);
  gl_FragColor = vec4(lc * light + uTint * depth, a);
}`;

  let cv = null, gl = null, prog = null, U = {}, raf = 0, t0 = performance.now(), w = 0, h = 0, dpr = 1;

  function setup() {
    cv = document.createElement('canvas'); cv.id = 'crt-glass'; cv.setAttribute('aria-hidden', 'true');
    gl = cv.getContext('webgl', { premultipliedAlpha: true, alpha: true, antialias: false, powerPreference: 'low-power' });
    if (!gl) return false;
    const sh = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { console.warn('[crt-glass]', gl.getShaderInfoLog(s)); return null; } return s; };
    const vs = sh(gl.VERTEX_SHADER, VERT), fs = sh(gl.FRAGMENT_SHADER, FRAG); if (!vs || !fs) return false;
    prog = gl.createProgram(); gl.attachShader(prog, vs); gl.attachShader(prog, fs); gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return false;
    gl.useProgram(prog);
    const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, 'p'); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    ['uRes', 'uTint', 'uDpr', 'uTime', 'uBend', 'uDBend', 'uDepth', 'uDepthW', 'uScanP', 'uScan', 'uGrille', 'uVig', 'uWash', 'uGrain', 'uCell', 'uBand', 'uRefl', 'uFlick'].forEach(n => (U[n] = gl.getUniformLocation(prog, n)));
    gl.uniform1f(U.uBend, CFG.bend); gl.uniform1f(U.uDBend, CFG.depthBend); gl.uniform1f(U.uDepth, CFG.depth);
    gl.uniform1f(U.uDepthW, CFG.depthW); gl.uniform3f(U.uTint, CFG.edgeTint[0], CFG.edgeTint[1], CFG.edgeTint[2]); gl.uniform1f(U.uScanP, CFG.scanPeriod); gl.uniform1f(U.uScan, CFG.scan);
    gl.uniform1f(U.uGrille, CFG.grille); gl.uniform1f(U.uVig, CFG.vignette); gl.uniform1f(U.uWash, CFG.wash);
    gl.uniform1f(U.uGrain, CFG.grain); gl.uniform1f(U.uCell, CFG.cell); gl.uniform1f(U.uBand, CFG.band);
    gl.uniform1f(U.uRefl, CFG.refl); gl.uniform1f(U.uFlick, rm ? 0 : CFG.flicker);
    cv.addEventListener('webglcontextlost', e => { e.preventDefault(); cancelAnimationFrame(raf); });
    cv.addEventListener('webglcontextrestored', () => {
      // rebuild on a fresh canvas and drop the dead one (otherwise a second glass layer would be stacked on the page)
      const was = cv, on = was.classList.contains('on'); was.remove();
      if (!setup()) return;
      if (on) show();
      size(); applyBend(); cancelAnimationFrame(raf); loop(performance.now());
    });
    document.body.appendChild(cv);
    return true;
  }
  function size() {
    const slow = typeof window.__crtWarpTier === 'function' && window.__crtWarpTier() === 'off';
    dpr = Math.min(slow ? CFG.maxDprSlow : CFG.maxDpr, window.devicePixelRatio || 1);
    w = innerWidth; h = innerHeight;
    cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
    gl.viewport(0, 0, cv.width, cv.height);
    gl.uniform2f(U.uRes, w, h); gl.uniform1f(U.uDpr, dpr);
    draw(performance.now());
  }
  function draw(now) { gl.uniform1f(U.uTime, rm ? 0 : (now - t0) / 1000); gl.drawArrays(gl.TRIANGLES, 0, 6); }
  let last = 0;
  function loop(now) {
    raf = requestAnimationFrame(loop);
    if (document.hidden || rm) return;
    // the glass is invisible while the entrance holds the page (it comes back with the dive), so don't draw it then
    const rc = document.documentElement.classList; if (rc.contains('ce-on') && !rc.contains('ce-dive')) return;
    if (now - last < 1000 / 30) return;            // 30 fps is plenty for shimmer, band and flicker
    last = now; draw(now);
  }
  let warped = false, diveK = 0, wasSlow = false;
  // the curve the glass should have now: none when the page itself is bent by crt-warp.js, the dive's curve while diving in
  function applyBend() {
    if (!gl) return;
    const k = diveK > 0 && !warped ? diveK : warped ? 0 : CFG.bend, kd = diveK > 0 && !warped ? diveK : warped ? 0 : CFG.depthBend;
    gl.uniform1f(U.uBend, k); gl.uniform1f(U.uDBend, kd); draw(performance.now());
  }
  function show() { if (cv) cv.classList.add('on'); }

  const boot = () => {
    if (!document.body) return requestAnimationFrame(boot);
    if (!setup()) return;
    size(); addEventListener('resize', size);
    // when crt-warp.js bends the whole page, the glass is bent with it: drop its own curve so it isn't bent twice
    addEventListener('crt:warp', e => { warped = !!(e.detail && e.detail.k > 0); diveK = 0; applyBend(); const slow = window.__crtWarpTier && window.__crtWarpTier() === 'off'; if (slow !== wasSlow) { wasSlow = slow; size(); } });
    // the dive into the computer: bend the glass like the page's warp will (same curve, applied the same way),
    // so nothing shifts when the warp takes over
    addEventListener('computer:dive', () => { const k = window.__crtWarpK; if (k > 0) { diveK = k; applyBend(); } });
    if (!rm) loop(performance.now());
    // with the computer entrance: tune in as the page is revealed; otherwise straight away
    if (window.__computerHold) addEventListener('computer:release', show, { once: false }); else requestAnimationFrame(show);
    addEventListener('computer:release', show);
  };
  boot();
})();
