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

async function fetchPowerCurves(athleteId, headers) {
  try {
    const res = await fetch(`https://intervals.icu/api/v1/athlete/${athleteId}/power-curves?type=Ride`, { headers });
    if (!res.ok) {
      pdcStatusMsg = `Power curve HTTP ${res.status}`;
      return null;
    }
    const data = await res.json();
    const curves = Array.isArray(data) ? data : (Array.isArray(data?.curves) ? data.curves : []);
    if (!curves.length) {
      pdcStatusMsg = "No power curve data returned";
      return null;
    }
    const pickCurve = matcher => curves.find(c => matcher(String(c.id || c.name || c.label || "").toLowerCase())) || null;
    const recent42 = pickCurve(s => s.includes("42") || s.includes("6w") || s.includes("recent"));
    const allTime = pickCurve(s => s.includes("all") || s.includes("season") || s.includes("year"));
    const extractPoints = curve => {
      if (!curve) return [];
      const secs = curve.secs || curve.durations || curve.x || [];
      const watts = curve.watts || curve.values || curve.y || [];
      if (Array.isArray(secs) && Array.isArray(watts)) {
        return secs.map((t, i) => ({ t: Number(t), w: Number(watts[i]) })).filter(p => p.t > 0 && p.w > 0);
      }
      if (Array.isArray(curve.points)) {
        return curve.points.map(p => ({ t: Number(p.secs ?? p.x ?? p.t), w: Number(p.watts ?? p.y ?? p.w) })).filter(p => p.t > 0 && p.w > 0);
      }
      return [];
    };
    const p42 = extractPoints(recent42 || curves[0]);
    const pAll = extractPoints(allTime || (curves.length > 1 ? curves[1] : curves[0]));
    pdcStatusMsg = "";
    return { recent42: p42, allTime: pAll };
  } catch (err) {
    pdcStatusMsg = err.message || "Power curve error";
    return null;
  }
}

function drawPdcChart() {
  const canvas = document.getElementById("pdcCanvas");
  const summaryEl = document.getElementById("pdcSummary");
  if (!canvas) return;
  const dpr = window.devicePixelRatio || 1, rect = canvas.getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  canvas.width = rect.width * dpr; canvas.height = rect.height * dpr;
  const ctx = canvas.getContext("2d"); ctx.scale(dpr, dpr);
  const W = rect.width, H = rect.height; ctx.clearRect(0, 0, W, H);

  if (!cachedPdc || (!cachedPdc.recent42?.length && !cachedPdc.allTime?.length)) {
    ctx.fillStyle = "#94a3b8"; ctx.font = "12px -apple-system,sans-serif"; ctx.textAlign = "center";
    ctx.fillText(pdcStatusMsg || "Sync to load 42d vs All-Time power curve", W / 2, H / 2);
    if (summaryEl) summaryEl.textContent = "";
    return;
  }

  const wLatest = latestMetric(cachedWellness, "weight");
  const weightKg = (pdcUnit === "wkg" && wLatest?.val) ? Number(wLatest.val) : null;
  const convert = w => weightKg ? w / weightKg : w;
  const dec = weightKg ? 2 : 0;
  const unitLabel = weightKg ? "W/kg" : "W";

  const pts42 = (cachedPdc.recent42 || []).map(p => ({ t: p.t, v: convert(p.w) }));
  const ptsAll = (cachedPdc.allTime || []).map(p => ({ t: p.t, v: convert(p.w) }));
  const allVals = [...pts42, ...ptsAll].map(p => p.v).filter(v => isFinite(v) && v > 0);
  if (!allVals.length) return;

  const minV = Math.max(0, Math.floor(Math.min(...allVals) * 0.9));
  const maxV = Math.ceil(Math.max(...allVals) * 1.05);
  const minT = Math.max(1, Math.min(...[...pts42, ...ptsAll].map(p => p.t)));
  const maxT = Math.max(minT + 1, Math.max(...[...pts42, ...ptsAll].map(p => p.t)));

  const pad = { top: 12, right: 12, bottom: 22, left: 38 };
  const plotW = W - pad.left - pad.right, plotH = H - pad.top - pad.bottom;
  const logMin = Math.log10(minT), logMax = Math.log10(maxT);
  const xFor = t => pad.left + ((Math.log10(Math.max(minT, t)) - logMin) / (logMax - logMin || 1)) * plotW;
  const yFor = v => pad.top + ((maxV - v) / (maxV - minV || 1)) * plotH;

  ctx.strokeStyle = "#334155"; ctx.lineWidth = 1; ctx.font = "10px -apple-system,sans-serif"; ctx.fillStyle = "#94a3b8"; ctx.textAlign = "right";
  [maxV, (maxV + minV) / 2, minV].forEach(val => {
    const y = yFor(val);
    ctx.beginPath(); ctx.moveTo(pad.left, y); ctx.lineTo(W - pad.right, y); ctx.stroke();
    ctx.fillText(val.toFixed(dec), pad.left - 5, y + 3);
  });

  const drawCurve = (pts, color, width) => {
    if (!pts.length) return;
    ctx.strokeStyle = color; ctx.lineWidth = width; ctx.lineJoin = "round"; ctx.beginPath();
    pts.forEach((p, i) => i === 0 ? ctx.moveTo(xFor(p.t), yFor(p.v)) : ctx.lineTo(xFor(p.t), yFor(p.v)));
    ctx.stroke();
  };
  drawCurve(ptsAll, "#94a3b8", 1.6);
  drawCurve(pts42, "#38bdf8", 2.4);

  ctx.fillStyle = "#94a3b8"; ctx.textAlign = "center";
  const ticks = [{ sec: 5, label: "5s" }, { sec: 60, label: "1m" }, { sec: 240, label: "4m" }, { sec: 1200, label: "20m" }];
  ticks.forEach(tk => {
    if (tk.sec >= minT && tk.sec <= maxT) ctx.fillText(tk.label, xFor(tk.sec), H - 5);
  });

  if (summaryEl) {
    const findNear = (pts, sec) => {
      if (!pts.length) return null;
      return pts.reduce((best, cur) => Math.abs(cur.t - sec) < Math.abs(best.t - sec) ? cur : best, pts[0]).v;
    };
    const m4 = findNear(pts42, 240);
    const m20 = findNear(pts42, 1200);
    const parts = [];
    if (m4 != null) parts.push(`4m: ${m4.toFixed(dec)} ${unitLabel}`);
    if (m20 != null) parts.push(`20m: ${m20.toFixed(dec)} ${unitLabel}`);
    summaryEl.textContent = parts.length ? `42d ${parts.join(" • ")}` : "";
  }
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
    const yH = v => pad.top + ((maxH - v) / (maxH - minH || 1)) * plotH;
    ctx.strokeStyle = "#f472b6"; ctx.lineWidth = 1.8; ctx.beginPath();
    splits.forEach((s, i) => { if (!s.hr) return; i === 0 ? ctx.moveTo(xFor(i), yH(s.hr)) : ctx.lineTo(xFor(i), yH(s.hr)); });
    ctx.stroke();
  }
  ctx.fillStyle = "#94a3b8"; ctx.textAlign = "center";
  ctx.fillText("0s", pad.left, H - 4); ctx.fillText(splits[splits.length - 1].t + "s", pad.left + plotW, H - 4);
}

