const STORAGE_KEY = "coach_ana_state_v1";

// Keep raw values internally for EWMA/chart calculations; format display strings cleanly.
function formatMetric(value, decimals = 1) {
  const num = Number(value);
  return Number.isFinite(num) ? num.toFixed(decimals) : "--";
}

function formatSyncTime(date = new Date()) {
  const hh = String(date.getHours()).padStart(2, "0");
  const mm = String(date.getMinutes()).padStart(2, "0");
  return `Synced ${hh}:${mm}`;
}

const DEFAULT_MALLORCA_ROUTES = [
  {
    id: "day-1-femenia-campanet",
    day: "Day 1",
    name: "Coll de Femenia & Campanet Loop",
    distanceKm: 68.4,
    elevationM: 1180,
    startPoint: "Port d'Alcúdia",
    waypoints: [
      { name: "Port d'Alcúdia Start", lat: 39.8392, lon: 3.1228, ele: 5 },
      { name: "Pollènça Base", lat: 39.8768, lon: 3.0165, ele: 55 },
      { name: "Coll de Femenia Summit", lat: 39.8471, lon: 2.9442, ele: 508 },
      { name: "Campanet Valley", lat: 39.7764, lon: 2.9652, ele: 115 },
      { name: "Port d'Alcúdia Finish", lat: 39.8392, lon: 3.1228, ele: 5 }
    ]
  },
  {
    id: "day-2-cap-formentor",
    day: "Day 2",
    name: "Cap de Formentor & Mirador Tempo",
    distanceKm: 54.2,
    elevationM: 940,
    startPoint: "Port d'Alcúdia",
    waypoints: [
      { name: "Port d'Alcúdia Start", lat: 39.8392, lon: 3.1228, ele: 5 },
      { name: "Port de Pollença", lat: 39.9038, lon: 3.0846, ele: 6 },
      { name: "Mirador Es Colomer", lat: 39.9279, lon: 3.1128, ele: 232 },
      { name: "Port d'Alcúdia Finish", lat: 39.8392, lon: 3.1228, ele: 5 }
    ]
  },
  {
    id: "day-3-arta-betlem",
    day: "Day 3",
    name: "Artà & Ermita de Betlem Rollers",
    distanceKm: 74.8,
    elevationM: 1020,
    startPoint: "Port d'Alcúdia",
    waypoints: [
      { name: "Port d'Alcúdia Start", lat: 39.8392, lon: 3.1228, ele: 5 },
      { name: "Santa Margalida", lat: 39.7016, lon: 3.1038, ele: 92 },
      { name: "Artà", lat: 39.6948, lon: 3.2496, ele: 156 },
      { name: "Port d'Alcúdia Finish", lat: 39.8392, lon: 3.1228, ele: 5 }
    ]
  }
];

const DEFAULT_SEVEN_DAY_PLAN = [
  { day: "Mon", focus: "Endurance & Cadence", load: "65 TSS", notes: "Smooth Z2 aerobic spin, 90-95 rpm, keep neck relaxed." },
  { day: "Tue", focus: "VO2 Max Climbing", load: "95 TSS", notes: "4-minute threshold/VO2 climbing repeats on ~7% gradient." },
  { day: "Wed", focus: "Recovery Spin", load: "35 TSS", notes: "Easy spin or off-bike mobility; protein & fiber focus." },
  { day: "Thu", focus: "Sweet Spot / Tempo", load: "85 TSS", notes: "Sustained tempo blocks with controlled breathing." },
  { day: "Fri", focus: "Easy Spin / Prep", load: "40 TSS", notes: "Light legs ahead of weekend durability ride." },
  { day: "Sat", focus: "Mallorca Climb Sim", load: "145 TSS", notes: "Extended hilly endurance ride with steady fueling." },
  { day: "Sun", focus: "Aerobic Flush", load: "55 TSS", notes: "Relaxed Z1-Z2 spin and debrief check-in." }
];

