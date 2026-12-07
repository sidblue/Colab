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
  if (typeof drawPdcChart === "function") drawPdcChart();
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
  const pad = { top: 12, right: 12, bottom: 22, left: 32 }, plotW = W - pad.left - pad.right, plotH = H - pad.top - pad.bottom;
  const xFor = i => pad.left + (n === 1 ? plotW / 2 : (i / (n - 1)) * plotW);

  const drawGrid = (minV, maxV, dec = 0) => {
    const yFor = v => pad.top + ((maxV - v) / (maxV - minV || 1)) * plotH;
    ctx.strokeStyle = "#334155"; ctx.lineWidth = 1; ctx.font = "10px -apple-system,sans-serif"; ctx.fillStyle = "#94a3b8"; ctx.textAlign = "right";
    [maxV, (maxV + minV) / 2, minV].forEach(t => { const y = yFor(t); ctx.beginPath(); ctx.moveTo(pad.left, y); ctx.lineTo(W - pad.right, y); ctx.stroke(); ctx.fillText(t.toFixed(dec), pad.left - 5, y + 3); });
    return yFor;
  };

  const sel = data[selectedIndex], sx = xFor(selectedIndex);

  if (chartMode === "load") {
    const vals = []; data.forEach(d => [d.ctl, d.atl, d.tsb].forEach(v => v != null && vals.push(v)));
    let minV = Math.floor((vals.length ? Math.min(...vals, -10) : -20) - 5), maxV = Math.ceil((vals.length ? Math.max(...vals, 30) : 60) + 5);
    const yFor = drawGrid(minV, maxV, 0);
    if (minV < 0 && maxV > 0) { ctx.strokeStyle = "rgba(148,163,184,0.4)"; ctx.setLineDash([4,4]); ctx.beginPath(); ctx.moveTo(pad.left, yFor(0)); ctx.lineTo(W - pad.right, yFor(0)); ctx.stroke(); ctx.setLineDash([]); }
    const line = (k, c, w) => { ctx.strokeStyle = c; ctx.lineWidth = w; ctx.lineJoin = "round"; ctx.beginPath(); let s = false; data.forEach((d, i) => { if (d[k] == null) return; const x = xFor(i), y = yFor(d[k]); s ? ctx.lineTo(x, y) : (ctx.moveTo(x, y), s = true); }); ctx.stroke(); };
    line("tsb", "#22c55e", 1.75); line("atl", "#a78bfa", 2); line("ctl", "#38bdf8", 2.5);
    ctx.strokeStyle = "rgba(248,250,252,0.35)"; ctx.beginPath(); ctx.moveTo(sx, pad.top); ctx.lineTo(sx, pad.top + plotH); ctx.stroke();
    if (readout) readout.textContent = `${sel.date.slice(5)} • CTL ${sel.ctl != null ? Math.round(sel.ctl) : "--"} | ATL ${sel.atl != null ? Math.round(sel.atl) : "--"} | TSB ${sel.tsb != null ? (sel.tsb > 0 ? "+" + sel.tsb : sel.tsb) : "--"}`;
  } else if (chartMode === "sleep") {
    const yFor = drawGrid(0, 10, 1);
    const yTarget = yFor(7.5); ctx.strokeStyle = "rgba(34,197,94,0.55)"; ctx.setLineDash([4,4]); ctx.beginPath(); ctx.moveTo(pad.left, yTarget); ctx.lineTo(W - pad.right, yTarget); ctx.stroke(); ctx.setLineDash([]);
    const bw = Math.max(6, (plotW / n) * 0.58);
    data.forEach((d, i) => {
      if (d.sleepHours == null) return;
      const x = xFor(i), y = yFor(Math.min(10, d.sleepHours));
      ctx.fillStyle = i === selectedIndex ? "#ffffff" : (d.sleepHours >= 7.2 ? "#60a5fa" : "#f59e0b");
      ctx.fillRect(x - bw / 2, y, bw, pad.top + plotH - y);
    });
    if (readout) readout.textContent = `${sel.date.slice(5)}: ${sel.sleepSecs != null ? formatSleep(sel.sleepSecs) : "no log"}`;
  } else if (chartMode === "weight") {
    const pts = data.map((d, i) => ({ i, v: d.weight })).filter(p => p.v != null);
    const targetSeries = data.map(d => getTargetWeightForDate(d.date));
    const allVals = [...pts.map(p => p.v), ...targetSeries];
    const yFor = drawGrid(Math.floor((Math.min(...allVals) - 0.5) * 2) / 2, Math.ceil((Math.max(...allVals) + 0.5) * 2) / 2, 1);

    ctx.strokeStyle = "rgba(34,197,94,0.75)";
    ctx.lineWidth = 1.75;
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    targetSeries.forEach((tv, idx) => idx === 0 ? ctx.moveTo(xFor(idx), yFor(tv)) : ctx.lineTo(xFor(idx), yFor(tv)));
    ctx.stroke();
    ctx.setLineDash([]);

    if (pts.length) {
      ctx.beginPath();
      pts.forEach((p, idx) => idx === 0 ? ctx.moveTo(xFor(p.i), yFor(p.v)) : ctx.lineTo(xFor(p.i), yFor(p.v)));
      ctx.strokeStyle = "#f59e0b";
      ctx.lineWidth = 2.5;
      ctx.lineJoin = "round";
      ctx.stroke();
      pts.forEach(p => {
        ctx.fillStyle = p.i === selectedIndex ? "#ffffff" : "#f59e0b";
        ctx.beginPath();
        ctx.arc(xFor(p.i), yFor(p.v), p.i === selectedIndex ? 4.5 : 3, 0, Math.PI * 2);
        ctx.fill();
      });
    }

    const selTarget = getTargetWeightForDate(sel.date);
    if (readout) {
      if (sel.weight != null) {
        const diff = Number((sel.weight - selTarget).toFixed(1));
        const diffLabel = diff === 0 ? "on target" : (diff > 0 ? `+${diff} kg vs plan` : `${diff} kg ahead`);
        readout.textContent = `${sel.date.slice(5)}: ${Number(sel.weight).toFixed(1)} kg (Target ${selTarget.toFixed(1)} kg • ${diffLabel})`;
      } else {
        readout.textContent = `${sel.date.slice(5)}: no log (Target ${selTarget.toFixed(1)} kg)`;
      }
    }
  } else {
    const map = { hrv: { k: "hrv", c: "#22c55e", unit: "ms", dec: 0 }, rhr: { k: "restingHR", c: "#f472b6", unit: "bpm", dec: 0 } }[chartMode];
    const pts = data.map((d, i) => ({ i, v: d[map.k] })).filter(p => p.v != null);
    if (!pts.length) {
      ctx.fillStyle = "#94a3b8"; ctx.font = "12px -apple-system,sans-serif"; ctx.textAlign = "center";
      ctx.fillText(`No ${map.unit} logged in last 14 days`, W / 2, H / 2);
      if (readout) readout.textContent = "No data";
      return;
    }
    const raw = pts.map(p => p.v), padV = 3;
    const yFor = drawGrid(Math.floor(Math.min(...raw) - padV), Math.ceil(Math.max(...raw) + padV), map.dec);
    const avg = raw.reduce((a, b) => a + b, 0) / raw.length;
    ctx.strokeStyle = "rgba(148,163,184,0.45)"; ctx.setLineDash([4,4]); ctx.beginPath(); ctx.moveTo(pad.left, yFor(avg)); ctx.lineTo(W - pad.right, yFor(avg)); ctx.stroke(); ctx.setLineDash([]);
    ctx.beginPath(); pts.forEach((p, idx) => idx === 0 ? ctx.moveTo(xFor(p.i), yFor(p.v)) : ctx.lineTo(xFor(p.i), yFor(p.v)));
    ctx.strokeStyle = map.c; ctx.lineWidth = 2.5; ctx.lineJoin = "round"; ctx.stroke();
    pts.forEach(p => { ctx.fillStyle = p.i === selectedIndex ? "#ffffff" : map.c; ctx.beginPath(); ctx.arc(xFor(p.i), yFor(p.v), p.i === selectedIndex ? 4.5 : 3, 0, Math.PI * 2); ctx.fill(); });
    if (readout) readout.textContent = `${sel.date.slice(5)}: ${sel[map.k] != null ? Number(sel[map.k]).toFixed(map.dec) + " " + map.unit : "no log"}`;
  }
  ctx.fillStyle = "#94a3b8"; ctx.font = "10px -apple-system,sans-serif"; ctx.textAlign = "center";
  [...new Set(n > 2 ? [0, Math.floor((n - 1) / 2), n - 1] : [0, n - 1])].forEach(idx => ctx.fillText(data[idx].date.slice(5), xFor(idx), H - 5));
}