function handleCanvasTouch(cx) {
  if (!cachedWellness.length) return;
  const canvas = document.getElementById("trendCanvas");
  if (!canvas) return;
  const rect = canvas.getBoundingClientRect();
  const relX = Math.max(0, Math.min(rect.width - 44, cx - rect.left - 32));
  selectedIndex = Math.round((relX / Math.max(1, rect.width - 44)) * (cachedWellness.length - 1));
  drawTrendChart();
}

window.addEventListener("resize", () => {
  drawTrendChart();
  drawPdcChart();
  if (activeClimbPlot && activeCoachTab === "climb") drawClimbCanvas(activeClimbPlot.splits, activeClimbPlot.alt);
  if (typeof renderMealPlan === "function") renderMealPlan();
});

async function callGemini(promptText) {
  const geminiKey = (localStorage.getItem("gemini_key") || "").replace(/[\s"']/g, "");
  if (!geminiKey) throw new Error("Tap Keys to enter your Gemini API key.");
  const listRes = await fetch(`https://generativelanguage.googleapis.com/v1beta/models?key=${geminiKey}`);
  if (!listRes.ok) { const e = await listRes.json().catch(() => ({})); throw new Error(`Gemini HTTP ${listRes.status}: ${e.error?.message || listRes.statusText}`); }
  const listData = await listRes.json();
  const models = (listData.models || []).filter(m => m.supportedGenerationMethods?.includes("generateContent") && m.name.includes("gemini") && !m.name.includes("embedding")).map(m => m.name);
  for (const m of models) {
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/${m}:generateContent?key=${geminiKey}`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ contents: [{ parts: [{ text: promptText }] }] })
    });
    if (res.ok) { const d = await res.json(); return d.candidates[0].content.parts[0].text; }
  }
  throw new Error("All Gemini models busy (503). Try again shortly.");
}

function extractClimbsFromStreams(streamsArr, rideMeta) {
  const byType = {};
  (streamsArr || []).forEach(s => { if (s.type && Array.isArray(s.data)) byType[s.type] = s.data; });
  const time = byType.time || [], watts = byType.watts || byType.fixed_watts || [], hr = byType.heartrate || byType.fixed_heartrate || [], alt = byType.altitude || [], dist = byType.distance || [];
  const n = Math.min(time.length, watts.length || time.length);
  if (n < 30) return { note: "No second-by-second power stream recorded for this ride." };
  const segments = [];
  if (alt.length >= n && dist.length >= n) {
    let start = null;
    for (let i = 15; i < n; i += 15) {
      const dDist = dist[i] - dist[i - 15], dAlt = alt[i] - alt[i - 15];
      const grade = dDist > 5 ? (dAlt / dDist) * 100 : 0;
      if (grade >= 3.2 && start === null) start = i - 15;
      else if ((grade < 2.0 || i + 15 >= n) && start !== null) {
        if (time[i] - time[start] >= 90 && (alt[i] - alt[start]) >= 25) segments.push([start, i]);
        start = null;
      }
    }
  }
  if (!segments.length && watts.length >= 240) {
    let bestAvg = 0, bestIdx = 0;
    for (let i = 0; i <= watts.length - 240; i += 5) {
      let sum = 0; for (let j = i; j < i + 240; j++) sum += (watts[j] || 0);
      if (sum / 240 > bestAvg) { bestAvg = sum / 240; bestIdx = i; }
    }
    segments.push([bestIdx, bestIdx + 240]);
  }
  const avgSlice = (arr, a, b) => { let s = 0, c = 0; for (let k = a; k < b && k < arr.length; k++) if (arr[k] > 0) { s += arr[k]; c++; } return c ? Math.round(s / c) : null; };
  const climbs = segments.slice(0, 4).map(([a, b], idx) => {
    const mid = Math.floor((a + b) / 2), durSec = Math.round(time[b] - time[a]);
    const elevGain = alt.length > b ? Math.round(alt[b] - alt[a]) : 0, distM = dist.length > b ? Math.round(dist[b] - dist[a]) : 0;
    const avgW = avgSlice(watts, a, b), w1 = avgSlice(watts, a, mid), w2 = avgSlice(watts, mid, b);
    const trace = [], altTrace = [];
    for (let k = a; k < b; k += 10) {
      const endK = Math.min(b, k + 10);
      trace.push({ t: Math.round(time[k] - time[a]), w: avgSlice(watts, k, endK), hr: avgSlice(hr, k, endK) });
      if (alt.length > k) altTrace.push(alt[k]);
    }
    return {
      climbNum: idx + 1, durationSec: durSec, elevGainM: elevGain, avgGradePct: distM > 0 ? Number(((elevGain / distM) * 100).toFixed(1)) : 0,
      avgWatts: avgW, firstHalfWatts: w1, secondHalfWatts: w2, firstHalfHR: avgSlice(hr, a, mid), secondHalfHR: avgSlice(hr, mid, b),
      splits10s: trace, altTrace
    };
  });
  return { ride: rideMeta.name, date: rideMeta.date, climbs };
}

async function analyzeLatestClimb(rideIdx) {
  if (!cachedRides.length) { showError("Sync rides first to inspect climb streams."); return; }
  activeClimbRideIdx = rideIdx != null ? rideIdx : cachedRides.length - 1;
  switchCoachTab("climb");
  const target = cachedRides[activeClimbRideIdx];
  const icuKey = localStorage.getItem("icu_key"), outEl = document.getElementById("climbOutput"), btn = document.getElementById("refreshCoachBtn");
  if (btn) btn.disabled = true;
  if (outEl) outEl.textContent = `Fetching 1Hz power & HR streams for "${target.name}"...`;
  try {
    const res = await fetch(`https://intervals.icu/api/v1/activity/${target.id}/streams.json?types=time,watts,heartrate,altitude,distance`, {
      headers: { "Authorization": "Basic " + btoa("API_KEY:" + icuKey) }
    });
    if (!res.ok) throw new Error("Streams HTTP " + res.status);
    const report = extractClimbsFromStreams(await res.json(), target);
    const summaryBox = document.getElementById("climbSummaryBox");
    if (report.climbs?.length) {
      const c0 = report.climbs[0];
      activeClimbPlot = { splits: c0.splits10s, alt: c0.altTrace };
      drawClimbCanvas(c0.splits10s, c0.altTrace);
      if (summaryBox) summaryBox.innerHTML = report.climbs.map(c => `<div class="climb-pill"><strong style="color:var(--accent);">Effort #${c.climbNum} (${Math.floor(c.durationSec/60)}m${c.durationSec%60}s &bull; ${c.elevGainM}m @ ${c.avgGradePct}%)</strong><br/>Avg ${c.avgWatts}W &bull; 1st Half: ${c.firstHalfWatts}W (${c.firstHalfHR || "--"} bpm) &rarr; 2nd Half: ${c.secondHalfWatts}W (${c.secondHalfHR || "--"} bpm)</div>`).join("");
    } else {
      activeClimbPlot = null; drawClimbCanvas([], []);
      if (summaryBox) summaryBox.innerHTML = `<div class="climb-pill">${report.note || "No climbs detected."}</div>`;
    }
    const prompt = `You are an expert cycling coach critiquing second-by-second climb pacing from 1Hz power and heart rate streams. Analyze 1st-half vs 2nd-half power split, surging vs steady torque, and HR decoupling. Give 3 concise takeaways (no markdown asterisks).\nData: ${JSON.stringify(report)}`;
    const reply = await callGemini(prompt);
    if (outEl) outEl.textContent = reply;
    localStorage.setItem("icu_cached_climb", JSON.stringify({ pills: summaryBox?.innerHTML || "", text: reply, plot: activeClimbPlot }));
  } catch (err) { if (outEl) outEl.textContent = err.message; }
  finally { if (btn) btn.disabled = false; }
}