const DEFAULT_DATA = {
  lastSynced: "Synced 15:02",
  athleteId: "",
  apiKey: "",
  activeView: "trends",
  activeMetric: "fitness",
  compactText: true,
  days: [
    { date: "11-30", label: "12-01", ctl: 60.2, atl: 54.1, tss: 58, weight: 81.4, hrv: 64 },
    { date: "12-01", label: "12-01", ctl: 60.1, atl: 54.4, tss: 62, weight: 81.2, hrv: 66 },
    { date: "12-02", label: "12-02", ctl: 60.0, atl: 52.2, tss: 94, weight: 81.1, hrv: 61 },
    { date: "12-03", label: "12-03", ctl: 60.5, atl: 56.8, tss: 68, weight: 80.9, hrv: 63 },
    { date: "12-04", label: "12-04", ctl: 60.4, atl: 57.6, tss: 45, weight: 80.8, hrv: 68 },
    { date: "12-05", label: "12-05", ctl: 60.1, atl: 55.9, tss: 24, weight: 80.7, hrv: 70 },
    { date: "12-06", label: "12-06", ctl: 59.8, atl: 50.8, tss: 64, weight: 80.6, hrv: 67 },
    { date: "12-07", label: "12-07", ctl: 59.6, atl: 57.9, tss: 105, weight: 80.5, hrv: 62 },
    { date: "12-08", label: "12-08", ctl: 59.9, atl: 57.2, tss: 48, weight: 80.4, hrv: 65 },
    { date: "12-09", label: "12-09", ctl: 59.7, atl: 55.4, tss: 36, weight: 80.2, hrv: 69 },
    { date: "12-10", label: "12-10", ctl: 59.5, atl: 54.1, tss: 32, weight: 80.1, hrv: 71 },
    { date: "12-11", label: "12-11", ctl: 59.3, atl: 58.2, tss: 61, weight: 80.0, hrv: 64 },
    { date: "12-12", label: "12-12", ctl: 63.1, atl: 76.8, tss: 213, weight: 79.9, hrv: 58 },
    { date: "12-14", label: "12-13/12-14", ctl: 62.442883, atl: 66.098465, tss: 58, weight: 79.8, hrv: 65 }
  ],
  routes: DEFAULT_MALLORCA_ROUTES,
  plan: DEFAULT_SEVEN_DAY_PLAN
};

function loadState() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");
    if (!saved || !Array.isArray(saved.days) || saved.days.length === 0) {
      return structuredClone(DEFAULT_DATA);
    }
    return {
      ...structuredClone(DEFAULT_DATA),
      ...saved,
      routes: Array.isArray(saved.routes) && saved.routes.length ? saved.routes : structuredClone(DEFAULT_MALLORCA_ROUTES),
      plan: Array.isArray(saved.plan) && saved.plan.length ? saved.plan : structuredClone(DEFAULT_SEVEN_DAY_PLAN)
    };
  } catch {
    return structuredClone(DEFAULT_DATA);
  }
}

let state = loadState();

function saveState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors
  }
}

