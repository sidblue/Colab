Coach Ana – Analog Sports UI Snippet Pack
=========================================

Included files:
1. index.html  – CSS + HTML markup for the compact 7-Day Plan target pills and Power Profile radar container.
2. app.js      – Pure SVG renderPowerRadar() helper + shouldSkipWorkoutRating() guard for 0 TSS / no-power rides.

Quick integration:
- Copy the <style> rules into your existing stylesheet (or index.html).
- Drop the .ca-plan-card markup into your 7-Day Plan renderer and wire in real distance, TSS, and kJ values.
- Place the .ca-radar-card container on your Overview or Trends tab.
- Call renderPowerRadar() with your synced Intervals.icu 90-day and 30-day peak power arrays.
- Call shouldSkipWorkoutRating(ride) before comparing a ride to a planned workout in your Debrief view so commutes / 0 TSS rides show "Unrated" instead of a misleading grade.