async function syncAll() {
  const athleteId = localStorage.getItem("icu_athlete") || "i304327", icuKey = localStorage.getItem("icu_key");
  if (!icuKey) { showError("Tap Keys to enter your Intervals.icu and Gemini API keys."); return; }
  showError("");
  const syncBtn = document.getElementById("syncBtn");
  const statusEl = document.getElementById("statusText");
  if (syncBtn) syncBtn.disabled = true;
  if (statusEl) statusEl.textContent = "Syncing 14-day telemetry...";
  const today = new Date(), newestStr = today.toISOString().slice(0, 10);
  const oldest14Str = new Date(today.getTime() - 13 * 86400000).toISOString().slice(0, 10);
  const oldest7Str = new Date(today.getTime() - 7 * 86400000).toISOString().slice(0, 10);
  const goalDate = localStorage.getItem("icu_goal_date") || "2027-04-26";
  const headers = { "Authorization": "Basic " + btoa("API_KEY:" + icuKey) };
  try {
    const [wRes, aRes, pdc, evRes] = await Promise.all([
      fetch(`https://intervals.icu/api/v1/athlete/${athleteId}/wellness?oldest=${oldest14Str}&newest=${newestStr}`, { headers }),
      fetch(`https://intervals.icu/api/v1/athlete/${athleteId}/activities?oldest=${oldest7Str}&newest=${newestStr}`, { headers }),
      fetchPowerCurves(athleteId, headers),
      fetch(`https://intervals.icu/api/v1/athlete/${athleteId}/events?oldest=${newestStr}&newest=${goalDate}`, { headers })
    ]);
    if (!wRes.ok) throw new Error("Wellness HTTP " + wRes.status);
    if (!aRes.ok) throw new Error("Activities HTTP " + aRes.status);
    const wellnessRaw = await wRes.json(), activitiesRaw = await aRes.json();
    if (pdc) { cachedPdc = pdc; localStorage.setItem("icu_cached_pdc", JSON.stringify(cachedPdc)); }
    cachedWellness = wellnessRaw.map(w => ({
      date: w.id, ctl: w.ctl, atl: w.atl, tsb: (w.ctl != null && w.atl != null) ? Number((w.ctl - w.atl).toFixed(1)) : null,
      restingHR: w.restingHR, hrv: w.hrv, sleepSecs: w.sleepSecs, sleepHours: w.sleepSecs != null ? Number((w.sleepSecs / 3600).toFixed(2)) : null, weight: w.weight
    }));
    selectedIndex = cachedWellness.length ? cachedWellness.length - 1 : null;
    cachedRides = activitiesRaw
      .filter(a => a && (a.name || a.type) && (a.distance > 0 || a.moving_time > 0))
      .map(a => ({
        id: a.id, stravaId: a.strava_id || a.external_id || null,
        date: a.start_date_local?.slice(0, 10), name: a.name || a.type,
        min: a.moving_time ? Math.round(a.moving_time / 60) : 0, km: a.distance ? (a.distance / 1000).toFixed(1) : "0",
        elevM: a.total_elevation_gain || 0, np: a.icu_weighted_avg_watts || null, load: a.icu_training_load || null
      }));
    if (evRes.ok) {
      const evRaw = await evRes.json();
      cachedFutureEvents = (Array.isArray(evRaw) ? evRaw : [])
        .filter(e => e.category === "WORKOUT" && e.icu_training_load > 0)
        .map(e => ({ date: (e.start_date_local || "").slice(0, 10), load: Number(e.icu_training_load) }));
      localStorage.setItem("icu_cached_future_events", JSON.stringify(cachedFutureEvents));
    }
    localStorage.setItem("icu_cached_wellness", JSON.stringify(cachedWellness));
    localStorage.setItem("icu_cached_rides", JSON.stringify(cachedRides));
    localStorage.setItem("icu_last_sync", newestStr);
    const workoutDateEl = document.getElementById("workoutDate");
    if (workoutDateEl) workoutDateEl.value = getDefaultWorkoutDate();
    renderDashboard();
    if (statusEl) statusEl.textContent = `Synced ${newestStr}`;
    await runGemini();
    await generatePostRideDebrief(false);
  } catch (err) {
    showError(err.message);
    if (statusEl) statusEl.textContent = "Sync failed";
  } finally {
    if (syncBtn) syncBtn.disabled = false;
  }
}

