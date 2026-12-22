# Coach Ana · v422 (Science AI + Clean Version Alignment)

Drop-in PWA files for GitHub Pages / manual deployment:
- `index.html`
- `app.js`
- `sw.js`
- `protocols.json`
- `pdc.js`

## Changes in v422
- Aligned cache & service-worker versioning to `v422` across `sw.js`, `index.html`, and `app.js` (removed stale `app.js?v=414` precache entry).
- Added client-side 2-parameter CP/W' fitting (`computeCpAndWPrimeFromCurve`), durability/efficiency telemetry (`computeDurabilityMetrics`), and 7-day CTL/ATL/TSB forecasting (`forecast7DayLoad`).
- Wired `protocols.json` loading (`loadCoachProtocols`) and plan guardrail validation (`validateAndSanitizePlanDays`) into the coaching snapshot and `PlanStore` sync path.
- Updated `getEffectiveFtp()` to prefer live Intervals.icu `eFTP` over manual FTP override, falling back to wellness FTP, then manual FTP, then `DEFAULT_FTP`.
- Added live **Science AI Engine** status pills (`#scienceAiBar`) and collapsible **What Ana Used** inspector (`#scienceInputsDetails`) on the Coach tab (`v422`).