function escapeXml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function buildRouteGpx(route) {
  const points = (route.waypoints || [])
    .map(
      (pt) =>
        `      <trkpt lat="${pt.lat}" lon="${pt.lon}">
        <ele>${pt.ele ?? 0}</ele>
        <name>${escapeXml(pt.name || route.name)}</name>
      </trkpt>`
    )
    .join("
");

  return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="Coach Ana" xmlns="http://www.topografix.com/GPX/1/1">
  <trk>
    <name>${escapeXml(route.day + " - " + route.name)}</name>
    <trkseg>
${points}
    </trkseg>
  </trk>
</gpx>
`;
}

function triggerDownload(filename, content, mimeType = "application/gpx+xml") {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function exportRouteGpx(route) {
  triggerDownload(`${route.id}.gpx`, buildRouteGpx(route));
}

function exportAllRoutesGpx() {
  const combined = `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="Coach Ana" xmlns="http://www.topografix.com/GPX/1/1">
${state.routes
  .map(
    (route) => `  <trk>
    <name>${escapeXml(route.day + " - " + route.name)}</name>
    <trkseg>
${(route.waypoints || [])
  .map(
    (pt) =>
      `      <trkpt lat="${pt.lat}" lon="${pt.lon}">
        <ele>${pt.ele ?? 0}</ele>
        <name>${escapeXml(pt.name || route.name)}</name>
      </trkpt>`
  )
  .join("
")}
    </trkseg>
  </trk>`
  )
  .join("
")}
</gpx>
`;
  triggerDownload("mallorca-camp-routes.gpx", combined);
}

function openModal(title, htmlContent) {
  document.getElementById("modalTitle").textContent = title;
  document.getElementById("modalBody").innerHTML = htmlContent;
  document.getElementById("modalBackdrop").classList.add("open");
}

function closeModal() {
  document.getElementById("modalBackdrop").classList.remove("open");
}

function renderHeaderAndMetrics() {
  const latest = state.days[state.days.length - 1] || {};
  const fitnessStr = formatMetric(latest.ctl, 1);
  const fatigueStr = formatMetric(latest.atl, 1);

  document.getElementById("syncStatus").textContent = state.lastSynced || "Synced";

  const scaleBtn = document.getElementById("scaleBtn");
  scaleBtn.style.fontSize = state.compactText ? "0.75rem" : "0.86rem";
  scaleBtn.classList.toggle("active", Boolean(state.compactText));

  const headerEl = document.getElementById("fitnessFatigueHeader");
  headerEl.style.fontSize = state.compactText ? "0.9rem" : "1.02rem";

  if (state.activeMetric === "fitness") {
    headerEl.textContent = `Fitness: ${fitnessStr} • Fatigue: ${fatigueStr}`;
  } else if (state.activeMetric === "weight") {
    headerEl.textContent = `Current: ${formatMetric(latest.weight, 1)} kg • Target: 78.0 kg`;
  } else {
    headerEl.textContent = `Latest HRV: ${formatMetric(latest.hrv, 0)} ms`;
  }

  const totalTss = state.days.reduce((sum, d) => sum + (Number(d.tss) || 0), 0);
  document.getElementById("loadTotalHeader").textContent = `14d Total: ${Math.round(totalTss)} TSS`;
}

function renderTrendChart() {
  const svg = document.getElementById("trendChart");
  const legend = document.getElementById("trendLegend");
  const width = 600;
  const height = 250;
  const pad = { top: 18, right: 16, bottom: 28, left: 38 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;
  const days = state.days;

  let series = [];
  if (state.activeMetric === "fitness") {
    series = [
      { key: "ctl", label: "Fitness (CTL)", color: "#38bdf8", decimals: 1 },
      { key: "atl", label: "Fatigue (ATL)", color: "#a78bfa", decimals: 1 }
    ];
  } else if (state.activeMetric === "weight") {
    series = [
      { key: "weight", label: "Body Weight (kg)", color: "#34d399", decimals: 1 }
    ];
  } else {
    series = [
      { key: "hrv", label: "HRV (ms)", color: "#fbbf24", decimals: 0 }
    ];
  }

  legend.innerHTML = series
    .map((s) => `<span><i class="dot" style="background:${s.color};"></i>${s.label}</span>`)
    .join("");

  const allVals = days.flatMap((d) => series.map((s) => Number(d[s.key])).filter(Number.isFinite));
  const minVal = allVals.length ? Math.floor(Math.min(...allVals) * 0.94) : 0;
  const maxVal = allVals.length ? Math.ceil(Math.max(...allVals) * 1.04) : 100;
  const span = Math.max(1, maxVal - minVal);

  const xAt = (idx) =>
    pad.left + (days.length <= 1 ? plotW / 2 : (idx / (days.length - 1)) * plotW);
  const yAt = (val) =>
    pad.top + plotH - ((Number(val) - minVal) / span) * plotH;

  const gridTicks = [minVal, minVal + span * 0.5, maxVal];
  const gridSvg = gridTicks
    .map((t) => {
      const y = yAt(t);
      return `
        <line x1="${pad.left}" y1="${y}" x2="${width - pad.right}" y2="${y}" stroke="#253852" stroke-dasharray="3 3" />
        <text x="${pad.left - 8}" y="${y + 4}" fill="#8fa3bd" font-size="11" text-anchor="end">${formatMetric(t, 0)}</text>
      `;
    })
    .join("");

  const xLabelIndices = [0, Math.floor((days.length - 1) / 2), days.length - 1];
  const xLabelsSvg = [...new Set(xLabelIndices)]
    .filter((i) => days[i])
    .map((i) => {
      const x = xAt(i);
      return `<text x="${x}" y="${height - 8}" fill="#8fa3bd" font-size="11" text-anchor="middle">${days[i].date}</text>`;
    })
    .join("");

  const linesSvg = series
    .map((s) => {
      const points = days
        .map((d, i) => `${xAt(i).toFixed(1)},${yAt(d[s.key]).toFixed(1)}`)
        .join(" ");
      return `<polyline fill="none" stroke="${s.color}" stroke-width="2.5" stroke-linejoin="round" points="${points}" />`;
    })
    .join("");

  svg.innerHTML = `${gridSvg}${xLabelsSvg}${linesSvg}`;
}

function renderLoadChart() {
  const svg = document.getElementById("loadChart");
  const width = 600;
  const height = 210;
  const pad = { top: 14, right: 16, bottom: 28, left: 38 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;
  const days = state.days;

  const maxTss = Math.max(120, ...days.map((d) => Number(d.tss) || 0));
  const barGap = 6;
  const barW = Math.max(6, (plotW - barGap * (days.length - 1)) / days.length);

  const yAt = (val) => pad.top + plotH - ((Number(val) || 0) / maxTss) * plotH;

  const barsSvg = days
    .map((d, i) => {
      const tss = Number(d.tss) || 0;
      const x = pad.left + i * (barW + barGap);
      const y = yAt(tss);
      const h = Math.max(2, pad.top + plotH - y);
      let color = "#38bdf8";
      if (tss >= 120) color = "#f472b6";
      else if (tss >= 75) color = "#fbbf24";
      return `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${h.toFixed(1)}" rx="3" fill="${color}" />`;
    })
    .join("");

  const axisSvg = `
    <line x1="${pad.left}" y1="${pad.top + plotH}" x2="${width - pad.right}" y2="${pad.top + plotH}" stroke="#253852" />
    <text x="${pad.left - 8}" y="${pad.top + plotH + 4}" fill="#8fa3bd" font-size="11" text-anchor="end">0</text>
    <text x="${pad.left - 8}" y="${pad.top + 8}" fill="#8fa3bd" font-size="11" text-anchor="end">${Math.round(maxTss)}</text>
    <text x="${pad.left}" y="${height - 8}" fill="#8fa3bd" font-size="11" text-anchor="start">${days[0]?.label || ""}</text>
    <text x="${width - pad.right}" y="${height - 8}" fill="#8fa3bd" font-size="11" text-anchor="end">${days[days.length - 1]?.label || ""}</text>
  `;

  svg.innerHTML = `${axisSvg}${barsSvg}`;
}

function renderMallorcaRoutes() {
  const container = document.getElementById("mallorcaRoutesList");
  if (!container) return;

  container.innerHTML = state.routes
    .map(
      (r) => `
      <div class="route-row">
        <div>
          <div class="route-title">${escapeXml(r.day)} &bull; ${escapeXml(r.name)}</div>
          <div class="route-meta">${formatMetric(r.distanceKm, 1)} km &bull; ${Math.round(r.elevationM)} m gain &bull; ${escapeXml(r.startPoint)}</div>
        </div>
        <button type="button" data-gpx-id="${escapeXml(r.id)}">GPX &darr;</button>
      </div>
    `
    )
    .join("");

  container.querySelectorAll("button[data-gpx-id]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const route = state.routes.find((item) => item.id === btn.dataset.gpxId);
      if (route) exportRouteGpx(route);
    });
  });
}

