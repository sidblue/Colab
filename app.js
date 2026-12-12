if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js?v=316").then((reg) => reg.update()).catch(() => {});
  });
}

// ============================================================
// CONFIG & STATE
// ============================================================
const DEFAULT_FTP = 280;
const TARGET_WEIGHT = 78.0;
const TARGET_4M_WKG = 5.0;
const GEMINI_MODELS = ["gemini-2.5-flash", "gemini-2.5-flash-lite"];

let cachedWellness = [];
let cachedRides = [];
let cachedUpcoming = [];
let powerCurve = null;
let chartMode = "load";
let selectedClimbRideId = null;
let coachChatHistory = [];
let isSyncing = false;

let anaWelcomeSpokenThisLoad = false;
let anaSpeechActiveTarget = null;

// ============================================================
// DATE & FORMATTING HELPERS
// ============================================================
function isoDate(offsetDays = 0) {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function loadTodayFeelScore() {
  if (localStorage.getItem("icu_manual_feel_date") !== isoDate(0)) return null;
  const val = Number(localStorage.getItem("icu_manual_feel_10") || 0);
  return val >= 1 && val <= 10 ? val : null;
}

function loadTodayRestOverride() {
  return (
    localStorage.getItem("icu_rest_override_date") === isoDate(0) &&
    localStorage.getItem("icu_rest_override_val") === "1"
  );
}

let selectedFeelScore = loadTodayFeelScore();
let restOverrideToday = loadTodayRestOverride();

function fmtDur(secs) {
  if (!secs || secs <= 0) return "0m";
  const h = Math.floor(secs / 3600);
  const m = Math.round((secs % 3600) / 60);
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

function fmtSleep(secs) {
  if (!secs || secs <= 0) return "--";
  const h = Math.floor(secs / 3600);
  const m = Math.round((secs % 3600) / 60);
  return `${h}h ${String(m).padStart(2, "0")}m`;
}

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function getFeelLabel(score) {
  if (!score) return "Tap 1–10";
  if (score <= 2) return `${score} — Wiped out`;
  if (score <= 4) return `${score} — Tired / flat`;
  if (score <= 6) return `${score} — Steady`;
  if (score <= 8) return `${score} — Good`;
  return `${score} — Fresh`;
}

// ============================================================
// STORAGE & CREDENTIALS
// ============================================================
function getCreds() {
  return {
    athleteId: (localStorage.getItem("icu_athlete_id") || "i304327").trim(),
    icuKey: (localStorage.getItem("icu_key") || "").trim(),
    geminiKey: (localStorage.getItem("gemini_key") || "").trim()
  };
}

function setStatus(msg) {
  const el = document.getElementById("statusText");
  if (el) el.textContent = msg;
}

function showError(msg) {
  const box = document.getElementById("errorBox");
  if (box) box.textContent = msg || "";
}

function toggleSettings(forceOpen) {
  const panel = document.getElementById("settingsPanel");
  if (!panel) return;
  const shouldOpen = typeof forceOpen === "boolean" ? forceOpen : panel.style.display === "none";
  panel.style.display = shouldOpen ? "block" : "none";
}

function saveKeys() {
  const athleteId = document.getElementById("athleteIdInput")?.value.trim() || "i304327";
  const icuKey = document.getElementById("icuKeyInput")?.value.trim() || "";
  const geminiKey = document.getElementById("geminiKeyInput")?.value.trim() || "";

  localStorage.setItem("icu_athlete_id", athleteId);
  localStorage.setItem("icu_key", icuKey);
  localStorage.setItem("gemini_key", geminiKey);

  toggleSettings(false);
  syncAll(true);
}

// ============================================================
// NAVIGATION & SPLASH
// ============================================================
function dismissCoachSplash() {
  const splash = document.getElementById("coachSplash");
  if (splash) splash.style.display = "none";
  speakAnaWelcomeBack(false);
}

function refreshVisibleVisuals() {
  drawTrendChart();
  drawDailyLoadChart();
  const latest = cachedRides[0];
  if (latest) renderLastRidePowerZones(latest);
  renderClimbSimulator();
}

function goToPage(pageNum) {
  const deck = document.getElementById("app");
  if (!deck) return;
  const idx = Math.max(0, Math.min(4, Number(pageNum) || 0));
  const pages = deck.querySelectorAll(".collab-page");
  const targetPage = pages[idx];
  if (targetPage) {
    deck.scrollTo({ left: targetPage.offsetLeft, behavior: "smooth" });
  }
  updateActivePageTab(idx);
  setTimeout(refreshVisibleVisuals, 180);
}

function updateActivePageTab(activeIdx) {
  for (let i = 0; i < 5; i++) {
    const tab = document.getElementById("pageTab" + i);
    if (tab) {
      if (i === activeIdx) tab.classList.add("active");
      else tab.classList.remove("active");
    }
  }
}

let scrollRedrawTimer = null;
function bindDeckScrollSync() {
  const deck = document.getElementById("app");
  if (!deck || deck.dataset.boundScroll) return;
  deck.dataset.boundScroll = "1";
  deck.addEventListener(
    "scroll",
    () => {
      const w = deck.clientWidth || 1;
      const idx = Math.max(0, Math.min(4, Math.round(deck.scrollLeft / w)));
      updateActivePageTab(idx);
      clearTimeout(scrollRedrawTimer);
      scrollRedrawTimer = setTimeout(refreshVisibleVisuals, 120);
    },
    { passive: true }
  );
}

// ============================================================
// POWER & WEIGHT METRICS
// ============================================================
function extractEstimatedFtpFromCurve(curveObj) {
  if (!curveObj || typeof curveObj !== "object") return null;

  for (const k of ["eftp", "icu_eftp", "estimated_ftp", "ftp", "mftp"]) {
    const val = Number(curveObj[k]);
    if (Number.isFinite(val) && val > 50 && val < 900) return Math.round(val);
  }

  if (curveObj.curve && typeof curveObj.curve === "object") {
    const nested = extractEstimatedFtpFromCurve(curveObj.curve);
    if (nested) return nested;
  }

  const wattsArr = Array.isArray(curveObj.watts)
    ? curveObj.watts
    : Array.isArray(curveObj.values)
    ? curveObj.values
    : null;
  const secsArr = Array.isArray(curveObj.secs) ? curveObj.secs : null;

  if (Array.isArray(wattsArr) && wattsArr.length) {
    let p1200 = null;
    if (Array.isArray(secsArr) && secsArr.length === wattsArr.length) {
      const idx1200 = secsArr.findIndex((s) => Number(s) >= 1200);
      if (idx1200 >= 0) p1200 = Number(wattsArr[idx1200]);
    } else if (wattsArr.length >= 1200) {
      p1200 = Number(wattsArr[1199]);
    }
    if (Number.isFinite(p1200) && p1200 > 50 && p1200 < 900) return Math.round(p1200 * 0.95);
  }

  return null;
}

function get42dEstimatedFtp() {
  const fromCurve = powerCurve?.eftp ?? extractEstimatedFtpFromCurve(powerCurve?.raw || powerCurve);
  if (Number.isFinite(Number(fromCurve)) && Number(fromCurve) > 50) return Math.round(Number(fromCurve));
  try {
    const cached = JSON.parse(localStorage.getItem("icu_cache_power_curve_42d") || "null");
    const cachedEftp = cached?.eftp ?? extractEstimatedFtpFromCurve(cached?.raw || cached);
    if (Number.isFinite(Number(cachedEftp)) && Number(cachedEftp) > 50) return Math.round(Number(cachedEftp));
  } catch {}
  return null;
}

function getEffectiveFtp() {
  const est42d = get42dEstimatedFtp();
  if (est42d) return est42d;
  const latestWithFtp = [...cachedWellness].reverse().find((w) => w.ftp && w.ftp > 0);
  return latestWithFtp ? Math.round(latestWithFtp.ftp) : DEFAULT_FTP;
}

function getLatestWeight() {
  const latestWithW = [...cachedWellness].reverse().find((w) => w.weight && w.weight > 0);
  return latestWithW ? Number(latestWithW.weight) : 83.0;
}

// ============================================================
// INTERVALS.ICU API & SYNC
// ============================================================
async function icuFetch(path, options = {}) {
  const { athleteId, icuKey } = getCreds();
  if (!icuKey) throw new Error("Missing Intervals.icu API key. Tap Keys to configure.");

  const url = `https://intervals.icu/api/v1/athlete/${encodeURIComponent(athleteId)}${path}`;
  const res = await fetch(url, {
    ...options,
    headers: {
      Authorization: "Basic " + btoa("API_KEY:" + icuKey),
      "Content-Type": "application/json",
      ...(options.headers || {})
    }
  });

  if (!res.ok) {
    const txt = await res.text().catch(() => "");
    throw new Error(`Intervals.icu (${res.status}): ${txt.slice(0, 140) || res.statusText}`);
  }

  const ct = res.headers.get("content-type") || "";
  return ct.includes("application/json") ? res.json() : res.text();
}

async function fetchPowerCurves(days = 42) {
  const safeDays = Math.max(7, Math.min(365, Number(days) || 42));
  const candidates = [
    `/power-curves?type=Ride&days=${safeDays}`,
    `/power-curves?days=${safeDays}`,
    `/power-curve?type=Ride&days=${safeDays}`,
    `/power-curves/Ride?days=${safeDays}`
  ];

  for (const path of candidates) {
    try {
      const data = await icuFetch(path);
      if (!data) continue;
      const curveObj = Array.isArray(data)
        ? data.find((item) => item && (item.days === safeDays || item.period === `${safeDays}d`)) || data[0] || null
        : data;
      if (curveObj) {
        const parsed = { days: safeDays, raw: curveObj, eftp: extractEstimatedFtpFromCurve(curveObj) };
        localStorage.setItem("icu_cache_power_curve_42d", JSON.stringify(parsed));
        return parsed;
      }
    } catch {}
  }

  try {
    return JSON.parse(localStorage.getItem("icu_cache_power_curve_42d") || "null");
  } catch {
    return null;
  }
}

async function syncAll(forceAi = false) {
  if (isSyncing) return;
  const { icuKey } = getCreds();
  if (!icuKey) {
    toggleSettings(true);
    setStatus("Add API keys");
    return;
  }

  isSyncing = true;
  const syncBtn = document.getElementById("syncBtn");
  if (syncBtn) syncBtn.disabled = true;
  showError("");
  setStatus("Syncing...");

  try {
    const oldest = isoDate(-14);
    const newest = isoDate(0);
    const future = isoDate(14);

    const [wellness, activities, events] = await Promise.all([
      icuFetch(`/wellness?oldest=${oldest}&newest=${newest}`),
      icuFetch(`/activities?oldest=${oldest}&newest=${newest}`),
      icuFetch(`/events?oldest=${newest}&newest=${future}`).catch(() => [])
    ]);

    cachedWellness = Array.isArray(wellness) ? wellness : [];
    cachedRides = (Array.isArray(activities) ? activities : [])
      .filter((a) => /Ride|VirtualRide|GravelRide|MountainBikeRide/i.test(a.type || ""))
      .sort((a, b) => String(b.start_date_local || "").localeCompare(String(a.start_date_local || "")));

    cachedUpcoming = (Array.isArray(events) ? events : [])
      .filter((e) => e.category === "WORKOUT")
      .sort((a, b) => String(a.start_date_local || "").localeCompare(String(b.start_date_local || "")));

    powerCurve = await fetchPowerCurves(42).catch(() => null);

    localStorage.setItem("icu_cache_wellness", JSON.stringify(cachedWellness));
    localStorage.setItem("icu_cache_rides", JSON.stringify(cachedRides));
    localStorage.setItem("icu_cache_upcoming", JSON.stringify(cachedUpcoming));

    renderAll();
    fetchWeather();

    const nowStr = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    setStatus(`Synced ${nowStr}`);
    await generateDailyBrief(forceAi);
  } catch (err) {
    showError(err.message || "Sync failed");
    setStatus("Sync error");
  } finally {
    isSyncing = false;
    if (syncBtn) syncBtn.disabled = false;
  }
}

function hydrateCachedData() {
  selectedFeelScore = loadTodayFeelScore();
  restOverrideToday = loadTodayRestOverride();

  try {
    cachedWellness = JSON.parse(localStorage.getItem("icu_cache_wellness") || "[]");
    cachedRides = JSON.parse(localStorage.getItem("icu_cache_rides") || "[]");
    cachedUpcoming = JSON.parse(localStorage.getItem("icu_cache_upcoming") || "[]");
    powerCurve = JSON.parse(localStorage.getItem("icu_cache_power_curve_42d") || "null");
  } catch {
    cachedWellness = [];
    cachedRides = [];
    cachedUpcoming = [];
    powerCurve = null;
  }

  const savedBrief = localStorage.getItem("icu_cached_brief");
  if (savedBrief) {
    const out = document.getElementById("coachOutput");
    if (out) out.textContent = savedBrief;
  }

  renderAll();
}

// ============================================================
// READINESS & ZONES
// ============================================================
function getTodayScheduledContext() {
  const todayStr = isoDate(0);
  const todayEvents = (cachedUpcoming || []).filter((e) => String(e.start_date_local || "").startsWith(todayStr));
  const isRestScheduled = todayEvents.some((e) =>
    /rest|recovery\s*day|off/i.test(`${e.name || ""} ${e.description || ""}`)
  );
  return { todayStr, todayEvents, isRestScheduled };
}

function evaluateReadinessFlags() {
  const latest = cachedWellness[cachedWellness.length - 1] || {};
  const ctl = latest.ctl != null ? Number(latest.ctl) : null;
  const atl = latest.atl != null ? Number(latest.atl) : null;
  const tsb = ctl != null && atl != null ? Math.round(ctl - atl) : null;
  const sleepHours = latest.sleepSecs ? +(latest.sleepSecs / 3600).toFixed(1) : null;
  const hrv = latest.hrv != null ? Number(latest.hrv) : null;

  const hrvVals = cachedWellness
    .map((w) => w.hrv)
    .filter((v) => typeof v === "number" && !Number.isNaN(v) && v > 0);
  const avgHrv = hrvVals.length ? hrvVals.reduce((a, b) => a + b, 0) / hrvVals.length : null;

  const reasons = [];
  if (restOverrideToday) reasons.push("athlete rest-day override enabled");
  if (selectedFeelScore != null && selectedFeelScore <= 4) reasons.push(`manual feel ${selectedFeelScore}/10`);
  if (tsb != null && tsb <= -22) reasons.push(`TSB ${tsb}`);
  if (sleepHours != null && sleepHours < 6.5) reasons.push(`sleep ${sleepHours}h`);
  if (hrv != null && avgHrv != null && hrv < avgHrv * 0.85) {
    reasons.push(`HRV ${Math.round(hrv)}ms vs ~${Math.round(avgHrv)}ms`);
  }

  return {
    tsb,
    sleepHours,
    hrv,
    fatigueFlag:
      restOverrideToday ||
      (selectedFeelScore != null && selectedFeelScore <= 4) ||
      reasons.length >= 2 ||
      (tsb != null && tsb <= -28),
    reasons
  };
}

function getPowerZoneDefs(ftp) {
  const safeFtp = Math.max(100, Number(ftp) || DEFAULT_FTP);
  const z1Max = Math.round(safeFtp * 0.55);
  const z2Min = z1Max + 1;
  const z2Max = Math.round(safeFtp * 0.75);
  const z3Min = z2Max + 1;
  const z3Max = Math.round(safeFtp * 0.90);
  const z4Min = z3Max + 1;
  const z4Max = Math.round(safeFtp * 1.05);
  const z5Min = z4Max + 1;
  const z5Max = Math.round(safeFtp * 1.20);
  const z6Min = z5Max + 1;

  return [
    { key: "Z1", name: "Recovery", color: "#94a3b8", range: `under ${z2Min} W` },
    { key: "Z2", name: "Endurance", color: "#38bdf8", range: `${z2Min}–${z2Max} W` },
    { key: "Z3", name: "Tempo", color: "#22c55e", range: `${z3Min}–${z3Max} W` },
    { key: "Z4", name: "Threshold", color: "#f59e0b", range: `${z4Min}–${z4Max} W` },
    { key: "Z5", name: "VO2", color: "#ef4444", range: `${z5Min}–${z5Max} W` },
    { key: "Z6", name: "Anaerobic", color: "#a78bfa", range: `${z6Min}+ W` }
  ];
}

function getActiveSessionZones() {
  const { todayEvents, isRestScheduled } = getTodayScheduledContext();
  const readiness = evaluateReadinessFlags();
  if (isRestScheduled || readiness.fatigueFlag) return new Set(["Z1"]);
  const combinedText = todayEvents.map((e) => `${e.name || ""} ${e.description || ""}`).join(" ");
  if (/vo2|4-?min|repeat|interval|climb/i.test(combinedText)) return new Set(["Z1", "Z5"]);
  return new Set(["Z1", "Z2"]);
}

// ============================================================
// RENDER FUNCTIONS
// ============================================================
function renderAll() {
  renderOverviewKpis();
  renderOverviewSnapshots();
  renderYourZonesCard();
  renderNutritionCard();
  drawTrendChart();
  drawDailyLoadChart();
  renderMallorcaRoutes();
  renderRidesTab();
}

function renderOverviewKpis() {
  const latest = cachedWellness[cachedWellness.length - 1] || {};
  const ctl = latest.ctl != null ? Math.round(latest.ctl) : null;
  const atl = latest.atl != null ? Math.round(latest.atl) : null;
  const tsb = ctl != null && atl != null ? Math.round(ctl - atl) : null;

  const tsbEl = document.getElementById("tsbVal");
  const tsbTag = document.getElementById("tsbTag");
  if (tsbEl && tsbTag) {
    if (tsb != null) {
      tsbEl.textContent = (tsb > 0 ? "+" : "") + tsb;
      if (tsb >= 5) {
        tsbEl.style.color = "#22c55e";
        tsbTag.textContent = "Fresh";
      } else if (tsb >= -15) {
        tsbEl.style.color = "#38bdf8";
        tsbTag.textContent = "Optimal";
      } else if (tsb >= -25) {
        tsbEl.style.color = "#f59e0b";
        tsbTag.textContent = "Building";
      } else {
        tsbEl.style.color = "#ef4444";
        tsbTag.textContent = "Fatigued";
      }
    } else {
      tsbEl.textContent = "--";
      tsbTag.textContent = "--";
    }
  }

  const ftp = getEffectiveFtp();
  const wt = getLatestWeight();
  const ftpEl = document.getElementById("ftpKpiVal");
  const ftpTag = document.getElementById("ftpWkgTag");
  if (ftpEl) ftpEl.textContent = `${ftp}W`;
  if (ftpTag) ftpTag.textContent = `${(ftp / wt).toFixed(2)} W/kg`;

  const lastW = [...cachedWellness].reverse().find((w) => w.weight > 0);
  const wEl = document.getElementById("weightVal");
  const wTag = document.getElementById("weightTag");
  if (wEl) wEl.textContent = lastW ? `${Number(lastW.weight).toFixed(1)}` : "--";
  if (wTag) {
    wTag.textContent = lastW
      ? `${Math.max(0, lastW.weight - TARGET_WEIGHT).toFixed(1)} kg to ${TARGET_WEIGHT}`
      : `Target ${TARGET_WEIGHT} kg`;
  }

  const lastSleep = [...cachedWellness].reverse().find((w) => w.sleepSecs > 0);
  const sEl = document.getElementById("sleepVal");
  const sTag = document.getElementById("sleepTag");
  if (sEl) sEl.textContent = lastSleep ? fmtSleep(lastSleep.sleepSecs) : "--";
  if (sTag) sTag.textContent = lastSleep?.sleepScore ? `Score ${lastSleep.sleepScore}` : "last night";

  const lastHrv = [...cachedWellness].reverse().find((w) => w.hrv > 0);
  const hEl = document.getElementById("hrvVal");
  if (hEl) hEl.textContent = lastHrv ? Math.round(lastHrv.hrv) : "--";

  drawSparkline(
    "spSleep",
    cachedWellness.map((w) => (w.sleepSecs ? w.sleepSecs / 3600 : null)),
    "#60a5fa"
  );
  drawSparkline(
    "spHrv",
    cachedWellness.map((w) => w.hrv ?? null),
    "#22c55e"
  );
}

function drawSparkline(canvasId, values, color) {
  const canvas = document.getElementById(canvasId);
  if (!canvas) return;
  const pts = values.map((v, i) => ({ v, i })).filter((p) => p.v != null && !Number.isNaN(p.v));
  const dpr = window.devicePixelRatio || 1;
  const rect = canvas.getBoundingClientRect();
  const w = Math.max(80, rect.width || 140);
  const h = Math.max(20, rect.height || 24);
  canvas.width = w * dpr;
  canvas.height = h * dpr;
  const ctx = canvas.getContext("2d");
  ctx.scale(dpr, dpr);
  ctx.clearRect(0, 0, w, h);

  if (pts.length < 2) return;
  const min = Math.min(...pts.map((p) => p.v));
  const max = Math.max(...pts.map((p) => p.v));
  const span = max - min || 1;

  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.beginPath();
  pts.forEach((p, idx) => {
    const x = (p.i / Math.max(1, values.length - 1)) * (w - 6) + 3;
    const y = h - 4 - ((p.v - min) / span) * (h - 8);
    if (idx === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.stroke();
}

function renderOverviewSnapshots() {
  const host = document.getElementById("overviewSnapshotCards");
  if (!host) return;

  const ftp = getEffectiveFtp();
  const wt = getLatestWeight();
  const target4mW = Math.round(wt * TARGET_4M_WKG);
  const lastRide = cachedRides[0];

  const snapshotHtml = `
    <div class="collab-card">
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
        <div class="collab-muted" style="font-size:11px; text-transform:uppercase;">Mallorca Climbing Target</div>
        <span style="color:#38bdf8; font-size:12px; font-weight:700;">5.0 W/kg 4-Min Goal</span>
      </div>
      <div style="display:grid; grid-template-columns:repeat(3,1fr); gap:8px; text-align:center;">
        <div style="background:#0f172a; border:1px solid #1e293b; border-radius:8px; padding:8px;">
          <div class="collab-muted" style="font-size:11px;">4m @ ${wt.toFixed(1)}kg</div>
          <div style="font-size:15px; font-weight:800; color:#22c55e;">${target4mW} W</div>
        </div>
        <div style="background:#0f172a; border:1px solid #1e293b; border-radius:8px; padding:8px;">
          <div class="collab-muted" style="font-size:11px;">4m @ 78.0kg</div>
          <div style="font-size:15px; font-weight:800; color:#38bdf8;">390 W</div>
        </div>
        <div style="background:#0f172a; border:1px solid #1e293b; border-radius:8px; padding:8px;">
          <div class="collab-muted" style="font-size:11px;">VO2 Zone</div>
          <div style="font-size:15px; font-weight:800;">${Math.round(ftp * 1.12)}–${Math.round(ftp * 1.20)} W</div>
        </div>
      </div>
    </div>
    ${
      lastRide
        ? `
      <div class="collab-card" style="cursor:pointer;" onclick="goToPage(3)">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:4px;">
          <div class="collab-muted" style="font-size:11px; text-transform:uppercase;">Latest Ride</div>
          <span class="collab-muted" style="font-size:12px;">${escapeHtml((lastRide.start_date_local || "").slice(0, 10))}</span>
        </div>
        <div style="font-size:15px; font-weight:800; margin-bottom:4px;">${escapeHtml(lastRide.name || "Ride")}</div>
        <div style="font-size:12px; color:#cbd5e1;">
          ${fmtDur(lastRide.moving_time)} • ${Math.round((lastRide.distance || 0) / 1000)} km •
          ${Math.round(lastRide.total_elevation_gain || 0)} m •
          NP ${Math.round(lastRide.icu_weighted_avg_watts || lastRide.average_watts || 0)}W •
          Load ${Math.round(lastRide.icu_training_load || 0)}
        </div>
      </div>
    `
        : ""
    }
  `;

  let container = document.getElementById("overviewSnapshotBody");
  if (!container) {
    container = document.createElement("div");
    container.id = "overviewSnapshotBody";
    host.prepend(container);
  }
  container.innerHTML = snapshotHtml;
}

function renderYourZonesCard() {
  const host = document.getElementById("overviewSnapshotCards");
  if (!host) return;

  let card = document.getElementById("yourZonesCard");
  if (!card) {
    card = document.createElement("div");
    card.id = "yourZonesCard";
    card.className = "collab-card";
    host.appendChild(card);
  }

  const ftp = getEffectiveFtp();
  const defs = getPowerZoneDefs(ftp);
  const activeZones = getActiveSessionZones();

  const rowsHtml = defs
    .map((z, idx) => {
      const inSession = activeZones.has(z.key);
      return `
      <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; padding:8px 10px; ${
        idx < defs.length - 1 ? "border-bottom:1px solid #1e293b;" : ""
      } ${inSession ? "background:rgba(56,189,248,0.08);" : ""}">
        <div style="display:flex; align-items:center; gap:9px; min-width:0;">
          <span style="width:3px; height:18px; border-radius:2px; background:${z.color}; flex-shrink:0;"></span>
          <span style="font-size:13px; font-weight:700; white-space:nowrap;">${escapeHtml(z.key)} · ${escapeHtml(z.name)}</span>
          ${
            inSession
              ? `<span style="font-size:10px; font-weight:800; letter-spacing:0.04em; padding:2px 6px; border-radius:5px; background:rgba(56,189,248,0.18); color:#38bdf8; white-space:nowrap;">TODAY</span>`
              : ""
          }
        </div>
        <span style="font-size:12px; font-weight:600; white-space:nowrap;">${escapeHtml(z.range)}</span>
      </div>
    `;
    })
    .join("");

  card.innerHTML = `
    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
      <div class="collab-muted" style="font-size:11px; text-transform:uppercase;">Power Zones · FTP ${ftp} W</div>
      <span style="color:#38bdf8; font-size:12px; font-weight:700;">Live Targets</span>
    </div>
    <div style="background:#0f172a; border:1px solid #1e293b; border-radius:10px; overflow:hidden;">
      ${rowsHtml}
    </div>
  `;
}

function renderNutritionCard() {
  const nCard = document.getElementById("nutritionPlanCard");
  if (!nCard) return;
  const wt = getLatestWeight();
  const restProtein = Math.round(wt * 1.8);
  const kgToGo = Math.max(0, +(wt - TARGET_WEIGHT).toFixed(1));

  nCard.innerHTML = `
    <div class="collab-card">
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
        <div class="collab-muted" style="font-size:11px; text-transform:uppercase;">78 kg Cut &amp; Fueling Guardrails</div>
        <span style="color:#f59e0b; font-size:12px; font-weight:700;">${kgToGo.toFixed(1)} kg to go</span>
      </div>
      <div style="display:grid; grid-template-columns:repeat(2,1fr); gap:8px;">
        <div style="background:#0f172a; border:1px solid #1e293b; border-radius:8px; padding:9px;">
          <div class="collab-muted" style="font-size:11px;">Daily Protein Floor</div>
          <div style="font-size:16px; font-weight:800; color:#22c55e;">${restProtein} g/day</div>
          <div class="collab-muted" style="font-size:11px;">1.8 g/kg to protect power</div>
        </div>
        <div style="background:#0f172a; border:1px solid #1e293b; border-radius:8px; padding:9px;">
          <div class="collab-muted" style="font-size:11px;">On-Bike Carbs (&gt; 75m)</div>
          <div style="font-size:16px; font-weight:800; color:#38bdf8;">60–80 g/hr</div>
          <div class="collab-muted" style="font-size:11px;">Fuel climbs; deficit off-bike</div>
        </div>
      </div>
    </div>
  `;
}

async function fetchWeather() {
  const host = document.getElementById("weatherCard");
  if (!host) return;
  try {
    const res = await fetch(
      "https://api.open-meteo.com/v1/forecast?latitude=51.4545&longitude=-2.5879&current=temperature_2m,wind_speed_10m,precipitation&daily=temperature_2m_max,precipitation_probability_max,wind_speed_10m_max&forecast_days=3&timezone=Europe%2FLondon"
    );
    if (!res.ok) return;
    const data = await res.json();
    const cur = data.current || {};
    const daily = data.daily || {};

    const daysHtml = (daily.time || [])
      .map(
        (d, i) => `
      <div style="background:#0f172a; border:1px solid #1e293b; border-radius:8px; padding:7px; text-align:center;">
        <div class="collab-muted" style="font-size:11px;">${d.slice(5)}</div>
        <div style="font-size:14px; font-weight:800;">${Math.round(daily.temperature_2m_max?.[i] ?? 0)}°C</div>
        <div class="collab-muted" style="font-size:11px;">Rain ${daily.precipitation_probability_max?.[i] ?? 0}% • ${Math.round(
          daily.wind_speed_10m_max?.[i] ?? 0
        )} km/h</div>
      </div>
    `
      )
      .join("");

    host.innerHTML = `
      <div class="collab-card">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
          <div class="collab-muted" style="font-size:11px; text-transform:uppercase;">Bristol Ride Weather</div>
          <span style="font-size:12px; font-weight:600;">Now ${Math.round(cur.temperature_2m ?? 0)}°C • Wind ${Math.round(
            cur.wind_speed_10m ?? 0
          )} km/h</span>
        </div>
        <div style="display:grid; grid-template-columns:repeat(3,1fr); gap:8px;">
          ${daysHtml}
        </div>
      </div>
    `;
  } catch {}
}

// ============================================================
// CHARTS
// ============================================================
function setChartMode(mode) {
  chartMode = mode;
  ["Load", "Weight", "Hrv"].forEach((m) => {
    const btn = document.getElementById("tab" + m);
    if (btn) btn.style.borderColor = m.toLowerCase() === mode ? "#38bdf8" : "#334155";
  });
  drawTrendChart();
}

function drawTrendChart() {
  const canvas = document.getElementById("trendCanvas");
  const legend = document.getElementById("chartLegend");
  const readout = document.getElementById("chartReadout");
  if (!canvas) return;

  const dpr = window.devicePixelRatio || 1;
  const rect = canvas.getBoundingClientRect();
  const w = Math.max(260, rect.width || 340);
  const h = 220;
  canvas.width = w * dpr;
  canvas.height = h * dpr;
  const ctx = canvas.getContext("2d");
  ctx.scale(dpr, dpr);
  ctx.clearRect(0, 0, w, h);

  if (!cachedWellness.length) {
    ctx.fillStyle = "#94a3b8";
    ctx.font = "13px sans-serif";
    ctx.fillText("Sync Intervals.icu to view trends.", 14, 40);
    return;
  }

  let seriesList = [];
  if (chartMode === "load") {
    seriesList = [
      { label: "Fitness (CTL)", color: "#38bdf8", data: cachedWellness.map((d) => d.ctl ?? null) },
      { label: "Fatigue (ATL)", color: "#a78bfa", data: cachedWellness.map((d) => d.atl ?? null) }
    ];
  } else if (chartMode === "weight") {
    seriesList = [{ label: "Weight (kg)", color: "#f59e0b", data: cachedWellness.map((d) => d.weight ?? null) }];
  } else if (chartMode === "hrv") {
    seriesList = [{ label: "HRV (ms)", color: "#22c55e", data: cachedWellness.map((d) => d.hrv ?? null) }];
  }

  const allVals = seriesList.flatMap((s) => s.data.filter((v) => v != null && !Number.isNaN(v)));
  if (!allVals.length) {
    ctx.fillStyle = "#94a3b8";
    ctx.font = "13px sans-serif";
    ctx.fillText("No data available for this metric.", 14, 40);
    if (legend) legend.textContent = "";
    if (readout) readout.textContent = "";
    return;
  }

  const minVal = Math.min(...allVals);
  const maxVal = Math.max(...allVals);
  const padVal = (maxVal - minVal) * 0.12 || 2;
  const yMin = minVal - padVal;
  const yMax = maxVal + padVal;

  const padL = 36,
    padR = 12,
    padT = 14,
    padB = 24;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  ctx.strokeStyle = "#334155";
  ctx.lineWidth = 1;
  ctx.fillStyle = "#94a3b8";
  ctx.font = "11px sans-serif";

  for (let i = 0; i <= 3; i++) {
    const y = padT + (plotH * i) / 3;
    const val = yMax - ((yMax - yMin) * i) / 3;
    ctx.beginPath();
    ctx.moveTo(padL, y);
    ctx.lineTo(w - padR, y);
    ctx.stroke();
    ctx.fillText(val.toFixed(chartMode === "weight" ? 1 : 0), 4, y + 4);
  }

  const n = cachedWellness.length;
  seriesList.forEach((s) => {
    ctx.strokeStyle = s.color;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    let started = false;
    s.data.forEach((v, idx) => {
      if (v == null || Number.isNaN(v)) return;
      const x = padL + (idx / Math.max(1, n - 1)) * plotW;
      const y = padT + plotH - ((v - yMin) / (yMax - yMin)) * plotH;
      if (!started) {
        ctx.moveTo(x, y);
        started = true;
      } else {
        ctx.lineTo(x, y);
      }
    });
    ctx.stroke();
  });

  if (legend) legend.textContent = seriesList.map((s) => s.label).join(" • ");
  if (readout) {
    readout.textContent = seriesList
      .map((s) => {
        const last = [...s.data].reverse().find((v) => v != null);
        return last != null ? `${s.label.split(" ")[0]}: ${last}` : null;
      })
      .filter(Boolean)
      .join(" • ");
  }
}

function drawDailyLoadChart() {
  const canvas = document.getElementById("dailyLoadCanvas");
  const readout = document.getElementById("dailyLoadReadout");
  if (!canvas) return;

  const dpr = window.devicePixelRatio || 1;
  const rect = canvas.getBoundingClientRect();
  const w = Math.max(260, rect.width || 340);
  const h = 170;
  canvas.width = w * dpr;
  canvas.height = h * dpr;
  const ctx = canvas.getContext("2d");
  ctx.scale(dpr, dpr);
  ctx.clearRect(0, 0, w, h);

  const days = [];
  for (let i = 13; i >= 0; i--) {
    const dStr = isoDate(-i);
    const load = cachedRides
      .filter((r) => (r.start_date_local || "").startsWith(dStr))
      .reduce((sum, r) => sum + (Number(r.icu_training_load) || 0), 0);
    days.push({ date: dStr, load: Math.round(load) });
  }

  const total14 = days.reduce((s, d) => s + d.load, 0);
  if (readout) readout.textContent = `14d Total: ${total14} TSS`;

  const maxLoad = Math.max(120, ...days.map((d) => d.load));
  const padL = 32,
    padR = 10,
    padT = 12,
    padB = 22;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;
  const barW = (plotW / days.length) * 0.68;

  days.forEach((d, i) => {
    const x = padL + (i + 0.5) * (plotW / days.length) - barW / 2;
    const barH = (d.load / maxLoad) * plotH;
    const y = padT + plotH - barH;
    ctx.fillStyle = d.load >= 120 ? "#f472b6" : d.load >= 75 ? "#f59e0b" : "#38bdf8";
    ctx.fillRect(x, y, barW, Math.max(2, barH));
  });
}

// ============================================================
// CLIMB SIMULATOR & MALLORCA ROUTES
// ============================================================
function buildLocalAndTopClimbs() {
  const wt = getLatestWeight();
  const ftp = getEffectiveFtp();
  const target4mW = Math.round(wt * TARGET_4M_WKG);
  const target78W = Math.round(TARGET_WEIGHT * TARGET_4M_WKG);

  const rideClimbs = cachedRides
    .map((r) => {
      const distKm = Math.max(0.2, (Number(r.distance) || 0) / 1000);
      const elevM = Math.max(0, Number(r.total_elevation_gain) || 0);
      const gradePct = (elevM / (distKm * 1000)) * 100;
      const np = Math.round(r.icu_weighted_avg_watts || r.average_watts || ftp);
      const wkg = +(np / Math.max(40, wt)).toFixed(2);
      return {
        id: "ride_" + String(r.id || r.start_date_local || r.name),
        name: r.name || "Recorded Climb Ride",
        region: "Climb Ride",
        distKm: +distKm.toFixed(1),
        elevM: Math.round(elevM),
        gradePct: +gradePct.toFixed(1),
        rideNp: np,
        wkg,
        sourceType: "ride"
      };
    })
    .filter((c) => c.elevM >= 25 && (c.gradePct >= 3.5 || c.elevM >= 250));

  const localBenchmarkClimbs = [
    { id: "loc_bridge_valley", name: "Bridge Valley Road (Avon Gorge)", region: "Bristol Local", distKm: 1.1, elevM: 76, gradePct: 6.9, sourceType: "local" },
    { id: "loc_nightingale", name: "Nightingale Valley", region: "Bristol Local", distKm: 1.4, elevM: 78, gradePct: 5.6, sourceType: "local" },
    { id: "loc_burwalls", name: "Burwalls / Leigh Woods", region: "Bristol Local", distKm: 1.2, elevM: 68, gradePct: 5.7, sourceType: "local" },
    { id: "loc_dursley_hill", name: "Dursley / Cotswold Escarpment", region: "Bristol / Cotswolds", distKm: 2.3, elevM: 148, gradePct: 6.4, sourceType: "local" },
    { id: "loc_cheddar_gorge", name: "Cheddar Gorge Climb", region: "Mendips Local", distKm: 4.2, elevM: 195, gradePct: 4.6, sourceType: "local" }
  ];

  const top10Climbs = [
    { id: "top_sa_calobra", name: "Sa Calobra (Coll dels Reis)", region: "Mallorca Top 10", distKm: 9.4, elevM: 668, gradePct: 7.1, sourceType: "top10" },
    { id: "top_puig_major", name: "Puig Major (from Sóller)", region: "Mallorca Top 10", distKm: 14.3, elevM: 845, gradePct: 5.9, sourceType: "top10" },
    { id: "top_coll_femenia", name: "Coll de Femenia (from Pollensa)", region: "Mallorca Top 10", distKm: 7.6, elevM: 440, gradePct: 5.8, sourceType: "top10" },
    { id: "top_cap_formentor", name: "Cap de Formentor Lighthouse Climb", region: "Mallorca Top 10", distKm: 5.8, elevM: 315, gradePct: 5.4, sourceType: "top10" },
    { id: "top_soller_north", name: "Coll de Sóller (North)", region: "Mallorca Top 10", distKm: 5.4, elevM: 365, gradePct: 6.8, sourceType: "top10" },
    { id: "top_orient", name: "Coll d'Orient", region: "Mallorca Top 10", distKm: 6.1, elevM: 325, gradePct: 5.3, sourceType: "top10" },
    { id: "top_randa", name: "Puig de Randa (Santuari de Cura)", region: "Mallorca Top 10", distKm: 5.1, elevM: 355, gradePct: 7.0, sourceType: "top10" },
    { id: "top_santa_magdalena", name: "Ermita de Santa Magdalena", region: "Mallorca Top 10", distKm: 3.6, elevM: 255, gradePct: 7.1, sourceType: "top10" },
    { id: "top_betlem", name: "Ermita de Betlem", region: "Mallorca Top 10", distKm: 4.5, elevM: 252, gradePct: 5.6, sourceType: "top10" },
    { id: "top_gall_ferr", name: "Coll des Gall / Serra de Tramuntana", region: "Mallorca Top 10", distKm: 8.2, elevM: 465, gradePct: 5.7, sourceType: "top10" }
  ];

  const enrich = (item) => {
    const estNp = item.rideNp || Math.round(ftp * (item.gradePct >= 6.5 ? 1.04 : 0.96));
    const estWkg = item.wkg || +(estNp / Math.max(40, wt)).toFixed(2);
    const gapW = Math.max(0, target4mW - estNp);
    return { ...item, estNp, estWkg, gapW, target4mW, target78W };
  };

  const top10 = top10Climbs.map(enrich);
  const local = localBenchmarkClimbs.map(enrich);
  const rides = rideClimbs.map(enrich);
  const all = [...top10, ...local, ...rides];
  const chosen =
    (selectedClimbRideId && all.find((c) => String(c.id) === String(selectedClimbRideId))) ||
    all[0] ||
    null;

  if (chosen) selectedClimbRideId = chosen.id;

  return { top10, local, rides, all, chosen };
}

function getSelectedClimbEntry() {
  return buildLocalAndTopClimbs().chosen;
}

function renderLocalAndTopClimbsCard(catalog = null) {
  const data = catalog || buildLocalAndTopClimbs();
  let card = document.getElementById("localTopClimbsCard");
  if (!card) {
    const page3 = document.querySelector('.collab-page[data-page="3"]');
    if (!page3) return;
    card = document.createElement("div");
    card.id = "localTopClimbsCard";
    card.className = "collab-card";
    const climbSim = document.getElementById("climbSimCard");
    if (climbSim && climbSim.nextSibling) {
      page3.insertBefore(card, climbSim.nextSibling);
    } else {
      page3.appendChild(card);
    }
  }

  const chosen = data.chosen;
  const wt = getLatestWeight();
  const target4mW = Math.round(wt * TARGET_4M_WKG);
  const target78W = Math.round(TARGET_WEIGHT * TARGET_4M_WKG);

  const renderRow = (c) => {
    const isSel = chosen && String(chosen.id) === String(c.id);
    return `
      <div onclick="selectClimbRide('${escapeHtml(c.id)}')" style="cursor:pointer; display:flex; justify-content:space-between; align-items:center; gap:8px; padding:8px 10px; border-radius:8px; background:${
        isSel ? "rgba(56,189,248,0.12)" : "#0f172a"
      }; border:1px solid ${isSel ? "#38bdf8" : "#1e293b"};">
        <div style="min-width:0;">
          <div style="font-size:13px; font-weight:700; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHtml(
            c.name
          )}</div>
          <div class="collab-muted" style="font-size:11px;">${escapeHtml(c.region)} • ${c.distKm} km • ${c.elevM} m • ${
            c.gradePct
          }%</div>
        </div>
        <div style="text-align:right; flex-shrink:0;">
          <div style="font-size:12px; font-weight:800; color:${c.gapW > 0 ? "#f59e0b" : "#22c55e"};">${c.estNp}W (${
            c.estWkg
          })</div>
          <div class="collab-muted" style="font-size:11px;">${c.gapW > 0 ? `+${c.gapW}W to 5.0` : "5.0+ W/kg"}</div>
        </div>
      </div>
    `;
  };

  card.innerHTML = `
    <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:10px;">
      <div class="collab-metric">TOP 10 &amp; LOCAL CLIMBS</div>
      <span style="color:#38bdf8; font-size:11px; font-weight:700;">5.0 W/kg: ${target4mW}W now / ${target78W}W @ 78kg</span>
    </div>

    <div class="collab-muted" style="font-size:11px; text-transform:uppercase; margin-bottom:6px;">Top 10 Mallorca Climbs (${
      data.top10.length
    })</div>
    <div style="display:grid; gap:6px; margin-bottom:14px;">
      ${data.top10.map(renderRow).join("")}
    </div>

    <div class="collab-muted" style="font-size:11px; text-transform:uppercase; margin-bottom:6px;">Local Bristol &amp; Mendips Climbs (${
      data.local.length
    })</div>
    <div style="display:grid; gap:6px; margin-bottom:${data.rides.length ? "14px" : "0"};">
      ${data.local.map(renderRow).join("")}
    </div>

    ${
      data.rides.length
        ? `
      <div class="collab-muted" style="font-size:11px; text-transform:uppercase; margin-bottom:6px;">Steep Climb Rides (${
        data.rides.length
      })</div>
      <div style="display:grid; gap:6px;">
        ${data.rides.slice(0, 5).map(renderRow).join("")}
      </div>
    `
        : ""
    }
  `;
}

function renderClimbSimulator() {
  const host = document.getElementById("climbSimCard");
  if (!host) return;

  const catalog = buildLocalAndTopClimbs();
  const chosen = catalog.chosen;
  const wt = getLatestWeight();
  const targetW = Math.round(wt * TARGET_4M_WKG);

  if (!chosen) {
    renderLocalAndTopClimbsCard(catalog);
    return;
  }

  const optionsHtml = catalog.all
    .map((c) => {
      const sel = String(chosen.id) === String(c.id) ? "selected" : "";
      return `<option value="${escapeHtml(c.id)}" ${sel}>${escapeHtml(
        `${c.region}: ${c.name} (${c.elevM}m @ ${c.gradePct}%)`
      )}</option>`;
    })
    .join("");

  host.innerHTML = `
    <div class="collab-card">
      <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:8px;">
        <div class="collab-muted" style="font-size:11px; text-transform:uppercase;">Climb Simulator</div>
        <div style="display:flex; align-items:center; gap:8px;">
          <span style="color:#38bdf8; font-size:12px; font-weight:700;">${chosen.gradePct.toFixed(1)}% Avg Grade</span>
          <button id="speakClimbBtn" type="button" onclick="toggleSpeakClimbPortal()" style="padding:3px 9px; border-radius:6px; border:1px solid #334155; background:#0b1120; color:#f8fafc; font-size:11px;">${
            anaSpeechActiveTarget === "climb" ? "Stop" : "Listen"
          }</button>
        </div>
      </div>
      <label style="display:block; font-size:11px; color:#94a3b8; margin-bottom:8px;">
        Select Climb Profile
        <select onchange="selectClimbRide(this.value)" style="width:100%; margin-top:4px; padding:7px 8px; border-radius:8px; border:1px solid #1e293b; background:#0b1120; color:#f8fafc; font-size:12px;">
          ${optionsHtml}
        </select>
      </label>
      <div style="display:grid; grid-template-columns:repeat(3,1fr); gap:8px; text-align:center;">
        <div style="background:#0f172a; border:1px solid #1e293b; border-radius:8px; padding:8px;">
          <div class="collab-muted" style="font-size:11px;">Elev / Dist</div>
          <div style="font-size:14px; font-weight:800;">${chosen.elevM}m / ${chosen.distKm}km</div>
        </div>
        <div style="background:#0f172a; border:1px solid #1e293b; border-radius:8px; padding:8px;">
          <div class="collab-muted" style="font-size:11px;">Power / W/kg</div>
          <div style="font-size:14px; font-weight:800; color:#22c55e;">${chosen.estNp}W (${chosen.estWkg})</div>
        </div>
        <div style="background:#0f172a; border:1px solid #1e293b; border-radius:8px; padding:8px;">
          <div class="collab-muted" style="font-size:11px;">5.0 W/kg (${targetW}W)</div>
          <div style="font-size:14px; font-weight:800; color:#38bdf8;">${chosen.gapW > 0 ? `+${chosen.gapW}W` : "At/Above"}</div>
        </div>
      </div>
    </div>
  `;

  renderLocalAndTopClimbsCard(catalog);
}

function selectClimbRide(rideId) {
  selectedClimbRideId = rideId;
  renderClimbSimulator();
}

function renderMallorcaRoutes() {
  const mCard = document.getElementById("mallorcaPlanCard");
  if (!mCard) return;

  const routes = [
    { title: "Day 1 • Coll de Femenia & Lluc", meta: "78 km • 1,450 m • Steady Z2/Z3 tempo pacing" },
    { title: "Day 2 • Sa Calobra (Coll dels Reis)", meta: "105 km • 2,350 m • 9.4 km @ 7.1% — Sweet Spot, save match for final 3 km" },
    { title: "Day 3 • Cap de Formentor", meta: "64 km • 1,100 m • Punchy 4-min VO2 rollers & coastal recovery" },
    { title: "Day 4 • Puig Major via Sóller", meta: "118 km • 2,400 m • 14 km sustained climb — 65–80 g carbs/hr" },
    { title: "Day 5 • Serra d'Artà & Betlem", meta: "88 km • 1,280 m • Rolling climbs & endurance finish around the bay" }
  ];

  mCard.innerHTML = `
    <div class="collab-card">
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
        <div class="collab-muted" style="font-size:11px; text-transform:uppercase;">Mallorca Camp Routes</div>
        <span style="color:#38bdf8; font-size:12px; font-weight:700;">Port d'Alcúdia</span>
      </div>
      ${routes
        .map(
          (r, idx) => `
        <div style="padding:8px 10px; border-radius:8px; background:#0f172a; border:1px solid #1e293b; ${
          idx < routes.length - 1 ? "margin-bottom:6px;" : ""
        }">
          <strong style="font-size:13px;">${escapeHtml(r.title)}</strong>
          <div class="collab-muted" style="font-size:12px;">${escapeHtml(r.meta)}</div>
        </div>
      `
        )
        .join("")}
    </div>
  `;
}

// ============================================================
// RIDES & POWER ZONES
// ============================================================
function renderRidesTab() {
  const cutoff = isoDate(-7);
  const recent7 = cachedRides.filter((r) => (r.start_date_local || "").slice(0, 10) >= cutoff);

  const badge = document.getElementById("ridesSummaryBadge");
  if (badge) badge.textContent = `${recent7.length} rides`;

  const totalSecs = recent7.reduce((s, r) => s + (r.moving_time || 0), 0);
  const totalDist = recent7.reduce((s, r) => s + (r.distance || 0), 0) / 1000;
  const totalElev = recent7.reduce((s, r) => s + (r.total_elevation_gain || 0), 0);

  const grid = document.getElementById("ridesSummaryGrid");
  if (grid) {
    grid.innerHTML = `
      <div style="background:#0f172a; border:1px solid #1e293b; border-radius:8px; padding:8px;">
        <div class="collab-muted" style="font-size:11px;">Time</div>
        <div style="font-size:15px; font-weight:800;">${fmtDur(totalSecs)}</div>
      </div>
      <div style="background:#0f172a; border:1px solid #1e293b; border-radius:8px; padding:8px;">
        <div class="collab-muted" style="font-size:11px;">Distance</div>
        <div style="font-size:15px; font-weight:800;">${Math.round(totalDist)} km</div>
      </div>
      <div style="background:#0f172a; border:1px solid #1e293b; border-radius:8px; padding:8px;">
        <div class="collab-muted" style="font-size:11px;">Elevation</div>
        <div style="font-size:15px; font-weight:800;">${Math.round(totalElev)} m</div>
      </div>
    `;
  }

  const latest = cachedRides[0];
  const meta = document.getElementById("postRideMeta");
  if (meta) {
    meta.textContent = latest
      ? `${latest.name} (${(latest.start_date_local || "").slice(0, 10)}) • ${fmtDur(latest.moving_time)} • NP ${Math.round(
          latest.icu_weighted_avg_watts || latest.average_watts || 0
        )}W • Load ${Math.round(latest.icu_training_load || 0)}`
      : "No recent ride found.";
  }

  if (latest) renderLastRidePowerZones(latest);
  renderClimbSimulator();

  const list = document.getElementById("ridesList");
  if (!list) return;
  if (!cachedRides.length) {
    list.textContent = "No rides recorded in the last 14 days.";
    return;
  }

  list.innerHTML = cachedRides
    .slice(0, 10)
    .map((r) => {
      const stravaId = r.strava_id || (r.external_id && /^\d+$/.test(String(r.external_id)) ? r.external_id : null);
      return `
      <div style="display:flex; justify-content:space-between; align-items:center; gap:10px; padding:10px; border-radius:8px; background:#0f172a; border:1px solid #1e293b;">
        <div>
          <div style="font-weight:700;">${escapeHtml(r.name || "Ride")}</div>
          <div class="collab-muted" style="font-size:12px;">
            ${escapeHtml((r.start_date_local || "").slice(0, 10))} • ${fmtDur(r.moving_time)} •
            ${Math.round((r.distance || 0) / 1000)} km • ${Math.round(r.total_elevation_gain || 0)} m
          </div>
          ${
            stravaId
              ? `<a href="https://www.strava.com/activities/${stravaId}" target="_blank" rel="noopener" style="color:#f59e0b; font-size:12px;">Strava</a>`
              : ""
          }
        </div>
        <div style="text-align:right;">
          <div style="font-weight:800; color:#38bdf8;">${Math.round(r.icu_weighted_avg_watts || r.average_watts || 0)}W</div>
          <div class="collab-muted" style="font-size:12px;">Load ${Math.round(r.icu_training_load || 0)}</div>
        </div>
      </div>
    `;
    })
    .join("");
}

function renderLastRidePowerZones(ride) {
  const wrap = document.getElementById("postRideZoneWrap");
  const summary = document.getElementById("postRideZoneSummary");
  const canvas = document.getElementById("postRideZoneCanvas");
  const zoneSecs = ride?.icu_zone_times;

  if (!wrap || !canvas || !Array.isArray(zoneSecs) || !zoneSecs.length) {
    if (wrap) wrap.style.display = "none";
    return;
  }

  wrap.style.display = "block";
  const labels = ["Z1", "Z2", "Z3", "Z4", "Z5", "Z6", "Z7"];
  const colors = ["#94a3b8", "#38bdf8", "#22c55e", "#f59e0b", "#f97316", "#ef4444", "#a78bfa"];
  const vals = zoneSecs.slice(0, 7).map((z) => (typeof z === "object" ? z.secs || 0 : Number(z || 0)));
  const total = vals.reduce((a, b) => a + b, 0) || 1;

  if (summary) {
    summary.textContent = vals
      .slice(0, 5)
      .map((v, i) => `${labels[i]} ${Math.round((v / total) * 100)}%`)
      .join(" • ");
  }

  const dpr = window.devicePixelRatio || 1;
  const rect = canvas.getBoundingClientRect();
  const w = Math.max(260, rect.width || 340);
  const h = 145;
  canvas.width = w * dpr;
  canvas.height = h * dpr;
  const ctx = canvas.getContext("2d");
  ctx.scale(dpr, dpr);
  ctx.clearRect(0, 0, w, h);

  const maxV = Math.max(...vals, 60);
  const barW = ((w - 28) / vals.length) * 0.65;
  vals.forEach((v, i) => {
    const x = 14 + (i + 0.5) * ((w - 28) / vals.length) - barW / 2;
    const barH = (v / maxV) * (h - 36);
    const y = h - 20 - barH;
    ctx.fillStyle = colors[i] || "#38bdf8";
    ctx.fillRect(x, y, barW, Math.max(2, barH));
    ctx.fillStyle = "#94a3b8";
    ctx.font = "11px sans-serif";
    ctx.fillText(labels[i], x + 2, h - 6);
  });
}

// ============================================================
// MANUAL FEEL (1-10) & REST OVERRIDE
// ============================================================
function renderFeedbackWidget() {
  const card = document.getElementById("quickFeedbackCard");
  if (!card) return;

  const pillsHtml = Array.from({ length: 10 }, (_, idx) => {
    const n = idx + 1;
    const active = selectedFeelScore === n;
    return `<button type="button" onclick="setFeelScore(${n})" style="padding:5px 0; font-size:12px; font-weight:800; border-radius:7px; border:1px solid ${
      active ? "#38bdf8" : "#334155"
    }; background:${active ? "#38bdf8" : "#0f172a"}; color:${active ? "#071324" : "#f8fafc"};">${n}</button>`;
  }).join("");

  card.innerHTML = `
    <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:8px;">
      <div style="font-size:11px; font-weight:700; text-transform:uppercase; color:#38bdf8;">Today's Readiness Feel</div>
      <span style="font-size:12px; font-weight:700;">${escapeHtml(getFeelLabel(selectedFeelScore))}</span>
    </div>
    <div style="display:grid; grid-template-columns:repeat(10,1fr); gap:4px; margin-bottom:9px;">
      ${pillsHtml}
    </div>
    <label style="display:flex; align-items:center; gap:9px; font-size:12px; margin:0; cursor:pointer;">
      <input type="checkbox" ${
        restOverrideToday ? "checked" : ""
      } onchange="toggleRestOverrideToday(this.checked)" style="width:17px; height:17px; flex:0 0 17px; margin:0; accent-color:#38bdf8;" />
      <span>Rest day override today (overrides green readiness numbers)</span>
    </label>
  `;
}

function setFeelScore(score) {
  selectedFeelScore = score;
  localStorage.setItem("icu_manual_feel_10", String(score));
  localStorage.setItem("icu_manual_feel_date", isoDate(0));
  renderFeedbackWidget();
  renderYourZonesCard();
  generateDailyBrief(true);
}

function toggleRestOverrideToday(checked) {
  restOverrideToday = Boolean(checked);
  localStorage.setItem("icu_rest_override_date", isoDate(0));
  localStorage.setItem("icu_rest_override_val", restOverrideToday ? "1" : "0");
  renderFeedbackWidget();
  renderYourZonesCard();
  generateDailyBrief(true);
}

// ============================================================
// GEMINI AI COACH
// ============================================================
async function callGemini(promptText) {
  const { geminiKey } = getCreds();
  if (!geminiKey) throw new Error("Missing Gemini API key. Tap Keys to configure.");

  let lastErr = null;
  for (const model of GEMINI_MODELS) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      model
    )}:generateContent?key=${encodeURIComponent(geminiKey)}`;
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ contents: [{ parts: [{ text: promptText }] }] })
    });

    if (res.ok) {
      const data = await res.json();
      return data?.candidates?.[0]?.content?.parts?.[0]?.text || "No response from Gemini.";
    }

    const errTxt = await res.text().catch(() => "");
    lastErr = new Error(`Gemini (${res.status} on ${model}): ${errTxt.slice(0, 140) || res.statusText}`);
    if (res.status !== 404) throw lastErr;
  }

  throw lastErr || new Error("No supported Gemini model available.");
}

function buildAthleteSnapshot() {
  const latest = cachedWellness[cachedWellness.length - 1] || {};
  const ftp = getEffectiveFtp();
  const wt = getLatestWeight();
  const recentRidesSummary = cachedRides
    .slice(0, 5)
    .map(
      (r) =>
        `${(r.start_date_local || "").slice(0, 10)}: ${r.name} (${fmtDur(r.moving_time)}, ${Math.round(
          (r.distance || 0) / 1000
        )}km, ${Math.round(r.total_elevation_gain || 0)}m, NP ${Math.round(
          r.icu_weighted_avg_watts || r.average_watts || 0
        )}W, Load ${Math.round(r.icu_training_load || 0)})`
    )
    .join("\n");

  return `Athlete Profile & Telemetry:\n- Coach Persona: Ana coaching a 51yo road cyclist (eFTP ${ftp}W, current weight ${wt.toFixed(
    1
  )}kg, target ${TARGET_WEIGHT}kg, goal: 5.0 W/kg 4-min climbing power for Mallorca).\n- Wellness: CTL ${Math.round(
    latest.ctl || 0
  )}, ATL ${Math.round(latest.atl || 0)}, TSB ${Math.round(
    (latest.ctl || 0) - (latest.atl || 0)
  )}, Sleep ${latest.sleepSecs ? fmtSleep(latest.sleepSecs) : "N/A"}, HRV ${latest.hrv || "N/A"}ms, RHR ${
    latest.restingHR || "N/A"
  }bpm.\n- Manual Feel: ${
    selectedFeelScore ? selectedFeelScore + "/10 (" + getFeelLabel(selectedFeelScore) + ")" : "Not set"
  } • Rest Day Override Today: ${restOverrideToday ? "YES" : "NO"}.\n- Recent Rides:\n${recentRidesSummary || "None"}`;
}

async function generateDailyBrief(force = false) {
  const out = document.getElementById("coachOutput");
  const { geminiKey } = getCreds();
  if (!out || !geminiKey) return;

  const { todayStr, todayEvents, isRestScheduled } = getTodayScheduledContext();
  const readiness = evaluateReadinessFlags();
  const currentSig = `${todayStr}|rest=${isRestScheduled}|ovr=${restOverrideToday}|feel=${
    selectedFeelScore ?? ""
  }|flag=${readiness.fatigueFlag}|ev=${todayEvents.map((e) => e.name).join(",")}|tsb=${readiness.tsb ?? ""}|hrv=${
    readiness.hrv ?? ""
  }|slp=${readiness.sleepHours ?? ""}`;

  if (
    !force &&
    localStorage.getItem("icu_brief_date") === todayStr &&
    localStorage.getItem("icu_brief_sig") === currentSig &&
    localStorage.getItem("icu_cached_brief")
  ) {
    out.textContent = localStorage.getItem("icu_cached_brief");
    return;
  }

  out.textContent = "Ana is checking your readiness and training load...";
  try {
    const eventSummary = todayEvents.length ? todayEvents.map((e) => e.name).join(", ") : "None listed";
    const guardInstruction =
      isRestScheduled || readiness.fatigueFlag
        ? `GUARDRAIL: Rest is scheduled or recovery flags are elevated (${
            readiness.reasons.join("; ") || "rest day"
          }). Do NOT prescribe 4-min VO2 repeats today—recommend rest or an easy recovery spin.`
        : `READINESS: Clear (${readiness.reasons.join("; ") || "metrics green"}).`;

    const prompt = `${buildAthleteSnapshot()}
Today Scheduled: ${eventSummary}
${guardInstruction}

Write a crisp daily brief (max 120 words) as Ana: state today's call, note any latest ride impact, and give one 78 kg fueling/climbing cue.`;
    const reply = await callGemini(prompt);
    out.textContent = reply;
    localStorage.setItem("icu_cached_brief", reply);
    localStorage.setItem("icu_brief_date", todayStr);
    localStorage.setItem("icu_brief_sig", currentSig);
  } catch (err) {
    out.textContent = `Could not generate brief: ${err.message}`;
  }
}

function refreshActiveCoach() {
  generateDailyBrief(true);
}

async function runGemini(overridePrompt = null) {
  const input = document.getElementById("customQuestion");
  const btn = document.getElementById("askCoachBtn");
  const q = (overridePrompt ?? input?.value ?? "").trim();
  if (!q) return;

  const isSkipOrEasyHome = /skip|skipping|not doing|don't want|do not want|ride home|riding home|easy ride|recovery spin|spin home/i.test(
    q
  );
  if (isSkipOrEasyHome) {
    restOverrideToday = true;
    localStorage.setItem("icu_rest_override_date", isoDate(0));
    localStorage.setItem("icu_rest_override_val", "1");
    renderFeedbackWidget();
    renderYourZonesCard();
  }

  coachChatHistory.push({ role: "You", text: q });
  renderCoachChat();
  if (!overridePrompt && input) input.value = "";
  if (btn) btn.disabled = true;

  try {
    const modeNote = isSkipOrEasyHome
      ? "\nATHLETE PREFERENCE: Skipping structured work today for an easy ride/spin home. Do NOT prescribe intervals."
      : "";
    const prompt = `${buildAthleteSnapshot()}${modeNote}

Athlete question: ${q}

Respond directly as Ana, a sharp road cycling coach. Keep it concise and actionable.`;
    const reply = await callGemini(prompt);
    coachChatHistory.push({ role: "Ana", text: reply });
  } catch (err) {
    coachChatHistory.push({ role: "Error", text: err.message });
  } finally {
    if (btn) btn.disabled = false;
    renderCoachChat();
  }
}