function renderDashboard() {
  const latest = cachedWellness[cachedWellness.length - 1] || {}, todayStr = latest.date || new Date().toISOString().slice(0, 10);
  const ctlEl = document.getElementById("ctlVal"), atlEl = document.getElementById("atlVal");
  if (ctlEl) ctlEl.textContent = latest.ctl != null ? Math.round(latest.ctl) : "--";
  if (atlEl) atlEl.textContent = latest.atl != null ? Math.round(latest.atl) : "--";
  const tsbEl = document.getElementById("tsbVal"), tagEl = document.getElementById("tsbTag");
  if (tsbEl && tagEl && latest.tsb != null) {
    tsbEl.textContent = latest.tsb > 0 ? `+${latest.tsb}` : latest.tsb;
    if (latest.tsb > 5) { tsbEl.style.color = tagEl.style.color = "var(--green)"; tagEl.textContent = "Fresh"; }
    else if (latest.tsb < -20) { tsbEl.style.color = tagEl.style.color = "var(--red)"; tagEl.textContent = "High Fatigue"; }
    else { tsbEl.style.color = tagEl.style.color = "var(--amber)"; tagEl.textContent = "Productive"; }
  }
  const sleep = latestMetric(cachedWellness, "sleepSecs");
  if (document.getElementById("sleepVal")) document.getElementById("sleepVal").textContent = sleep ? formatSleep(sleep.val) : "--";
  if (document.getElementById("sleepTag")) document.getElementById("sleepTag").textContent = sleep && sleep.date !== todayStr ? sleep.date.slice(5) : "last night";
  const hrv = latestMetric(cachedWellness, "hrv");
  if (document.getElementById("hrvVal")) document.getElementById("hrvVal").textContent = hrv ? Math.round(hrv.val) : "--";
  if (document.getElementById("hrvTag")) document.getElementById("hrvTag").textContent = hrv && hrv.date !== todayStr ? `ms (${hrv.date.slice(5)})` : "ms";
  const rhr = latestMetric(cachedWellness, "restingHR");
  if (document.getElementById("rhrVal")) document.getElementById("rhrVal").textContent = rhr ? Math.round(rhr.val) : "--";
  if (document.getElementById("rhrTag")) document.getElementById("rhrTag").textContent = rhr && rhr.date !== todayStr ? `bpm (${rhr.date.slice(5)})` : "bpm";
  const weight = latestMetric(cachedWellness, "weight");
  if (document.getElementById("weightVal")) document.getElementById("weightVal").textContent = weight ? Number(weight.val).toFixed(1) : "--";
  if (document.getElementById("weightTag")) document.getElementById("weightTag").textContent = weight && weight.date !== todayStr ? `kg (${weight.date.slice(5)})` : "kg";

  drawSparkline("spSleep", cachedWellness.map(d => d.sleepHours), "#60a5fa", true);
  drawSparkline("spHrv", cachedWellness.map(d => d.hrv), "#22c55e");
  drawSparkline("spRhr", cachedWellness.map(d => d.restingHR), "#f472b6");
  drawSparkline("spWeight", cachedWellness.map(d => d.weight), "#f59e0b");
  drawTrendChart();
  drawPdcChart();
  if (typeof renderMealPlan === "function") renderMealPlan();

  const listEl = document.getElementById("ridesList");
  if (!listEl) return;
  if (!cachedRides.length) { listEl.textContent = "No rides recorded in the last 7 days."; return; }
  listEl.innerHTML = cachedRides.map((r, idx) => {
    const stravaNum = String(r.stravaId || "").replace(/\D/g, "");
    const stravaBtn = stravaNum ? ` &bull; <a href="https://www.strava.com/activities/${stravaNum}" target="_blank" rel="noopener" onclick="event.stopPropagation()" style="color:var(--accent); text-decoration:none; font-weight:600;">Strava ↗</a>` : "";
    return `<div class="ride-row" onclick="analyzeLatestClimb(${idx})">
      <div><div style="font-weight:600; color:var(--text);">${r.name}</div><div class="sub">${r.date} &bull; ${r.km} km &bull; ${r.min} min &bull; ${r.elevM}m${stravaBtn}</div></div>
      <div style="text-align:right;"><div style="font-weight:700; color:var(--accent);">${r.np ? r.np + "W NP" : "--"}</div><div class="sub">${r.load ? "Load " + r.load : "Tap for climbs"}</div></div>
    </div>`;
  }).join("");
}

