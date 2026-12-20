/* CRT glass — the computer screen's treatment laid over the whole landing page, like looking at it on an old monitor.
   One fixed, click-through WebGL layer above the page (the page itself is untouched; the old grain stays underneath).
   The curve is suggested by the glass, not by bending the content: scanlines, the aperture grille and the phosphor
   cells follow a barrel-bent copy of the screen, the glow falls off along the bulge, the corners darken and round
   off behind a bezel shadow. Same ingredients and colours as the computer screen (computer-entrance.js FRAG):
   warm phosphor wash, pixel dispersion that shimmers at 10 fps, scanlines that thin on bright parts, a slow refresh
   band, window reflection + sheen + smudge + dust on the glass, and a faint 55 Hz flicker.
   Output is premultiplied: darkening = black at some alpha, light = warm white at some alpha, so no blend modes. */
(() => {
  if (window.__crtGlass) return; window.__crtGlass = true;
  const CFG = {
    bend: 0.045,          // barrel curve of the glass (computer screen: 0.055)
    radius: 26,           // px: rounded screen corners
    bezel: 30,            // px: how far the bezel's shade reaches into the picture
    scanPeriod: 3,        // px between scanlines
    scan: 0.15,           // scanline darkness
    grille: 0.025,        // aperture grille darkness
    vignette: 0.26,       // dark falloff towards the corners
    wash: 0.045,          // phosphor glow in the middle of the tube
    grain: 0.028,         // pixel dispersion strength
    cell: 3,              // px: phosphor cell size
    band: 0.022,          // refresh band
    refl: 1.0,            // glass reflections
    flicker: 0.012,
    fadeMs: 700,          // fades in as the page tunes in after the computer
    maxDpr: 2,
  };
  const rm = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);

  const style = document.createElement('style');
  style.textContent = `#crt-glass{position:fixed;inset:0;width:100vw;height:100vh;pointer-events:none;z-index:400;opacity:0;transition:opacity ${CFG.fadeMs}ms steps(7);}
#crt-glass.on{opacity:1;}
html.ce-on #crt-glass{opacity:0;transition:none;}
@media print{#crt-glass{display:none;}}`;
  document.head.appendChild(style);

  const VERT = `attribute vec2 p; void main(){ gl_Position = vec4(p, 0.0, 1.0); }`;
  const FRAG = `precision highp float;
uniform vec2 uRes; uniform float uDpr, uTime, uBend, uRad, uBezel, uScanP, uScan, uGrille, uVig, uWash, uGrain, uCell, uBand, uRefl, uFlick;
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
  float dEdge = sdRB(px - 0.5 * uRes, 0.5 * uRes, uRad);                        // < 0 inside the screen
  float outside = smoothstep(-0.8, 0.8, dEdge);
  float dark = 0.0, light = 0.0;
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
  dark += 0.3 * (1.0 - smoothstep(0.0, uBezel, -dEdge)) * (1.0 - smoothstep(0.0, uBezel, -dEdge));
  // reflections on the glass: a window up left, a broad sheen, a smudge and specks of dust
  vec2 rp = c * vec2(uRes.x / uRes.y, 1.0);
  float asp = uRes.x / uRes.y;
  float smudge = vn(rp * 4.0 + 3.1) * (0.4 + 0.6 * vn(rp * 13.0 + 7.7));
  float win = 1.0 - smoothstep(0.0, 0.07, sdRB(rp - vec2(-0.2 * asp, -0.26), vec2(0.15, 0.1), 0.025));
  win *= 0.55 + 0.45 * step(0.012, abs(rp.x + 0.2 * asp));
  float sheen = smoothstep(0.85, 0.0, length(c - vec2(-0.38, -0.5)));
  float dust = step(0.9985, h12(floor(px / 2.0) + 11.0));
  light += uRefl * (win * (0.03 + 0.05 * smudge) + sheen * (0.02 + 0.04 * smudge) + smudge * 0.01 + dust * 0.06);
  // a faint 55 Hz flicker, like the tube
  dark += uFlick * (0.5 + 0.5 * sin(uTime * 55.0));
  dark = clamp(dark, 0.0, 0.92); light = clamp(light, 0.0, 0.3);
  vec3 lc = vec3(1.0, 0.95, 0.86);                                            // aged white phosphor, as on the computer
  float a = clamp(dark + light, 0.0, 1.0);
  vec4 col = vec4(lc * light, a);
  // outside the rounded screen: the bezel, solid
  col = mix(col, vec4(0.0, 0.0, 0.0, 1.0), outside);
  gl_FragColor = col;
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
    ['uRes', 'uDpr', 'uTime', 'uBend', 'uRad', 'uBezel', 'uScanP', 'uScan', 'uGrille', 'uVig', 'uWash', 'uGrain', 'uCell', 'uBand', 'uRefl', 'uFlick'].forEach(n => (U[n] = gl.getUniformLocation(prog, n)));
    gl.uniform1f(U.uBend, CFG.bend); gl.uniform1f(U.uScanP, CFG.scanPeriod); gl.uniform1f(U.uScan, CFG.scan);
    gl.uniform1f(U.uGrille, CFG.grille); gl.uniform1f(U.uVig, CFG.vignette); gl.uniform1f(U.uWash, CFG.wash);
    gl.uniform1f(U.uGrain, CFG.grain); gl.uniform1f(U.uCell, CFG.cell); gl.uniform1f(U.uBand, CFG.band);
    gl.uniform1f(U.uRefl, CFG.refl); gl.uniform1f(U.uFlick, rm ? 0 : CFG.flicker);
    cv.addEventListener('webglcontextlost', e => { e.preventDefault(); cancelAnimationFrame(raf); });
    cv.addEventListener('webglcontextrestored', () => { setup(); size(); loop(); });
    document.body.appendChild(cv);
    return true;
  }
  function size() {
    dpr = Math.min(CFG.maxDpr, window.devicePixelRatio || 1);
    w = innerWidth; h = innerHeight;
    cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
    gl.viewport(0, 0, cv.width, cv.height);
    gl.uniform2f(U.uRes, w, h); gl.uniform1f(U.uDpr, dpr);
    const small = w < 640;
    gl.uniform1f(U.uRad, small ? 14 : CFG.radius); gl.uniform1f(U.uBezel, small ? 24 : CFG.bezel);
    draw(performance.now());
  }
  function draw(now) { gl.uniform1f(U.uTime, rm ? 0 : (now - t0) / 1000); gl.drawArrays(gl.TRIANGLES, 0, 6); }
  let last = 0;
  function loop(now) {
    raf = requestAnimationFrame(loop);
    if (document.hidden || rm) return;
    if (now - last < 1000 / 30) return;            // 30 fps is plenty for shimmer, band and flicker
    last = now; draw(now);
  }
  function show() { if (cv) cv.classList.add('on'); }

  const boot = () => {
    if (!document.body) return requestAnimationFrame(boot);
    if (!setup()) return;
    size(); addEventListener('resize', size);
    if (!rm) loop(performance.now());
    // with the computer entrance: tune in as the page is revealed; otherwise straight away
    if (window.__computerHold) addEventListener('computer:release', show, { once: false }); else requestAnimationFrame(show);
    addEventListener('computer:release', show);
  };
  boot();
})();
