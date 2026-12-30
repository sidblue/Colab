if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("./sw.js?v=463").then(reg => reg.update()).catch(() => {});
}

// ============================================================
// CONFIG & STATE
// ============================================================
const DEFAULT_FTP = 255;
const MALLORCA_TRIP_DATE = "2027-04-26";
let TARGET_WEIGHT = Number(localStorage.getItem("icu_target_weight_kg")) || 78.0;
let TARGET_4M_WKG = Number(localStorage.getItem("icu_target_4m_wkg")) || 5.0;
const MAX_PAGE_IDX = 5;

let currentPageIdx = 0;
let cachedWellness = [];
let cachedRides = [];
let cachedYtdStats = null;
let cachedUpcoming = [];
let cachedAllUpcomingEvents = [];
let cachedWorkoutLibrary = [];
let recommended7DayPlan = {};
const PLAN_STORE_KEY = "icu_rec_7day_plan_v1";

const PlanStore = {
  getOverrides() {
    const raw = safeJsonParse(localStorage.getItem(PLAN_STORE_KEY), {});
    return (raw && typeof raw === "object" && !Array.isArray(raw)) ? raw : {};
  },
  saveDays(daysArray) {
    if (!Array.isArray(daysArray) || !daysArray.length) return {};
    const ftp = Number(getEffectiveFtp()) || DEFAULT_FTP;
    const current = this.getOverrides();
    daysArray.forEach(item => {
      if (!item || !item.date) return;
      const dateStr = String(item.date).slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return;
      const isRest = Boolean(item.isRest) || String(item.type || "").toLowerCase() === "rest" || Number(item.durationMins) === 0;
      let desc = String(item.description || "").trim();
      if (!isRest && !desc && Array.isArray(item.steps)) {
        desc = formatKarooSafeSteps(item.steps, ftp);
      }
      if (!isRest && desc) {
        desc = sanitizeIcuWorkoutForKaroo(desc, ftp);
      }
      current[dateStr] = {
        source: "Coach Ana · AI Plan",
        isCoachOverride: true,
        isRest,
        name: String(item.title || item.name || (isRest ? "Rest & Recovery Day" : "Coach Session")).trim(),
        type: "Ride",
        durationMins: isRest ? 0 : Math.max(15, Math.round(Number(item.durationMins) || 60)),
        tss: isRest ? 0 : Math.max(0, Math.round(Number(item.targetTSS ?? item.tss) || 50)),
        rationale: String(item.rationale || "Recommended by Coach Ana based on your current readiness & 7-day calendar.").trim(),
        description: isRest ? "" : desc,
        updatedAt: new Date().toISOString()
      };
      if (skippedPlanDates && skippedPlanDates[dateStr]) {
        delete skippedPlanDates[dateStr];
      }
    });
    localStorage.setItem("icu_skipped_plan_dates_v1", JSON.stringify(skippedPlanDates || {}));
    recommended7DayPlan = current;
    localStorage.setItem(PLAN_STORE_KEY, JSON.stringify(current));
    window.dispatchEvent(new CustomEvent("coachPlanUpdated", { detail: current }));
    return current;
  },
  clearAll() {
    recommended7DayPlan = {};
    localStorage.removeItem(PLAN_STORE_KEY);
    window.dispatchEvent(new CustomEvent("coachPlanUpdated", { detail: {} }));
  }
};

function safeJsonParse(raw, fallback) {
  if (!raw || typeof raw !== "string") return fallback;
  try {
    const parsed = JSON.parse(raw);
    return parsed === null && fallback !== undefined ? fallback : parsed;
  } catch (_) {
    return fallback;
  }
}

let skippedPlanDates = safeJsonParse(localStorage.getItem("icu_skipped_plan_dates_v1"), {});
let powerCurve = null;
let powerCurveAllTime = null;
let chartMode = "load";
let activeCoachTab = "brief";
let selectedClimbRideId = null;
let selectedDebriefRideId = null;
let debriefWindowDays = 7;
let lastDebriefAnalysisText = "";
let coachChatHistory = [];
let lastParsedGpx = null;
let cachedStravaArchive = null;

let selectedFeelScore =
  localStorage.getItem("icu_manual_feel_date") === isoDate(0)
    ? (Number(localStorage.getItem("icu_manual_feel_10") || 0) || null)
    : null;
let restOverrideToday =
  localStorage.getItem("icu_rest_override_date") === isoDate(0) &&
  localStorage.getItem("icu_rest_override_val") === "1";