function renderSecondaryView() {
  const isTrends = state.activeView === "trends";
  document.getElementById("trendsView").classList.toggle("hidden", !isTrends);
  document.getElementById("secondaryView").classList.toggle("hidden", isTrends);

  document.querySelectorAll(".tabs button").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.view === state.activeView);
  });

  document.querySelectorAll(".sub-tabs button").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.metric === state.activeMetric);
  });

  if (isTrends) return;

  const latest = state.days[state.days.length - 1] || {};
  const ctl = formatMetric(latest.ctl, 1);
  const atl = formatMetric(latest.atl, 1);
  const tsb = formatMetric((Number(latest.ctl) || 0) - (Number(latest.atl) || 0), 1);
  const totalTss = Math.round(state.days.reduce((sum, d) => sum + (Number(d.tss) || 0), 0));

  const eyebrow = document.getElementById("secondaryEyebrow");
  const content = document.getElementById("secondaryContent");

  if (state.activeView === "overview") {
    eyebrow.textContent = "Training Overview";
    content.innerHTML = `
      <div class="stat-grid">
        <div class="stat-tile"><div class="stat-label">Fitness (CTL)</div><div class="stat-val">${ctl}</div></div>
        <div class="stat-tile"><div class="stat-label">Fatigue (ATL)</div><div class="stat-val">${atl}</div></div>
        <div class="stat-tile"><div class="stat-label">Form (TSB)</div><div class="stat-val">${tsb}</div></div>
      </div>
      <div class="route-meta" style="margin-top:10px;">14-day load: ${totalTss} TSS &bull; Latest weight: ${formatMetric(latest.weight, 1)} kg (Target 78.0 kg)</div>
    `;
  } else if (state.activeView === "coach") {
    eyebrow.textContent = "Coach Ana Guidance";
    content.innerHTML = `
      <div class="plan-item">
        <div class="plan-top"><span>Current Load Balance</span><span>CTL ${ctl} / ATL ${atl}</span></div>
        <div class="plan-notes">Fatigue is slightly elevated above baseline fitness. Keep aerobic Z2 sessions controlled, prioritize sleep and protein intake, and protect your 4-minute VO2 max climbing intervals when form rebounds.</div>
      </div>
    `;
  } else if (state.activeView === "debrief") {
    eyebrow.textContent = "Session & Block Debrief";
    content.innerHTML = `
      <div class="plan-item">
        <div class="plan-top"><span>14-Day Snapshot</span><span>${totalTss} TSS</span></div>
        <div class="plan-notes">Peak daily load hit ${Math.max(...state.days.map((d) => Number(d.tss) || 0))} TSS on ${state.days.find((d) => Number(d.tss) === Math.max(...state.days.map((x) => Number(x.tss) || 0)))?.date || "recent ride"}. Raw CTL/ATL precision is preserved internally while headers display rounded 1-decimal figures.</div>
      </div>
    `;
  } else if (state.activeView === "plan") {
    eyebrow.textContent = "7-Day Training Plan";
    content.innerHTML = state.plan
      .map(
        (item) => `
        <div class="plan-item">
          <div class="plan-top"><span>${escapeXml(item.day)} &bull; ${escapeXml(item.focus)}</span><span>${escapeXml(item.load)}</span></div>
          <div class="plan-notes">${escapeXml(item.notes)}</div>
        </div>
      `
      )
      .join("");
  }
}

