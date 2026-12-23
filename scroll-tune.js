/* Scroll workbench — loaded by scroll-feel.js only when the page is opened with ?tune=1 (visitors never download it).
   Left: the scroll settings and the dial's (notch spacing, tick loudness; click the page once to hear it), a row for every stop (on/off, offset in px) and a live readout. Right edge: a map of the
   whole page with the stops on it and the viewport as a box (click it to jump).
   Press ` (backtick) to hide / show everything, e.g. to feel the page without the panel in the way.
   Everything is remembered in this browser while tuning; "Copy config" gives the JSON to paste back into the code.
   The page is exactly what visitors get, curve included. */
(() => {
  const SF = window.__scrollFeel; if (!SF || window.__scrollTune) return; window.__scrollTune = true;
  const KEY = 'scroll-tune-2', D = SF.DEFAULTS, CFG = SF.cfg;
  const SLIDERS = [
    ['speed', 'speed', 0.2, 1.5, 0.05, 'how far the page moves for a given swipe'],
    ['smoothMs', 'smoothness', 0, 400, 10, 'how softly the page follows your fingers; 0 = stiff'],
    ['settleMs', 'settle', 0, 1000, 20, 'how long a stop holds while you keep scrolling without a pause'],
    ['notchPx', 'notch spacing', 40, 300, 5, 'px of page per tick of the dial'],
    ['tickVol', 'tick loudness', 0, 4, 0.1, 'how loud the ticks are; 0 = silent'],
  ];
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  /* ---- persistence / export ---- */
  function exportConf(full) {
    const cfg = {}; for (const k in D) if (full || CFG[k] !== D[k]) cfg[k] = CFG[k];
    return { cfg, stops: JSON.parse(JSON.stringify(SF.overrides.stops)) };
  }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(exportConf(false))); } catch (e) {} refreshJson(); };

  /* ---- DOM ---- */
  const css = document.createElement('style');
  css.textContent = `
#st-panel{position:fixed;left:8px;top:50%;transform:translateY(-50%);width:396px;max-height:84vh;overflow:auto;z-index:450;background:rgba(14,14,14,.96);border:1px solid #df5227;color:#ddd;font:11px/1.35 'IBM Plex Mono',ui-monospace,Menlo,Consolas,monospace;box-sizing:border-box;scrollbar-width:thin;}
#st-panel *{box-sizing:border-box;font:inherit;}
#st-panel header{position:sticky;top:0;z-index:2;display:flex;align-items:center;justify-content:space-between;padding:7px 9px;background:#df5227;color:#111;font-weight:600;letter-spacing:.04em;cursor:pointer;}
#st-panel .b{padding:8px 9px 10px;}
#st-panel.min .b{display:none;}
#st-panel h4{margin:12px 0 5px;color:#df5227;font-weight:600;letter-spacing:.06em;text-transform:uppercase;font-size:10px;}
#st-panel label.t{display:flex;gap:6px;align-items:center;margin:2px 0;cursor:pointer;}
#st-panel .sl{display:grid;grid-template-columns:100px 1fr 40px;gap:6px;align-items:center;margin:3px 0;}
#st-panel .sl output{text-align:right;font-variant-numeric:tabular-nums;color:#fff;}
#st-panel input[type=range]{width:100%;margin:0;accent-color:#df5227;}
#st-panel .st{display:grid;grid-template-columns:16px 1fr 36px 54px 26px;gap:5px;align-items:center;margin:3px 0;padding:2px 0;border-bottom:1px solid #262626;}
#st-panel .st.off .n{color:#777;}
#st-panel .st .n{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
#st-panel .st .y{color:#9a9a9a;text-align:right;font-variant-numeric:tabular-nums;}
#st-panel select,#st-panel input[type=number],#st-panel textarea,#st-panel button{background:#1c1c1c;color:#ddd;border:1px solid #444;padding:2px 4px;min-width:0;}
#st-panel button{cursor:pointer;padding:3px 8px;}
#st-panel button:hover{border-color:#df5227;color:#fff;}
#st-panel textarea{width:100%;height:96px;resize:vertical;margin:4px 0;font-size:10px;}
#st-panel .row{display:flex;gap:6px;flex-wrap:wrap;}
#st-panel pre{margin:0;white-space:pre-wrap;color:#cfcfcf;}

#st-panel .hint{color:#777;font-size:10px;}
#st-map{position:fixed;right:0;top:0;width:16px;height:100vh;z-index:449;background:rgba(10,10,10,.55);border-left:1px solid #333;cursor:pointer;}
#st-map .tk{position:absolute;left:0;width:100%;height:2px;margin-top:-1px;background:#df5227;}
#st-map .tk.off{background:#555;opacity:.7;}#st-map .tk.hold{box-shadow:0 0 0 2px #fff;}
#st-map .vp{position:absolute;left:1px;right:1px;border:1px solid #fff;background:rgba(255,255,255,.1);pointer-events:none;}
#st-map .tg{position:absolute;left:0;width:100%;height:1px;background:#4db6ff;pointer-events:none;}
body.st-hidden #st-panel,body.st-hidden #st-map{display:none;}`;
  document.head.appendChild(css);

  const panel = document.createElement('div'); panel.id = 'st-panel';
  panel.setAttribute('role', 'region'); panel.setAttribute('aria-label', 'Scroll workbench');
  panel.innerHTML = `<header data-a="toggle"><span>SCROLL WORKBENCH</span><span data-a="chev">–</span></header>
<div class="b">
  <label class="t"><input type="checkbox" data-k="enabled"> custom scrolling <span class="hint">(off = native, to compare)</span></label>
  <label class="t"><input type="checkbox" data-k="stops"> sticky stops</label>
  <div class="hint">One swipe never passes a stop. The next swipe always leaves it.</div>
  <h4>Feel</h4>
  ${SLIDERS.map(([k, name, min, max, step, tip]) => `<div class="sl" title="${esc(tip)}"><span>${esc(name)}</span><input type="range" data-k="${k}" min="${min}" max="${max}" step="${step}"><output data-o="${k}"></output></div>`).join('')}
  <h4>Stops</h4><div id="st-rows"></div>
  <div class="hint">✓ on · offset moves the stop (px) · ⏎ goes to it. Links to a stop land where the stop is.</div>
  <h4>Live</h4><pre id="st-live"></pre><pre id="st-log" class="hint"></pre>
  <h4>Config</h4>
  <textarea id="st-json" spellcheck="false"></textarea>
  <div class="row"><button data-a="copy">Copy config</button><button data-a="apply">Apply JSON</button><button data-a="share">Copy share link</button><button data-a="reset">Reset all</button></div>
  <div class="hint" id="st-msg" style="margin-top:5px"></div>
</div>`;
  const map = document.createElement('div'); map.id = 'st-map'; map.setAttribute('aria-hidden', 'true');
  map.innerHTML = '<div class="vp"></div><div class="tg"></div>';
  const attach = () => { document.body.appendChild(panel); document.body.appendChild(map); };
  if (document.body) attach(); else document.addEventListener('DOMContentLoaded', attach);

  const $ = s => panel.querySelector(s), rows = $('#st-rows'), msg = $('#st-msg'), json = $('#st-json');
  const say = t => { msg.textContent = t; clearTimeout(say.t); say.t = setTimeout(() => (msg.textContent = ''), 3500); };
  try { if (sessionStorage.getItem('st-min') === '1') panel.classList.add('min'); } catch (e) {}

  /* ---- controls ---- */
  function syncControls() {
    panel.querySelectorAll('[data-k]').forEach(el => { const k = el.dataset.k; if (el.type === 'checkbox') el.checked = !!CFG[k]; else { el.value = CFG[k]; const o = panel.querySelector(`[data-o="${k}"]`); if (o) o.textContent = fmt(k, CFG[k]); } });
  }
  const fmt = (k, v) => (v >= 10 ? Math.round(v) : (+v).toFixed(2).replace(/0$/, ''));
  panel.addEventListener('input', e => {
    const el = e.target, k = el.dataset && el.dataset.k;
    if (k && el.type === 'range') { CFG[k] = +el.value; panel.querySelector(`[data-o="${k}"]`).textContent = fmt(k, CFG[k]); save(); }
    else if (el.dataset && el.dataset.sid) {
      const id = el.dataset.sid, ov = (SF.overrides.stops[id] = SF.overrides.stops[id] || {});
      if (el.dataset.f === 'offset') { const n = parseFloat(el.value); if (Number.isFinite(n) && n !== 0) ov.offset = n; else delete ov.offset; }
      tidy(id); save();
    }
  });
  panel.addEventListener('change', e => {
    const el = e.target, k = el.dataset && el.dataset.k;
    if (k && el.type === 'checkbox') { CFG[k] = el.checked; save(); }
    else if (el.dataset && el.dataset.sid && el.dataset.f === 'on') { const id = el.dataset.sid; (SF.overrides.stops[id] = SF.overrides.stops[id] || {}).on = el.checked; tidy(id); save(); }
  });
  // drop an override that says nothing (keeps the exported JSON short)
  function tidy(id) {
    const ov = SF.overrides.stops[id], s = SF.collect().find(x => x.id === id); if (!ov || !s) return;
    if (ov.on) delete ov.on;
    if (!Object.keys(ov).length) delete SF.overrides.stops[id];
  }
  panel.addEventListener('click', async e => {
    const a = e.target.closest('[data-a]'); if (!a) return;
    const act = a.dataset.a;
    if (act === 'toggle' || act === 'chev') { panel.classList.toggle('min'); try { sessionStorage.setItem('st-min', panel.classList.contains('min') ? '1' : '0'); } catch (x) {} }
    else if (act === 'go') { SF.goTo(a.dataset.go); }
    else if (act === 'copy') { const t = JSON.stringify(exportConf(true), null, 2); json.value = t; say((await copy(t)) ? 'Config copied.' : 'Copy failed: select the text and copy it.'); }
    else if (act === 'share') { const u = new URL(location.href); u.searchParams.set('tune', '1'); u.searchParams.set('scroll', JSON.stringify(exportConf(false))); say((await copy(u.href)) ? 'Share link copied.' : 'Copy failed.'); }
    else if (act === 'apply') { try { SF.apply(JSON.parse(json.value)); syncControls(); rowsKey = ''; save(); say('Applied.'); } catch (x) { say('Not valid JSON.'); } }
    else if (act === 'reset') { SF.reset(); try { localStorage.removeItem(KEY); } catch (x) {} syncControls(); rowsKey = ''; refreshJson(); say('Back to the defaults in the code.'); }
  });
  async function copy(t) {
    try { await navigator.clipboard.writeText(t); return true; } catch (e) {}
    try { const ta = document.createElement('textarea'); ta.value = t; document.body.appendChild(ta); ta.select(); const ok = document.execCommand('copy'); ta.remove(); return ok; } catch (e) { return false; }
  }
  const refreshJson = () => { if (document.activeElement !== json) json.value = JSON.stringify(exportConf(true), null, 2); };

  /* ---- stop rows (updated in place, so dragging an offset isn't interrupted) ---- */
  let rowsKey = '', rowEls = new Map();
  function renderRows(list) {
    const key = list.map(s => s.id).join('|');
    if (key !== rowsKey) {
      rowsKey = key; rowEls = new Map(); rows.innerHTML = '';
      list.forEach(s => {
        const r = document.createElement('div'); r.className = 'st';
        r.innerHTML = `<input type="checkbox" data-sid="${esc(s.id)}" data-f="on" title="stop on / off"><span class="n" title="${esc(s.id)}">${esc(s.label)}</span><span class="y"></span>
          <input type="number" step="10" data-sid="${esc(s.id)}" data-f="offset" title="offset in px (moves the stop)"><button data-a="go" data-go="${esc(s.id)}" title="scroll to this stop">⏎</button>`;
        rows.appendChild(r); rowEls.set(s.id, r);
      });
    }
    list.forEach(s => {
      const r = rowEls.get(s.id); if (!r) return;
      r.classList.toggle('off', !s.on);
      const cb = r.querySelector('[data-f="on"]'); if (document.activeElement !== cb) cb.checked = s.on;
      r.querySelector('.y').textContent = Math.round(s.y);
      const off = r.querySelector('[data-f="offset"]'); if (document.activeElement !== off) off.value = (SF.overrides.stops[s.id] || {}).offset || '';
    });
  }

  /* ---- live readout + map ---- */
  const live = $('#st-live'), logEl = $('#st-log'), log = [];
  const clock = () => new Date().toTimeString().slice(3, 8) + '.' + String(Date.now() % 1000).padStart(3, '0');
  SF.on((type, d) => { if (d.y === undefined) return; log.unshift(`${clock()} ${type.padEnd(6)} ${d.id || ''} @${Math.round(d.y)}`); log.length = Math.min(log.length, 6); });
  let tkEls = new Map(), lastPaint = 0, lastY = -1, lastList = '';
  function paint(now) {
    requestAnimationFrame(paint);
    if (document.body.classList.contains('st-hidden') || now - lastPaint < 70) return; lastPaint = now;
    const st = SF.state(), list = SF.collect().filter(s => !s.link), H = document.documentElement.scrollHeight, vh = innerHeight;
    const sig = list.map(s => s.id + Math.round(s.y) + s.on).join();
    if (sig !== lastList) { lastList = sig; renderRows(list); }
    // map: ticks + viewport box + target
    const ids = new Set(list.map(s => s.id));
    for (const [id, el] of tkEls) if (!ids.has(id)) { el.remove(); tkEls.delete(id); }
    list.forEach(s => {
      let el = tkEls.get(s.id); if (!el) { el = document.createElement('div'); el.className = 'tk'; map.appendChild(el); tkEls.set(s.id, el); }
      el.style.top = (s.y / H * 100).toFixed(3) + '%'; el.title = `${s.label} @${Math.round(s.y)}`;
      el.className = 'tk' + (!s.on ? ' off' : '') + (st.at === s.id ? ' hold' : '');
    });
    const vp = map.querySelector('.vp'), tg = map.querySelector('.tg');
    vp.style.top = (st.y / H * 100).toFixed(3) + '%'; vp.style.height = (vh / H * 100).toFixed(3) + '%';
    tg.style.top = ((st.target + vh / 2) / H * 100).toFixed(3) + '%';
    // text
    const on = list.filter(s => s.on && CFG.stops !== false);
    const nxt = on.find(s => s.y > st.y + 1), prv = [...on].reverse().find(s => s.y < st.y - 1);
    let t = `y ${st.y.toFixed(0)} / ${st.maxY.toFixed(0)}   target ${st.target.toFixed(0)}   ${st.moving ? 'easing' : 'at rest'}\n`;
    if (!CFG.enabled) t += 'custom scrolling OFF (native)\n';
    else t += (st.going ? 'following a link' : st.at ? (st.moving ? 'heading for ' : 'at ') + st.at : 'between stops') + '\n';
    t += `↓ ${nxt ? nxt.id + ' @' + Math.round(nxt.y) + ' (+' + Math.round(nxt.y - st.y) + ')' : '—'}   ↑ ${prv ? prv.id + ' @' + Math.round(prv.y) + ' (' + Math.round(prv.y - st.y) + ')' : '—'}`;
    live.textContent = t;
    logEl.textContent = log.join('\n');
  }
  map.addEventListener('pointerdown', e => { const r = map.getBoundingClientRect(), H = document.documentElement.scrollHeight; scrollTo({ top: Math.max(0, (e.clientY - r.top) / r.height * H - innerHeight / 2), behavior: 'instant' }); });
  addEventListener('keydown', e => { if (e.key === '`' && !/INPUT|TEXTAREA|SELECT/.test((e.target || {}).tagName || '')) document.body.classList.toggle('st-hidden'); });

  syncControls(); refreshJson(); requestAnimationFrame(paint);
  window.__scrollTune = { exportConf, save };
})();
