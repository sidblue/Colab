Coach Ana v420 — Patch Notes & Commit Checklist
===============================================

Fixes to apply to your local repository before committing to GitHub:
1. app.js:
   - In renderScienceTelemetryCard(), replace `get42dPowerProfile(wt)?.best4mW || null`
     with `get42dPowerProfile(wt)?.peaks?.["4m"]?.watts || null`.
   - Guard null FTP in renderOverviewSnapshots() (VO2 zone), renderYourZonesCard(),
     and renderWorkoutBuilderState().
2. index.html:
   - Update script src to `./app.js?v=420` and settings label to `Coach Ana v420 • PWA Cache`.
3. sw.js:
   - Set CACHE_NAME = "coach-ana-v420" and remove stale `./app.js?v=414` precache entry.

Note: Your original uploaded source files (app_10.js, index.html, sw.js) were not
mounted into this execution sandbox, so this archive contains PATCH.diff and README.txt.
