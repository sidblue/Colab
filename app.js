if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("./sw.js?v=485").then(reg => reg.update()).catch(() => {});
    }

    // ============================================================
    // CONFIG & STATE
    // ============================================================
    const DEFAULT_FTP = 255;
    let TARGET_WEIGHT = Number(localStorage.getItem("icu_target_weight_kg")) || 78.0;
    let TARGET_4M_WKG = Number(localStorage.getItem("icu_target_4m_wkg")) || 5.0;
    const MAX_PAGE_IDX = 6;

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

    function getSelectedDebriefRide() {
      if (typeof window.getSelectedDebriefRide === "function" && window.getSelectedDebriefRide !== getSelectedDebriefRide) {
        return window.getSelectedDebriefRide();
      }
      const rides = Array.isArray(window.cachedRides) ? window.cachedRides : (typeof cachedRides !== "undefined" ? cachedRides : []);
      const selId = typeof selectedDebriefRideId !== "undefined" ? selectedDebriefRideId : null;
      return rides.find(r => String(r.id) === String(selId)) || rides[0] || null;
    }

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


    // Defensive guards for missing functions in this app.js bundle
    if (typeof window.drawTrendChart !== "function") window.drawTrendChart = function () {};
    if (typeof window.drawDailyLoadChart !== "function") window.drawDailyLoadChart = function () {};
    if (typeof window.renderLastRidePowerZones !== "function") window.renderLastRidePowerZones = function () {};
    if (typeof window.renderWorkoutEffectiveness !== "function") window.renderWorkoutEffectiveness = function () {};
    if (typeof window.drawStravaYearlyChart !== "function") window.drawStravaYearlyChart = function () {};
    if (typeof window.render7DayCalendar !== "function") window.render7DayCalendar = function () {};
    if (typeof window.renderMallorcaTab !== "function") window.renderMallorcaTab = function () {};
    if (typeof window.renderAll !== "function") window.renderAll = function () {};
    if (typeof window.fetchWeather !== "function") window.fetchWeather = function () {};
    if (typeof window.generateDailyBrief !== "function") window.generateDailyBrief = function () {};
    if (typeof window.loadIcuWorkoutLibrary !== "function") window.loadIcuWorkoutLibrary = async function () { return []; };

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
          if (typeof drawTrendChart === 'function') drawTrendChart();
          if (typeof drawDailyLoadChart === 'function') drawDailyLoadChart();
        });
      }
      if (clamped === 3) {
        requestAnimationFrame(() => {
          const activeRide = typeof getSelectedDebriefRide === 'function' ? getSelectedDebriefRide() : null;
          if (activeRide) renderLastRidePowerZones(activeRide);
          renderWorkoutEffectiveness(activeRide);
          if (typeof drawStravaYearlyChart === 'function') drawStravaYearlyChart();
        });
      }
      if (clamped === 4) {
        requestAnimationFrame(() => {
          if (typeof render7DayCalendar === 'function') render7DayCalendar();
          if (!cachedWorkoutLibrary.length && getCreds().icuKey) {
            loadIcuWorkoutLibrary(false);
          }
        });
      }
      if (clamped === 5) {
        requestAnimationFrame(() => {
          if (typeof renderMallorcaTab === 'function') renderMallorcaTab();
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
      if (voiceEl) voiceEl.value = localStorage.getItem("ana_gemini_voice") || "Leda";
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
      renderAll();
      if (icuKey) {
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
      const liveEftp = typeof get42dEstimatedFtp === "function" ? Number(get42dEstimatedFtp()) : 0;
      if (Number.isFinite(liveEftp) && liveEftp >= 100 && liveEftp <= 600) {
        return Math.round(liveEftp);
      }
      const latestWithFtp = Array.isArray(cachedWellness)
        ? [...cachedWellness].reverse().find(w => w && Number(w.ftp) >= 100 && Number(w.ftp) <= 600)
        : null;
      if (latestWithFtp) return Math.round(Number(latestWithFtp.ftp));
      const manualFtp = Number(localStorage.getItem("icu_manual_ftp_w") || 0);
      if (manualFtp >= 100 && manualFtp <= 600) return Math.round(manualFtp);
      return DEFAULT_FTP;
    }

    function getLatestWeight() {
      const list = Array.isArray(cachedWellness) ? cachedWellness : [];
      const latestWithW = [...list].reverse().find(w => w && w.weight && w.weight > 0);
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

      const ftpRef = extractEstimatedFtpFromCurve(curveObj) || (peaks["20m"] ? Math.round(peaks["20m"].watts * 0.95) : null);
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
            targetWkg: 5.0,
            targetWattsAtCurrentWt: Math.round(5.0 * wt),
            targetWattsAtGoalWt: Math.round(5.0 * TARGET_WEIGHT),
            wkgGap: Number((5.0 - peaks["4m"].wkg).toFixed(2))
          }
        : null;

      return { weightKg: Number(wt.toFixed(1)), ftpRef, peaks, ranked, strengths, weaknesses, gapTo5Wkg4m };
    }

    function get42dPowerProfile(weightKg = null) {
      const raw = powerCurve?.raw || powerCurve;
      if (raw && typeof raw === "object") {
        const prof = extractPowerProfileFromCurve(raw, weightKg);
        if (prof) return prof;
      }
      try {
        const cached = safeJsonParse(localStorage.getItem("icu_cache_power_curve_42d") || "null");
        const cachedRaw = cached?.raw || cached;
        if (cachedRaw && typeof cachedRaw === "object") {
          return extractPowerProfileFromCurve(cachedRaw, weightKg);
        }
      } catch {}
      return null;
    }

    function getAllTimePowerProfile(weightKg = null) {
      const raw = powerCurveAllTime?.raw || powerCurveAllTime;
      if (raw && typeof raw === "object") {
        const prof = extractPowerProfileFromCurve(raw, weightKg);
        if (prof) return prof;
      }
      try {
        const cached = safeJsonParse(localStorage.getItem("icu_cache_power_curve_all") || "null");
        const cachedRaw = cached?.raw || cached;
        if (cachedRaw && typeof cachedRaw === "object") {
          return extractPowerProfileFromCurve(cachedRaw, weightKg);
        }
      } catch {}
      return null;
    }

    async function fetchAllTimePowerCurve() {
      const candidates = [
        "/power-curves?type=Ride&curves=all",
        "/power-curves?type=Ride&curves=3650d",
        "/power-curves?type=Ride&days=3650",
        "/power-curves?curves=all",
        "/power-curve?type=Ride&curves=all"
      ];
      for (const path of candidates) {
        try {
          const data = await icuFetch(path);
          if (!data) continue;
          const arr = Array.isArray(data) ? data : (Array.isArray(data.list) ? data.list : null);
          const curveObj = arr
            ? (arr.find(item => item && (/all/i.test(String(item.id || item.period || "")) || Number(item.days) >= 365)) || arr[0] || null)
            : data;
          if (curveObj) {
            const parsed = { days: "all", raw: curveObj, eftp: extractEstimatedFtpFromCurve(curveObj) };
            localStorage.setItem("icu_cache_power_curve_all", JSON.stringify(parsed));
            return parsed;
          }
        } catch {}
      }
      try {
        return safeJsonParse(localStorage.getItem("icu_cache_power_curve_all") || "null");
      } catch {
        return null;
      }
    }

    function pickPreferredPowerModel(curveObj) {
      if (!curveObj || !Array.isArray(curveObj.powerModels) || !curveObj.powerModels.length) return null;
      const models = curveObj.powerModels.filter(m => m && typeof m === "object");
      const preferredOrder = [/FFT_CURVES/i, /MORTON_?3P/i, /MS_?3P/i, /3P/i, /EFTP/i];
      for (const rx of preferredOrder) {
        const hit = models.find(m => rx.test(String(m.type || "")));
        if (hit && Number(hit.ftp ?? hit.eftp ?? hit.criticalPower ?? hit.cp) >= 80) return hit;
      }
      const non2p = models.find(m => !/MS_?2P/i.test(String(m.type || "")) && Number(m.ftp ?? m.eftp ?? m.criticalPower ?? m.cp) >= 80);
      if (non2p) return non2p;
      return models[0] || null;
    }

    function extractEstimatedFtpFromCurve(curveObj) {
      if (!curveObj || typeof curveObj !== "object") return null;

      for (const k of ["eftp", "icu_eftp", "estimated_ftp", "ftp", "mftp", "indoor_ftp", "icu_pm_ftp"]) {
        const val = Number(curveObj[k]);
        if (Number.isFinite(val) && val >= 80 && val <= 650) return Math.round(val);
      }

      const bestModel = pickPreferredPowerModel(curveObj);
      if (bestModel) {
        const pmFtp = Number(bestModel.ftp ?? bestModel.eftp ?? bestModel.criticalPower ?? bestModel.cp);
        if (Number.isFinite(pmFtp) && pmFtp >= 80 && pmFtp <= 650) return Math.round(pmFtp);
      }

      if (Array.isArray(curveObj.list) && curveObj.list.length) {
        const nested = extractEstimatedFtpFromCurve(curveObj.list[0]);
        if (nested) return nested;
      }
      if (curveObj.curve && typeof curveObj.curve === "object") {
        const nested = extractEstimatedFtpFromCurve(curveObj.curve);
        if (nested) return nested;
      }

      const p1200 = getWattsAtDurationFromCurve(curveObj, 1200);
      if (Number.isFinite(p1200) && p1200 >= 80 && p1200 <= 650) return Math.round(p1200 * 0.95);

      return null;
    }

    async function fetchPowerCurves(days = 42) {
      const safeDays = Math.max(7, Math.min(365, Number(days) || 42));
      const candidates = [
        `/power-curves?type=Ride&curves=${safeDays}d`,
        `/power-curves?type=Ride&days=${safeDays}`,
        `/power-curves?days=${safeDays}`,
        `/power-curve?type=Ride&days=${safeDays}`,
        `/power-curves/Ride?days=${safeDays}`
      ];

      for (const path of candidates) {
        try {
          const data = await icuFetch(path);
          if (!data) continue;
          const arr = Array.isArray(data) ? data : (Array.isArray(data.list) ? data.list : null);
          const curveObj = arr
            ? (arr.find(item => item && (item.days === safeDays || item.id === `${safeDays}d` || item.period === `${safeDays}d`)) || arr[0] || null)
            : data;
          if (curveObj) {
            const parsed = { days: safeDays, raw: curveObj, eftp: extractEstimatedFtpFromCurve(curveObj) };
            localStorage.setItem("icu_cache_power_curve_42d", JSON.stringify(parsed));
            return parsed;
          }
        } catch {}
      }

      try {
        return safeJsonParse(localStorage.getItem("icu_cache_power_curve_42d") || "null");
      } catch {
        return null;
      }
    }

    function get42dEstimatedFtp() {
      const rawCurve = powerCurve?.raw || powerCurve;
      const curveEftp = Number(rawCurve?.eftp ?? rawCurve?.icu_eftp ?? rawCurve?.estimated_ftp ?? powerCurve?.eftp);
      if (Number.isFinite(curveEftp) && curveEftp >= 100 && curveEftp <= 650) return Math.round(curveEftp);

      try {
        const cached = safeJsonParse(localStorage.getItem("icu_cache_power_curve_42d") || "null");
        const cRaw = cached?.raw || cached;
        const cEftp = Number(cRaw?.eftp ?? cRaw?.icu_eftp ?? cRaw?.estimated_ftp ?? cached?.eftp);
        if (Number.isFinite(cEftp) && cEftp >= 100 && cEftp <= 650) return Math.round(cEftp);
      } catch {}

      const fallback = extractEstimatedFtpFromCurve(rawCurve);
      return Number.isFinite(Number(fallback)) && Number(fallback) >= 100 ? Math.round(Number(fallback)) : null;
    }

    // ============================================================
    // INTERVALS.ICU API FETCHING
    // ============================================================
    async function icuFetch(path, options = {}) {
      const { athleteId, icuKey } = getCreds();
      if (!icuKey) throw new Error("Missing Intervals.icu API key. Tap the settings gear to configure.");

      const url = `https://intervals.icu/api/v1/athlete/${encodeURIComponent(athleteId)}${path}`;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 15000);
      let res;
      try {
        res = await fetch(url, {
          ...options,
          signal: options.signal || controller.signal,
          headers: {
            "Authorization": "Basic " + btoa("API_KEY:" + icuKey),
            "Content-Type": "application/json",
            ...(options.headers || {})
          }
        });
      } finally {
        clearTimeout(timer);
      }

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

        const ytdYear = new Date().getFullYear();
        const ytdOldest = `${ytdYear}-01-01`;

        const [wellness, activities, events, ytdActivities] = await Promise.all([
          icuFetch(`/wellness?oldest=${oldest}&newest=${newest}`),
          icuFetch(`/activities?oldest=${oldest}&newest=${newest}`),
          icuFetch(`/events?oldest=${newest}&newest=${future}`).catch(() => []),
          icuFetch(`/activities?oldest=${ytdOldest}&newest=${newest}&fields=id,name,type,distance,total_elevation_gain,moving_time,start_date_local,icu_ignore_time,icu_joules,average_watts,strava_id,external_id`).catch(() => [])
        ]);

        if (Array.isArray(ytdActivities) && ytdActivities.length) {
          const seenYtdIds = new Set();
          const dedupedYtd = ytdActivities.filter(a => {
            if (!a || a.icu_ignore_time) return false;
            const id = a.id != null ? String(a.id) : "";
            if (id && seenYtdIds.has(id)) return false;
            if (id) seenYtdIds.add(id);
            return true;
          });
          const ytdRides = dedupedYtd.filter(a => /Ride|VirtualRide|GravelRide|MountainBikeRide/i.test(a.type || ""));
          const totalDistM = ytdRides.reduce((sum, r) => sum + (Number(r.distance) || 0), 0);
          const totalElevM = ytdRides.reduce((sum, r) => sum + (Number(r.total_elevation_gain) || 0), 0);
          const totalTimeS = ytdRides.reduce((sum, r) => sum + (Number(r.moving_time) || 0), 0);
          const topEnergyRides = ytdRides
            .map(r => {
              const kj = r.icu_joules
                ? Math.round(Number(r.icu_joules) / 1000)
                : ((Number(r.average_watts) > 0 && Number(r.moving_time) > 0)
                  ? Math.round((Number(r.average_watts) * Number(r.moving_time)) / 1000)
                  : 0);
              return {
                id: r.id,
                name: r.name || "Ride",
                start_date_local: r.start_date_local || "",
                moving_time: Number(r.moving_time) || 0,
                distance: Number(r.distance) || 0,
                kj,
                strava_id: r.strava_id || null,
                external_id: r.external_id || null
              };
            })
            .filter(r => r.kj > 0)
            .sort((a, b) => b.kj - a.kj)
            .slice(0, 3);

          cachedYtdStats = {
            year: ytdYear,
            km: totalDistM / 1000,
            elevM: totalElevM,
            hours: totalTimeS / 3600,
            rides: ytdRides.length,
            topEnergyRides,
            fetchedTotal: dedupedYtd.length,
            updatedAt: Date.now()
          };
          localStorage.setItem("icu_cache_ytd_stats", JSON.stringify(cachedYtdStats));
        } else if (!cachedYtdStats || cachedYtdStats.year !== ytdYear) {
          cachedYtdStats = null;
        }

        cachedWellness = Array.isArray(wellness) ? wellness : [];
        cachedRides = (Array.isArray(activities) ? activities : [])
          .filter(a => /Ride|VirtualRide|GravelRide|MountainBikeRide/i.test(a.type || ""))
          .sort((a, b) => String(b.start_date_local || "").localeCompare(String(a.start_date_local || "")));

        cachedAllUpcomingEvents = (Array.isArray(events) ? events : [])
          .sort((a, b) => String(a.start_date_local || "").localeCompare(String(b.start_date_local || "")));
        cachedUpcoming = cachedAllUpcomingEvents
          .filter(e => e.category === "WORKOUT");

        powerCurve = await fetchPowerCurves(42).catch(() => null);
        powerCurveAllTime = await fetchAllTimePowerCurve().catch(() => null);
        if (!powerCurve?.eftp) {
          try {
            const prof = await icuFetch("");
            const profEftp = Number(prof?.icu_eftp ?? prof?.eftp ?? prof?.sportSettings?.find?.(s => /Ride/i.test(s?.type || ""))?.eftp);
            if (Number.isFinite(profEftp) && profEftp > 50 && profEftp < 900) {
              powerCurve = { ...(powerCurve || { days: 42 }), eftp: Math.round(profEftp) };
              localStorage.setItem("icu_cache_power_curve_42d", JSON.stringify(powerCurve));
            }
          } catch {}
        }
        if (!powerCurve?.eftp && cachedRides.length) {
          const rideEftp = cachedRides.map(r => Number(r?.icu_eftp ?? r?.eftp)).find(v => Number.isFinite(v) && v > 50 && v < 900);
          if (rideEftp) {
            powerCurve = { ...(powerCurve || { days: 42 }), eftp: Math.round(rideEftp) };
            localStorage.setItem("icu_cache_power_curve_42d", JSON.stringify(powerCurve));
          }
        }

        localStorage.setItem("icu_cache_wellness", JSON.stringify(cachedWellness));
        localStorage.setItem("icu_cache_rides", JSON.stringify(cachedRides));
        localStorage.setItem("icu_cache_upcoming", JSON.stringify(cachedUpcoming));
        localStorage.setItem("icu_cache_all_events", JSON.stringify(cachedAllUpcomingEvents));
        loadIcuWorkoutLibrary(false).catch(() => {});

        restOverrideToday =
          localStorage.getItem("icu_rest_override_date") === isoDate(0) &&
          localStorage.getItem("icu_rest_override_val") === "1";
        renderAll();
        fetchWeather();

        const nowStr = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
        setStatus(`Synced ${nowStr}`);
        generateDailyBrief(forceAi);
      } catch (err) {
        showError(err.message || "Sync failed");
        setStatus("Sync error");
      } finally {
        if (syncBtn) syncBtn.disabled = false;
      }
    }
    window.syncAll = syncAll;

