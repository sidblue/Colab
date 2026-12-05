if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});

let cachedWellness = [], cachedRides = [], cachedPdc = null, activeClimbPlot = null, activeClimbRideIdx = null;
let chartMode = "load", pdcUnit = "w", selectedIndex = null, activeCoachTab = "brief", pdcStatusMsg = "";

function switchCoachTab(tab) {
  activeCoachTab = tab;
  document.getElementById("coachTabBrief").classList.toggle("active", tab === "brief");
  document.getElementById("coachTabClimb").classList.toggle("active", tab === "climb");
  document.getElementById("briefView").style.display = tab === "brief" ? "block" : "none";
  document.getElementById("climbView").style.display = tab === "climb" ? "block" : "none";
  if (tab === "climb") {
    if (activeClimbPlot) drawClimbCanvas(activeClimbPlot.splits, activeClimbPlot.alt);
    else if (cachedRides.length && document.getElementById("climbOutput").textContent.startsWith("Tap Refresh")) analyzeLatestClimb();
  }
}

function refreshActiveCoach() {
  if (activeCoachTab === "brief") runGemini();
  else analyzeLatestClimb(activeClimbRideIdx);
}

function setPdcUnit(unit) {
  pdcUnit = unit;
  document.getElementById("pdcUnitW").classList.toggle("active", unit === "w");
  document.getElementById("pdcUnitWkg").classList.toggle("active", unit === "wkg");
  drawPdcChart();
}

function hydrateCachedData() {
  try {
    const w = localStorage.getItem("icu_cached_wellness"), r = localStorage.getItem("icu_cached_rides");
    const p = localStorage.getItem("icu_cached_pdc"), b = localStorage.getItem("icu_cached_briefing");
    const c = localStorage.getItem("icu_cached_climb"), s = localStorage.getItem("icu_last_sync");
    if (w) cachedWellness = JSON.parse(w);
    if (r) cachedRides = JSON.parse(r);
    if (p) cachedPdc = JSON.parse(p);
    if (cachedWellness.length) { selectedIndex = cachedWellness.length - 1; renderDashboard(); }
    if (b) document.getElementById("coachOutput").textContent = b;
    if (c) {
      const parsedC = JSON.parse(c);
      document.getElementById("climbSummaryBox").innerHTML = parsedC.pills || "";
      document.getElementById("climbOutput").textContent = parsedC.text || "";
      if (parsedC.plot) activeClimbPlot = parsedC.plot;
    }
    if (s) document.getElementById("statusText").textContent = `Cached ${s} • Refreshing...`; } catch (e) {} }  function initApp() { document.getElementById("athleteIdInput").value = localStorage.getItem("icu_athlete") \vert{}\vert{} "i304327"; document.getElementById("icuKeyInput").value = localStorage.getItem("icu_key") \vert{}\vert{} ""; document.getElementById("geminiKeyInput").value = localStorage.getItem("gemini_key") \vert{}\vert{} ""; document.getElementById("workoutDate").value = new Date().toISOString().slice(0, 10); hydrateCachedData(); setChartMode("load"); if (!localStorage.getItem("icu_key") \vert{}\vert{} !localStorage.getItem("gemini_key")) { document.getElementById("settingsPanel").classList.add("open"); document.getElementById("coachOutput").textContent = "Tap Keys above to enter your Intervals.icu and Gemini API keys."; } else syncAll(); }  function toggleSettings() { document.getElementById("settingsPanel").classList.toggle("open"); } function saveKeys() { localStorage.setItem("icu_athlete", document.getElementById("athleteIdInput").value.trim()); localStorage.setItem("icu_key", document.getElementById("icuKeyInput").value.trim()); localStorage.setItem("gemini_key", document.getElementById("geminiKeyInput").value.trim()); document.getElementById("settingsPanel").classList.remove("open"); syncAll(); } function showError(msg) { document.getElementById("errorBox").textContent = msg \vert{}\vert{} ""; } function latestMetric(arr, f) { for (let i = arr.length - 1; i >= 0; i--) if (arr[i][f] != null) return { val: arr[i][f], date: arr[i].date }; return null; } function formatSleep(secs) { if (secs == null) return "--"; const h = Math.floor(secs / 3600), m = Math.round((secs \% 3600) / 60); return `${h}h${String(m).padStart(2, "0")}`; }  function parsePowerCurves(raw) { const list = Array.isArray(raw) ? raw : (raw?.list \vert{}\vert{} []); const targets = [ { sec: 5, label: "5s", tag: "Sprint" }, { sec: 60, label: "1m", tag: "Punch" }, { sec: 240, label: "4m", tag: "Climb" }, { sec: 1200, label: "20m", tag: "Threshold" } ]; const extractCurve = (curveObj) => { if (!curveObj) return {}; const secs = curveObj.secs \vert{}\vert{} []; const watts = curveObj.watts \vert{}\vert{} curveObj.values \vert{}\vert{} curveObj.bb \vert{}\vert{} []; const out = {}; targets.forEach(t => { if (secs.length) { const idx = secs.indexOf(t.sec); if (idx !== -1 && watts[idx] != null) out[t.sec] = Math.round(watts[idx]); } else if (Array.isArray(watts)) { if (watts.length > t.sec && typeof watts[t.sec] === "number") out[t.sec] = Math.round(watts[t.sec]); else if (watts.length > t.sec - 1 && typeof watts[t.sec - 1] === "number") out[t.sec] = Math.round(watts[t.sec - 1]); } }); return out; }; const c42 = extractCurve(list[0]); const cAll = extractCurve(list[1] \vert{}\vert{} list[0]); return targets.map(t => ({ ...t, w42: c42[t.sec] \vert{}\vert{} null, wAll: cAll[t.sec] \vert{}\vert{} null })); }  async function fetchPowerCurves(athleteId, headers) { const urls = [ `https://intervals.icu/api/v1/athlete/${athleteId}/power-curves.json?curves=r.42d,r.all&type=Ride`,
    `https://intervals.icu/api/v1/athlete/${athleteId}/power-curves.json?curves=42d,0&type=Ride`, `https://intervals.icu/api/v1/athlete/${athleteId}/power-curves?curves=42d,all&type=Ride`
  ];
  for (const url of urls) {
    try {
      const res = await fetch(url, { headers });
      if (!res.ok) { pdcStatusMsg = `Power curve HTTP ${res.status}`; continue; }
      const json = await res.json();
      const parsed = parsePowerCurves(json);
      if (parsed.some(d => d.w42 || d.wAll)) { pdcStatusMsg = ""; return parsed; }
      pdcStatusMsg = "No power curve points returned";
    } catch (e) { pdcStatusMsg = e.message; }
  }
  return null;
}

