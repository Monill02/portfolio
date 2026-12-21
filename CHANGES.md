# Portfolio — update for Claude Code

## Latest: Phase 2 — cheaper CRT layers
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

## Latest: Mobile pass + footer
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
