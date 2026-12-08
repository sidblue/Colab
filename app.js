if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});

let cachedWellness = [];
let cachedRides = [];
let cachedPdc = null;
let cachedFutureEvents = [];
let activeClimbPlot = null;
let activeClimbRideIdx = null;
let chartMode = "load";
let pdcUnit = "w";
let selectedIndex = null;
let activeCoachTab = "brief";
let pdcStatusMsg = "";
let hasBooted = false;

const WEIGHT_PLAN = {
  startDate: "2026-12-07",
  startKg: 85.5,
  goalDate: "2027-04-26",
  goalKg: 78.0
};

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

function showError(msg) {
  const el = document.getElementById("errorBox");
  if (el) el.textContent = msg || "";
}

function toggleSettings() {
  document.getElementById("settingsPanel")?.classList.toggle("open");
}

function saveKeys() {
  localStorage.setItem("icu_athlete", (document.getElementById("athleteIdInput")?.value || "i304327").trim());
  localStorage.setItem("icu_key", (document.getElementById("icuKeyInput")?.value || "").trim());
  localStorage.setItem("gemini_key", (document.getElementById("geminiKeyInput")?.value || "").trim());
  document.getElementById("settingsPanel")?.classList.remove("open");
  syncAll();
}

function latestMetric(arr, field) {
  for (let i = arr.length - 1; i >= 0; i--) {
    if (arr[i][field] != null) return { val: arr[i][field], date: arr[i].date };
  }
  return null;
}

