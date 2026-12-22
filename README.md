# Coach Ana · v420 (Science AI + Clean Version Alignment)

Drop-in PWA files for GitHub Pages / manual deployment:
- `index.html`
- `app.js`
- `sw.js`
- `protocols.json`
- `pdc.js`

## Changes in v420
- Aligned cache & service-worker versioning to `v420` across `sw.js`, `index.html`, and `app.js` (removed stale `app.js?v=414` precache entry).
- Added client-side 2-parameter CP/W' fitting (`computeCpAndWPrimeFromCurve`), durability/efficiency telemetry (`computeDurabilityMetrics`), and 7-day CTL/ATL/TSB forecasting (`forecast7DayLoad`).
- Wired `protocols.json` loading (`loadCoachProtocols`) and plan guardrail validation (`validateAndSanitizePlanDays`) into the coaching snapshot and `PlanStore` sync path.
