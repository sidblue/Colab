if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("sw.js").catch(() => {});
}

// ============================================================
// CONFIG & STATE
// ============================================================
const DEFAULT_FTP = 280;
const DEFAULT_MAX_HR = 185;
const TARGET_WEIGHT = 78.0;
const TARGET_4M_WKG = 5.0;

let cachedWellness = [];
let cachedRides = [];
let cachedUpcoming = [];
let powerCurve = null;
let chartMode = "load";
let activeCoachTab = "brief";
let selectedClimbRideId = null;
let lastClimbContext = null;
let coachChatHistory = [];
let anaWelcomeDismissed = false;

// ============================================================
// STORAGE & INITIALIZATION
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
  if (!box) return;
  box.textContent = msg || "";
}

function toggleSettings(forceOpen) {
  const panel = document.getElementById("settingsPanel");
  if (!panel) return;
  if (typeof forceOpen === "boolean") {
    panel.classList.toggle("open", forceOpen);
  } else {
    panel.classList.toggle("open");
  }
}

function saveKeys() {
  const athleteId = document.getElementById("athleteIdInput")?.value.trim() || "i304327";
  const icuKey = document.getElementById("icuKeyInput")?.value.trim() || "";
  const geminiKey = document.getElementById("geminiKeyInput")?.value.trim() || "";

  localStorage.setItem("icu_athlete_id", athleteId);
  localStorage.setItem("icu_key", icuKey);
  localStorage.setItem("gemini_key", geminiKey);

  toggleSettings(false);
  renderAnaWelcome();
  syncAll(true);
}

// ============================================================
// FULL-SCREEN COACH VIEW LAYOUT
// ============================================================
function applyFullScreenCoachLayout() {
  if (!document.getElementById("anaCoachLayoutOverrides")) {
    const style = document.createElement("style");
    style.id = "anaCoachLayoutOverrides";
    style.textContent = `
      #page3.page-section {
        min-height: calc(100dvh - 114px);
      }
      #page3 > .card {
        min-height: calc(100dvh - 134px);
        display: flex;
        flex-direction: column;
        justify-content: space-between;
        margin-bottom: 0;
      }
      #page3 #briefView {
        flex: 1 1 auto;
        display: flex;
        flex-direction: column;
        justify-content: space-between;
        gap: 12px;
      }
      #page3 #coachChatThread {
        max-height: none !important;
        overflow-y: visible !important;
        flex: 1 1 auto;
      }
      #page3 #climbView {
        flex: 1 1 auto;
      }
    `;
    document.head.appendChild(style);
  }

  const thread = document.getElementById("coachChatThread");
  if (thread) {
    thread.style.maxHeight = "none";
    thread.style.overflowY = "visible";
  }

  const briefView = document.getElementById("briefView");
  if (briefView) {
    const promptRow = briefView.querySelector(":scope > div:last-child");
    if (promptRow && !document.getElementById("briefTopStack")) {
      const topStack = document.createElement("div");
      topStack.id = "briefTopStack";
      topStack.style.display = "flex";
      topStack.style.flexDirection = "column";
      topStack.style.gap = "10px";
      topStack.style.flex = "1 1 auto";

      const coachOutput = document.getElementById("coachOutput");
      if (coachOutput) topStack.appendChild(coachOutput);
      if (thread) topStack.appendChild(thread);

      briefView.insertBefore(topStack, promptRow);
    }
  }
}

// ============================================================
// ANA WELCOME CARD
// ============================================================
function dismissAnaWelcome() {
  anaWelcomeDismissed = true;
  const splash = document.getElementById("anaSplash");
  if (splash) {
    splash.classList.add("hidden");
    splash.style.display = "none";
  }
  renderAnaWelcome();
}

function showAnaWelcome() {
  anaWelcomeDismissed = false;
  const splash = document.getElementById("anaSplash");
  if (splash) {
    splash.style.display = "flex";
    requestAnimationFrame(() => splash.classList.remove("hidden"));
  }
  renderAnaWelcome();
}

function renderAnaWelcome() {
  const host = document.getElementById("anaWelcomeCard");
  if (!host) return;

  if (anaWelcomeDismissed) {
    host.innerHTML = "";
    return;
  }

  const { icuKey, geminiKey } = getCreds();
  const hasKeys = Boolean(icuKey && geminiKey);

  host.innerHTML = `
    <div style="background: radial-gradient(circle at 50% 28%, rgba(56, 189, 248, 0.14), rgba(11, 19, 36, 0.98) 70%); border: 1px solid var(--border); border-radius: 16px; padding: 24px 18px 20px; text-align: center; margin-bottom: 12px;">
      <div style="font-size: 11px; font-weight: 800; letter-spacing: 0.24em; text-transform: uppercase; color: var(--accent); margin-bottom: 18px;">
        COLAB
      </div>

      <div style="position: relative; width: min(78vw, 280px); height: min(78vw, 280px); aspect-ratio: 1 / 1; margin: 0 auto 14px; display: flex; align-items: center; justify-content: center;">
        <div style="position: absolute; inset: 0; border-radius: 50%; border: 2px solid rgba(56, 189, 248, 0.45); box-shadow: 0 0 36px rgba(56, 189, 248, 0.18);"></div>
        <div style="position: absolute; inset: 16px; border-radius: 50%; border: 1px solid rgba(148, 163, 184, 0.22);"></div>
        <img
          src="./ana-avatar.gif?v=2"
          alt="Coach Ana"
          style="width: 82%; height: 82%; border-radius: 50%; object-fit: cover; object-position: center 16%; border: 2px solid var(--accent); background: #0f172a; position: relative; z-index: 1;"
          onerror="if (!this.dataset.pngTried) { this.dataset.pngTried = '1'; this.src = './ana-avatar.png'; } else { this.style.display = 'none'; this.nextElementSibling.style.display = 'flex'; }"
        />
        <div style="display: none; width: 82%; height: 82%; border-radius: 50%; align-items: center; justify-content: center; font-weight: 800; font-size: 24px; color: var(--accent); background: #0f172a; border: 2px solid var(--accent); position: relative; z-index: 1;">
          ANA
        </div>
      </div>

      <div style="font-size: 20px !important; font-weight: 800 !important; letter-spacing: 0.14em !important; text-transform: uppercase; color: #f8fafc !important; margin-bottom: 16px; line-height: 1.05;">
        COACH ANA
      </div>

      <div style="background: #131c2e; border: 1px solid rgba(148, 163, 184, 0.22); border-radius: 14px; padding: 18px 16px; max-width: 420px; margin: 0 auto; text-align: center;">
        <div style="font-size: 17px; font-weight: 800; color: var(--text); margin-bottom: 8px;">
          Welcome back Simon
        </div>
        <div class="sub" style="color: var(--muted); line-height: 1.5; font-size: 13px;">
          I can help you check your recovery and load trends, review rides and climb pacing, plan sessions and fueling, and build workouts for Intervals.icu.
        </div>

        <div style="display: flex; justify-content: center; gap: 10px; flex-wrap: wrap; margin-top: 16px;">
          <button type="button" style="padding: 8px 16px; font-size: 12px; font-weight: 700; border-radius: 8px;" onclick="dismissAnaWelcome(); ${hasKeys ? "syncAll(false);" : "toggleSettings(true);"}">
            Enter App
          </button>
          <button type="button" class="secondary" style="padding: 8px 16px; font-size: 12px; font-weight: 700; border-radius: 8px;" onclick="dismissAnaWelcome(); goToPage(3);">
            Open Coach
          </button>
        </div>
      </div>

      <div style="margin-top: 12px;">
        <button type="button" class="secondary" style="padding: 4px 10px; font-size: 11px; border-radius: 999px; opacity: 0.85;" onclick="dismissAnaWelcome()">
          Hide
        </button>
      </div>
    </div>
  `;
}

// ============================================================
// DATE & FORMATTING HELPERS
// ============================================================
function isoDate(offsetDays = 0) {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return d.toISOString().slice(0, 10);
}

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

function getEffectiveFtp() {
  const est42d = get42dEstimatedFtp();
  if (est42d) return est42d;
  const latestWithFtp = [...cachedWellness].reverse().find(w => w.ftp && w.ftp > 0);
  return latestWithFtp ? Math.round(latestWithFtp.ftp) : DEFAULT_FTP;
}

function getLatestWeight() {
  const latestWithW = [...cachedWellness].reverse().find(w => w.weight && w.weight > 0);
  return latestWithW ? Number(latestWithW.weight) : 83.0;
}

// ============================================================
// 42-DAY POWER CURVES & ESTIMATED FTP (eFTP)
// ============================================================
function extractEstimatedFtpFromCurve(curveObj) {
  if (!curveObj || typeof curveObj !== "object") return null;

  const directKeys = ["eftp", "icu_eftp", "estimated_ftp", "ftp", "mftp"];
  for (const k of directKeys) {
    const val = Number(curveObj[k]);
    if (Number.isFinite(val) && val > 50 && val < 900) {
      return Math.round(val);
    }
  }

  if (curveObj.curve && typeof curveObj.curve === "object") {
    const nested = extractEstimatedFtpFromCurve(curveObj.curve);
    if (nested) return nested;
  }

  const wattsArr = Array.isArray(curveObj.watts) ? curveObj.watts : (Array.isArray(curveObj.values) ? curveObj.values : null);
  const secsArr = Array.isArray(curveObj.secs) ? curveObj.secs : null;
  if (Array.isArray(wattsArr) && wattsArr.length) {
    let p1200 = null;
    if (Array.isArray(secsArr) && secsArr.length === wattsArr.length) {
      const idx1200 = secsArr.findIndex(s => Number(s) >= 1200);
      if (idx1200 >= 0) p1200 = Number(wattsArr[idx1200]);
    } else if (wattsArr.length >= 1200) {
      p1200 = Number(wattsArr[1199]);
    }
    if (Number.isFinite(p1200) && p1200 > 50 && p1200 < 900) {
      return Math.round(p1200 * 0.95);
    }
  }

  return null;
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
        ? (data.find(item => item && (item.days === safeDays || item.period === `${safeDays}d`)) || data[0] || null)
        : data;
      if (curveObj) {
        const parsed = {
          days: safeDays,
          raw: curveObj,
          eftp: extractEstimatedFtpFromCurve(curveObj)
        };
        localStorage.setItem("icu_cache_power_curve_42d", JSON.stringify(parsed));
        return parsed;
      }
    } catch {
      // Try next endpoint variant
    }
  }

  try {
    const cached = JSON.parse(localStorage.getItem("icu_cache_power_curve_42d") || "null");
    if (cached && typeof cached === "object") return cached;
  } catch {
    // Ignore storage error
  }

  return null;
}