function renderCoachChat() {
  const thread = document.getElementById("coachChatThread");
  const clearBtn = document.getElementById("clearChatBtn");
  if (!thread) return;

  if (!coachChatHistory.length) {
    thread.style.display = "none";
    if (clearBtn) clearBtn.style.display = "none";
    return;
  }

  thread.style.display = "flex";
  if (clearBtn) clearBtn.style.display = "inline-block";

  thread.innerHTML = coachChatHistory
    .map(
      (m, idx) => `
    <div style="background:#0f172a; border:1px solid ${
      m.role === "Ana" ? "#38bdf8" : "#1e293b"
    }; border-radius:9px; padding:10px 12px; font-size:14px;">
      <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:4px;">
        <div style="font-size:11px; font-weight:700; color:${
          m.role === "Ana" ? "#38bdf8" : "#94a3b8"
        };">${escapeHtml(m.role)}</div>
        ${
          m.role === "Ana"
            ? `<button type="button" style="padding:3px 8px; font-size:11px; border-radius:6px; border:1px solid #334155; background:#111827; color:#f8fafc;" onclick="speakChatReply(${idx})">Listen</button>`
            : ""
        }
      </div>
      <div style="white-space:pre-wrap; line-height:1.5;">${escapeHtml(m.text)}</div>
    </div>
  `
    )
    .join("");
}