// ============================================================
// NAVIGATION & SWIPE DECK
// ============================================================
function enterCoachApp(targetPage = 0) {
  if (typeof speakAnaWelcomeBack === "function") {
    speakAnaWelcomeBack(false);
  }
  const splash = document.getElementById("anaSplash");
  if (splash) {
    splash.classList.add("hidden");
    splash.style.display = "none";
  }
  goToPage(targetPage);
}

function goToPage(idx, instant = false) {
  const clamped = Math.max(0, Math.min(MAX_PAGE_IDX, Number(idx) || 0));
  const changed = clamped !== currentPageIdx;
  currentPageIdx = clamped;

  const viewport = document.querySelector(".pages-viewport");
  if (viewport) viewport.scrollLeft = 0;

  const track = document.getElementById("pagesTrack");
  if (track) {
    if (instant) track.classList.add("dragging");
    track.style.transform = `translate3d(-${clamped * 100}%, 0, 0)`;
    if (instant) {
      track.offsetHeight;
      track.classList.remove("dragging");
    }
  }

  for (let i = 0; i <= MAX_PAGE_IDX; i++) {
    document.getElementById("page" + i)?.classList.toggle("active", i === clamped);
    document.getElementById("navBtn" + i)?.classList.toggle("active", i === clamped);
  }

  if (changed) {
    window.scrollTo({ top: 0, behavior: "smooth" });
  }
  if (clamped === 1) {
    requestAnimationFrame(() => {
      drawTrendChart();
      drawDailyLoadChart();
    });
  }
  if (clamped === 3) {
    requestAnimationFrame(() => {
      const activeRide = getSelectedDebriefRide();
      if (activeRide) renderLastRidePowerZones(activeRide);
      renderWorkoutEffectiveness(activeRide);
      drawStravaYearlyChart();
    });
  }
  if (clamped === 4) {
    requestAnimationFrame(() => {
      render7DayCalendar();
      if (!cachedWorkoutLibrary.length && getCreds().icuKey) {
        loadIcuWorkoutLibrary(false);
      }
    });
  }
  if (clamped === 5) {
    requestAnimationFrame(() => {
      renderMallorcaPage();
    });
  }
}

(function enablePageSwipe() {
  const track = document.getElementById("pagesTrack");
  if (!track) return;

  let startX = 0;
  let startY = 0;
  let startTime = 0;
  let deltaX = 0;
  let lockAxis = null;
  let active = false;

  document.addEventListener("touchstart", e => {
    if (!e.touches || e.touches.length !== 1) return;
    const x = e.touches[0].clientX;
    const vw = window.innerWidth || document.documentElement.clientWidth;

    if (x < 28 || x > vw - 28) {
      active = false;
      return;
    }
    if (e.target.closest("canvas, input, textarea, select, .tab-bar, #coachChatThread")) {
      active = false;
      return;
    }

    startX = x;
    startY = e.touches[0].clientY;
    startTime = Date.now();
    deltaX = 0;
    lockAxis = null;
    active = true;
  }, { passive: true });

  document.addEventListener("touchmove", e => {
    if (!active || !e.touches || e.touches.length !== 1) return;
    const dx = e.touches[0].clientX - startX;
    const dy = e.touches[0].clientY - startY;

    if (!lockAxis) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      lockAxis = Math.abs(dx) > Math.abs(dy) * 1.15 ? "x" : "y";
      if (lockAxis === "x") {
        track.classList.add("dragging");
      } else {
        active = false;
        return;
      }
    }

    if (lockAxis === "x") {
      const atStart = currentPageIdx === 0 && dx > 0;
      const atEnd = currentPageIdx === MAX_PAGE_IDX && dx < 0;
      deltaX = (atStart || atEnd) ? dx * 0.28 : dx;

      const vw = track.parentElement?.clientWidth || window.innerWidth || 1;
      const pct = -currentPageIdx * 100 + (deltaX / vw) * 100;
      track.style.transform = `translate3d(${pct}%, 0, 0)`;
    }
  }, { passive: true });

  const finishSwipe = () => {
    if (!active) return;
    active = false;
    track.classList.remove("dragging");

    if (lockAxis !== "x") return;

    const vw = track.parentElement?.clientWidth || window.innerWidth || 360;
    const elapsed = Math.max(1, Date.now() - startTime);
    const velocity = Math.abs(deltaX) / elapsed;
    const shouldAdvance = Math.abs(deltaX) > vw * 0.22 || (velocity > 0.45 && Math.abs(deltaX) > 30);

    if (shouldAdvance && deltaX < 0 && currentPageIdx < MAX_PAGE_IDX) {
      goToPage(currentPageIdx + 1);
    } else if (shouldAdvance && deltaX > 0 && currentPageIdx > 0) {
      goToPage(currentPageIdx - 1);
    } else {
      goToPage(currentPageIdx);
    }
  };

  document.addEventListener("touchend", finishSwipe, { passive: true });
  document.addEventListener("touchcancel", finishSwipe, { passive: true });
})();

