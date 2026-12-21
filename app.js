if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("./sw.js?v=412").then(reg => reg.update()).catch(() => {});
}

// ============================================================
// CONFIG & STATE
// ============================================================
const DEFAULT_FTP = 280;
let TARGET_WEIGHT = Number(localStorage.getItem("icu_target_weight_kg")) || 78.0;
let TARGET_4M_WKG = Number(localStorage.getItem("icu_target_4m_wkg")) || 5.0;
const MAX_PAGE_IDX = 4;

let currentPageIdx = 0;
let cachedWellness = [];
let cachedRides = [];
let cachedUpcoming = [];
let cachedAllUpcomingEvents = [];
let cachedWorkoutLibrary = [];
let recommended7DayPlan = {};
let cachedProtocols = null;
const PLAN_STORE_KEY = "icu_rec_7day_plan_v1";

const PlanStore = {
  getOverrides() {
    const raw = safeJsonParse(localStorage.getItem(PLAN_STORE_KEY), {});
    return (raw && typeof raw === "object" && !Array.isArray(raw)) ? raw : {};
  },
  saveDays(daysArray) {
    if (!Array.isArray(daysArray) || !daysArray.length) return {};
    const ftp = getEffectiveFtp();
    const current = this.getOverrides();
    daysArray.forEach(item => {
      if (!item || !item.date) return;
      const dateStr = String(item.date).slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return;
      const isRest = Boolean(item.isRest) || String(item.type || "").toLowerCase() === "rest" || Number(item.durationMins) === 0;
      let desc = String(item.description || "").trim();
      if (!isRest && !desc && Array.isArray(item.steps) && typeof formatKarooSafeSteps === "function") {
        desc = formatKarooSafeSteps(item.steps, ftp);
      }
      if (!isRest && desc && typeof sanitizeIcuWorkoutForKaroo === "function") {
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
// PROTOCOLS & AI PROMPT BUILDER (DROP-IN)
// ============================================================
async function loadCoachProtocols(forceRefresh = false) {
  if (cachedProtocols && !forceRefresh) return cachedProtocols;
  try {
    const res = await fetch(`./protocols.json?v=${Date.now()}`, { cache: "no-store" });
    if (!res.ok) return null;
    cachedProtocols = await res.json();
    return cachedProtocols;
  } catch (_) {
    return null;
  }
}

function getLatestWellnessMetrics() {
  const latest = [...cachedWellness].reverse().find(w =>
    w && (w.tsb !== undefined || w.ctl !== undefined || w.atl !== undefined || w.ftp !== undefined || w.weight !== undefined)
  ) || {};
  return {
    ftp: getEffectiveFtp(),
    weightKg: getLatestWeight(),
    tsb: latest.tsb ?? null,
    ctl: latest.ctl ?? null,
    atl: latest.atl ?? null
  };
}

async function buildCoachAnaSystemPrompt(extraContext = "") {
  const protocols = await loadCoachProtocols();
  const metrics = getLatestWellnessMetrics();

  return [
    "You are Coach Ana, an evidence-based cycling coach.",
    "Follow the training protocols below strictly and do NOT invent coaching rules when a scenario is not covered.",
    "For every prescribed workout, include a protocolRef citing the exact rule ID used (e.g., DIST-01, REC-01, SES-01).",
    `LIVE METRICS: FTP=${metrics.ftp}W, Weight=${metrics.weightKg}kg, TSB=${metrics.tsb ?? "unknown"}, CTL=${metrics.ctl ?? "unknown"}, ATL=${metrics.atl ?? "unknown"}.`,
    extraContext ? `ADDITIONAL CONTEXT:\n${extraContext}` : "",
    protocols
      ? `PROTOCOLS (v${protocols.metadata?.version || "1.0.0"}, updated ${protocols.metadata?.lastUpdated || "unknown"}):\n${JSON.stringify(protocols, null, 2)}`
      : "PROTOCOLS: Unavailable (fallback to conservative endurance guidance)."
  ].filter(Boolean).join("\n\n");
}

async function askCoachAnaGemini(userPrompt, extraContext = "") {
  const { geminiKey } = getCreds();
  if (!geminiKey) throw new Error("Missing Gemini API key in Settings.");

  const systemInstruction = await buildCoachAnaSystemPrompt(extraContext);
  const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(geminiKey)}`;

  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      system_instruction: { parts: [{ text: systemInstruction }] },
      contents: [{ role: "user", parts: [{ text: userPrompt }] }]
    })
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => "");
    throw new Error(`Gemini error (${res.status}): ${errText.slice(0, 200)}`);
  }

  const data = await res.json();
  return data?.candidates?.[0]?.content?.parts?.map(p => p.text || "").join("").trim() || "";
}

// Auto-wire common Coach Ana buttons/inputs if present in the DOM
function wireCoachAnaButtons() {
  const input =
    document.getElementById("coachChatInput") ||
    document.querySelector("textarea[data-coach-input], input[data-coach-input]");
  const thread =
    document.getElementById("coachChatThread") ||
    document.querySelector("[data-coach-thread]");
  const btn =
    document.getElementById("coachSendBtn") ||
    document.getElementById("askCoachBtn") ||
    document.querySelector("[data-coach-send]");

  if (!btn || !input || btn.dataset.protocolsWired === "1") return;
  btn.dataset.protocolsWired = "1";

  btn.addEventListener("click", async () => {
    const text = String(input.value || "").trim();
    if (!text) return;
    input.value = "";
    if (thread) {
      const userEl = document.createElement("div");
      userEl.className = "coach-msg user";
      userEl.textContent = text;
      thread.appendChild(userEl);
    }
    try {
      const reply = await askCoachAnaGemini(text, "Keep weekday sessions <= 90 mins and Karoo 2 export friendly.");
      if (thread) {
        const aiEl = document.createElement("div");
        aiEl.className = "coach-msg ai";
        aiEl.textContent = reply;
        thread.appendChild(aiEl);
        thread.scrollTop = thread.scrollHeight;
      }
    } catch (err) {
      showError(err?.message || String(err));
    }
  });
}

document.addEventListener("DOMContentLoaded", () => {
  loadCoachProtocols();
  wireCoachAnaButtons();
});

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
      if (typeof drawTrendChart === "function") drawTrendChart();
      if (typeof drawDailyLoadChart === "function") drawDailyLoadChart();
    });
  }
  if (clamped === 3) {
    requestAnimationFrame(() => {
      const activeRide = typeof getSelectedDebriefRide === "function" ? getSelectedDebriefRide() : null;
      if (activeRide && typeof renderLastRidePowerZones === "function") renderLastRidePowerZones(activeRide);
      if (typeof renderWorkoutEffectiveness === "function") renderWorkoutEffectiveness(activeRide);
      if (typeof drawStravaYearlyChart === "function") drawStravaYearlyChart();
    });
  }
  if (clamped === 4) {
    requestAnimationFrame(() => {
      if (typeof render7DayCalendar === "function") render7DayCalendar();
      if (!cachedWorkoutLibrary.length && getCreds().icuKey && typeof loadIcuWorkoutLibrary === "function") {
        loadIcuWorkoutLibrary(false);
      }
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
  if (!box) return;
  const text = msg ? String(msg).trim() : "";
  box.textContent = text;
  box.style.display = text ? "block" : "";
}

function syncSettingsDrawerFields() {
  const { athleteId, icuKey, geminiKey } = getCreds();
  const idEl = document.getElementById("athleteIdInput");
  const icuEl = document.getElementById("icuKeyInput");
  const gemEl = document.getElementById("geminiKeyInput");
  const voiceEl = document.getElementById("anaVoiceSelect");
  const ftpEl = document.getElementById("settingsFtpInput");
  const wtEl = document.getElementById("settingsTargetWeightInput");
  const wkgEl = document.getElementById("settingsTargetWkgInput");
  const easyBtn = document.getElementById("settingsEasyReadBtn");

  if (idEl) idEl.value = athleteId;
  if (icuEl) icuEl.value = icuKey;
  if (gemEl) gemEl.value = geminiKey;
  if (voiceEl && typeof ANA_GEMINI_VOICE !== "undefined") voiceEl.value = ANA_GEMINI_VOICE;
  if (ftpEl) ftpEl.value = localStorage.getItem("icu_manual_ftp_w") || "";
  if (wtEl) wtEl.value = TARGET_WEIGHT.toFixed(1);
  if (wkgEl) wkgEl.value = TARGET_4M_WKG.toFixed(1);
  if (easyBtn) {
    const isEasy = document.body.classList.contains("easy-read");
    easyBtn.textContent = isEasy ? "On" : "Off";
    easyBtn.classList.toggle("active", isEasy);
  }
}

function toggleSettings(forceOpen) {
  const panel = document.getElementById("settingsPanel");
  const gearBtn = document.getElementById("settingsGearBtn");
  if (!panel) return;
  const willOpen = typeof forceOpen === "boolean" ? forceOpen : !panel.classList.contains("open");
  if (willOpen) syncSettingsDrawerFields();
  panel.classList.toggle("open", willOpen);
  if (gearBtn) gearBtn.classList.toggle("active", willOpen);
}

function toggleKeyVisibility(inputId, btn) {
  const inp = document.getElementById(inputId);
  if (!inp) return;
  const showing = inp.type === "text";
  inp.type = showing ? "password" : "text";
  if (btn) btn.textContent = showing ? "Show" : "Hide";
}

function testAnaVoice() {
  if (typeof speakAnaPhrase === "function") {
    speakAnaPhrase("Hi, I am Coach Ana. Your voice settings are ready.");
  }
}

async function clearAppCacheAndReload() {
  setStatus("Clearing cache...");
  try {
    if ("caches" in window) {
      const keys = await caches.keys();
      await Promise.all(keys.map(k => caches.delete(k)));
    }
    if ("serviceWorker" in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(regs.map(r => r.unregister()));
    }
  } catch {}
  window.location.reload();
}

function saveKeys() {
  const athleteId = document.getElementById("athleteIdInput")?.value.trim() || "i304327";
  const icuKey = document.getElementById("icuKeyInput")?.value.trim() || "";
  const geminiKey = document.getElementById("geminiKeyInput")?.value.trim() || "";

  localStorage.setItem("icu_athlete_id", athleteId);
  localStorage.setItem("icu_key", icuKey);
  localStorage.setItem("gemini_key", geminiKey);

  const ftpVal = Number(document.getElementById("settingsFtpInput")?.value || 0);
  if (ftpVal >= 100 && ftpVal <= 600) {
    localStorage.setItem("icu_manual_ftp_w", String(Math.round(ftpVal)));
  } else {
    localStorage.removeItem("icu_manual_ftp_w");
  }

  const wtVal = Number(document.getElementById("settingsTargetWeightInput")?.value || 0);
  if (wtVal >= 45 && wtVal <= 130) {
    TARGET_WEIGHT = Number(wtVal.toFixed(1));
    localStorage.setItem("icu_target_weight_kg", String(TARGET_WEIGHT));
  }

  const wkgVal = Number(document.getElementById("settingsTargetWkgInput")?.value || 0);
  if (wkgVal >= 2.5 && wkgVal <= 7.5) {
    TARGET_4M_WKG = Number(wkgVal.toFixed(1));
    localStorage.setItem("icu_target_4m_wkg", String(TARGET_4M_WKG));
  }

  toggleSettings(false);
  if (typeof renderAll === "function") renderAll();
  if (icuKey && typeof syncAll === "function") {
    syncAll(true);
  } else {
    setStatus("Settings saved");
  }
}

// ============================================================
// DATE & FORMATTING HELPERS
// ============================================================
function formatLocalDateIso(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function isoDate(offsetDays = 0) {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return formatLocalDateIso(d);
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
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function getEffectiveFtp() {
  const manualFtp = Number(localStorage.getItem("icu_manual_ftp_w") || 0);
  if (manualFtp >= 100 && manualFtp <= 600) return Math.round(manualFtp);
  const latestWithFtp = [...cachedWellness].reverse().find(w => w && w.ftp && w.ftp > 0);
  if (latestWithFtp) return Math.round(latestWithFtp.ftp);
  const est42d = typeof get42dEstimatedFtp === "function" ? get42dEstimatedFtp() : null;
  if (est42d) return est42d;
  return DEFAULT_FTP;
}

function getLatestWeight() {
  const latestWithW = [...cachedWellness].reverse().find(w => w && w.weight && w.weight > 0);
  return latestWithW ? Number(latestWithW.weight) : 83.0;
}

// ============================================================
// 42-DAY POWER CURVES, DURATION PEAKS & ESTIMATED FTP (eFTP)
// ============================================================
const PDC_KEY_DURATIONS = [
  { key: "5s", secs: 5, label: "5s Sprint" },
  { key: "15s", secs: 15, label: "15s Neuromuscular" },
  { key: "1m", secs: 60, label: "1m Anaerobic" },
  { key: "4m", secs: 240, label: "4m VO2 / Climb" },
  { key: "8m", secs: 480, label: "8m Sust. Climb" },
  { key: "20m", secs: 1200, label: "20m Threshold" },
  { key: "60m", secs: 3600, label: "60m Endurance" }
];

function getWattsAtDurationFromCurve(curveObj, targetSecs) {
  if (!curveObj || typeof curveObj !== "object") return null;
  if (curveObj.curve && typeof curveObj.curve === "object") {
    const nested = getWattsAtDurationFromCurve(curveObj.curve, targetSecs);
    if (nested) return nested;
  }
  const wattsArr = Array.isArray(curveObj.watts) ? curveObj.watts : (Array.isArray(curveObj.values) ? curveObj.values : null);
  const secsArr = Array.isArray(curveObj.secs) ? curveObj.secs : null;
  if (!Array.isArray(wattsArr) || !wattsArr.length) return null;

  let rawW = null;
  if (Array.isArray(secsArr) && secsArr.length === wattsArr.length) {
    const exactIdx = secsArr.findIndex(s => Number(s) === targetSecs);
    if (exactIdx >= 0) {
      rawW = Number(wattsArr[exactIdx]);
    } else {
      let bestIdx = -1;
      let bestDiff = Infinity;
      for (let i = 0; i < secsArr.length; i++) {
        const s = Number(secsArr[i]);
        if (!Number.isFinite(s)) continue;
        const diff = Math.abs(s - targetSecs);
        if (diff < bestDiff) {
          bestDiff = diff;
          bestIdx = i;
        }
      }
      if (bestIdx >= 0 && bestDiff <= Math.max(2, targetSecs * 0.15)) {
        rawW = Number(wattsArr[bestIdx]);
      }
    }
  } else if (wattsArr.length >= targetSecs) {
    rawW = Number(wattsArr[targetSecs - 1]);
  }

  return Number.isFinite(rawW) && rawW > 30 && rawW < 2500 ? Math.round(rawW) : null;
}

function extractPowerProfileFromCurve(curveObj, weightKg = null) {
  if (!curveObj || typeof curveObj !== "object") return null;
  const wt = Number(weightKg) > 30 ? Number(weightKg) : getLatestWeight();
  const peaks = {};
  let foundCount = 0;

  for (const d of PDC_KEY_DURATIONS) {
    const w = getWattsAtDurationFromCurve(curveObj, d.secs);
    if (w) {
      peaks[d.key] = {
        secs: d.secs,
        label: d.label,
        watts: w,
        wkg: Number((w / wt).toFixed(2))
      };
      foundCount++;
    }
  }
  if (!foundCount) return null;

  const ftpRef = typeof extractEstimatedFtpFromCurve === "function"
    ? extractEstimatedFtpFromCurve(curveObj)
    : (peaks["20m"] ? Math.round(peaks["20m"].watts * 0.95) : null);
  const expectedRatios = { "5s": 3.25, "15s": 2.75, "1m": 1.85, "4m": 1.24, "8m": 1.12, "20m": 1.05, "60m": 0.92 };
  const ranked = [];

  if (ftpRef && ftpRef > 50) {
    for (const [k, p] of Object.entries(peaks)) {
      const expRatio = expectedRatios[k];
      if (!expRatio) continue;
      const actualRatio = p.watts / ftpRef;
      const deltaPct = Math.round(((actualRatio - expRatio) / expRatio) * 100);
      ranked.push({ key: k, label: p.label, watts: p.watts, wkg: p.wkg, deltaPct });
    }
    ranked.sort((a, b) => b.deltaPct - a.deltaPct);
  }

  const strengths = ranked.filter(r => r.deltaPct >= 3).slice(0, 2);
  const weaknesses = ranked.filter(r => r.deltaPct <= -3).slice(-2).reverse();
  const gapTo5Wkg4m = peaks["4m"]
    ? {
        currentWkg: peaks["4m"].wkg,
        currentWatts: peaks["4m"].watts,
        targetWkg: TARGET_4M_WKG,
        targetWattsAtCurrentWt: Math.round(TARGET_4M_WKG * wt),
        targetWattsAtGoalWt: Math.round(TARGET_4M_WKG * TARGET_WEIGHT)
      }
    : null;

  return { weightKg: wt, peaks, ranked, strengths, weaknesses, gapTo5Wkg4m };
}