function clearCoachChat() {
  stopAnaSpeech();
  coachChatHistory = [];
  renderCoachChat();
}

// ============================================================
// TEXT-TO-SPEECH (ANA VOICE)
// ============================================================
function stopAnaSpeech() {
  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {}
  }
  anaSpeechActiveTarget = null;
  updateSpeechButtonsUI();
}

function updateSpeechButtonsUI() {
  const coachBtn = document.getElementById("speakCoachBtn");
  if (coachBtn) coachBtn.textContent = anaSpeechActiveTarget === "coach" ? "Stop" : "Listen";
  const climbBtn = document.getElementById("speakClimbBtn");
  if (climbBtn) climbBtn.textContent = anaSpeechActiveTarget === "climb" ? "Stop" : "Listen";
}

function cleanSpeechText(raw) {
  return String(raw || "")
    .replace(/[*#_`>•-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function speakAnaPhrase(text, opts = {}) {
  const phrase = cleanSpeechText(text);
  if (!phrase || typeof window === "undefined" || !("speechSynthesis" in window)) return false;

  try {
    const synth = window.speechSynthesis;
    if (synth.paused && typeof synth.resume === "function") synth.resume();
    if (opts.cancelFirst !== false) synth.cancel();

    const utter = new SpeechSynthesisUtterance(phrase);
    utter.rate = opts.rate || 0.99;
    utter.pitch = opts.pitch || 1.02;
    utter.volume = 1.0;

    anaSpeechActiveTarget = opts.target || null;
    updateSpeechButtonsUI();

    utter.onend = () => {
      if (anaSpeechActiveTarget === (opts.target || null)) {
        anaSpeechActiveTarget = null;
        updateSpeechButtonsUI();
      }
    };
    utter.onerror = () => {
      anaSpeechActiveTarget = null;
      updateSpeechButtonsUI();
    };

    synth.speak(utter);
    return true;
  } catch {
    anaSpeechActiveTarget = null;
    updateSpeechButtonsUI();
    return false;
  }
}

function buildClimbPortalSpeechText() {
  const chosen = getSelectedClimbEntry();
  const wt = getLatestWeight();
  const targetW = Math.round(wt * TARGET_4M_WKG);

  if (!chosen) {
    return `Climb portal ready. Four minute target at ${wt.toFixed(
      1
    )} kilograms is ${targetW} watts, or 390 watts at your 78 kilogram goal weight.`;
  }

  const gapPhrase =
    chosen.gapW > 0
      ? `${chosen.gapW} watts below your 5.0 watt per kilogram target of ${targetW} watts`
      : `at or above your ${targetW} watt target`;

  return `${chosen.region}: ${chosen.name}. ${chosen.distKm} kilometers, ${
    chosen.elevM
  } meters climbing, averaging ${chosen.gradePct.toFixed(1)} percent gradient. Power is ${
    chosen.estNp
  } watts, or ${chosen.estWkg} watts per kilogram at ${wt.toFixed(1)} kilograms, leaving you ${gapPhrase}.`;
}

function toggleSpeakClimbPortal() {
  if (anaSpeechActiveTarget === "climb") {
    stopAnaSpeech();
    return;
  }
  speakAnaPhrase(buildClimbPortalSpeechText(), { target: "climb" });
}

function toggleSpeakCoach() {
  if (anaSpeechActiveTarget === "coach") {
    stopAnaSpeech();
    return;
  }
  const lastAnaMsg = [...coachChatHistory].reverse().find((m) => m.role === "Ana");
  const textToRead = lastAnaMsg ? lastAnaMsg.text : document.getElementById("coachOutput")?.textContent;
  speakAnaPhrase(textToRead, { target: "coach" });
}

function speakChatReply(idx) {
  const item = coachChatHistory[idx];
  if (!item) return;
  if (anaSpeechActiveTarget === `chat_${idx}`) {
    stopAnaSpeech();
    return;
  }
  speakAnaPhrase(item.text, { target: `chat_${idx}` });
}

function speakAnaWelcomeBack(force = false) {
  if (!force && anaWelcomeSpokenThisLoad) return false;
  const spoken = speakAnaPhrase("Welcome back Simon", { cancelFirst: true });
  if (spoken) anaWelcomeSpokenThisLoad = true;
  return spoken;
}

function armAutoWelcomeSpeech() {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
  if (!speakAnaWelcomeBack(false)) {
    const unlock = () => {
      speakAnaWelcomeBack(false);
      document.removeEventListener("pointerdown", unlock, true);
      document.removeEventListener("touchstart", unlock, true);
      document.removeEventListener("keydown", unlock, true);
    };
    document.addEventListener("pointerdown", unlock, true);
    document.addEventListener("touchstart", unlock, true);
    document.addEventListener("keydown", unlock, true);
  }
}

// ============================================================
// BOOTSTRAP
// ============================================================
function initApp() {
  renderFeedbackWidget();
  bindDeckScrollSync();

  const { athleteId, icuKey, geminiKey } = getCreds();
  const aEl = document.getElementById("athleteIdInput");
  const iEl = document.getElementById("icuKeyInput");
  const gEl = document.getElementById("geminiKeyInput");
  if (aEl) aEl.value = athleteId;
  if (iEl) iEl.value = icuKey;
  if (gEl) gEl.value = geminiKey;

  hydrateCachedData();
  armAutoWelcomeSpeech();

  if (icuKey) {
    syncAll(false);
  } else {
    setStatus("Tap Keys to start");
  }
}

document.addEventListener("DOMContentLoaded", initApp);
