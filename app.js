// Analog Sports–style Power Profile Radar + 0-TSS / No-Power Debrief Guard
// Drop these helpers into your Coach Ana app.js

/**
 * Renders a pure-SVG radar chart comparing 90-day and 30-day peak power curves.
 * @param {string} containerId - DOM element ID to render into
 * @param {string[]} labels - e.g. ["5s", "30s", "1m", "5m", "10m", "20m", "60m"]
 * @param {number[]} p90 - 90-day peak watts
 * @param {number[]} p30 - 30-day peak watts
 * @param {number[]} maxValues - scale ceiling for each axis
 */
function renderPowerRadar(containerId, labels, p90, p30, maxValues) {
  const el = document.getElementById(containerId);
  if (!el) return;

  const size = 240, cx = size / 2, cy = size / 2, r = 82;
  const n = labels.length;
  const pt = (val, max, i, scale = 1) => {
    const angle = (Math.PI * 2 * i) / n - Math.PI / 2;
    const dist = Math.min(val / max, 1) * r * scale;
    return [cx + Math.cos(angle) * dist, cy + Math.sin(angle) * dist];
  };
  const poly = (vals, color, fill, dash = "") => {
    const pts = vals.map((v, i) => pt(v, maxValues[i], i).join(",")).join(" ");
    return `<polygon points="${pts}" fill="${fill}" stroke="${color}" stroke-width="2" ${dash ? `stroke-dasharray="${dash}"` : ""}/>`;
  };
  const grid = [0.33, 0.66, 1].map((s) => {
    const pts = labels.map((_, i) => pt(1, 1, i, s).join(",")).join(" ");
    return `<polygon points="${pts}" fill="none" stroke="#223859" stroke-width="1"/>`;
  }).join("");
  const lbls = labels.map((lbl, i) => {
    const [x, y] = pt(1.22, 1, i);
    return `<text x="${x}" y="${y}" fill="#94a3b8" font-size="10" text-anchor="middle" dominant-baseline="middle">${lbl}</text>`;
  }).join("");

  el.innerHTML = `
    <svg viewBox="0 0 ${size} ${size}" width="100%" style="max-width:260px;display:block;margin:0 auto;">
      ${grid}
      ${poly(p90, "#38bdf8", "rgba(56,189,248,0.20)")}
      ${poly(p30, "#f59e0b", "rgba(245,158,11,0.12)", "4 3")}
      ${lbls}
    </svg>
    <div style="display:flex;justify-content:center;gap:14px;font-size:11px;color:#94a3b8;margin-top:4px;">
      <span>● <b style="color:#38bdf8">90 days</b></span>
      <span>● <b style="color:#f59e0b">30 days</b></span>
    </div>`;
}

/**
 * Guard helper to prevent commute / no-power / 0-TSS rides from getting
 * graded against a planned workout (e.g. Evening Ride vs Sweet Spot 4x8m).
 * @param {object} ride - synced ride object from Intervals.icu / Strava
 * @returns {boolean} true if the ride should be skipped/marked Unrated
 */
function shouldSkipWorkoutRating(ride) {
  if (!ride) return true;
  const noPower = !ride.normalizedPower && !ride.np && !ride.intensityFactor && !ride.if;
  const zeroLoad = !ride.tss || Number(ride.tss) <= 0;
  const name = (ride.name || "").toLowerCase();
  const isCommute = ride.commute === true || /commute|errand/.test(name);
  return (noPower && zeroLoad) || isCommute;
}

// Example call with sample values (replace with live Intervals.icu power curve data)
document.addEventListener("DOMContentLoaded", () => {
  renderPowerRadar(
    "power-radar",
    ["5s", "30s", "1m", "5m", "10m", "20m", "60m"],
    [1067, 560, 420, 325, 310, 305, 255],
    [980, 530, 405, 315, 295, 285, 245],
    [1200, 650, 500, 400, 360, 340, 300]
  );
});