function formatSleep(secs) {
  if (secs == null) return "--";
  const h = Math.floor(secs / 3600);
  const m = Math.round((secs % 3600) / 60);
  return `${h}h${String(m).padStart(2, "0")}`;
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
    else if (cachedRides.length) analyzeLatestClimb();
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

function drawSparkline(canvasId, values, color, isBars = false) {
  const c = document.getElementById(canvasId);
  if (!c) return;
  const dpr = window.devicePixelRatio || 1;
  const r = c.getBoundingClientRect();
  if (!r.width || !r.height) return;
  c.width = r.width * dpr;
  c.height = r.height * dpr;
  const ctx = c.getContext("2d");
  ctx.scale(dpr, dpr);
  const pts = values.map((v, i) => ({ v, i })).filter(p => p.v != null);
  if (pts.length < 2) return;
  const min = Math.min(...pts.map(p => p.v));
  const max = Math.max(...pts.map(p => p.v));
  const span = max - min || 1;
  const xFor = i => (i / Math.max(1, values.length - 1)) * (r.width - 4) + 2;
  const yFor = v => r.height - 3 - ((v - min) / span) * (r.height - 6);

  if (isBars) {
    const bw = Math.max(2, (r.width / values.length) - 2);
    pts.forEach(p => {
      ctx.fillStyle = color;
      const y = yFor(p.v);
      ctx.fillRect(xFor(p.i) - bw / 2, y, bw, r.height - y);
    });
  } else {
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.6;
    ctx.lineJoin = "round";
    ctx.beginPath();
    pts.forEach((p, idx) => idx === 0 ? ctx.moveTo(xFor(p.i), yFor(p.v)) : ctx.lineTo(xFor(p.i), yFor(p.v)));
    ctx.stroke();
  }
}

function setChartMode(mode) {
  chartMode = mode;
  selectedIndex = cachedWellness.length ? cachedWellness.length - 1 : null;
  ["Load", "Sleep", "Hrv", "Rhr", "Weight"].forEach(k => {
    document.getElementById("tab" + k)?.classList.toggle("active", k.toLowerCase() === mode);
  });
  const legends = {
    load: `<span><i class="dot" style="background:var(--accent);"></i>CTL</span><span><i class="dot" style="background:var(--purple);"></i>ATL</span><span><i class="dot" style="background:var(--green);"></i>TSB</span>`,
    sleep: `<span><i class="dot" style="background:#60a5fa;"></i>Sleep (hrs)</span><span><i class="dot" style="background:var(--green);"></i>7.5h Target</span>`,
    hrv: `<span><i class="dot" style="background:var(--green);"></i>HRV (ms)</span><span><i class="dot" style="background:#94a3b8;"></i>14d Avg</span>`,
    rhr: `<span><i class="dot" style="background:var(--pink);"></i>Rest HR (bpm)</span><span><i class="dot" style="background:#94a3b8;"></i>14d Avg</span>`,
    weight: `<span><i class="dot" style="background:var(--amber);"></i>Weight (kg)</span><span><i class="dot" style="background:var(--green);"></i>78.0 kg Goal</span>`
  };
  const legendEl = document.getElementById("chartLegend");
  if (legendEl) legendEl.innerHTML = legends[mode] || "";
  drawTrendChart();
}

function drawTrendChart() {
  const canvas = document.getElementById("trendCanvas");
  const readout = document.getElementById("chartReadout");
  if (!canvas) return;
  const dpr = window.devicePixelRatio || 1;
  const rect = canvas.getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  canvas.width = rect.width * dpr;
  canvas.height = rect.height * dpr;
  const ctx = canvas.getContext("2d");
  ctx.scale(dpr, dpr);
  const W = rect.width;
  const H = rect.height;
  ctx.clearRect(0, 0, W, H);

  if (!cachedWellness.length) {
    ctx.fillStyle = "#94a3b8";
    ctx.font = "12px -apple-system,sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("Tap Sync to load 14-day telemetry...", W / 2, H / 2);
    if (readout) readout.textContent = "";
    return;
  }

  const data = cachedWellness;
  const n = data.length;
  if (selectedIndex == null || selectedIndex >= n) selectedIndex = n - 1;
  const pad = { top: 12, right: 12, bottom: 22, left: 32 };
  const plotW = W - pad.left - pad.right;
  const plotH = H - pad.top - pad.bottom;
  const xFor = i => pad.left + (n === 1 ? plotW / 2 : (i / (n - 1)) * plotW);

  const drawGrid = (minV, maxV, dec = 0) => {
    const yFor = v => pad.top + ((maxV - v) / (maxV - minV || 1)) * plotH;
    ctx.strokeStyle = "#334155";
    ctx.lineWidth = 1;
    ctx.font = "10px -apple-system,sans-serif";
    ctx.fillStyle = "#94a3b8";
    ctx.textAlign = "right";
    [maxV, (maxV + minV) / 2, minV].forEach(t => {
      const y = yFor(t);
      ctx.beginPath();
      ctx.moveTo(pad.left, y);
      ctx.lineTo(W - pad.right, y);
      ctx.stroke();
      ctx.fillText(t.toFixed(dec), pad.left - 5, y + 3);
    });
    return yFor;
  };

  const sel = data[selectedIndex];
  const sx = xFor(selectedIndex);

  if (chartMode === "load") {
    const vals = [];
    data.forEach(d => [d.ctl, d.atl, d.tsb].forEach(v => v != null && vals.push(v)));
    const minV = Math.floor((vals.length ? Math.min(...vals, -10) : -20) - 5);
    const maxV = Math.ceil((vals.length ? Math.max(...vals, 30) : 60) + 5);
    const yFor = drawGrid(minV, maxV, 0);
    if (minV < 0 && maxV > 0) {
      ctx.strokeStyle = "rgba(148,163,184,0.4)";
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(pad.left, yFor(0));
      ctx.lineTo(W - pad.right, yFor(0));
      ctx.stroke();
      ctx.setLineDash([]);
    }
    const line = (k, c, w) => {
      ctx.strokeStyle = c;
      ctx.lineWidth = w;
      ctx.lineJoin = "round";
      ctx.beginPath();
      let started = false;
      data.forEach((d, i) => {
        if (d[k] == null) return;
        const x = xFor(i);
        const y = yFor(d[k]);
        started ? ctx.lineTo(x, y) : (ctx.moveTo(x, y), started = true);
      });
      ctx.stroke();
    };
    line("tsb", "#22c55e", 1.75);
    line("atl", "#a78bfa", 2);
    line("ctl", "#38bdf8", 2.5);
    ctx.strokeStyle = "rgba(248,250,252,0.35)";
    ctx.beginPath();
    ctx.moveTo(sx, pad.top);
    ctx.lineTo(sx, pad.top + plotH);
    ctx.stroke();
    if (readout) {
      readout.textContent = `${sel.date.slice(5)} • CTL ${sel.ctl != null ? Math.round(sel.ctl) : "--"} | ATL ${sel.atl != null ? Math.round(sel.atl) : "--"} | TSB ${sel.tsb != null ? (sel.tsb > 0 ? "+" + sel.tsb : sel.tsb) : "--"}`;
    }
  } else if (chartMode === "sleep") {
    const yFor = drawGrid(0, 10, 1);
    const yTarget = yFor(7.5);
    ctx.strokeStyle = "rgba(34,197,94,0.55)";
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(pad.left, yTarget);
    ctx.lineTo(W - pad.right, yTarget);
    ctx.stroke();
    ctx.setLineDash([]);
    const bw = Math.max(6, (plotW / n) * 0.58);
    data.forEach((d, i) => {
      if (d.sleepHours == null) return;
      const x = xFor(i);
      const y = yFor(Math.min(10, d.sleepHours));
      ctx.fillStyle = i === selectedIndex ? "#ffffff" : (d.sleepHours >= 7.2 ? "#60a5fa" : "#f59e0b");
      ctx.fillRect(x - bw / 2, y, bw, pad.top + plotH - y);
    });
    if (readout) readout.textContent = `${sel.date.slice(5)}: ${sel.sleepSecs != null ? formatSleep(sel.sleepSecs) : "no log"}`;
  } else if (chartMode === "weight") {
    const pts = data.map((d, i) => ({ i, v: d.weight })).filter(p => p.v != null);
    const targets = data.map(d => getTargetWeightForDate(d.date));
    const allVals = [...pts.map(p => p.v), ...targets];
    const yFor = drawGrid(Math.floor((Math.min(...allVals) - 0.5) * 2) / 2, Math.ceil((Math.max(...allVals) + 0.5) * 2) / 2, 1);
    ctx.strokeStyle = "rgba(34,197,94,0.75)";
    ctx.lineWidth = 1.75;
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    targets.forEach((tv, idx) => idx === 0 ? ctx.moveTo(xFor(idx), yFor(tv)) : ctx.lineTo(xFor(idx), yFor(tv)));
    ctx.stroke();
    ctx.setLineDash([]);
    if (pts.length) {
      ctx.strokeStyle = "#f59e0b";
      ctx.lineWidth = 2.5;
      ctx.lineJoin = "round";
      ctx.beginPath();
      pts.forEach((p, idx) => idx === 0 ? ctx.moveTo(xFor(p.i), yFor(p.v)) : ctx.lineTo(xFor(p.i), yFor(p.v)));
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
      readout.textContent = sel.weight != null
        ? `${sel.date.slice(5)}: ${Number(sel.weight).toFixed(1)} kg (Target ${selTarget.toFixed(1)} kg)`
        : `${sel.date.slice(5)}: no log (Target ${selTarget.toFixed(1)} kg)`;
    }
  } else {
    const cfg = chartMode === "hrv"
      ? { k: "hrv", c: "#22c55e", unit: "ms" }
      : { k: "restingHR", c: "#f472b6", unit: "bpm" };
    const pts = data.map((d, i) => ({ i, v: d[cfg.k] })).filter(p => p.v != null);
    if (!pts.length) {
      ctx.fillStyle = "#94a3b8";
      ctx.font = "12px -apple-system,sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(`No ${cfg.unit} logged in last 14 days`, W / 2, H / 2);
      if (readout) readout.textContent = "No data";
      return;
    }
    const raw = pts.map(p => p.v);
    const yFor = drawGrid(Math.floor(Math.min(...raw) - 3), Math.ceil(Math.max(...raw) + 3), 0);
    const avg = raw.reduce((a, b) => a + b, 0) / raw.length;
    ctx.strokeStyle = "rgba(148,163,184,0.45)";
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(pad.left, yFor(avg));
    ctx.lineTo(W - pad.right, yFor(avg));
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.strokeStyle = cfg.c;
    ctx.lineWidth = 2.5;
    ctx.lineJoin = "round";
    ctx.beginPath();
    pts.forEach((p, idx) => idx === 0 ? ctx.moveTo(xFor(p.i), yFor(p.v)) : ctx.lineTo(xFor(p.i), yFor(p.v)));
    ctx.stroke();
    pts.forEach(p => {
      ctx.fillStyle = p.i === selectedIndex ? "#ffffff" : cfg.c;
      ctx.beginPath();
      ctx.arc(xFor(p.i), yFor(p.v), p.i === selectedIndex ? 4.5 : 3, 0, Math.PI * 2);
      ctx.fill();
    });
    if (readout) readout.textContent = `${sel.date.slice(5)}: ${sel[cfg.k] != null ? Math.round(sel[cfg.k]) + " " + cfg.unit : "no log"}`;
  }

  ctx.fillStyle = "#94a3b8";
  ctx.font = "10px -apple-system,sans-serif";
  ctx.textAlign = "center";
  [...new Set(n > 2 ? [0, Math.floor((n - 1) / 2), n - 1] : [0, n - 1])].forEach(idx => {
    ctx.fillText(data[idx].date.slice(5), xFor(idx), H - 5);
  });
}

function drawClimbCanvas(splits, altSlice) {
  const wrap = document.getElementById("climbVisualWrap");
  const canvas = document.getElementById("climbCanvas");
  if (!wrap || !canvas || !splits?.length) {
    if (wrap) wrap.style.display = "none";
    return;
  }
  wrap.style.display = "block";
  const dpr = window.devicePixelRatio || 1;
  const rect = canvas.getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  canvas.width = rect.width * dpr;
  canvas.height = rect.height * dpr;
  const ctx = canvas.getContext("2d");
  ctx.scale(dpr, dpr);
  const W = rect.width;
  const H = rect.height;
  const pad = { top: 10, right: 10, bottom: 18, left: 30 };
  const plotW = W - pad.left - pad.right;
  const plotH = H - pad.top - pad.bottom;
  const xFor = i => pad.left + (i / Math.max(1, splits.length - 1)) * plotW;

  if (altSlice?.length > 1) {
    const minA = Math.min(...altSlice);
    const maxA = Math.max(...altSlice);
    const spanA = maxA - minA || 1;
    ctx.fillStyle = "rgba(100,116,139,0.22)";
    ctx.beginPath();
    altSlice.forEach((a, i) => {
      const x = pad.left + (i / (altSlice.length - 1)) * plotW;
      const y = pad.top + ((maxA - a) / spanA) * plotH;
      i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
    });
    ctx.lineTo(pad.left + plotW, pad.top + plotH);
    ctx.lineTo(pad.left, pad.top + plotH);
    ctx.closePath();
    ctx.fill();
  }

  const wVals = splits.map(s => s.w).filter(Boolean);
  const minW = Math.max(0, Math.min(...wVals) - 30);
  const maxW = Math.max(...wVals) + 30;
  const yW = v => pad.top + ((maxW - v) / (maxW - minW || 1)) * plotH;

  ctx.strokeStyle = "#38bdf8";
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  splits.forEach((s, i) => {
    if (!s.w) return;
    i === 0 ? ctx.moveTo(xFor(i), yW(s.w)) : ctx.lineTo(xFor(i), yW(s.w));
  });
  ctx.stroke();

  const hrVals = splits.map(s => s.hr).filter(Boolean);
  if (hrVals.length) {
    const minH = Math.min(...hrVals) - 5;
    const maxH = Math.max(...hrVals) + 5;
    const yH = v => pad.top + ((maxH - v) / (maxH - minH || 1)) * plotH;
    ctx.strokeStyle = "#f472b6";
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    splits.forEach((s, i) => {
      if (!s.hr) return;
      i === 0 ? ctx.moveTo(xFor(i), yH(s.hr)) : ctx.lineTo(xFor(i), yH(s.hr));
    });
    ctx.stroke();
  }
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
  if (typeof drawPdcChart === "function") drawPdcChart();
  if (activeClimbPlot && activeCoachTab === "climb") drawClimbCanvas(activeClimbPlot.splits, activeClimbPlot.alt);
});

