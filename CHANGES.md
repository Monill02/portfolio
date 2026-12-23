# Portfolio — update for Claude Code

## Latest: Sound + Work Map logo timing fix
- **Sound** (`sound.js`, new): the "Flight" set from HELIOS by Sun Chuánqí, MIT (`assets/sounds/`, keep `LICENSE.txt` with the files).
  - **The dial:** scrolling ticks once per notch, every `notchPx` of page. Faster = closer together, up to a ceiling so it never buzzes. A swipe that settles on a stop ends in a firmer click. `notchPx` and `tickVol` are in `scroll-feel.js`, with sliders in the workbench (?tune=1).
  - Also: nav hover and click, computer hover / dive / landing, figure ↔ bio, map logos landing (only while you are at the map), links and buttons. A case change sounds twice, as the text glitches out and in, by swipe or by square.
  - Silent: before the first click (browser rule), while a link carries the page, on touch scrolling, inside `?ty-preview`.
  - "Sound on / Sound off" beside "↺ Computer" and in the phone menu; remembered in `localStorage['pov2:sound']`.
  - Loudness lives in `MIX` at the top of `sound.js`. Files (54 KB) load after the opening animation, and not at all when sound is off. Silence at the start of a file is skipped when it plays.
- **Fix:** the Work Map label layer was counted as nine extra cards, so the logos landed at half speed. `stepWM` now takes only nodes that have a boot layer.
- Tests: `tests/sound.spec.js`.

## Previous: Steady case-study window
- CaseStudies.dc.html: the window (frame, dividers, squares, headings, outcome screen) is one piece that stays put from case to case. Content sits in stacked layers, one per case (`[data-cs-layer]`): the old text glitches away to the left and the new text glitches in from the left, each line's box closing and opening with it, sweeping top to bottom. The video crossfades. Timings: `SWAP` in the script.
- Same size for every case, set by the longest. Case 3 used to be taller and slid under the nav.
- The opening animation still plays when the window forms out of the Work Map; a case switch during it finishes it first.
- Videos: the current case plays, its neighbours are fetched ahead, the rest are paused.
- tests/cases.spec.js checks every frame of a run through the cases for any change to the window.

## Previous: Curve that stays, one scrolling rule, one list of positions
- crt-warp.js: the curve's quality (full / lite) is chosen once, before the page shows, and never changes during a visit. It used to lower itself while scrolling and end up switched off around the case studies. Every desktop now has a curve; touch screens still use the glass layer's.
- scroll-feel.js, rewritten around one rule: one swipe never passes a stop, and the next swipe always leaves it. Settings: `speed`, `smoothMs`, `settleMs`. Gone: hold, press, hard / soft stops, lead caps.
- Positions: every stop is also where links land. Nav labels and case-study squares call `__scrollFeel.goTo(id)`; nothing else on the page scrolls it. Work used to land on an empty frame, Map about a screen past its stop. New stop: Testimonials.
- Scroll workbench (?tune=1): three sliders, and the curve stays on so you tune what visitors get. Settings saved by the first workbench are not carried over.
- Tests: scroll-rule.spec.js checks the rule against hundreds of invented swipes without a browser; others fail if the curve changes during a visit or a link misses its stop.

## Previous: Sharp Work Map logos
- All nine Work Map logos are now your vector SVGs (`assets/logos/*.svg`). PAC, OmniSynk and IndiaBonds were ~220 px PNGs stretched to 106-108 px, which is what looked blurry; they now take the same crisp path as the others (120 px box, glow, no soft edge mask).
- Optimised: the embedded bitmaps inside the OmniSynk and PAC SVGs were downscaled to ~2.5x their display size and re-encoded (OmniSynk 13.7 KB -> 6.9 KB, PAC 18.5 KB -> 8.9 KB); the opaque black plates in IndiaBonds and PayTM were removed (invisible under the blend mode, but they would have glowed as a square). The old PNGs and the logo metadata blobs are gone: logos folder 512 KB -> ~80 KB.
- IndiaBonds' own embedded bitmap is only 232 px wide in the file you supplied, so it is the softest of the nine on large/retina screens; a bigger export or a true vector would fix that.

