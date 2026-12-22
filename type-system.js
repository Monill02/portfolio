/* Type system for the landing page.
   Every text element on the page carries a role (data-ty="body", "h2", …). This file holds the scale, one set of
   tokens per role, and turns them into CSS that overrides the elements' own inline type styles.
   - data-ty="<role>"   desktop markup: uses the role's desktop size
   - data-tym="m"       mobile markup: uses the role's mobile size
   - data-tym="c"       compact mobile cards (the hero stat cards on a phone): mobile size × the compact factor
   - data-tyc="muted"   secondary text colour
   - data-tyg           text that glows on the CRT (glow strength token)
   Saved changes from the Type System page live in localStorage and arrive live through a BroadcastChannel or
   postMessage, so the landing page updates while you tune. */
(function () {
  if (window.TypeSystem) return;

  const CUTS = ['Redaction', 'Redaction 10', 'Redaction 20', 'Redaction 35', 'Redaction 50', 'Redaction 70', 'Redaction 100'];

  // fs = desktop px, fsm = mobile px, lh = line height (× size), ls = letter spacing (em), fw = 400 | 700
  const ROLES = [
    { id: 'display-xl', name: 'Display XL', use: 'Footer headline (“Let’s Talk”)', sample: 'Let’s Talk', ff: 'Redaction 50', fw: 400, fs: 92, fsm: 56, lh: 1, ls: 0 },
    { id: 'display', name: 'Display', use: 'Stat numbers, case study outcome', sample: '25+', ff: 'Redaction 35', fw: 700, fs: 84, fsm: 42, lh: 0.86, ls: -0.01 },
    { id: 'display-s', name: 'Display S', use: 'Stat words (Global Exp, Ex-Founder)', sample: 'Global Exp', ff: 'Redaction 35', fw: 700, fs: 72, fsm: 32, lh: 0.86, ls: -0.01 },
    { id: 'h1', name: 'Heading 1', use: 'Article titles, toolkit items', sample: 'Micro-interactions or Macro-distractors', ff: 'Redaction 35', fw: 400, fs: 38, fsm: 30, lh: 1.1, ls: -0.005 },
    { id: 'h2', name: 'Heading 2', use: 'Case study titles, testimonial names, window titles', sample: 'AI Operating system for SMBs and Legacy Companies', ff: 'Redaction 35', fw: 400, fs: 28, fsm: 15, lh: 1.15, ls: 0 },
    { id: 'statement', name: 'Statement', use: 'The bio in the centre screen', sample: 'I translate ambiguity for a living.', ff: 'Redaction 35', fw: 700, fs: 24, fsm: 14.5, lh: 1.2, ls: 0 },
    { id: 'h3', name: 'Heading 3', use: 'Case study goals tree, resume, toolkit header', sample: 'Build a wealth creation marketplace for investors', ff: 'Redaction 35', fw: 400, fs: 20, fsm: 13, lh: 1.2, ls: 0 },
    { id: 'body-l', name: 'Body L', use: 'Stat descriptions, testimonials, quotes, outcome captions', sample: 'Products shipped across Fintech, PharmaTech, PropertyTech, eCommerce, PMS and Web3', ff: 'Redaction', fw: 400, fs: 18, fsm: 13, lh: 1.27, ls: 0 },
    { id: 'body', name: 'Body', use: 'Stat rows, card notes, article excerpts, case study details', sample: 'I’ve made it my business to understand different businesses.', ff: 'Redaction', fw: 400, fs: 16, fsm: 13, lh: 1.3, ls: 0 },
    { id: 'label', name: 'Label', use: 'Tags, chips, footer links', sample: '0→1→$75Mn Acq', ff: 'Redaction 35', fw: 400, fs: 14, fsm: 11, lh: 1.3, ls: 0 },
    { id: 'caption', name: 'Caption', use: 'Small labels above content (“My superpower:”)', sample: 'My superpower:', ff: 'Redaction', fw: 400, fs: 12, fsm: 12, lh: 1.35, ls: 0 },
    { id: 'overline', name: 'Overline', use: 'Uppercase UI labels (↺ Computer)', sample: '↺ Computer', ff: 'Redaction', fw: 400, fs: 12, fsm: 12, lh: 1.2, ls: 0.08 },
  ];
  const GLOBALS = { compact: 0.75, muted: '#d4d4d4', glow: 1 };

  // A recommended starting point for readability over the CRT treatment (clean cuts for reading text, bigger
  // minimum sizes, brighter secondary text, softer glow). Applied only when chosen on the Type System page.
  const READABLE = {
    roles: {
      'statement': { ff: 'Redaction 20' },
      'h1': { ff: 'Redaction 20' }, 'h2': { ff: 'Redaction 20' }, 'h3': { ff: 'Redaction', fs: 20 },
      'body-l': { fs: 19, fsm: 14, lh: 1.3 }, 'body': { fs: 17, fsm: 14, lh: 1.35 },
      'label': { ff: 'Redaction', fs: 15, fsm: 12 }, 'caption': { fs: 13, fsm: 12.5 }, 'overline': { fs: 12.5 },
    },
    globals: { compact: 0.86, muted: '#e6e6e6', glow: 0.45 },
  };

  const KEY = 'pov2:type:v1';
  const clone = o => JSON.parse(JSON.stringify(o));
  const defaults = () => ({ roles: Object.fromEntries(ROLES.map(r => [r.id, { ff: r.ff, fw: r.fw, fs: r.fs, fsm: r.fsm, lh: r.lh, ls: r.ls }])), globals: clone(GLOBALS) });

  function merge(base, over) {
    const out = clone(base);
    if (!over) return out;
    Object.entries(over.roles || {}).forEach(([id, v]) => { if (out.roles[id]) Object.assign(out.roles[id], v); });
    Object.assign(out.globals, over.globals || {});
    return out;
  }
  // Rev 2 briefly carried a different bio (Statement) style that was rolled back; settings saved during it drop those values
  const REV = 3;
  function load() {
    try { const s = localStorage.getItem(KEY); if (!s) return null; const t = JSON.parse(s); if (t.rev === 2 && t.roles) delete t.roles.statement; return t; } catch (e) { return null; }
  }
  function save(t) { try { localStorage.setItem(KEY, JSON.stringify(Object.assign({}, t, { rev: REV }))); } catch (e) {} }

  const q = s => `'${String(s).replace(/'/g, '')}'`;
  function varsCSS(t) {
    const L = [];
    Object.entries(t.roles).forEach(([id, r]) => {
      L.push(`--ty-${id}-ff:${q(r.ff)};`, `--ty-${id}-fw:${r.fw};`, `--ty-${id}-fs:${r.fs}px;`, `--ty-${id}-fsm:${r.fsm}px;`, `--ty-${id}-lh:${r.lh};`, `--ty-${id}-ls:${r.ls}em;`);
    });
    const g = t.globals, a1 = (0.65 * g.glow).toFixed(3), a2 = (0.3 * g.glow).toFixed(3);
    L.push(`--ty-compact:${g.compact};`, `--ty-muted:${g.muted};`, `--ty-glow:${g.glow > 0 ? `0 0 1.5px rgba(255,255,255,${a1}), 0 0 8px rgba(255,255,255,${a2})` : 'none'};`);
    return `:root{${L.join('')}}`;
  }
  function rulesCSS() {
    const R = ROLES.map(({ id }) => {
      const sel = `[data-ty="${id}"]`;
      const size = id === 'display-xl'
        ? `clamp(calc(var(--ty-${id}-fs) * 0.61), 5.4vw, var(--ty-${id}-fs))`   // the footer headline stays fluid
        : `var(--ty-${id}-fs)`;
      return `${sel}{font-family:var(--ty-${id}-ff),'Redaction',Georgia,serif!important;font-weight:var(--ty-${id}-fw)!important;font-size:${size}!important;line-height:var(--ty-${id}-lh)!important;letter-spacing:var(--ty-${id}-ls)!important;}`
        + `${sel}[data-tym="m"]{font-size:var(--ty-${id}-fsm)!important;}`
        + `${sel}[data-tym="c"]{font-size:calc(var(--ty-${id}-fsm) * var(--ty-compact))!important;}`;
    });
    R.push(`[data-tyc="muted"]{color:var(--ty-muted)!important;}`, `[data-tyg]{text-shadow:var(--ty-glow)!important;}`);
    return R.join('\n');
  }

  let tokens = merge(defaults(), load());
  const varsEl = document.createElement('style'); varsEl.id = 'ty-vars';
  const rulesEl = document.createElement('style'); rulesEl.id = 'ty-rules'; rulesEl.textContent = rulesCSS();
  const mount = () => { const h = document.head || document.documentElement; if (!rulesEl.parentNode) h.appendChild(rulesEl); if (!varsEl.parentNode) h.appendChild(varsEl); };
  varsEl.textContent = varsCSS(tokens); mount();
  if (!document.head) document.addEventListener('DOMContentLoaded', mount, { once: true });

  // The glitch text keeps every letter in a box of the width it measured; re-measure after the type changes.
  let reprepT = 0;
  function reprep() {
    clearTimeout(reprepT);
    reprepT = setTimeout(() => {
      const H = window.HUDMotion; if (!H || !H.prepScramble) return;
      document.querySelectorAll('[data-scr]').forEach(el => { if (el.__scr) { try { H.prepScramble(el); } catch (e) {} } });
    }, 60);
  }
  function apply(next, persist) {
    tokens = merge(defaults(), next);
    varsEl.textContent = varsCSS(tokens);
    if (persist) save(next);
    reprep();
    dispatchEvent(new CustomEvent('type:change', { detail: tokens }));
  }

  // live updates from the Type System page
  let bc = null;
  try { bc = new BroadcastChannel('pov2-type'); bc.onmessage = e => { if (e.data && e.data.type === 'ty-set') apply(e.data.tokens, false); }; } catch (e) {}
  addEventListener('storage', e => { if (e.key === KEY) apply(load(), false); });
  addEventListener('message', e => {
    const d = e.data; if (!d || typeof d !== 'object') return;
    if (d.type === 'ty-set') apply(d.tokens, false);
    if (d.type === 'ty-goto') {
      const a = document.querySelector(`[data-nv-id="${d.id}"]`);
      if (a && a.getClientRects().length) a.click();
      else { const t = document.querySelector(`[data-ty-anchor="${d.id}"]`); if (t) t.scrollIntoView({ block: 'start' }); else if (d.frac != null) scrollTo(0, d.frac * (document.documentElement.scrollHeight - innerHeight)); }
    }
  });

  window.TypeSystem = {
    ROLES, CUTS, GLOBALS, READABLE, KEY,
    defaults, merge, load, get: () => clone(tokens), varsCSS,
    // used by the Type System page: apply here, save, and tell every open landing page
    set(next) { apply(next, true); try { bc && bc.postMessage({ type: 'ty-set', tokens: next }); } catch (e) {} },
    reset() { try { localStorage.removeItem(KEY); } catch (e) {} apply(null, false); try { bc && bc.postMessage({ type: 'ty-set', tokens: null }); } catch (e) {} },
  };
})();