async function syncFromIntervals() {
  const syncBtn = document.getElementById("syncBtn");
  syncBtn.disabled = true;
  syncBtn.textContent = "Syncing...";

  try {
    if (state.athleteId && state.apiKey) {
      const auth = btoa(`API_KEY:${state.apiKey}`);
      const url = `https://intervals.icu/api/v1/athlete/${encodeURIComponent(state.athleteId)}/wellness`;
      const res = await fetch(url, {
        headers: { Authorization: `Basic ${auth}` }
      });
      if (res.ok) {
        const wellness = await res.json();
        const recent = Array.isArray(wellness) ? wellness.slice(-14) : [];
        if (recent.length > 0) {
          state.days = recent.map((entry) => ({
            date: (entry.id || "").slice(5),
            label: (entry.id || "").slice(5),
            ctl: Number.isFinite(Number(entry.ctl)) ? Number(entry.ctl) : 0,
            atl: Number.isFinite(Number(entry.atl)) ? Number(entry.atl) : 0,
            tss: Number.isFinite(Number(entry.tss)) ? Number(entry.tss) : 0,
            weight: Number.isFinite(Number(entry.weight)) ? Number(entry.weight) : null,
            hrv: Number.isFinite(Number(entry.hrv)) ? Number(entry.hrv) : null
          }));
        }
      }
    }
    state.lastSynced = formatSyncTime(new Date());
    saveState();
    renderAll();
  } finally {
    syncBtn.disabled = false;
    syncBtn.textContent = "Sync";
  }
}