function get42dEstimatedFtp() {
  const fromCurve = powerCurve?.eftp ?? extractEstimatedFtpFromCurve(powerCurve?.raw || powerCurve);
  if (Number.isFinite(Number(fromCurve)) && Number(fromCurve) > 50) {
    return Math.round(Number(fromCurve));
  }
  try {
    const cached = JSON.parse(localStorage.getItem("icu_cache_power_curve_42d") || "null");
    const cachedEftp = cached?.eftp ?? extractEstimatedFtpFromCurve(cached?.raw || cached);
    if (Number.isFinite(Number(cachedEftp)) && Number(cachedEftp) > 50) {
      return Math.round(Number(cachedEftp));
    }
  } catch {
    // Ignore
  }
  return null;
}

// ============================================================
// INTERVALS.ICU API FETCHING
// ============================================================
async function icuFetch(path, options = {}) {
  const { athleteId, icuKey } = getCreds();
  if (!icuKey) throw new Error("Missing Intervals.icu API key. Tap Keys to configure.");

  const url = `https://intervals.icu/api/v1/athlete/${encodeURIComponent(athleteId)}${path}`;
  const auth = "Basic " + btoa("API_KEY:" + icuKey);

  const res = await fetch(url, {
    ...options,
    headers: {
      "Authorization": auth,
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

async function syncAll(forceAi = false) {
  const { icuKey } = getCreds();
  if (!icuKey) {
    toggleSettings(true);
    setStatus("Add API keys");
    return;
  }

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
      icuFetch(`/activities?oldest=${isoDate(-14)}&newest=${newest}`),
      icuFetch(`/events?oldest=${newest}&newest=${future}`).catch(() => [])
    ]);

    cachedWellness = Array.isArray(wellness) ? wellness : [];
    cachedRides = (Array.isArray(activities) ? activities : [])
      .filter(a => /Ride|VirtualRide|GravelRide|MountainBikeRide/i.test(a.type || ""))
      .sort((a, b) => String(b.start_date_local || "").localeCompare(String(a.start_date_local || "")));

    cachedUpcoming = (Array.isArray(events) ? events : [])
      .filter(e => e.category === "WORKOUT")
      .sort((a, b) => String(a.start_date_local || "").localeCompare(String(b.start_date_local || "")));

    if (typeof fetchPowerCurves === "function") {
      powerCurve = await fetchPowerCurves(42).catch(() => null);
    }

    localStorage.setItem("icu_cache_wellness", JSON.stringify(cachedWellness));
    localStorage.setItem("icu_cache_rides", JSON.stringify(cachedRides));
    localStorage.setItem("icu_cache_upcoming", JSON.stringify(cachedUpcoming));
    localStorage.setItem("icu_last_sync", new Date().toISOString());

    try {
    const cachedCurve = JSON.parse(localStorage.getItem("icu_cache_power_curve_42d") || "null");
    if (cachedCurve && typeof cachedCurve === "object") {
      powerCurve = cachedCurve;
    }
  } catch {
    // Ignore
  }

  renderAll();
    fetchWeather();

    const nowStr = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    setStatus(`Synced ${nowStr}`);

    if (forceAi) {
      generateDailyBrief(true);
      generatePostRideDebrief(true);
    } else {
      generateDailyBrief(false);
      generatePostRideDebrief(false);
    }
  } catch (err) {
    showError(err.message || "Sync failed");
    setStatus("Sync error");
  } finally {
    if (syncBtn) syncBtn.disabled = false;
  }
}

function hydrateCachedData() {
  try {
    cachedWellness = JSON.parse(localStorage.getItem("icu_cache_wellness") || "[]");
    cachedRides = JSON.parse(localStorage.getItem("icu_cache_rides") || "[]");
    cachedUpcoming = JSON.parse(localStorage.getItem("icu_cache_upcoming") || "[]");
  } catch {
    cachedWellness = [];
    cachedRides = [];
    cachedUpcoming = [];
  }

  const savedBrief = localStorage.getItem("icu_cached_brief");
  if (savedBrief) {
    const out = document.getElementById("coachOutput");
    if (out) out.textContent = savedBrief;
  }

  const savedDebrief = localStorage.getItem("icu_cached_debrief");
  if (savedDebrief) {
    const dOut = document.getElementById("postRideDebriefBody");
    if (dOut) dOut.textContent = savedDebrief;
  }

  renderAll();
}

// ============================================================
// MAIN RENDER PIPELINE
// ============================================================
function renderAll() {
  renderOverviewKpis();
  renderOverviewSnapshots();
  renderYourZonesCard();
  drawTrendChart();
  drawDailyLoadChart();
  renderPlanAndFuel();
  renderWorkoutBuilderState();
  renderUpcomingWorkouts();
  renderRidesTab();
  if (typeof drawPdcChart === "function" && powerCurve) {
    drawPdcChart(powerCurve);
  }
}

function renderOverviewKpis() {
  const latest = cachedWellness[cachedWellness.length - 1] || {};
  const ctl = latest.ctl != null ? Math.round(latest.ctl) : null;
  const atl = latest.atl != null ? Math.round(latest.atl) : null;
  const tsb = (ctl != null && atl != null) ? Math.round(ctl - atl) : null;

  document.getElementById("ctlVal").textContent = ctl ?? "--";
  document.getElementById("atlVal").textContent = atl ?? "--";

  const tsbEl = document.getElementById("tsbVal");
  const tsbTag = document.getElementById("tsbTag");
  if (tsb != null) {
    tsbEl.textContent = (tsb > 0 ? "+" : "") + tsb;
    if (tsb >= 5) {
      tsbEl.style.color = "var(--green)";
      tsbTag.textContent = "Fresh";
    } else if (tsb >= -15) {
      tsbEl.style.color = "var(--accent)";
      tsbTag.textContent = "Optimal";
    } else if (tsb >= -25) {
      tsbEl.style.color = "var(--amber)";
      tsbTag.textContent = "Building";
    } else {
      tsbEl.style.color = "var(--red)";
      tsbTag.textContent = "Fatigued";
    }
  } else {
    tsbEl.textContent = "--";
    tsbTag.textContent = "--";
  }

  const sleepSeries = cachedWellness.map(w => w.sleepSecs ? w.sleepSecs / 3600 : null);
  const hrvSeries = cachedWellness.map(w => w.hrv ?? null);
  const rhrSeries = cachedWellness.map(w => w.restingHR ?? null);
  const weightSeries = cachedWellness.map(w => w.weight ?? null);

  const lastSleep = [...cachedWellness].reverse().find(w => w.sleepSecs > 0);
  document.getElementById("sleepVal").textContent = lastSleep ? fmtSleep(lastSleep.sleepSecs) : "--";
  document.getElementById("sleepTag").textContent = lastSleep?.sleepScore ? `Score ${lastSleep.sleepScore}` : "last night";

  const lastHrv = [...cachedWellness].reverse().find(w => w.hrv > 0);
  document.getElementById("hrvVal").textContent = lastHrv ? Math.round(lastHrv.hrv) : "--";

  const lastRhr = [...cachedWellness].reverse().find(w => w.restingHR > 0);
  document.getElementById("rhrVal").textContent = lastRhr ? Math.round(lastRhr.restingHR) : "--";

  const lastW = [...cachedWellness].reverse().find(w => w.weight > 0);
  document.getElementById("weightVal").textContent = lastW ? Number(lastW.weight).toFixed(1) : "--";
  document.getElementById("weightTag").textContent = lastW ? `Target ${TARGET_WEIGHT} kg` : "kg";

  drawSparkline("spSleep", sleepSeries, "#60a5fa");
  drawSparkline("spHrv", hrvSeries, "#22c55e");
  drawSparkline("spRhr", rhrSeries, "#f472b6");
  drawSparkline("spWeight", weightSeries, "#f59e0b");
}

function drawSparkline(canvasId, values, color) {
  const canvas = document.getElementById(canvasId);
  if (!canvas) return;
  const pts = values.map((v, i) => ({ v, i })).filter(p => p.v != null && !isNaN(p.v));
  const dpr = window.devicePixelRatio || 1;
  const rect = canvas.getBoundingClientRect();
  const w = Math.max(80, rect.width || 140);
  const h = Math.max(24, rect.height || 28);
  canvas.width = w * dpr;
  canvas.height = h * dpr;
  const ctx = canvas.getContext("2d");
  ctx.scale(dpr, dpr);
  ctx.clearRect(0, 0, w, h);

  if (pts.length < 2) return;
  const min = Math.min(...pts.map(p => p.v));
  const max = Math.max(...pts.map(p => p.v));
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
  const wkg = (ftp / wt).toFixed(2);
  const target4mW = Math.round(wt * TARGET_4M_WKG);
  const lastRide = cachedRides[0];

  host.innerHTML = `
    <div class="card">
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
        <div class="kpi-label">Mallorca Climbing Benchmark</div>
        <span class="sub" style="color:var(--accent); font-weight:700;">${wkg} W/kg FTP</span>
      </div>
      <div style="display:grid; grid-template-columns:repeat(3,1fr); gap:8px; text-align:center;">
        <div style="background:#0f172a; border:1px solid var(--border); border-radius:8px; padding:8px;">
          <div class="sub">${get42dEstimatedFtp() ? "42d eFTP" : "Current FTP"}</div>
          <div style="font-size:15px; font-weight:800;">${ftp} W</div>
        </div>
        <div style="background:#0f172a; border:1px solid var(--border); border-radius:8px; padding:8px;">
          <div class="sub">4m Target (${TARGET_4M_WKG})</div>
          <div style="font-size:15px; font-weight:800; color:var(--green);">${target4mW} W</div>
        </div>
        <div style="background:#0f172a; border:1px solid var(--border); border-radius:8px; padding:8px;">
          <div class="sub">Weight Gap</div>
          <div style="font-size:15px; font-weight:800; color:var(--amber);">${(wt - TARGET_WEIGHT).toFixed(1)} kg</div>
        </div>
      </div>
    </div>

    ${lastRide ? `
      <div class="card" style="cursor:pointer;" onclick="goToPage(5)">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:4px;">
          <div class="kpi-label">Latest Ride</div>
          <span class="sub">${escapeHtml((lastRide.start_date_local || "").slice(0, 10))}</span>
        </div>
        <div style="font-size:15px; font-weight:800; margin-bottom:4px;">${escapeHtml(lastRide.name || "Ride")}</div>
        <div class="sub" style="color:var(--text);">
          ${fmtDur(lastRide.moving_time)} • ${Math.round((lastRide.distance || 0) / 1000)} km •
          ${Math.round(lastRide.total_elevation_gain || 0)} m •
          NP ${Math.round(lastRide.icu_weighted_avg_watts || lastRide.average_watts || 0)}W •
          Load ${Math.round(lastRide.icu_training_load || 0)}
        </div>
      </div>
    ` : ""}
  `;
}

// ============================================================
// WEATHER (BRISTOL UK)
// ============================================================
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

    const daysHtml = (daily.time || []).map((d, i) => `
      <div style="background:#0f172a; border:1px solid var(--border); border-radius:8px; padding:7px; text-align:center;">
        <div class="sub">${d.slice(5)}</div>
        <div style="font-size:14px; font-weight:800;">${Math.round(daily.temperature_2m_max?.[i] ?? 0)}°C</div>
        <div class="sub">Rain ${daily.precipitation_probability_max?.[i] ?? 0}% • ${Math.round(daily.wind_speed_10m_max?.[i] ?? 0)} km/h</div>
      </div>
    `).join("");

    host.innerHTML = `
      <div class="card">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
          <div class="kpi-label">Bristol Ride Weather</div>
          <span class="sub" style="color:var(--text); font-weight:600;">Now ${Math.round(cur.temperature_2m ?? 0)}°C • Wind ${Math.round(cur.wind_speed_10m ?? 0)} km/h</span>
        </div>
        <div style="display:grid; grid-template-columns:repeat(3,1fr); gap:8px;">
          ${daysHtml}
        </div>
      </div>
    `;
  } catch {
    // Non-critical
  }
}

