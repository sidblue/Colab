if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});

let cachedWellness = [], cachedRides = [], cachedPdc = null, cachedFutureEvents = [], activeClimbPlot = null, activeClimbRideIdx = null;
let chartMode = "load", pdcUnit = "w", selectedIndex = null, activeCoachTab = "brief", pdcStatusMsg = "";

const WEIGHT_PLAN = { startDate: "2026-12-07", startKg: 85.5, goalDate: "2027-04-26", goalKg: 78.0 };

function getTargetWeightForDate(dateStr) {
  const startMs = new Date(WEIGHT_PLAN.startDate + "T00:00:00Z").getTime();
  const goalMs = new Date(WEIGHT_PLAN.goalDate + "T00:00:00Z").getTime();
  const curMs = new Date(dateStr + "T00:00:00Z").getTime();
  if (isNaN(curMs)) return WEIGHT_PLAN.startKg;
  const ratio = Math.max(0, Math.min(1, (curMs - startMs) / (goalMs - startMs)));
  return Number((WEIGHT_PLAN.startKg + (WEIGHT_PLAN.goalKg - WEIGHT_PLAN.startKg) * ratio).toFixed(2));
}

function getDefaultWorkoutDate() {
  const todayStr = new Date().toISOString().slice(0, 10);
  const tomorrowStr = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
  return cachedRides.some(r => r.date === todayStr) ? tomorrowStr : todayStr;
}

function switchCoachTab(tab) {
  activeCoachTab = tab;
  document.getElementById("coachTabBrief")?.classList.toggle("active", tab === "brief");
  document.getElementById("coachTabClimb")?.classList.toggle("active", tab === "climb");
  const briefView = document.getElementById("briefView");
  const climbView = document.getElementById("climbView");
  if (briefView) briefView.style.display = tab === "brief" ? "block" : "none";
  if (climbView) climbView.style.display = tab === "climb" ? "block" : "none";
  if (tab === "climb") {
    if (activeClimbPlot) drawClimbCanvas(activeClimbPlot.splits, activeClimbPlot.alt);
    else if (cachedRides.length && document.getElementById("climbOutput")?.textContent?.startsWith("Tap Refresh")) analyzeLatestClimb();
  }
}

function refreshActiveCoach() {
  if (activeCoachTab === "brief") runGemini();
  else analyzeLatestClimb(activeClimbRideIdx);
}

function setPdcUnit(unit) {
  pdcUnit = unit;
  document.getElementById("pdcUnitW")?.classList.toggle("active", unit === "w");
  document.getElementById("pdcUnitWkg")?.classList.toggle("active", unit === "wkg");
  drawPdcChart();
}

function hydrateCachedData() {
  try {
    const w = localStorage.getItem("icu_cached_wellness"), r = localStorage.getItem("icu_cached_rides");
    const p = localStorage.getItem("icu_cached_pdc"), fe = localStorage.getItem("icu_cached_future_events");
    const b = localStorage.getItem("icu_cached_briefing"), c = localStorage.getItem("icu_cached_climb"), s = localStorage.getItem("icu_last_sync");
    if (w) cachedWellness = JSON.parse(w);
    if (r) cachedRides = JSON.parse(r);
    if (p) cachedPdc = JSON.parse(p);
    if (fe) cachedFutureEvents = JSON.parse(fe);
    if (cachedWellness.length) { selectedIndex = cachedWellness.length - 1; renderDashboard(); }
    if (b && document.getElementById("coachOutput")) document.getElementById("coachOutput").textContent = b;
    if (c) {
      const parsedC = JSON.parse(c);
      if (document.getElementById("climbSummaryBox")) document.getElementById("climbSummaryBox").innerHTML = parsedC.pills || "";
      if (document.getElementById("climbOutput")) document.getElementById("climbOutput").textContent = parsedC.text || "";
      if (parsedC.plot) activeClimbPlot = parsedC.plot;
    }
    if (s && document.getElementById("statusText")) document.getElementById("statusText").textContent = `Cached ${s} • Refreshing...`;
  } catch (e) {}
}

function initApp() {
  const athleteEl = document.getElementById("athleteIdInput");
  const icuEl = document.getElementById("icuKeyInput");
  const gemEl = document.getElementById("geminiKeyInput");
  if (athleteEl) athleteEl.value = localStorage.getItem("icu_athlete") || "i304327";
  if (icuEl) icuEl.value = localStorage.getItem("icu_key") || "";
  if (gemEl) gemEl.value = localStorage.getItem("gemini_key") || "";
  hydrateCachedData();
  const workoutDateEl = document.getElementById("workoutDate");
  if (workoutDateEl) workoutDateEl.value = getDefaultWorkoutDate();
  setChartMode("load");

  const trendCanvas = document.getElementById("trendCanvas");
  if (trendCanvas && !trendCanvas.dataset.bound) {
    trendCanvas.dataset.bound = "1";
    trendCanvas.addEventListener("click", e => handleCanvasTouch(e.clientX));
    trendCanvas.addEventListener("touchmove", e => e.touches.length && handleCanvasTouch(e.touches[0].clientX), { passive: true });
  }

  if (!localStorage.getItem("icu_key") || !localStorage.getItem("gemini_key")) {
    document.getElementById("settingsPanel")?.classList.add("open");
    const coachOut = document.getElementById("coachOutput");
    if (coachOut) coachOut.textContent = "Tap Keys above to enter your Intervals.icu and Gemini API keys.";
  } else {
    syncAll();
  }
}