// ============================================================
// MALLORCA PAGE (PAGE 5)
// ============================================================
const MALLORCA_CHECKLIST_ITEMS = [
  { id: "scott_m", label: "Medium-frame Scott road bike rental confirmed (Port d'Alcúdia)" },
  { id: "pedals_shoes", label: "Pedals, cleats & spare battery/sensor mounts packed" },
  { id: "gearing_gpx", label: "GPX camp routes exported to Hammerhead Karoo 2" },
  { id: "fuel_electrolytes", label: "60–90 g/hr carb mix & sodium tabs for Tramuntana heat" },
  { id: "insurance_id", label: "Travel/crash insurance + EHIC/GHIC & hotel docs" }
];

function getMallorcaChecklistState() {
  return safeJsonParse(localStorage.getItem("mallorca_checklist_v1"), {});
}

function toggleMallorcaChecklistItem(itemId) {
  const state = getMallorcaChecklistState();
  state[itemId] = !state[itemId];
  localStorage.setItem("mallorca_checklist_v1", JSON.stringify(state));
  renderMallorcaPage();
}

function getMallorcaDaysRemaining() {
  const now = new Date();
  const todayUtc = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const [y, m, d] = MALLORCA_TRIP_DATE.split("-").map(Number);
  const tripUtc = Date.UTC(y, m - 1, d);
  return Math.ceil((tripUtc - todayUtc) / 86400000);
}

function askAnaMallorcaPrep() {
  goToPage(2);
  switchCoachTab("brief");
  const input = document.getElementById("customQuestion");
  const q = `Give me a focused Mallorca prep check for Port d'Alcúdia (${getMallorcaDaysRemaining()} days out): weight cut toward ${TARGET_WEIGHT} kg, 4-min W/kg gap vs ${TARGET_4M_WKG} W/kg, and pacing plan for Sa Calobra & Puig Major.`;
  if (input) input.value = q;
  runGemini(q);
}