// ============================================================
// TRENDS CHARTS (14-DAY TELEMETRY & DAILY LOAD)
// ============================================================
function setChartMode(mode) {
  chartMode = mode;
  ["Load", "Sleep", "Hrv", "Rhr", "Weight"].forEach(m => {
    const btn = document.getElementById("tab" + m);
    if (btn) btn.classList.toggle("active", m.toLowerCase() === mode);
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
      { label: "CTL", color: "#38bdf8", data: cachedWellness.map(d => d.ctl ?? null) },
      { label: "ATL", color: "#a78bfa", data: cachedWellness.map(d => d.atl ?? null) }
    ];
  } else if (chartMode === "sleep") {
    seriesList = [
      { label: "Sleep (h)", color: "#60a5fa", data: cachedWellness.map(d => d.sleepSecs ? +(d.sleepSecs / 3600).toFixed(2) : null) }
    ];
  } else if (chartMode === "hrv") {
    seriesList = [
      { label: "HRV (ms)", color: "#22c55e", data: cachedWellness.map(d => d.hrv ?? null) }
    ];
  } else if (chartMode === "rhr") {
    seriesList = [
      { label: "RHR (bpm)", color: "#f472b6", data: cachedWellness.map(d => d.restingHR ?? null) }
    ];
  } else if (chartMode === "weight") {
    seriesList = [
      { label: "Weight (kg)", color: "#f59e0b", data: cachedWellness.map(d => d.weight ?? null) }
    ];
  }

  const allVals = seriesList.flatMap(s => s.data.filter(v => v != null && !isNaN(v)));
  if (!allVals.length) {
    ctx.fillStyle = "#94a3b8";
    ctx.font = "13px sans-serif";
    ctx.fillText("No data available for this metric.", 14, 40);
    if (legend) legend.innerHTML = "";
    if (readout) readout.textContent = "";
    return;
  }

  const minVal = Math.min(...allVals);
  const maxVal = Math.max(...allVals);
  const padVal = (maxVal - minVal) * 0.12 || 2;
  const yMin = minVal - padVal;
  const yMax = maxVal + padVal;

  const padL = 36, padR = 12, padT = 14, padB = 24;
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
    ctx.fillText(val.toFixed(chartMode === "weight" || chartMode === "sleep" ? 1 : 0), 4, y + 4);
  }

  const n = cachedWellness.length;
  seriesList.forEach(s => {
    ctx.strokeStyle = s.color;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    let started = false;
    s.data.forEach((v, idx) => {
      if (v == null || isNaN(v)) return;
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

    s.data.forEach((v, idx) => {
      if (v == null || isNaN(v)) return;
      const x = padL + (idx / Math.max(1, n - 1)) * plotW;
      const y = padT + plotH - ((v - yMin) / (yMax - yMin)) * plotH;
      ctx.fillStyle = s.color;
      ctx.beginPath();
      ctx.arc(x, y, 3, 0, Math.PI * 2);
      ctx.fill();
    });
  });

  ctx.fillStyle = "#94a3b8";
  ctx.font = "10px sans-serif";
  [0, Math.floor((n - 1) / 2), n - 1].forEach(idx => {
    if (!cachedWellness[idx]) return;
    const x = padL + (idx / Math.max(1, n - 1)) * plotW;
    ctx.fillText((cachedWellness[idx].id || "").slice(5), Math.max(padL, x - 14), h - 6);
  });

  if (legend) {
    legend.innerHTML = seriesList.map(s => `<span><i class="dot" style="background:${s.color};"></i>${s.label}</span>`).join("");
  }
  if (readout) {
    const latestSummary = seriesList.map(s => {
      const last = [...s.data].reverse().find(v => v != null);
      return last != null ? `${s.label.split(" ")[0]}: ${last}` : null;
    }).filter(Boolean).join(" • ");
    readout.textContent = latestSummary;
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
      .filter(r => (r.start_date_local || "").startsWith(dStr))
      .reduce((sum, r) => sum + (Number(r.icu_training_load) || 0), 0);
    days.push({ date: dStr, load: Math.round(load) });
  }

  const total14 = days.reduce((s, d) => s + d.load, 0);
  if (readout) readout.textContent = `14d Total: ${total14} TSS`;

  const maxLoad = Math.max(120, ...days.map(d => d.load));
  const padL = 32, padR = 10, padT = 12, padB = 22;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;
  const barW = (plotW / days.length) * 0.68;

  ctx.strokeStyle = "#334155";
  ctx.fillStyle = "#94a3b8";
  ctx.font = "10px sans-serif";
  [0, 0.5, 1].forEach(frac => {
    const y = padT + plotH * (1 - frac);
    ctx.beginPath();
    ctx.moveTo(padL, y);
    ctx.lineTo(w - padR, y);
    ctx.stroke();
    ctx.fillText(Math.round(maxLoad * frac), 4, y + 3);
  });

  days.forEach((d, i) => {
    const x = padL + (i + 0.5) * (plotW / days.length) - barW / 2;
    const barH = (d.load / maxLoad) * plotH;
    const y = padT + plotH - barH;
    ctx.fillStyle = d.load >= 120 ? "#f472b6" : d.load >= 75 ? "#f59e0b" : "#38bdf8";
    ctx.fillRect(x, y, barW, Math.max(2, barH));

    if (i % 3 === 0 || i === days.length - 1) {
      ctx.fillStyle = "#94a3b8";
      ctx.fillText(d.date.slice(5), x - 4, h - 6);
    }
  });
}

// ============================================================
// PLAN & FUEL (MALLORCA & NUTRITION)
// ============================================================
function renderPlanAndFuel() {
  const mCard = document.getElementById("mallorcaPlanCard");
  const nCard = document.getElementById("nutritionPlanCard");
  const wt = getLatestWeight();

  if (mCard) {
    const routes = [
      {
        title: "Day 1 • Coll de Femenia &amp; Lluc",
        meta: "78 km • 1,450 m • Steady Z2/Z3 tempo pacing",
        gpx: "https://connect.garmin.com/",
        strava: "https://www.strava.com/maps",
        komoot: "https://www.komoot.com/plan"
      },
      {
        title: "Day 2 • Sa Calobra (Coll dels Reis)",
        meta: "105 km • 2,350 m • 9.4 km @ 7.1% — hold Sweet Spot, save match for final 3 km",
        gpx: "https://connect.garmin.com/",
        strava: "https://www.strava.com/maps",
        komoot: "https://www.komoot.com/plan"
      },
      {
        title: "Day 3 • Cap de Formentor",
        meta: "64 km • 1,100 m • Punchy 4-min VO2 rollers &amp; coastal recovery",
        gpx: "https://connect.garmin.com/",
        strava: "https://www.strava.com/maps",
        komoot: "https://www.komoot.com/plan"
      },
      {
        title: "Day 4 • Puig Major via Sóller",
        meta: "118 km • 2,400 m • 14 km sustained climb — 65–80 g carbs/hr",
        gpx: "https://connect.garmin.com/",
        strava: "https://www.strava.com/maps",
        komoot: "https://www.komoot.com/plan"
      },
      {
        title: "Day 5 • Serra d'Artà &amp; Betlem",
        meta: "88 km • 1,280 m • Rolling climbs &amp; endurance finish around the bay",
        gpx: "https://connect.garmin.com/",
        strava: "https://www.strava.com/maps",
        komoot: "https://www.komoot.com/plan"
      }
    ];

    const pillsHtml = routes.map((r, idx) => `
      <div class="climb-pill" style="${idx === routes.length - 1 ? "margin-bottom:0;" : ""}">
        <strong>${r.title}</strong>
        <div class="sub">${r.meta}</div>
        <div style="display:flex; gap:12px; flex-wrap:wrap; margin-top:6px; font-size:12px; font-weight:700;">
          <a href="${r.gpx}" target="_blank" rel="noopener" style="color:var(--accent); text-decoration:none;">GPX</a>
          <a href="${r.strava}" target="_blank" rel="noopener" style="color:var(--amber); text-decoration:none;">Strava</a>
          <a href="${r.komoot}" target="_blank" rel="noopener" style="color:var(--green); text-decoration:none;">Komoot</a>
        </div>
      </div>
    `).join("");

    mCard.innerHTML = `
      <div class="card">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
          <div class="kpi-label">Mallorca Climbing Camp Routes</div>
          <span class="sub" style="color:var(--accent); font-weight:700;">Port d'Alcúdia</span>
        </div>
        ${pillsHtml}
      </div>
    `;
  }

  if (nCard) {
    const restProtein = Math.round(wt * 1.8);
    const rideCarbsHr = "60–80 g/hr";
    const kgToGo = Math.max(0, +(wt - TARGET_WEIGHT).toFixed(1));
    nCard.innerHTML = `
      <div class="card">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
          <div class="kpi-label">78 kg Diet &amp; Ride Fueling Plan</div>
          <span class="sub" style="color:var(--amber); font-weight:700;">${wt.toFixed(1)} → ${TARGET_WEIGHT.toFixed(1)} kg (${kgToGo.toFixed(1)} kg to go)</span>
        </div>
        <div style="display:grid; grid-template-columns:repeat(2,1fr); gap:8px; margin-bottom:8px;">
          <div style="background:#0f172a; border:1px solid var(--border); border-radius:8px; padding:9px;">
            <div class="sub">Daily Protein Target</div>
            <div style="font-size:16px; font-weight:800; color:var(--green);">${restProtein} g/day</div>
            <div class="sub">~1.8 g/kg to hold climbing wattage</div>
          </div>
          <div style="background:#0f172a; border:1px solid var(--border); border-radius:8px; padding:9px;">
            <div class="sub">On-Bike Fueling (&gt;75m)</div>
            <div style="font-size:16px; font-weight:800; color:var(--accent);">${rideCarbsHr}</div>
            <div class="sub">Fuel hard/long rides; modest deficit off-bike</div>
          </div>
        </div>
        <div class="climb-pill" style="margin-bottom:0;">
          <strong>78 kg Cut &amp; Fueling Rules</strong>
          <div class="sub" style="margin-top:4px; line-height:1.45;">
            • Aim for ~0.3–0.5 kg/week so 4-min climbing power isn't sacrificed.<br/>
            • Front-load carbs around key climbs/intervals; keep evening snacks light and protein-led.<br/>
            • Hydrate steadily on rides and match extra carbs to high-TSS climbing days.
          </div>
        </div>
      </div>
    `;
  }
}

// ============================================================
// GEMINI AI COACH & CLIMB PACING
// ============================================================
const GEMINI_MODELS = [
  "gemini-3.8-flash",
  "gemini-3.5-flash-lite",
  "gemini-2.5-flash-lite"
];

async function callGemini(promptText) {
  const { geminiKey } = getCreds();
  if (!geminiKey) throw new Error("Missing Gemini API key. Tap Keys to configure.");

  let lastErr = null;
  for (const model of GEMINI_MODELS) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(geminiKey)}`;
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ parts: [{ text: promptText }] }]
      })
    });

    if (res.ok) {
      const data = await res.json();
      return data?.candidates?.[0]?.content?.parts?.[0]?.text || "No response from Gemini.";
    }

    const errTxt = await res.text().catch(() => "");
    lastErr = new Error(`Gemini (${res.status} on ${model}): ${errTxt.slice(0, 140) || res.statusText}`);
    if (res.status !== 404) {
      throw lastErr;
    }
  }

  throw lastErr || new Error("No supported Gemini model available.");
}

function buildAthleteSnapshot() {
  const latest = cachedWellness[cachedWellness.length - 1] || {};
  const ftp = getEffectiveFtp();
  const wt = getLatestWeight();
  const recentRidesSummary = cachedRides.slice(0, 5).map(r =>
    `${(r.start_date_local || "").slice(0, 10)}: ${r.name} (${fmtDur(r.moving_time)}, ${Math.round((r.distance || 0) / 1000)}km, ${Math.round(r.total_elevation_gain || 0)}m, NP ${Math.round(r.icu_weighted_avg_watts || r.average_watts || 0)}W, Load ${Math.round(r.icu_training_load || 0)})`
  ).join("\n");

  return `Athlete Profile & Telemetry:
- Name/Coach Persona: Ana coaching a 51yo road cyclist (FTP ${ftp}W, current weight ${wt.toFixed(1)}kg, target ${TARGET_WEIGHT}kg, goal: 4-min climbing power & Mallorca climbing trip).
- Today Wellness: CTL ${Math.round(latest.ctl || 0)}, ATL ${Math.round(latest.atl || 0)}, TSB ${Math.round((latest.ctl || 0) - (latest.atl || 0))}, Sleep ${latest.sleepSecs ? fmtSleep(latest.sleepSecs) : "N/A"}, HRV ${latest.hrv || "N/A"}ms, RHR ${latest.restingHR || "N/A"}bpm.
- Manual Feel Check-In: ${selectedFeelScore ? selectedFeelScore + "/10 (" + getFeelLabel(selectedFeelScore) + ")" : "Not set"} • Rest Day Override Today: ${restOverrideToday ? "YES" : "NO"} • Latest Feedback: ${feedbackEntries[0] ? `${feedbackEntries[0].rating}${feedbackEntries[0].note ? " - " + feedbackEntries[0].note : ""}` : "None"}.
- Recent Rides:\n${recentRidesSummary || "None"}`;
}

function getTodayScheduledContext() {
  const todayStr = isoDate(0);
  const todayEvents = (cachedUpcoming || []).filter(e =>
    String(e.start_date_local || "").startsWith(todayStr)
  );
  const isRestScheduled = todayEvents.some(e =>
    /rest|recovery\s*day|off/i.test(`${e.name || ""} ${e.description || ""}`)
  );
  return { todayStr, todayEvents, isRestScheduled };
}

function evaluateReadinessFlags() {
  const latest = cachedWellness[cachedWellness.length - 1] || {};
  const ctl = latest.ctl != null ? Number(latest.ctl) : null;
  const atl = latest.atl != null ? Number(latest.atl) : null;
  const tsb = (ctl != null && atl != null) ? Math.round(ctl - atl) : null;
  const sleepHours = latest.sleepSecs ? +(latest.sleepSecs / 3600).toFixed(1) : null;
  const hrv = latest.hrv != null ? Number(latest.hrv) : null;
  const rhr = latest.restingHR != null ? Number(latest.restingHR) : null;

  const hrvVals = cachedWellness
    .map(w => w.hrv)
    .filter(v => typeof v === "number" && !isNaN(v) && v > 0);
  const avgHrv = hrvVals.length
    ? hrvVals.reduce((a, b) => a + b, 0) / hrvVals.length
    : null;

  const rhrVals = cachedWellness
    .map(w => w.restingHR)
    .filter(v => typeof v === "number" && !isNaN(v) && v > 0);
  const minRhr = rhrVals.length ? Math.min(...rhrVals) : null;

  const reasons = [];
  if (restOverrideToday) reasons.push("athlete rest-day override enabled");
  if (selectedFeelScore != null && selectedFeelScore <= 4) {
    reasons.push(`manual feel ${selectedFeelScore}/10 (low readiness)`);
  }
  if (tsb != null && tsb <= -22) reasons.push(`TSB ${tsb} (deep fatigue)`);
  if (sleepHours != null && sleepHours < 6.5) reasons.push(`sleep ${sleepHours}h (<6.5h)`);
  if (hrv != null && avgHrv != null && hrv < avgHrv * 0.85) {
    reasons.push(`HRV ${Math.round(hrv)}ms vs ~${Math.round(avgHrv)}ms baseline`);
  }
  if (rhr != null && minRhr != null && rhr >= minRhr + 6) {
    reasons.push(`RHR ${Math.round(rhr)}bpm (+${Math.round(rhr - minRhr)}bpm above 14d low)`);
  }

  return {
    tsb,
    sleepHours,
    hrv,
    avgHrv,
    rhr,
    minRhr,
    fatigueFlag: restOverrideToday || (selectedFeelScore != null && selectedFeelScore <= 4) || reasons.length >= 2 || (tsb != null && tsb <= -28),
    reasons
  };
}

async function generateDailyBrief(force = false) {
  const out = document.getElementById("coachOutput");
  const { geminiKey } = getCreds();
  if (!out || !geminiKey) return;

  const { todayStr, todayEvents, isRestScheduled } = getTodayScheduledContext();
  const readiness = evaluateReadinessFlags();
  const todayKey = "icu_brief_date";
  const cacheSigKey = "icu_brief_sig";
  const currentSig = `${todayStr}|rest=${isRestScheduled}|ovr=${restOverrideToday}|feel=${selectedFeelScore ?? ""}|flag=${readiness.fatigueFlag}|ev=${todayEvents.map(e => e.name).join(",")}|tsb=${readiness.tsb ?? ""}|hrv=${readiness.hrv ?? ""}|slp=${readiness.sleepHours ?? ""}`;

  if (
    !force &&
    localStorage.getItem(todayKey) === todayStr &&
    localStorage.getItem(cacheSigKey) === currentSig &&
    localStorage.getItem("icu_cached_brief")
  ) {
    out.textContent = localStorage.getItem("icu_cached_brief");
    return;
  }

  out.textContent = "Ana is checking your schedule, recovery flags, and training load...";
  try {
    const eventSummary = todayEvents.length
      ? todayEvents.map(e => `${e.name || "Event"} (${e.type || "WORKOUT"})`).join(", ")
      : "None explicitly listed on calendar";

    const guardInstruction = isRestScheduled || readiness.fatigueFlag
      ? `SCHEDULE & RECOVERY GUARDRAIL:
- Today's scheduled calendar items: ${eventSummary} (Rest/recovery scheduled: ${isRestScheduled ? "YES" : "NO"}).
- Fatigue/recovery flags detected: ${readiness.fatigueFlag ? "YES (" + readiness.reasons.join("; ") + ")" : "NO"}.
- Because a rest day is scheduled or recovery flags are elevated, DO NOT prescribe 4-minute climbing repeats or high-intensity intervals today. Prioritize recovery/rest or very easy spin if appropriate, and clearly explain why.`
      : `SCHEDULE & RECOVERY CHECK:
- Today's scheduled calendar items: ${eventSummary}.
- Fatigue/recovery flags detected: NO (${readiness.reasons.join("; ") || "readiness looks clear"}).
- You may recommend quality climbing work if appropriate alongside today's schedule.`;

    const prompt = `${buildAthleteSnapshot()}

${guardInstruction}

Write a concise, practical daily coaching brief (max 140 words) as Ana: check today's scheduled event and readiness/fatigue flags first, recommend today's training focus consistently, and give one actionable climbing/fueling tip.`;
    const reply = await callGemini(prompt);
    out.textContent = reply;
    localStorage.setItem("icu_cached_brief", reply);
    localStorage.setItem(todayKey, todayStr);
    localStorage.setItem(cacheSigKey, currentSig);
  } catch (err) {
    out.textContent = `Could not generate brief: ${err.message}`;
  }
}