async function runGemini() {
  switchCoachTab("brief");
  const outEl = document.getElementById("coachOutput"), btn = document.getElementById("refreshCoachBtn"), question = (document.getElementById("customQuestion")?.value || "").trim();
  if (btn) btn.disabled = true;
  if (outEl && (!outEl.textContent || outEl.textContent === "Loading telemetry...")) outEl.textContent = "Analyzing telemetry with Gemini...";
  const todayStr = new Date().toISOString().slice(0, 10);
  const todaysRides = cachedRides.filter(r => r.date === todayStr);
  const section3Instruction = todaysRides.length
    ? `3) Post-Ride Recovery & Tomorrow's Session: The athlete ALREADY completed ${todaysRides.map(r => `"${r.name}" (${r.min} min, ${r.np ? r.np + "W NP, " : ""}Load ${r.load || "--"})`).join(" and ")} today (${todayStr}). Do NOT prescribe another ride for today—focus on recovery today and recommend tomorrow's session.`
    : `3) Today's Recommended Session: No ride has been completed yet today (${todayStr}), so prescribe today's optimal session.`;

  const prompt = `You are an expert endurance cycling coach analyzing 14-day Intervals.icu and Health Connect data.
Today's Date: ${todayStr}
${question ? "Athlete Question: " + question : `Provide a concise mobile briefing covering:
1) Form & Recovery (CTL/ATL/TSB, Sleep, HRV, Resting HR)
2) 14-Day Weight & Climbing W/kg Trajectory vs the 20-week Mallorca target (78.0 kg by 2027-04-26, including 4m & 20m power curve)
${section3Instruction}`}
Keep formatting plain and concise for a phone screen (no markdown asterisks).
Wellness (last 14 days): ${JSON.stringify(cachedWellness)}
Power Curve (42d vs All-Time): ${JSON.stringify(cachedPdc)}
Rides (last 7 days): ${JSON.stringify(cachedRides)}`;
  try {
    const reply = await callGemini(prompt);
    if (outEl) outEl.textContent = reply;
    if (!question) localStorage.setItem("icu_cached_briefing", reply);
    const qInput = document.getElementById("customQuestion");
    if (qInput) qInput.value = "";
  } catch (err) {
    if (outEl) outEl.textContent = err.message;
  } finally {
    if (btn) btn.disabled = false;
  }
}

async function generateWorkout() {
  const btn = document.getElementById("genWorkoutBtn"), goal = (document.getElementById("workoutGoal")?.value || "").trim();
  if (btn) { btn.disabled = true; btn.textContent = "Building..."; }
  if (document.getElementById("pushStatus")) document.getElementById("pushStatus").textContent = "";
  showError("");
  const targetDate = getDefaultWorkoutDate();
  const prompt = `Create a structured cycling workout in valid Intervals.icu workout builder text syntax based on the athlete's current form, recovery, and goal for ${targetDate}.
Athlete Wellness & Form: ${JSON.stringify(cachedWellness.slice(-5))}
Power Curve: ${JSON.stringify(cachedPdc)}
Recent Rides: ${JSON.stringify(cachedRides)}
Requested Focus: ${goal || "Prescribe the optimal session for " + targetDate + " based on current TSB, HRV/sleep recovery, and 4-minute climbing power development"}
Return ONLY valid JSON with two keys: "name" and "description". No markdown fences.
CRITICAL RULES FOR "description": Use section headers (Warmup, Main Set, Cooldown), each step starting with "- " followed by duration and % FTP, and "4x" on its own line for repeats.`;
  try {
    let raw = await callGemini(prompt); raw = raw.replace(/^```json\s*/i, "").replace(/```\s*$/, "").trim();
    const parsed = JSON.parse(raw);
    if (document.getElementById("workoutName")) document.getElementById("workoutName").value = parsed.name || "Gemini Structured Ride";
    if (document.getElementById("workoutDate")) document.getElementById("workoutDate").value = targetDate;
    if (document.getElementById("workoutSteps")) document.getElementById("workoutSteps").value = parsed.description || "";
    if (document.getElementById("workoutEditor")) document.getElementById("workoutEditor").style.display = "block";
  } catch (err) {
    showError("Workout generation failed: " + err.message);
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = "Generate Session"; }
  }
}

async function pushWorkoutToIcu() {
  const athleteId = localStorage.getItem("icu_athlete") || "i304327", icuKey = localStorage.getItem("icu_key");
  const name = (document.getElementById("workoutName")?.value || "").trim(), dateStr = document.getElementById("workoutDate")?.value || "";
  const type = document.getElementById("workoutType")?.value || "Ride", description = (document.getElementById("workoutSteps")?.value || "").trim();
  if (!icuKey || !name || !dateStr || !description) { showError("Ensure API key, title, date, and workout steps are filled in."); return; }
  const btn = document.getElementById("pushWorkoutBtn"), statusEl = document.getElementById("pushStatus");
  if (btn) btn.disabled = true;
  if (statusEl) statusEl.textContent = "";
  showError("");
  try {
    const res = await fetch(`https://intervals.icu/api/v1/athlete/${athleteId}/events`, {
      method: "POST", headers: { "Authorization": "Basic " + btoa("API_KEY:" + icuKey), "Content-Type": "application/json" },
      body: JSON.stringify({ category: "WORKOUT", start_date_local: dateStr + "T00:00:00", type, name, description })
    });
    if (!res.ok) throw new Error("Push failed (" + res.status + "): " + (await res.text()));
    if (statusEl) statusEl.textContent = `✓ Pushed "${name}" to ${dateStr} on Intervals.icu!`;
  } catch (err) {
    showError(err.message);
  } finally {
    if (btn) btn.disabled = false;
  }
}