function renderAll() {
  renderSecondaryView();
  renderHeaderAndMetrics();
  renderTrendChart();
  renderLoadChart();
  renderMallorcaRoutes();
}

document.querySelectorAll(".tabs button").forEach((btn) => {
  btn.addEventListener("click", () => {
    state.activeView = btn.dataset.view;
    saveState();
    renderSecondaryView();
  });
});

document.querySelectorAll(".sub-tabs button").forEach((btn) => {
  btn.addEventListener("click", () => {
    state.activeMetric = btn.dataset.metric;
    saveState();
    renderHeaderAndMetrics();
    renderTrendChart();
  });
});

document.getElementById("scaleBtn").addEventListener("click", () => {
  state.compactText = !state.compactText;
  saveState();
  renderHeaderAndMetrics();
});

document.getElementById("helpBtn").addEventListener("click", () => {
  openModal(
    "Coach Ana Guide",
    "<p><strong>Fitness &amp; Fatigue:</strong> CTL and ATL display rounded to 1 decimal place while keeping full numeric precision internally.</p><p><strong>Mallorca Routes:</strong> Export individual day GPX files or all routes together from Trends.</p><p><strong>Sync:</strong> Add your Intervals.icu Athlete ID and API key under <strong>Keys</strong>, then tap <strong>Sync</strong>.</p>"
  );
});

document.getElementById("closeModalBtn").addEventListener("click", closeModal);
document.getElementById("modalBackdrop").addEventListener("click", (e) => {
  if (e.target.id === "modalBackdrop") closeModal();
});

document.getElementById("exportAllGpxBtn").addEventListener("click", exportAllRoutesGpx);

document.getElementById("keysBtn").addEventListener("click", () => {
  document.getElementById("keysPanel").classList.toggle("open");
  document.getElementById("athleteIdInput").value = state.athleteId || "";
  document.getElementById("apiKeyInput").value = state.apiKey || "";
});

document.getElementById("closeKeysBtn").addEventListener("click", () => {
  document.getElementById("keysPanel").classList.remove("open");
});

document.getElementById("saveKeysBtn").addEventListener("click", async () => {
  state.athleteId = document.getElementById("athleteIdInput").value.trim();
  state.apiKey = document.getElementById("apiKeyInput").value.trim();
  document.getElementById("keysPanel").classList.remove("open");
  saveState();
  await syncFromIntervals();
});

document.getElementById("syncBtn").addEventListener("click", syncFromIntervals);

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  });
}

renderAll();
