# Coach Ana · v411

Drop-in PWA files for GitHub Pages / manual deployment:
- `index.html`
- `app.js`
- `sw.js`

## Changes in v411
- Bumped service worker & asset cache versions from `v410` to `v411` (`sw.js`, `index.html`, `app.js`).
- Fixed indentation and ensured `renderWorkoutEffectiveness(activeRide)` runs whenever a ride is selected in the Debrief tab (`renderRidesTab`).
- Consolidated duplicate `#page0` desktop column rules in `index.html`.
- Added `gemini-2.5-flash` to the Gemini model fallback chain.