## Previous: Scroll workbench + one list of sticky stops
- **Workbench: open the page with `?tune=1`** (`?tune=0` leaves it; remembered for the browser session; visitors never get it, the file isn't even requested). Left panel: a slider for every scroll parameter (wheel speed, lead caps, smoothing, stop hold, stop press, soft multipliers, line/arrow px), switches for custom scrolling and sticky stops (turn them off to compare against native scrolling), a CRT-warp switch (the warp bends the panel itself), a row per stop, a live readout (position, target, hold / press progress, next stop up and down, event log) and the config JSON. Right edge: a map of the whole page with every stop as a tick and the viewport as a box (click to jump). Backtick (`` ` ``) hides/shows it all.
- **Stops are one list now** (`window.__detents` -> `__scrollFeel.collect()`): each has an `id`, a `label`, a position and a strength. Built-in (on): `hero-cards`, `hero-map`, `hero-case`, `case-2`, `case-3`, `cases-end`, `articles-block` (same positions and behaviour as before). In tuning mode there are also candidates, off until ticked: where each nav link lands (`nav-map`, `nav-work`, `nav-articles`, `nav-testimonials`). Per stop in the panel: on/off, **hard / soft** (soft scales the hold and press by `softHold` / `softPress`) and an **offset in px** that moves it.
- **Saving a tune:** values persist in that browser while tuning. "Copy config" gives JSON (`{ cfg, stops }`) to paste back; "Copy share link" gives a URL (`?tune=1&scroll=...`) that applies the same settings anywhere; "Apply JSON" loads edited JSON. To make a tune the site default, put the numbers into `DEFAULTS` in `scroll-feel.js` (and a stop's `strength` where the component registers it).
- **Shipped feel (tuned in the workbench):** wheel speed 0.7, smoothing 230 ms, stop hold 270 ms, press 0.15, soft hold x0.15, soft press x0.2; every stop (and every candidate) is declared `strength: 'soft'` where it is registered. The tuned config is pinned by a test (`tests/scroll.spec.js`, "shipped feel"). The optional nav-landing candidates stay off.
- **Engine fix:** a stop used to be ignored if the page was within 1 px short of it when the next wheel event arrived, so a stop could occasionally slip by. Now only the stop the page is sitting on (within 0.5 px, or the one just released) is skipped. Guarded by two tests.
- Tests: `tests/scroll.spec.js` (stop registry, workbench, hold/press/release maths, switched-off and offset stops, native mode).


## Previous: Phase 2 — cheaper CRT layers
- **Warp resize** (`crt-warp.js`): a burst of resize events (window drag, phone address bar sliding while scrolling) is collapsed into one rebuild 150 ms after the last, instead of re-encoding 5 images per event (30 events: 150 encodes -> 5). The outline pass skips the distance maths for the ~all pixels that are fully clear, so a rebuild is ~40% faster (55 -> 34 ms at 1440x900) with identical output.
- **Glass** (`crt-glass.js`): no drawing while the 3D computer entrance holds the page (it is invisible then); render scale cap 2x -> 1.5x (1x once the warp governor is on `off`, i.e. weak/touch devices); a lost-and-restored WebGL context no longer stacks a second glass canvas on the page.
- **Not done on purpose:** a shared scheduler for the nav / geometry loops. Measured at idle: ~63 rAF requests/s and ~85 `getBoundingClientRect` calls/s in total (about one loop's worth) and 6-40 ms/s of script, so the gain doesn't justify touching the tuned nav state machine.
- New tests in `tests/smoke.spec.js` ("CRT layers"): context restore leaves one glass layer; 30 resize events rebuild once; the glass is idle during the entrance.


## Previous: Phase 1 — safety net, self-hosted libraries, CRT quality governor
- **Self-hosted libraries.** React, three.js (+ GLTFLoader, RoomEnvironment) and IBM Plex Mono now live in `assets/vendor/` (same pinned versions: React 18.3.1, three 0.169.0). Nothing is fetched from unpkg, jsDelivr or Google any more. `index.html` has an import map (`three` -> vendored copy) shared by `glyph-figure.js` and `computer-entrance.js`. To upgrade a library, replace the file in `assets/vendor/` (React's SRI hashes are in `index.html` and `support.js`). `vercel.json` caches `/assets/vendor/*` for a year (immutable).
- **Figure fallback.** If three.js, the model or WebGL fails, the hero shows the portrait (`assets/figure/photo.jpg`) instead of an empty space (`figure:fallback` event).
- **CRT warp quality governor** (`crt-warp.js`). Tiers: `full` (4 taps) -> `lite` (2 taps) -> `off` (the glass layer's own curve). It samples frame times only while the visitor scrolls and steps down when the page stutters; a step down is remembered for the session, never up. Touch screens start on `off`. Force a tier with `?fx=full|lite|off` (disables the governor). At `full` the look is unchanged.
- **Tests** (`npm install`, then `npm test`; `npx playwright install chromium` once):
  - `tests/smoke.spec.js` — boots with no errors and **no third-party requests**, every section reachable, nav links land on their sections, figure + fallback, governor behaviour, mobile, computer-entrance flow.
  - `tests/visual.spec.js` — screenshots (desktop / tablet / mobile x 5 sections, reduced motion, `?fx=off`) plus a layout-geometry check of section positions/heights (`tests/layout-baseline.json`). After an intentional design change run `npm run test:update` and commit the new baselines.
  - `tests/perf.spec.js` — main-thread budget (script time, layouts and style recalcs per second, longest block) idle and while scrolling. Frame times are printed, not asserted (they depend on the GPU).
  - `.github/workflows/ci.yml` runs all of it on every push / pull request. Baselines were generated on Linux; if the first CI run shows small pixel diffs, download the report artifact and run `npm run test:update` on that platform.


Repo: Monill02/portfolio (branch: main) — Vercel auto-deploys on push.

## Instructions for Claude Code
Replace the repo contents with this folder (keep .git), then commit and push:

```
git add -A
git commit -m "Mobile pass: fluid hero, case study transition + arrows, footer, 3 case studies"
git push origin main
```

Do NOT open index.html via file:// — fonts need a server. Preview with `npx serve .` → http://localhost:3000

## Previous: Morph, type system, label + square fixes
Applied as a patch on top of the optimized repo. Do NOT replace the repo contents with a design export for this one: it would undo the performance work.
- Middle screen, section 1 → 2: the figure's pixels let go, swim and settle as the letters of the bio (glyph-figure.js, `MORPH` holds the settings). Replaces the typed strand (`drawThread`, `[data-thread]` canvas), which is gone.
- Bio is sentence case and vertically centred. No cursor effect.
- glyph-figure.js: retries failed downloads, frees its WebGL context on destroy, and still draws if the morph errors.
- type-system.js (new): 12 text roles; elements carry `data-ty`, optional `data-tym` (m / c = phone sizes), `data-tyc`, `data-tyg`.
- Stats: 25+ products, 15+ apps, 20+ websites, new row Design Systems 4+.
- Work Map: labels sit in their own layer above the cards and slide to stay clear of the middle screen and page edge.
- Case study squares: brighter, the current one glows.

## Previous: Mobile pass + footer
- Footer.dc.html (new): CRT pager + pixel night scenery. Fill LinkedIn / X / Resume URLs in its props.
- Mobile hero: full-width 2-1-2 layout, cards fill their container; no more fixed 353px zoomed stage.
- Work Map (mobile): all labels appear together once logos finish; smaller labels.
- Case Studies: 3 cases (4th removed). Mobile: videos letterbox on black with the box sized to the video; Goals/Outcomes/Team cycled by arrows (scroll only changes case); simplified section 2→3 handoff (frame → dividers → content); consistent 13px body.
- Computer intro: any tap enters on touch/small screens; watchdog so the page never stays locked.

## Previous: Content + scroll update
- scroll-feel.js (new): damped wheel/trackpad/keyboard scrolling + desktop sticky stops at key moments.
- Work Map plays on view (not scroll-linked).
- 3D computer intro: computer-entrance.js + assets/computer.glb + screen-grid.json (root). three.js loads from jsDelivr CDN.
- Case study 1: WealthDesk video (assets/wealthdesk-case-study-card.mp4), fades in after the card draws; page grain cut out over it.
- Testimonials: 7 real entries with monochrome photos (assets/testimonials/t1–t7.png).
- Articles: 6 new cards; blurbs clamped to 2 lines.
- Nav: spark icon replaced by assets/nav-note.png; Articles/Testimonials links scroll the section to viewport middle.

## Previous: Articles + Testimonials tickers
- New Tickers.dc.html, mounted in index.html below Case Studies. Sections #articles and #testimonials (nav links scroll here).
- Full-bleed, endlessly looping tickers: Articles drift right→left, Testimonials left→right. Speeds 70/58 px/s; hovering eases a ticker down to 25% speed.
- Article cards: noisy white title panel (assets/noise-card.svg) + black blurb strip. Testimonial cards match the mockup (corner handles, pixel LinkedIn icon, [Collab] Outcomes tree).
- Content lives in the ARTICLES / TESTIMONIALS arrays at the top of Tickers.dc.html (href, linkedin, photo fields ready to fill).
- Commit message: "Articles + testimonials tickers"

## Case Studies section
- New CaseStudies.dc.html, mounted in index.html under #work (nav "Work" link scrolls here).
- Scroll-pinned carousel: the card sticks while scrolling; the active pagination square fills left→right, then advances to the next case study with a staggered fade-in of the folders and tree lines.
- Clicking a pagination square jumps to that case. On mobile (≤760px) it is tap-to-switch, no pinning.
- Page root changed from overflow:hidden to overflow:clip so sticky works.
- Fonts: title Redaction 10, folders/stats Redaction 35, tags Redaction 70 Bold.
- Card auto-scales (type included) to never exceed 90% of the viewport height (MAX_VH in CaseStudies.dc.html); on mobile it caps at 90vh and scrolls inside.
- Cases 2–4 currently duplicate case 1 (edit the CASES array in CaseStudies.dc.html).

Commit message: "Case studies: scroll-pinned carousel section"

## What changed
- Layout: 64px side gutters on a 1728px artboard → 1600px max-width container; gutters/gaps scale fluidly (clamp + vw) and stack to one column on mobile.
- Fonts: self-hosted Redaction family (all cuts: Redaction, 10, 20, 35, 50, 70, 100 — Regular/Italic/Bold) in /fonts. CDN font link removed.
- Logo: assets/logo.svg with 2px border matching the AI spark button.
- AI spark: assets/spark.svg. Human & agent: assets/bots.svg.
- Nav: outer border 1px, inner box + dividers 0.5px.
- Stat cards: "50+" / "6+ YoE" at 64px with 36px side padding so they clear the corner strokes.
- Background noise: assets/noise-light.svg + assets/noise-dark.svg.

## Known gaps
- NY skyline still uses assets/skyline.png — the supplied skyline.svg has an empty embedded image; re-export from Figma with images included.
- Tech-stack row (assets/stack.png) is still a crop from the mockup.
- Unused files safe to delete: assets/bots.png, assets/logo.png, assets/spark.png, assets/skyline.svg.

## File map
- index.html — the page (single file, inline styles; runtime in support.js)
- support.js — required runtime, keep alongside index.html
- assets/ — images + noise textures
- fonts/ — Redaction woff2 files