// --- Integrated Intervals.icu Activity Streams Module (v483 · Map Data & Pop-Out) ---
(function () {
  const STREAM_CACHE_PREFIX = "coach_ana_icu_streams_v5_";
  const STREAM_MEMORY_CACHE = new Map();
  const STREAM_INFLIGHT = new Map();

  const EFFORT_CONFIGS = [
    { key: "5s",  sec: 5,    label: "5s Sprint", shortLabel: "5s",  color: "#ec4899", bg: "rgba(236,72,153,0.18)", border: "rgba(236,72,153,0.65)" },
    { key: "1m",  sec: 60,   label: "1m Power",  shortLabel: "1m",  color: "#f97316", bg: "rgba(249,115,22,0.18)", border: "rgba(249,115,22,0.65)" },
    { key: "5m",  sec: 300,  label: "5m Peak",   shortLabel: "5m",  color: "#f59e0b", bg: "rgba(245,158,11,0.18)", border: "rgba(245,158,11,0.65)" },
    { key: "20m", sec: 1200, label: "20m Power", shortLabel: "20m", color: "#38bdf8", bg: "rgba(56,189,248,0.18)", border: "rgba(56,189,248,0.65)" }
  ];

  let activeEffortFilter = { "5s": true, "1m": true, "5m": true, "20m": true };
  let lastStreamsData = null;
  let lastRideObj = null;
  let lastBestEfforts = {};
  let scrubIndex = -1;
  let modalOpen = false;

  function getStreamCacheKey(activityId) {
    return STREAM_CACHE_PREFIX + String(activityId || "");
  }

  function readCachedStreams(activityId) {
    const id = String(activityId || "").trim();
    if (!id) return null;
    if (STREAM_MEMORY_CACHE.has(id)) return STREAM_MEMORY_CACHE.get(id);
    try {
      const raw = localStorage.getItem(getStreamCacheKey(id));
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (parsed && parsed.ts && (Date.now() - parsed.ts) < 1000 * 60 * 60 * 24 * 7) {
        STREAM_MEMORY_CACHE.set(id, parsed.data);
        return parsed.data;
      }
    } catch (_) {}
    return null;
  }

  function writeCachedStreams(activityId, data) {
    const id = String(activityId || "").trim();
    if (!id) return;
    STREAM_MEMORY_CACHE.set(id, data);
    try {
      const keys = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.startsWith(STREAM_CACHE_PREFIX)) keys.push(k);
      }
      if (keys.length > 25) {
        keys.sort().slice(0, keys.length - 25).forEach((k) => localStorage.removeItem(k));
      }
      localStorage.setItem(getStreamCacheKey(id), JSON.stringify({ ts: Date.now(), data }));
    } catch (_) {}
  }

  function normalizeStreamsPayload(payload) {
    const out = {
      time: null,
      distance: null,
      watts: null,
      heartrate: null,
      cadence: null,
      altitude: null,
      latlng: null,
      lat: null,
      lng: null,
      rawTypes: []
    };
    if (!payload) return out;

    const assignChannel = (type, arr, itemObj) => {
      if (!Array.isArray(arr) || !arr.length) return;
      const key = String(type || "").toLowerCase();
      if (!out.rawTypes.includes(key)) out.rawTypes.push(key);

      if (key === "time" || key === "seconds") out.time = arr;
      else if (key === "distance") out.distance = arr;
      else if (key === "watts" || key === "power" || key === "watts_calc") {
        if (!out.watts || key === "watts") out.watts = arr;
      } else if (key === "heartrate" || key === "hr") out.heartrate = arr;
      else if (key === "cadence") out.cadence = arr;
      else if (key === "altitude" || key === "elevation" || key === "fixed_altitude") out.altitude = arr;
      else if (key === "latlng") {
        if (itemObj && Array.isArray(itemObj.data2) && itemObj.data2.length === arr.length && typeof arr[0] === "number") {
          out.latlng = arr.map((la, i) => [la, itemObj.data2[i]]);
        } else {
          out.latlng = arr;
        }
      } else if (key === "lat" || key === "latitude") out.lat = arr;
      else if (key === "lng" || key === "lon" || key === "longitude") out.lng = arr;
    };

    if (Array.isArray(payload)) {
      for (const item of payload) {
        if (!item || typeof item !== "object") continue;
        const type = item.type || item.name || item.stream;
        const data = item.data || item.values;
        if (type && Array.isArray(data)) assignChannel(type, data, item);
      }
    } else if (typeof payload === "object") {
      if (Array.isArray(payload.streams)) return normalizeStreamsPayload(payload.streams);
      for (const [k, v] of Object.entries(payload)) {
        if (Array.isArray(v)) assignChannel(k, v, null);
        else if (v && typeof v === "object" && Array.isArray(v.data)) assignChannel(v.type || k, v.data, v);
      }
    }

    if (!out.latlng && Array.isArray(out.lat) && Array.isArray(out.lng) && out.lat.length === out.lng.length) {
      out.latlng = out.lat.map((la, i) => [la, out.lng[i]]);
    }
    return out;
  }

  async function fetchActivityStreams(activityId, force = false) {
    const id = String(activityId || "").trim();
    if (!id) return null;

    if (!force) {
      const cached = readCachedStreams(id);
      if (cached) return cached;
    }
    if (STREAM_INFLIGHT.has(id)) return STREAM_INFLIGHT.get(id);

    const promise = (async () => {
      const { icuKey } = typeof getCreds === "function" ? getCreds() : {};
      if (!icuKey) throw new Error("Missing Intervals.icu API key.");

      const types = "time,distance,watts,heartrate,cadence,altitude,latlng";
      const url = `https://intervals.icu/api/v1/activity/${encodeURIComponent(id)}/streams?types=${encodeURIComponent(types)}`;
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 15000);
      let res;
      try {
        res = await fetch(url, {
          signal: controller.signal,
          headers: {
            "Authorization": "Basic " + btoa("API_KEY:" + icuKey),
            "Accept": "application/json"
          }
        });
      } finally {
        clearTimeout(timer);
      }

      if (!res.ok) {
        const txt = await res.text().catch(() => "");
        throw new Error(`HTTP ${res.status}: ${txt.slice(0, 120) || res.statusText}`);
      }

      const raw = await res.json();
      const normalized = normalizeStreamsPayload(raw);
      writeCachedStreams(id, normalized);
      return normalized;
    })();

    STREAM_INFLIGHT.set(id, promise);
    try {
      return await promise;
    } finally {
      STREAM_INFLIGHT.delete(id);
    }
  }

  function getRiderWeightKg() {
    try {
      const wEl = document.getElementById("weightVal");
      if (wEl) {
        const m = String(wEl.textContent || "").match(/([\d.]+)/);
        if (m && Number(m[1]) > 35 && Number(m[1]) < 160) return Number(m[1]);
      }
      if (typeof cachedWellness !== "undefined" && Array.isArray(cachedWellness)) {
        for (let i = cachedWellness.length - 1; i >= 0; i--) {
          const w = Number(cachedWellness[i]?.weight);
          if (w > 35 && w < 160) return w;
        }
      }
    } catch (_) {}
    return 86.5;
  }

  function computeBestEfforts(streams, weightKg) {
    const watts = Array.isArray(streams?.watts) ? streams.watts : [];
    const time = Array.isArray(streams?.time) ? streams.time : null;
    const dist = Array.isArray(streams?.distance) ? streams.distance : null;
    const n = watts.length;
    const results = {};
    if (!n) return results;

    let dt = 1;
    if (time && time.length === n && time[n - 1] > time[0]) {
      dt = Math.max(0.5, (time[n - 1] - time[0]) / (n - 1));
    }

    const prefix = new Float64Array(n + 1);
    for (let i = 0; i < n; i++) {
      const v = typeof watts[i] === "number" && Number.isFinite(watts[i]) && watts[i] >= 0 ? watts[i] : 0;
      prefix[i + 1] = prefix[i] + v;
    }

    for (const cfg of EFFORT_CONFIGS) {
      const win = Math.max(1, Math.round(cfg.sec / dt));
      if (win > n) continue;
      let bestSum = -1;
      let bestStart = 0;
      for (let i = 0; i <= n - win; i++) {
        const s = prefix[i + win] - prefix[i];
        if (s > bestSum) {
          bestSum = s;
          bestStart = i;
        }
      }
      const avgW = bestSum / win;
      if (avgW <= 0) continue;
      const midIdx = bestStart + Math.floor(win / 2);
      const km = dist && dist[midIdx] != null ? (dist[midIdx] / 1000) : null;
      results[cfg.key] = {
        ...cfg,
        watts: Math.round(avgW),
        wkg: weightKg > 0 ? (avgW / weightKg) : 0,
        startIdx: bestStart,
        endIdx: Math.min(n - 1, bestStart + win - 1),
        midIdx,
        km
      };
    }
    return results;
  }

  function computeMapTelemetry(streams, ride) {
    const pts = extractValidLatLng(streams);
    const alt = Array.isArray(streams?.altitude) ? streams.altitude : [];
    const dist = Array.isArray(streams?.distance) ? streams.distance : [];
    const watts = Array.isArray(streams?.watts) ? streams.watts : [];

    let minEle = Infinity, maxEle = -Infinity, ascentM = 0, descentM = 0, prevEle = null;
    for (const v of alt) {
      if (typeof v !== "number" || !Number.isFinite(v)) continue;
      if (v < minEle) minEle = v;
      if (v > maxEle) maxEle = v;
      if (prevEle != null) {
        const diff = v - prevEle;
        if (diff > 0.35) ascentM += diff;
        else if (diff < -0.35) descentM += Math.abs(diff);
      }
      prevEle = v;
    }

    let distKm = ride?.distance ? Number(ride.distance) / 1000 : 0;
    if (!distKm && dist.length) {
      const lastD = Number(dist[dist.length - 1]);
      if (Number.isFinite(lastD) && lastD > 0) distKm = lastD / 1000;
    }

    const movingSecs = Number(ride?.moving_time) || 0;
    const avgSpeedKmh = movingSecs > 0 && distKm > 0 ? distKm / (movingSecs / 3600) : 0;

    let maxW = Number(ride?.max_watts) || 0;
    for (const w of watts) {
      if (typeof w === "number" && Number.isFinite(w) && w > maxW) maxW = w;
    }

    const startPt = pts.length ? pts[0] : null;
    const endPt = pts.length ? pts[pts.length - 1] : null;

    return {
      hasGps: pts.length >= 5,
      gpsPts: pts.length,
      distKm,
      ascentM: Math.round(Number(ride?.total_elevation_gain) || ascentM || 0),
      descentM: Math.round(descentM || 0),
      minEle: Number.isFinite(minEle) ? Math.round(minEle) : null,
      maxEle: Number.isFinite(maxEle) ? Math.round(maxEle) : null,
      avgSpeedKmh,
      maxW: Math.round(maxW),
      startPt,
      endPt
    };
  }

  function renderTelemetryStripHtml(meta) {
    const items = [
      { label: "Distance", val: meta.distKm > 0 ? `${meta.distKm.toFixed(1)} km` : "--", color: "#f8fafc" },
      { label: "Ascent", val: meta.ascentM > 0 ? `${meta.ascentM.toLocaleString()} m` : "--", color: "#22c55e" },
      { label: "Elev Range", val: (meta.minEle != null && meta.maxEle != null) ? `${meta.minEle}–${meta.maxEle}m` : "--", color: "#cbd5e1" },
      { label: "Avg Speed", val: meta.avgSpeedKmh > 0 ? `${meta.avgSpeedKmh.toFixed(1)} km/h` : "--", color: "#38bdf8" },
      { label: "Peak Power", val: meta.maxW > 0 ? `${meta.maxW} W` : "--", color: "#f59e0b" },
      { label: "GPS Pts", val: meta.gpsPts > 0 ? meta.gpsPts.toLocaleString() : "0", color: "#94a3b8" }
    ];
    return items.map((it) => `
      <div style="background:#0b1322;border:1px solid rgba(51,65,85,0.75);border-radius:8px;padding:6px 7px;">
        <div style="font-size:9.5px;color:#94a3b8;text-transform:uppercase;letter-spacing:0.03em;">${it.label}</div>
        <div style="font-size:12.5px;font-weight:800;color:${it.color};margin-top:1px;">${it.val}</div>
      </div>
    `).join("");
  }

  function ensurePopOutModal() {
    let modal = document.getElementById("bpMapModal");
    if (modal) return modal;

    modal = document.createElement("div");
    modal.id = "bpMapModal";
    modal.style.cssText = "display:none;position:fixed;inset:0;z-index:9999;background:rgba(2,6,23,0.86);backdrop-filter:blur(6px);padding:14px;overflow:auto;align-items:center;justify-content:center;";
    modal.innerHTML = `
      <div style="width:100%;max-width:980px;max-height:94vh;overflow:auto;background:#0f172a;border:1px solid rgba(56,189,248,0.4);border-radius:14px;padding:14px;box-shadow:0 24px 64px rgba(0,0,0,0.65);">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:10px;flex-wrap:wrap;">
          <div style="min-width:0;">
            <div style="font-size:11px;font-weight:800;color:#38bdf8;text-transform:uppercase;letter-spacing:0.04em;">Pop-Out Route &amp; Telemetry</div>
            <div id="bpModalTitle" style="font-size:17px;font-weight:800;color:#f8fafc;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">Ride Map</div>
            <div id="bpModalSub" class="sub" style="font-size:12px;"></div>
          </div>
          <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;">
            <div id="bpModalToggleBar" style="display:flex;gap:4px;align-items:center;flex-wrap:wrap;"></div>
            <button type="button" id="bpExportGpxBtn" style="padding:6px 10px;font-size:12px;font-weight:700;border-radius:8px;border:1px solid rgba(34,197,94,0.45);background:rgba(34,197,94,0.14);color:#86efac;cursor:pointer;">GPX ↓</button>
            <button type="button" id="bpCloseModalBtn" style="padding:6px 11px;font-size:12px;font-weight:800;border-radius:8px;border:1px solid rgba(148,163,184,0.4);background:#1e293b;color:#f8fafc;cursor:pointer;">✕ Close</button>
          </div>
        </div>
        <div id="bpModalTelemetryGrid" style="display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:6px;margin-bottom:10px;"></div>
        <div style="position:relative;border-radius:10px;overflow:hidden;border:1px solid rgba(51,65,85,0.85);background:radial-gradient(circle at 30% 20%, #16243a 0%, #0b1322 70%);margin-bottom:10px;">
          <canvas id="bpModalMapCanvas" style="width:100%;height:380px;display:block;cursor:crosshair;"></canvas>
          <div id="bpModalMapEmpty" style="display:none;position:absolute;bottom:10px;right:10px;background:rgba(15,23,42,0.9);border:1px solid rgba(148,163,184,0.35);border-radius:999px;padding:4px 10px;font-size:11px;color:#cbd5e1;">Indoor / No GPS track</div>
        </div>
        <div style="background:#0b1322;border:1px solid rgba(51,65,85,0.75);border-radius:10px;padding:8px 10px;margin-bottom:10px;">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:6px;flex-wrap:wrap;">
            <span id="bpScrubReadout" style="font-size:12px;font-weight:700;color:#e2e8f0;">Scrub route or profile to inspect telemetry</span>
            <input id="bpScrubSlider" type="range" min="0" max="100" value="0" style="flex:1;min-width:160px;accent-color:#38bdf8;" />
          </div>
          <canvas id="bpModalProfileCanvas" style="width:100%;height:140px;display:block;border-radius:8px;"></canvas>
        </div>
        <div id="bpModalEffortCards" style="display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;"></div>
      </div>
    `;
    document.body.appendChild(modal);

    modal.addEventListener("click", (e) => {
      if (e.target === modal) closePopOutMap();
    });
    document.getElementById("bpCloseModalBtn")?.addEventListener("click", closePopOutMap);
    document.getElementById("bpExportGpxBtn")?.addEventListener("click", exportCurrentRideStreamGpx);

    const slider = document.getElementById("bpScrubSlider");
    if (slider) {
      slider.addEventListener("input", () => {
        const len = getStreamLength(lastStreamsData);
        if (!len) return;
        const pct = Number(slider.value) / 100;
        scrubIndex = Math.min(len - 1, Math.max(0, Math.round(pct * (len - 1))));
        renderModalVisuals();
      });
    }

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && modalOpen) closePopOutMap();
    });

    return modal;
  }

  function getStreamLength(streams) {
    if (!streams) return 0;
    return Math.max(
      streams.latlng?.length || 0,
      streams.watts?.length || 0,
      streams.altitude?.length || 0,
      streams.distance?.length || 0
    );
  }

  function exportCurrentRideStreamGpx() {
    const pts = extractValidLatLng(lastStreamsData);
    if (pts.length < 2) {
      if (typeof setStatus === "function") setStatus("No GPS stream available to export GPX");
      return;
    }
    const alt = Array.isArray(lastStreamsData?.altitude) ? lastStreamsData.altitude : [];
    const time = Array.isArray(lastStreamsData?.time) ? lastStreamsData.time : [];
    const name = String(lastRideObj?.name || "Intervals Ride").replace(/[<>&"']/g, "");
    const startMs = Date.parse(lastRideObj?.start_date_local || "") || Date.now();

    const trkpts = pts.map(([lat, lon], i) => {
      const ele = typeof alt[i] === "number" && Number.isFinite(alt[i]) ? `\n        <ele>${alt[i].toFixed(1)}</ele>` : "";
      const tOff = typeof time[i] === "number" && Number.isFinite(time[i]) ? time[i] * 1000 : i * 1000;
      const iso = new Date(startMs + tOff).toISOString();
      return `      <trkpt lat="${Number(lat).toFixed(6)}" lon="${Number(lon).toFixed(6)}">${ele}\n        <time>${iso}</time>\n      </trkpt>`;
    }).join("\n");

    const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="Coach Ana" xmlns="http://www.topografix.com/GPX/1/1">\n  <trk>\n    <name>${name}</name>\n    <trkseg>\n${trkpts}\n    </trkseg>\n  </trk>\n</gpx>`;
    const blob = new Blob([xml], { type: "application/gpx+xml" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${(lastRideObj?.id || "ride")}_map.gpx`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 2500);
    if (typeof setStatus === "function") setStatus(`Exported ${a.download}`);
  }

  function openPopOutMap() {
    const modal = ensurePopOutModal();
    modalOpen = true;
    modal.style.display = "flex";
    scrubIndex = -1;
    renderModalVisuals();
  }

  function closePopOutMap() {
    const modal = document.getElementById("bpMapModal");
    modalOpen = false;
    if (modal) modal.style.display = "none";
  }

  function ensureBestPowerUi() {
    const card = document.getElementById("rideDebriefCard");
    if (!card) return null;
    let wrap = document.getElementById("rideStreamWrap");
    if (!wrap) {
      wrap = document.createElement("div");
      wrap.id = "rideStreamWrap";
      wrap.style.cssText = "background:#0f172a;border:1px solid var(--border);border-radius:12px;padding:11px;margin-bottom:10px;";
      const zoneWrap = document.getElementById("postRideZoneWrap");
      if (zoneWrap && zoneWrap.parentNode === card) {
        card.insertBefore(wrap, zoneWrap);
      } else {
        card.appendChild(wrap);
      }
    }
    if (!wrap.dataset.v483) {
      wrap.dataset.v483 = "1";
      wrap.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:8px;flex-wrap:wrap;">
          <div>
            <div class="kpi-label" style="color:var(--accent);font-size:11px;">Ride Debrief · Best Power on Map</div>
            <div id="rideStreamSummary" class="sub" style="font-size:11px;color:var(--muted);">Loading streams...</div>
          </div>
          <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap;">
            <div id="bpToggleBar" style="display:flex;gap:4px;align-items:center;flex-wrap:wrap;"></div>
            <button type="button" id="bpPopOutBtn" style="padding:4px 9px;font-size:11px;font-weight:800;border-radius:7px;border:1px solid rgba(56,189,248,0.5);background:rgba(56,189,248,0.16);color:#7dd3fc;cursor:pointer;">Pop Out ↗</button>
          </div>
        </div>
        <div id="rideStreamNotice" class="sub" style="display:none;font-size:12px;color:var(--amber);margin-bottom:6px;"></div>
        <div id="bpTelemetryGrid" style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px;margin-bottom:8px;"></div>
        <div id="bpMapWrap" style="position:relative;border-radius:10px;overflow:hidden;border:1px solid rgba(51,65,85,0.8);background:radial-gradient(circle at 30% 20%, #16243a 0%, #0b1322 70%);margin-bottom:8px;">
          <canvas id="bpMapCanvas" style="width:100%;height:195px;display:block;cursor:pointer;"></canvas>
          <div id="bpMapEmptyBadge" style="display:none;position:absolute;bottom:8px;right:8px;background:rgba(15,23,42,0.88);border:1px solid rgba(148,163,184,0.35);border-radius:999px;padding:3px 9px;font-size:10.5px;color:#cbd5e1;">Indoor / No GPS track</div>
        </div>
        <canvas id="bpProfileCanvas" style="width:100%;height:116px;display:block;border-radius:8px;background:#0b1322;border:1px solid rgba(51,65,85,0.65);margin-bottom:8px;"></canvas>
        <div style="font-size:11.5px;font-weight:800;color:#e2e8f0;margin-bottom:6px;">Best Power Efforts <span style="color:var(--muted);font-weight:500;">(Intervals.icu Streams)</span></div>
        <div id="bpEffortCards" style="display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px;margin-bottom:8px;"></div>
        <div id="bpCoachNote" style="display:none;background:rgba(30,41,59,0.75);border:1px solid rgba(56,189,248,0.3);border-radius:10px;padding:8px 10px;font-size:12px;line-height:1.45;color:#e2e8f0;"></div>
      `;
      document.getElementById("bpPopOutBtn")?.addEventListener("click", openPopOutMap);
      document.getElementById("bpMapCanvas")?.addEventListener("dblclick", openPopOutMap);
    }
    return {
      wrap,
      summary: document.getElementById("rideStreamSummary"),
      toggleBar: document.getElementById("bpToggleBar"),
      notice: document.getElementById("rideStreamNotice"),
      telemetryGrid: document.getElementById("bpTelemetryGrid"),
      mapWrap: document.getElementById("bpMapWrap"),
      mapCanvas: document.getElementById("bpMapCanvas"),
      mapEmpty: document.getElementById("bpMapEmptyBadge"),
      profileCanvas: document.getElementById("bpProfileCanvas"),
      cards: document.getElementById("bpEffortCards"),
      coachNote: document.getElementById("bpCoachNote")
    };
  }

  function renderTogglePillsInto(container, efforts, onToggle) {
    if (!container) return;
    container.innerHTML = EFFORT_CONFIGS.map((cfg) => {
      const on = !!activeEffortFilter[cfg.key];
      const hasData = !!efforts[cfg.key];
      return `<button type="button" data-bp-key="${cfg.key}" style="padding:3px 8px;font-size:11px;font-weight:800;border-radius:6px;border:1px solid ${on ? cfg.border : "rgba(71,85,105,0.6)"};background:${on ? cfg.bg : "rgba(15,23,42,0.8)"};color:${on ? cfg.color : "#64748b"};opacity:${hasData ? 1 : 0.45};cursor:pointer;">${cfg.shortLabel}</button>`;
    }).join("");
    container.querySelectorAll("button[data-bp-key]").forEach((btn) => {
      btn.onclick = () => {
        const k = btn.getAttribute("data-bp-key");
        activeEffortFilter[k] = !activeEffortFilter[k];
        if (typeof onToggle === "function") onToggle();
      };
    });
  }

  function extractValidLatLng(streams) {
    const raw = Array.isArray(streams?.latlng) ? streams.latlng : [];
    const pts = [];
    for (const p of raw) {
      if (!Array.isArray(p) || p.length < 2) continue;
      const lat = Number(p[0]), lng = Number(p[1]);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
      if (Math.abs(lat) < 0.001 && Math.abs(lng) < 0.001) continue;
      pts.push([lat, lng]);
    }
    return pts;
  }

  function drawMapOnCanvas(canvas, emptyBadge, streams, efforts, activeIdx = -1, isLarge = false) {
    if (!canvas) return;
    const pts = extractValidLatLng(streams);

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = canvas.getBoundingClientRect();
    const cssW = Math.max(260, Math.floor(rect.width || canvas.clientWidth || 520));
    const cssH = Math.max(isLarge ? 260 : 150, Math.floor(rect.height || canvas.clientHeight || (isLarge ? 380 : 195)));
    canvas.width = cssW * dpr;
    canvas.height = cssH * dpr;
    const ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cssW, cssH);

    ctx.strokeStyle = "rgba(56,189,248,0.08)";
    ctx.lineWidth = 1;
    for (let x = 20; x < cssW; x += 34) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, cssH); ctx.stroke(); }
    for (let y = 20; y < cssH; y += 34) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(cssW, y); ctx.stroke(); }

    if (pts.length < 5) {
      if (emptyBadge) emptyBadge.style.display = "block";
      ctx.fillStyle = "rgba(148,163,184,0.72)";
      ctx.font = "600 12px -apple-system, BlinkMacSystemFont, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("No GPS route data for this ride — effort profile shown below", cssW / 2, cssH / 2 + 4);
      return;
    }
    if (emptyBadge) emptyBadge.style.display = "none";

    let minLat = Infinity, maxLat = -Infinity, minLng = Infinity, maxLng = -Infinity;
    for (const [lat, lng] of pts) {
      if (lat < minLat) minLat = lat;
      if (lat > maxLat) maxLat = lat;
      if (lng < minLng) minLng = lng;
      if (lng > maxLng) maxLng = lng;
    }
    const pad = isLarge ? 38 : 28;
    const latSpan = Math.max(1e-5, maxLat - minLat);
    const lngSpan = Math.max(1e-5, maxLng - minLng);
    const cosLat = Math.cos(((minLat + maxLat) / 2) * Math.PI / 180);
    const scale = Math.min((cssW - pad * 2) / (lngSpan * cosLat), (cssH - pad * 2) / latSpan);
    const offX = (cssW - lngSpan * cosLat * scale) / 2;
    const offY = (cssH - latSpan * scale) / 2;

    const toXY = (p) => [
      offX + (p[1] - minLng) * cosLat * scale,
      cssH - (offY + (p[0] - minLat) * scale)
    ];

    ctx.beginPath();
    pts.forEach((p, i) => {
      const [x, y] = toXY(p);
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    });
    ctx.strokeStyle = "rgba(125,211,252,0.58)";
    ctx.lineWidth = isLarge ? 4 : 3;
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    ctx.stroke();

    const denom = Math.max(1, (streams.watts?.length || pts.length) - 1);
    const labels = [];
    for (const cfg of [...EFFORT_CONFIGS].reverse()) {
      const eff = efforts[cfg.key];
      if (!eff || !activeEffortFilter[cfg.key]) continue;
      const s = Math.min(pts.length - 1, Math.floor((eff.startIdx / denom) * (pts.length - 1)));
      const e = Math.min(pts.length - 1, Math.floor((eff.endIdx / denom) * (pts.length - 1)));
      ctx.beginPath();
      for (let i = s; i <= e; i++) {
        const [x, y] = toXY(pts[i]);
        if (i === s) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = cfg.color;
      ctx.lineWidth = isLarge ? 6.5 : 5;
      ctx.stroke();

      const mid = pts[Math.floor((s + e) / 2)];
      const [mx, my] = toXY(mid);
      ctx.beginPath();
      ctx.arc(mx, my, isLarge ? 6.5 : 5.5, 0, Math.PI * 2);
      ctx.fillStyle = cfg.color;
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = "#0b1120";
      ctx.stroke();

      labels.push({ cfg, eff, mx, my });
    }

    // Start & Finish pins
    const [sx, sy] = toXY(pts[0]);
    const [ex, ey] = toXY(pts[pts.length - 1]);
    ctx.beginPath(); ctx.arc(sx, sy, 5, 0, Math.PI * 2); ctx.fillStyle = "#22c55e"; ctx.fill();
    ctx.beginPath(); ctx.arc(ex, ey, 5, 0, Math.PI * 2); ctx.fillStyle = "#ef4444"; ctx.fill();

    // Scrub marker
    if (activeIdx >= 0) {
      const pIdx = Math.min(pts.length - 1, Math.floor((activeIdx / Math.max(1, getStreamLength(streams) - 1)) * (pts.length - 1)));
      const [px, py] = toXY(pts[pIdx]);
      ctx.beginPath();
      ctx.arc(px, py, 8.5, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(255,255,255,0.25)";
      ctx.fill();
      ctx.beginPath();
      ctx.arc(px, py, 5, 0, Math.PI * 2);
      ctx.fillStyle = "#ffffff";
      ctx.fill();
    }

    const placed = [];
    ctx.font = "700 10.5px -apple-system, BlinkMacSystemFont, sans-serif";
    for (const item of labels) {
      const text = `${item.cfg.shortLabel}: ${item.eff.watts} W`;
      const tw = ctx.measureText(text).width + 12;
      const th = 18;
      let bx = Math.min(cssW - tw - 6, Math.max(6, item.mx - tw / 2));
      let by = item.my < 36 ? item.my + 10 : item.my - 26;
      by = Math.min(cssH - th - 6, Math.max(6, by));

      let guard = 0;
      while (guard++ < 8 && placed.some((r) => !(bx + tw < r.x || bx > r.x + r.w || by + th < r.y || by > r.y + r.h))) {
        by = by + th + 6 <= cssH - 6 ? by + th + 6 : Math.max(6, by - (th + 6));
      }
      placed.push({ x: bx, y: by, w: tw, h: th });

      ctx.fillStyle = "rgba(15,23,42,0.94)";
      ctx.strokeStyle = item.cfg.border;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.roundRect ? ctx.roundRect(bx, by, tw, th, 5) : ctx.rect(bx, by, tw, th);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = item.cfg.color;
      ctx.textAlign = "left";
      ctx.fillText(text, bx + 6, by + 12.5);
    }
  }

  function drawProfileOnCanvas(canvas, streams, efforts, activeIdx = -1) {
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = canvas.getBoundingClientRect();
    const cssW = Math.max(260, Math.floor(rect.width || canvas.clientWidth || 520));
    const cssH = Math.max(90, Math.floor(rect.height || canvas.clientHeight || 116));
    canvas.width = cssW * dpr;
    canvas.height = cssH * dpr;
    const ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cssW, cssH);

    const watts = Array.isArray(streams?.watts) ? streams.watts : [];
    const alt = Array.isArray(streams?.altitude) ? streams.altitude : [];
    const hasAlt = alt.some((v) => typeof v === "number" && Number.isFinite(v));
    const hasWatts = watts.some((v) => typeof v === "number" && v > 0);
    if (!hasAlt && !hasWatts) return;

    const pad = { l: 8, r: 8, t: 10, b: 20 };
    const plotW = cssW - pad.l - pad.r;
    const plotH = cssH - pad.t - pad.b;

    const drawLine = (arr, color, fill, lw) => {
      let min = Infinity, max = -Infinity;
      for (const v of arr) { if (typeof v === "number" && Number.isFinite(v)) { if (v < min) min = v; if (v > max) max = v; } }
      if (!Number.isFinite(min) || !Number.isFinite(max)) return;
      if (max === min) max = min + 1;
      const step = Math.max(1, Math.floor(arr.length / 260));
      ctx.beginPath();
      let started = false, fx = pad.l, lx = pad.l;
      for (let i = 0; i < arr.length; i += step) {
        const v = arr[i];
        if (typeof v !== "number" || !Number.isFinite(v)) continue;
        const x = pad.l + (i / Math.max(1, arr.length - 1)) * plotW;
        const y = pad.t + plotH - ((v - min) / (max - min)) * plotH;
        if (!started) { ctx.moveTo(x, y); fx = x; started = true; } else ctx.lineTo(x, y);
        lx = x;
      }
      ctx.strokeStyle = color;
      ctx.lineWidth = lw;
      ctx.stroke();
      if (fill) {
        ctx.lineTo(lx, pad.t + plotH);
        ctx.lineTo(fx, pad.t + plotH);
        ctx.closePath();
        ctx.fillStyle = fill;
        ctx.fill();
      }
    };

    const n = Math.max(1, (hasWatts ? watts.length : alt.length) - 1);
    const activeMarkers = [];
    for (const cfg of EFFORT_CONFIGS) {
      const eff = efforts[cfg.key];
      if (!eff || !activeEffortFilter[cfg.key]) continue;
      const x1 = pad.l + (eff.startIdx / n) * plotW;
      const x2 = pad.l + (eff.endIdx / n) * plotW;
      ctx.fillStyle = cfg.bg;
      ctx.fillRect(x1, pad.t, Math.max(3, x2 - x1), plotH);
      const xm = (x1 + x2) / 2;
      ctx.strokeStyle = cfg.color;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(xm, pad.t);
      ctx.lineTo(xm, pad.t + plotH);
      ctx.stroke();
      activeMarkers.push({ cfg, xm });
    }

    if (hasAlt) drawLine(alt, "rgba(148,163,184,0.7)", "rgba(148,163,184,0.16)", 1.35);
    if (hasWatts) drawLine(watts, "rgba(56,189,248,0.88)", "rgba(56,189,248,0.10)", 1.15);

    if (activeIdx >= 0) {
      const sx = pad.l + (activeIdx / Math.max(1, getStreamLength(streams) - 1)) * plotW;
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(sx, pad.t);
      ctx.lineTo(sx, pad.t + plotH);
      ctx.stroke();
    }

    activeMarkers.sort((a, b) => a.xm - b.xm);
    let lastRight = -Infinity;
    ctx.font = "700 9.5px -apple-system, BlinkMacSystemFont, sans-serif";
    for (const m of activeMarkers) {
      const w = ctx.measureText(m.cfg.shortLabel).width + 6;
      let x = Math.min(cssW - pad.r - w / 2, Math.max(pad.l + w / 2, m.xm));
      if (x - w / 2 < lastRight + 3) x = lastRight + 3 + w / 2;
      lastRight = x + w / 2;
      ctx.fillStyle = m.cfg.color;
      ctx.textAlign = "center";
      ctx.fillText(m.cfg.shortLabel, x, cssH - 4);
    }
  }

  function renderEffortCardsInto(container, efforts) {
    if (!container) return;
    container.innerHTML = EFFORT_CONFIGS.map((cfg) => {
      const eff = efforts[cfg.key];
      if (!eff) {
        return `<div style="background:rgba(15,23,42,0.85);border:1px solid rgba(51,65,85,0.6);border-radius:9px;padding:7px 6px;">
          <div style="font-size:10px;color:#64748b;font-weight:700;">${cfg.label}</div>
          <div style="font-size:14px;font-weight:800;color:#475569;">--</div>
          <div style="font-size:9.5px;color:#475569;">N/A</div>
        </div>`;
      }
      const kmTxt = eff.km != null ? `at km ${eff.km.toFixed(1)}` : "Peak window";
      return `<div style="background:${cfg.bg};border:1px solid ${cfg.border};border-radius:9px;padding:7px 6px;">
        <div style="font-size:10px;color:${cfg.color};font-weight:700;">${cfg.label}</div>
        <div style="font-size:15px;font-weight:900;color:#f8fafc;line-height:1.15;">${eff.watts} W</div>
        <div style="font-size:10px;color:#cbd5e1;">${eff.wkg.toFixed(2)} W/kg</div>
        <div style="font-size:9.5px;color:#94a3b8;margin-top:2px;">${kmTxt}</div>
      </div>`;
    }).join("");
  }

  function renderCoachNote(ui, ride, efforts) {
    if (!ui.coachNote) return;
    const e5m = efforts["5m"];
    const e20m = efforts["20m"];
    const e5s = efforts["5s"];
    if (!e5m && !e20m && !e5s) {
      ui.coachNote.style.display = "none";
      return;
    }
    const name = ride?.name || "this ride";
    let msg = "";
    if (e5m) {
      msg = `Your best 5-minute effort on ${name} was ${e5m.watts} W (${e5m.wkg.toFixed(2)} W/kg)${e5m.km != null ? ` around km ${e5m.km.toFixed(1)}` : ""}.`;
      if (e20m) msg += ` You also held ${e20m.watts} W (${e20m.wkg.toFixed(2)} W/kg) for 20 minutes.`;
    } else if (e5s) {
      msg = `Peak sprint power hit ${e5s.watts} W (${e5s.wkg.toFixed(2)} W/kg)${e5s.km != null ? ` at km ${e5s.km.toFixed(1)}` : ""}.`;
    }
    ui.coachNote.innerHTML = `<strong style="color:#38bdf8;">Coach Ana:</strong> "${msg}"`;
    ui.coachNote.style.display = "block";
  }

  function renderModalVisuals() {
    if (!modalOpen) return;
    const meta = computeMapTelemetry(lastStreamsData, lastRideObj);
    const titleEl = document.getElementById("bpModalTitle");
    const subEl = document.getElementById("bpModalSub");
    const gridEl = document.getElementById("bpModalTelemetryGrid");
    const toggleEl = document.getElementById("bpModalToggleBar");
    const cardsEl = document.getElementById("bpModalEffortCards");
    const mapCanvas = document.getElementById("bpModalMapCanvas");
    const mapEmpty = document.getElementById("bpModalMapEmpty");
    const profCanvas = document.getElementById("bpModalProfileCanvas");
    const scrubEl = document.getElementById("bpScrubReadout");

    if (titleEl) titleEl.textContent = lastRideObj?.name || "Ride Map";
    if (subEl) {
      const dateStr = String(lastRideObj?.start_date_local || "").slice(0, 16).replace("T", " ");
      const coords = meta.startPt ? `Start ${meta.startPt[0].toFixed(4)}, ${meta.startPt[1].toFixed(4)}` : "Indoor / No GPS";
      subEl.textContent = [dateStr, coords].filter(Boolean).join(" • ");
    }
    if (gridEl) gridEl.innerHTML = renderTelemetryStripHtml(meta);
    renderTogglePillsInto(toggleEl, lastBestEfforts, () => {
      renderAllVisuals(lastStreamsData, lastRideObj, lastBestEfforts);
    });
    drawMapOnCanvas(mapCanvas, mapEmpty, lastStreamsData, lastBestEfforts, scrubIndex, true);
    drawProfileOnCanvas(profCanvas, lastStreamsData, lastBestEfforts, scrubIndex);
    renderEffortCardsInto(cardsEl, lastBestEfforts);

    const len = getStreamLength(lastStreamsData);
    if (scrubEl && len > 0) {
      const idx = scrubIndex >= 0 ? Math.min(len - 1, scrubIndex) : 0;
      const km = Array.isArray(lastStreamsData?.distance) && lastStreamsData.distance[idx] != null
        ? (Number(lastStreamsData.distance[idx]) / 1000).toFixed(1) + " km"
        : "--";
      const ele = Array.isArray(lastStreamsData?.altitude) && typeof lastStreamsData.altitude[idx] === "number"
        ? Math.round(lastStreamsData.altitude[idx]) + " m"
        : "--";
      const w = Array.isArray(lastStreamsData?.watts) && typeof lastStreamsData.watts[idx] === "number"
        ? Math.round(lastStreamsData.watts[idx]) + " W"
        : "--";
      const hr = Array.isArray(lastStreamsData?.heartrate) && typeof lastStreamsData.heartrate[idx] === "number"
        ? Math.round(lastStreamsData.heartrate[idx]) + " bpm"
        : "--";
      const cad = Array.isArray(lastStreamsData?.cadence) && typeof lastStreamsData.cadence[idx] === "number"
        ? Math.round(lastStreamsData.cadence[idx]) + " rpm"
        : "--";
      scrubEl.textContent = scrubIndex >= 0
        ? `${km} • ${ele} • ${w} • ${hr} • ${cad}`
        : "Scrub route or profile to inspect telemetry";
    }
  }

  function renderAllVisuals(streams, ride, efforts) {
    const ui = ensureBestPowerUi();
    if (!ui) return;
    const meta = computeMapTelemetry(streams, ride);
    renderTogglePillsInto(ui.toggleBar, efforts, () => {
      renderAllVisuals(lastStreamsData, lastRideObj, lastBestEfforts);
    });
    if (ui.telemetryGrid) {
      ui.telemetryGrid.innerHTML = [
        { label: "Distance", val: meta.distKm > 0 ? `${meta.distKm.toFixed(1)} km` : "--", color: "#f8fafc" },
        { label: "Ascent", val: meta.ascentM > 0 ? `${meta.ascentM.toLocaleString()} m` : "--", color: "#22c55e" },
        { label: "Elev Range", val: (meta.minEle != null && meta.maxEle != null) ? `${meta.minEle}–${meta.maxEle}m` : "--", color: "#cbd5e1" }
      ].map((it) => `
        <div style="background:#0b1322;border:1px solid rgba(51,65,85,0.75);border-radius:8px;padding:6px 7px;">
          <div style="font-size:9.5px;color:#94a3b8;text-transform:uppercase;letter-spacing:0.03em;">${it.label}</div>
          <div style="font-size:12.5px;font-weight:800;color:${it.color};margin-top:1px;">${it.val}</div>
        </div>
      `).join("");
    }
    drawMapOnCanvas(ui.mapCanvas, ui.mapEmpty, streams, efforts, -1, false);
    drawProfileOnCanvas(ui.profileCanvas, streams, efforts, -1);
    renderEffortCardsInto(ui.cards, efforts);
    renderCoachNote(ui, ride, efforts);
    if (ui.summary) {
      const pts = getStreamLength(streams);
      const tag = meta.hasGps ? "GPS" : "Indoor";
      ui.summary.textContent = [
        meta.distKm > 0 ? `${meta.distKm.toFixed(1)} km` : "",
        pts ? `${pts.toLocaleString()} pts` : "",
        tag
      ].filter(Boolean).join(" • ") || "Loaded";
    }
    if (modalOpen) renderModalVisuals();
  }

  async function loadDebriefStreamsForRide(ride) {
    const ui = ensureBestPowerUi();
    lastRideObj = ride;
    scrubIndex = -1;
    if (!ride || !ride.id) {
      if (ui && ui.summary) ui.summary.textContent = "No ride selected";
      if (ui && ui.notice) { ui.notice.textContent = "No power stream available."; ui.notice.style.display = "block"; }
      return;
    }
    if (ui && ui.summary) ui.summary.textContent = "Loading streams...";
    if (ui && ui.notice) ui.notice.style.display = "none";
    try {
      const streams = await fetchActivityStreams(ride.id);
      lastStreamsData = streams;
      const hasWatts = Array.isArray(streams?.watts) && streams.watts.some((v) => typeof v === "number" && v > 0);
      if (!hasWatts && ui && ui.notice) {
        ui.notice.textContent = "No power stream available for this ride.";
        ui.notice.style.display = "block";
      }
      const weightKg = getRiderWeightKg();
      lastBestEfforts = computeBestEfforts(streams, weightKg);
      renderAllVisuals(streams, ride, lastBestEfforts);
    } catch (err) {
      if (ui && ui.summary) ui.summary.textContent = "Stream unavailable";
      if (ui && ui.notice) {
        ui.notice.textContent = "Stream fetch failed: " + (err && err.message ? err.message : String(err));
        ui.notice.style.display = "block";
      }
    }
  }

  function installHooks() {
    if (typeof renderRidesTab === "function" && !renderRidesTab.__streamsHooked) {
      const orig = renderRidesTab;
      renderRidesTab = function (...args) {
        const res = orig.apply(this, args);
        const rides = Array.isArray(cachedRides) ? cachedRides : [];
        const ride = rides.find((r) => String(r.id) === String(selectedDebriefRideId)) || rides[0] || null;
        loadDebriefStreamsForRide(ride);
        return res;
      };
      renderRidesTab.__streamsHooked = true;
      window.renderRidesTab = renderRidesTab;
    }
    if (typeof selectDebriefRide === "function" && !selectDebriefRide.__streamsHooked) {
      const origSel = selectDebriefRide;
      selectDebriefRide = function (activityId, ...rest) {
        const res = origSel.call(this, activityId, ...rest);
        const rides = Array.isArray(cachedRides) ? cachedRides : [];
        const ride = rides.find((r) => String(r.id) === String(activityId)) || null;
        if (ride) loadDebriefStreamsForRide(ride);
        return res;
      };
      selectDebriefRide.__streamsHooked = true;
      window.selectDebriefRide = selectDebriefRide;
    }
  }

  window.fetchActivityStreams = fetchActivityStreams;
  window.loadDebriefStreamsForRide = loadDebriefStreamsForRide;
  window.openPopOutMap = openPopOutMap;
  window.closePopOutMap = closePopOutMap;
  if (typeof window.getSelectedDebriefRide !== 'function') window.getSelectedDebriefRide = getSelectedDebriefRide;

  installHooks();
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => {
      installHooks();
      ensureBestPowerUi();
    });
  } else {
    ensureBestPowerUi();
  }
})();