function drawPdcChart() {
  const canvas = document.getElementById("pdcCanvas"), pillsEl = document.getElementById("pdcPills");
  if (!canvas || !pillsEl) return;
  const dpr = window.devicePixelRatio || 1, rect = canvas.getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  canvas.width = rect.width * dpr; canvas.height = rect.height * dpr;
  const ctx = canvas.getContext("2d"); ctx.scale(dpr, dpr);
  const W = rect.width, H = rect.height; ctx.clearRect(0, 0, W, H);

  if (!cachedPdc || !cachedPdc.some(d => d.w42 || d.wAll)) {
    ctx.fillStyle = "#94a3b8"; ctx.font = "12px -apple-system,sans-serif"; ctx.textAlign = "center";
    ctx.fillText(pdcStatusMsg || "Tap Sync to load power duration curve...", W / 2, H / 2);
    pillsEl.innerHTML = ""; return;
  }

  const wObj = latestMetric(cachedWellness, "weight");
  const kg = wObj ? Number(wObj.val) : 86.0;
  const isWkg = pdcUnit === "wkg";
  const fmt = w => w == null ? "--" : (isWkg ? (w / kg).toFixed(2) : Math.round(w) + "W");
  const valOf = w => w == null ? 0 : (isWkg ? w / kg : w);

  const vals = [];
  cachedPdc.forEach(d => { if (d.w42) vals.push(valOf(d.w42)); if (d.wAll) vals.push(valOf(d.wAll)); });
  const maxV = Math.max(...vals, isWkg ? 10 : 800) * 1.1;

  const pad = { top: 14, right: 12, bottom: 20, left: 34 };
  const plotW = W - pad.left - pad.right, plotH = H - pad.top - pad.bottom;
  const yFor = v => pad.top + ((maxV - v) / maxV) * plotH;

  ctx.strokeStyle = "#334155"; ctx.lineWidth = 1; ctx.font = "10px -apple-system,sans-serif"; ctx.fillStyle = "#94a3b8"; ctx.textAlign = "right";
  [maxV, maxV / 2, 0].forEach(t => {
    const y = yFor(t);
    ctx.beginPath(); ctx.moveTo(pad.left, y); ctx.lineTo(W - pad.right, y); ctx.stroke();
    ctx.fillText(isWkg ? t.toFixed(1) : Math.round(t), pad.left - 5, y + 3);
  });

  const groupW = plotW / cachedPdc.length, barW = Math.min(22, groupW * 0.28);
  cachedPdc.forEach((d, i) => {
    const cx = pad.left + groupW * (i + 0.5);
    if (d.wAll) {
      const yA = yFor(valOf(d.wAll));
      ctx.fillStyle = "#475569";
      ctx.fillRect(cx + 2, yA, barW, pad.top + plotH - yA);
    }
    if (d.w42) {
      const y4 = yFor(valOf(d.w42));
      ctx.fillStyle = "#38bdf8";
      ctx.fillRect(cx - barW - 2, y4, barW, pad.top + plotH - y4);
      ctx.fillStyle = "#f8fafc"; ctx.textAlign = "center"; ctx.font = "bold 10px -apple-system,sans-serif";
      ctx.fillText(isWkg ? (d.w42 / kg).toFixed(1) : d.w42, cx - barW / 2 - 2, Math.max(10, y4 - 3));
    }
    ctx.fillStyle = "#94a3b8"; ctx.font = "11px -apple-system,sans-serif"; ctx.textAlign = "center";
    ctx.fillText(d.label, cx, H - 4);
  });

  pillsEl.innerHTML = cachedPdc.map(d => {
    const pct = (d.w42 && d.wAll) ? Math.round((d.w42 / d.wAll) * 100) : null;
    return `<div style="background:#0f172a; border:1px solid var(--border); border-radius:8px; padding:7px 6px; text-align:center;">
      <div class="kpi-label">${d.label} &bull; ${d.tag}</div>
      <div style="font-size:15px; font-weight:800; color:var(--accent); margin:2px 0