async function callGemini(promptText) {
  const geminiKey = (localStorage.getItem("gemini_key") || "").replace(/[\s"']/g, "");
  if (!geminiKey) throw new Error("Tap Keys to enter your Gemini API key.");

  const preferred = [
    "models/gemini-2.5-flash",
    "models/gemini-2.0-flash",
    "models/gemini-flash-latest"
  ];

  let lastErr = "No Gemini model responded.";
  for (const m of preferred) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 20000);
    try {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/${m}:generateContent?key=${geminiKey}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ contents: [{ parts: [{ text: promptText }] }] }),
          signal: controller.signal
        }
      );
      clearTimeout(timer);
      if (res.ok) {
        const d = await res.json();
        const text = d.candidates?.[0]?.content?.parts?.[0]?.text;
        if (text) return text;
      } else {
        const e = await res.json().catch(() => ({}));
        lastErr = `Gemini HTTP ${res.status} (${m.replace("models/", "")}): ${e.error?.message || res.statusText}`;
      }
    } catch (err) {
      clearTimeout(timer);
      lastErr = err.name === "AbortError" ? `Timed out waiting for ${m.replace("models/", "")}` : err.message;
    }
  }
  throw new Error(lastErr);
}

function extractClimbsFromStreams(streamsArr, rideMeta) {
  const byType = {};
  (streamsArr || []).forEach(s => { if (s.type && Array.isArray(s.data)) byType[s.type] = s.data; });
  const time = byType.time || [];
  const watts = byType.watts || byType.fixed_watts || [];
  const hr = byType.heartrate || byType.fixed_heartrate || [];
  const alt = byType.altitude || [];
  const dist = byType.distance || [];
  const n = Math.min(time.length, watts.length || time.length);
  if (n < 30) return { note: "No second-by-second power stream recorded for this ride." };

  const segments = [];
  if (alt.length >= n && dist.length >= n) {
    let start = null;
    for (let i = 15; i < n; i += 15) {
      const dDist = dist[i] - dist[i - 15];
      const dAlt = alt[i] - alt[i - 15];
      const grade = dDist > 5 ? (dAlt / dDist) * 100 : 0;
      if (grade >= 3.2 && start === null) start = i - 15;
      else if ((grade < 2.0 || i + 15 >= n) && start !== null) {
        if (time[i] - time[start] >= 90 && (alt[i] - alt[start]) >= 25) segments.push([start, i]);
        start = null;
      }
    }
  }
  if (!segments.length && watts.length >= 240) {
    let bestAvg = 0;
    let bestIdx = 0;
    for (let i = 0; i <= watts.length - 240; i += 5) {
      let sum = 0;
      for (let j = i; j < i + 240; j++) sum += (watts[j] || 0);
      if (sum / 240 > bestAvg) { bestAvg = sum / 240; bestIdx = i; }
    }
    segments.push([bestIdx, bestIdx + 240]);
  }

  const avgSlice = (arr, a, b) => {
    let s = 0;
    let c = 0;
    for (let k = a; k < b && k < arr.length; k++) {
      if (arr[k] > 0) { s += arr[k]; c++; }
    }
    return c ? Math.round(s / c) : null;
  };

  const climbs = segments.slice(0, 4).map(([a, b], idx) => {
    const mid = Math.floor((a + b) / 2);
    const durSec = Math.round((time[b] || 0) - (time[a] || 0));
    const elevGain = alt.length > b ? Math.round((alt[b] || 0) - (alt[a] || 0)) : 0;
    const distM = dist.length > b ? Math.round((dist[b] || 0) - (dist[a] || 0)) : 0;
    const trace = [];
    const altTrace = [];
    for (let k = a; k < b; k += 10) {
      const endK = Math.min(b, k + 10);
      trace.push({ t: Math.round((time[k] || 0) - (time[a] || 0)), w: avgSlice(watts, k, endK), hr: avgSlice(hr, k, endK) });
      if (alt.length > k) altTrace.push(alt[k]);
    }
    return {
      climbNum: idx + 1,
      durationSec: durSec,
      elevGainM: elevGain,
      avgGradePct: distM > 0 ? Number(((elevGain / distM) * 100).toFixed(1)) : 0,
      avgWatts: avgSlice(watts, a, b),
      firstHalfWatts: avgSlice(watts, a, mid),
      secondHalfWatts: avgSlice(watts, mid, b),
      splits10s: trace,
      altTrace
    };
  });
  return { ride: rideMeta.name, date: rideMeta.date, climbs };
}

async function analyzeLatestClimb(rideIdx) {
  if (!cachedRides.length) { showError("Sync rides first to inspect climb streams."); return; }
  activeClimbRideIdx = rideIdx != null ? rideIdx : cachedRides.length - 1;
  switchCoachTab("climb");
  const target = cachedRides[activeClimbRideIdx];
  const icuKey = localStorage.getItem("icu_key");
  const outEl = document.getElementById("climbOutput");
  const summaryBox = document.getElementById("climbSummaryBox");
  if (outEl) outEl.text