async function generatePostRideDebrief(forceRefresh = false) {
  const metaEl = document.getElementById("postRideMeta");
  const bodyEl = document.getElementById("postRideDebriefBody");
  if (!metaEl || !bodyEl) return;

  const athleteId = (localStorage.getItem("icu_athlete") || "i304327").trim();
  const icuKey = (localStorage.getItem("icu_key") || "").replace(/[\s"']/g, "");
  const geminiKey = (localStorage.getItem("gemini_key") || "").replace(/[\s"']/g, "");

  if (!icuKey || !geminiKey) {
    bodyEl.textContent = "Tap Keys above to add your Intervals.icu and Gemini API keys.";
    return;
  }

  const authHeader = "Basic " + btoa("API_KEY:" + icuKey);
  const todayStr = new Date().toISOString().slice(0, 10);
  const oldest7Str = new Date(Date.now() - 7 * 86400000).toISOString().slice(0, 10);

  try {
    metaEl.textContent = "Checking latest completed ride...";

    const actRes = await fetch(
      `https://intervals.icu/api/v1/athlete/${athleteId}/activities?oldest=${oldest7Str}&newest=${todayStr}`,
      { headers: { Authorization: authHeader } }
    );
    if (!actRes.ok) throw new Error(`Intervals.icu HTTP ${actRes.status}`);
    const activities = await actRes.json();

    const rides = (Array.isArray(activities) ? activities : [])
      .filter(a => a && (!a.type || /ride/i.test(a.type)) && (a.moving_time || 0) > 300)
      .sort((a, b) => new Date(b.start_date_local || 0) - new Date(a.start_date_local || 0));

    if (!rides.length) {
      metaEl.textContent = "No rides over 5 min in last 7 days";
      bodyEl.textContent = "Complete and sync a ride to see your post-session evaluation.";
      return;
    }

    const latest = rides[0];
    const cacheKey = `icu_debrief_${latest.id}`;
    const mins = Math.round((latest.moving_time || 0) / 60);
    const km = latest.distance ? (latest.distance / 1000).toFixed(1) : "0.0";
    const np = latest.icu_weighted_avg_watts ? `${latest.icu_weighted_avg_watts}W NP` : "--";
    const tss = latest.icu_training_load != null ? `${Math.round(latest.icu_training_load)} TSS` : "--";

    metaEl.textContent = `${latest.name || latest.type} • ${latest.start_date_local?.slice(0, 10) || ""} • ${km} km • ${mins}m • ${np} • ${tss}`;

    const cached = localStorage.getItem(cacheKey);
    if (cached && !forceRefresh) {
      bodyEl.textContent = cached;
      return;
    }

    bodyEl.textContent = "Analyzing interval laps, power targets, and cardiac drift...";

    let intervalsSummary = "No structured laps recorded.";
    try {
      const detailRes = await fetch(
        `https://intervals.icu/api/v1/activity/${latest.id}?intervals=true`,
        { headers: { Authorization: authHeader } }
      );
      if (detailRes.ok) {
        const detail = await detailRes.json();
        if (Array.isArray(detail.icu_intervals) && detail.icu_intervals.length) {
          intervalsSummary = detail.icu_intervals
            .map((iv, idx) =>
              `Lap ${idx + 1} (${iv.label || iv.type || "Step"}): ${Math.round(iv.moving_time || 0)}s @ ${iv.average_watts || 0}W avg (target ${iv.target_watts || "none"}W), HR ${iv.average_heartrate || "--"} bpm`
            )
            .join("\n");
        }
      }
    } catch (_) {}

    const prompt = `You are a concise, data-driven cycling coach evaluating an athlete's completed ride.
Ride: ${latest.name || latest.type} (${latest.start_date_local?.slice(0, 10) || ""})
Duration: ${mins} min | Distance: ${km} km
Avg Power: ${latest.average_watts || "--"}W | Normalized Power: ${latest.icu_weighted_avg_watts || "--"}W | IF: ${latest.icu_intensity || "--"} | VI: ${latest.icu_variability_index || "--"}
Avg HR: ${latest.average_heartrate || "--"} bpm | Max HR: ${latest.max_heartrate || "--"} bpm | Decoupling: ${latest.decoupling || "--"}%
TSS: ${Math.round(latest.icu_training_load || 0)} | CTL: ${Math.round(latest.icu_ctl || 0)} | ATL: ${Math.round(latest.icu_atl || 0)}

Recorded Laps / Intervals:
${intervalsSummary}

Write a clear, honest post-ride evaluation in plain text (no markdown asterisks) with 3 short labeled sections:
1. Execution Verdict: Direct verdict (e.g., Nailed It, Slightly Over-Paced, Solid Aerobic Work) and whether the session was executed well.
2. Interval & Pacing Check: Compare actual lap watts against targets (or steady pacing if a free ride) and note any late fade or HR drift.
3. Recovery & Next Step: Note fatigue impact from this TSS and what tomorrow should look like.`;

    const reply = await callGemini(prompt);
    localStorage.setItem(cacheKey, reply);
    bodyEl.textContent = reply;
  } catch (err) {
    bodyEl.textContent = `Could not generate debrief: ${err.message}`;
  }
}

/* 7-Day Meal & Fueling Plan */
const MEAL_STORAGE_KEY = "icu_meal_plan_v1";
const DAY_ORDER = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

const DEFAULT_GROCERY_ITEMS = [
  "Porridge oats, overnight oats & granola",
  "Eggs & extra egg whites",
  "Greek yogurt, skyr & cottage cheese",
  "Chicken breast, turkey mince/meatballs & lean pork/steak",
  "Salmon fillets & white fish (cod/haddock)",
  "Tuna, chickpeas, lentils & black beans",
  "Tofu (optional plant protein swap)",
  "Brown rice, quinoa, new/sweet potatoes, wraps & seeded/sourdough toast",
  "Bananas, berries, apples & pears",
  "Broccoli, spinach, peppers, courgettes, tomatoes, mushrooms & salad greens",
  "Hummus, olive oil & light dressings",
  "Friday night: 2 beers + takeaway of choice"
];

const DEFAULT_MEAL_PLAN = {
  Mon: {
    label: "Training / Load Day",
    offPlan: false,
    options: [
      {
        breakfast: "60–70 g porridge oats + 200 ml semi-skimmed milk + 100 g Greek yogurt (or 25 g whey) + 80 g berries",
        lunch: "130–150 g cooked chicken/turkey breast + 150–180 g cooked rice/quinoa (or 1 large wrap) + 150 g+ roasted veg + 1 tsp oil/dressing",
        dinner: "150–170 g salmon fillet (or 150 g lean steak/chicken) + 200 g new potatoes + 150 g+ steamed greens",
        snack: "1 medium banana + 150 g skyr or cottage cheese",
        note: "Steady carbs to support training load without over-eating."
      },
      {
        breakfast: "60 g overnight oats + 1 grated apple + cinnamon + 150 g high-protein yogurt",
        lunch: "1 tin tuna (110–120 g drained) + 80 g mixed beans + 130 g cooked grains + cucumber & lemon-herb dressing",
        dinner: "150 g lean turkey meatballs in tomato-herb sauce + 150 g cooked pasta + large side salad",
        snack: "1 medium apple + 15 g (small handful) almonds",
        note: "Keep sauces light and prioritize lean protein."
      }
    ]
  },
  Tue: {
    label: "Interval / Punch Day",
    offPlan: false,
    options: [
      {
        breakfast: "2–3 scrambled/poached eggs + 2 slices seeded/sourdough toast (~70–80 g) + 100 g spinach/tomatoes",
        lunch: "140 g grilled chicken + 150 g cooked quinoa + 150 g roasted peppers/courgettes + 1 tsp olive oil",
        dinner: "150 g lean beef or turkey mince chilli + 150 g cooked brown rice + 150 g steamed greens",
        snack: "150 g Greek yogurt + 1 tsp (7 g) honey",
        note: "Fuel quality efforts cleanly and hit protein targets."
      },
      {
        breakfast: "180 g Greek yogurt + 35 g measured granola + 1 kiwi + 10 g chia seeds",
        lunch: "150 g prawns or chicken breast + 150 g cooked noodles/rice + 150 g crunchy stir-fry veg",
        dinner: "170 g baked cod or haddock + 180 g baby potatoes + 150 g tenderstem broccoli",
        snack: "3 oatcakes + 30 g hummus + carrot sticks",
        note: "Good recovery protein after higher-intensity work."
      }
    ]
  },
  Wed: {
    label: "Aerobic / Endurance Day",
    offPlan: false,
    options: [
      {
        breakfast: "50–60 g Bircher muesli/oats + 150 g skyr/low-fat Greek yogurt + 100 g berries/grated apple",
        lunch: "130–150 g grilled chicken or 1 tin tuna (115 g) + 1 wholemeal pitta/wrap + salad & 1 tbsp light mayo/hummus",
        dinner: "180–200 g firm tofu or 140 g chicken + 130–150 g cooked jasmine/brown rice + 150–200 g mixed veg",
        snack: "1 medium pear + 150 g cottage cheese",
        note: "Consistent daily deficit (~0.38 kg/wk pace toward 78.0 kg)."
      }
    ]
  },
  Thu: {
    label: "Pre-Friday / Moderate Day",
    offPlan: false,
    options: [
      {
        breakfast: "2 poached eggs + 1–2 slices toast (~40–75 g) + 100 g tomatoes & mushrooms",
        lunch: "300–400 g lentil/veg soup (or 130 g chicken salad) + 1 slice crusty bread (~40 g)",
        dinner: "150 g lean pork tenderloin or chicken + 120–150 g cooked rice (or 1–2 small wraps) + peppers, onions & salad",
        snack: "100 g berries + 150 g skyr",
        note: "Keep evening calories tidy ahead of Friday's planned off-plan night."
      }
    ]
  },
  Fri: {
    label: "Off-Plan Night (2 Beers + Takeaway)",
    offPlan: true,
    options: [
      {
        breakfast: "2 whole eggs + 2–3 egg whites (or 200 g skyr + 100 g berries) + mushrooms/tomatoes",
        lunch: "150 g grilled chicken/turkey or tuna + large bowl of salad/veg with light dressing",
        dinner: "2 beers (2 × 330–500 ml) + takeaway of choice (grilled/tandoori main + salad, or standard portion without extra sides)",
        snack: "1 piece fruit or herbal tea if hungry earlier",
        note: "Planned off-plan evening: enjoy the 2 beers and takeaway, then resume Saturday without guilt."
      }
    ]
  },
  Sat: {
    label: "Long Ride / Weekend Effort",
    offPlan: false,
    options: [
      {
        breakfast: "70–80 g oats + 1 banana + 150 g yogurt/2 eggs (plus 30–60 g/hr carbs on bike if riding >75–90 min)",
        lunch: "1 medium jacket potato (~220 g) or 180 g cooked rice/pasta + 150 g chicken/tuna/beans + salad",
        dinner: "150–170 g chicken, salmon, or lean steak + 180–200 g potatoes/pasta + 150 g+ veg",
        snack: "1 piece fruit + 150 g yogurt (or 2 rice cakes + 12 g nut butter)",
        note: "Replenish glycogen after longer weekend riding while keeping snacks measured."
      }
    ]
  },
  Sun: {
    label: "Recovery / Reset Day",
    offPlan: false,
    options: [
      {
        breakfast: "3-egg veggie omelette with spinach & peppers + 1 slice toast (~35–40 g)",
        lunch: "150 g lean protein (or 1 tin tuna/beans) + large mixed salad or 300 g broth-based veg soup",
        dinner: "140–160 g lean roast or white fish + 100–120 g cooked carbs + 200 g+ non-starchy veg",
        snack: "150 g skyr or cottage cheese + 80 g berries",
        note: "Clean reset after Friday/Saturday so Monday starts light and fresh."
      }
    ]
  }
};

let mealState = {
  day: DAY_ORDER[(new Date().getDay() + 6) % 7] || "Mon",
  view: "meals",
  variantIdx: { Mon: 0, Tue: 0, Wed: 0, Thu: 0, Fri: 0, Sat: 0, Sun: 0 },
  checkedItems: {},
  aiNotes: {}
};

function loadMealState() {
  try {
    const raw = localStorage.getItem(MEAL_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      mealState = {
        ...mealState,
        ...parsed,
        view: parsed.view === "grocery" ? "grocery" : "meals",
        variantIdx: { ...mealState.variantIdx, ...(parsed.variantIdx || {}) },
        checkedItems: { ...(parsed.checkedItems || {}) },
        aiNotes: { ...(parsed.aiNotes || {}) }
      };
    }
  } catch (_) {}
}

function saveMealState() {
  try {
    localStorage.setItem(MEAL_STORAGE_KEY, JSON.stringify(mealState));
  } catch (_) {}
}

function selectMealDay(day) {
  if (!DEFAULT_MEAL_PLAN[day]) return;
  mealState.day = day;
  mealState.view = "meals";
  saveMealState();
  renderMealPlan();
}

function toggleGroceryView() {
  mealState.view = mealState.view === "grocery" ? "meals" : "grocery";
  saveMealState();
  renderMealPlan();
}

function toggleGroceryItem(idx) {
  mealState.checkedItems[idx] = !mealState.checkedItems[idx];
  saveMealState();
  renderMealPlan();
}

function resetGroceryChecks() {
  mealState.checkedItems = {};
  saveMealState();
  renderMealPlan();
}

function cycleDayMeal() {
  const day = mealState.day;
  const dayCfg = DEFAULT_MEAL_PLAN[day];
  if (!dayCfg || !dayCfg.options.length) return;
  mealState.view = "meals";
  mealState.variantIdx[day] = ((mealState.variantIdx[day] || 0) + 1) % dayCfg.options.length;
  delete mealState.aiNotes[day];
  saveMealState();
  renderMealPlan();
}

function renderMealPlan() {
  const bar = document.getElementById("mealDayBar");
  const box = document.getElementById("mealPlanContent");
  const sub = document.getElementById("mealPlanSubtitle");
  const gBtn = document.getElementById("groceryMealBtn");
  if (!box) return;

  const isGrocery = mealState.view === "grocery";
  if (gBtn) {
    gBtn.classList.toggle("grocery-active", isGrocery);
    gBtn.textContent = isGrocery ? "Meals" : "Grocery";
  }

  if (bar) {
    bar.querySelectorAll(".meal-day-btn").forEach(btn => {
      btn.classList.toggle("active", !isGrocery && btn.dataset.day === mealState.day);
    });
  }

  const wLatest = typeof latestMetric === "function" ? latestMetric(cachedWellness, "weight") : null;
  const curWeight = wLatest ? Number(wLatest.val).toFixed(1) : "85.5";
  const toGoal = (Number(curWeight) - 78.0).toFixed(1);
  if (sub) {
    sub.textContent = `Current ${curWeight} kg (${toGoal > 0 ? "-" + toGoal : toGoal} kg to 78.0 kg) • Fridays: 2 beers + takeaway`;
  }

  if (isGrocery) {
    const checkedCount = DEFAULT_GROCERY_ITEMS.filter((_, idx) => !!mealState.checkedItems[idx]).length;
    box.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
        <strong style="font-size:14px;">Weekly Grocery List (${checkedCount}/${DEFAULT_GROCERY_ITEMS.length})</strong>
        <button class="secondary" style="padding:3px 8px; font-size:11px;" onclick="resetGroceryChecks()">Clear Checks</button>
      </div>
      ${DEFAULT_GROCERY_ITEMS.map((item, idx) => {
        const checked = !!mealState.checkedItems[idx];
        return `<label class="grocery-item ${checked ? "checked" : ""}">
          <input type="checkbox" ${checked ? "checked" : ""} onchange="toggleGroceryItem(${idx})" />
          <span>${item}</span>
        </label>`;
      }).join("")}
    `;
    return;
  }

  const dayCfg = DEFAULT_MEAL_PLAN[mealState.day];
  const idx = (mealState.variantIdx[mealState.day] || 0) % dayCfg.options.length;
  const meal = dayCfg.options[idx];
  const badge = dayCfg.offPlan
    ? `<span class="meal-badge-off">Friday Off-Plan: 2 Beers + Takeaway Included</span>`
    : `<span class="sub" style="display:block; margin-top:2px;">${dayCfg.label}</span>`;

  const aiSection = mealState.aiNotes[mealState.day]
    ? `<div class="meal-row"><strong style="color:var(--accent, #38bdf8);">AI Coach Swap:</strong><div style="white-space:pre-line; margin-top:3px;">${mealState.aiNotes[mealState.day]}</div></div>`
    : "";

  box.innerHTML = `
    <div style="margin-bottom:8px;">
      <strong style="font-size:14px;">${mealState.day}</strong>
      ${badge}
    </div>
    <div class="meal-row"><strong>Breakfast:</strong> ${meal.breakfast}</div>
    <div class="meal-row"><strong>Lunch:</strong> ${meal.lunch}</div>
    <div class="meal-row"><strong>Dinner:</strong> ${meal.dinner}</div>
    <div class="meal-row"><strong>Snack:</strong> ${meal.snack}</div>
    <div class="meal-row"><span class="sub">${meal.note}</span></div>
    ${aiSection}
  `;
}

async function generateAiMealIdea() {
  const btn = document.getElementById("aiMealBtn");
  const day = mealState.day;
  const dayCfg = DEFAULT_MEAL_PLAN[day];
  const meal = dayCfg.options[(mealState.variantIdx[day] || 0) % dayCfg.options.length];
  if (btn) { btn.disabled = true; btn.textContent = "..."; }
  try {
    mealState.view = "meals";
    const wLatest = typeof latestMetric === "function" ? latestMetric(cachedWellness, "weight") : null;
    const recentLoad = cachedWellness.slice(-3).map(d => ({ date: d.date, ctl: d.ctl, atl: d.atl, tsb: d.tsb }));
    const prompt = `You are a cycling nutritionist helping an endurance cyclist reach 78.0 kg by 2027-04-26 (currently ${wLatest ? wLatest.val : 85.5} kg).
Day selected: ${day} (${dayCfg.label}).
Rule: Fridays are an off-plan night with 2 beers and a takeaway—do not scold or restrict Friday, just keep the rest of the week balanced around it.
Current meals with gram portions for ${day}: Breakfast: ${meal.breakfast} | Lunch: ${meal.lunch} | Dinner: ${meal.dinner} | Snack: ${meal.snack}.
Recent load: ${JSON.stringify(recentLoad)}.
Give 2 quick, practical meal swap or gram-portion adjustments for ${day} in plain text (no markdown asterisks, max 60 words).`;
    const reply = await callGemini(prompt);
    mealState.aiNotes[day] = reply.trim();
    saveMealState();
    renderMealPlan();
  } catch (err) {
    showError("Meal AI tip failed: " + err.message);
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = "AI Tune"; }
  }
}

function initMealPlan() {
  loadMealState();
  renderMealPlan();
}

let hasBooted = false;
function bootDashboard() {
  if (hasBooted) return;
  hasBooted = true;
  initApp();
  initMealPlan();
  generatePostRideDebrief(false);
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", bootDashboard);
} else {
  bootDashboard();
}