function drawClimbCanvas(splits, altSlice) {
  const wrap = document.getElementById("climbVisualWrap"), canvas = document.getElementById("climbCanvas");
  if (!wrap || !canvas) return;
  if (!splits?.length) { wrap.style.display = "none"; return; }
  wrap.style.display = "block";
  const dpr = window.devicePixelRatio || 1, rect = canvas.getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  canvas.width = rect.width * dpr; canvas.height = rect.height * dpr;
  const ctx = canvas.getContext("2d"); ctx.scale(dpr, dpr);
  const W = rect.width, H = rect.height, pad = { top: 10, right: 10, bottom: 18, left: 30 };
  const plotW = W - pad.left - pad.right, plotH = H - pad.top - pad.bottom;
  const xFor = i => pad.left + (i / Math.max(1, splits.length - 1)) * plotW;

  if (altSlice?.length > 1) {
    const minA = Math.min(...altSlice), maxA = Math.max(...altSlice), spanA = maxA - minA || 1;
    ctx.beginPath();
    altSlice.forEach((a, i) => { const x = pad.left + (i / (altSlice.length - 1)) * plotW, y = pad.top + ((maxA - a) / spanA) * plotH; i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y); });
    ctx.lineTo(pad.left + plotW, pad.top + plotH); ctx.lineTo(pad.left, pad.top + plotH); ctx.closePath();
    ctx.fillStyle = "rgba(100,116,139,0.22)"; ctx.fill();
  }
  const wVals = splits.map(s => s.w).filter(Boolean);
  const minW = Math.max(0, Math.min(...wVals) - 30), maxW = Math.max(...wVals) + 30;
  const yW = v => pad.top + ((maxW - v) / (maxW - minW || 1)) * plotH;
  ctx.fillStyle = "#94a3b8"; ctx.font = "10px -apple-system,sans-serif"; ctx.textAlign = "right";
  ctx.fillText(Math.round(maxW) + "W", pad.left - 4, pad.top + 8); ctx.fillText(Math.round(minW) + "W", pad.left - 4, pad.top + plotH);

  ctx.strokeStyle = "#38bdf8"; ctx.lineWidth = 2.2; ctx.beginPath();
  splits.forEach((s, i) => { if (!s.w) return; i === 0 ? ctx.moveTo(xFor(i), yW(s.w)) : ctx.lineTo(xFor(i), yW(s.w)); });
  ctx.stroke();

  const hrVals = splits.map(s => s.hr).filter(Boolean);
  if (hrVals.length) {
    const minH = Math.min(...hrVals) - 5, maxH = Math.max(...hrVals) + 5;
    const yH = v => pad.top + ((maxH - v)