async function runGemini() {
  const input = document.getElementById("customQuestion");
  const btn = document.getElementById("askCoachBtn");
  const q = input?.value.trim();
  if (!q) return;

  const isSkipOrEasyHome = /skip|skipping|not doing|don't want|do not want|ride home|riding home|easy ride|recovery spin|spin home/i.test(q);
  if (isSkipOrEasyHome) {
    restOverrideToday = true;
    localStorage.setItem("icu_rest_override_date", isoDate(0));
    localStorage.setItem("icu_rest_override_val", "1");
    renderFeedbackWidget();
  }

  coachChatHistory.push({ role: "You", text: q });
  renderCoachChat();
  input.value = "";
  if (btn) btn.disabled = true;

  try {
    const modeNote = isSkipOrEasyHome
      ? "\nIMPORTANT ATHLETE PREFERENCE: The athlete is skipping today's structured workout and just wants an easy ride / spin home. Do NOT prescribe intervals, VO2 repeats, Sweet Spot efforts, or a structured workout today—keep guidance focused on an easy ride home, recovery, and light fueling."
      : "";
    const prompt = `${buildAthleteSnapshot()}${modeNote}\n\nAthlete question: ${q}\n\nRespond directly as Ana, an insightful road cycling coach. Keep it focused and actionable.`;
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
  thread.style.flexDirection = "column";
  thread.style.maxHeight = "none";
  thread.style.overflowY = "visible";
  if (clearBtn) clearBtn.style.display = "inline-block";

  thread.innerHTML = coachChatHistory.map((m, idx) => `
    <div style="background:#0f172a; border:1px solid ${m.role === "Ana" ? "var(--accent)" : "var(--border)"}; border-radius:9px; padding:10px 12px; font-size:14px;">
      <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:4px;">
        <div class="kpi-label" style="color:${m.role === "Ana" ? "var(--accent)" : "var(--muted)"};">${escapeHtml(m.role)}</div>
        ${m.role === "Ana" ? `<button type="button" class="secondary" style="padding:3px 8px; font-size:11px; border-radius:6px;" onclick="speakChatReply(${idx})">Listen</button>` : ""}
      </div>
      <div style="white-space:pre-wrap; line-height:1.5;">${escapeHtml(m.text)}</div>
    </div>
  `).join("");
  window.scrollTo({ top: document.body.scrollHeight, behavior: "smooth" });
}

function clearCoachChat() {
  coachChatHistory = [];
  renderCoachChat();
}

function switchCoachTab(tab) {
  activeCoachTab = tab;
  document.getElementById("coachTabBrief")?.classList.toggle("active", tab === "brief");
  document.getElementById("coachTabClimb")?.classList.toggle("active", tab === "climb");
  const bView = document.getElementById("briefView");
  const cView = document.getElementById("climbView");
  if (bView) bView.style.display = tab === "brief" ? "flex" : "none";
  if (cView) cView.style.display = tab === "climb" ? "block" : "none";
  if (tab === "climb") syncClimbSimDefaults();
}

function refreshActiveCoach() {
  if (activeCoachTab === "brief") {
    generateDailyBrief(true);
  } else if (selectedClimbRideId) {
    analyzeRideClimb(selectedClimbRideId, true);
  }
}

// ============================================================
// WORKOUTS BUILDER & PUSH TO INTERVALS.ICU
// ============================================================
function renderWorkoutBuilderState() {
  const ftp = getEffectiveFtp();
  const badge = document.getElementById("workoutFtpBadge");
  if (badge) badge.textContent = `FTP ${ftp}W`;

  const dateInput = document.getElementById("workoutDate");
  if (dateInput && !dateInput.value) {
    dateInput.value = isoDate(1);
  }

  const latest = cachedWellness[cachedWellness.length - 1] || {};
  const tsb = (latest.ctl != null && latest.atl != null) ? Math.round(latest.ctl - latest.atl) : 0;
  const body = document.getElementById("workoutReadinessBody");
  if (body) {
    body.innerHTML = `
      <div class="sub" style="color:var(--text);">
        Z2 Endurance: <strong>${Math.round(ftp * 0.62)}–${Math.round(ftp * 0.75)}W</strong> •
        Sweet Spot: <strong>${Math.round(ftp * 0.88)}–${Math.round(ftp * 0.94)}W</strong> •
        4m VO2: <strong>${Math.round(ftp * 1.12)}–${Math.round(ftp * 1.20)}W</strong>
      </div>
      <div class="sub" style="margin-top:4px;">Current Form (TSB): <strong>${tsb > 0 ? "+" + tsb : tsb}</strong></div>
    `;
  }
}

function applyWorkoutPreset(goalText) {
  const goalInput = document.getElementById("workoutGoal");
  if (goalInput) goalInput.value = goalText;
}

async function generateWorkout() {
  const ftp = getEffectiveFtp();
  const goal = document.getElementById("workoutGoal")?.value.trim() || "4-minute VO2 max climbing repeats";
  const durVal = document.getElementById("workoutDuration")?.value || "auto";
  const mins = durVal === "auto" ? 60 : Number(durVal);

  const editor = document.getElementById("workoutEditor");
  const nameEl = document.getElementById("workoutName");
  const stepsEl = document.getElementById("workoutSteps");
  if (!editor || !nameEl || !stepsEl) return;

  editor.style.display = "block";
  nameEl.value = `Ana: ${goal.slice(0, 36)}`;
  stepsEl.value = "Generating Intervals.icu structured workout...";

  const { geminiKey } = getCreds();
  if (!geminiKey) {
    stepsEl.value = `Warmup\n- 12m ramp 50%-70% ${ftp}w\n\nMain Set 4x\n- 4m 115% ${ftp}w\n- 4m 55% ${ftp}w\n\nCooldown\n- 10m 50% ${ftp}w`;
    return;
  }

  try {
    const prompt = `Create an Intervals.icu text workout for a cyclist with FTP ${ftp}W.
Goal: ${goal}
Target total duration: ~${mins} minutes.
Output ONLY valid Intervals.icu workout builder lines using % or W (e.g. "- 10m 60%" or "- 4m 115%") grouped under Warmup, Main Set, Cooldown. No markdown code fences or extra commentary.`;
    const steps = await callGemini(prompt);
    stepsEl.value = steps.replace(/```[a-z]*\n?/gi, "").trim();
  } catch (err) {
    stepsEl.value = `Warmup\n- 12m ramp 50%-70%\n\nMain Set 4x\n- 4m 115%\n- 4m 55%\n\nCooldown\n- 10m 50%`;
  }
}

async function pushWorkoutToIcu() {
  const dateStr = document.getElementById("workoutDate")?.value || isoDate(1);
  const name = document.getElementById("workoutName")?.value.trim() || "Ana Adaptive Session";
  const type = document.getElementById("workoutType")?.value || "Ride";
  const description = document.getElementById("workoutSteps")?.value.trim();
  const statusEl = document.getElementById("pushStatus");

  if (!description) return;
  if (statusEl) {
    statusEl.style.display = "block";
    statusEl.style.color = "var(--accent)";
    statusEl.textContent = "Uploading to Intervals.icu...";
  }

  try {
    await icuFetch("/events", {
      method: "POST",
      body: JSON.stringify({
        category: "WORKOUT",
        start_date_local: `${dateStr}T09:00:00`,
        name,
        type,
        description
      })
    });
    if (statusEl) {
      statusEl.style.color = "var(--green)";
      statusEl.textContent = `Scheduled "${name}" on ${dateStr}.`;
    }
    syncAll(false);
  } catch (err) {
    if (statusEl) {
      statusEl.style.color = "var(--red)";
      statusEl.textContent = err.message;
    }
  }
}

function renderUpcomingWorkouts() {
  const list = document.getElementById("upcomingWorkoutsList");
  const badge = document.getElementById("upcomingCountBadge");
  if (!list) return;

  if (badge) badge.textContent = `${cachedUpcoming.length} planned`;
  if (!cachedUpcoming.length) {
    list.textContent = "No upcoming workouts scheduled on Intervals.icu.";
    return;
  }

  list.innerHTML = cachedUpcoming.map(w => `
    <div class="ride-row" style="cursor:default;">
      <div>
        <div style="font-weight:700; color:var(--text);">${escapeHtml(w.name || "Workout")}</div>
        <div class="sub">${escapeHtml((w.start_date_local || "").slice(0, 10))} • ${escapeHtml(w.type || "Ride")}</div>
      </div>
      <div class="sub" style="color:var(--accent); font-weight:700;">${w.icu_training_load ? Math.round(w.icu_training_load) + " TSS" : ""}</div>
    </div>
  `).join("");
}

// ============================================================
// RIDES, POST-RIDE DEBRIEF & CLIMB STREAM INSPECTION
// ============================================================
function renderRidesTab() {
  const cutoff = isoDate(-7);
  const recent7 = cachedRides.filter(r => (r.start_date_local || "").slice(0, 10) >= cutoff);

  const badge = document.getElementById("ridesSummaryBadge");
  if (badge) badge.textContent = `${recent7.length} rides`;

  const totalSecs = recent7.reduce((s, r) => s + (r.moving_time || 0), 0);
  const totalDist = recent7.reduce((s, r) => s + (r.distance || 0), 0) / 1000;
  const totalElev = recent7.reduce((s, r) => s + (r.total_elevation_gain || 0), 0);

  const grid = document.getElementById("ridesSummaryGrid");
  if (grid) {
    grid.innerHTML = `
      <div style="background:#0f172a; border:1px solid var(--border); border-radius:8px; padding:8px;">
        <div class="sub">Time</div>
        <div style="font-size:15px; font-weight:800;">${fmtDur(totalSecs)}</div>
      </div>
      <div style="background:#0f172a; border:1px solid var(--border); border-radius:8px; padding:8px;">
        <div class="sub">Distance</div>
        <div style="font-size:15px; font-weight:800;">${Math.round(totalDist)} km</div>
      </div>
      <div style="background:#0f172a; border:1px solid var(--border); border-radius:8px; padding:8px;">
        <div class="sub">Elevation</div>
        <div style="font-size:15px; font-weight:800;">${Math.round(totalElev)} m</div>
      </div>
    `;
  }

  const latest = cachedRides[0];
  const meta = document.getElementById("postRideMeta");
  if (meta) {
    meta.textContent = latest
      ? `${latest.name} (${(latest.start_date_local || "").slice(0, 10)}) • ${fmtDur(latest.moving_time)} • NP ${Math.round(latest.icu_weighted_avg_watts || latest.average_watts || 0)}W`
      : "No recent ride found.";
  }

  if (latest) {
    renderLastRidePowerZones(latest, false);
  }

  const list = document.getElementById("ridesList");
  if (!list) return;

  if (!cachedRides.length) {
    list.textContent = "No rides recorded in the last 14 days.";
    return;
  }

  list.innerHTML = cachedRides.slice(0, 10).map(r => {
    const stravaId = r.strava_id || (r.external_id && /^\d+$/.test(String(r.external_id)) ? r.external_id : null);
    return `
      <div class="ride-row" onclick="analyzeRideClimb('${escapeHtml(r.id)}')">
        <div>
          <div style="font-weight:700; color:var(--text);">${escapeHtml(r.name || "Ride")}</div>
          <div class="sub">
            ${escapeHtml((r.start_date_local || "").slice(0, 10))} • ${fmtDur(r.moving_time)} •
            ${Math.round((r.distance || 0) / 1000)} km • ${Math.round(r.total_elevation_gain || 0)} m
          </div>
          ${stravaId ? `<a href="https://www.strava.com/activities/${stravaId}" target="_blank" rel="noopener" onclick="event.stopPropagation()" class="sub" style="color:var(--amber);">View on Strava</a>` : ""}
        </div>
        <div style="text-align:right;">
          <div style="font-weight:800; color:var(--accent);">${Math.round(r.icu_weighted_avg_watts || r.average_watts || 0)}W</div>
          <div class="sub">Load ${Math.round(r.icu_training_load || 0)}</div>
        </div>
      </div>
    `;
  }).join("");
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
  const vals = zoneSecs.slice(0, 7).map(z => (typeof z === "object" ? (z.secs || 0) : Number(z || 0)));
  const total = vals.reduce((a, b) => a + b, 0) || 1;

  if (summary) {
    summary.textContent = vals.slice(0, 5).map((v, i) => `${labels[i]} ${Math.round((v / total) * 100)}%`).join(" • ");
  }

  const dpr = window.devicePixelRatio || 1;
  const rect = canvas.getBoundingClientRect();
  const w = Math.max(260, rect.width || 340);
  const h = 150;
  canvas.width = w * dpr;
  canvas.height = h * dpr;
  const ctx = canvas.getContext("2d");
  ctx.scale(dpr, dpr);
  ctx.clearRect(0, 0, w, h);

  const maxV = Math.max(...vals, 60);
  const barW = (w - 28) / vals.length * 0.65;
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

async function generatePostRideDebrief(force = false) {
  const body = document.getElementById("postRideDebriefBody");
  const { geminiKey } = getCreds();
  const latest = cachedRides[0];
  if (!body || !latest || !geminiKey) return;

  const cacheId = "icu_debrief_ride_id";
  if (!force && localStorage.getItem(cacheId) === String(latest.id) && localStorage.getItem("icu_cached_debrief")) {
    body.textContent = localStorage.getItem("icu_cached_debrief");
    return;
  }

  body.textContent = "Ana is analyzing your latest ride...";
  try {
    const prompt = `${buildAthleteSnapshot()}\n\nLatest Ride Details:
- Title: ${latest.name}
- Date: ${(latest.start_date_local || "").slice(0, 10)}
- Duration: ${fmtDur(latest.moving_time)}, Distance: ${((latest.distance || 0) / 1000).toFixed(1)} km, Elevation: ${Math.round(latest.total_elevation_gain || 0)} m
- Avg Power: ${Math.round(latest.average_watts || 0)}W, Normalized Power: ${Math.round(latest.icu_weighted_avg_watts || 0)}W, Avg HR: ${Math.round(latest.average_heartrate || 0)} bpm, Training Load: ${Math.round(latest.icu_training_load || 0)}

Give a concise, insightful post-ride debrief as Ana (max 130 words): evaluate pacing/efficiency, load impact, and next recovery step.`;
    const reply = await callGemini(prompt);
    body.textContent = reply;
    localStorage.setItem("icu_cached_debrief", reply);
    localStorage.setItem(cacheId, String(latest.id));
  } catch (err) {
    body.textContent = `Debrief error: ${err.message}`;
  }
}

async function analyzeRideClimb(activityId) {
  selectedClimbRideId = activityId;
  goToPage(3);
  switchCoachTab("climb");

  const ride = cachedRides.find(r => String(r.id) === String(activityId));
  const sumBox = document.getElementById("climbSummaryBox");
  const out = document.getElementById("climbOutput");
  if (sumBox && ride) {
    sumBox.innerHTML = `<div class="climb-pill"><strong>${escapeHtml(ride.name)}</strong><div class="sub">${fmtDur(ride.moving_time)} • ${Math.round(ride.total_elevation_gain || 0)} m climbing • NP ${Math.round(ride.icu_weighted_avg_watts || ride.average_watts || 0)}W</div></div>`;
  }
  if (!out) return;

  out.textContent = "Ana is inspecting climb pacing and elevation profile...";
  try {
    const prompt = `${buildAthleteSnapshot()}\n\nAnalyze climb pacing for this ride: "${ride?.name || activityId}" (${fmtDur(ride?.moving_time)}, ${Math.round((ride?.distance || 0) / 1000)} km, ${Math.round(ride?.total_elevation_gain || 0)} m gain, NP ${Math.round(ride?.icu_weighted_avg_watts || ride?.average_watts || 0)}W, Avg HR ${Math.round(ride?.average_heartrate || 0)} bpm). Give 3 crisp bullet points on pacing discipline, cardiac drift, and how to improve 4-minute climb repeatability.`;
    const reply = await callGemini(prompt);
    out.textContent = reply;
  } catch (err) {
    out.textContent = `Climb analysis error: ${err.message}`;
  }
}

// ============================================================
// YOUR ZONES (POWER ZONES & ACTIVE SESSION BADGES)
// ============================================================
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
  if (isRestScheduled || readiness.fatigueFlag) {
    return new Set(["Z1"]);
  }
  const combinedText = todayEvents.map(e => `${e.name || ""} ${e.description || ""}`).join(" ");
  if (/vo2|4-?min|repeat|interval|climb/i.test(combinedText) || !todayEvents.length) {
    return new Set(["Z1", "Z5"]);
  }
  return new Set(["Z1", "Z2"]);
}

function ensureYourZonesCard() {
  const host = document.getElementById("overviewSnapshotCards");
  if (!host) return null;

  let card = document.getElementById("yourZonesCard");
  if (!card) {
    card = document.createElement("div");
    card.id = "yourZonesCard";
    card.className = "card";
    host.appendChild(card);
  }
  return card;
}

function renderYourZonesCard() {
  const card = ensureYourZonesCard();
  if (!card) return;

  const ftp = getEffectiveFtp();
  const defs = getPowerZoneDefs(ftp);
  const activeZones = getActiveSessionZones();

  const rowsHtml = defs.map((z, idx) => {
    const inSession = activeZones.has(z.key);
    return `
      <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; padding:9px 10px; ${idx < defs.length - 1 ? "border-bottom:1px solid var(--border);" : ""} ${inSession ? "background:rgba(56,189,248,0.08);" : ""}">
        <div style="display:flex; align-items:center; gap:9px; min-width:0;">
          <span style="width:3px; height:20px; border-radius:2px; background:${z.color}; flex-shrink:0;"></span>
          <span style="font-size:13px; font-weight:700; color:var(--text); white-space:nowrap;">${escapeHtml(z.key)} · ${escapeHtml(z.name)}</span>
          ${inSession ? `<span style="font-size:10px; font-weight:800; letter-spacing:0.04em; padding:2px 6px; border-radius:5px; background:rgba(56,189,248,0.18); color:var(--accent); white-space:nowrap;">THIS SESSION</span>` : ""}
        </div>
        <span class="sub" style="color:var(--text); font-weight:600; white-space:nowrap;">${escapeHtml(z.range)}</span>
      </div>
    `;
  }).join("");

  card.innerHTML = `
    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
      <div class="kpi-label">Your Zones · Power · FTP ${ftp} W</div>
      <span class="sub" style="color:var(--accent); font-weight:700;">Live Targets</span>
    </div>
    <div style="background:#0f172a; border:1px solid var(--border); border-radius:10px; overflow:hidden;">
      ${rowsHtml}
    </div>
  `;
}

// ============================================================
// QUICK FEEL (1-10) & FEEDBACK WIDGET
// ============================================================
let selectedFeelScore = Number(localStorage.getItem("icu_manual_feel_10") || 0) || null;
let restOverrideToday = localStorage.getItem("icu_rest_override_date") === isoDate(0) && localStorage.getItem("icu_rest_override_val") === "1";
let selectedFeedbackRating = localStorage.getItem("icu_last_feedback_rating") || "";
let feedbackEntries = [];

try {
  feedbackEntries = JSON.parse(localStorage.getItem("icu_feedback_entries") || "[]");
  if (!Array.isArray(feedbackEntries)) feedbackEntries = [];
} catch {
  feedbackEntries = [];
}

function getFeelLabel(score) {
  if (!score) return "Tap 1–10";
  if (score <= 2) return `${score} — Wiped out / heavy legs`;
  if (score <= 4) return `${score} — Tired / flat`;
  if (score <= 6) return `${score} — Steady / manageable`;
  if (score <= 8) return `${score} — Good / capable`;
  return `${score} — Fresh / ready to rip`;
}

function ensureFeedbackCard() {
  const briefView = document.getElementById("briefView");
  if (!briefView) return null;

  let card = document.getElementById("quickFeedbackCard");
  if (!card) {
    card = document.createElement("div");
    card.id = "quickFeedbackCard";
    card.className = "card";
    card.style.marginTop = "10px";
    card.style.background = "#0f172a";
    card.style.border = "1px solid var(--border)";
    card.style.borderRadius = "12px";
    card.style.padding = "12px";

    const topStack = document.getElementById("briefTopStack");
    if (topStack && topStack.parentNode === briefView) {
      topStack.insertAdjacentElement("afterend", card);
    } else {
      const promptRow = briefView.querySelector(":scope > div:last-child");
      if (promptRow) {
        briefView.insertBefore(card, promptRow);
      } else {
        briefView.appendChild(card);
      }
    }
  }
  return card;
}

function renderFeedbackWidget() {
  const card = ensureFeedbackCard();
  if (!card) return;

  const latest = feedbackEntries[0] || null;
  const ratingOptions = ["Spot on", "Too hard", "Too easy", "Off target"];

  const pillsHtml = Array.from({ length: 10 }, (_, idx) => {
    const n = idx + 1;
    const active = selectedFeelScore === n;
    return `<button type="button" class="secondary" onclick="setFeelScore(${n})" style="padding:6px 0; font-size:12px; font-weight:800; border-radius:8px; ${active ? "background:var(--accent); color:#071324; border-color:var(--accent);" : ""}">${n}</button>`;
  }).join("");

  const ratingsHtml = ratingOptions.map(opt => {
    const active = selectedFeedbackRating === opt;
    return `<button type="button" class="secondary" onclick="selectFeedbackRating('${escapeHtml(opt)}')" style="padding:6px 10px; font-size:12px; font-weight:700; border-radius:8px; ${active ? "background:var(--accent); color:#071324; border-color:var(--accent);" : ""}">${escapeHtml(opt)}</button>`;
  }).join("");

  card.innerHTML = `
    <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:8px;">
      <div class="kpi-label" style="color:var(--accent);">How You Feel &amp; Quick Feedback</div>
      <span id="feelStatusBadge" class="sub" style="color:var(--text); font-weight:700;">${escapeHtml(getFeelLabel(selectedFeelScore))}</span>
    </div>

    <div style="display:grid; grid-template-columns:repeat(10,1fr); gap:5px; margin-bottom:10px;">
      ${pillsHtml}
    </div>

    <label style="display:flex; align-items:center; gap:10px; font-size:12px; color:var(--text); margin-bottom:10px; cursor:pointer; width:100%;">
      <input id="restOverrideCheckbox" type="checkbox" ${restOverrideToday ? "checked" : ""} onchange="toggleRestOverrideToday(this.checked)" style="width:18px; height:18px; flex:0 0 18px; margin:0; accent-color:var(--accent);" />
      <span style="flex:1; min-width:0; line-height:1.35;">Still need a rest day today? (overrides green numbers in brief)</span>
    </label>

    <div class="kpi-label" style="margin-bottom:6px;">Quick Feedback on Guidance</div>
    <div style="display:flex; gap:6px; flex-wrap:wrap; margin-bottom:8px;">
      ${ratingsHtml}
    </div>

    <div style="display:flex; gap:8px; align-items:center;">
      <input id="quickFeedbackNote" type="text" placeholder="Optional note (e.g., legs felt heavy after yesterday)..." style="flex:1; padding:8px 10px; border-radius:8px; border:1px solid var(--border); background:#111827; color:var(--text); font-size:13px;" />
      <button type="button" onclick="saveQuickFeedback()" style="padding:8px 12px; font-size:12px; font-weight:700; border-radius:8px;">Save Feedback</button>
    </div>

    <div id="feedbackSavedMsg" class="sub" style="margin-top:6px; color:var(--green); display:none;"></div>

    <div id="recentFeedbackBox" style="margin-top:10px; padding-top:8px; border-top:1px solid var(--border); font-size:12px; color:var(--muted);">
      ${latest
        ? `<div style="color:var(--text); font-weight:700;">Recent Logged Entry (${escapeHtml(latest.date)})</div>
           <div>Feel: <strong>${latest.feel ? latest.feel + "/10" : "--"}</strong> • Rating: <strong>${escapeHtml(latest.rating || "--")}</strong>${latest.restOverride ? " • <strong>Rest override ON</strong>" : ""}</div>
           ${latest.note ? `<div style="margin-top:2px;">Note: "${escapeHtml(latest.note)}"</div>` : ""}`
        : `No feedback logged yet.`
      }
    </div>
  `;
}

function setFeelScore(score) {
  selectedFeelScore = score;
  localStorage.setItem("icu_manual_feel_10", String(score));
  localStorage.setItem("icu_manual_feel_date", isoDate(0));
  renderFeedbackWidget();
  generateDailyBrief(true);
}

function toggleRestOverrideToday(checked) {
  restOverrideToday = Boolean(checked);
  localStorage.setItem("icu_rest_override_date", isoDate(0));
  localStorage.setItem("icu_rest_override_val", restOverrideToday ? "1" : "0");
  renderFeedbackWidget();
  generateDailyBrief(true);
}

function selectFeedbackRating(rating) {
  selectedFeedbackRating = selectedFeedbackRating === rating ? "" : rating;
  localStorage.setItem("icu_last_feedback_rating", selectedFeedbackRating);
  renderFeedbackWidget();
}

function saveQuickFeedback() {
  const noteInput = document.getElementById("quickFeedbackNote");
  const note = noteInput ? noteInput.value.trim() : "";
  const entry = {
    date: isoDate(0),
    time: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
    feel: selectedFeelScore,
    rating: selectedFeedbackRating || "Logged",
    restOverride: restOverrideToday,
    note
  };

  feedbackEntries = [entry, ...feedbackEntries].slice(0, 20);
  localStorage.setItem("icu_feedback_entries", JSON.stringify(feedbackEntries));
  if (noteInput) noteInput.value = "";

  renderFeedbackWidget();
  const msg = document.getElementById("feedbackSavedMsg");
  if (msg) {
    msg.style.display = "block";
    msg.textContent = `Saved feedback (${entry.rating}${entry.feel ? ", feel " + entry.feel + "/10" : ""}).`;
  }
}



// ============================================================
// PAGE NAVIGATION & WELCOME FALLBACKS
// ============================================================
if (typeof window.currentPageIdx !== "number") {
  window.currentPageIdx = 0;
}

if (typeof window.goToPage !== "function") {
  window.goToPage = function goToPage(idx, instant = false) {
    const clamped = Math.max(0, Math.min(5, Number(idx) || 0));
    const changed = clamped !== window.currentPageIdx;
    window.currentPageIdx = clamped;

    const track = document.getElementById("pagesTrack");
    if (track) {
      if (instant) track.classList.add("dragging");
      track.style.transform = `translate3d(-${clamped * 100}%, 0, 0)`;
      if (instant) {
        track.offsetHeight;
        track.classList.remove("dragging");
      }
    }

    for (let i = 0; i < 6; i++) {
      document.getElementById("page" + i)?.classList.toggle("active", i === clamped);
      document.getElementById("navBtn" + i)?.classList.toggle("active", i === clamped);
    }

    if (changed) {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
    if (clamped === 1) {
      requestAnimationFrame(() => {
        if (typeof drawTrendChart === "function") drawTrendChart();
        if (typeof drawDailyLoadChart === "function") drawDailyLoadChart();
      });
    }
    if (clamped === 5 && Array.isArray(cachedRides) && cachedRides[0] && typeof renderLastRidePowerZones === "function") {
      requestAnimationFrame(() => renderLastRidePowerZones(cachedRides[0], false));
    }
  };
}

if (typeof window.enterCoachApp !== "function") {
  window.enterCoachApp = function enterCoachApp(targetPage = null) {
    dismissAnaWelcome();
    const splash = document.getElementById("anaSplash");
    if (splash) {
      splash.classList.add("hidden");
      setTimeout(() => {
        splash.style.display = "none";
      }, 260);
    }
    if (typeof targetPage === "number" && typeof window.goToPage === "function") {
      window.goToPage(targetPage);
    }
  };
}


// ============================================================
// ANA SPOKEN WELCOME ("Welcome back Simon")
// ============================================================
let anaWelcomeSpokenThisLoad = false;

let anaSpeechActiveTarget = null;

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
  if (coachBtn) {
    coachBtn.textContent = anaSpeechActiveTarget === "coach" ? "Stop" : "Listen";
  }
  const debriefBtn = document.getElementById("speakDebriefBtn");
  if (debriefBtn) {
    debriefBtn.textContent = anaSpeechActiveTarget === "debrief" ? "Stop" : "Listen";
  }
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
    if (opts.cancelFirst !== false) {
      synth.cancel();
    }

    const utter = new SpeechSynthesisUtterance(phrase);
    utter.rate = opts.rate || 1.0;
    utter.pitch = opts.pitch || 1.02;
    utter.volume = opts.volume ?? 1.0;

    const voices = synth.getVoices ? synth.getVoices() : [];
    const preferred =
      voices.find(v => /en-GB/i.test(v.lang) && /female|kate|serena|sonia|libby|google uk english female/i.test(v.name)) ||
      voices.find(v => /en-GB/i.test(v.lang)) ||
      voices.find(v => /^en[-_]/i.test(v.lang)) ||
      null;
    if (preferred) utter.voice = preferred;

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

function toggleSpeakCoach() {
  if (anaSpeechActiveTarget === "coach") {
    stopAnaSpeech();
    return;
  }
  const lastAnaMsg = [...coachChatHistory].reverse().find(m => m.role === "Ana");
  const textToRead =
    activeCoachTab === "climb"
      ? document.getElementById("climbOutput")?.textContent
      : (lastAnaMsg ? lastAnaMsg.text : document.getElementById("coachOutput")?.textContent);
  speakAnaPhrase(textToRead, { target: "coach", rate: 0.99 });
}

function toggleSpeakDebrief() {
  if (anaSpeechActiveTarget === "debrief") {
    stopAnaSpeech();
    return;
  }
  const textToRead = document.getElementById("postRideDebriefBody")?.textContent;
  speakAnaPhrase(textToRead, { target: "debrief", rate: 0.99 });
}

function speakChatReply(idx) {
  const item = coachChatHistory[idx];
  if (!item) return;
  if (anaSpeechActiveTarget === `chat_${idx}`) {
    stopAnaSpeech();
    return;
  }
  speakAnaPhrase(item.text, { target: `chat_${idx}`, rate: 0.99 });
}

function speakAnaWelcomeBack(force = false) {
  if (!force && anaWelcomeSpokenThisLoad) return false;
  const spoken = speakAnaPhrase("Welcome back Simon", { cancelFirst: true, rate: 0.98, pitch: 1.02 });
  if (spoken) {
    anaWelcomeSpokenThisLoad = true;
  }
  return spoken;
}

function armAutoWelcomeSpeech() {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return;

  // Attempt immediately (works if browser/session already permits speech)
  if (!speakAnaWelcomeBack(false)) {
    // Mobile browsers typically require a user gesture before audio/speechSynthesis can play
    const unlockAndSpeak = () => {
      speakAnaWelcomeBack(false);
      document.removeEventListener("pointerdown", unlockAndSpeak, true);
      document.removeEventListener("touchstart", unlockAndSpeak, true);
      document.removeEventListener("keydown", unlockAndSpeak, true);
    };
    document.addEventListener("pointerdown", unlockAndSpeak, true);
    document.addEventListener("touchstart", unlockAndSpeak, true);
    document.addEventListener("keydown", unlockAndSpeak, true);
  }

  if (window.speechSynthesis.onvoiceschanged !== undefined) {
    const prevHandler = window.speechSynthesis.onvoiceschanged;
    window.speechSynthesis.onvoiceschanged = function (ev) {
      if (typeof prevHandler === "function") prevHandler.call(this, ev);
      if (!anaWelcomeSpokenThisLoad) {
        speakAnaWelcomeBack(false);
      }
    };
  }
}


// ============================================================
// SPEECH DIAGNOSTICS & FALLBACK
// ============================================================
let anaSpeechLastError = "";
let anaSpeechVoicesCount = 0;

function getSpeechDiagnostics() {
  const hasSynth = typeof window !== "undefined" && "speechSynthesis" in window;
  const voices = hasSynth && window.speechSynthesis.getVoices ? window.speechSynthesis.getVoices() : [];
  anaSpeechVoicesCount = voices.length;
  const gbVoice = voices.find(v => /en-GB/i.test(v.lang)) || voices.find(v => /^en/i.test(v.lang)) || null;
  return {
    hasSynth,
    voicesCount: voices.length,
    selectedVoice: gbVoice ? `${gbVoice.name} (${gbVoice.lang})` : "none/default",
    paused: hasSynth ? Boolean(window.speechSynthesis.paused) : false,
    speaking: hasSynth ? Boolean(window.speechSynthesis.speaking) : false,
    lastError: anaSpeechLastError
  };
}

function testAnaVoiceNow() {
  anaSpeechLastError = "";
  const diag = getSpeechDiagnostics();
  if (!diag.hasSynth) {
    anaSpeechLastError = "speechSynthesis not supported in this browser/WebView";
    updateSpeechDiagUI("Speech API unavailable in this browser.");
    return;
  }

  try {
    if (window.speechSynthesis.paused && typeof window.speechSynthesis.resume === "function") {
      window.speechSynthesis.resume();
    }
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance("Welcome back Simon");
    utter.rate = 0.98;
    utter.pitch = 1.02;
    utter.volume = 1.0;

    const voices = window.speechSynthesis.getVoices ? window.speechSynthesis.getVoices() : [];
    const preferred =
      voices.find(v => /en-GB/i.test(v.lang) && /female|kate|serena|sonia|libby|google uk english female/i.test(v.name)) ||
      voices.find(v => /en-GB/i.test(v.lang)) ||
      voices.find(v => /^en[-_]/i.test(v.lang)) ||
      null;
    if (preferred) utter.voice = preferred;

    utter.onstart = () => {
      updateSpeechDiagUI(`Speaking via ${preferred ? preferred.name : "system voice"}...`);
    };
    utter.onend = () => {
      updateSpeechDiagUI(`Finished test (${voices.length} voices available).`);
    };
    utter.onerror = (ev) => {
      anaSpeechLastError = ev?.error || "unknown synthesis error";
      updateSpeechDiagUI(`Speech error: ${anaSpeechLastError} (${voices.length} voices).`);
    };

    window.speechSynthesis.speak(utter);
    setTimeout(() => {
      const latest = getSpeechDiagnostics();
      if (!latest.speaking && !anaSpeechLastError) {
        updateSpeechDiagUI(`Queued (${latest.voicesCount} voices, voice: ${latest.selectedVoice}). If silent, check device media volume, mute switch, or TTS engine.`);
      }
    }, 350);
  } catch (err) {
    anaSpeechLastError = err.message || String(err);
    updateSpeechDiagUI(`Exception: ${anaSpeechLastError}`);
  }
}

function updateSpeechDiagUI(msg) {
  let box = document.getElementById("anaSpeechDiagBox");
  if (!box) {
    const coachCard = document.querySelector("#page3 > .card");
    if (coachCard) {
      box = document.createElement("div");
      box.id = "anaSpeechDiagBox";
      box.className = "sub";
      box.style.marginTop = "8px";
      box.style.padding = "8px 10px";
      box.style.borderRadius = "8px";
      box.style.background = "#0f172a";
      box.style.border = "1px solid var(--border)";
      box.style.color = "var(--muted)";
      coachCard.appendChild(box);
    }
  }
  if (box) {
    const d = getSpeechDiagnostics();
    box.innerHTML = `<div style="display:flex; justify-content:space-between; align-items:center; gap:8px;"><span>${escapeHtml(msg)}</span><button type="button" class="secondary" style="padding:4px 8px; font-size:11px;" onclick="testAnaVoiceNow()">Test Voice</button></div><div style="margin-top:3px; font-size:11px;">Voices: ${d.voicesCount} • Selected: ${escapeHtml(d.selectedVoice)} • Paused: ${d.paused}</div>`;
  }
}


// ============================================================
// INTERACTIVE CLIMB PACING & TIME SIMULATOR
// ============================================================
function syncClimbSimDefaults() {
  const wt = getLatestWeight();
  const ftp = getEffectiveFtp();
  const wInput = document.getElementById("simRiderWeightKg");
  const pInput = document.getElementById("simClimbWatts");
  if (wInput && !wInput.dataset.touched) {
    wInput.value = (wt + 8.0).toFixed(1);
  }
  if (pInput && !pInput.dataset.touched) {
    pInput.value = Math.round(ftp * 1.05);
  }
  runClimbSimulation();
}

function runClimbSimulation() {
  const resBox = document.getElementById("climbSimResults");
  if (!resBox) return;

  const distKm = Math.max(0.2, Number(document.getElementById("simClimbDistKm")?.value) || 5.0);
  const gradePct = Math.max(0, Number(document.getElementById("simClimbGradePct")?.value) || 7.5);
  const watts = Math.max(80, Number(document.getElementById("simClimbWatts")?.value) || 300);
  const totalMass = Math.max(45, Number(document.getElementById("simRiderWeightKg")?.value) || 90);

  const distM = distKm * 1000;
  const slope = gradePct / 100;
  const elevGain = Math.round(distM * slope);
  const g = 9.80665;
  const crr = 0.0045;
  const cda = 0.36;
  const rho = 1.225;

  // Solve v (m/s) for P_wheel = v * (m*g*sin(atan(s)) + m*g*crr*cos(atan(s)) + 0.5*rho*cda*v^2)
  const angle = Math.atan(slope);
  const fGrav = totalMass * g * Math.sin(angle);
  const fRoll = totalMass * g * crr * Math.cos(angle);
  const fAeroK = 0.5 * rho * cda;
  const pWheelTarget = watts * 0.975;

  let v = 3.5;
  for (let i = 0; i < 30; i++) {
    const fTotal = fGrav + fRoll + fAeroK * v * v;
    const pNow = v * fTotal;
    const dpDv = fTotal + 2 * fAeroK * v * v;
    if (Math.abs(dpDv) < 1e-6) break;
    v = Math.max(0.5, v - (pNow - pWheelTarget) / dpDv);
  }

  const speedKmh = v * 3.6;
  const timeSecs = distM / v;
  const mins = Math.floor(timeSecs / 60);
  const secs = Math.round(timeSecs % 60);
  const wkg = (watts / Math.max(30, getLatestWeight())).toFixed(2);

  resBox.innerHTML = `
    <div style="background:#111827; border:1px solid var(--border); border-radius:8px; padding:8px;">
      <div class="sub">Climb Time</div>
      <div style="font-size:15px; font-weight:800; color:var(--accent);">${mins}m ${String(secs).padStart(2, "0")}s</div>
    </div>
    <div style="background:#111827; border:1px solid var(--border); border-radius:8px; padding:8px;">
      <div class="sub">Speed / Gain</div>
      <div style="font-size:15px; font-weight:800; color:var(--text);">${speedKmh.toFixed(1)} km/h</div>
      <div class="sub">${elevGain} m</div>
    </div>
    <div style="background:#111827; border:1px solid var(--border); border-radius:8px; padding:8px;">
      <div class="sub">Power / Mass</div>
      <div style="font-size:15px; font-weight:800; color:var(--green);">${wkg} W/kg</div>
      <div class="sub">${watts} W</div>
    </div>
  `;
}

// ============================================================
// BOOTSTRAP
// ============================================================
function initApp() {
  applyFullScreenCoachLayout();
  renderFeedbackWidget();

  const { athleteId, icuKey, geminiKey } = getCreds();
  const aEl = document.getElementById("athleteIdInput");
  const iEl = document.getElementById("icuKeyInput");
  const gEl = document.getElementById("geminiKeyInput");
  if (aEl) aEl.value = athleteId;
  if (iEl) iEl.value = icuKey;
  if (gEl) gEl.value = geminiKey;

  hydrateCachedData();
  renderAnaWelcome();
  armAutoWelcomeSpeech();
  setTimeout(() => {
    const d = getSpeechDiagnostics();
    updateSpeechDiagUI(d.hasSynth ? "Ready to speak (tap Listen or Test Voice)." : "Browser speechSynthesis not available.");
  }, 400);

  if (icuKey) {
    syncAll(false);
  } else {
    setStatus("Tap Keys to start");
  }
}

document.addEventListener("DOMContentLoaded", initApp);