function toggleSettings() {
  document.getElementById("settingsPanel")?.classList.toggle("open");
}

function saveKeys() {
  localStorage.setItem("icu_athlete", (document.getElementById("athleteIdInput")?.value || "").trim());
  localStorage.setItem("icu_key", (document.getElementById("icuKeyInput")?.value || "").trim());
  localStorage.setItem("gemini_key", (document.getElementById("geminiKeyInput")?.value || "").trim());
  document.getElementById("settingsPanel")?.classList.remove("open");
  syncAll();
}

function showError(msg) {
  const el = document.getElementById("errorBox");
  if (el) el.textContent = msg || "";
}

function latestMetric(arr, f) {
  for (let i = arr.length - 1; i >= 0; i--) if (arr[i][f] != null) return { val: arr[i][f], date: arr[i].date };
  return null;
}

function formatSleep(secs) {
  if (secs == null) return "--";
  const h = Math.floor(secs / 3600), m = Math.round((secs % 3600) / 60);
  return `${h}h${String(m).padStart(2, "0")}`;
}

function drawSparkline(canvasId, values, color, isBars = false) {
  const c = document.getElementById(canvasId);
  if (!c) return;
  const dpr = window.devicePixelRatio || 1, r = c.getBoundingClientRect();
  if (!r.width || !r.height) return;
  c.width = r.width * dpr; c.height = r.height * dpr;
  const ctx = c.getContext("2d"); ctx.scale(dpr, dpr);
  const pts = values.map((v, i) => ({ v, i })).filter(p => p.v != null);
  if (pts.length < 2) return;
  const min = Math.min(...pts.map(p => p.v)), max = Math.max(...pts.map(p => p.v)), span = max - min || 1;
  const xFor = i => (i / Math.max(1, values.length - 1)) * (r.width - 4) + 2;
  const yFor = v => r.height - 3 - ((v - min) / span) * (r.height - 6);
  if (isBars) {
    const bw = Math.max(2, (r.width / values.length) - 2);
    pts.forEach(p => { ctx.fillStyle = color; const y = yFor(p.v); ctx.fillRect(xFor(p.i) - bw / 2, y, bw, r.height - y); });
  } else {
    ctx.strokeStyle = color; ctx.lineWidth = 1.6; ctx.lineJoin = "round"; ctx.beginPath();
    pts.forEach((p, idx) => idx === 0 ? ctx.moveTo(xFor(p.i), yFor(p.v)) : ctx.lineTo(xFor(p.i), yFor(p.v)));
    ctx.stroke();
  }
}

function setChartMode(mode) {
  chartMode = mode; selectedIndex = cachedWellness.length ? cachedWellness.length - 1 : null;
  ["Load", "Sleep", "Hrv", "Rhr", "Weight"].forEach(k => document.getElementById("tab" + k)?.classList.toggle("active", k.toLowerCase() === mode));
  const legends = {
    load: `<span><i class="dot" style="background:var(--accent);"></i>CTL</span><span><i class="dot" style="background:var(--purple);"></i>ATL</span><span><i class="dot" style="background:var(--green);"></i>TSB</span>`,
    sleep: `<span><i class="dot" style="background:#60a5fa;"></i>Sleep Duration (hrs)</span><span><i class="dot" style="background:var(--green);"></i>7.5h Target</span>`,
    hrv: `<span><i class="dot" style="background:var(--green);"></i>Overnight HRV (ms)</span><span><i class="dot" style="background:#94a3b8;"></i>14d Avg</span>`,
    rhr: `<span><i class="dot" style="background:var(--pink);"></i>Resting HR (bpm)</span><span><i class="dot" style="background:#94a3b8;"></i>14d Avg</span>`,
    weight: `<span><i class="dot" style="background:var(--amber);"></i>Morning Weight (kg)</span><span><i class="dot" style="background:var(--green);"></i>Mallorca Target (78.0kg)</span>`
  };
  const legendEl = document.getElementById("chartLegend");
  if (legendEl) legendEl.innerHTML = legends[mode] || "";
  drawTrendChart();
}

function drawTrendChart() {
  const canvas = document.getElementById("trendCanvas"), readout = document.getElementById("chartReadout");
  if (!canvas) return;
  const dpr = window.devicePixelRatio || 1, rect = canvas.getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  canvas.width = rect.width * dpr; canvas.height = rect.height * dpr;
  const ctx = canvas.getContext("2d"); ctx.scale(dpr, dpr);
  const W = rect.width, H = rect.height; ctx.clearRect(0, 0, W, H);
  if (!cachedWellness.length) {
    ctx.fillStyle = "#94a3b8"; ctx.font = "12px -apple-system,sans-serif"; ctx.textAlign = "center";
    ctx.fillText("Syncing 14-day telemetry...", W / 2, H / 2);
    if (readout) readout.textContent = "";
    return;
  }
  const data = cachedWellness, n = data.length;
  if (selectedIndex == null || selectedIndex >= n) selectedIndex = n - 1;
  const pad = { top: 12, right: 12, bottom: 22, left: 32 }, plotW = W - pad.left - pad.right,