function renderMallorcaPage() {
  const host = document.getElementById("mallorcaPageContent");
  if (!host) return;

  const daysLeft = getMallorcaDaysRemaining();
  const wt = getLatestWeight();
  const ftp = Number(getEffectiveFtp()) || DEFAULT_FTP;
  const prof = get42dPowerProfile(wt);
  const cur4mWkg = prof?.peaks?.["4m"]?.wkg ?? null;
  const kgGap = +(wt - TARGET_WEIGHT).toFixed(1);
  const wkgGap = cur4mWkg != null ? +(TARGET_4M_WKG - cur4mWkg).toFixed(2) : null;

  const checklist = getMallorcaChecklistState();
  const checkedCount = MALLORCA_CHECKLIST_ITEMS.filter(i => checklist[i.id]).length;

  const keyClimbs = [
    { key: "sa_calobra", label: "Sa Calobra", meta: "9.4 km • 7.1%" },
    { key: "puig_major", label: "Puig Major", meta: "14.0 km • 6.2%" },
    { key: "femenia", label: "Coll de Femenia", meta: "7.6 km • 5.8%" },
    { key: "formentor", label: "Cap de Formentor", meta: "4.2 km • 6.5%" },
    { key: "coll_de_soller", label: "Coll de Sóller", meta: "7.5 km • 5.7%" },
    { key: "sa_batalla", label: "Coll de sa Batalla", meta: "7.9 km • 5.0%" }
  ];

  host.innerHTML = `
    <div class="card" style="border-color:rgba(56,189,248,0.45);">
      <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:10px; flex-wrap:wrap; margin-bottom:10px;">
        <div>
          <div class="kpi-label" style="color:var(--accent);">Port d'Alcúdia · Training Camp</div>
          <div style="font-size:20px; font-weight:800; margin-top:2px;">Departs ${escapeHtml(MALLORCA_TRIP_DATE)}</div>
          <div class="sub">Base: Port d'Alcúdia • Rental: Medium-frame Scott road bike</div>
        </div>
        <div style="display:flex; gap:8px; flex-wrap:wrap;">
          <button type="button" class="secondary" style="padding:7px 11px; font-size:12.5px; color:var(--green); border-color:rgba(34,197,94,0.45);" onclick="exportAllMallorcaRoutesGpx()">Export All GPX</button>
          <button type="button" style="padding:7px 11px; font-size:12.5px;" onclick="askAnaMallorcaPrep()">Ask Ana</button>
        </div>
      </div>

      <div style="display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); background:#0f172a; border:1px solid var(--border); border-radius:10px; overflow:hidden; text-align:center;">
        <div style="padding:9px 6px; border-right:1px solid rgba(51,65,85,0.55);">
          <div class="sub" style="font-size:11.5px;">Countdown</div>
          <div style="font-size:16px; font-weight:800; color:var(--accent);">${daysLeft > 0 ? daysLeft + "d" : "Go!"}</div>
        </div>
        <div style="padding:9px 6px; border-right:1px solid rgba(51,65,85,0.55);">
          <div class="sub" style="font-size:11.5px;">Weight Gap</div>
          <div style="font-size:16px; font-weight:800; color:${kgGap <= 0 ? "var(--green)" : "var(--amber)"};">${kgGap > 0 ? "-" + kgGap.toFixed(1) + " kg" : "On Target"}</div>
        </div>
        <div style="padding:9px 6px; border-right:1px solid rgba(51,65,85,0.55);">
          <div class="sub" style="font-size:11.5px;">4m W/kg Gap</div>
          <div style="font-size:16px; font-weight:800; color:${wkgGap == null ? "var(--muted)" : (wkgGap <= 0 ? "var(--green)" : "var(--amber)")};">${wkgGap == null ? "--" : (wkgGap <= 0 ? "Hit!" : "+" + wkgGap.toFixed(2))}</div>
        </div>
        <div style="padding:9px 6px;">
          <div class="sub" style="font-size:11.5px;">eFTP</div>
          <div style="font-size:16px; font-weight:800; color:var(--text);">${ftp}W</div>
        </div>
      </div>
    </div>

    <div class="card">
      <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:8px;">
        <div>
          <div class="kpi-label">Camp Loops (&lt;80 km)</div>
          <div class="sub">Tap a loop to load into Climb Simulator, or export GPX</div>
        </div>
      </div>
      ${MALLORCA_CAMP_ROUTES.map((r, idx) => `
        <div class="climb-pill" style="cursor:pointer; ${idx === MALLORCA_CAMP_ROUTES.length - 1 ? "margin-bottom:0;" : ""}" onclick="simulateMallorcaRoute('${escapeHtml(r.id)}')">
          <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:8px;">
            <div style="min-width:0; flex:1;">
              <strong>${escapeHtml(r.title)}</strong>
              <div class="sub" style="margin-top:2px;">${escapeHtml(r.meta)}</div>
            </div>
            <button type="button" class="secondary" style="padding:5px 10px; font-size:12.5px; border-radius:6px; color:var(--green); border-color:rgba(34,197,94,0.45); flex-shrink:0;" onclick="exportMallorcaRouteGpx('${escapeHtml(r.id)}', event)">GPX ↓</button>
          </div>
        </div>
      `).join("")}
    </div>

    <div class="card">
      <div class="kpi-label" style="margin-bottom:8px;">Tramuntana Climb Simulator Shortcuts</div>
      <div style="display:grid; grid-template-columns:repeat(auto-fit,minmax(175px,1fr)); gap:8px;">
        ${keyClimbs.map(c => `
          <button type="button" class="secondary" style="text-align:left; padding:10px 12px;" onclick="loadPresetIntoClimbSim('${escapeHtml(c.key)}')">
            <div style="font-weight:800; color:var(--text);">${escapeHtml(c.label)}</div>
            <div class="sub" style="font-size:12.5px;">${escapeHtml(c.meta)}</div>
          </button>
        `).join("")}
      </div>
    </div>

    <div class="card">
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
        <div class="kpi-label">Pre-Camp Checklist</div>
        <span class="sub" style="color:var(--accent); font-weight:700;">${checkedCount}/${MALLORCA_CHECKLIST_ITEMS.length} ready</span>
      </div>
      ${MALLORCA_CHECKLIST_ITEMS.map(item => {
        const done = Boolean(checklist[item.id]);
        return `
          <label style="display:flex; align-items:center; gap:10px; padding:8px 10px; margin-bottom:6px; background:#0f172a; border:1px solid var(--border); border-radius:9px; cursor:pointer; color:${done ? "var(--green)" : "var(--text)"};">
            <input type="checkbox" ${done ? "checked" : ""} onchange="toggleMallorcaChecklistItem('${escapeHtml(item.id)}')" style="width:18px; height:18px; flex:0 0 18px; margin:0; accent-color:var(--green);" />
            <span style="${done ? "text-decoration:line-through; opacity:0.85;" : ""}">${escapeHtml(item.label)}</span>
          </label>
        `;
      }).join("")}
    </div>
  `;
}
