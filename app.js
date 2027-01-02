if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("./sw.js?v=486").then(reg => reg.update()).catch(() => {});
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
        let skippedChanged = false;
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
            skippedChanged = true;
          }
        });
        if (skippedChanged) {
          localStorage.setItem("icu_skipped_plan_dates_v1", JSON.stringify(skippedPlanDates || {}));
        }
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
          renderMallorcaTab();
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
      return latestWithW ? Number(latestWithW.weight) : 86.5;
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
      // Intervals.icu UI eFTP uses FastFitness.Tips (FFT_CURVES) or Morton 3-param (MORTON_3P / MS_3P)
      // rather than MS_2P (which gave 215W instead of 255W).
      const preferredOrder = [/FFT_CURVES/i, /MORTON_?3P/i, /MS_?3P/i, /3P/i, /EFTP/i];
      for (const rx of preferredOrder) {
        const hit = models.find(m => rx.test(String(m.type || "")));
        if (hit && Number(hit.ftp ?? hit.eftp ?? hit.criticalPower ?? hit.cp) >= 80) return hit;
      }
      // Otherwise prefer any non-MS_2P model with a valid ftp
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

      // Pick Intervals.icu's preferred power model (FFT_CURVES / Morton 3P) over MS_2P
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
          const typeCounts = dedupedYtd.reduce((acc, a) => {
            const t = a?.type || "(none)";
            acc[t] = (acc[t] || 0) + 1;
            return acc;
          }, {});
          console.log("[YTD Debug]", {
            fetchedTotal: ytdActivities.length,
            dedupedTotal: dedupedYtd.length,
            ridesMatched: ytdRides.length,
            typeCounts,
            updatedAt: new Date().toISOString()
          });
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

    function hydrateCachedData() {
      try {
        cachedWellness = safeJsonParse(localStorage.getItem("icu_cache_wellness") || "[]");
        cachedRides = safeJsonParse(localStorage.getItem("icu_cache_rides") || "[]");
        cachedYtdStats = safeJsonParse(localStorage.getItem("icu_cache_ytd_stats") || "null");
        cachedUpcoming = safeJsonParse(localStorage.getItem("icu_cache_upcoming") || "[]");
        cachedAllUpcomingEvents = safeJsonParse(localStorage.getItem("icu_cache_all_events") || "[]");
        if (!cachedAllUpcomingEvents.length && cachedUpcoming.length) cachedAllUpcomingEvents = [...cachedUpcoming];
        cachedWorkoutLibrary = safeJsonParse(localStorage.getItem("icu_cache_workout_library") || "[]");
        recommended7DayPlan = safeJsonParse(localStorage.getItem("icu_rec_7day_plan_v1") || "{}");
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

      renderAll();
    }

    // ============================================================
    // MAIN RENDER PIPELINE
    // ============================================================
    function renderAll() {
      renderOverviewKpis();
      renderOverviewSnapshots();
      renderPowerProfileCard();
        if (typeof renderScienceAiBar === "function") renderScienceAiBar();
      renderNutritionCard();
      drawTrendChart();
      drawDailyLoadChart();
      renderMallorcaTab();
      renderLocalAndTopClimbs();
      renderWorkoutBuilderState();
      renderUpcomingWorkouts();
      renderRidesTab();
      render7DayCalendar();
    }


    function buildPowerRadarSvg(prof, allTimeProf = null) {
      const axes = [
        { key: "5s",  label: "5s",  max: 20.0 },
        { key: "1m",  label: "1m",  max: 10.0 },
        { key: "4m",  label: "4m",  max: 6.5 },
        { key: "8m",  label: "8m",  max: 5.5 },
        { key: "20m", label: "20m", max: 5.0 }
      ];
      const size = 270;
      const cx = size / 2;
      const cy = size / 2 + 4;
      const r = 86;
      const levels = 4;
      const n = axes.length;
      const angleFor = i => (Math.PI * 2 * i) / n - Math.PI / 2;
      const pt = (i, ratio) => {
        const a = angleFor(i);
        return [cx + Math.cos(a) * r * ratio, cy + Math.sin(a) * r * ratio];
      };

      const hasAllTime = Boolean(
        allTimeProf && allTimeProf.peaks && axes.some(ax => Number(allTimeProf.peaks?.[ax.key]?.wkg || 0) > 0)
      );

      let rings = "";
      for (let l = 1; l <= levels; l++) {
        const pts = axes.map((_, i) => pt(i, l / levels).join(",")).join(" ");
        rings += `<polygon points="${pts}" fill="none" stroke="rgba(148,163,184,0.22)" stroke-width="1"/>`;
      }

      let spokes = "";
      let labels = "";
      axes.forEach((ax, i) => {
        const [x, y] = pt(i, 1);
        const [lx, ly] = pt(i, 1.24);
        const val = Number(prof?.peaks?.[ax.key]?.wkg || 0);
        const atVal = Number(allTimeProf?.peaks?.[ax.key]?.wkg || 0);
        spokes += `<line x1="${cx}" y1="${cy}" x2="${x}" y2="${y}" stroke="rgba(148,163,184,0.22)" stroke-width="1"/>`;
        labels += `
          <text x="${lx.toFixed(1)}" y="${(ly - (hasAllTime ? 8 : 4)).toFixed(1)}" text-anchor="middle" fill="#f8fafc" font-size="13.5" font-weight="700">${ax.label}</text>
          <text x="${lx.toFixed(1)}" y="${(ly + (hasAllTime ? 5 : 10)).toFixed(1)}" text-anchor="middle" fill="${ax.key === "4m" ? "#22c55e" : "#38bdf8"}" font-size="12" font-weight="800">${val > 0 ? val.toFixed(2) : "--"}</text>
          ${hasAllTime && atVal > 0 ? `<text x="${lx.toFixed(1)}" y="${(ly + 17).toFixed(1)}" text-anchor="middle" fill="#f59e0b" font-size="10.5" font-weight="700">AT ${atVal.toFixed(2)}</text>` : ""}
        `;
      });

      let allTimePolySvg = "";
      if (hasAllTime) {
        const atPts = axes.map((ax, i) => {
          const val = Number(allTimeProf?.peaks?.[ax.key]?.wkg || 0);
          const ratio = Math.max(0.06, Math.min(1, val / ax.max));
          return pt(i, ratio);
        });
        const atPolyPoints = atPts.map(p => p.map(v => v.toFixed(1)).join(",")).join(" ");
        const atDots = atPts.map(([x, y]) =>
          `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="2.8" fill="#f59e0b" stroke="#0f172a" stroke-width="1.2"/>`
        ).join("");
        allTimePolySvg = `
          <polygon points="${atPolyPoints}" fill="rgba(245,158,11,0.12)" stroke="#f59e0b" stroke-width="1.8" stroke-dasharray="4 3" stroke-linejoin="round"/>
          ${atDots}
        `;
      }

      const dataPts = axes.map((ax, i) => {
        const val = Number(prof?.peaks?.[ax.key]?.wkg || 0);
        const ratio = Math.max(0.06, Math.min(1, val / ax.max));
        return pt(i, ratio);
      });
      const polyPoints = dataPts.map(p => p.map(v => v.toFixed(1)).join(",")).join(" ");
      const dots = dataPts.map(([x, y], i) => {
        const col = axes[i].key === "4m" ? "#22c55e" : "#38bdf8";
        return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="3.8" fill="${col}" stroke="#0f172a" stroke-width="1.5"/>`;
      }).join("");

      return `
        <svg viewBox="0 0 ${size} ${size}" style="width:100%; max-width:310px; height:auto; display:block; margin:2px auto 6px; overflow:visible;">
          <defs>
            <radialGradient id="powerRadarFill" cx="50%" cy="50%" r="55%">
              <stop offset="0%" stop-color="#38bdf8" stop-opacity="0.45"/>
              <stop offset="100%" stop-color="#22c55e" stop-opacity="0.16"/>
            </radialGradient>
          </defs>
          ${rings}
          ${spokes}
          ${allTimePolySvg}
          <polygon points="${polyPoints}" fill="url(#powerRadarFill)" stroke="#38bdf8" stroke-width="2" stroke-linejoin="round"/>
          ${dots}
          ${labels}
        </svg>
      `;
    }

    function renderPowerProfileCard() {
      const host = document.getElementById("powerProfileCard");
      if (!host) return;
      const wt = getLatestWeight();
      const prof = get42dPowerProfile(wt);
      const allTimeProf = getAllTimePowerProfile(wt);
      if (!prof || !prof.peaks || !Object.keys(prof.peaks).length) {
        host.innerHTML = "";
        return;
      }

      const order = ["5s", "1m", "4m", "8m", "20m"];
      const validKeys = order.filter(k => prof.peaks[k]);
      const hasAllTime = Boolean(allTimeProf && allTimeProf.peaks && validKeys.some(k => allTimeProf.peaks[k]));
      const cells = validKeys.map((k, idx) => {
        const p = prof.peaks[k];
        const at = allTimeProf?.peaks?.[k];
        const highlight = k === "4m" ? "color:var(--green);" : "color:var(--text);";
        const borderRight = idx < validKeys.length - 1 ? "border-right:1px solid rgba(51,65,85,0.55);" : "";
        const atLine = at ? `<div class="sub" style="font-size:10.5px; color:#f59e0b; font-weight:700; margin-top:2px;">AT ${at.watts}W</div>` : "";
        return `
          <div style="padding:7px 4px; text-align:center; ${borderRight}">
            <div class="sub" style="font-size:12px; font-weight:700; color:#e2e8f0;">${escapeHtml(k)}</div>
            <div style="font-size:16px; font-weight:800; ${highlight}">${p.watts}W</div>
            <div class="sub" style="font-size:12px; color:#cbd5e1;">${p.wkg.toFixed(2)} W/kg</div>
            ${atLine}
          </div>
        `;
      }).join("");

      const gap = prof.gapTo5Wkg4m;
      const gapBadge = gap
        ? `<span class="sub" style="color:${gap.wkgGap <= 0 ? "var(--green)" : "var(--amber)"}; font-weight:700;">4m 5.0 W/kg Gap: ${gap.wkgGap <= 0 ? "Target Hit!" : (gap.wkgGap > 0 ? "+" : "-") + Math.abs(gap.wkgGap).toFixed(2) + " W/kg"}</span>`
        : "";

      const legend = `
        <div style="display:flex; justify-content:center; gap:14px; margin-bottom:6px; font-size:11px; color:#cbd5e1;">
          <span style="display:inline-flex; align-items:center; gap:5px;">
            <span style="width:12px; height:3px; border-radius:2px; background:#38bdf8; display:inline-block;"></span>42d Best
          </span>
          ${hasAllTime ? `
          <span style="display:inline-flex; align-items:center; gap:5px;">
            <span style="width:12px; border-top:2px dashed #f59e0b; display:inline-block;"></span>All-Time Best
          </span>` : ""}
        </div>
      `;

      host.innerHTML = `
        <div class="card" style="padding:11px 12px;">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:4px;">
            <div class="kpi-label">Power Profile · 42d${hasAllTime ? " vs All-Time" : ""}</div>
            ${gapBadge}
          </div>
          ${buildPowerRadarSvg(prof, allTimeProf)}
          ${legend}
          <div style="display:grid; grid-template-columns:repeat(${validKeys.length}, 1fr); background:#0f172a; border:1px solid var(--border); border-radius:10px; overflow:hidden;">
            ${cells}
          </div>
        </div>
      `;
    }

    function renderOverviewKpis() {
      const latest = (Array.isArray(cachedWellness) && cachedWellness.length) ? (cachedWellness[cachedWellness.length - 1] || {}) : {};
      const ctl = latest.ctl != null ? Math.round(latest.ctl) : null;
      const atl = latest.atl != null ? Math.round(latest.atl) : null;
      const tsb = (ctl != null && atl != null) ? Math.round(ctl - atl) : null;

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

      const atlEl = document.getElementById("atlVal");
      const atlTag = document.getElementById("atlTag");
      if (atlEl && atlTag) {
        if (atl != null) {
          atlEl.textContent = String(atl);
          atlTag.textContent = ctl != null ? `CTL ${ctl}` : "7d load";
        } else {
          atlEl.textContent = "--";
          atlTag.textContent = "--";
        }
      }

      const ftp = Number(getEffectiveFtp()) || DEFAULT_FTP;
      const wt = getLatestWeight();
      document.getElementById("ftpKpiVal").textContent = `${ftp}W`;
      document.getElementById("ftpWkgTag").textContent = `${(ftp / wt).toFixed(2)} W/kg`;

      const lastW = [...cachedWellness].reverse().find(w => w.weight > 0);
      document.getElementById("weightVal").textContent = lastW ? `${Number(lastW.weight).toFixed(1)} kg` : "--";
      document.getElementById("weightTag").textContent = lastW
        ? (lastW.weight > TARGET_WEIGHT
            ? `-${(lastW.weight - TARGET_WEIGHT).toFixed(1)} kg → ${TARGET_WEIGHT} kg`
            : `${(lastW.weight - TARGET_WEIGHT).toFixed(1)} kg → ${TARGET_WEIGHT} kg`)
        : `Target ${TARGET_WEIGHT} kg`;

      const lastSleep = [...cachedWellness].reverse().find(w => w.sleepSecs > 0);
      document.getElementById("sleepVal").textContent = lastSleep ? fmtSleep(lastSleep.sleepSecs) : "--";
      document.getElementById("sleepTag").textContent = lastSleep?.sleepScore ? `Score ${lastSleep.sleepScore}` : "last night";

      const lastHrv = [...cachedWellness].reverse().find(w => w.hrv > 0);
      document.getElementById("hrvVal").textContent = lastHrv ? Math.round(lastHrv.hrv) : "--";

      drawSparkline("spSleep", cachedWellness.map(w => w.sleepSecs ? w.sleepSecs / 3600 : null), "#60a5fa");
      drawSparkline("spHrv", cachedWellness.map(w => w.hrv ?? null), "#22c55e");
    }

    function drawSparkline(canvasId, values, color) {
      const canvas = document.getElementById(canvasId);
      if (!canvas) return;
      const pts = values.map((v, i) => ({ v, i })).filter(p => p.v != null && !isNaN(p.v));
      const dpr = window.devicePixelRatio || 1;
      const rect = canvas.getBoundingClientRect();
      const w = Math.max(80, rect.width || 140);
      const h = Math.max(22, rect.height || 26);
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      const ctx = canvas.getContext("2d");
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, w, h);

      if (pts.length < 2) return;
      const min = Math.min(...pts.map(p => p.v));
      const max = Math.max(...pts.map(p => p.v));
      const span = max - min || 1;

      const coords = pts.map(p => ({
        x: (p.i / Math.max(1, values.length - 1)) * (w - 6) + 3,
        y: h - 5 - ((p.v - min) / span) * (h - 10)
      }));
      const grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, `${color}33`);
      grad.addColorStop(1, `${color}00`);
      ctx.beginPath();
      coords.forEach((c, idx) => idx === 0 ? ctx.moveTo(c.x, c.y) : ctx.lineTo(c.x, c.y));
      ctx.lineTo(coords[coords.length - 1].x, h - 1);
      ctx.lineTo(coords[0].x, h - 1);
      ctx.closePath();
      ctx.fillStyle = grad;
      ctx.fill();

      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      coords.forEach((c, idx) => idx === 0 ? ctx.moveTo(c.x, c.y) : ctx.lineTo(c.x, c.y));
      ctx.stroke();
    }

    function getRideEnergyKj(ride) {
      if (!ride) return 0;
      if (ride.kj != null) return Math.round(Number(ride.kj) || 0);
      if (ride.icu_joules) return Math.round(Number(ride.icu_joules) / 1000);
      const avgW = Number(ride.average_watts) || 0;
      const secs = Number(ride.moving_time) || 0;
      return avgW > 0 && secs > 0 ? Math.round((avgW * secs) / 1000) : 0;
    }

    function renderOverviewSnapshots() {
      const host = document.getElementById("overviewSnapshotCards");
      if (!host) return;

      const ytd = cachedYtdStats;
      const ytdYear = ytd?.year || new Date().getFullYear();

      const top3Energy = (Array.isArray(ytd?.topEnergyRides) && ytd.topEnergyRides.length)
        ? ytd.topEnergyRides
        : (Array.isArray(cachedRides) ? cachedRides : [])
            .map(r => ({ ...r, kj: getRideEnergyKj(r) }))
            .filter(r => r.kj > 0)
            .sort((a, b) => b.kj - a.kj)
            .slice(0, 3);

      const windowLabel = (Array.isArray(ytd?.topEnergyRides) && ytd.topEnergyRides.length) ? String(ytdYear) : "14d";

      const topEnergyHtml = top3Energy.length
      ? top3Energy.map((r, idx) => {
          const dateStr = (r.start_date_local || "").slice(5, 10);
          const distKm = ((r.distance || 0) / 1000).toFixed(1);
          const rankColor = idx === 0 ? "var(--amber)" : idx === 1 ? "var(--accent)" : "var(--green)";
          const stravaId = r.strava_id || (r.external_id && /^\d+$/.test(String(r.external_id)) ? r.external_id : null);
          const stravaLink = stravaId
            ? ` • <a href="https://www.strava.com/activities/${escapeHtml(String(stravaId))}" target="_blank" rel="noopener" onclick="event.stopPropagation()" style="color:var(--amber); font-weight:700; text-decoration:none;">Strava ↗</a>`
            : "";
          return `
            <div class="ride-row" style="padding:7px 0; cursor:pointer;" onclick="goToPage(3); selectDebriefRide('${escapeHtml(String(r.id))}');">
              <div style="min-width:0; flex:1; display:flex; align-items:center; gap:8px;">
                <span style="font-size:13px; font-weight:900; color:${rankColor}; width:18px; flex-shrink:0;">#${idx + 1}</span>
                <div style="min-width:0;">
                  <div style="font-size:14.5px; font-weight:700; color:var(--text); white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">
                    ${escapeHtml(getDisplayRideLabel(r))}
                  </div>
                  <div class="sub" style="font-size:12.5px;">
                    ${escapeHtml(dateStr)} • ${fmtDur(r.moving_time)} • ${distKm} km${stravaLink}
                  </div>
                </div>
              </div>
              <div style="text-align:right; flex-shrink:0; margin-left:8px;">
                <div style="font-size:15.5px; font-weight:800; color:${rankColor};">${r.kj.toLocaleString()} kJ</div>
                <div class="sub" style="font-size:10.5px;">~${Math.round(r.kj * 0.14)}g carbs</div>
              </div>
            </div>
          `;
        }).join("")
      : `<div class="sub" style="color:var(--muted);">Tap Sync to load ${ytdYear} top rides by energy expenditure.</div>`;

      host.innerHTML = `
        <div class="card" style="padding:11px 12px; cursor:pointer;" onclick="goToPage(3)">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:7px;">
            <div class="kpi-label">Annual Mileage · ${ytdYear}</div>
            <span class="sub" style="color:var(--accent); font-weight:700;">Live · Intervals.icu ›</span>
          </div>
          ${ytd ? `
            <div style="display:grid; grid-template-columns:repeat(3,1fr); background:#0f172a; border:1px solid var(--border); border-radius:10px; overflow:hidden; text-align:center;">
              <div style="padding:8px 6px; border-right:1px solid rgba(51,65,85,0.55);">
                <div class="sub" style="font-size:12.5px;">Distance</div>
                <div style="font-size:15px; font-weight:800; color:var(--green); margin-top:2px;">${Math.round(ytd.km).toLocaleString()} km</div>
              </div>
              <div style="padding:8px 6px; border-right:1px solid rgba(51,65,85,0.55);">
                <div class="sub" style="font-size:12.5px;">Elevation</div>
                <div style="font-size:15px; font-weight:800; color:var(--accent); margin-top:2px;">${Math.round(ytd.elevM).toLocaleString()} m</div>
              </div>
              <div style="padding:8px 6px;">
                <div class="sub" style="font-size:12.5px;">Rides / Hrs</div>
                <div style="font-size:15px; font-weight:800; margin-top:2px;">${ytd.rides} · ${Math.round(ytd.hours)}h</div>
              </div>
            </div>
          ` : `
            <div class="sub" style="color:var(--muted);">Tap Sync to pull ${ytdYear} year-to-date mileage from Intervals.icu.</div>
          `}
        </div>

        <div class="card" style="padding:11px 12px;">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:4px;">
            <div class="kpi-label">Top 3 Energy Expenditure · ${windowLabel}</div>
            <span class="sub" style="color:var(--amber); font-weight:700;">kJ Work</span>
          </div>
          ${topEnergyHtml}
        </div>
      `;
    }

    // ============================================================
    // YOUR ZONES & NUTRITION CARDS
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
      if (isRestScheduled || readiness.fatigueFlag) return new Set(["Z1"]);
      const combinedText = todayEvents.map(e => `${e.name || ""} ${e.description || ""}`).join(" ");
      if (/vo2|4-?min|repeat|interval|climb/i.test(combinedText) || !todayEvents.length) return new Set(["Z1", "Z5"]);
      return new Set(["Z1", "Z2"]);
    }

    function getZonePctByKeyForRide(ride) {
      const pctMap = {};
      const zoneSecs = ride?.icu_zone_times;
      if (!Array.isArray(zoneSecs) || !zoneSecs.length) return pctMap;

      const z1ToZ5 = zoneSecs.slice(0, 5).map(z => (typeof z === "object" ? (Number(z?.secs) || 0) : (Number(z) || 0)));
      const z6Plus = zoneSecs.slice(5).reduce((sum, z) => sum + (typeof z === "object" ? (Number(z?.secs) || 0) : (Number(z) || 0)), 0);
      const raw6 = [...z1ToZ5, z6Plus];
      const total = raw6.reduce((a, b) => a + b, 0);
      if (total <= 0) return pctMap;

      const keys = ["Z1", "Z2", "Z3", "Z4", "Z5", "Z6"];
      keys.forEach((k, i) => {
        pctMap[k] = Math.round((raw6[i] / total) * 100);
      });
      return pctMap;
    }

    function renderYourZonesCard() {
      const existing = document.getElementById("yourZonesCard");
      if (existing) existing.remove();
    }

    function renderNutritionCard() {
      const nCard = document.getElementById("nutritionPlanCard");
      if (!nCard) return;
      const wt = getLatestWeight();
      const restProtein = Math.round(wt * 1.8);
      const kgToGo = Math.max(0, +(wt - TARGET_WEIGHT).toFixed(1));

      nCard.innerHTML = `
        <div class="card">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
            <div class="kpi-label">${TARGET_WEIGHT.toFixed(0)} kg Cut &amp; Fueling Guardrails</div>
            <span class="sub" style="color:var(--amber); font-weight:700;">${kgToGo.toFixed(1)} kg to go</span>
          </div>
          <div style="display:grid; grid-template-columns:repeat(2,1fr); gap:8px;">
            <div style="background:#0f172a; border:1px solid var(--border); border-radius:8px; padding:9px;">
              <div class="sub">Daily Protein Floor</div>
              <div style="font-size:16px; font-weight:800; color:var(--green);">${restProtein} g/day</div>
              <div class="sub">1.8 g/kg to protect power</div>
            </div>
            <div style="background:#0f172a; border:1px solid var(--border); border-radius:8px; padding:9px;">
              <div class="sub">On-Bike Carbs (&gt;75m)</div>
              <div style="font-size:16px; font-weight:800; color:var(--accent);">60–80 g/hr</div>
              <div class="sub">Fuel climbs; deficit off-bike</div>
            </div>
          </div>
        </div>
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

        const daysArr = daily.time || [];
        const daysHtml = daysArr.map((d, i) => {
          const wd = new Intl.DateTimeFormat("en-GB", { weekday: "short", timeZone: "UTC" }).format(new Date(`${d}T12:00:00Z`));
          return `
          <div style="padding:8px 6px; text-align:center; ${i < daysArr.length - 1 ? "border-right:1px solid rgba(148,163,184,0.18);" : ""}">
            <div class="sub" style="font-size:12.5px; color:var(--muted);">${wd}</div>
            <div style="font-size:16px; font-weight:800; margin:3px 0; color:var(--text);">${Math.round(daily.temperature_2m_max?.[i] ?? 0)}°C</div>
            <div style="font-size:12px; color:#cbd5e1;">Rain ${daily.precipitation_probability_max?.[i] ?? 0}% • ${Math.round(daily.wind_speed_10m_max?.[i] ?? 0)} km/h</div>
          </div>`;
        }).join("");

        host.innerHTML = `
          <div class="card" style="padding:11px 12px;">
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:7px;">
              <div class="kpi-label">Bristol Ride Weather</div>
              <span class="sub" style="color:var(--text); font-weight:600;">Now ${Math.round(cur.temperature_2m ?? 0)}°C • Wind ${Math.round(cur.wind_speed_10m ?? 0)} km/h</span>
            </div>
            <div style="display:grid; grid-template-columns:repeat(3,1fr); background:#0f172a; border:1px solid var(--border); border-radius:10px; overflow:hidden;">
              ${daysHtml}
            </div>
          </div>
        `;
      } catch {}
    }

    // ============================================================
    // TRENDS CHARTS & MALLORCA BENCHMARK ROUTES
    // ============================================================
    function setChartMode(mode) {
      chartMode = mode;
      ["Load", "Weight", "Hrv"].forEach(m => {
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
      const parentW = canvas.parentElement?.getBoundingClientRect().width || 0;
      const w = Math.max(260, rect.width || parentW || 340);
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
          { label: "Fitness (CTL)", color: "#38bdf8", data: cachedWellness.map(d => d.ctl ?? null) },
          { label: "Fatigue (ATL)", color: "#a78bfa", data: cachedWellness.map(d => d.atl ?? null) }
        ];
      } else if (chartMode === "weight") {
        seriesList = [
          { label: "Weight (kg)", color: "#f59e0b", data: cachedWellness.map(d => d.weight ?? null) }
        ];
      } else if (chartMode === "hrv") {
        seriesList = [
          { label: "HRV (ms)", color: "#22c55e", data: cachedWellness.map(d => d.hrv ?? null) }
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
        ctx.fillText(val.toFixed(chartMode === "weight" ? 1 : 0), 4, y + 4);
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
          if (!started) { ctx.moveTo(x, y); started = true; }
          else ctx.lineTo(x, y);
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

      if (legend) legend.innerHTML = seriesList.map(s => `<span><i class="dot" style="background:${s.color};"></i>${s.label}</span>`).join("");
      if (readout) {
        readout.textContent = seriesList.map(s => {
          const last = [...s.data].reverse().find(v => v != null && !isNaN(v));
          if (last == null) return null;
          const num = Number(last);
          const formatted = chartMode === "hrv" ? Math.round(num) : num.toFixed(1);
          return `${s.label.split(" ")[0]}: ${formatted}`;
        }).filter(Boolean).join(" • ");
      }
    }

    function drawDailyLoadChart() {
      const canvas = document.getElementById("dailyLoadCanvas");
      const readout = document.getElementById("dailyLoadReadout");
      if (!canvas) return;

      const dpr = window.devicePixelRatio || 1;
      const rect = canvas.getBoundingClientRect();
      const parentW = canvas.parentElement?.getBoundingClientRect().width || 0;
      const w = Math.max(260, rect.width || parentW || 340);
      const h = 186;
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
      const avg14 = (total14 / 14).toFixed(0);
      if (readout) readout.textContent = `14d: ${total14} TSS · ~${avg14}/d`;

      const maxLoad = Math.max(120, ...days.map(d => d.load));
      const padL = 38, padR = 10, padT = 22, padB = 24;
      const plotW = w - padL - padR;
      const plotH = h - padT - padB;
      const slotW = plotW / days.length;
      const barW = slotW * 0.72;

      ctx.strokeStyle = "#334155";
      ctx.fillStyle = "#cbd5e1";
      ctx.font = "600 10.5px sans-serif";
      [0, 0.5, 1].forEach(frac => {
        const y = padT + plotH * (1 - frac);
        ctx.beginPath();
        ctx.moveTo(padL, y);
        ctx.lineTo(w - padR, y);
        ctx.stroke();
        ctx.fillText(String(Math.round(maxLoad * frac)), 4, y + 3.5);
      });

      days.forEach((d, i) => {
        const x = padL + (i + 0.5) * slotW - barW / 2;
        const barH = (d.load / maxLoad) * plotH;
        const y = padT + plotH - barH;
        const color = d.load >= 120 ? "#f472b6" : d.load >= 75 ? "#f59e0b" : "#38bdf8";
        ctx.fillStyle = color;
        ctx.fillRect(x, y, barW, Math.max(2, barH));

        if (d.load > 0) {
          ctx.fillStyle = "#f8fafc";
          ctx.font = "700 9.5px sans-serif";
          ctx.textAlign = "center";
          const valY = d.load >= maxLoad * 0.85 ? y + 12 : Math.max(padT - 4, y - 4);
          if (d.load >= maxLoad * 0.85) ctx.fillStyle = "#0b1120";
          ctx.fillText(String(d.load), x + barW / 2, valY);
          ctx.textAlign = "left";
        }

        if (i % 3 === 0 || i === days.length - 1) {
          ctx.fillStyle = "#cbd5e1";
          ctx.font = "600 10px sans-serif";
          const lbl = d.date.slice(5);
          const lblW = ctx.measureText(lbl).width;
          const centerX = x + barW / 2 - lblW / 2;
          const lblX = i === days.length - 1
            ? Math.min(w - padR - lblW, Math.max(padL, centerX))
            : Math.max(padL, Math.min(w - padR - lblW - 34, centerX));
          ctx.fillText(lbl, lblX, h - 6);
        }
      });
    }

    const MALLORCA_CAMP_ROUTES = [
      {
        id: "day1_femenia_campanet",
        title: "Day 1 • Coll de Femenia & Campanet Loop",
        distKm: 68,
        gainM: 1090,
        profileTag: "Hill + Flat Mix",
        presetKey: "femenia",
        simTitle: "Coll de Femenia (7.6km @ 5.8%)",
        simMeta: "68 km loop from Port d'Alcúdia • Steady Z2/Z3 climb + fast flat return via Campanet & Sa Pobla",
        meta: "68 km • 1,090 m • Hill + Flat Mix — Steady Z2/Z3 climb + fast Sa Pobla flats",
        waypoints: [
          [39.8408, 3.1286, 4],
          [39.8788, 3.0156, 48],
          [39.8525, 2.9482, 195],
          [39.8256, 2.9052, 515],
          [39.8195, 2.8850, 485],
          [39.7942, 2.9315, 235],
          [39.7738, 2.9635, 92],
          [39.7695, 3.0228, 28],
          [39.8055, 3.0912, 8],
          [39.8408, 3.1286, 4]
        ]
      },
      {
        id: "day2_formentor_lighthouse",
        title: "Day 2 • Cap de Formentor & Bay Flats",
        distKm: 64,
        gainM: 1120,
        profileTag: "Punchy Hills + Coastal Flat",
        presetKey: "formentor",
        simTitle: "Cap de Formentor (4.2km @ 6.5%)",
        simMeta: "64 km out-and-back from Port d'Alcúdia • 4-min VO2 climbs + flat bay warm-up/cool-down",
        meta: "64 km • 1,120 m • Punchy 4-min VO2 rollers + flat Port de Pollença bay",
        waypoints: [
          [39.8408, 3.1286, 4],
          [39.8745, 3.0992, 5],
          [39.9068, 3.0815, 6],
          [39.9278, 3.1065, 228],
          [39.9345, 3.1285, 85],
          [39.9465, 3.1680, 265],
          [39.9612, 3.2125, 210],
          [39.9465, 3.1680, 265],
          [39.9068, 3.0815, 6],
          [39.8408, 3.1286, 4]
        ]
      },
      {
        id: "day3_muro_petra_flat",
        title: "Day 3 • Muro, Petra & Sineu Recovery Spin",
        distKm: 72,
        gainM: 460,
        profileTag: "Flat / Rolling",
        presetKey: "custom",
        customDistKm: 3.2,
        customGradePct: 3.8,
        simTitle: "Ermita de Bonany / Petra Rollers (3.2km @ 3.8%)",
        simMeta: "72 km flat & rolling Es Pla loop • High-cadence Z2 aerobic flush & coffee stop in Petra",
        meta: "72 km • 460 m • Flat / Rolling Es Pla lanes — High-cadence Z2 recovery & Petra coffee stop",
        waypoints: [
          [39.8408, 3.1286, 4],
          [39.7985, 3.0840, 12],
          [39.7358, 3.0562, 85],
          [39.6852, 3.0585, 118],
          [39.6448, 3.0115, 145],
          [39.6135, 3.1125, 112],
          [39.6685, 3.1560, 74],
          [39.7545, 3.1540, 18],
          [39.8050, 3.1180, 6],
          [39.8408, 3.1286, 4]
        ]
      },
      {
        id: "day4_sa_batalla_selva",
        title: "Day 4 • Coll de sa Batalla & Selva Loop",
        distKm: 76,
        gainM: 1180,
        profileTag: "Steady Climb + Flat Run-In",
        presetKey: "femenia",
        simTitle: "Coll de sa Batalla (7.9km @ 5.0%)",
        simMeta: "76 km loop via Caimari & sa Batalla • Sustained Sweet Spot climb + fast flat tail back to Alcúdia",
        meta: "76 km • 1,180 m • Steady 7.9 km climb + fast flat return via Inca & Sa Pobla",
        waypoints: [
          [39.8408, 3.1286, 4],
          [39.7720, 3.0245, 28],
          [39.7485, 2.9520, 115],
          [39.7725, 2.9310, 192],
          [39.8115, 2.8935, 576],
          [39.8256, 2.9052, 515],
          [39.8525, 2.9482, 195],
          [39.8788, 3.0156, 48],
          [39.8408, 3.1286, 4]
        ]
      },
      {
        id: "day5_arta_betlem_bay",
        title: "Day 5 • Colònia de Sant Pere & Betlem Bay",
        distKm: 74,
        gainM: 790,
        profileTag: "Flat Bay + Rolling Finish",
        presetKey: "custom",
        customDistKm: 4.5,
        customGradePct: 4.6,
        simTitle: "Ermita de Betlem Climb (4.5km @ 4.6%)",
        simMeta: "74 km around Alcúdia Bay • Fast coastal flats + punchy Betlem headland finale",
        meta: "74 km • 790 m • Fast Alcúdia Bay coastal flats + punchy Ermita de Betlem climb",
        waypoints: [
          [39.8408, 3.1286, 4],
          [39.7615, 3.1525, 12],
          [39.7425, 3.2180, 18],
          [39.7355, 3.2740, 22],
          [39.7392, 3.3115, 245],
          [39.7355, 3.2740, 22],
          [39.7180, 3.2250, 88],
          [39.7545, 3.1540, 18],
          [39.8408, 3.1286, 4]
        ]
      }
    ];

    function escapeXml(str) {
      return String(str ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&apos;");
    }

function buildDetailedGpxXml(route) {
      const pts = [];
      const wps = route.waypoints || [];
      for (let i = 0; i < wps.length - 1; i++) {
        const [lat1, lon1, ele1] = wps[i];
        const [lat2, lon2, ele2] = wps[i + 1];
        const segMeters = haversineMeters(lat1, lon1, lat2, lon2);
        const steps = Math.max(8, Math.min(45, Math.round(segMeters / 220)));
        for (let s = 0; s < steps; s++) {
          const t = s / steps;
          const wave = Math.sin(t * Math.PI) * 0.00045 * ((i % 2 === 0) ? 1 : -1);
          const lat = lat1 + (lat2 - lat1) * t + wave;
          const lon = lon1 + (lon2 - lon1) * t - wave * 0.8;
          const ele = Math.round((ele1 + (ele2 - ele1) * t) * 10) / 10;
          pts.push({ lat: lat.toFixed(6), lon: lon.toFixed(6), ele: ele.toFixed(1) });
        }
      }
      if (wps.length) {
        const [lastLat, lastLon, lastEle] = wps[wps.length - 1];
        pts.push({ lat: lastLat.toFixed(6), lon: lastLon.toFixed(6), ele: lastEle.toFixed(1) });
      }

      const startMs = Date.UTC(2027, 3, 26, 8, 30, 0);
      const trkptsXml = pts.map((p, idx) => {
        const ts = new Date(startMs + idx * 18000).toISOString();
        return `      <trkpt lat="${p.lat}" lon="${p.lon}"><ele>${p.ele}</ele><time>${ts}</time></trkpt>`;
      }).join("\n");

      const safeTitle = escapeXml(route.title || "Mallorca Route");
      const safeDesc = escapeXml(route.meta || route.simMeta || "");
      return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="Coach Ana - Connected Athlete Lab" xmlns="http://www.topografix.com/GPX/1/1" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:schemaLocation="http://www.topografix.com/GPX/1/1 http://www.topografix.com/GPX/1/1/gpx.xsd">
  <metadata>
    <name>${safeTitle}</name>
    <desc>${safeDesc}</desc>
  </metadata>
  <trk>
    <name>${safeTitle}</name>
    <type>cycling</type>
    <trkseg>
${trkptsXml}
    </trkseg>
  </trk>
</gpx>`;
    }

    async function fetchLegRoadCoords(lat1, lon1, lat2, lon2) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 7000);
      try {
        const url = `https://router.project-osrm.org/route/v1/driving/${lon1},${lat1};${lon2},${lat2}?overview=full&geometries=geojson`;
        const res = await fetch(url, { signal: controller.signal });
        if (!res.ok) return null;
        const data = await res.json();
        const coords = data?.routes?.[0]?.geometry?.coordinates;
        if (!Array.isArray(coords) || coords.length < 2) return null;
        return coords.map(([lon, lat]) => ({ lat: Number(lat), lon: Number(lon) }));
      } catch {
        return null;
      } finally {
        clearTimeout(timer);
      }
    }

    async function fetchElevationsForCoords(coords) {
      if (!Array.isArray(coords) || !coords.length) return { points: [], elevationOk: false };
      const maxPts = 260;
      const step = Math.max(1, Math.ceil(coords.length / maxPts));
      const sampled = coords.filter((_, i) => i % step === 0 || i === coords.length - 1);

      const elevations = new Array(sampled.length).fill(null);
      let anyElevationFetched = false;
      const chunkSize = 100;
      for (let start = 0; start < sampled.length; start += chunkSize) {
        const chunk = sampled.slice(start, start + chunkSize);
        const lats = chunk.map(c => c.lat.toFixed(6)).join(",");
        const lons = chunk.map(c => c.lon.toFixed(6)).join(",");
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 7000);
        try {
          const res = await fetch(`https://api.open-meteo.com/v1/elevation?latitude=${lats}&longitude=${lons}`, {
            signal: controller.signal
          });
          if (res.ok) {
            const json = await res.json();
            if (Array.isArray(json?.elevation)) {
              json.elevation.forEach((el, idx) => {
                if (Number.isFinite(Number(el))) {
                  elevations[start + idx] = Number(el);
                  anyElevationFetched = true;
                }
              });
            }
          }
        } catch {}
        finally {
          clearTimeout(timer);
        }
      }

      const points = sampled.map((pt, idx) => ({
        lat: pt.lat.toFixed(6),
        lon: pt.lon.toFixed(6),
        ele: (elevations[idx] != null ? elevations[idx] : 10).toFixed(1)
      }));
      return { points, elevationOk: anyElevationFetched };
    }

    async function buildRoadSnappedGpxXml(route) {
      const wps = route.waypoints || [];
      if (wps.length < 2) {
        return { xml: buildDetailedGpxXml(route), roadSnapped: false };
      }

      const roadPts = [];
      let allLegsRouted = true;

      for (let i = 0; i < wps.length - 1; i++) {
        const [lat1, lon1] = wps[i];
        const [lat2, lon2] = wps[i + 1];
        const legCoords = await fetchLegRoadCoords(lat1, lon1, lat2, lon2);
        if (!legCoords || legCoords.length < 2) {
          allLegsRouted = false;
          break;
        }
        if (i > 0 && roadPts.length > 0) {
          legCoords.shift();
        }
        for (const c of legCoords) {
          roadPts.push(c);
        }
      }

      if (!allLegsRouted || roadPts.length < 5) {
        return { xml: buildDetailedGpxXml(route), roadSnapped: false };
      }

      const { points: ptsWithEle, elevationOk } = await fetchElevationsForCoords(roadPts);
      const startMs = Date.UTC(2027, 3, 26, 8, 30, 0);
      const trkptsXml = ptsWithEle.map((p, idx) => {
        const ts = new Date(startMs + idx * 12000).toISOString();
        return `      <trkpt lat="${p.lat}" lon="${p.lon}"><ele>${p.ele}</ele><time>${ts}</time></trkpt>`;
      }).join("\n");

      const safeTitle = escapeXml(route.title || "Mallorca Route");
      const safeDesc = escapeXml((route.meta || route.simMeta || "") + " (Road-routed track)");
      const xml = `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="Coach Ana - Road Routed GPX" xmlns="http://www.topografix.com/GPX/1/1" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:schemaLocation="http://www.topografix.com/GPX/1/1 http://www.topografix.com/GPX/1/1/gpx.xsd">
  <metadata>
    <name>${safeTitle}</name>
    <desc>${safeDesc}</desc>
  </metadata>
  <trk>
    <name>${safeTitle}</name>
    <type>cycling</type>
    <trkseg>
${trkptsXml}
    </trkseg>
  </trk>
</gpx>`;
      return { xml, roadSnapped: true, elevationOk };
    }

    async function exportMallorcaRouteGpx(routeId, event) {
      if (event) {
        event.preventDefault();
        event.stopPropagation();
      }
      const route = MALLORCA_CAMP_ROUTES.find(r => r.id === routeId);
      if (!route) return;

      if (typeof setStatus === "function") {
        setStatus(`Snapping ${route.title} to Mallorca roads...`);
      }

      const result = await buildRoadSnappedGpxXml(route);
      const xml = result.xml;
      const fileName = `${route.id}_mallorca_${route.distKm}km.gpx`;

      try {
        lastParsedGpx = parseGpxXml(xml, fileName);
      } catch {}

      const blob = new Blob([xml], { type: "application/gpx+xml" });
      const fileObj = typeof File === "function" ? new File([blob], fileName, { type: "application/gpx+xml" }) : null;
      const canShareFile = !!(
        fileObj &&
        typeof navigator !== "undefined" &&
        typeof navigator.share === "function" &&
        (!navigator.canShare || navigator.canShare({ files: [fileObj] }))
      );

      // Always trigger the standard download first so it lands in Downloads
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 2500);

      // On mobile PWAs where Android hides downloaded .gpx in file pickers, open Share Sheet when triggered by tap
      if (canShareFile && event && event.isTrusted) {
        try {
          await navigator.share({ files: [fileObj], title: route.title });
        } catch (shareErr) {
          if (shareErr && shareErr.name !== "AbortError") {
            console.warn("GPX share fallback skipped:", shareErr);
          }
        }
      }

      if (typeof setStatus === "function") {
        if (!result.roadSnapped) {
          setStatus(`Exported fallback GPX (road router unavailable)`);
        } else if (!result.elevationOk) {
          setStatus(`Exported ${fileName} (road-snapped, fallback elevation)`);
        } else {
          setStatus(`Exported ${fileName}`);
        }
      }
    }

    function exportAllMallorcaRoutesGpx() {
      MALLORCA_CAMP_ROUTES.forEach((r, idx) => {
        setTimeout(() => exportMallorcaRouteGpx(r.id), idx * 280);
      });
    }

    function simulateMallorcaRoute(routeId) {
      const route = MALLORCA_CAMP_ROUTES.find(r => r.id === routeId);
      if (!route) return;
      if (route.presetKey === "custom") {
        const dEl = document.getElementById("simClimbDistKm");
        const gEl = document.getElementById("simClimbGradePct");
        if (dEl) dEl.value = route.customDistKm || 4.0;
        if (gEl) gEl.value = route.customGradePct || 4.5;
        loadPresetIntoClimbSim("custom", route.simTitle, route.simMeta);
      } else {
        loadPresetIntoClimbSim(route.presetKey, route.simTitle, route.simMeta);
      }
    }

    function renderMallorcaTab() {
      const hero = document.getElementById("mallorcaHeroCard");
      if (hero) {
        const tripDate = new Date("2027-04-26T08:00:00");
        const now = new Date();
        const daysLeft = Math.max(0, Math.ceil((tripDate - now) / 86400000));
        const weeksLeft = Math.max(0, Math.ceil(daysLeft / 7));

        const wt = getLatestWeight();
        const kgToGo = +(wt - TARGET_WEIGHT).toFixed(1);
        const ftp = Number(getEffectiveFtp()) || DEFAULT_FTP;
        const prof = get42dPowerProfile(wt);
        const p4m = prof?.peaks?.["4m"] || null;
        const cur4mWkg = p4m ? p4m.wkg : null;
        const target4mW = Math.round(TARGET_4M_WKG * TARGET_WEIGHT);
        const gap4m = cur4mWkg != null ? +(TARGET_4M_WKG - cur4mWkg).toFixed(2) : null;

        hero.innerHTML = `
          <div class="card">
            <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:10px;">
              <div>
                <div class="kpi-label">Mallorca Camp · Port d'Alcúdia</div>
                <div class="sub" style="font-size:12.5px;">26 April 2027 • 5-Day Climbing Block</div>
              </div>
              <span style="background:rgba(56,189,248,0.16); color:var(--accent); border:1px solid rgba(56,189,248,0.45); border-radius:999px; padding:4px 10px; font-size:12px; font-weight:800;">
                ${daysLeft}d · ${weeksLeft} wks
              </span>
            </div>
            <div style="display:grid; grid-template-columns:repeat(3,1fr); gap:8px; text-align:center;">
              <div style="background:#0f172a; border:1px solid var(--border); border-radius:9px; padding:9px 6px;">
                <div class="sub" style="font-size:11.5px;">4m Power</div>
                <div style="font-size:16px; font-weight:800; color:var(--green); margin-top:2px;">${cur4mWkg != null ? cur4mWkg.toFixed(2) : "--"} W/kg</div>
                <div class="sub" style="font-size:11px;">${gap4m != null ? (gap4m <= 0 ? "Target hit" : `+${gap4m.toFixed(2)} to ${TARGET_4M_WKG.toFixed(1)}`) : `Goal ${target4mW}W`}</div>
              </div>
              <div style="background:#0f172a; border:1px solid var(--border); border-radius:9px; padding:9px 6px;">
                <div class="sub" style="font-size:11.5px;">Weight Goal</div>
                <div style="font-size:16px; font-weight:800; color:var(--amber); margin-top:2px;">${wt.toFixed(1)} kg</div>
                <div class="sub" style="font-size:11px;">${kgToGo > 0 ? `-${kgToGo.toFixed(1)} → ${TARGET_WEIGHT.toFixed(0)} kg` : `At ${TARGET_WEIGHT.toFixed(0)} kg`}</div>
              </div>
              <div style="background:#0f172a; border:1px solid var(--border); border-radius:9px; padding:9px 6px;">
                <div class="sub" style="font-size:11.5px;">eFTP / W/kg</div>
                <div style="font-size:16px; font-weight:800; color:var(--accent); margin-top:2px;">${ftp}W</div>
                <div class="sub" style="font-size:11px;">${(ftp / Math.max(30, wt)).toFixed(2)} W/kg</div>
              </div>
            </div>
          </div>
        `;
      }

      renderMallorcaRoutes();

      const climbsHost = document.getElementById("mallorcaClimbsCard");
      if (climbsHost && Array.isArray(TOP_TEN_CLIMBS)) {
        const mallorcaClimbs = TOP_TEN_CLIMBS.filter(c => /mallorca/i.test(c.title));
        climbsHost.innerHTML = `
          <div class="card">
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
              <div class="kpi-label">Key Mallorca Climbs</div>
              <span class="sub" style="color:var(--amber); font-weight:700;">Tap to Simulate</span>
            </div>
            ${mallorcaClimbs.map((c, idx) => `
              <div class="climb-pill" style="cursor:pointer; ${idx === mallorcaClimbs.length - 1 ? "margin-bottom:0;" : ""}" onclick="loadPresetIntoClimbSim('${escapeHtml(c.key)}', '${escapeHtml(c.title)}', '${escapeHtml(c.meta)}')">
                <strong>${escapeHtml(c.title.replace(/^\d+\.\s*/, ""))}</strong>
                <div class="sub">${escapeHtml(c.meta)}</div>
              </div>
            `).join("")}
          </div>
        `;
      }
    }

    function renderMallorcaRoutes() {
      const mCard = document.getElementById("mallorcaPlanCard");
      if (!mCard) return;

      mCard.innerHTML = `
        <div class="card">
          <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:8px;">
            <div>
              <div class="kpi-label">Mallorca Camp Routes (&lt;80 km)</div>
              <div class="sub" style="font-size:12.5px;">Port d'Alcúdia • Hill &amp; Flat Mix</div>
            </div>
            <button type="button" class="secondary" style="padding:5px 10px; font-size:12.5px; border-radius:7px; color:var(--accent); border-color:rgba(56,189,248,0.45); flex-shrink:0;" onclick="exportAllMallorcaRoutesGpx()">Export All GPX</button>
          </div>
          ${MALLORCA_CAMP_ROUTES.map((r, idx) => `
            <div class="climb-pill" style="cursor:pointer; ${idx === MALLORCA_CAMP_ROUTES.length - 1 ? "margin-bottom:0;" : ""}" onclick="simulateMallorcaRoute('${escapeHtml(r.id)}')">
              <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:8px;">
                <div style="min-width:0; flex:1;">
                  <strong>${escapeHtml(r.title)}</strong>
                  <div class="sub" style="margin-top:2px;">${escapeHtml(r.meta)}</div>
                </div>
                <button type="button" class="secondary" style="padding:4px 9px; font-size:12.5px; border-radius:6px; color:var(--green); border-color:rgba(34,197,94,0.45); flex-shrink:0; white-space:nowrap;" onclick="exportMallorcaRouteGpx('${escapeHtml(r.id)}', event)">GPX ↓</button>
              </div>
            </div>
          `).join("")}
        </div>
      `;
    }

    // ============================================================
    // GEMINI AI COACH (UNIFIED BRIEF, CHAT & RIDE REVIEW)
    // ============================================================
    const GEMINI_MODELS = ["gemini-3.8-flash", "gemini-3.5-flash-lite", "gemini-2.5-flash"];

    async function callGemini(promptText) {
      const { geminiKey } = getCreds();
      if (!geminiKey) throw new Error("Missing Gemini API key. Tap the settings gear to configure.");

      let lastErr = null;
      for (const model of GEMINI_MODELS) {
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(geminiKey)}`;
        const res = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ contents: [{ parts: [{ text: promptText }] }] })
        });

        if (res.ok) {
          lastGeminiModelUsed = model;
          try { localStorage.setItem("icu_last_gemini_model", model); } catch {}
          if (typeof renderScienceAiBar === "function") renderScienceAiBar();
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
      const latest = (Array.isArray(cachedWellness) && cachedWellness.length) ? (cachedWellness[cachedWellness.length - 1] || {}) : {};
      const ftp = Number(getEffectiveFtp()) || DEFAULT_FTP;
      const wt = getLatestWeight();
      const todayStr = isoDate(0);
      const recentRidesSummary = cachedRides.slice(0, 5).map(r => {
        const rDate = (r.start_date_local || "").slice(0, 10);
        const dayTag = rDate === todayStr ? " [TODAY]" : "";
        return `${rDate}${dayTag}: ${r.name} (${fmtDur(r.moving_time)}, ${Math.round((r.distance || 0) / 1000)}km, ${Math.round(r.total_elevation_gain || 0)}m, NP ${Math.round(r.icu_weighted_avg_watts || r.average_watts || 0)}W, Load ${Math.round(r.icu_training_load || 0)})`;
      }).join("\n");

      const archiveLine = cachedStravaArchive
        ? `\n- Strava Career History (${cachedStravaArchive.dateRange}): ${cachedStravaArchive.rideCount} rides, ${Math.round(cachedStravaArchive.totalKm).toLocaleString()} km, ${Math.round(cachedStravaArchive.totalElevM).toLocaleString()} m climbing. Career PRs: Longest ${cachedStravaArchive.prs.longestDist?.valStr || "N/A"}, Biggest Climb ${cachedStravaArchive.prs.biggestClimb?.valStr || "N/A"}, Peak Power ${cachedStravaArchive.prs.maxWatts?.valStr || "N/A"}, Best Weighted Power ${cachedStravaArchive.prs.bestNp?.valStr || "N/A"}.`
        : "";

      const simDist = document.getElementById("simClimbDistKm")?.value || "";
      const simGrade = document.getElementById("simClimbGradePct")?.value || "";
      const simWatts = document.getElementById("simClimbWatts")?.value || "";
      const simMass = document.getElementById("simRiderWeightKg")?.value || "";
      const simOutText = (document.getElementById("climbSimResults")?.innerText || "").replace(/\s+/g, " ").trim();
      const simSummaryText = (document.getElementById("climbSummaryBox")?.innerText || "").replace(/\s+/g, " ").trim();
      const climbSimLine = (simDist || simGrade || simOutText)
        ? `\n- Climb Simulator State: ${simSummaryText ? simSummaryText + " | " : ""}Dist ${simDist}km @ ${simGrade}%, Target ${simWatts}W, Mass ${simMass}kg${simOutText ? " (" + simOutText + ")" : ""}.`
        : "";

      let gpxLine = "";
      if (lastParsedGpx) {
        const g = lastParsedGpx;
        const topClimbs = Array.isArray(g.climbs) && g.climbs.length
          ? g.climbs.map((c, idx) => `C${idx + 1}: ${c.distKm}km @ ${c.avgGradePct}% (+${c.gainM}m)`).join("; ")
          : "None categorised";
        gpxLine = `\n- Loaded GPX Route ("${g.name}"): ${g.distKm} km, ${g.gainM} m gain, ${g.climbSharePct}% climbing, ≥8% gradients ${g.steep8Km} km (max ~${g.maxGradePct}%), est. ~${fmtDur(g.estDurationSecs)} / ~${g.estTss} TSS @ ~${g.estAvgWatts}W (IF ${g.intensityFactor}), Focus: ${g.focusTag}. Climbs: ${topClimbs}.`;
      }

      const pdc = get42dPowerProfile(wt);
      let pdcLine = "";
      if (pdc && pdc.peaks && Object.keys(pdc.peaks).length) {
        const peakSummary = Object.entries(pdc.peaks)
          .map(([k, v]) => `${k}: ${v.watts}W (${v.wkg.toFixed(2)} W/kg)`)
          .join(", ");
        const strText = pdc.strengths.length
          ? pdc.strengths.map(s => `${s.label} (+${s.deltaPct}% vs curve)`).join(", ")
          : "Balanced profile";
        const weakText = pdc.weaknesses.length
          ? pdc.weaknesses.map(w => `${w.label} (${w.deltaPct}% vs curve)`).join(", ")
          : "No major curve drop-off";
        const gap4mText = pdc.gapTo5Wkg4m
          ? ` | 4-min Mallorca Benchmark: currently ${pdc.gapTo5Wkg4m.currentWatts}W (${pdc.gapTo5Wkg4m.currentWkg.toFixed(2)} W/kg) vs 5.0 W/kg target (${pdc.gapTo5Wkg4m.targetWattsAtGoalWt}W @ ${TARGET_WEIGHT}kg, gap ${pdc.gapTo5Wkg4m.wkgGap > 0 ? "+" + pdc.gapTo5Wkg4m.wkgGap.toFixed(2) : "0.00"} W/kg).`
          : "";
        pdcLine = `\n- 42-Day Power-Duration Curve (PDC @ ${wt.toFixed(1)}kg): ${peakSummary}. Relative Strengths: ${strText}. Relative Limiters: ${weakText}.${gap4mText}`;
      }

      const p12 = get12WeekPhaseForDate(todayStr);
      const periodizationLine = p12
        ? `\n- Active 12-Week Periodization Plan (Start ${getDefaultMondayStart()}): Week ${p12.weekNum}/12 — ${p12.phase}. Mesocycle Focus: ${p12.focus}. Key Session: ${p12.keySession}.`
        : "";

      const calendar7d = typeof get7DayPlanItems === "function" ? get7DayPlanItems() : [];
      const upcomingLine = calendar7d.length
        ? `\n- Current 7-Day Training Calendar (Shared State):\n${calendar7d.map(d => {
            if (d.completedToday.length) {
              return `  * ${d.dateStr} (${d.dayName}): [COMPLETED] ${d.completedToday.map(r => r.name).join(", ")}`;
            }
            if (d.scheduledEvents.length) {
              return `  * ${d.dateStr} (${d.dayName}): [SCHEDULED IN ICU] ${d.scheduledEvents.map(e => `${e.name} (${e.icu_training_load ? Math.round(e.icu_training_load) + " TSS" : "planned"})`).join(", ")}`;
            }
            const rec = d.recommendation;
            return `  * ${d.dateStr} (${d.dayName}): [PLANNED - ${rec?.isCoachOverride ? "COACH ANA" : "12W BASE"}] ${rec?.name || "Rest"} (${rec?.isRest ? "Rest, 0m, 0 TSS" : `${rec?.durationMins}m, ~${rec?.tss} TSS`})`;
          }).join("\n")}`
        : (Array.isArray(cachedUpcoming) && cachedUpcoming.length
          ? `\n- Scheduled Upcoming Events: ${cachedUpcoming.slice(0, 5).map(e => `${(e.start_date_local || "").slice(0, 10)} — ${e.name || e.category}`).join("; ")}.`
          : "");

      const scienceBlock = typeof buildScienceTelemetrySnapshot === "function" ? buildScienceTelemetrySnapshot() : "";
 return `Athlete Profile & Telemetry:
${scienceBlock}
- Today's Local Date: ${todayStr} (always check ride dates against ${todayStr}—never call a ride from ${todayStr} "yesterday's ride").
- Coach Persona: Ana coaching a 51yo road cyclist (eFTP ${ftp}W, current weight ${wt.toFixed(1)}kg, target ${TARGET_WEIGHT}kg, goal: 5.0 W/kg 4-min climbing power for Mallorca).
- Wellness: CTL ${Math.round(latest.ctl || 0)}, ATL ${Math.round(latest.atl || 0)}, TSB ${Math.round((latest.ctl || 0) - (latest.atl || 0))}, Sleep ${latest.sleepSecs ? fmtSleep(latest.sleepSecs) : "N/A"}, HRV ${latest.hrv || "N/A"}ms, RHR ${latest.restingHR || "N/A"}bpm.
- Manual Feel: ${selectedFeelScore ? selectedFeelScore + "/10 (" + getFeelLabel(selectedFeelScore) + ")" : "Not set"} • Rest Day Override Today: ${restOverrideToday ? "YES" : "NO"}.${pdcLine}${archiveLine}${climbSimLine}${gpxLine}${periodizationLine}${upcomingLine}
- Recent Rides:
${recentRidesSummary || "None"}`;
    }

    function getTodayScheduledContext() {
      const todayStr = isoDate(0);
      const todayEvents = (cachedAllUpcomingEvents || cachedUpcoming || []).filter(e =>
        String(e.start_date_local || "").startsWith(todayStr)
      );
      const isRestScheduled = todayEvents.some(e =>
        (e.category === "NOTE" && /rest|recovery\s*day|off/i.test(`${e.name || ""} ${e.description || ""}`)) ||
        /rest|recovery\s*day|off/i.test(`${e.name || ""} ${e.description || ""}`)
      );
      return { todayStr, todayEvents, isRestScheduled };
    }

    function evaluateReadinessFlags() {
      const latest = (Array.isArray(cachedWellness) && cachedWellness.length) ? (cachedWellness[cachedWellness.length - 1] || {}) : {};
      const ctl = latest.ctl != null ? Number(latest.ctl) : null;
      const atl = latest.atl != null ? Number(latest.atl) : null;
      const tsb = (ctl != null && atl != null) ? Math.round(ctl - atl) : null;
      const sleepHours = latest.sleepSecs ? +(latest.sleepSecs / 3600).toFixed(1) : null;
      const hrv = latest.hrv != null ? Number(latest.hrv) : null;

      const hrvVals = cachedWellness.map(w => w.hrv).filter(v => typeof v === "number" && !isNaN(v) && v > 0);
      const avgHrv = hrvVals.length ? hrvVals.reduce((a, b) => a + b, 0) / hrvVals.length : null;

      const reasons = [];
      if (restOverrideToday) reasons.push("athlete rest-day override enabled");
      if (selectedFeelScore != null && selectedFeelScore <= 4) reasons.push(`manual feel ${selectedFeelScore}/10`);
      if (tsb != null && tsb <= -22) reasons.push(`TSB ${tsb}`);
      if (sleepHours != null && sleepHours < 6.5) reasons.push(`sleep ${sleepHours}h`);
      if (hrv != null && avgHrv != null && hrv < avgHrv * 0.85) reasons.push(`HRV ${Math.round(hrv)}ms vs ~${Math.round(avgHrv)}ms`);

      return {
        tsb,
        sleepHours,
        hrv,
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
      const latestRide = cachedRides[0] || null;
      const latestRideDate = (latestRide?.start_date_local || "").slice(0, 10);
      const rideIsToday = Boolean(latestRide && latestRideDate === todayStr);
      const rideSig = latestRide ? `${latestRide.id || ""}:${latestRideDate}:${Math.round(latestRide.icu_training_load || 0)}:${Math.round(latestRide.moving_time || 0)}` : "";
      const gpxSig = lastParsedGpx ? `${lastParsedGpx.name}:${lastParsedGpx.distKm}:${lastParsedGpx.gainM}` : "";
      const currentSig = `${todayStr}|rest=${isRestScheduled}|ovr=${restOverrideToday}|feel=${selectedFeelScore ?? ""}|flag=${readiness.fatigueFlag}|ev=${todayEvents.map(e => e.name).join(",")}|tsb=${readiness.tsb ?? ""}|hrv=${readiness.hrv ?? ""}|slp=${readiness.sleepHours ?? ""}|ride=${rideSig}|gpx=${gpxSig}`;

      if (!force && localStorage.getItem("icu_brief_date") === todayStr && localStorage.getItem("icu_brief_sig") === currentSig && localStorage.getItem("icu_cached_brief")) {
        out.innerHTML = formatCoachMarkdown(localStorage.getItem("icu_cached_brief"));
        if (typeof renderScienceAiBar === "function") renderScienceAiBar();
        return;
      }

      out.textContent = "Ana is checking your readiness and training load...";
      try {
        const eventSummary = todayEvents.length ? todayEvents.map(e => e.name).join(", ") : "None listed";
        const guardInstruction = isRestScheduled || readiness.fatigueFlag
          ? `GUARDRAIL: Rest is scheduled or recovery flags are elevated (${readiness.reasons.join("; ") || "rest day"}). Do NOT prescribe 4-min VO2 repeats today—recommend rest or an easy recovery spin.`
          : `READINESS: Clear (${readiness.reasons.join("; ") || "metrics green"}).`;

        const rideDebriefInstruction = rideIsToday && latestRide
          ? `TODAY'S RIDE DEBRIEF: The latest ride ("${latestRide.name}", ${fmtDur(latestRide.moving_time)}, ${Math.round((latestRide.distance || 0) / 1000)} km, ${Math.round(latestRide.total_elevation_gain || 0)} m, NP ${Math.round(latestRide.icu_weighted_avg_watts || latestRide.average_watts || 0)}W, Load ${Math.round(latestRide.icu_training_load || 0)}) occurred TODAY (${todayStr}), NOT yesterday. Give a proper debrief of today's ride (effort/load, pacing/climbing takeaway, and recovery/refuel) alongside today's call.`
          : `Note any latest ride impact accurately using its actual date (do not call a ${todayStr} ride "yesterday's ride").`;

        const prompt = `${buildAthleteSnapshot()}
Today Scheduled: ${eventSummary}
${guardInstruction}
${rideDebriefInstruction}

Write a crisp daily brief (120–160 words) as Ana for Mallorca climbing prep (5.0 W/kg 4-min target, 78 kg cut):
1. Call: State today's exact intensity/rest decision in plain coaching language. Do NOT mention protocolRef, rule IDs, or reference rules (especially when no rule applies).
2. Telemetry: Reference CP/W', 4-min W/kg gap, or recent durability (kJ/h / EF) only if present in the snapshot.
3. Debrief: If a ride occurred today (${todayStr}), evaluate pacing/load and recovery; otherwise note the latest ride with its true date.
4. Fueling/Climb cue: One specific carb/protein or cadence/gradient cue.`;
        const reply = await callGemini(prompt);
        out.innerHTML = formatCoachMarkdown(reply);
        localStorage.setItem("icu_cached_brief", reply);
        localStorage.setItem("icu_brief_date", todayStr);
        localStorage.setItem("icu_brief_sig", currentSig);
        if (typeof renderScienceAiBar === "function") renderScienceAiBar();
      } catch (err) {
        out.textContent = `Could not generate brief: ${err.message}`;
      }
    }

    async function runGemini(overridePrompt = null) {
      const input = document.getElementById("customQuestion");
      const btn = document.getElementById("askCoachBtn");
      const q = (overridePrompt ?? input?.value ?? "").trim();
      if (!q) return;

      const isRestDayRequest = /\b(rest\s*day|day\s*off|take\s*today\s*off|off\s*the\s*bike|no\s*ride\s*today|full\s*rest)\b/i.test(q);
      const isSkipOrEasyHome = isRestDayRequest || /skip|skipping|not doing|don't want|do not want|ride home|riding home|easy ride|recovery spin|spin home/i.test(q);
      if (isSkipOrEasyHome) {
        restOverrideToday = true;
        localStorage.setItem("icu_rest_override_date", isoDate(0));
        localStorage.setItem("icu_rest_override_val", "1");
        renderFeedbackWidget();
        if (typeof renderScienceAiBar === "function") renderScienceAiBar();
        render7DayCalendar();
        generateDailyBrief(true);
      }

      coachChatHistory.push({ role: "You", text: q });
      renderCoachChat();
      if (!overridePrompt && input) input.value = "";
      if (btn) btn.disabled = true;

      try {
        const modeNote = isRestDayRequest
          ? "\nATHLETE PREFERENCE: Athlete requested a FULL REST DAY today (0m, 0 TSS) and updated the 7-day plan. Confirm today is Rest and outline how the remaining 6 days adjust."
          : (isSkipOrEasyHome
            ? "\nATHLETE PREFERENCE: Skipping structured work today for an easy ride/spin home. Do NOT prescribe intervals."
            : "");
        const isPowerProfileQuery = /strength|weakness|limiter|power curve|power profile|pdc|sprint|anaerobic|vo2|threshold|endurance|where am i strong|what should i work on/i.test(q);
        const pdcInstruction = isPowerProfileQuery
          ? "\nCOACHING FOCUS: Break down my 42-day Power-Duration Curve (5s, 15s, 1m, 4m, 8m, 20m, 60m in W and W/kg), pinpoint my top physiological strength vs. biggest limiter relative to my Mallorca 4-min 5.0 W/kg goal, and give 2 concrete session prescriptions to close the gap."
          : "\nCOACHING RULE: Use my 42-day Power-Duration Curve (PDC) strengths/limiters and readiness metrics when giving pacing, interval, or training advice. Be specific with watts and W/kg.";

        const wantsScheduleUpdate = /7[-\s]?day|week\s*plan|new\s*plan|plan\s*(my|the)\s*week|replan|build\s*(my|a)?\s*(week|7[-\s]?day)|update\s*(my|the)?\s*(7[-\s]?day|calendar|plan|schedule)|move\s*(today|tomorrow|monday|tuesday|wednesday|thursday|friday|saturday|sunday)|swap\s*(days|workouts|mon|tue|wed|thu|fri|sat|sun)|reschedule|adjust\s*(my|the)?\s*(week|plan|calendar)|recommend\s*a\s*7|(make|set|change|switch|turn)\s+(today|tomorrow|monday|tuesday|wednesday|thursday|friday|saturday|sunday|mon|tue|wed|thu|fri|sat|sun)\s+(to|into|a|an)|take\s+(today|tomorrow|monday|tuesday|wednesday|thursday|friday|saturday|sunday)\s+off/i.test(q);
        const scheduleJsonInstruction = wantsScheduleUpdate
          ? `\nCALENDAR SYNC RULE: Because the athlete is asking about their 7-day plan or schedule changes, AFTER your concise coaching response, append a valid JSON array wrapped in <PLAN_JSON>...</PLAN_JSON> tags containing all 7 days starting ${isoDate(0)}. Each object must have: {"date":"YYYY-MM-DD","title":"Session Name","isRest":false,"durationMins":60,"targetTSS":55,"rationale":"Short reason","description":"- 15m 60% ${getEffectiveFtp()}w\n- 3x4m 112% ${getEffectiveFtp()}w\n- 10m 55% ${getEffectiveFtp()}w"}. For rest days set "isRest":true, "durationMins":0, "targetTSS":0, "description":"".`
          : "";

        const prompt = `${buildAthleteSnapshot()}${modeNote}${pdcInstruction}${scheduleJsonInstruction}

Athlete question: ${q}

Respond directly as Ana, a sharp road cycling coach. Keep it concise, specific with numbers, and actionable.`;
        const rawReply = await callGemini(prompt);
        const parsedReply = extractAndApplyCoachPlanJson(rawReply, { allowProseFallback: wantsScheduleUpdate });
        coachChatHistory.push({ role: "Ana", text: parsedReply.cleanText });
        if (parsedReply.updatedCount > 0) {
          setStatus(`Coach Ana updated ${parsedReply.updatedCount} day${parsedReply.updatedCount === 1 ? "" : "s"} on your 7-Day Calendar`);
        }
      } catch (err) {
        coachChatHistory.push({ role: "Error", text: err.message });
      } finally {
        if (btn) btn.disabled = false;
        renderCoachChat();
      }
    }

    function resolveMonthDayToIso(monthStr, dayNum, refDateStr) {
      const months = {
        jan: 0, january: 0, feb: 1, february: 1, mar: 2, march: 2,
        apr: 3, april: 3, may: 4, jun: 5, june: 5, jul: 6, july: 6,
        aug: 7, august: 7, sep: 8, sept: 8, september: 8,
        oct: 9, october: 9, nov: 10, november: 10, dec: 11, december: 11
      };
      const mIdx = months[String(monthStr || "").toLowerCase()];
      const day = Number(dayNum);
      if (mIdx == null || !Number.isFinite(day) || day < 1 || day > 31) return null;

      const base = new Date(`${refDateStr || isoDate(0)}T12:00:00`);
      let year = base.getFullYear();
      const baseMonth = base.getMonth();
      if (baseMonth === 11 && mIdx === 0) year += 1;
      else if (baseMonth === 0 && mIdx === 11) year -= 1;

      const d = new Date(year, mIdx, day, 12, 0, 0);
      if (d.getMonth() !== mIdx) return null;
      return formatLocalDateIso(d);
    }

    function parseFreeformPlanFromReply(rawText, ftp = DEFAULT_FTP) {
      if (!rawText || typeof rawText !== "string") return [];
      const refIso = isoDate(0);
      const lines = rawText.split(/\r?\n/);
      const results = [];
      const seenDates = new Set();

      const datePattern = /(?:\b(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun)[a-z]*\s*\(?\s*)?([A-Za-z]{3,9})\s+(\d{1,2})(?:st|nd|rd|th)?\s*\)?\s*(?:–|-|:|—)\s*(.+)/i;
      const isoPattern = /^\s*[-*•]?\s*(\d{4}-\d{2}-\d{2})\s*(?:–|-|:|—)\s*(.+)/;

      for (const rawLine of lines) {
        const line = rawLine.replace(/^\s*[-*•]+\s*/, "").replace(/\*\*/g, "").trim();
        if (!line) continue;

        let dateStr = null;
        let rest = "";

        const isoMatch = line.match(isoPattern);
        if (isoMatch) {
          dateStr = isoMatch[1];
          rest = isoMatch[2].trim();
        } else {
          const m = line.match(datePattern);
          if (m) {
            dateStr = resolveMonthDayToIso(m[1], m[2], refIso);
            rest = m[3].trim();
          }
        }

        if (!dateStr || seenDates.has(dateStr)) continue;

        const isRest = /\b(full\s*rest|rest\s*day|off\s*day|day\s*off)\b/i.test(rest) &&
          !/\b(ride|spin|climb|commute|vo2|sweet\s*spot)\b/i.test(rest);
        const titlePart = rest.split(":")[0].replace(/\([^)]*\)/g, "").trim();
        const title = isRest ? "Rest & Recovery Day" : (titlePart.slice(0, 64) || "Coach Session");

        let durationMins = 0;
        if (!isRest) {
          const hrMatch = rest.match(/(\d+(?:\.\d+)?)\s*h(?:r|ours?)?(?:\s*(\d+)\s*m)?/i);
          const minMatch = rest.match(/(\d+)\s*m(?:in)?\b/i);
          if (hrMatch) durationMins = Math.round(Number(hrMatch[1]) * 60 + Number(hrMatch[2] || 0));
          else if (minMatch) durationMins = Number(minMatch[1]);
          else durationMins = 60;
        }

        const tssMatch = rest.match(/~?\s*(\d+)\s*TSS/i);
        const targetTSS = isRest ? 0 : (tssMatch ? Number(tssMatch[1]) : Math.max(20, Math.round(durationMins * 0.85)));

        const pctMatch = rest.match(/(\d+)\s*%\s*(?:of\s*)?FTP/i);
        const wattsMatch = rest.match(/(\d+)\s*-\s*(\d+)\s*W/i);
        let description = "";
        if (!isRest) {
          const p = pctMatch
            ? Number(pctMatch[1])
            : (wattsMatch
                ? Math.max(45, Math.min(130, Math.round(((Number(wattsMatch[1]) + Number(wattsMatch[2])) / 2 / ftp) * 100)))
                : 68);
          const wMain = Math.round((ftp * p) / 100);
          description = `Warmup\n- 10m 55% ${Math.round(ftp * 0.55)}w\n\nMain Set\n- ${Math.max(15, durationMins - 20)}m ${p}% ${wMain}w\n\nCooldown\n- 10m 50% ${Math.round(ftp * 0.50)}w`;
        }

        seenDates.add(dateStr);
        results.push({
          date: dateStr,
          title,
          isRest,
          durationMins,
          targetTSS,
          rationale: rest.slice(0, 180),
          description
        });
      }
      return results;
    }

    async function autoReconcileCoachPlanToIcu(daysArray) {
      const { icuKey } = getCreds();
      if (!icuKey || !Array.isArray(daysArray) || !daysArray.length) return null;
      if (localStorage.getItem("coach_plan_auto_icu_sync") === "0") return null;

      const counts = { created: 0, updated: 0, deleted: 0, failed: 0 };
      for (const d of daysArray) {
        const dateStr = String(d?.date || "").slice(0, 10);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) continue;
        try {
          const res = await syncCoachDayToIcu(dateStr, { replaceExisting: true, silent: true });
          if (counts[res.action] != null) counts[res.action]++;
        } catch {
          counts.failed++;
        }
      }
      return counts;
    }

    function extractAndApplyCoachPlanJson(rawText, opts = {}) {
      if (!rawText || typeof rawText !== "string") return { cleanText: "", updatedCount: 0, parsedFromProse: false };
      const match = rawText.match(/<PLAN_JSON>([\s\S]*?)<\/PLAN_JSON>/i);
      const cleanText = rawText.replace(/<PLAN_JSON>[\s\S]*?<\/PLAN_JSON>/gi, "").trim();
      let parsed = null;
      let parsedFromProse = false;

      if (match) {
        let jsonStr = match[1].trim().replace(/^```(?:json)?/i, "").replace(/```$/i, "").trim();
        if (jsonStr.startsWith("{") && !jsonStr.startsWith("[")) {
          const obj = safeJsonParse(jsonStr, null);
          if (obj && Array.isArray(obj.days)) jsonStr = JSON.stringify(obj.days);
        }
        parsed = safeJsonParse(jsonStr, null);
      } else if (opts.allowProseFallback) {
        const proseDays = parseFreeformPlanFromReply(cleanText, Number(getEffectiveFtp()) || DEFAULT_FTP);
        if (proseDays.length >= 2) {
          parsed = proseDays;
          parsedFromProse = true;
        }
      }

      if (Array.isArray(parsed) && parsed.length) {
        const checked = validateAndSanitizePlanDays(parsed);
        PlanStore.saveDays(checked.validDays);
        if (typeof render7DayCalendar === "function") render7DayCalendar();
        if (checked.warnings.length && typeof setStatus === "function") setStatus(checked.warnings[0]);
        autoReconcileCoachPlanToIcu(checked.validDays).then(counts => {
          if (counts && (counts.updated || counts.created || counts.deleted)) {
            setStatus(`ICU synced: +${counts.created} new, ${counts.updated} updated, -${counts.deleted} cleared`);
            if (typeof syncAll === "function") syncAll(false);
          }
        }).catch(() => {});
        const suffix = parsedFromProse ? " (parsed from reply)" : "";
        return {
          cleanText: `${cleanText}\n\n✓ 7-Day Calendar updated (${checked.validDays.length} days synced${suffix}).`,
          updatedCount: checked.validDays.length,
          parsedFromProse
        };
      }
      return { cleanText, updatedCount: 0, parsedFromProse: false };
    }

    async function generateCoach7DayPlan(fromCalendarTab = false) {
      const btnCoach = document.getElementById("gen7DayCoachBtn");
      const btnCal = document.getElementById("calAskCoachPlanBtn");
      if (btnCoach) { btnCoach.disabled = true; btnCoach.textContent = "Planning..."; }
      if (btnCal) { btnCal.disabled = true; btnCal.textContent = "Planning..."; }
      setStatus("Coach Ana is building your 7-day plan...");
      showError("");

      try {
        const ftp = Number(getEffectiveFtp()) || DEFAULT_FTP;
        const startStr = isoDate(0);
        const prompt = `${buildAthleteSnapshot()}

Task: Build a 7-day Mallorca climbing block starting ${startStr} through ${isoDate(6)}.
Rules:
1. Respect [COMPLETED] rides and [SCHEDULED IN ICU] events unless readiness flags or TSB require a swap.
2. Winter Commute Baseline (Mon–Fri): 30m AM + 30m PM easy commute (Z1–Z2, ~35–50 TSS/day, ~175–250 TSS/week already spoken for). Do NOT add junk miles.
3. Quality Extension Pattern: Keep Mon, Wed, Fri strictly easy Z1–Z2 commutes. Use a 15–20m extension on the PM commute (45–50m total evening leg) for Tue (Key Session #1: 4×4m VO2max/climbing @ ${ftp}W eFTP) and Thu (Key Session #2: 2×12m or 3×8m Sweet Spot/Threshold). Auto-downgrade Thursday to 30m easy if TSB < -12.
4. Weekend Structure: Saturday is Rest (or optional 30m easy) to protect freshness; Sunday is the locked Hard Group Ride anchor with mates (~160–185 TSS, Tempo/Sweet Spot/VO2 spikes). Treat Monday's commute strictly as a Z1–Z2 recovery flush to absorb Sunday's load before Tuesday's VO2max session.
5. Honesty: Note any missing telemetry in "rationale" instead of guessing. Do NOT mention protocolRef, rule IDs, or reference rules.
6. Output: First 3–4 concise bullets on the block's TSB forecast and climbing focus, then <PLAN_JSON>[ ... ]</PLAN_JSON> with all 7 days.
Schema per day:
{"date":"YYYY-MM-DD","title":"Workout Title","isRest":false,"durationMins":60,"targetTSS":55,"rationale":"...","description":"Warmup\n- 15m 60% ${Math.round(ftp * 0.60)}w\n\nMain Set 4x\n- 4m 110% ${Math.round(ftp * 1.10)}w\n- 3m 50% ${Math.round(ftp * 0.50)}w\n\nCooldown\n- 10m 55% ${Math.round(ftp * 0.55)}w"}
7. KAROO RULE: Never use inline repeats like "2x20m ... (5m ...)" or parenthesized watts. Put "Main Set Nx" on its own line, keep step durations summing to durationMins, and use isRest:true / durationMins:0 / targetTSS:0 / description:"" for rest days.`;

        const rawReply = await callGemini(prompt);
        const parsedReply = extractAndApplyCoachPlanJson(rawReply);

        coachChatHistory.push({ role: "You", text: "Build my recommended 7-day training plan." });
        coachChatHistory.push({ role: "Ana", text: parsedReply.cleanText });
        renderCoachChat();

        if (parsedReply.updatedCount > 0) {
          setStatus(`Coach Ana updated your 7-Day Calendar (${parsedReply.updatedCount} days)`);
          if (fromCalendarTab) {
            render7DayCalendar();
          }
        } else {
          setStatus("Coach replied (no structured plan block returned)");
        }
      } catch (err) {
        showError(`Coach 7-Day Plan error: ${err.message}`);
        setStatus("Plan error");
      } finally {
        if (btnCoach) { btnCoach.disabled = false; btnCoach.textContent = "Plan 7 Days"; }
        if (btnCal) { btnCal.disabled = false; btnCal.textContent = "Coach 7d Plan"; }
      }
    }

    function clearCoach7DayOverrides() {
      PlanStore.clearAll();
      setStatus("Reset 7-Day Calendar back to 12-Week Periodization defaults");
    }

    window.addEventListener("coachPlanUpdated", () => {
      if (typeof render7DayCalendar === "function") render7DayCalendar();
      if (typeof generateDailyBrief === "function") generateDailyBrief(false);
    });

    function getSelectedDebriefRide() {
      if (!Array.isArray(cachedRides) || !cachedRides.length) return null;
      if (selectedDebriefRideId != null) {
        const found = cachedRides.find(r => String(r.id) === String(selectedDebriefRideId));
        if (found) return found;
      }
      return cachedRides.find(r => !isEveningRide(r)) || cachedRides[0];
    }

    function selectDebriefRide(activityId, scrollTop = true) {
      selectedDebriefRideId = activityId;
      lastDebriefAnalysisText = "";
      const inlineWrap = document.getElementById("debriefInlineAnalysisWrap");
      if (inlineWrap) inlineWrap.style.display = "none";
      renderRidesTab();
      if (scrollTop) {
        document.getElementById("rideDebriefCard")?.scrollIntoView({ behavior: "smooth", block: "nearest" });
      }
    }

    function setDebriefWindow(days) {
      debriefWindowDays = days === 14 ? 14 : 7;
      document.getElementById("debriefWin7Btn")?.classList.toggle("active", debriefWindowDays === 7);
      document.getElementById("debriefWin14Btn")?.classList.toggle("active", debriefWindowDays === 14);
      renderRidesTab();
    }

    function analyzeSelectedDebriefClimb() {
      const ride = getSelectedDebriefRide();
      if (ride) analyzeRideClimb(ride.id);
    }

    function speakDebriefAnalysis() {
      if (anaSpeechActiveTarget === "debrief" || anaSpeechActiveTarget === "debrief_loading") {
        stopAnaSpeech();
        return;
      }
      if (lastDebriefAnalysisText && typeof speakAnaPhrase === "function") {
        speakAnaPhrase(lastDebriefAnalysisText, { target: "debrief" });
      }
    }

    async function askAnaAboutSelectedRide() {
      const ride = getSelectedDebriefRide();
      if (!ride) return;
      const inlineWrap = document.getElementById("debriefInlineAnalysisWrap");
      const inlineOut = document.getElementById("debriefInlineAnalysis");
      if (inlineWrap) inlineWrap.style.display = "block";
      if (inlineOut) inlineOut.textContent = "Ana is reviewing your ride data...";

      const ftp = Number(getEffectiveFtp()) || DEFAULT_FTP;
      const wt = getLatestWeight();
      const durStr = fmtDur(ride.moving_time);
      const distKm = ((ride.distance || 0) / 1000).toFixed(1);
      const elevM = Math.round(ride.total_elevation_gain || 0);
      const npW = Math.round(ride.icu_weighted_avg_watts || ride.average_watts || 0);
      const avgW = Math.round(ride.average_watts || 0);
      const avgHr = Math.round(ride.average_heartrate || 0);
      const maxHr = Math.round(ride.max_heartrate || 0);
      const load = Math.round(ride.icu_training_load || 0);
      const rideIfPct = Number(ride.icu_intensity || 0);
      const ifVal = rideIfPct > 0 ? (rideIfPct / 100).toFixed(2) : (ftp > 0 && npW > 0 ? (npW / ftp).toFixed(2) : "N/A");
      const viVal = avgW > 0 && npW > 0 ? (npW / avgW).toFixed(2) : "N/A";

      try {
        const prompt = `${buildAthleteSnapshot()}

Debrief this specific ride for me:
- Ride: "${ride.name}" on ${(ride.start_date_local || "").slice(0, 10)}
- Duration: ${durStr} | Distance: ${distKm} km | Climbing: ${elevM} m
- Power: NP ${npW} W, Avg ${avgW} W (${(npW / Math.max(30, wt)).toFixed(2)} W/kg), IF ${ifVal}, VI ${viVal}
- Heart Rate: Avg ${avgHr || "N/A"} bpm, Max ${maxHr || "N/A"} bpm | Training Load: ${load} TSS

Give a crisp 3-bullet debrief (under 85 words total): (1) stimulus & pacing verdict, (2) what it builds toward my Mallorca 5.0 W/kg 4-min climbing goal, and (3) immediate recovery/fuelling action.`;
        const reply = await callGemini(prompt);
        lastDebriefAnalysisText = reply;
        if (inlineOut) inlineOut.innerHTML = formatCoachMarkdown(reply);
        if (typeof speakAnaPhrase === "function") {
          speakAnaPhrase(reply, { target: "debrief" });
        }
      } catch (err) {
        if (inlineOut) inlineOut.textContent = `Debrief error: ${err.message}`;
      }
    }

    function askAnaAboutLatestRide() {
      if (cachedRides[0]) selectedDebriefRideId = cachedRides[0].id;
      goToPage(3);
      askAnaAboutSelectedRide();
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

      thread.innerHTML = coachChatHistory.map((m, idx) => `
        <div style="background:#0f172a; border:1px solid ${m.role === "Ana" ? "var(--accent)" : "var(--border)"}; border-radius:9px; padding:10px 12px; font-size:14px;">
          <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:4px;">
            <div class="kpi-label" style="color:${m.role === "Ana" ? "var(--accent)" : "var(--muted)"};">${escapeHtml(m.role)}</div>
            ${m.role === "Ana" ? `<button type="button" data-chat-speak-idx="${idx}" class="secondary ${anaSpeechActiveTarget === `chat_${idx}` || anaSpeechActiveTarget === `chat_${idx}_loading` ? "speaking-stop" : ""}" style="padding:3px 8px; font-size:12.5px; border-radius:6px;" onclick="speakChatReply(${idx})">${anaSpeechActiveTarget === `chat_${idx}` || anaSpeechActiveTarget === `chat_${idx}_loading` ? "Stop" : "Listen"}</button>` : ""}
          </div>
          <div style="white-space:pre-wrap; line-height:1.5;">${m.role === "Ana" ? formatCoachMarkdown(m.text) : escapeHtml(m.text)}</div>
        </div>
      `).join("");
    }

    function clearCoachChat() {
      coachChatHistory = [];
      renderCoachChat();
    }

    function switchCoachTab(tab) {
      activeCoachTab = tab;
      if (currentPageIdx !== 2) {
        goToPage(2);
      }
      document.getElementById("coachTabBrief")?.classList.toggle("active", tab === "brief");
      document.getElementById("coachTabWorkout")?.classList.toggle("active", tab === "workout");
      document.getElementById("coachTabClimb")?.classList.toggle("active", tab === "climb");

      const bView = document.getElementById("briefView");
      const wView = document.getElementById("workoutView");
      const cView = document.getElementById("climbView");
      if (bView) bView.style.display = tab === "brief" ? "block" : "none";
      if (wView) wView.style.display = tab === "workout" ? "block" : "none";
      if (cView) cView.style.display = tab === "climb" ? "block" : "none";
      if (tab === "climb") {
        syncClimbSimDefaults();
        cView?.scrollIntoView({ behavior: "smooth", block: "nearest" });
      }
    }

    function refreshActiveCoach() {
      if (activeCoachTab === "brief") {
        generateDailyBrief(true);
      } else if (activeCoachTab === "workout") {
        generateWorkout();
      } else if (lastParsedGpx) {
        askAnaAboutGpxRoute();
      } else if (selectedClimbRideId) {
        analyzeRideClimb(selectedClimbRideId);
      } else {
        runClimbSimulation();
      }
    }

    // ============================================================
    // WORKOUT BUILDER & PUSH TO INTERVALS.ICU
    // ============================================================
    function renderWorkoutBuilderState() {
      const ftp = Number(getEffectiveFtp()) || DEFAULT_FTP;
      const badge = document.getElementById("workoutFtpBadge");
      if (badge) badge.textContent = `FTP ${ftp}W`;

      const dateInput = document.getElementById("workoutDate");
      if (dateInput && !dateInput.value) dateInput.value = isoDate(1);
      const targetPhase = get12WeekPhaseForDate(dateInput?.value || isoDate(1));
      const goalInput = document.getElementById("workoutGoal");
      if (goalInput && targetPhase) {
        goalInput.placeholder = `Wk ${targetPhase.weekNum}/12: ${targetPhase.keySession}`;
      }

      const body = document.getElementById("workoutReadinessBody");
      if (body) {
        body.innerHTML = `
          <div style="display:grid; grid-template-columns:repeat(3,1fr); gap:6px; background:#0f172a; border:1px solid var(--border); border-radius:9px; padding:7px 8px;">
            <div>
              <div class="sub" style="font-size:10.5px; color:#38bdf8; font-weight:700;">Z2 Aerobic</div>
              <div style="font-size:12.5px; font-weight:800; color:var(--text);">${Math.round(ftp * 0.62)}–${Math.round(ftp * 0.75)}W</div>
            </div>
            <div>
              <div class="sub" style="font-size:10.5px; color:var(--amber); font-weight:700;">Sweet Spot</div>
              <div style="font-size:12.5px; font-weight:800; color:var(--text);">${Math.round(ftp * 0.88)}–${Math.round(ftp * 0.94)}W</div>
            </div>
            <div>
              <div class="sub" style="font-size:10.5px; color:#f97316; font-weight:700;">4m VO2</div>
              <div style="font-size:12.5px; font-weight:800; color:var(--text);">${Math.round(ftp * 1.12)}–${Math.round(ftp * 1.20)}W</div>
            </div>
          </div>
        `;
      }
    }

    let editingScheduledEventId = null;

    function setWorkoutEditMode(eventId, labelText = "") {
      editingScheduledEventId = eventId ? String(eventId) : null;
      const banner = document.getElementById("workoutEditBanner");
      const bannerText = document.getElementById("workoutEditBannerText");
      const pushBtn = document.getElementById("pushWorkoutBtn");
      const statusEl = document.getElementById("pushStatus");
      if (statusEl) statusEl.style.display = "none";

      if (editingScheduledEventId) {
        if (banner) banner.style.display = "flex";
        if (bannerText) bannerText.textContent = labelText || "Editing Scheduled ICU Workout";
        if (pushBtn) pushBtn.textContent = "Save Changes to Intervals.icu";
      } else {
        if (banner) banner.style.display = "none";
        if (pushBtn) pushBtn.textContent = "Push to Intervals.icu";
      }
    }

    function cancelWorkoutEdit() {
      setWorkoutEditMode(null);
    }

    function applyWorkoutPreset(goalText) {
      const goalInput = document.getElementById("workoutGoal");
      if (goalInput) goalInput.value = goalText;
    }

    async function generateWorkout() {
      const ftp = Number(getEffectiveFtp()) || DEFAULT_FTP;
      const targetDate = document.getElementById("workoutDate")?.value || isoDate(1);
      const targetPhase = get12WeekPhaseForDate(targetDate);
      const goal = document.getElementById("workoutGoal")?.value.trim() || targetPhase?.keySession || "4-minute VO2 max climbing repeats";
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
        stepsEl.value = `Warmup
- 12m ramp 50%-70% ${ftp}w

Main Set 4x
- 4m 115% ${ftp}w
- 4m 55% ${ftp}w

Cooldown
- 10m 50% ${ftp}w`;
        return;
      }

      try {
        const phaseCtx = targetPhase ? ` Active 12-Week Plan: Week ${targetPhase.weekNum}/12 (${targetPhase.phase} — ${targetPhase.focus}).` : "";
        const prompt = `Create an Intervals.icu text workout for a cyclist with FTP ${ftp}W.${phaseCtx} Goal: ${goal}. Target duration: ~${mins} minutes. Output ONLY valid Intervals.icu workout builder lines using % and W grouped under Warmup, Main Set (or Main Set Nx on its own header line), Cooldown. Never use inline parentheses or duplicate watts. No markdown code fences.`;
        const steps = await callGemini(prompt);
        const rawClean = steps.replace(/```[a-z]*\n?/gi, "").trim();
        stepsEl.value = sanitizeIcuWorkoutForKaroo(rawClean, ftp);
      } catch {
        stepsEl.value = `Warmup
- 12m ramp 50%-70%

Main Set 4x
- 4m 115%
- 4m 55%

Cooldown
- 10m 50%`;
      }
    }

    async function pushWorkoutToIcu() {
      const dateStr = document.getElementById("workoutDate")?.value || isoDate(1);
      const name = document.getElementById("workoutName")?.value.trim() || "Ana Adaptive Session";
      const type = document.getElementById("workoutType")?.value || "Ride";
      const rawDescription = document.getElementById("workoutSteps")?.value.trim();
      const statusEl = document.getElementById("pushStatus");

      if (!rawDescription) return;
      const description = sanitizeIcuWorkoutForKaroo(rawDescription, getEffectiveFtp());
      const isEditing = Boolean(editingScheduledEventId);
      const targetPath = isEditing ? `/events/${encodeURIComponent(editingScheduledEventId)}` : "/events";
      const method = isEditing ? "PUT" : "POST";

      if (statusEl) {
        statusEl.style.display = "block";
        statusEl.style.color = "var(--accent)";
        statusEl.textContent = isEditing ? "Updating workout on Intervals.icu..." : "Uploading to Intervals.icu...";
      }

      try {
        await icuFetch(targetPath, {
          method,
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
          statusEl.textContent = isEditing
            ? `Updated "${name}" on ${dateStr}.`
            : `Scheduled "${name}" on ${dateStr}.`;
        }
        if (isEditing) setWorkoutEditMode(null);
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
        list.textContent = "No upcoming workouts scheduled.";
        return;
      }

      list.innerHTML = cachedUpcoming.map((w, idx) => {
        const wKey = w.id != null ? String(w.id) : `${(w.start_date_local || "").slice(0, 10)}_${idx}`;
        const durLabel = w.moving_time ? fmtDur(w.moving_time) : "";
        const subParts = [(w.start_date_local || "").slice(0, 10), w.type || "Ride", durLabel].filter(Boolean).join(" • ");
        return `
        <div class="ride-row" style="padding:8px 0;" onclick="openWorkoutDetail('scheduled', '${escapeHtml(wKey)}', '${escapeHtml((w.start_date_local || "").slice(0, 10))}', ${idx})">
          <div style="min-width:0; flex:1;">
            <div style="font-weight:700; font-size:13.5px; color:var(--text); white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHtml(w.name || "Workout")}</div>
            <div class="sub" style="font-size:11.5px; margin-top:1px;">${escapeHtml(subParts)}</div>
          </div>
          <div style="text-align:right; flex-shrink:0; margin-left:8px;">
            <div style="font-size:12.5px; font-weight:800; color:var(--accent);">${w.icu_training_load ? Math.round(w.icu_training_load) + " TSS" : "Ride"}</div>
            <div class="sub" style="font-size:10.5px; color:var(--accent);">Intervals ›</div>
          </div>
        </div>
      `;
      }).join("");
    }

    // ============================================================
    // RIDES & POWER ZONE DISTRIBUTION
    // ============================================================
    
    // ============================================================
    // COLOURFUL WORKOUT EFFECTIVENESS RATING ENGINE
    // ============================================================
    function isEveningRide(ride) {
      if (!ride) return false;
      const name = String(ride.name || "").toLowerCase();
      // Never mislabel an explicit morning / AM ride as an Evening Ride
      if (/\b(morning|am|breakfast|sunrise|dawn)\b/.test(name) && !/\bevening\b/.test(name)) {
        return false;
      }
      if (/\b(evening|pm|afternoon|night)\b/.test(name)) return true;
      const timePart = String(ride.start_date_local || "").slice(11, 13);
      const hour = timePart ? Number(timePart) : NaN;
      return Number.isFinite(hour) && hour >= 17;
    }

    function getDisplayRideLabel(ride) {
      if (!ride) return "Ride";
      const rawName = String(ride.name || "").trim();
      if (isEveningRide(ride)) return rawName || "Evening Ride";
      return rawName || "Ride";
    }

    function findMatchedPlannedEventForRide(ride, usedEventIds = null) {
      if (!ride || isEveningRide(ride)) return null;
      const rDate = (ride.start_date_local || "").slice(0, 10);
      const allEvents = []
        .concat(Array.isArray(window.cachedEvents) ? window.cachedEvents : [])
        .concat(Array.isArray(typeof cachedAllUpcomingEvents !== "undefined" ? cachedAllUpcomingEvents : null) ? cachedAllUpcomingEvents : [])
        .concat(Array.isArray(typeof cachedUpcoming !== "undefined" ? cachedUpcoming : null) ? cachedUpcoming : []);
      if (!allEvents.length) return null;

      const isUsable = ev => ev && (!usedEventIds || !usedEventIds.has(String(ev.id)));

      if (ride.paired_event_id != null) {
        const direct = allEvents.find(e => isUsable(e) && String(e.id) === String(ride.paired_event_id));
        if (direct) return direct;
      }

      const sameDayWorkouts = allEvents.filter(e => {
        if (!isUsable(e)) return false;
        const eDate = (e.start_date_local || e.date || "").slice(0, 10);
        return eDate === rDate && (e.category === "WORKOUT" || e.workout_doc || e.icu_training_load > 0 || e.moving_time > 0);
      });
      if (!sameDayWorkouts.length) return null;
      if (sameDayWorkouts.length === 1) return sameDayWorkouts[0];

      const rideLoad = Number(ride.icu_training_load || 0);
      const rideDur = Number(ride.moving_time || 0);
      const rideMs = Date.parse(ride.start_date_local || "");
      const rideName = String(ride.name || "").toLowerCase();
      const keywords = ["vo2", "sweet spot", "threshold", "tempo", "commute", "recovery", "endurance", "group", "sprint", "interval", "climb", "easy", "z2", "z1"];

      const scoreCandidate = ev => {
        let score = 0;
        const evLoad = Number(ev.icu_training_load || ev.load || 0);
        const evDur = Number(ev.moving_time || ev.duration || 0);
        const evName = String(ev.name || "").toLowerCase();

        // 1. Training load / TSS similarity (up to 40 pts)
        if (rideLoad > 0 && evLoad > 0) {
          const loadRatio = Math.min(rideLoad, evLoad) / Math.max(rideLoad, evLoad);
          score += loadRatio * 40;
        }
        // 2. Duration similarity (up to 30 pts)
        if (rideDur > 0 && evDur > 0) {
          const durRatio = Math.min(rideDur, evDur) / Math.max(rideDur, evDur);
          score += durRatio * 30;
        }
        // 3. Name keyword overlap (up to 20 pts)
        const hits = keywords.filter(k => rideName.includes(k) && evName.includes(k)).length;
        if (hits > 0) score += Math.min(20, hits * 10);
        // 4. Time-of-day proximity (up to 10 pts)
        const evMs = Date.parse(ev.start_date_local || `${rDate}T09:00:00`);
        if (Number.isFinite(rideMs) && Number.isFinite(evMs)) {
          const diffHours = Math.abs(evMs - rideMs) / 3600000;
          score += Math.max(0, 10 - diffHours * 1.25);
        }
        return score;
      };

      sameDayWorkouts.sort((a, b) => scoreCandidate(b) - scoreCandidate(a));
      return sameDayWorkouts[0];
    }

    function isNonWorkoutMorningSpin(ride) {
      if (!ride || isEveningRide(ride)) return false;
      const name = String(ride.name || "").toLowerCase();
      const dur = Number(ride.moving_time || 0);
      const load = Number(ride.icu_training_load || 0);
      const ifVal = Number(ride.icu_intensity || 0) / 100;
      const hour = Number(String(ride.start_date_local || "").slice(11, 13));
      const isMorningTime = Number.isFinite(hour) && hour < 11;
      const isMorningNamed = /\b(morning|am|commute|coffee|school|errand|spin)\b/.test(name);
      const isShortLight = (dur > 0 && dur < 2700) || (load > 0 && load < 30);
      const isEasy = ifVal <= 0 || ifVal < 0.72;
      return (isMorningNamed || isMorningTime) && isShortLight && isEasy;
    }

    function computeWorkoutEffectiveness(ride, planned) {
      if (!ride || isEveningRide(ride) || !planned) return null;
      const ftp = typeof getEffectiveFtp === "function" ? getEffectiveFtp() : DEFAULT_FTP;
      const actualLoad = Number(ride.icu_training_load || 0);
      const actualDur = Number(ride.moving_time || 0);
      const actualNp = Number(ride.icu_weighted_avg_watts || ride.average_watts || 0);
      const hasPower = actualNp > 0;
      const icuIntensityPct = Number(ride.icu_intensity || 0);
      const reportedIf = icuIntensityPct > 0 ? icuIntensityPct / 100 : 0;
      const actualIf = reportedIf > 0 ? reportedIf : (hasPower && ftp > 0 ? actualNp / ftp : 0);
      const hasHr = Number(ride.average_heartrate || 0) > 0;
      const rawEf = hasPower ? Number(ride.icu_efficiency_factor || (hasHr ? actualNp / Number(ride.average_heartrate) : 0)) : 0;
      const actualEf = Number.isFinite(rawEf) && rawEf > 0 ? rawEf : 0;

      const plannedLoad = planned ? Number(planned.icu_training_load || planned.load || 0) : 0;
      const plannedDur = planned ? Number(planned.moving_time || planned.duration || 0) : 0;
      const plannedIf = planned ? Number(planned.icu_intensity || 0) / 100 : 0;
      const isMatched = Boolean(planned && (plannedLoad > 0 || plannedDur > 0 || planned.name));

      const zRaw = Array.isArray(ride.icu_zone_times) ? ride.icu_zone_times : [];
      const zVals = zRaw.slice(0, 7).map(z => (typeof z === "object" ? Number(z?.secs || 0) : Number(z || 0)));
      const zSum = zVals.reduce((a, b) => a + b, 0);
      const zPct = zSum > 0 ? zVals.map(v => v / zSum) : [0, 0, 0, 0, 0, 0, 0];
      const easyShare = (zPct[0] || 0) + (zPct[1] || 0);
      const midShare = (zPct[2] || 0) + (zPct[3] || 0);
      const highShare = (zPct[4] || 0) + (zPct[5] || 0) + (zPct[6] || 0);

      // 1. Load score: never self-anchor unplanned rides to actualLoad / actualLoad = 100%
      let loadScore = 65;
      if (isMatched && plannedLoad > 0 && actualLoad > 0) {
        const ratio = actualLoad / plannedLoad;
        loadScore = Math.max(25, Math.min(100, Math.round(100 - Math.abs(1 - ratio) * 95)));
      } else if (isMatched && plannedDur > 0 && actualDur > 0) {
        const ratio = actualDur / plannedDur;
        loadScore = Math.max(25, Math.min(100, Math.round(100 - Math.abs(1 - ratio) * 90)));
      } else {
        const durFactor = actualDur > 0 ? (actualDur / 3600) * 65 : 0;
        const tssFactor = actualLoad > 0 ? (actualLoad / 45) * 65 : 0;
        loadScore = Math.max(20, Math.min(85, Math.round(Math.max(durFactor, tssFactor))));
      }

      // 2. Intensity score: decoupled from raw IF clamping; reflects zone/stimulus fit on unplanned rides
      let intScore = 72;
      if (isMatched && hasPower && plannedIf > 0 && actualIf > 0) {
        const diff = Math.abs(actualIf - plannedIf);
        intScore = Math.max(25, Math.min(100, Math.round(100 - diff * 240)));
      } else if (hasPower) {
        if (actualIf >= 0.85) {
          intScore = Math.max(60, Math.min(95, Math.round(55 + highShare * 80 + midShare * 30)));
        } else if (actualIf >= 0.72) {
          intScore = Math.max(55, Math.min(88, Math.round(50 + midShare * 70 + (zPct[1] || 0) * 25)));
        } else {
          intScore = Math.max(40, Math.min(76, Math.round(42 + easyShare * 35)));
        }
      } else {
        intScore = Math.min(75, loadScore);
      }

      // 3. Execution quality / EF (do not fake 82% when HR/EF is missing)
      let execScore = 70;
      if (hasPower && actualEf > 0) {
        if (actualEf >= 1.55) execScore = 96;
        else if (actualEf >= 1.35) execScore = 88;
        else if (actualEf >= 1.15) execScore = 78;
        else execScore = 66;
      } else if (hasHr) {
        execScore = 76;
      } else {
        execScore = 65;
      }

      let total = isMatched
        ? (hasPower
            ? Math.round(loadScore * 0.35 + intScore * 0.35 + execScore * 0.30)
            : Math.round(loadScore * 0.65 + execScore * 0.35))
        : (hasPower
            ? Math.round(execScore * 0.50 + intScore * 0.32 + loadScore * 0.18)
            : Math.round(execScore * 0.55 + loadScore * 0.45));
      total = Math.max(1, Math.min(100, total));

      const isShortUnplanned = !isMatched && (actualDur < 2700 || actualLoad < 30);
      if (isShortUnplanned) {
        total = Math.min(79, total);
      }

      let grade = "B", label = "Solid Session", tier = "solid";
      if (total >= 88 && !isShortUnplanned) {
        grade = "A+";
        label = "Nailed It";
        tier = "elite";
      } else if (total >= 78) {
        grade = "A";
        label = isShortUnplanned ? "Block Credit" : "On Target";
        tier = "solid";
      } else if (total >= 62) {
        grade = "B";
        label = isShortUnplanned ? "Block Check" : "Mixed Hit";
        tier = "solid";
      } else {
        grade = "C";
        label = "Off Plan";
        tier = "low";
      }

      const loadDeltaPct = isMatched && plannedLoad > 0 && actualLoad > 0
        ? Math.round(((actualLoad - plannedLoad) / plannedLoad) * 100)
        : null;
      const verdict = isMatched
        ? (total >= 85 ? "Right on prescription — great training stimulus." : total >= 70 ? "Good session with minor pacing drift vs plan." : "Load or intensity diverged from the planned workout.")
        : (isShortUnplanned
            ? "Unplanned short spin — block credit only (A+ reserved for full/planned sessions)."
            : "Unplanned ride — scored against productive training zone & efficiency.");

      return {
        total, grade, label, tier, isMatched, isShortUnplanned, hasEf: actualEf > 0,
        plannedName: planned ? (planned.name || "Planned Workout") : "Unplanned Ride",
        loadScore, intScore, execScore,
        actualLoad: Math.round(actualLoad),
        plannedLoad: Math.round(plannedLoad),
        actualIf: actualIf > 0 ? actualIf.toFixed(2) : "--",
        plannedIf: plannedIf > 0 ? plannedIf.toFixed(2) : "--",
        actualEf: actualEf > 0 ? actualEf.toFixed(2) : "N/A",
        loadDeltaPct,
        verdict
      };
    }

    function renderWorkoutEffectiveness(ride) {
      const el = document.getElementById("workoutEffectivenessCard");
      if (!el) return;
      if (!ride) {
        el.style.display = "none";
        el.innerHTML = "";
        return;
      }
      const planned = findMatchedPlannedEventForRide(ride);
      const eff = computeWorkoutEffectiveness(ride, planned);
      if (!eff) {
        const titleText = getDisplayRideLabel(ride) || (isEveningRide(ride) ? "Evening Ride" : "Ride");
        el.className = "eff-card";
        el.style.display = "block";
        el.innerHTML = `
          <div style="display:flex; align-items:center; justify-content:space-between; gap:10px;">
            <div>
              <div class="kpi-label" style="color:var(--accent); font-size:12.5px;">Ride Classification</div>
              <div style="font-size:14px; font-weight:800; color:#fff; margin-top:2px;">${escapeHtml(titleText)}</div>
              <div class="sub" style="font-size:11.5px; color:#cbd5e1;">Not treated or rated as a workout.</div>
            </div>
            <span class="eff-pill eff-pill-solid">${escapeHtml(titleText)}</span>
          </div>
        `;
        return;
      }
      const deltaStr = eff.loadDeltaPct === null ? "" : ` (${eff.loadDeltaPct >= 0 ? "+" : ""}${eff.loadDeltaPct}% load)`;
      el.className = `eff-card tier-${eff.tier}`;
      el.style.display = "block";
      el.innerHTML = `
        <div style="display:flex; align-items:center; gap:12px; margin-bottom:10px;">
          <div class="eff-grade-orb eff-orb-${eff.tier}">
            <div style="font-size:19px; line-height:1;">${eff.grade}</div>
            <div style="font-size:10px; font-weight:800; opacity:0.9;">${eff.total}/100</div>
          </div>
          <div style="min-width:0; flex:1;">
            <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
              <span class="kpi-label" style="color:#f8fafc; font-size:12.5px;">Workout Effectiveness</span>
              <span class="eff-pill eff-pill-${eff.tier}">${eff.label}</span>
            </div>
            <div style="font-size:13.5px; font-weight:800; color:#fff; margin-top:2px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">
              ${escapeHtml(eff.isMatched ? "vs. " + eff.plannedName : "Unplanned · Block Check")}${escapeHtml(deltaStr)}
            </div>
            <div class="sub" style="font-size:11.5px; color:#e2e8f0; margin-top:2px;">${escapeHtml(eff.verdict)}</div>
          </div>
        </div>
        <div style="display:grid; grid-template-columns:repeat(3,1fr); gap:10px;">
          <div>
            <div style="display:flex; justify-content:space-between; font-size:10.5px; font-weight:700; color:#cbd5e1;">
              <span>Load</span><span>${eff.loadScore}%</span>
            </div>
            <div class="eff-bar-track"><div class="eff-bar-fill eff-bar-load" style="width:${eff.loadScore}%"></div></div>
            <div class="sub" style="font-size:10px; margin-top:2px;">${eff.actualLoad}${eff.isMatched ? " / " + eff.plannedLoad : ""} TSS</div>
          </div>
          <div>
            <div style="display:flex; justify-content:space-between; font-size:10.5px; font-weight:700; color:#cbd5e1;">
              <span>Intensity</span><span>${eff.intScore}%</span>
            </div>
            <div class="eff-bar-track"><div class="eff-bar-fill eff-bar-int" style="width:${eff.intScore}%"></div></div>
            <div class="sub" style="font-size:10px; margin-top:2px;">IF ${eff.actualIf}${eff.isMatched ? " vs " + eff.plannedIf : ""}</div>
          </div>
          <div>
            <div style="display:flex; justify-content:space-between; font-size:10.5px; font-weight:700; color:#cbd5e1;">
              <span>Execution</span><span>${eff.execScore}%</span>
            </div>
            <div class="eff-bar-track">${eff.hasEf ? `<div class="eff-bar-fill eff-bar-exec" style="width:${eff.execScore}%"></div>` : ""}</div>
            <div class="sub" style="font-size:10px; margin-top:2px;">EF ${eff.actualEf}</div>
          </div>
        </div>
      `;
    }

    function renderRidesTab() {
      const cutoff = isoDate(-debriefWindowDays);
      const blockRides = cachedRides.filter(r => (r.start_date_local || "").slice(0, 10) >= cutoff);

      const winTitle = document.getElementById("ridesWindowTitle");
      if (winTitle) winTitle.textContent = `${debriefWindowDays}-Day Block Volume`;

      const badge = document.getElementById("ridesSummaryBadge");
      if (badge) badge.textContent = `(${blockRides.length} ride${blockRides.length === 1 ? "" : "s"})`;

      const totalSecs = blockRides.reduce((s, r) => s + (r.moving_time || 0), 0);
      const totalDist = blockRides.reduce((s, r) => s + (r.distance || 0), 0) / 1000;
      const totalElev = blockRides.reduce((s, r) => s + (r.total_elevation_gain || 0), 0);
      const totalLoad = blockRides.reduce((s, r) => s + (r.icu_training_load || 0), 0);

      const grid = document.getElementById("ridesSummaryGrid");
      if (grid) {
        grid.innerHTML = `
          <div style="background:#0f172a; border:1px solid var(--border); border-radius:8px; padding:7px 4px;">
            <div class="sub">Time</div>
            <div style="font-size:14px; font-weight:800;">${fmtDur(totalSecs)}</div>
          </div>
          <div style="background:#0f172a; border:1px solid var(--border); border-radius:8px; padding:7px 4px;">
            <div class="sub">Distance</div>
            <div style="font-size:14px; font-weight:800;">${Math.round(totalDist)} km</div>
          </div>
          <div style="background:#0f172a; border:1px solid var(--border); border-radius:8px; padding:7px 4px;">
            <div class="sub">Climbing</div>
            <div style="font-size:14px; font-weight:800;">${Math.round(totalElev)} m</div>
          </div>
          <div style="background:#0f172a; border:1px solid var(--border); border-radius:8px; padding:7px 4px;">
            <div class="sub">Load</div>
            <div style="font-size:14px; font-weight:800; color:var(--amber);">${Math.round(totalLoad)}</div>
          </div>
        `;
      }

      const activeRide = getSelectedDebriefRide();
      const isLatest = activeRide && cachedRides[0] && String(activeRide.id) === String(cachedRides[0].id);
      const cardLabel = document.getElementById("debriefCardLabel");
      const titleEl = document.getElementById("debriefRideTitle");
      const metaEl = document.getElementById("postRideMeta");
      const metricsEl = document.getElementById("debriefMetricsGrid");
      const insightsEl = document.getElementById("debriefInsightsRow");

      if (!activeRide) {
        if (cardLabel) cardLabel.textContent = "Ride Debrief";
        if (titleEl) titleEl.textContent = "No recent ride found";
        if (metaEl) metaEl.textContent = "Sync Intervals.icu to populate your ride debrief.";
        if (metricsEl) metricsEl.innerHTML = "";
        if (insightsEl) insightsEl.innerHTML = "";
        renderLastRidePowerZones(null);
      } else {
        const ftp = Number(getEffectiveFtp()) || DEFAULT_FTP;
        const wt = getLatestWeight();
        const dateStr = (activeRide.start_date_local || "").slice(0, 10);
        const startTimeStr = (activeRide.start_date_local || "").slice(11, 16);
        const durStr = fmtDur(activeRide.moving_time);
        const distKm = (activeRide.distance || 0) / 1000;
        const elevM = Math.round(activeRide.total_elevation_gain || 0);
        const npW = Math.round(activeRide.icu_weighted_avg_watts || activeRide.average_watts || 0);
        const avgW = Math.round(activeRide.average_watts || 0);
        const maxW = Math.round(activeRide.max_watts || 0);
        const avgHr = Math.round(activeRide.average_heartrate || 0);
        const maxHr = Math.round(activeRide.max_heartrate || 0);
        const load = Math.round(activeRide.icu_training_load || 0);
        const avgSpdKmh = activeRide.average_speed
          ? (Number(activeRide.average_speed) * 3.6)
          : (activeRide.moving_time > 0 ? distKm / (activeRide.moving_time / 3600) : 0);
        const wkg = npW > 0 && wt > 0 ? (npW / wt).toFixed(2) : "--";
        const reportedIfPct = Number(activeRide.icu_intensity || 0);
        const ifVal = reportedIfPct > 0 ? (reportedIfPct / 100) : (npW > 0 && ftp > 0 ? (npW / ftp) : null);
        const viVal = npW > 0 && avgW > 0 ? (npW / avgW) : null;
        const kjWork = activeRide.icu_joules
          ? Math.round(activeRide.icu_joules / 1000)
          : (avgW > 0 && activeRide.moving_time > 0 ? Math.round((avgW * activeRide.moving_time) / 1000) : null);
        const stravaId = activeRide.strava_id || (activeRide.external_id && /^\d+$/.test(String(activeRide.external_id)) ? activeRide.external_id : null);

        if (cardLabel) cardLabel.textContent = isLatest ? "Ride Debrief · Latest Ride" : "Ride Debrief · Selected Ride";
        if (titleEl) titleEl.textContent = getDisplayRideLabel(activeRide);
        if (metaEl) {
          metaEl.innerHTML = `${escapeHtml(dateStr)}${startTimeStr ? " at " + escapeHtml(startTimeStr) : ""} • ${escapeHtml(activeRide.type || "Ride")}${stravaId ? ` • <a href="https://www.strava.com/activities/${escapeHtml(String(stravaId))}" target="_blank" rel="noopener" style="color:var(--amber); font-weight:700;">View on Strava ↗</a>` : ""}`;
        }

        if (metricsEl) {
          metricsEl.innerHTML = `
            <div style="padding:8px 8px; border-right:1px solid rgba(51,65,85,0.55); border-bottom:1px solid rgba(51,65,85,0.55); text-align:left;">
              <div style="font-size:15px; font-weight:800; color:var(--text); line-height:1.2;">${durStr}</div>
              <div class="sub" style="font-size:12.5px; margin-top:2px;">Time${avgSpdKmh > 0 ? " • " + avgSpdKmh.toFixed(1) + " km/h" : ""}</div>
            </div>
            <div style="padding:8px 8px; border-right:1px solid rgba(51,65,85,0.55); border-bottom:1px solid rgba(51,65,85,0.55); text-align:left;">
              <div style="font-size:15px; font-weight:800; color:var(--text); line-height:1.2;">${distKm.toFixed(1)} km</div>
              <div class="sub" style="font-size:12.5px; margin-top:2px;">Dist${kjWork != null ? " • " + kjWork + " kJ" : ""}</div>
            </div>
            <div style="padding:8px 8px; border-bottom:1px solid rgba(51,65,85,0.55); text-align:left;">
              <div style="font-size:15px; font-weight:800; color:var(--green); line-height:1.2;">${elevM} m</div>
              <div class="sub" style="font-size:12.5px; margin-top:2px;">Climb${distKm > 0.5 ? " • " + Math.round(elevM / distKm) + " m/km" : ""}</div>
            </div>
            <div style="padding:8px 8px; border-right:1px solid rgba(51,65,85,0.55); text-align:left;">
              <div style="font-size:15px; font-weight:800; color:var(--accent); line-height:1.2;">${npW > 0 ? npW + " W" : "--"}</div>
              <div class="sub" style="font-size:12.5px; margin-top:2px;">NP${avgW > 0 ? " • Avg " + avgW + "W" : ""}</div>
            </div>
            <div style="padding:8px 8px; border-right:1px solid rgba(51,65,85,0.55); text-align:left;">
              <div style="font-size:15px; font-weight:800; color:var(--text); line-height:1.2;">${wkg} W/kg</div>
              <div class="sub" style="font-size:12.5px; margin-top:2px;">${ifVal != null ? "IF " + ifVal.toFixed(2) : "IF --"}${viVal != null ? " • VI " + viVal.toFixed(2) : ""}</div>
            </div>
            <div style="padding:8px 8px; text-align:left;">
              <div style="font-size:15px; font-weight:800; color:var(--amber); line-height:1.2;">${load} TSS</div>
              <div class="sub" style="font-size:12.5px; margin-top:2px;">Load${avgHr > 0 ? " • " + avgHr + " bpm" : ""}</div>
            </div>
          `;
        }

        if (insightsEl) {
          const pills = [];
          if (ifVal != null) {
            let stimLabel = "Recovery / Easy";
            let stimColor = "var(--muted)";
            if (ifVal >= 0.95) { stimLabel = "Threshold / Race Effort"; stimColor = "var(--pink)"; }
            else if (ifVal >= 0.85) { stimLabel = "Sweet Spot / Tempo"; stimColor = "var(--amber)"; }
            else if (ifVal >= 0.72) { stimLabel = "Solid Aerobic Endurance"; stimColor = "var(--green)"; }
            else if (ifVal >= 0.60) { stimLabel = "Base Z2 Spin"; stimColor = "var(--accent)"; }
            pills.push(`<span style="background:#0f172a; border:1px solid var(--border); border-radius:999px; padding:4px 9px; font-size:12.5px; font-weight:700; color:${stimColor};">Stimulus: ${stimLabel}</span>`);
          }
          if (viVal != null) {
            const paceTag = viVal <= 1.05 ? "Steady Pacing" : (viVal <= 1.12 ? "Moderate Surge" : "Punchy / Variable");
            pills.push(`<span style="background:#0f172a; border:1px solid var(--border); border-radius:999px; padding:4px 9px; font-size:12.5px; font-weight:700; color:var(--text);">Pacing: ${paceTag} (VI ${viVal.toFixed(2)})</span>`);
          }
          if (avgW > 0 && avgHr > 0) {
            const ef = (npW / avgHr).toFixed(2);
            pills.push(`<span style="background:#0f172a; border:1px solid var(--border); border-radius:999px; padding:4px 9px; font-size:12.5px; font-weight:700; color:var(--accent);">EF: ${ef} W/bpm</span>`);
          }
          if (kjWork != null && kjWork > 0) {
            const estCarbG = Math.round(kjWork * 0.14);
            pills.push(`<span style="background:#0f172a; border:1px solid var(--border); border-radius:999px; padding:4px 9px; font-size:12.5px; font-weight:700; color:var(--green);">Refuel ~${estCarbG}g carbs</span>`);
          }
          insightsEl.innerHTML = pills.join("");
        }

        renderLastRidePowerZones(activeRide);
        renderWorkoutEffectiveness(activeRide);
      }

      const list = document.getElementById("ridesList");
      if (!list) return;
      if (!cachedRides.length) {
        list.textContent = "No rides recorded in the last 14 days.";
        return;
      }

      const usedPlannedIds = new Set();
      const matchedEventByRideId = new Map();
      const ridesByPriority = cachedRides.slice(0, 14).filter(r => !isEveningRide(r)).slice().sort((a, b) => {
        const aScore = Number(a.icu_training_load || 0) * 10 + Number(a.icu_weighted_avg_watts || a.average_watts || 0);
        const bScore = Number(b.icu_training_load || 0) * 10 + Number(b.icu_weighted_avg_watts || b.average_watts || 0);
        return bScore - aScore;
      });
      for (const pr of ridesByPriority) {
        const ev = findMatchedPlannedEventForRide(pr, usedPlannedIds);
        if (ev && ev.id != null) {
          usedPlannedIds.add(String(ev.id));
          matchedEventByRideId.set(String(pr.id), ev);
        }
      }

      const activeIdStr = activeRide ? String(activeRide.id) : "";
      list.innerHTML = cachedRides.slice(0, 14).map(r => {
        const isSelected = String(r.id) === activeIdStr;
        const stravaId = r.strava_id || (r.external_id && /^\d+$/.test(String(r.external_id)) ? r.external_id : null);
        const rowNp = Math.round(r.icu_weighted_avg_watts || r.average_watts || 0);
        const rowTss = Math.round(r.icu_training_load || 0);
        const rowIsEvening = isEveningRide(r);
        const rowIsMorningSkip = !rowIsEvening && isNonWorkoutMorningSpin(r);
        const rowTitle = getDisplayRideLabel(r);
        const rowEff = (rowIsEvening || rowIsMorningSkip) ? null : computeWorkoutEffectiveness(r, matchedEventByRideId.get(String(r.id)) || null);
        const rowEffBadge = rowIsEvening
          ? `<span class="eff-pill eff-pill-solid" style="margin-left:6px; font-size:9.5px; padding:1px 6px;">Evening Ride</span>`
          : rowIsMorningSkip
          ? `<span class="eff-pill eff-pill-solid" style="margin-left:6px; font-size:9.5px; padding:1px 6px;">Morning Ride</span>`
          : (rowEff ? `<span class="eff-pill eff-pill-${rowEff.tier}" style="margin-left:6px; font-size:9.5px; padding:1px 6px;">${rowEff.grade} ${rowEff.total}</span>` : "");
        return `
          <div class="ride-row" style="padding:8px 0; ${isSelected ? "background:rgba(56,189,248,0.09); margin:0 -8px; padding:8px 8px; border-radius:8px; border-bottom-color:transparent;" : ""}" onclick="selectDebriefRide('${escapeHtml(String(r.id))}')">
            <div style="min-width:0; flex:1;">
              <div style="display:flex; justify-content:space-between; align-items:baseline; gap:8px;">
                <div style="font-weight:700; font-size:13.5px; color:${isSelected ? "var(--accent)" : "var(--text)"}; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">
                  ${isSelected ? "▶ " : ""}${escapeHtml(rowTitle)}${rowEffBadge}
                </div>
                <div style="font-size:12.5px; font-weight:800; color:var(--accent); flex-shrink:0;">
                  ${rowNp > 0 ? rowNp + "W" : "--"} <span style="color:var(--muted); font-weight:600;">•</span> <span style="color:var(--amber);">${rowTss} TSS</span>
                </div>
              </div>
              <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-top:2px;">
                <div class="sub" style="font-size:11.5px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">
                  ${escapeHtml((r.start_date_local || "").slice(0, 10))} • ${fmtDur(r.moving_time)} • ${((r.distance || 0) / 1000).toFixed(1)} km • ${Math.round(r.total_elevation_gain || 0)} m
                </div>
                <div style="display:flex; gap:8px; align-items:center; flex-shrink:0;">
                  ${stravaId ? `<a href="https://www.strava.com/activities/${escapeHtml(String(stravaId))}" target="_blank" rel="noopener" onclick="event.stopPropagation()" class="sub" style="font-size:12.5px; color:var(--amber); font-weight:700; text-decoration:none;">Strava ↗</a>` : ""}
                  <a href="#" onclick="event.preventDefault(); event.stopPropagation(); analyzeRideClimb('${escapeHtml(String(r.id))}')" class="sub" style="font-size:12.5px; color:var(--green); font-weight:700; text-decoration:none;">Climb →</a>
                </div>
              </div>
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
        const pcts = vals.map(v => Math.round((v / total) * 100));
        const inlineParts = pcts
          .map((p, i) => (i < 4 || p > 0 ? `${labels[i]} ${p}%` : null))
          .filter(Boolean);
        summary.textContent = inlineParts.join(" · ");
      }

      const dpr = window.devicePixelRatio || 1;
      const rect = canvas.getBoundingClientRect();
      const parentW = canvas.parentElement?.getBoundingClientRect().width || 0;
      const w = Math.max(260, rect.width || parentW || 340);
      const h = 145;
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      const ctx = canvas.getContext("2d");
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, w, h);

      const maxV = Math.max(...vals, 60);
      const barW = (w - 28) / vals.length * 0.65;
      vals.forEach((v, i) => {
        const x = 14 + (i + 0.5) * ((w - 28) / vals.length) - barW / 2;
        const barH = (v / maxV) * (h - 44);
        const y = h - 22 - barH;
        ctx.fillStyle = colors[i] || "#38bdf8";
        ctx.fillRect(x, y, barW, Math.max(2, barH));

        const pct = Math.round((v / total) * 100);
        if (pct > 0) {
          ctx.fillStyle = "#e2e8f0";
          ctx.font = "10px sans-serif";
          ctx.fillText(`${pct}%`, x + 1, Math.max(11, y - 4));
        }

        ctx.fillStyle = "#94a3b8";
        ctx.font = "11px sans-serif";
        ctx.fillText(labels[i], x + 2, h - 6);
      });
    }

    async function analyzeRideClimb(activityId) {
      selectedClimbRideId = activityId;
      goToPage(2);
      switchCoachTab("climb");

      const ride = cachedRides.find(r => String(r.id) === String(activityId));
      const sumBox = document.getElementById("climbSummaryBox");
      const out = document.getElementById("climbOutput");
      const elevGain = Math.round(ride?.total_elevation_gain || 0);
      const distKm = Math.round((ride?.distance || 0) / 1000);
      const npWatts = Math.round(ride?.icu_weighted_avg_watts || ride?.average_watts || 0);
      const durLabel = fmtDur(ride?.moving_time);

      if (sumBox && ride) {
        sumBox.innerHTML = `<div class="climb-pill"><strong>${escapeHtml(ride.name)}</strong><div class="sub">${durLabel} • ${elevGain} m climbing • NP ${npWatts}W</div></div>`;
      }
      if (!out) return;

      if (ride && typeof speakAnaPhrase === "function") {
        speakAnaPhrase(`${ride.name}. ${durLabel}, ${distKm} kilometers, ${elevGain} meters climbing, ${npWatts} watts.`, { target: "coach" });
      }

      out.textContent = "Ana is inspecting climb pacing...";
      try {
        const prompt = `${buildAthleteSnapshot()}

Analyze climb pacing for "${ride?.name || activityId}" (${durLabel}, ${distKm} km, ${elevGain} m gain, NP ${npWatts}W, Avg HR ${Math.round(ride?.average_heartrate || 0)} bpm). Give 3 short, punchy bullet points (under 55 words total) on pacing discipline and 4-minute climb repeatability.`;
        const analysisText = await callGemini(prompt);
        out.innerHTML = formatCoachMarkdown(analysisText);

        if (typeof speakAnaPhrase === "function") {
          speakAnaPhrase(analysisText, { target: "coach" });
        }
      } catch (err) {
        out.textContent = `Climb analysis error: ${err.message}`;
      }
    }

    // ============================================================
    // INTERACTIVE CLIMB PACING & TIME SIMULATOR + TOP 10 & LOCAL CLIMBS
    // ============================================================
    const CLIMB_PRESETS = {
      sa_calobra: { name: "Sa Calobra (Coll dels Reis)", distKm: 9.4, gradePct: 7.1, pr: null, note: "Sustained switchbacks — hold Sweet Spot/Threshold and save a match for the final 3 km." },
      puig_major: { name: "Puig Major (via Sóller)", distKm: 14.0, gradePct: 6.2, pr: null, note: "Long steady climb — fuel 65–80 g/hr and pace evenly to avoid blowing up near the top." },
      femenia: { name: "Coll de Femenia", distKm: 7.6, gradePct: 5.8, pr: null, note: "Rhythmic climbing — great test for steady Z3/Z4 pacing and weight-to-power efficiency." },
      formentor: { name: "Cap de Formentor (Main Climb)", distKm: 4.2, gradePct: 6.5, pr: null, note: "Punchy 4-minute VO2 repeatability effort — build into your target 4-minute power." },
      burrington_combe: { name: "Burrington Combe (Mendip)", distKm: 4.0, gradePct: 5.4, pr: null, note: "Classic local threshold/tempo climb out of the Mendips (~212 m gain, max ~15%)." },
      cheddar_gorge: { name: "Cheddar Gorge (Full Climb)", distKm: 3.5, gradePct: 4.7, pr: null, note: "Sharp early ramps up to ~16% before easing onto the Mendip plateau (~150–165 m gain)." },
      brockley_combe: { name: "Brockley Combe (North Somerset)", distKm: 1.41, gradePct: 3.4, pr: null, note: "Rolling climb close to Bristol — smooth rhythm and steady threshold/tempo pacing." },
      brockley_tall_pine: {
        name: "Brockley to Tall Pine Sign",
        distKm: 3.23,
        gradePct: 3.4,
        elevGainM: 112,
        pr: { time: "6:57", date: "6 August", efforts: 14, rankAllTime: 211, rankMen: 206, stars: 443 },
        note: "112 m gain • 443 stars — full Strava segment up Brockley to the Tall Pine Sign."
      },
      bridge_valley: { name: "Bridge Valley Road (Avon Gorge)", distKm: 1.2, gradePct: 7.2, pr: null, note: "Right on Bristol's doorstep — steady gradient leading up toward Clifton & the Downs." },
      blagdon_two_trees: { name: "Blagdon Hill / Two Trees", distKm: 1.5, gradePct: 11.5, pr: null, note: "Steep punchy Mendip ramp overlooking Blagdon Lake — test seated torque & low-cadence power." },
      bealach_na_ba: { name: "Bealach na Bà (Applecross)", distKm: 9.1, gradePct: 7.0, pr: null, note: "Iconic Scottish Highlands ascent (~623 m gain, max ~20%) — true mountain endurance test." },
      great_dun_fell: { name: "Great Dun Fell (North Pennines)", distKm: 7.5, gradePct: 8.5, pr: null, note: "High-altitude radar station slog (~638 m gain, steep ramps near 20%+)." },
      hardknott_pass: { name: "Hardknott Pass (Lake District)", distKm: 2.8, gradePct: 12.5, pr: null, note: "Brutal Lake District hairpins with ~30% pitches — pack easy gears and manage leg burn." },
      wrynose_pass: { name: "Wrynose Pass (Lake District)", distKm: 2.5, gradePct: 11.0, elevGainM: 278, pr: null, note: "Steep west-side ramps & rough hairpins — steady seated effort and smooth gearing." },
      honister_pass: { name: "Honister Pass (Lake District)", distKm: 3.2, gradePct: 8.2, elevGainM: 262, pr: null, note: "Sustained valley climb into slate country — pace evenly near threshold/sweet spot." },
      rosedale_chimney: { name: "Rosedale Chimney Bank (North York Moors)", distKm: 1.3, gradePct: 14.0, elevGainM: 183, pr: null, note: "Short steep brute with ~30% hairpins — control early surge before the steep bends." },
      trooper_lane: { name: "Trooper Lane (West Yorkshire)", distKm: 0.7, gradePct: 18.0, elevGainM: 125, pr: null, note: "Cobbled wall testing traction & max torque — stay balanced and keep cadence steady." },
      oxnop_scar: { name: "Oxnop Scar (Yorkshire Dales)", distKm: 2.1, gradePct: 9.2, elevGainM: 193, pr: null, note: "Punchy Dales climb linking Swaledale & Wensleydale — great 6–8 min climbing test." },
      bwlch_penbarras: { name: "Bwlch Penbarras (Clwydian Range, Wales)", distKm: 3.4, gradePct: 6.5, elevGainM: 221, pr: null, note: "Steady Welsh ridge climb — rhythmically build into tempo/threshold." },
      coll_de_soller: { name: "Coll de Sóller (North via Sóller)", distKm: 7.5, gradePct: 5.7, elevGainM: 430, pr: null, note: "Serpentine switchbacks climbing out of the Sóller valley — steady threshold/tempo rhythm." },
      sa_batalla: { name: "Coll de sa Batalla", distKm: 7.9, gradePct: 5.0, elevGainM: 391, pr: null, note: "Sustained Tramuntana climb linking Caimari & Lluc — smooth sweet-spot/threshold pacing." },
      puig_de_randa: { name: "Puig de Randa (Sant Pere)", distKm: 5.5, gradePct: 6.1, elevGainM: 337, pr: null, note: "Central island monastery climb — punchy gradients with panoramic views over Mallorca." },
      sant_salvador: { name: "Sant Salvador (Felanitx)", distKm: 4.9, gradePct: 6.9, elevGainM: 337, pr: null, note: "Eastern Mallorca monastery ascent — steady 4-to-8 min threshold/VO2 climbing test." },
      custom: { name: "Custom Climb", distKm: 5.0, gradePct: 7.5, pr: null, note: "Enter your own distance and gradient below." }
    };

    const LOCAL_BRISTOL_CLIMBS = [
      { key: "burrington_combe", title: "1. Burrington Combe", meta: "4.0 km • 5.4% avg • ~212 m gain • Mendip staple for steady threshold/VO2 work" },
      { key: "cheddar_gorge", title: "2. Cheddar Gorge (Full Ascent)", meta: "3.5 km • 4.7% avg • ~160 m gain • Steep opening bends (~16%) into rolling moorland" },
      { key: "brockley_combe", title: "3. Brockley Combe", meta: "1.41 km • 3.4% avg • ~48 m gain • Rolling local climb near Bristol Airport" },
      { key: "brockley_tall_pine", title: "4. Brockley to Tall Pine Sign", meta: "3.23 km • 3.4% avg • 112 m gain • PR 6:57 (6 August • 14 efforts • #211 All-Time, #206 Men)" },
      { key: "bridge_valley", title: "5. Bridge Valley Road (Avon Gorge)", meta: "1.2 km • 7.2% avg • ~86 m gain • Direct gorge climb linking the river valley to Clifton" },
      { key: "blagdon_two_trees", title: "6. Blagdon Hill ('Two Trees')", meta: "1.5 km • 11.5% avg • ~170 m gain • Steep punchy ramp above Blagdon Lake" },
      { key: "custom", title: "7. Harptree Hill / Chew Valley Ramps", meta: "1.8 km • 6.8% avg • ~122 m gain • Great Mendip northern escarpment repeats" }
    ];

    const TOP_TEN_CLIMBS = [
      { rank: 1, key: "sa_calobra", title: "1. Sa Calobra – Coll dels Reis (Mallorca)", meta: "9.5 km • 7.1% avg • ~665 m gain • Iconic Tramuntana hairpins & Nus de sa Corbata" },
      { rank: 2, key: "puig_major", title: "2. Puig Major via Sóller (Mallorca)", meta: "14.0 km • 6.2% avg • ~850 m gain • Mallorca's highest road climb to the tunnel" },
      { rank: 3, key: "femenia", title: "3. Coll de Femenia (Mallorca)", meta: "7.6 km • 5.8% avg • ~420 m gain • Classic steady Tramuntana climbing test" },
      { rank: 4, key: "formentor", title: "4. Cap de Formentor (Mallorca)", meta: "4.2 km • 6.5% avg • ~270 m gain • Punchy coastal climb & 4-min VO2 repeats" },
      { rank: 5, key: "coll_de_soller", title: "5. Coll de Sóller (Mallorca)", meta: "7.5 km • 5.7% avg • ~430 m gain • Switchback climb out of the Sóller valley" },
      { rank: 6, key: "sa_batalla", title: "6. Coll de sa Batalla (Mallorca)", meta: "7.9 km • 5.0% avg • ~391 m gain • Sustained climb from Caimari toward Lluc" },
      { rank: 7, key: "puig_de_randa", title: "7. Puig de Randa (Mallorca)", meta: "5.5 km • 6.1% avg • ~337 m gain • Central Mallorca monastery climb" },
      { rank: 8, key: "bealach_na_ba", title: "8. Bealach na Bà (UK · Scottish Highlands)", meta: "9.1 km • 7.0% avg • ~623 m gain • Benchmark British mountain ascent" },
      { rank: 9, key: "great_dun_fell", title: "9. Great Dun Fell (UK · North Pennines)", meta: "7.5 km • 8.5% avg • ~638 m gain • Long exposed summit climb" },
      { rank: 10, key: "burrington_combe", title: "10. Burrington Combe (UK · Mendips)", meta: "4.0 km • 5.4% avg • ~212 m gain • Local South West benchmark climb" }
    ];

    function getClimbPacingRecommendation(preset) {
      const distKm = Number(preset?.distKm) || 0;
      const grade = Number(preset?.gradePct) || 0;
      if (grade >= 10 || (grade >= 7.5 && distKm <= 2.5)) {
        return "Pacing recommendation: settle into a steady seated rhythm early, keep cadence smooth on steep ramps, and avoid redlining before the final crest.";
      }
      if (distKm >= 7 || grade >= 6.0) {
        return "Pacing recommendation: hold a controlled tempo or threshold effort in the lower half, fuel consistently, and keep a match in reserve for the final push.";
      }
      return "Pacing recommendation: build smoothly into your target power over the opening third, hold an even effort through the middle, and finish strong without blowing up early.";
    }

    function formatPrSpoken(pr) {
      if (!pr || !pr.time) return "";
      const parts = String(pr.time).split(":");
      let timeSpoken = pr.time;
      if (parts.length === 2) {
        const m = parseInt(parts[0], 10);
        const s = parseInt(parts[1], 10);
        timeSpoken = `${m} minute${m === 1 ? "" : "s"}${s > 0 ? ` ${s} second${s === 1 ? "" : "s"}` : ""}`;
      }
      const datePart = pr.date ? ` set on ${pr.date}` : "";
      const effortPart = pr.efforts ? ` across ${pr.efforts} efforts` : "";
      return ` Your personal record is ${timeSpoken}${datePart}${effortPart}.`;
    }

    function loadPresetIntoClimbSim(presetKey, customTitle, customMeta) {
      goToPage(2);
      switchCoachTab("climb");
      for (let i = 0; i <= MAX_PAGE_IDX; i++) {
        document.getElementById("navBtn" + i)?.classList.toggle("active", i === 2);
      }
      if (CLIMB_PRESETS[presetKey]) {
        selectClimbPreset(presetKey);
      } else {
        selectClimbPreset("custom");
        const sumBox = document.getElementById("climbSummaryBox");
        if (sumBox && customTitle) {
          sumBox.innerHTML = `<div class="climb-pill"><strong>${escapeHtml(customTitle)}</strong><div class="sub">${escapeHtml(customMeta || "")}</div></div>`;
        }
      }
    }

    function renderLocalAndTopClimbs() {
      const host = document.getElementById("localClimbsCard");
      if (!host) return;

      const localHtml = LOCAL_BRISTOL_CLIMBS.map((c, idx) => {
        const pr = CLIMB_PRESETS[c.key]?.pr;
        const prBadge = pr ? ` <span style="color:var(--amber); font-weight:800;">• PR ${escapeHtml(pr.time)}</span>` : "";
        return `
          <div class="climb-pill" style="cursor:pointer; ${idx === LOCAL_BRISTOL_CLIMBS.length - 1 ? "margin-bottom:0;" : ""}" onclick="loadPresetIntoClimbSim('${escapeHtml(c.key)}', '${escapeHtml(c.title)}', '${escapeHtml(c.meta)}')">
            <strong>${escapeHtml(c.title)}</strong>${prBadge}
            <div class="sub">${escapeHtml(c.meta)}</div>
          </div>
        `;
      }).join("");

      const topTenHtml = TOP_TEN_CLIMBS.map((c, idx) => {
        const presetTarget = CLIMB_PRESETS[c.key] ? c.key : (c.keyFallback || "custom");
        const pr = CLIMB_PRESETS[presetTarget]?.pr;
        const prBadge = pr ? ` <span style="color:var(--amber); font-weight:800;">• PR ${escapeHtml(pr.time)}</span>` : "";
        return `
          <div class="climb-pill" style="cursor:pointer; ${idx === TOP_TEN_CLIMBS.length - 1 ? "margin-bottom:0;" : ""}" onclick="loadPresetIntoClimbSim('${escapeHtml(presetTarget)}', '${escapeHtml(c.title)}', '${escapeHtml(c.meta)}')">
            <strong>${escapeHtml(c.title)}</strong>${prBadge}
            <div class="sub">${escapeHtml(c.meta)}</div>
          </div>
        `;
      }).join("");

      host.innerHTML = `
        <div class="card">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
            <div class="kpi-label">Top 10 Climbs</div>
            <span class="sub" style="color:var(--amber); font-weight:700;">Tap to Simulate</span>
          </div>
          ${topTenHtml}
        </div>
        <div class="card">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
            <div class="kpi-label">Local Bristol &amp; Mendip Climbs</div>
            <span class="sub" style="color:var(--green); font-weight:700;">Tap to Simulate</span>
          </div>
          ${localHtml}
        </div>
      `;
    }

    function handleClimbDropdownChange(key, activeSelectId) {
      if (!key) return;
      const otherId = activeSelectId === "topClimbsSelect" ? "localClimbsSelect" : "topClimbsSelect";
      const otherEl = document.getElementById(otherId);
      if (otherEl) otherEl.value = "";
      selectClimbPreset(key);
    }

    function selectClimbPreset(key) {
      const preset = CLIMB_PRESETS[key] || CLIMB_PRESETS.custom;
      const dEl = document.getElementById("simClimbDistKm");
      const gEl = document.getElementById("simClimbGradePct");
      const sumBox = document.getElementById("climbSummaryBox");

      if (dEl && key !== "custom") dEl.value = preset.distKm;
      if (gEl && key !== "custom") gEl.value = preset.gradePct;

      const prLine = preset.pr
        ? `<div class="sub" style="color:var(--amber); font-weight:700; margin-top:3px;">PR: ${escapeHtml(preset.pr.time)}${preset.pr.date ? " (" + escapeHtml(preset.pr.date) + ")" : ""}${preset.pr.efforts ? " • " + escapeHtml(String(preset.pr.efforts)) + " efforts" : ""}${preset.pr.rankAllTime ? " • #" + escapeHtml(String(preset.pr.rankAllTime)) + " All-Time (#" + escapeHtml(String(preset.pr.rankMen)) + " Men)" : ""}</div>`
        : "";

      if (sumBox) {
        sumBox.innerHTML = `<div class="climb-pill"><strong>${escapeHtml(preset.name)}</strong><div class="sub">${preset.distKm} km • ${preset.gradePct}% avg — ${escapeHtml(preset.note)}</div>${prLine}</div>`;
      }
      runClimbSimulation();
      if (typeof speakAnaPhrase === "function") {
        const prSpoken = formatPrSpoken(preset.pr);
        const pacingCue = getClimbPacingRecommendation(preset);
        speakAnaPhrase(`${preset.name}. ${preset.distKm} km at ${preset.gradePct} percent.${prSpoken} ${pacingCue}`, { target: "coach" });
      }
    }

    function syncClimbSimDefaults() {
      const wt = getLatestWeight();
      const ftp = Number(getEffectiveFtp()) || DEFAULT_FTP;
      const wInput = document.getElementById("simRiderWeightKg");
      const pInput = document.getElementById("simClimbWatts");
      if (wInput && !wInput.dataset.touched) wInput.value = (wt + 8.0).toFixed(1);
      if (pInput && !pInput.dataset.touched) pInput.value = Math.round(ftp * 1.05);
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
      const activePreset = Object.values(CLIMB_PRESETS).find(p => Math.abs(p.distKm - distKm) < 0.001 && Math.abs(p.gradePct - gradePct) < 0.005 && p.elevGainM);
      const elevGain = activePreset ? activePreset.elevGainM : Math.round(distM * slope);
      const angle = Math.atan(slope);
      const fGrav = totalMass * 9.80665 * Math.sin(angle);
      const fRoll = totalMass * 9.80665 * 0.0045 * Math.cos(angle);
      const fAeroK = 0.5 * 1.225 * 0.36;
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
    // MANUAL FEEL (1-10) & REST OVERRIDE
    // ============================================================
    function getFeelLabel(score) {
      if (!score) return "Tap 1–10";
      if (score <= 2) return `${score} — Wiped out`;
      if (score <= 4) return `${score} — Tired / flat`;
      if (score <= 6) return `${score} — Steady`;
      if (score <= 8) return `${score} — Good`;
      return `${score} — Fresh`;
    }

    function renderFeedbackWidget() {
      const card = document.getElementById("quickFeedbackCard");
      if (!card) return;

      const pillsHtml = Array.from({ length: 10 }, (_, idx) => {
        const n = idx + 1;
        const active = selectedFeelScore === n;
        return `<button type="button" class="secondary" onclick="setFeelScore(${n})" style="padding:5px 0; font-size:12px; font-weight:800; border-radius:7px; ${active ? "background:var(--accent); color:#071324; border-color:var(--accent);" : ""}">${n}</button>`;
      }).join("");

      card.innerHTML = `
        <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:8px;">
          <div class="kpi-label" style="color:var(--accent);">Today's Readiness Feel</div>
          <span class="sub" style="color:var(--text); font-weight:700;">${escapeHtml(getFeelLabel(selectedFeelScore))}</span>
        </div>
        <div style="display:grid; grid-template-columns:repeat(10,1fr); gap:4px; margin-bottom:9px;">
          ${pillsHtml}
        </div>
        <label style="display:flex; align-items:center; gap:9px; font-size:12px; color:var(--text); margin:0; cursor:pointer;">
          <input type="checkbox" ${restOverrideToday ? "checked" : ""} onchange="toggleRestOverrideToday(this.checked)" style="width:17px; height:17px; flex:0 0 17px; margin:0; accent-color:var(--accent);" />
          <span>Rest day override today (overrides green readiness numbers)</span>
        </label>
      `;
    }

    function setFeelScore(score) {
      if (selectedFeelScore === score) {
        selectedFeelScore = null;
        localStorage.removeItem("icu_manual_feel_10");
        localStorage.removeItem("icu_manual_feel_date");
      } else {
        selectedFeelScore = score;
        localStorage.setItem("icu_manual_feel_10", String(score));
        localStorage.setItem("icu_manual_feel_date", isoDate(0));
      }
      renderFeedbackWidget();
        if (typeof renderScienceAiBar === "function") renderScienceAiBar();
      generateDailyBrief(true);
    }

    function toggleRestOverrideToday(checked) {
      restOverrideToday = Boolean(checked);
      localStorage.setItem("icu_rest_override_date", isoDate(0));
      localStorage.setItem("icu_rest_override_val", restOverrideToday ? "1" : "0");
      renderFeedbackWidget();
        if (typeof renderScienceAiBar === "function") renderScienceAiBar();
      render7DayCalendar();
      generateDailyBrief(true);
    }

    function refresh7DayPlan() {
      restOverrideToday =
        localStorage.getItem("icu_rest_override_date") === isoDate(0) &&
        localStorage.getItem("icu_rest_override_val") === "1";
      renderFeedbackWidget();
        if (typeof renderScienceAiBar === "function") renderScienceAiBar();
      render7DayCalendar();
      if (getCreds().icuKey) {
        syncAll(false);
      } else {
        setStatus("7-day plan refreshed");
      }
    }

    // ============================================================
    // TEXT-TO-SPEECH (NATURAL GEMINI NEURAL VOICE + SMART FALLBACK)
    // ============================================================
    const GEMINI_TTS_MODELS = ["gemini-3.8-flash-tts", "gemini-3.8-flash-lite-tts"];
    const FEMALE_TTS_VOICES = [
      { id: "Leda", label: "Leda (Warm & Natural)" },
      { id: "Kore", label: "Kore (Clear & Engaging)" },
      { id: "Zephyr", label: "Zephyr (Bright & Conversational)" },
      { id: "Aoede", label: "Aoede (Expressive)" },
      { id: "Sulafat", label: "Sulafat (Smooth)" },
      { id: "Vindemiatrix", label: "Vindemiatrix (Calm)" }
    ];
    let ANA_GEMINI_VOICE = localStorage.getItem("ana_gemini_voice") || "Leda";

    localStorage.removeItem("ana_preferred_tts_model");
    let preferredTtsModel = "";
    const anaTtsMemoryCache = new Map();
    const anaTtsInflight = new Map();
    let anaSpeechSeq = 0;

    let anaWelcomeSpokenThisLoad = false;
    let anaSpeechActiveTarget = null;
    let anaAudioPlayer = null;
    let anaAudioUrl = null;

    function stopAnaSpeech() {
      anaSpeechSeq++;
      if (anaAudioPlayer) {
        try {
          anaAudioPlayer.pause();
          anaAudioPlayer.currentTime = 0;
        } catch {}
        anaAudioPlayer = null;
      }
      if (anaAudioUrl) {
        try { URL.revokeObjectURL(anaAudioUrl); } catch {}
        anaAudioUrl = null;
      }
      if (typeof window !== "undefined" && "speechSynthesis" in window) {
        try { window.speechSynthesis.cancel(); } catch {}
      }
      anaSpeechActiveTarget = null;
      updateSpeechButtonsUI();
    }

    function updateSpeechButtonsUI() {
      const coachBtn = document.getElementById("speakCoachBtn");
      if (coachBtn) {
        if (anaSpeechActiveTarget === "coach_loading") {
          coachBtn.textContent = "Stop";
          coachBtn.classList.add("speaking-stop");
        } else if (anaSpeechActiveTarget === "coach") {
          coachBtn.textContent = "Stop";
          coachBtn.classList.add("speaking-stop");
        } else {
          coachBtn.textContent = "Listen";
          coachBtn.classList.remove("speaking-stop");
        }
      }

      const debriefBtn = document.getElementById("speakDebriefBtn");
      if (debriefBtn) {
        if (anaSpeechActiveTarget === "debrief_loading" || anaSpeechActiveTarget === "debrief") {
          debriefBtn.textContent = "Stop";
          debriefBtn.classList.add("speaking-stop");
        } else {
          debriefBtn.textContent = "Listen";
          debriefBtn.classList.remove("speaking-stop");
        }
      }

      document.querySelectorAll("[data-chat-speak-idx]").forEach(btn => {
        const idx = btn.getAttribute("data-chat-speak-idx");
        const isActive = anaSpeechActiveTarget === `chat_${idx}_loading` || anaSpeechActiveTarget === `chat_${idx}`;
        btn.textContent = isActive ? "Stop" : "Listen";
        btn.classList.toggle("speaking-stop", isActive);
      });
    }

    function cleanSpeechText(raw) {
      return String(raw || "").replace(/[*#_`>•-]+/g, " ").replace(/\s+/g, " ").trim();
    }

    function base64ToBlob(base64, mimeType = "audio/wav") {
      const binStr = atob(base64);
      const len = binStr.length;
      const bytes = new Uint8Array(len);
      for (let i = 0; i < len; i++) bytes[i] = binStr.charCodeAt(i);
      return new Blob([bytes], { type: mimeType });
    }

    async function fetchSingleTtsModel(model, phrase, geminiKey, timeoutMs = 12000) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(geminiKey)}`;
        const res = await fetch(url, {
          method: "POST",
          signal: controller.signal,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [{ parts: [{ text: phrase }] }],
            generationConfig: {
              responseModalities: ["AUDIO"],
              speechConfig: {
                voiceConfig: {
                  prebuiltVoiceConfig: { voiceName: ANA_GEMINI_VOICE }
                }
              }
            }
          })
        });

        if (!res.ok) {
          const errTxt = await res.text().catch(() => "");
          throw new Error(`TTS HTTP ${res.status} on ${model}: ${errTxt.slice(0, 140)}`);
        }
        const data = await res.json();
        const parts = data?.candidates?.[0]?.content?.parts || [];
        const audioPart = parts.find(p => p?.inlineData?.data);
        if (!audioPart) throw new Error(`No inline audio data from ${model}`);

        const mime = audioPart.inlineData.mimeType || "audio/wav";
        const blob = base64ToBlob(audioPart.inlineData.data, mime);
        return { blob, model };
      } finally {
        clearTimeout(timer);
      }
    }

    async function fetchGeminiTtsAudioBlob(phrase) {
      const { geminiKey } = getCreds();
      if (!geminiKey) throw new Error("No Gemini API key");

      const cacheKey = `${ANA_GEMINI_VOICE}::${phrase}`;
      if (anaTtsMemoryCache.has(cacheKey)) {
        return anaTtsMemoryCache.get(cacheKey);
      }
      if (anaTtsInflight.has(cacheKey)) {
        return anaTtsInflight.get(cacheKey);
      }

      const work = (async () => {
        const modelsToTry = preferredTtsModel && GEMINI_TTS_MODELS.includes(preferredTtsModel)
          ? [preferredTtsModel, ...GEMINI_TTS_MODELS.filter(m => m !== preferredTtsModel)]
          : [...GEMINI_TTS_MODELS];

        let lastErr = null;
        for (const model of modelsToTry) {
          try {
            const win = await fetchSingleTtsModel(model, phrase, geminiKey, 12000);
            preferredTtsModel = win.model;
            if (anaTtsMemoryCache.size > 30) {
              const firstKey = anaTtsMemoryCache.keys().next().value;
              anaTtsMemoryCache.delete(firstKey);
            }
            anaTtsMemoryCache.set(cacheKey, win.blob);
            return win.blob;
          } catch (err) {
            lastErr = err;
          }
        }
        throw lastErr || new Error("Gemini TTS unavailable");
      })();

      anaTtsInflight.set(cacheKey, work);
      try {
        return await work;
      } finally {
        anaTtsInflight.delete(cacheKey);
      }
    }

    function setAnaVoice(voiceId) {
      if (!voiceId) return;
      ANA_GEMINI_VOICE = voiceId;
      localStorage.setItem("ana_gemini_voice", voiceId);
      anaTtsMemoryCache.clear();
    }

    function speakWithBrowserFallback(phrase, target, seq) {
      if (seq !== anaSpeechSeq) return;
      if (typeof window === "undefined" || !("speechSynthesis" in window)) {
        anaSpeechActiveTarget = null;
        updateSpeechButtonsUI();
        return;
      }
      try {
        window.speechSynthesis.cancel();
        const utter = new SpeechSynthesisUtterance(phrase);
        utter.lang = "en-GB";
        utter.rate = 0.96;
        utter.pitch = 1.03;

        const voices = window.speechSynthesis.getVoices() || [];
        const preferred =
          voices.find(v => /en-GB/i.test(v.lang) && /(libby|sonia|serena|kate|amy|emma|hazel|female|google uk english female|neural|natural)/i.test(v.name)) ||
          voices.find(v => /en-GB/i.test(v.lang) && !/(daniel|oliver|arthur|george|male|ryan)/i.test(v.name)) ||
          voices.find(v => /^en/i.test(v.lang) && /(samantha|ava|allison|victoria|karen|moira|tessa|female|natural)/i.test(v.name)) ||
          voices.find(v => /^en/i.test(v.lang));
        if (preferred) utter.voice = preferred;

        utter.onstart = () => {
          if (seq !== anaSpeechSeq) return;
          if (target) {
            anaSpeechActiveTarget = target;
            updateSpeechButtonsUI();
          }
        };
        utter.onend = () => {
          if (seq !== anaSpeechSeq) return;
          if (target) {
            anaSpeechActiveTarget = null;
            updateSpeechButtonsUI();
          }
        };
        utter.onerror = () => {
          if (seq !== anaSpeechSeq) return;
          if (target) {
            anaSpeechActiveTarget = null;
            updateSpeechButtonsUI();
          }
        };

        if (target) {
          anaSpeechActiveTarget = target;
          updateSpeechButtonsUI();
        }
        window.speechSynthesis.speak(utter);
      } catch {
        anaSpeechActiveTarget = null;
        updateSpeechButtonsUI();
      }
    }

    async function speakAnaPhrase(text, opts = {}) {
      const target = opts.target || null;
      const phrase = cleanSpeechText(text);
      if (!phrase) return;

      stopAnaSpeech();
      const mySeq = anaSpeechSeq;

      if (target) {
        anaSpeechActiveTarget = `${target}_loading`;
        updateSpeechButtonsUI();
      }

      try {
        const blob = await fetchGeminiTtsAudioBlob(phrase);
        if (mySeq !== anaSpeechSeq) return;

        anaAudioUrl = URL.createObjectURL(blob);
        anaAudioPlayer = new Audio(anaAudioUrl);
        anaAudioPlayer.onplay = () => {
          if (mySeq !== anaSpeechSeq) return;
          if (target) {
            anaSpeechActiveTarget = target;
            updateSpeechButtonsUI();
          }
        };
        anaAudioPlayer.onended = () => {
          if (mySeq !== anaSpeechSeq) return;
          stopAnaSpeech();
        };
        anaAudioPlayer.onerror = () => {
          if (mySeq !== anaSpeechSeq) return;
          stopAnaSpeech();
          speakWithBrowserFallback(phrase, target, mySeq);
        };
        await anaAudioPlayer.play();
      } catch (err) {
        if (mySeq !== anaSpeechSeq) return;
        console.warn("Gemini TTS fallback:", err?.message || err);
        speakWithBrowserFallback(phrase, target, mySeq);
      }
    }

    function speakAnaWelcomeBack(force = false) {
      anaWelcomeSpokenThisLoad = true;
    }

    function toggleSpeakCoach() {
      if (anaSpeechActiveTarget === "coach" || anaSpeechActiveTarget === "coach_loading") {
        stopAnaSpeech();
        return;
      }
      const targetEl = activeCoachTab === "brief"
        ? document.getElementById("coachOutput")
        : activeCoachTab === "workout"
          ? document.getElementById("workoutSteps")
          : document.getElementById("climbOutput");
      const raw = targetEl?.value || targetEl?.textContent || "";
      speakAnaPhrase(raw, { target: "coach" });
    }

    function speakChatReply(idx) {
      const targetKey = `chat_${idx}`;
      if (anaSpeechActiveTarget === targetKey || anaSpeechActiveTarget === `${targetKey}_loading`) {
        stopAnaSpeech();
        return;
      }
      const item = coachChatHistory[idx];
      if (!item || !item.text) return;
      speakAnaPhrase(item.text, { target: targetKey });
    }

    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.onvoiceschanged = () => window.speechSynthesis.getVoices();
    }

    // ============================================================
    // GPX ROUTE ANALYSER & CLIMB SIMULATOR INTEGRATION
    // ============================================================
    function toggleGpxPanel(forceOpen) {
      const panel = document.getElementById("gpxRoutePanel");
      const btn = document.getElementById("toggleGpxDrawerBtn");
      if (!panel) return;
      const shouldOpen = typeof forceOpen === "boolean"
        ? forceOpen
        : panel.style.display === "none" || !panel.style.display;
      panel.style.display = shouldOpen ? "block" : "none";
      if (btn) {
        btn.textContent = shouldOpen ? "− GPX" : "+ GPX";
        btn.style.background = shouldOpen ? "rgba(167,139,250,0.18)" : "";
      }
    }

    function handleGpxDrop(event) {
      event.preventDefault();
      const dz = document.getElementById("gpxDropZone");
      if (dz) dz.style.borderColor = "var(--border)";
      const file = event.dataTransfer?.files?.[0];
      if (file) processGpxFile(file);
    }

    function handleGpxFileUpload(input) {
      const file = input?.files?.[0];
      if (file) processGpxFile(file);
      if (input) input.value = "";
    }

    function processGpxFile(file) {
      if (!file) return;
      const label = document.getElementById("gpxFileLabel");
      if (label) label.textContent = `Parsing ${file.name}...`;

      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = parseGpxXml(String(reader.result || ""), file.name);
          lastParsedGpx = parsed;
          renderGpxAnalysis(parsed);
          if (typeof speakAnaPhrase === "function") {
            const topClimb = parsed.climbs?.[0];
            const climbPart = topClimb ? ` Main climb ${topClimb.distKm} kilometers at ${topClimb.avgGradePct} percent.` : "";
            speakAnaPhrase(`Loaded GPX route ${parsed.name}. ${parsed.distKm} kilometers, ${parsed.gainM} meters climbing.${climbPart}`, { target: "coach" });
          }
        } catch (err) {
          if (label) label.textContent = `GPX error: ${err.message || "Could not parse file"}`;
          const body = document.getElementById("gpxAnalysisBody");
          if (body) body.style.display = "none";
        }
      };
      reader.onerror = () => {
        if (label) label.textContent = "Failed to read GPX file.";
      };
      reader.readAsText(file);
    }

    function haversineMeters(lat1, lon1, lat2, lon2) {
      const R = 6371000;
      const toRad = d => (d * Math.PI) / 180;
      const dLat = toRad(lat2 - lat1);
      const dLon = toRad(lon2 - lon1);
      const a = Math.sin(dLat / 2) ** 2 +
                Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
      return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    }

    function parseGpxXml(xmlText, fileName = "route.gpx") {
      const doc = new DOMParser().parseFromString(xmlText, "application/xml");
      if (doc.querySelector("parsererror")) {
        throw new Error("Invalid XML/GPX format");
      }

      const routeName =
        doc.querySelector("trk > name")?.textContent?.trim() ||
        doc.querySelector("rte > name")?.textContent?.trim() ||
        doc.querySelector("metadata > name")?.textContent?.trim() ||
        fileName.replace(/\.gpx$/i, "");

      let rawPts = Array.from(doc.querySelectorAll("trkpt"));
      if (!rawPts.length) rawPts = Array.from(doc.querySelectorAll("rtept"));
      if (rawPts.length < 2) {
        throw new Error("GPX contains fewer than 2 track points");
      }

      const pts = [];
      for (const el of rawPts) {
        const lat = parseFloat(el.getAttribute("lat"));
        const lon = parseFloat(el.getAttribute("lon"));
        const eleText = el.querySelector("ele")?.textContent;
        const ele = eleText != null ? parseFloat(eleText) : null;
        if (Number.isFinite(lat) && Number.isFinite(lon)) {
          pts.push({ lat, lon, ele: Number.isFinite(ele) ? ele : null });
        }
      }
      if (pts.length < 2) throw new Error("No valid GPS coordinates found");

      const validEles = pts.filter(p => p.ele != null);
      const hasElevation = validEles.length >= 2;
      if (hasElevation) {
        let lastValid = validEles[0].ele;
        for (const p of pts) {
          if (p.ele == null) p.ele = lastValid;
          else lastValid = p.ele;
        }
        const smoothed = pts.map((_, idx) => {
          let sum = 0, cnt = 0;
          for (let k = Math.max(0, idx - 2); k <= Math.min(pts.length - 1, idx + 2); k++) {
            sum += pts[k].ele;
            cnt++;
          }
          return sum / cnt;
        });
        pts.forEach((p, i) => { p.sEle = smoothed[i]; });
      } else {
        pts.forEach(p => { p.sEle = 0; });
      }

      let totalDistM = 0;
      let totalGainM = 0;
      let totalLossM = 0;
      let climbDistM = 0;
      let flatDistM = 0;
      let descentDistM = 0;
      let steep8DistM = 0;
      let maxGradePct = 0;

      const profile = [{ distKm: 0, ele: pts[0].sEle }];
      const segments = [];

      for (let i = 1; i < pts.length; i++) {
        const dM = haversineMeters(pts[i - 1].lat, pts[i - 1].lon, pts[i].lat, pts[i].lon);
        if (dM < 0.5) continue;
        totalDistM += dM;
        const dEle = pts[i].sEle - pts[i - 1].sEle;
        const gradePct = dM >= 8 ? (dEle / dM) * 100 : 0;

        if (hasElevation) {
          if (dEle > 0.25) totalGainM += dEle;
          else if (dEle < -0.25) totalLossM += Math.abs(dEle);

          if (gradePct >= 2.0) climbDistM += dM;
          else if (gradePct <= -2.0) descentDistM += dM;
          else flatDistM += dM;

          if (gradePct >= 8.0) steep8DistM += dM;
          if (dM >= 25 && gradePct > maxGradePct && gradePct < 35) {
            maxGradePct = gradePct;
          }
        } else {
          flatDistM += dM;
        }

        profile.push({ distKm: totalDistM / 1000, ele: pts[i].sEle });
        segments.push({ startKm: (totalDistM - dM) / 1000, endKm: totalDistM / 1000, distM: dM, dEle, gradePct, endEle: pts[i].sEle });
      }

      const climbs = [];
      if (hasElevation && segments.length) {
        let cur = null;
        for (const seg of segments) {
          if (seg.gradePct >= 2.5) {
            if (!cur) {
              cur = { startKm: seg.startKm, endKm: seg.endKm, distM: seg.distM, gainM: Math.max(0, seg.dEle), maxGrade: seg.gradePct };
            } else {
              cur.endKm = seg.endKm;
              cur.distM += seg.distM;
              if (seg.dEle > 0) cur.gainM += seg.dEle;
              if (seg.gradePct > cur.maxGrade && seg.distM >= 25 && seg.gradePct < 35) cur.maxGrade = seg.gradePct;
            }
          } else if (cur) {
            if (seg.gradePct > -1.5 && seg.distM < 250) {
              cur.endKm = seg.endKm;
              cur.distM += seg.distM;
            } else {
              if (cur.distM >= 450 && cur.gainM >= 25) climbs.push(cur);
              cur = null;
            }
          }
        }
        if (cur && cur.distM >= 450 && cur.gainM >= 25) climbs.push(cur);
      }

      const formattedClimbs = climbs
        .map(c => ({
          startKm: +(c.startKm).toFixed(1),
          endKm: +(c.endKm).toFixed(1),
          distKm: +(c.distM / 1000).toFixed(2),
          gainM: Math.round(c.gainM),
          avgGradePct: +((c.gainM / Math.max(1, c.distM)) * 100).toFixed(1),
          maxGradePct: +(c.maxGrade).toFixed(1)
        }))
        .sort((a, b) => b.gainM - a.gainM)
        .slice(0, 5);

      const distKm = +(totalDistM / 1000).toFixed(1);
      const gainM = Math.round(totalGainM);
      const ftp = Number(getEffectiveFtp()) || DEFAULT_FTP;
      const wt = getLatestWeight();
      const totalMass = wt + 8.0;

      const flatHours = (Math.max(0, totalDistM - climbDistM) / 1000) / 28.5;
      const climbPower = ftp * 0.86;
      const climbSpeedKmh = climbDistM > 0
        ? Math.max(8, Math.min(24, (climbPower / (totalMass * 9.81 * 0.065)) * 3.6))
        : 22;
      const climbHours = (climbDistM / 1000) / climbSpeedKmh;
      const estHours = Math.max(0.25, flatHours + climbHours);
      const estDurationSecs = Math.round(estHours * 3600);
      const climbShare = totalDistM > 0 ? climbDistM / totalDistM : 0;
      const intensityFactor = +(Math.min(0.92, Math.max(0.66, 0.70 + climbShare * 0.32))).toFixed(2);
      const estTss = Math.round(estHours * intensityFactor * intensityFactor * 100);
      const estAvgWatts = Math.round(ftp * intensityFactor);

      let focusTag = "Aerobic Endurance & Tempo";
      if (formattedClimbs.some(c => c.distKm >= 4 && c.avgGradePct >= 5.5)) {
        focusTag = "Sustained Threshold / Sweet Spot Climbing";
      } else if (formattedClimbs.some(c => c.distKm >= 1.0 && c.avgGradePct >= 6.0)) {
        focusTag = "Punchy 4-Min VO2 Climbing Repeats";
      } else if (gainM / Math.max(1, distKm) >= 14) {
        focusTag = "Rolling Hills & Fatigue Resistance";
      }

      return {
        fileName,
        name: routeName,
        hasElevation,
        distKm,
        gainM,
        lossM: Math.round(totalLossM),
        climbSharePct: Math.round(climbShare * 100),
        flatSharePct: totalDistM > 0 ? Math.round((flatDistM / totalDistM) * 100) : 100,
        descentSharePct: totalDistM > 0 ? Math.round((descentDistM / totalDistM) * 100) : 0,
        steep8Km: +(steep8DistM / 1000).toFixed(1),
        maxGradePct: +maxGradePct.toFixed(1),
        climbs: formattedClimbs,
        profile,
        estDurationSecs,
        estTss,
        estAvgWatts,
        intensityFactor,
        focusTag
      };
    }

    function renderGpxAnalysis(gpx) {
      const panel = document.getElementById("gpxRoutePanel");
      if (panel && (panel.style.display === "none" || !panel.style.display)) {
        toggleGpxPanel(true);
      }
      const label = document.getElementById("gpxFileLabel");
      const body = document.getElementById("gpxAnalysisBody");
      const statsGrid = document.getElementById("gpxStatsGrid");
      const climbsList = document.getElementById("gpxClimbsList");
      const summaryBox = document.getElementById("gpxTrainingSummary");

      if (label) label.textContent = `Loaded: ${gpx.name} (${gpx.fileName})`;
      if (body) body.style.display = "block";

      if (statsGrid) {
        statsGrid.innerHTML = `
          <div style="background:#111827; border:1px solid var(--border); border-radius:8px; padding:8px;">
            <div class="sub">Distance</div>
            <div style="font-size:15px; font-weight:800; color:var(--accent);">${gpx.distKm} km</div>
          </div>
          <div style="background:#111827; border:1px solid var(--border); border-radius:8px; padding:8px;">
            <div class="sub">Total Ascent</div>
            <div style="font-size:15px; font-weight:800; color:var(--green);">${gpx.hasElevation ? gpx.gainM + " m" : "No ele"}</div>
          </div>
          <div style="background:#111827; border:1px solid var(--border); border-radius:8px; padding:8px;">
            <div class="sub">Est. Load</div>
            <div style="font-size:15px; font-weight:800; color:var(--amber);">~${gpx.estTss} TSS</div>
            <div class="sub">${fmtDur(gpx.estDurationSecs)}</div>
          </div>
        `;
      }

      drawGpxElevationProfile(gpx);

      if (climbsList) {
        if (!gpx.hasElevation) {
          climbsList.innerHTML = `<div class="sub">This GPX file has no elevation (&lt;ele&gt;) tags, so gradient breakdown is unavailable.</div>`;
        } else if (!gpx.climbs.length) {
          climbsList.innerHTML = `<div class="sub">Terrain mix: ${gpx.climbSharePct}% climbing • ${gpx.flatSharePct}% flat • ${gpx.descentSharePct}% descent (no sustained climbs &gt;450m).</div>`;
        } else {
          climbsList.innerHTML = `
            <div class="sub" style="margin-bottom:5px; font-weight:700; color:var(--text);">Detected Key Climbs (tap to load in simulator):</div>
            ${gpx.climbs.map((c, idx) => `
              <div onclick="loadSpecificGpxClimb(${idx})" style="cursor:pointer; display:flex; justify-content:space-between; align-items:center; gap:8px; padding:6px 8px; background:#111827; border:1px solid var(--border); border-radius:7px; margin-bottom:5px;">
                <div>
                  <strong style="font-size:12px;">Climb ${idx + 1} (${c.startKm}–${c.endKm} km)</strong>
                  <div class="sub">${c.distKm} km @ ${c.avgGradePct}% avg • +${c.gainM} m (max ${c.maxGradePct}%)</div>
                </div>
                <span class="sub" style="color:var(--accent); font-weight:700;">Sim →</span>
              </div>
            `).join("")}
          `;
        }
      }

      if (summaryBox) {
        const carbTarget = Math.round((gpx.estDurationSecs / 3600) * 65);
        summaryBox.innerHTML = `
          <strong>Training Demand: ${escapeHtml(gpx.focusTag)}</strong>
          <div class="sub" style="margin-top:2px;">
            Terrain: ${gpx.climbSharePct}% climb / ${gpx.flatSharePct}% flat / ${gpx.descentSharePct}% descent • Steep ≥8%: ${gpx.steep8Km} km • Target ~${gpx.estAvgWatts}W NP (IF ${gpx.intensityFactor}) • Fuel ~${carbTarget}g carbs
          </div>
        `;
      }
    }

    function drawGpxElevationProfile(gpx) {
      const canvas = document.getElementById("gpxProfileCanvas");
      if (!canvas) return;
      const dpr = window.devicePixelRatio || 1;
      const rect = canvas.getBoundingClientRect();
      const w = Math.max(240, rect.width || 320);
      const h = 110;
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      const ctx = canvas.getContext("2d");
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, w, h);

      const pts = gpx?.profile || [];
      if (!gpx?.hasElevation || pts.length < 2) {
        ctx.fillStyle = "#94a3b8";
        ctx.font = "11px sans-serif";
        ctx.fillText("No elevation profile data in GPX.", 12, 58);
        return;
      }

      const maxD = Math.max(0.1, pts[pts.length - 1].distKm);
      const eles = pts.map(p => p.ele);
      const minE = Math.min(...eles);
      const maxE = Math.max(...eles);
      const spanE = Math.max(15, maxE - minE);

      const padL = 34, padR = 10, padT = 12, padB = 20;
      const plotW = w - padL - padR;
      const plotH = h - padT - padB;

      ctx.strokeStyle = "#1e293b";
      ctx.lineWidth = 1;
      [0, 0.5, 1].forEach(f => {
        const y = padT + plotH * (1 - f);
        ctx.beginPath();
        ctx.moveTo(padL, y);
        ctx.lineTo(w - padR, y);
        ctx.stroke();
        ctx.fillStyle = "#94a3b8";
        ctx.font = "9px sans-serif";
        ctx.fillText(`${Math.round(minE + spanE * f)}m`, 3, y + 3);
      });

      const step = Math.max(1, Math.floor(pts.length / 220));
      ctx.beginPath();
      ctx.moveTo(padL, padT + plotH);
      for (let i = 0; i < pts.length; i += step) {
        const x = padL + (pts[i].distKm / maxD) * plotW;
        const y = padT + plotH - ((pts[i].ele - minE) / spanE) * plotH;
        ctx.lineTo(x, y);
      }
      const last = pts[pts.length - 1];
      ctx.lineTo(padL + plotW, padT + plotH - ((last.ele - minE) / spanE) * plotH);
      ctx.lineTo(padL + plotW, padT + plotH);
      ctx.closePath();
      ctx.fillStyle = "rgba(56, 189, 248, 0.18)";
      ctx.fill();

      ctx.beginPath();
      for (let i = 0; i < pts.length; i += step) {
        const x = padL + (pts[i].distKm / maxD) * plotW;
        const y = padT + plotH - ((pts[i].ele - minE) / spanE) * plotH;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.lineTo(padL + plotW, padT + plotH - ((last.ele - minE) / spanE) * plotH);
      ctx.strokeStyle = "#38bdf8";
      ctx.lineWidth = 1.8;
      ctx.stroke();

      ctx.fillStyle = "#94a3b8";
      ctx.font = "9px sans-serif";
      ctx.fillText("0 km", padL, h - 5);
      ctx.fillText(`${maxD.toFixed(1)} km`, w - padR - 36, h - 5);
    }

    function loadSpecificGpxClimb(idx) {
      if (!lastParsedGpx || !lastParsedGpx.climbs?.[idx]) return;
      const c = lastParsedGpx.climbs[idx];
      const dEl = document.getElementById("simClimbDistKm");
      const gEl = document.getElementById("simClimbGradePct");
      const sumBox = document.getElementById("climbSummaryBox");
      if (dEl) dEl.value = c.distKm;
      if (gEl) gEl.value = c.avgGradePct;
      if (sumBox) {
        sumBox.innerHTML = `<div class="climb-pill"><strong>${escapeHtml(lastParsedGpx.name)} • Climb ${idx + 1}</strong><div class="sub">${c.distKm} km @ ${c.avgGradePct}% avg (+${c.gainM} m, km ${c.startKm}–${c.endKm})</div></div>`;
      }
      runClimbSimulation();
    }

    function loadGpxMainClimbToSim() {
      if (!lastParsedGpx) return;
      if (lastParsedGpx.climbs?.length) {
        loadSpecificGpxClimb(0);
      } else {
        const dEl = document.getElementById("simClimbDistKm");
        const gEl = document.getElementById("simClimbGradePct");
        if (dEl) dEl.value = Math.max(0.5, lastParsedGpx.distKm);
        if (gEl) gEl.value = lastParsedGpx.distKm > 0 ? +((lastParsedGpx.gainM / (lastParsedGpx.distKm * 1000)) * 100).toFixed(1) : 2.0;
        runClimbSimulation();
      }
    }

    async function askAnaAboutGpxRoute() {
      if (!lastParsedGpx) return;
      const out = document.getElementById("climbOutput");
      if (!out) return;
      const g = lastParsedGpx;
      out.textContent = `Ana is analysing ${g.name} against your current fitness & 78 kg cut...`;

      try {
        const climbDetails = g.climbs.length
          ? g.climbs.map((c, idx) => `Climb ${idx + 1}: ${c.distKm} km @ ${c.avgGradePct}% (+${c.gainM} m)`).join("; ")
          : "No major sustained climbs";
        const prompt = `${buildAthleteSnapshot()}

Analyse this planned GPX route ("${g.name}"):
- Distance: ${g.distKm} km | Total Ascent: ${g.gainM} m | Max Gradient: ~${g.maxGradePct}%
- Terrain Mix: ${g.climbSharePct}% climbing, ${g.flatSharePct}% flat, ${g.descentSharePct}% descent (steep ≥8%: ${g.steep8Km} km)
- Estimated Effort: ~${fmtDur(g.estDurationSecs)}, ~${g.estAvgWatts}W NP (IF ${g.intensityFactor}), ~${g.estTss} TSS
- Key Climbs: ${climbDetails}

Give 3 concise, high-impact coaching bullets (under 85 words total):
1. Target pacing watts/Wkg on the key climb(s) vs flats to avoid early glycogen burn.
2. Specific training benefit this route delivers toward my Mallorca 5.0 W/kg 4-min climbing goal.
3. Exact carb/hydration fueling target for this ride while protecting my 78 kg weight cut.`;
        const reply = await callGemini(prompt);
        out.innerHTML = formatCoachMarkdown(reply);
        if (typeof speakAnaPhrase === "function") {
          speakAnaPhrase(reply, { target: "coach" });
        }
      } catch (err) {
        out.textContent = `GPX coaching error: ${err.message}`;
      }
    }

    // ============================================================
    // STRAVA ARCHIVE (activities.csv) PARSER & RENDERER
    // ============================================================
    function handleStravaCsvDrop(event) {
      event.preventDefault();
      const dz = document.getElementById("stravaArchiveDropZone");
      if (dz) dz.style.borderColor = "var(--border)";
      const file = event.dataTransfer?.files?.[0];
      if (file) processStravaCsvFile(file);
    }

    function handleStravaCsvUpload(input) {
      const file = input?.files?.[0];
      if (file) processStravaCsvFile(file);
      if (input) input.value = "";
    }

    function processStravaCsvFile(file) {
      if (!file) return;
      const statusEl = document.getElementById("stravaArchiveStatus");
      if (statusEl) statusEl.textContent = `Parsing ${file.name}...`;

      const reader = new FileReader();
      reader.onload = () => {
        try {
          const summary = parseStravaActivitiesCsv(String(reader.result || ""));
          cachedStravaArchive = summary;
          try {
            localStorage.setItem("strava_archive_summary_v1", JSON.stringify(summary));
          } catch (storageErr) {
            // If localStorage is full, retry with a slimmer list of recent/top rides
            try {
              const slimSummary = { ...summary, rides: Array.isArray(summary.rides) ? summary.rides.slice(0, 400) : [] };
              localStorage.setItem("strava_archive_summary_v1", JSON.stringify(slimSummary));
            } catch {}
          }
          renderStravaArchive();
        } catch (err) {
          if (statusEl) statusEl.textContent = `CSV error: ${err.message || "Could not parse activities.csv"}`;
        }
      };
      reader.onerror = () => {
        if (statusEl) statusEl.textContent = "Failed to read CSV file.";
      };
      reader.readAsText(file);
    }

    function parseCsvMatrix(text) {
      const rows = [];
      let row = [];
      let cell = "";
      let inQuotes = false;

      for (let i = 0; i < text.length; i++) {
        const ch = text[i];
        const next = text[i + 1];
        if (inQuotes) {
          if (ch === '"' && next === '"') {
            cell += '"';
            i++;
          } else if (ch === '"') {
            inQuotes = false;
          } else {
            cell += ch;
          }
        } else {
          if (ch === '"') {
            inQuotes = true;
          } else if (ch === ",") {
            row.push(cell.trim());
            cell = "";
          } else if (ch === "\r" && next === "\n") {
            row.push(cell.trim());
            rows.push(row);
            row = [];
            cell = "";
            i++;
          } else if (ch === "\n" || ch === "\r") {
            row.push(cell.trim());
            rows.push(row);
            row = [];
            cell = "";
          } else {
            cell += ch;
          }
        }
      }
      if (cell.length || row.length) {
        row.push(cell.trim());
        rows.push(row);
      }
      return rows;
    }

    function extractYearFromStravaDate(rawDate) {
      const s = String(rawDate || "").trim();
      const m = s.match(/\b(20\d{2}|19\d{2})\b/);
      return m ? m[1] : null;
    }

    function parseStravaDurationSeconds(raw) {
      if (raw == null || raw === "") return 0;
      if (typeof raw === "number") return Number.isFinite(raw) && raw > 0 ? raw : 0;
      const s = String(raw).trim();
      if (s.includes(":")) {
        const parts = s.split(":").map(Number);
        if (parts.some(n => !Number.isFinite(n) || n < 0)) return 0;
        if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
        if (parts.length === 2) return parts[0] * 60 + parts[1];
      }
      const n = parseFloat(s.replace(/,/g, ""));
      return Number.isFinite(n) && n > 0 ? n : 0;
    }

    function parseStravaActivitiesCsv(csvText) {
      const matrix = parseCsvMatrix(csvText);
      if (matrix.length < 2) throw new Error("CSV appears empty");

      const headers = matrix[0].map(h => h.replace(/^\uFEFF/, "").trim().toLowerCase());
      const findCol = (...candidates) => {
        for (const c of candidates) {
          const idx = headers.indexOf(c);
          if (idx !== -1) return idx;
        }
        for (const c of candidates) {
          const idx = headers.findIndex(h => h.includes(c));
          if (idx !== -1) return idx;
        }
        return -1;
      };

      const iId = findCol("activity id", "id", "activity_id", "strava id", "activity link", "url");
      const iDate = findCol("activity date", "date");
      const iName = findCol("activity name", "name");
      const iType = findCol("activity type", "type");
      const iDist = findCol("distance");
      const iMoving = findCol("moving time", "elapsed time");
      const iElev = findCol("elevation gain");
      const iMaxW = findCol("max watts");
      const iAvgW = findCol("average watts");
      const iNp = findCol("weighted average power", "normalized power");

      if (iType === -1 && iDist === -1) {
        throw new Error("Missing Strava Activity Type / Distance columns");
      }

      let rideCount = 0;
      let totalKm = 0;
      let totalElevM = 0;
      let totalSecs = 0;
      const yearlyKm = {};
      const yearsSet = new Set();
      const ridesList = [];

      const prs = {
        longestDist: { val: 0, valStr: "", name: "", date: "" },
        biggestClimb: { val: 0, valStr: "", name: "", date: "" },
        longestTime: { val: 0, valStr: "", name: "", date: "" },
        maxWatts: { val: 0, valStr: "", name: "", date: "" },
        bestNp: { val: 0, valStr: "", name: "", date: "" },
        bestAvgW: { val: 0, valStr: "", name: "", date: "" }
      };

      for (let r = 1; r < matrix.length; r++) {
        const cols = matrix[r];
        if (!cols || cols.length < 3) continue;

        const type = iType !== -1 ? (cols[iType] || "") : "Ride";
        if (iType !== -1 && !/ride|cycling|velomobile|handcycle|ebike/i.test(type)) {
          continue;
        }

        const rawId = iId !== -1 ? String(cols[iId] || "").trim() : "";
        const idMatch = rawId.match(/(\d{5,})/);
        const cleanId = idMatch ? idMatch[1] : "";
        const name = (iName !== -1 ? cols[iName] : "") || "Strava Ride";
        const dateStr = (iDate !== -1 ? cols[iDate] : "") || "";
        const yr = extractYearFromStravaDate(dateStr);

        let rawDist = iDist !== -1 ? parseFloat(String(cols[iDist]).replace(/,/g, "")) : 0;
        if (!Number.isFinite(rawDist) || rawDist < 0) rawDist = 0;
        const distKm = rawDist > 500 ? rawDist / 1000 : rawDist;

        const movingSecs = iMoving !== -1 ? parseStravaDurationSeconds(cols[iMoving]) : 0;

        let elevM = iElev !== -1 ? parseFloat(String(cols[iElev]).replace(/,/g, "")) : 0;
        if (!Number.isFinite(elevM) || elevM < 0) elevM = 0;

        const maxW = iMaxW !== -1 ? parseFloat(cols[iMaxW]) : 0;
        const avgW = iAvgW !== -1 ? parseFloat(cols[iAvgW]) : 0;
        const npW = iNp !== -1 ? parseFloat(cols[iNp]) : 0;

        rideCount++;
        totalKm += distKm;
        totalElevM += elevM;
        totalSecs += movingSecs;

        if (yr) {
          yearsSet.add(yr);
          yearlyKm[yr] = (yearlyKm[yr] || 0) + distKm;
        }

        const shortDate = dateStr.split(",")[0] || dateStr.slice(0, 12);
        ridesList.push({
          id: cleanId,
          date: shortDate,
          name,
          type,
          distKm: +distKm.toFixed(1),
          elevM: Math.round(elevM),
          secs: Math.round(movingSecs),
          avgW: Number.isFinite(avgW) && avgW > 0 ? Math.round(avgW) : 0,
          npW: Number.isFinite(npW) && npW > 0 ? Math.round(npW) : 0
        });

        if (distKm > prs.longestDist.val) {
          prs.longestDist = { val: distKm, valStr: `${distKm.toFixed(1)} km`, name, date: shortDate };
        }
        if (elevM > prs.biggestClimb.val) {
          prs.biggestClimb = { val: elevM, valStr: `${Math.round(elevM).toLocaleString()} m`, name, date: shortDate };
        }
        if (movingSecs > prs.longestTime.val) {
          prs.longestTime = { val: movingSecs, valStr: fmtDur(movingSecs), name, date: shortDate };
        }
        if (Number.isFinite(maxW) && maxW > prs.maxWatts.val && maxW < 2500) {
          prs.maxWatts = { val: maxW, valStr: `${Math.round(maxW)} W`, name, date: shortDate };
        }
        if (Number.isFinite(npW) && npW > prs.bestNp.val && npW < 800) {
          prs.bestNp = { val: npW, valStr: `${Math.round(npW)} W`, name, date: shortDate };
        }
        if (Number.isFinite(avgW) && avgW > prs.bestAvgW.val && avgW < 800) {
          prs.bestAvgW = { val: avgW, valStr: `${Math.round(avgW)} W`, name, date: shortDate };
        }
      }

      if (!rideCount) {
        throw new Error("No cycling activities found in CSV");
      }

      const sortedYears = Array.from(yearsSet).sort();
      const dateRange = sortedYears.length
        ? `${sortedYears[0]}–${sortedYears[sortedYears.length - 1]}`
        : "All-Time";

      return {
        rideCount,
        totalKm,
        totalElevM,
        totalSecs,
        yearlyKm,
        dateRange,
        prs,
        rides: ridesList.reverse().slice(0, 1500),
        importedAt: new Date().toISOString().slice(0, 10)
      };
    }

    function hydrateStravaArchive() {
      try {
        const raw = localStorage.getItem("strava_archive_summary_v1");
        if (raw) {
          cachedStravaArchive = safeJsonParse(raw, null);
          if (cachedStravaArchive && (!Number.isFinite(Number(cachedStravaArchive.totalSecs)) || Number(cachedStravaArchive.totalSecs) <= 0)) {
            const rides = Array.isArray(cachedStravaArchive.rides) ? cachedStravaArchive.rides : [];
            const summedSecs = rides.reduce((acc, r) => acc + (Number.isFinite(Number(r.secs)) ? Number(r.secs) : 0), 0);
            cachedStravaArchive.totalSecs = summedSecs;
          }
        }
      } catch {
        cachedStravaArchive = null;
      }
      renderStravaArchive();
    }

    function clearStravaArchive() {
      cachedStravaArchive = null;
      localStorage.removeItem("strava_archive_summary_v1");
      renderStravaArchive();
    }

    function renderStravaArchive() {
      const statusEl = document.getElementById("stravaArchiveStatus");
      const body = document.getElementById("stravaArchiveBody");
      const clearBtn = document.getElementById("clearStravaCsvBtn");
      const careerGrid = document.getElementById("stravaCareerGrid");
      const prList = document.getElementById("stravaPrList");

      if (!cachedStravaArchive) {
        if (statusEl) statusEl.textContent = "Drop or upload Strava activities.csv to unlock all-time PRs & yearly volume";
        if (body) body.style.display = "none";
        if (clearBtn) clearBtn.style.display = "none";
        return;
      }

      const a = cachedStravaArchive;
      const safeKm = Number.isFinite(Number(a.totalKm)) ? Number(a.totalKm) : 0;
      const safeElev = Number.isFinite(Number(a.totalElevM)) ? Number(a.totalElevM) : 0;
      const safeSecs = Number.isFinite(Number(a.totalSecs)) ? Number(a.totalSecs) : 0;
      const saddleDisplay = safeSecs > 0 ? `${Math.round(safeSecs / 3600).toLocaleString()} hrs` : "—";

      if (statusEl) statusEl.textContent = `${Number(a.rideCount || 0).toLocaleString()} rides synced (${a.dateRange || "All-Time"}) • Imported ${a.importedAt || ""}`;
      if (body) body.style.display = "block";
      if (clearBtn) clearBtn.style.display = "inline-block";

      if (careerGrid) {
        careerGrid.innerHTML = `
          <div style="background:#0f172a; border:1px solid var(--border); border-radius:8px; padding:8px 4px;">
            <div class="sub">Total Distance</div>
            <div style="font-size:15px; font-weight:800; color:var(--accent);">${Math.round(safeKm).toLocaleString()} km</div>
          </div>
          <div style="background:#0f172a; border:1px solid var(--border); border-radius:8px; padding:8px 4px;">
            <div class="sub">Total Ascent</div>
            <div style="font-size:15px; font-weight:800; color:var(--green);">${Math.round(safeElev).toLocaleString()} m</div>
          </div>
          <div style="background:#0f172a; border:1px solid var(--border); border-radius:8px; padding:8px 4px;">
            <div class="sub">Saddle Time</div>
            <div style="font-size:15px; font-weight:800; color:var(--amber);">${saddleDisplay}</div>
          </div>
        `;
      }

      requestAnimationFrame(() => drawStravaYearlyChart());

      if (prList && a.prs) {
        const prItems = [
          { label: "Longest Ride", item: a.prs.longestDist },
          { label: "Biggest Climb", item: a.prs.biggestClimb },
          { label: "Longest Saddle Time", item: a.prs.longestTime },
          { label: "Best Weighted Power (NP)", item: a.prs.bestNp },
          { label: "Best Average Power", item: a.prs.bestAvgW },
          { label: "Peak Max Power", item: a.prs.maxWatts }
        ].filter(x => x.item && Number(x.item.val) > 0);

        prList.innerHTML = prItems.map(x => `
          <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; padding:6px 8px; background:#0f172a; border:1px solid var(--border); border-radius:7px; margin-bottom:5px;">
            <div style="min-width:0;">
              <div style="font-size:12px; font-weight:700;">${escapeHtml(x.label)}</div>
              <div class="sub" style="white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHtml(x.item.name)} (${escapeHtml(x.item.date)})</div>
            </div>
            <div style="font-size:13px; font-weight:800; color:var(--amber); white-space:nowrap;">${escapeHtml(x.item.valStr)}</div>
          </div>
        `).join("");
      }

      const countBadge = document.getElementById("stravaActivitiesCountBadge");
      if (countBadge) {
        const storedCount = Array.isArray(a.rides) ? a.rides.length : 0;
        countBadge.textContent = storedCount ? `(${storedCount.toLocaleString()} saved)` : "(re-import CSV to browse)";
      }
      renderStravaActivitiesList();
    }

    function toggleStravaActivitiesList() {
      const panel = document.getElementById("stravaActivitiesPanel");
      const btn = document.getElementById("toggleStravaActivitiesBtn");
      if (!panel) return;
      const isHidden = panel.style.display === "none" || !panel.style.display;
      panel.style.display = isHidden ? "block" : "none";
      if (btn) btn.textContent = isHidden ? "Hide List" : "Show List";
      if (isHidden) renderStravaActivitiesList();
    }

    function renderStravaActivitiesList() {
      const listEl = document.getElementById("stravaActivitiesList");
      if (!listEl || !cachedStravaArchive) return;
      const rides = Array.isArray(cachedStravaArchive.rides) ? cachedStravaArchive.rides : [];
      if (!rides.length) {
        listEl.innerHTML = `<div class="sub">Re-import your Strava activities.csv once to populate the full clickable activity list with Strava links.</div>`;
        return;
      }

      const query = (document.getElementById("stravaActivitySearch")?.value || "").trim().toLowerCase();
      const filtered = query
        ? rides.filter(r =>
            String(r.name || "").toLowerCase().includes(query) ||
            String(r.date || "").toLowerCase().includes(query) ||
            String(r.type || "").toLowerCase().includes(query)
          )
        : rides;

      if (!filtered.length) {
        listEl.innerHTML = `<div class="sub">No activities match "${escapeHtml(query)}".</div>`;
        return;
      }

      const shown = filtered.slice(0, 150);
      listEl.innerHTML = shown.map(r => {
        const powerText = r.npW ? ` • NP ${r.npW}W` : (r.avgW ? ` • ${r.avgW}W` : "");
        const stravaUrl = r.id ? `https://www.strava.com/activities/${encodeURIComponent(r.id)}` : "";
        const linkBadge = stravaUrl
          ? `<a href="${stravaUrl}" target="_blank" rel="noopener noreferrer" style="color:var(--amber); font-size:12.5px; font-weight:700; text-decoration:none; white-space:nowrap;">Strava ↗</a>`
          : `<span class="sub" style="font-size:10px;">No activity ID</span>`;

        return `
          <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; padding:7px 8px; background:#0f172a; border:1px solid var(--border); border-radius:7px; margin-bottom:5px;">
            <div style="min-width:0; flex:1;">
              <div style="font-size:12px; font-weight:700; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">
                ${stravaUrl ? `<a href="${stravaUrl}" target="_blank" rel="noopener noreferrer" style="color:var(--text); text-decoration:none;">${escapeHtml(r.name)}</a>` : escapeHtml(r.name)}
              </div>
              <div class="sub" style="font-size:12.5px;">
                ${escapeHtml(r.date)} • ${r.distKm} km • ${r.elevM} m • ${fmtDur(r.secs)}${powerText}
              </div>
            </div>
            ${linkBadge}
          </div>
        `;
      }).join("") + (filtered.length > 150 ? `<div class="sub" style="text-align:center; padding:4px;">Showing first 150 of ${filtered.length} matching rides — use search to narrow down.</div>` : "");
    }

    let stravaYearlyResizeObserver = null;

    function drawStravaYearlyChart() {
      const canvas = document.getElementById("stravaYearlyCanvas");
      if (!canvas || !cachedStravaArchive) return;

      if (!stravaYearlyResizeObserver && typeof ResizeObserver !== "undefined") {
        stravaYearlyResizeObserver = new ResizeObserver(() => {
          if (canvas.getBoundingClientRect().width > 0) {
            drawStravaYearlyChart();
          }
        });
        stravaYearlyResizeObserver.observe(canvas);
      }

      const dpr = window.devicePixelRatio || 1;
      const rect = canvas.getBoundingClientRect();
      const parentW = canvas.parentElement?.getBoundingClientRect().width || 0;
      const w = Math.max(260, Math.round(rect.width || parentW || 320));
      const h = 140;
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      const yearlyMap = cachedStravaArchive.yearlyKm || {};
      let entries = Object.entries(yearlyMap)
        .filter(([yr, km]) => /^\d{4}$/.test(yr) && Number.isFinite(Number(km)) && Number(km) > 0)
        .map(([yr, km]) => [yr, Number(km)])
        .sort((a, b) => a[0].localeCompare(b[0]));

      if (!entries.length && Array.isArray(cachedStravaArchive.rides)) {
        const rebuilt = {};
        for (const r of cachedStravaArchive.rides) {
          const yr = extractYearFromStravaDate(r.date);
          const km = Number(r.distKm);
          if (yr && Number.isFinite(km) && km > 0) {
            rebuilt[yr] = (rebuilt[yr] || 0) + km;
          }
        }
        entries = Object.entries(rebuilt).sort((a, b) => a[0].localeCompare(b[0]));
      }

      if (!entries.length) {
        ctx.fillStyle = "#94a3b8";
        ctx.font = "11px sans-serif";
        ctx.textAlign = "center";
        ctx.fillText("Re-import activities.csv to populate annual totals", w / 2, h / 2);
        ctx.textAlign = "left";
        return;
      }

      const maxKm = Math.max(500, ...entries.map(e => e[1]));
      const padL = 38, padR = 10, padT = 18, padB = 22;
      const plotW = w - padL - padR;
      const plotH = h - padT - padB;
      const barW = Math.min(34, (plotW / entries.length) * 0.65);

      ctx.strokeStyle = "#1e293b";
      ctx.fillStyle = "#94a3b8";
      ctx.font = "9px sans-serif";
      [0, 0.5, 1].forEach(f => {
        const y = padT + plotH * (1 - f);
        ctx.beginPath();
        ctx.moveTo(padL, y);
        ctx.lineTo(w - padR, y);
        ctx.stroke();
        ctx.fillText(`${Math.round(maxKm * f)}`, 3, y + 3);
      });

      entries.forEach(([yr, km], idx) => {
        const centerX = padL + (idx + 0.5) * (plotW / entries.length);
        const x = centerX - barW / 2;
        const barH = (km / maxKm) * plotH;
        const y = padT + plotH - barH;
        ctx.fillStyle = idx === entries.length - 1 ? "#f59e0b" : "#38bdf8";
        ctx.fillRect(x, y, barW, Math.max(3, barH));

        ctx.textAlign = "center";
        ctx.fillStyle = "#e2e8f0";
        ctx.font = "9px sans-serif";
        ctx.fillText(`${Math.round(km)}`, centerX, Math.max(11, y - 3));

        ctx.fillStyle = "#94a3b8";
        ctx.fillText(yr.slice(-2), centerX, h - 6);
        ctx.textAlign = "left";
      });
    }

    // ============================================================
    // 7-DAY TRAINING CALENDAR & INTERVALS.ICU WORKOUT PLANNER
    // ============================================================
    function formatKarooSafeSteps(steps, ftp) {
      const f = Number(ftp) || DEFAULT_FTP;
      const pctToW = p => Math.round((p / 100) * f);
      return steps.map(s => {
        if (s.header) return `\n${s.header}`;
        if (s.ramp) {
          const w1 = pctToW(s.fromPct);
          const w2 = pctToW(s.toPct);
          return `- ${s.dur} ramp ${s.fromPct}%-${s.toPct}% ${w1}w-${w2}w`;
        }
        const w = pctToW(s.pct);
        return `- ${s.dur} ${s.pct}% ${w}w`;
      }).join("\n").trim();
    }

    function sanitizeIcuWorkoutForKaroo(rawDesc, ftp) {
      const f = Math.max(100, Number(ftp) || DEFAULT_FTP);
      const pctToW = p => Math.round((p / 100) * f);
      const lines = String(rawDesc || "").split(/\r?\n/);
      const out = [];

      const cleanStepLine = (stepText) => {
        let s = String(stepText || "").replace(/^[-*•]\s*/, "").trim();
        if (!s) return "";

        // Remove duplicate parenthesized watts like "80% (224w) 224w" -> "80% 224w"
        s = s.replace(/(\d+%)\s*\(\d+w\)\s*(\d+w)/gi, "$1 $2");
        s = s.replace(/\((\d+w)\)/gi, "$1");

        // Normalize ramps: "12m ramp 50%-70%" -> "12m ramp 50%-70% 140w-196w"
        const rampMatch = s.match(/\b((?:\d+h)?(?:\d+m)?(?:\d+s)?)\s*(?:ramp\s*)?(\d+)%\s*-\s*(\d+)%/i);
        if (rampMatch && rampMatch[1]) {
          const p1 = Number(rampMatch[2]);
          const p2 = Number(rampMatch[3]);
          return `- ${rampMatch[1]} ramp ${p1}%-${p2}% ${pctToW(p1)}w-${pctToW(p2)}w`;
        }

        // Normalize single percentage step: "20m 80% ..." -> "20m 80% 224w"
        const pctMatch = s.match(/\b((?:\d+h)?(?:\d+m)?(?:\d+s)?)\s*(?:@\s*)?(\d+)%/i);
        if (pctMatch && pctMatch[1]) {
          const pct = Number(pctMatch[2]);
          return `- ${pctMatch[1]} ${pct}% ${pctToW(pct)}w`;
        }

        // Normalize wattage-only step: "20m 224w" -> "20m 80% 224w"
        const wattMatch = s.match(/\b((?:\d+h)?(?:\d+m)?(?:\d+s)?)\s*(?:@\s*)?(\d+)w\b/i);
        if (wattMatch && wattMatch[1]) {
          const w = Number(wattMatch[2]);
          const pct = Math.round((w / f) * 100);
          return `- ${wattMatch[1]} ${pct}% ${w}w`;
        }

        return `- ${s}`;
      };

      for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line) continue;

        // Expand inline repeat syntax like "- 2x20m 80% (224w) (5m 55% (154w))" or "- 4x4m 110% (3m 50%)"
        const inlineRep = line.match(/^[-*•]?\s*(\d+)\s*x\s*(.+)$/i);
        if (inlineRep && /\d+[hms]/i.test(inlineRep[2])) {
          const reps = Math.max(1, Number(inlineRep[1]));
          const rest = inlineRep[2].trim();
          const parenRecovery = rest.match(/\(([^()]*\d+[hms][^()]*)\)\s*$/i);
          const workPart = parenRecovery ? rest.slice(0, parenRecovery.index).trim() : rest;
          const recPart = parenRecovery ? parenRecovery[1].trim() : "";

          if (out.length && out[out.length - 1] !== "") out.push("");
          out.push(`Main Set ${reps}x`);
          const wLine = cleanStepLine(workPart);
          if (wLine) out.push(wLine);
          if (recPart) {
            const rLine = cleanStepLine(recPart);
            if (rLine) out.push(rLine);
          }
          out.push("");
          continue;
        }

        // Section headers (no leading dash)
        if (!line.startsWith("-") && !line.startsWith("*") && !line.startsWith("•")) {
          if (out.length && out[out.length - 1] !== "") out.push("");
          out.push(line.replace(/:$/, ""));
          continue;
        }

        const cleaned = cleanStepLine(line);
        if (cleaned) out.push(cleaned);
      }

      return out.join("\n").replace(/\n{3,}/g, "\n\n").trim();
    }

    // ============================================================
    // 12-WEEK PERIODIZATION ENGINE (WEEK 1-12)
    // ============================================================
    function getDefaultMondayStart() {
      const saved = localStorage.getItem("plan_12w_start_date");
      if (saved && /^\d{4}-\d{2}-\d{2}$/.test(saved)) return saved;
      const d = new Date();
      const day = d.getDay();
      const diffToMon = (day === 0 ? -6 : 1 - day);
      d.setDate(d.getDate() + diffToMon);
      const monIso = formatLocalDateIso(d);
      localStorage.setItem("plan_12w_start_date", monIso);
      return monIso;
    }

    function set12WeekStartDate(dateStr) {
      if (!dateStr || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return;
      localStorage.setItem("plan_12w_start_date", dateStr);
      render7DayCalendar();
      renderWorkoutBuilderState();
      if (typeof setStatus === "function") setStatus(`12-week plan anchored to ${dateStr}`);
    }

    const TWELVE_WEEK_PHASES = [
      { weeks: [1, 2, 3], phase: "Base 1 · Aerobic & Cadence", focus: "Build aerobic durability, smooth climbing cadence (85–95 rpm), and steady tempo muscle endurance.", keySession: "2×15m Tempo/Sweet Spot Climb @ 88–92% FTP", intensityScale: 0.90 },
      { weeks: [4], phase: "Recovery & Absorption (Wk 4)", focus: "Deload volume by ~30% to absorb Base 1 adaptations and shed fatigue.", keySession: "Easy Z2 aerobic spin + neuromuscular openers", intensityScale: 0.68 },
      { weeks: [5, 6, 7], phase: "Build 1 · Sweet Spot & Threshold", focus: "Raise sustainable climbing threshold (20–40 min efforts) and muscular endurance.", keySession: "3×10m Sweet Spot / Threshold @ 94–100% FTP", intensityScale: 1.00 },
      { weeks: [8], phase: "Recovery & Absorption (Wk 8)", focus: "Mid-plan recovery week before high-intensity VO2 max peak block.", keySession: "Light Z1/Z2 spin + 4×20s cadence primers", intensityScale: 0.68 },
      { weeks: [9, 10, 11], phase: "Build 2 · 4-Min VO2 Max Peak", focus: "Target 5.0 W/kg 4-minute climbing power and repeatable high-wattage surges.", keySession: "4–5×4m VO2 Climb Repeats @ 112–118% FTP", intensityScale: 1.08 },
      { weeks: [12], phase: "Taper & Peak Expression (Wk 12)", focus: "Drop fatigue while keeping sharp 4-min & threshold leg speed for peak climbing.", keySession: "3×3m Sharp VO2 Openers @ 115% FTP", intensityScale: 0.72 }
    ];

    function get12WeekPhaseForDate(dateStr) {
      const startIso = getDefaultMondayStart();
      const startMs = new Date(`${startIso}T12:00:00`).getTime();
      const targetMs = new Date(`${dateStr}T12:00:00`).getTime();
      const diffDays = Math.floor((targetMs - startMs) / 86400000);
      const rawWeek = Math.floor(diffDays / 7) + 1;
      const clampedWeek = Math.max(1, Math.min(12, rawWeek));
      const block = TWELVE_WEEK_PHASES.find(p => p.weeks.includes(clampedWeek)) || TWELVE_WEEK_PHASES[0];
      return {
        weekNum: clampedWeek,
        rawWeek,
        isRecoveryWeek: clampedWeek === 4 || clampedWeek === 8 || clampedWeek === 12,
        ...block
      };
    }

    function buildDefaultRecommendedWorkoutForDay(dayOffset, dateStr, readiness) {
      const ftp = Number(getEffectiveFtp()) || 255;
      const d = new Date(`${dateStr}T12:00:00`);
      const dow = d.getDay(); // 0=Sun, 1=Mon, 2=Tue, 3=Wed, 4=Thu, 5=Fri, 6=Sat
      const phaseInfo = get12WeekPhaseForDate(dateStr);
      const wk = phaseInfo.weekNum;
      const isRecWeek = phaseInfo.isRecoveryWeek;
      const tsb = readiness?.tsb != null ? Number(readiness.tsb) : null;

      const completedOnDate = (cachedRides || []).filter(r => String(r.start_date_local || "").startsWith(dateStr));
      if (completedOnDate.length > 0) {
        const doneTss = Math.round(completedOnDate.reduce((s, r) => s + (Number(r.icu_training_load) || 0), 0));
        const doneMins = Math.round(completedOnDate.reduce((s, r) => s + (Number(r.moving_time) || 0), 0) / 60);
        return {
          source: "Completed Today",
          isRest: false,
          isCompletedSlot: true,
          name: completedOnDate.map(r => r.name || "Completed Ride").join(" + "),
          type: "Ride",
          durationMins: doneMins,
          tss: doneTss,
          rationale: `Completed today (${doneMins}m, ${doneTss} TSS). Focus on recovery and refuelling.`,
          description: ""
        };
      }

      if (dayOffset === 0 && restOverrideToday) {
        return {
          source: "Coach Ana · Rest Override",
          isRest: true,
          name: "Rest & Recovery Day",
          type: "Ride",
          durationMins: 0,
          tss: 0,
          rationale: "Today's rest override is active — prioritize sleep, hydration, and protein to absorb load.",
          description: ""
        };
      }

      if (dayOffset === 0 && readiness.fatigueFlag) {
        return {
          source: `Wk ${wk}/12 · Readiness Guardrail`,
          isRest: false,
          name: "Easy Commute Only (Z1–Z2)",
          type: "Ride",
          durationMins: 30,
          tss: 22,
          rationale: `Recovery flags elevated (${readiness.reasons.join(", ") || "fatigue"}). Keep power easy under ${Math.round(ftp * 0.60)}W.`,
          description: formatKarooSafeSteps([
            { header: "Easy Commute" },
            { dur: "30m", pct: 55 }
          ], ftp)
        };
      }

      // Monday = 30 + 30 min Easy Commute (Z1-Z2) — recovery flush after Sunday's group ride
      if (dow === 1) {
        return {
          source: `Wk ${wk}/12 · Commute Baseline`,
          isRest: false,
          name: "Easy Commute (30m + 30m Z1–Z2)",
          type: "Ride",
          durationMins: 60,
          tss: 40,
          rationale: "Recovery flush after Sunday's group ride. Strict Z1–Z2 both ways (~20 TSS each leg).",
          description: formatKarooSafeSteps([
            { header: "AM Commute" },
            { dur: "30m", pct: 58 },
            { header: "PM Commute" },
            { dur: "30m", pct: 58 }
          ], ftp)
        };
      }

      // Tuesday = 30m AM Easy + 45-50m PM Extended Key Session #1 (4x4m VO2max / Climbing)
      if (dow === 2) {
        if (isRecWeek) {
          return {
            source: `Wk ${wk}/12 · Deload PM Extension`,
            isRest: false,
            name: `Wk ${wk} Deload: Commute + Openers`,
            type: "Ride",
            durationMins: 75,
            tss: 55,
            rationale: `${phaseInfo.phase}: 30m AM easy + 45m PM commute with short openers (no extra fatigue).`,
            description: formatKarooSafeSteps([
              { header: "Warmup" },
              { dur: "15m", ramp: true, fromPct: 50, toPct: 68 },
              { header: "Openers 3x" },
              { dur: "30s", pct: 112 },
              { dur: "3m", pct: 55 },
              { header: "Steady Aerobic" },
              { dur: "12m", pct: 64 },
              { header: "Cooldown" },
              { dur: "8m", pct: 50 }
            ], ftp)
          };
        }
        return {
          source: `Wk ${wk}/12 · Key Session #1 (PM Ext)`,
          isRest: false,
          name: `AM Easy + PM 4×4m VO2max Climb`,
          type: "Ride",
          durationMins: 80,
          tss: 76,
          rationale: `AM: 30m easy commute. PM (45–50m extended leg): 15m warm-up + 4×4m VO2max / climbing intervals scaled to ${ftp}W eFTP (${Math.round(ftp * 1.14)}W) + cool-down.`,
          description: formatKarooSafeSteps([
            { header: "Warmup" },
            { dur: "15m", ramp: true, fromPct: 50, toPct: 75 },
            { header: "Main Set 4x" },
            { dur: "4m", pct: 114 },
            { dur: "3m", pct: 52 },
            { header: "Cooldown" },
            { dur: "7m", pct: 50 }
          ], ftp)
        };
      }

      // Wednesday = 30 + 30 min Easy Commute (Z1-Z2) — strict aerobic recovery
      if (dow === 3) {
        return {
          source: `Wk ${wk}/12 · Commute Baseline`,
          isRest: false,
          name: "Easy Commute (30m + 30m Z1–Z2)",
          type: "Ride",
          durationMins: 60,
          tss: 40,
          rationale: "Strict aerobic recovery between key sessions. Keep cadence smooth and avoid surging on hills.",
          description: formatKarooSafeSteps([
            { header: "AM Commute" },
            { dur: "30m", pct: 58 },
            { header: "PM Commute" },
            { dur: "30m", pct: 58 }
          ], ftp)
        };
      }

      // Thursday = 30m AM Easy + 45-50m PM Key Session #2 (Sweet Spot / Threshold, Fatigue-Gated at TSB < -12)
      if (dow === 4) {
        const isFatigueGated = (tsb != null && tsb < -12) || isRecWeek;
        if (isFatigueGated) {
          return {
            source: `Wk ${wk}/12 · Fatigue-Gated (TSB ${tsb ?? "—"})`,
            isRest: false,
            name: "Easy Commute Only (Auto-Downgrade)",
            type: "Ride",
            durationMins: 60,
            tss: 38,
            rationale: isRecWeek
              ? "Recovery week: skipping Thursday intensity to absorb load."
              : `Auto-downgraded from Sweet Spot because TSB (${tsb}) is below -12. Stick to 30m easy each way.`,
            description: formatKarooSafeSteps([
              { header: "AM Commute" },
              { dur: "30m", pct: 56 },
              { header: "PM Commute (Easy)" },
              { dur: "30m", pct: 56 }
            ], ftp)
          };
        }
        return {
          source: `Wk ${wk}/12 · Key Session #2 (PM Ext)`,
          isRest: false,
          name: "AM Easy + PM 2×12m Sweet Spot",
          type: "Ride",
          durationMins: 80,
          tss: 72,
          rationale: `AM: 30m easy commute. PM (45–50m extended leg): 2×12m Sweet Spot / Threshold @ ${Math.round(ftp * 0.90)}W (or 3×8m). Auto-downgrades if TSB < -12.`,
          description: formatKarooSafeSteps([
            { header: "Warmup" },
            { dur: "12m", ramp: true, fromPct: 50, toPct: 72 },
            { header: "Main Set 2x" },
            { dur: "12m", pct: 90 },
            { dur: "4m", pct: 55 },
            { header: "Cooldown" },
            { dur: "6m", pct: 50 }
          ], ftp)
        };
      }

      // Friday = 30 + 30 min Easy Commute (Z1-Z2) — spin out the legs
      if (dow === 5) {
        return {
          source: `Wk ${wk}/12 · Commute Baseline`,
          isRest: false,
          name: "Easy Commute (30m + 30m Z1–Z2)",
          type: "Ride",
          durationMins: 60,
          tss: 40,
          rationale: "Spin out the legs heading into the weekend. Keep power easy (~20 TSS each way).",
          description: formatKarooSafeSteps([
            { header: "AM Commute" },
            { dur: "30m", pct: 58 },
            { header: "PM Commute" },
            { dur: "30m", pct: 58 }
          ], ftp)
        };
      }

      // Saturday = Rest / optional 30m easy (huge for Sunday's group ride)
      if (dow === 6) {
        return {
          source: `Wk ${wk}/12 · Pre-Group Ride Rest`,
          isRest: true,
          name: "Rest Day (or Optional 30m Easy)",
          type: "Ride",
          durationMins: 0,
          tss: 0,
          rationale: "With 5h of commuting already in the legs, Saturday rest protects your freshness for Sunday's group ride.",
          description: ""
        };
      }

      // Sunday = Hard Group Ride (locked anchor with mates — high TSS)
      return {
        source: `Wk ${wk}/12 · Locked Weekend Anchor`,
        isRest: false,
        name: "Sunday Group Ride (Hard)",
        type: "Ride",
        durationMins: 150,
        tss: 170,
        rationale: "Hard locked anchor ride with your mates (Tempo/Sweet Spot/VO2 surges). Fuel 75–90 g carbs/hr; expect higher fatigue going into Monday's Z1–Z2 recovery commute.",
        description: formatKarooSafeSteps([
          { header: "Hard Group Ride (Open)" },
          { dur: "150m", pct: 84 }
        ], ftp)
      };
    }

    function get7DayPlanItems() {
      const readiness = evaluateReadinessFlags();
      const dayNames = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
      const items = [];

      for (let offset = 0; offset < 7; offset++) {
        const dateStr = isoDate(offset);
        const dObj = new Date(`${dateStr}T12:00:00`);
        const dayLabel = offset === 0 ? "Today" : offset === 1 ? "Tomorrow" : `${dayNames[dObj.getDay()]} ${dateStr.slice(5)}`;

        const scheduledEvents = (cachedAllUpcomingEvents || []).filter(e =>
          String(e.start_date_local || "").startsWith(dateStr)
        );
        const completedToday = offset === 0
          ? (cachedRides || []).filter(r => String(r.start_date_local || "").startsWith(dateStr))
          : [];

        const isSkipped = Boolean(skippedPlanDates && skippedPlanDates[dateStr]);
        const savedRec = recommended7DayPlan[dateStr];
        const recommendation = isSkipped
          ? {
              source: "Skipped by Athlete",
              isRest: true,
              isSkipped: true,
              name: "Rest / Skipped Session",
              type: "Ride",
              durationMins: 0,
              tss: 0,
              rationale: "Marked skipped for today — tap Restore if you want to put the planned session back.",
              description: ""
            }
          : (savedRec || buildDefaultRecommendedWorkoutForDay(offset, dateStr, readiness));

        items.push({
          offset,
          dateStr,
          dayName: dayNames[dObj.getDay()],
          dayLabel,
          scheduledEvents,
          completedToday,
          recommendation
        });
      }
      return items;
    }

    function render7DayCalendar() {
      const listEl = document.getElementById("sevenDayCalendarList");
      const summaryGrid = document.getElementById("planWeekSummaryGrid");
      const subtitle = document.getElementById("planWeekSubtitle");
      if (!listEl) return;

      const items = get7DayPlanItems();
      const ftp = Number(getEffectiveFtp()) || DEFAULT_FTP;

      const startInput = document.getElementById("plan12wStartInput");
      const startIso = getDefaultMondayStart();
      if (startInput && startInput.value !== startIso) startInput.value = startIso;

      const currentPhase = get12WeekPhaseForDate(isoDate(0));
      const pTitle = document.getElementById("periodizationPhaseTitle");
      const pBadge = document.getElementById("periodizationWeekBadge");
      const pDesc = document.getElementById("periodizationFocusDesc");
      if (pTitle) pTitle.textContent = currentPhase.phase;
      if (pBadge) {
        pBadge.textContent = `Week ${currentPhase.weekNum} of 12`;
        pBadge.style.color = currentPhase.isRecoveryWeek ? "var(--green)" : "var(--purple)";
        pBadge.style.borderColor = currentPhase.isRecoveryWeek ? "rgba(34,197,94,0.45)" : "rgba(167,139,250,0.45)";
        pBadge.style.background = currentPhase.isRecoveryWeek ? "rgba(34,197,94,0.14)" : "rgba(167,139,250,0.16)";
      }
      if (pDesc) {
        pDesc.textContent = `${currentPhase.focus} Key workout: ${currentPhase.keySession}.`;
      }

      if (subtitle) {
        subtitle.textContent = `${items[0].dateStr.slice(5)} to ${items[6].dateStr.slice(5)} • FTP ${ftp}W`;
      }

      const resetBtn = document.getElementById("resetCoachPlanBtn");
      const hasCoachOverrides = Object.values(recommended7DayPlan || {}).some(v => v && v.isCoachOverride);
      if (resetBtn) {
        resetBtn.style.display = hasCoachOverrides ? "inline-block" : "none";
      }

      let scheduledCount = 0;
      let plannedTss = 0;
      let plannedMins = 0;

      items.forEach(d => {
        if (d.scheduledEvents.length > 0) {
          d.scheduledEvents.forEach(ev => {
            const isNoteRest = ev.category === "NOTE" && /rest|recovery\s*day|off/i.test(`${ev.name || ""} ${ev.description || ""}`);
            if (!isNoteRest) {
              scheduledCount += 1;
              plannedTss += Number(ev.icu_training_load) || 50;
              plannedMins += ev.moving_time ? Math.round(ev.moving_time / 60) : 60;
            }
          });
        } else if (d.completedToday.length > 0) {
          d.completedToday.forEach(r => {
            plannedTss += Number(r.icu_training_load) || 0;
            plannedMins += r.moving_time ? Math.round(r.moving_time / 60) : 0;
          });
        } else if (d.recommendation && !d.recommendation.isRest) {
          plannedTss += Number(d.recommendation.tss) || 0;
          plannedMins += Number(d.recommendation.durationMins) || 0;
        }
      });

      if (summaryGrid) {
        summaryGrid.innerHTML = `
          <div style="background:#0f172a; border:1px solid var(--border); border-radius:8px; padding:8px 4px;">
            <div class="sub">In ICU Calendar</div>
            <div style="font-size:15px; font-weight:800; color:var(--green);">${scheduledCount} workout${scheduledCount === 1 ? "" : "s"}</div>
          </div>
          <div style="background:#0f172a; border:1px solid var(--border); border-radius:8px; padding:8px 4px;">
            <div class="sub">7-Day Target Load</div>
            <div style="font-size:15px; font-weight:800; color:var(--amber);">~${Math.round(plannedTss)} TSS</div>
          </div>
          <div style="background:#0f172a; border:1px solid var(--border); border-radius:8px; padding:8px 4px;">
            <div class="sub">Planned Saddle Time</div>
            <div style="font-size:15px; font-weight:800; color:var(--accent);">${fmtDur(plannedMins * 60)}</div>
          </div>
        `;
      }

      listEl.innerHTML = items.map(d => {
        const hasScheduled = d.scheduledEvents.length > 0;
        const hasCompleted = d.completedToday.length > 0;

        const hasRestNote = d.scheduledEvents.some(ev =>
          ev.category === "NOTE" && /rest|recovery\s*day|off/i.test(`${ev.name || ""} ${ev.description || ""}`)
        );
        let badgeHtml = `<span style="background:rgba(56,189,248,0.14); color:var(--accent); border:1px solid rgba(56,189,248,0.4); border-radius:999px; padding:2px 8px; font-size:10.5px; font-weight:700;">Open Slot</span>`;
        const hasNewerCoachOverride = Boolean(
          hasScheduled &&
          d.recommendation?.isCoachOverride &&
          d.recommendation?.updatedAt &&
          !d.scheduledEvents.some(ev => String(ev.name || "").trim().toLowerCase() === String(d.recommendation?.name || "").trim().toLowerCase())
        );
        if (hasRestNote) {
          badgeHtml = `<span style="background:rgba(148,163,184,0.18); color:var(--muted); border:1px solid var(--border); border-radius:999px; padding:2px 8px; font-size:10.5px; font-weight:700;">Rest Day · ICU Note</span>`;
        } else if (hasNewerCoachOverride) {
          badgeHtml = `<span style="background:rgba(245,158,11,0.18); color:var(--amber); border:1px solid rgba(245,158,11,0.5); border-radius:999px; padding:2px 8px; font-size:10.5px; font-weight:800;">ICU Out of Sync</span>`;
        } else if (hasScheduled) {
          badgeHtml = `<span style="background:rgba(34,197,94,0.16); color:var(--green); border:1px solid rgba(34,197,94,0.45); border-radius:999px; padding:2px 8px; font-size:10.5px; font-weight:700;">✓ Scheduled in ICU</span>`;
        } else if (hasCompleted) {
          badgeHtml = `<span style="background:rgba(167,139,250,0.16); color:var(--purple); border:1px solid rgba(167,139,250,0.45); border-radius:999px; padding:2px 8px; font-size:10.5px; font-weight:700;">✓ Completed</span>`;
        } else if (d.recommendation?.isSkipped) {
          badgeHtml = `<span style="background:rgba(245,158,11,0.16); color:var(--amber); border:1px solid rgba(245,158,11,0.45); border-radius:999px; padding:2px 8px; font-size:10.5px; font-weight:700;">Skipped</span>`;
        } else if (d.recommendation?.isCoachOverride) {
          badgeHtml = `<span style="background:rgba(56,189,248,0.22); color:var(--accent); border:1px solid rgba(56,189,248,0.55); border-radius:999px; padding:2px 8px; font-size:10.5px; font-weight:800;">★ Coach Ana</span>`;
        } else if (d.recommendation?.isRest) {
          badgeHtml = `<span style="background:rgba(148,163,184,0.14); color:var(--muted); border:1px solid var(--border); border-radius:999px; padding:2px 8px; font-size:10.5px; font-weight:700;">Rest</span>`;
        }

        const scheduledHtml = d.scheduledEvents.map((ev, evIdx) => {
          const evId = ev.id != null ? String(ev.id) : "";
          const descPreview = String(ev.description || "").trim();
          const loadStr = ev.icu_training_load ? `${Math.round(ev.icu_training_load)} TSS` : "";
          const durStr = ev.moving_time ? fmtDur(ev.moving_time) : "";
          const isCoachPlanned = Boolean(
            d.recommendation?.isCoachOverride ||
            (d.recommendation?.name && ev.name && ev.name.trim().toLowerCase() === d.recommendation.name.trim().toLowerCase())
          );
          return `
            <div onclick="openWorkoutDetail('scheduled', '${escapeHtml(evId)}', '${escapeHtml(d.dateStr)}', ${evIdx})" style="cursor:pointer; background:#0f172a; border:1px solid rgba(34,197,94,0.45); border-radius:9px; padding:9px 10px; margin-top:7px;">
              <div style="width:100%;">
                ${isCoachPlanned ? `<div style="font-size:11.5px; font-weight:700; color:var(--accent); text-transform:uppercase; letter-spacing:0.04em;">★ Coach Ana · Synced</div>` : ""}
                <div style="font-size:17.5px; font-weight:800; color:var(--text); margin-top:4px; line-height:1.32;">${escapeHtml(ev.name || ev.category || "Workout")} <span style="font-size:14px; color:var(--accent); font-weight:700;">›</span></div>
                <div class="sub" style="margin-top:4px; font-size:13.5px; line-height:1.45; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">
                  ${escapeHtml(ev.category || "WORKOUT")} • ${escapeHtml(ev.type || "Ride")}${durStr ? " • " + durStr : ""}${loadStr ? " • " + loadStr : ""}
                </div>
              </div>
              ${descPreview ? `<div style="margin:10px 0 0; padding:9px 11px; background:#111827; border:1px solid var(--border); border-radius:8px; font-size:13px; color:#e2e8f0; line-height:1.55;">${formatWorkoutDescriptionReadable(descPreview, ftp)}</div>` : ""}
              ${evId ? `
                <div style="display:flex; flex-wrap:wrap; gap:8px; margin-top:11px; padding-top:10px; border-top:1px solid rgba(148,163,184,0.18);" onclick="event.stopPropagation();">
                  <button type="button" class="secondary" style="padding:9px 15px; font-size:13.5px; font-weight:600;" onclick="editScheduledEventInBuilder('${escapeHtml(evId)}', '${escapeHtml(d.dateStr)}')">Edit</button>
                  <button type="button" class="secondary" style="padding:9px 15px; font-size:13.5px; font-weight:600; color:var(--amber); border-color:rgba(245,158,11,0.4);" onclick="skipScheduledIcuEvent('${escapeHtml(evId)}', '${escapeHtml(d.dateStr)}', '${escapeHtml(ev.name || "Workout")}')">Skip</button>
                  <button type="button" class="secondary" style="padding:9px 15px; font-size:13.5px; font-weight:600; color:var(--red); border-color:rgba(239,68,68,0.4);" onclick="deleteIcuCalendarEvent('${escapeHtml(evId)}', '${escapeHtml(ev.name || "Workout")}')">Remove</button>
                </div>
              ` : ""}
            </div>
          `;
        }).join("");

        const completedHtml = d.completedToday.map(r => `
          <div style="background:#0f172a; border:1px solid rgba(167,139,250,0.4); border-radius:9px; padding:8px 10px; margin-top:7px;">
            <div style="font-size:13px; font-weight:700; color:var(--text);">✓ ${escapeHtml(r.name || "Completed Ride")}</div>
            <div class="sub">${fmtDur(r.moving_time)} • ${((r.distance || 0) / 1000).toFixed(1)} km • ${Math.round(r.icu_training_load || 0)} TSS</div>
          </div>
        `).join("");

        const rec = d.recommendation;
        const recHtml = (!hasScheduled && !hasCompleted && rec) ? `
          <div onclick="openWorkoutDetail('recommended', '', '${escapeHtml(d.dateStr)}', 0)" style="cursor:pointer; background:#0f172a; border:1px dashed var(--border); border-radius:9px; padding:9px 10px; margin-top:7px;">
            <div style="width:100%;">
              <div style="font-size:11.5px; font-weight:700; color:var(--accent); text-transform:uppercase; letter-spacing:0.04em;">${escapeHtml(rec.source)}</div>
              <div style="font-size:17.5px; font-weight:800; color:var(--text); margin-top:4px; line-height:1.32;">${escapeHtml(rec.name)} <span style="font-size:14px; color:var(--accent); font-weight:700;">›</span></div>
              <div class="sub" style="margin-top:4px; font-size:13.5px; line-height:1.45;">
                ${rec.isRest ? "Rest day (0 TSS)" : `${rec.durationMins}m • ~${rec.tss} TSS`} • ${escapeHtml(rec.rationale)}
              </div>
            </div>
            ${rec.description ? `<div style="margin:10px 0 0; padding:9px 11px; background:#111827; border:1px solid var(--border); border-radius:8px; font-size:13px; color:#e2e8f0; line-height:1.55;">${formatWorkoutDescriptionReadable(rec.description, ftp)}</div>` : ""}
            <div style="display:flex; flex-wrap:wrap; gap:8px; margin-top:11px; padding-top:10px; border-top:1px solid rgba(148,163,184,0.18);" onclick="event.stopPropagation();">
              ${rec.isSkipped
                ? `<button type="button" class="secondary" style="padding:9px 15px; font-size:13.5px; font-weight:700; color:var(--green); border-color:rgba(34,197,94,0.45);" onclick="toggleSkipPlanDay('${escapeHtml(d.dateStr)}', false)">Restore</button>`
                : `
                  ${!rec.isRest ? `<button type="button" style="padding:9px 15px; font-size:13.5px; font-weight:700;" onclick="pushRecommendedDayToIcu('${escapeHtml(d.dateStr)}')">Push to ICU</button>` : ""}
                  <button type="button" class="secondary" style="padding:9px 15px; font-size:13.5px; font-weight:600; color:var(--accent); border-color:rgba(56,189,248,0.4);" onclick="markRestDayOnIcu('${escapeHtml(d.dateStr)}')">Mark Rest Day</button>
                  <button type="button" class="secondary" style="padding:9px 15px; font-size:13.5px; font-weight:600;" onclick="editRecommendedDayInBuilder('${escapeHtml(d.dateStr)}')">Edit</button>
                  <button type="button" class="secondary" style="padding:9px 15px; font-size:13.5px; font-weight:600; color:var(--amber); border-color:rgba(245,158,11,0.4);" onclick="toggleSkipPlanDay('${escapeHtml(d.dateStr)}', true)">Skip</button>
                `}
            </div>
          </div>
        ` : "";

        return `
          <div class="card" style="padding:14px 15px; margin-bottom:12px; ${d.offset === 0 ? "border-color:var(--accent);" : ""}">
            <div style="display:flex; justify-content:space-between; align-items:center; gap:8px;">
              <div>
                <span style="font-size:14px; font-weight:800; color:${d.offset === 0 ? "var(--accent)" : "var(--text)"};">${escapeHtml(d.dayLabel)}</span>
                <span class="sub" style="margin-left:6px;">${escapeHtml(d.dateStr)}</span>
              </div>
              <div style="display:flex; align-items:center; gap:6px;">
                ${badgeHtml}
                <button type="button" class="secondary" style="padding:3px 8px; font-size:12.5px;" onclick="openWorkoutBuilderForDate('${escapeHtml(d.dateStr)}')">+ Add</button>
              </div>
            </div>
            ${scheduledHtml}
            ${completedHtml}
            ${recHtml}
          </div>
        `;
      }).join("");
    }

    function openWorkoutBuilderForDate(dateStr) {
      setWorkoutEditMode(null);
      goToPage(2);
      switchCoachTab("workout");
      const dateInput = document.getElementById("workoutDate");
      if (dateInput && dateStr) dateInput.value = dateStr;
      renderWorkoutBuilderState();
    }

    function editScheduledEventInBuilder(eventId, dateStr) {
      const ev = (cachedAllUpcomingEvents || []).find(e => String(e.id) === String(eventId));
      const dStr = (ev?.start_date_local || dateStr || isoDate(1)).slice(0, 10);
      goToPage(2);
      switchCoachTab("workout");
      const dateInput = document.getElementById("workoutDate");
      if (dateInput && dStr) dateInput.value = dStr;
      renderWorkoutBuilderState();

      setWorkoutEditMode(eventId, `Editing ICU Workout • ${dStr}`);
      const editor = document.getElementById("workoutEditor");
      const nameEl = document.getElementById("workoutName");
      const typeEl = document.getElementById("workoutType");
      const stepsEl = document.getElementById("workoutSteps");
      const goalEl = document.getElementById("workoutGoal");
      if (editor) editor.style.display = "block";
      if (ev) {
        if (nameEl) nameEl.value = ev.name || "Scheduled Workout";
        if (typeEl) typeEl.value = ev.type || "Ride";
        if (goalEl) goalEl.value = ev.name || "";
        if (stepsEl) stepsEl.value = String(ev.description || "").trim() || "Warmup\n- 15m 55%\n\nMain Set\n- 30m 68%\n\nCooldown\n- 10m 50%";
      }
    }

    function editRecommendedDayInBuilder(dateStr) {
      const item = get7DayPlanItems().find(d => d.dateStr === dateStr);
      const rec = item?.recommendation;
      openWorkoutBuilderForDate(dateStr);
      const editor = document.getElementById("workoutEditor");
      const nameEl = document.getElementById("workoutName");
      const typeEl = document.getElementById("workoutType");
      const stepsEl = document.getElementById("workoutSteps");
      const goalEl = document.getElementById("workoutGoal");
      if (editor) editor.style.display = "block";
      if (rec) {
        if (nameEl) nameEl.value = rec.name;
        if (typeEl) typeEl.value = rec.type || "Ride";
        if (goalEl) goalEl.value = rec.name;
        if (stepsEl) stepsEl.value = rec.description || "Warmup\n- 15m 55%\n\nMain Set\n- 30m 68%\n\nCooldown\n- 10m 50%";
      }
    }

    function toggleSkipPlanDay(dateStr, shouldSkip) {
      if (!dateStr) return;
      if (!skippedPlanDates || typeof skippedPlanDates !== "object") skippedPlanDates = {};
      if (shouldSkip) {
        skippedPlanDates[dateStr] = true;
      } else {
        delete skippedPlanDates[dateStr];
      }
      localStorage.setItem("icu_skipped_plan_dates_v1", JSON.stringify(skippedPlanDates));
      if (dateStr === isoDate(0)) {
        restOverrideToday = Boolean(shouldSkip);
        localStorage.setItem("icu_rest_override_date", isoDate(0));
        localStorage.setItem("icu_rest_override_val", restOverrideToday ? "1" : "0");
        renderFeedbackWidget();
        if (typeof renderScienceAiBar === "function") renderScienceAiBar();
        generateDailyBrief(true);
      }
      render7DayCalendar();
      if (typeof setStatus === "function") {
        setStatus(shouldSkip ? `Skipped ${dateStr} — 7-day load updated` : `Restored ${dateStr}`);
      }
    }

    async function pushRecommendedDayToIcu(dateStr, silent = false) {
      const item = get7DayPlanItems().find(d => d.dateStr === dateStr);
      const rec = item?.recommendation;
      if (!rec || rec.isRest) return false;

      if (!silent) setStatus(`Pushing ${rec.name} (${dateStr}) to ICU...`);
      try {
        await icuFetch("/events", {
          method: "POST",
          body: JSON.stringify({
            category: "WORKOUT",
            start_date_local: `${dateStr}T09:00:00`,
            name: rec.name,
            type: rec.type || "Ride",
            description: sanitizeIcuWorkoutForKaroo(rec.description || "Warmup\n- 15m 55%\n\nMain Set\n- 30m 68%\n\nCooldown\n- 10m 50%", getEffectiveFtp())
          })
        });
        if (!silent) {
          setStatus(`Pushed "${rec.name}" to ${dateStr}`);
          await syncAll(false);
        }
        return true;
      } catch (err) {
        if (!silent) showError(`Push failed: ${err.message}`);
        return false;
      }
    }

    async function markRestDayOnIcu(dateStr) {
      if (!dateStr) return;
      setStatus(`Adding Rest Day note on ${dateStr}...`);
      try {
        await icuFetch("/events", {
          method: "POST",
          body: JSON.stringify({
            category: "NOTE",
            start_date_local: `${dateStr}T00:00:00`,
            name: "Rest Day",
            description: "Scheduled rest day via Coach Ana (0 planned load)."
          })
        });
        if (dateStr === isoDate(0)) {
          restOverrideToday = true;
          localStorage.setItem("icu_rest_override_date", isoDate(0));
          localStorage.setItem("icu_rest_override_val", "1");
          renderFeedbackWidget();
        if (typeof renderScienceAiBar === "function") renderScienceAiBar();
        }
        await syncAll(false);
        setStatus(`Added Rest Day note on ${dateStr}`);
      } catch (err) {
        showError(`Could not add Rest Day note: ${err.message}`);
      }
    }

    
    function findIcuWorkoutForDate(dateStr) {
      return (cachedAllUpcomingEvents || []).find(ev =>
        ev &&
        ev.id != null &&
        ev.category === "WORKOUT" &&
        String(ev.start_date_local || "").slice(0, 10) === dateStr
      ) || null;
    }

    async function syncCoachDayToIcu(dateStr, { replaceExisting = true, silent = false } = {}) {
      const item = get7DayPlanItems().find(d => d.dateStr === dateStr);
      const rec = item?.recommendation;
      if (!rec || rec.isSkipped) return { action: "skipped" };

      const existing = findIcuWorkoutForDate(dateStr);
      const ftp = Number(getEffectiveFtp()) || DEFAULT_FTP;

      if (rec.isRest) {
        if (existing && replaceExisting) {
          await icuFetch(`/events/${encodeURIComponent(String(existing.id))}`, { method: "DELETE" });
          if (!silent) setStatus(`Cleared ICU workout on ${dateStr} (Rest Day)`);
          return { action: "deleted" };
        }
        return { action: "noop" };
      }

      const payload = {
        category: "WORKOUT",
        start_date_local: `${dateStr}T09:00:00`,
        name: rec.name,
        type: rec.type || "Ride",
        description: sanitizeIcuWorkoutForKaroo(
          rec.description || "Warmup\n- 15m 55%\n\nMain Set\n- 30m 68%\n\nCooldown\n- 10m 50%",
          ftp
        )
      };

      if (existing && replaceExisting) {
        await icuFetch(`/events/${encodeURIComponent(String(existing.id))}`, {
          method: "PUT",
          body: JSON.stringify(payload)
        });
        if (!silent) setStatus(`Updated ICU "${rec.name}" on ${dateStr}`);
        return { action: "updated" };
      }

      if (!existing) {
        await icuFetch("/events", {
          method: "POST",
          body: JSON.stringify(payload)
        });
        if (!silent) setStatus(`Pushed "${rec.name}" to ${dateStr}`);
        return { action: "created" };
      }

      return { action: "kept" };
    }

    async function syncCoach7DayPlanToIcu(replaceExisting = true) {
      const btn = document.getElementById("pushWeekIcuBtn");
      const days = get7DayPlanItems().filter(d => d.completedToday.length === 0 && !d.recommendation?.isSkipped);
      if (!days.length) {
        setStatus("Nothing to sync to Intervals.icu");
        return;
      }

      if (btn) btn.disabled = true;
      showError("");
      setStatus(`Syncing ${days.length} days to Intervals.icu...`);

      const counts = { created: 0, updated: 0, deleted: 0, failed: 0 };
      for (const d of days) {
        try {
          const res = await syncCoachDayToIcu(d.dateStr, { replaceExisting, silent: true });
          if (counts[res.action] != null) counts[res.action]++;
        } catch {
          counts.failed++;
        }
      }

      if (btn) btn.disabled = false;
      setStatus(
        `ICU Sync: +${counts.created} new, ${counts.updated} updated, -${counts.deleted} cleared` +
        (counts.failed ? `, ${counts.failed} failed` : "")
      );
      await syncAll(false);
    }

    async function pushWeekToIcu() {
      const btn = document.getElementById("pushWeekIcuBtn");
      const items = get7DayPlanItems().filter(d =>
        d.scheduledEvents.length === 0 &&
        d.completedToday.length === 0 &&
        d.recommendation &&
        !d.recommendation.isRest
      );

      if (!items.length) {
        setStatus("All active days already scheduled in ICU");
        return;
      }

      if (btn) btn.disabled = true;
      setStatus(`Pushing ${items.length} workouts to Intervals.icu...`);
      showError("");

      let pushed = 0;
      for (const day of items) {
        const ok = await pushRecommendedDayToIcu(day.dateStr, true);
        if (ok) pushed++;
      }

      if (btn) btn.disabled = false;
      setStatus(`Pushed ${pushed}/${items.length} workouts to ICU`);
      await syncAll(false);
    }

    async function deleteIcuCalendarEvent(eventId, eventName) {
      if (!eventId) return;
      if (!confirm(`Remove "${eventName}" from your Intervals.icu calendar?`)) return;
      setStatus(`Removing ${eventName}...`);
      try {
        await icuFetch(`/events/${encodeURIComponent(eventId)}`, { method: "DELETE" });
        setStatus(`Removed "${eventName}"`);
        await syncAll(false);
      } catch (err) {
        showError(`Could not delete workout: ${err.message}`);
      }
    }

    async function skipScheduledIcuEvent(eventId, dateStr, eventName) {
      if (!eventId) return;
      setStatus(`Skipping "${eventName}" on ${dateStr}...`);
      try {
        await icuFetch(`/events/${encodeURIComponent(eventId)}`, { method: "DELETE" });
        if (!skippedPlanDates || typeof skippedPlanDates !== "object") skippedPlanDates = {};
        skippedPlanDates[dateStr] = true;
        localStorage.setItem("icu_skipped_plan_dates_v1", JSON.stringify(skippedPlanDates));
        if (dateStr === isoDate(0)) {
          restOverrideToday = true;
          localStorage.setItem("icu_rest_override_date", isoDate(0));
          localStorage.setItem("icu_rest_override_val", "1");
        }
        await syncAll(false);
        setStatus(`Skipped "${eventName}" (${dateStr}) — 7-day load updated`);
      } catch (err) {
        showError(`Could not skip workout: ${err.message}`);
      }
    }

    // ============================================================
    // INTERVALS.ICU WORKOUT LIBRARY (FOLDERS & WORKOUTS)
    // ============================================================
    async function loadIcuWorkoutLibrary(manual = false) {
      const statusEl = document.getElementById("icuLibraryStatus");
      const listEl = document.getElementById("icuLibraryList");
      const { icuKey } = getCreds();
      if (!icuKey) {
        if (statusEl) statusEl.textContent = "Add your Intervals.icu API key in Settings to view your library.";
        return;
      }
      if (manual && statusEl) statusEl.textContent = "Loading Intervals.icu workout library...";

      try {
        const [workoutsRes, foldersRes] = await Promise.all([
          icuFetch("/workouts").catch(() => []),
          icuFetch("/folders").catch(() => [])
        ]);

        const folderMap = {};
        if (Array.isArray(foldersRes)) {
          foldersRes.forEach(f => {
            if (f && f.id != null) folderMap[String(f.id)] = f.name || "Folder";
          });
        }

        const ridesOnly = (Array.isArray(workoutsRes) ? workoutsRes : [])
          .filter(w => !w.type || /Ride|VirtualRide|GravelRide|MountainBikeRide/i.test(w.type))
          .map(w => ({
            id: w.id,
            name: w.name || "Library Workout",
            type: w.type || "Ride",
            description: w.description || "",
            moving_time: w.moving_time || 0,
            icu_training_load: w.icu_training_load || 0,
            folderName: w.folder_id != null ? (folderMap[String(w.folder_id)] || "Library") : "General"
          }));

        cachedWorkoutLibrary = ridesOnly;
        localStorage.setItem("icu_cache_workout_library", JSON.stringify(ridesOnly));
        renderIcuWorkoutLibrary();
      } catch (err) {
        if (statusEl) statusEl.textContent = `Could not load library: ${err.message}`;
        if (listEl) listEl.innerHTML = "";
      }
    }

    function renderIcuWorkoutLibrary() {
      const statusEl = document.getElementById("icuLibraryStatus");
      const listEl = document.getElementById("icuLibraryList");
      if (!listEl) return;

      if (!cachedWorkoutLibrary.length) {
        if (statusEl) statusEl.textContent = "No saved cycling workouts found in your Intervals.icu library.";
        listEl.innerHTML = "";
        return;
      }

      if (statusEl) {
        statusEl.textContent = `${cachedWorkoutLibrary.length} saved workout${cachedWorkoutLibrary.length === 1 ? "" : "s"} in your Intervals.icu library`;
      }

      const targetDateOptions = Array.from({ length: 7 }, (_, i) => {
        const dStr = isoDate(i);
        const lbl = i === 0 ? `Today (${dStr.slice(5)})` : i === 1 ? `Tomorrow (${dStr.slice(5)})` : dStr;
        return `<option value="${dStr}" ${i === 1 ? "selected" : ""}>${lbl}</option>`;
      }).join("");

      listEl.innerHTML = cachedWorkoutLibrary.slice(0, 20).map((w, idx) => {
        const durStr = w.moving_time ? fmtDur(w.moving_time) : "";
        const loadStr = w.icu_training_load ? `${Math.round(w.icu_training_load)} TSS` : "";
        return `
          <div onclick="openWorkoutDetail('library', '${escapeHtml(String(w.id ?? idx))}', '', ${idx})" style="cursor:pointer; background:#0f172a; border:1px solid var(--border); border-radius:9px; padding:9px 10px; margin-bottom:7px;">
            <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:8px;">
              <div style="min-width:0; flex:1;">
                <div style="font-size:10.5px; color:var(--purple); font-weight:700;">${escapeHtml(w.folderName || "Library")}</div>
                <div style="font-size:13px; font-weight:800; color:var(--text);">${escapeHtml(w.name)} <span style="font-size:12.5px; color:var(--accent); font-weight:700;">›</span></div>
                <div class="sub">${escapeHtml(w.type)}${durStr ? " • " + durStr : ""}${loadStr ? " • " + loadStr : ""}</div>
              </div>
              <div style="display:flex; align-items:center; gap:5px; flex-shrink:0;" onclick="event.stopPropagation();">
                <select id="libDateSel_${idx}" style="padding:4px 6px; font-size:12.5px; width:auto;">
                  ${targetDateOptions}
                </select>
                <button type="button" style="padding:5px 9px; font-size:12.5px;" onclick="scheduleLibraryWorkout(${idx})">Schedule</button>
              </div>
            </div>
          </div>
        `;
      }).join("");
    }

    async function scheduleLibraryWorkout(idx) {
      const w = cachedWorkoutLibrary[idx];
      if (!w) return;
      const sel = document.getElementById(`libDateSel_${idx}`);
      const dateStr = sel?.value || isoDate(1);

      setStatus(`Scheduling "${w.name}" on ${dateStr}...`);
      try {
        await icuFetch("/events", {
          method: "POST",
          body: JSON.stringify({
            category: "WORKOUT",
            start_date_local: `${dateStr}T09:00:00`,
            name: w.name,
            type: w.type || "Ride",
            description: w.description || ""
          })
        });
        setStatus(`Scheduled "${w.name}" on ${dateStr}`);
        await syncAll(false);
      } catch (err) {
        showError(`Schedule failed: ${err.message}`);
      }
    }

    // ============================================================
    // WORKOUT DETAIL POPUP & STRUCTURED STEP PARSER
    // ============================================================
    function parseWorkoutStepDurationSecs(tok) {
      const m = String(tok || "").trim().match(/^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/i);
      if (!m || (!m[1] && !m[2] && !m[3])) return 0;
      return (Number(m[1] || 0) * 3600) + (Number(m[2] || 0) * 60) + Number(m[3] || 0);
    }

    function getZoneForPct(pct) {
      if (pct <= 55) return { key: "Z1", name: "Recovery", color: "#94a3b8" };
      if (pct <= 75) return { key: "Z2", name: "Endurance", color: "#38bdf8" };
      if (pct <= 90) return { key: "Z3", name: "Tempo", color: "#22c55e" };
      if (pct <= 105) return { key: "Z4", name: "Threshold", color: "#f59e0b" };
      if (pct <= 120) return { key: "Z5", name: "VO2 Max", color: "#ef4444" };
      return { key: "Z6", name: "Anaerobic", color: "#a78bfa" };
    }

    function parseIcuWorkoutText(rawText, ftp) {
      const safeFtp = Math.max(100, Number(ftp) || DEFAULT_FTP);
      const lines = String(rawText || "").split(/\r?\n/);
      const sections = [];
      let curSection = { title: "Session Structure", repeats: 1, steps: [] };
      let totalSecs = 0;
      let weightedNormSum = 0;

      const pushSectionIfNotEmpty = () => {
        if (curSection.steps.length > 0) {
          sections.push(curSection);
        }
      };

      for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line) continue;

        if (!line.startsWith("-") && !line.startsWith("*")) {
          pushSectionIfNotEmpty();
          const repMatch = line.match(/(\d+)\s*x\b/i);
          curSection = {
            title: line,
            repeats: repMatch ? Math.max(1, Number(repMatch[1])) : 1,
            steps: []
          };
          continue;
        }

        const body = line.replace(/^[-*]\s*/, "").trim();
        const durMatch = body.match(/\b((?:\d+h)?(?:\d+m)?(?:\d+s)?)\b/i);
        const durToken = durMatch && durMatch[1] ? durMatch[1] : "";
        const stepSecs = parseWorkoutStepDurationSecs(durToken);

        const rampPctMatch = body.match(/(\d+)%\s*-\s*(\d+)%/);
        const singlePctMatch = !rampPctMatch ? body.match(/(\d+)%/) : null;
        const wattMatch = body.match(/(\d+)(?:w|-(\d+)w)\b/i);

        let pctLow = null;
        let pctHigh = null;
        let wattsText = "";
        let pctText = "";

        if (rampPctMatch) {
          pctLow = Number(rampPctMatch[1]);
          pctHigh = Number(rampPctMatch[2]);
          const w1 = Math.round((pctLow / 100) * safeFtp);
          const w2 = Math.round((pctHigh / 100) * safeFtp);
          pctText = `${pctLow}%–${pctHigh}% FTP`;
          wattsText = `${w1}–${w2} W`;
        } else if (singlePctMatch) {
          pctLow = Number(singlePctMatch[1]);
          pctHigh = pctLow;
          const w = Math.round((pctLow / 100) * safeFtp);
          pctText = `${pctLow}% FTP`;
          wattsText = `${w} W`;
        } else if (wattMatch) {
          const w1 = Number(wattMatch[1]);
          const w2 = wattMatch[2] ? Number(wattMatch[2]) : w1;
          pctLow = Math.round((w1 / safeFtp) * 100);
          pctHigh = Math.round((w2 / safeFtp) * 100);
          pctText = w1 === w2 ? `${pctLow}% FTP` : `${pctLow}%–${pctHigh}% FTP`;
          wattsText = w1 === w2 ? `${w1} W` : `${w1}–${w2} W`;
        }

        const avgPct = pctLow != null ? (pctLow + pctHigh) / 2 : 65;
        const zone = getZoneForPct(avgPct);
        const cadMatch = body.match(/(\d+(?:-\d+)?\s*rpm)/i);

        curSection.steps.push({
          raw: body,
          durToken: durToken || "Step",
          stepSecs,
          pctText,
          wattsText,
          zone,
          avgPct,
          cadence: cadMatch ? cadMatch[1] : ""
        });
      }
      pushSectionIfNotEmpty();

      sections.forEach(sec => {
        const reps = sec.repeats || 1;
        sec.steps.forEach(st => {
          const s = (st.stepSecs || 0) * reps;
          totalSecs += s;
          const intensity = (st.avgPct || 65) / 100;
          weightedNormSum += s * Math.pow(intensity, 4);
        });
      });

      const normIf = totalSecs > 0 ? Math.pow(weightedNormSum / totalSecs, 0.25) : 0;
      const estTss = totalSecs > 0 ? Math.round((totalSecs / 3600) * normIf * normIf * 100) : 0;

      return { sections, totalSecs, normIf, estTss };
    }

    function openWorkoutDetail(kind, idOrKey, dateStr, idx) {
      const modal = document.getElementById("workoutDetailModal");
      const subEl = document.getElementById("workoutDetailSubtitle");
      const titleEl = document.getElementById("workoutDetailTitle");
      const metaEl = document.getElementById("workoutDetailMeta");
      const bodyEl = document.getElementById("workoutDetailBody");
      if (!modal || !titleEl || !bodyEl) return;

      const ftp = Number(getEffectiveFtp()) || DEFAULT_FTP;
      let item = null;
      let badgeLabel = "Workout Details";
      let actionHtml = "";

      if (kind === "scheduled") {
        const dayEvents = dateStr
          ? (cachedAllUpcomingEvents || []).filter(e => String(e.start_date_local || "").startsWith(dateStr))
          : (cachedUpcoming || []);
        item = dayEvents.find(e => idOrKey && String(e.id) === String(idOrKey)) || dayEvents[idx] || (cachedUpcoming || [])[idx];
        if (!item) return;
        const dStr = (item.start_date_local || dateStr || "").slice(0, 10);
        badgeLabel = `Scheduled in Intervals.icu • ${dStr}`;
        actionHtml = `
          <div style="display:flex; gap:8px; flex-wrap:wrap; margin-top:4px;">
            ${item.id ? `<button type="button" onclick="closeWorkoutDetail(); editScheduledEventInBuilder('${escapeHtml(String(item.id))}', '${escapeHtml(dStr)}')">Edit in Builder</button>` : ""}
            <button type="button" class="secondary" onclick="closeWorkoutDetail(); openWorkoutBuilderForDate('${escapeHtml(dStr)}')">New Session on ${escapeHtml(dStr.slice(5))}</button>
            ${item.id ? `<button type="button" class="secondary" style="color:var(--red); border-color:rgba(239,68,68,0.45);" onclick="closeWorkoutDetail(); deleteIcuCalendarEvent('${escapeHtml(String(item.id))}', '${escapeHtml(item.name || "Workout")}')">Remove from ICU</button>` : ""}
          </div>
        `;
      } else if (kind === "recommended") {
        const planDay = get7DayPlanItems().find(d => d.dateStr === dateStr);
        const rec = planDay?.recommendation;
        if (!rec) return;
        item = {
          name: rec.name,
          type: rec.type || "Ride",
          moving_time: (rec.durationMins || 0) * 60,
          icu_training_load: rec.tss || 0,
          description: rec.description || "",
          rationale: rec.rationale || ""
        };
        badgeLabel = `${rec.source} • ${dateStr}`;
        actionHtml = `
          <div style="display:flex; gap:8px; flex-wrap:wrap; margin-top:4px;">
            ${!rec.isRest ? `<button type="button" onclick="closeWorkoutDetail(); pushRecommendedDayToIcu('${escapeHtml(dateStr)}')">Push to Intervals.icu</button>` : ""}
            <button type="button" class="secondary" onclick="closeWorkoutDetail(); editRecommendedDayInBuilder('${escapeHtml(dateStr)}')">Edit in Builder</button>
          </div>
        `;
      } else if (kind === "library") {
        item = (cachedWorkoutLibrary || []).find(w => idOrKey && String(w.id) === String(idOrKey)) || (cachedWorkoutLibrary || [])[idx];
        if (!item) return;
        badgeLabel = `Intervals.icu Library • ${item.folderName || "Saved"}`;
        actionHtml = `
          <div style="display:flex; gap:8px; flex-wrap:wrap; margin-top:4px;">
            <button type="button" onclick="closeWorkoutDetail(); scheduleLibraryWorkout(${idx})">Schedule to Calendar</button>
          </div>
        `;
      }

      if (!item) return;

      const parsed = parseIcuWorkoutText(item.description || "", ftp);
      const durSecs = item.moving_time || parsed.totalSecs || 0;
      const tssVal = item.icu_training_load ? Math.round(item.icu_training_load) : parsed.estTss;
      const ifStr = parsed.normIf > 0 ? ` • IF ${parsed.normIf.toFixed(2)}` : "";

      if (subEl) subEl.textContent = badgeLabel;
      titleEl.textContent = item.name || "Workout";
      if (metaEl) {
        metaEl.textContent = `${item.type || "Ride"}${durSecs ? " • " + fmtDur(durSecs) : ""}${tssVal ? " • ~" + tssVal + " TSS" : ""}${ifStr} • FTP ${ftp}W`;
      }

      const profileHtml = renderWorkoutProfileSvg(parsed, ftp);
      const rationaleHtml = item.rationale
        ? `<div style="background:#0f172a; border:1px solid var(--border); border-radius:9px; padding:9px 11px; color:#cbd5e1; font-size:12.5px;"><strong style="color:var(--accent);">Coach Note:</strong> ${escapeHtml(item.rationale)}</div>`
        : "";

      let stepsHtml = "";
      if (parsed.sections.length > 0) {
        stepsHtml = parsed.sections.map(sec => {
          const repBadge = sec.repeats > 1
            ? `<span style="background:rgba(245,158,11,0.18); color:var(--amber); border:1px solid rgba(245,158,11,0.45); border-radius:999px; padding:1px 8px; font-size:12.5px; font-weight:800;">Repeat ${sec.repeats}×</span>`
            : "";
          const rows = sec.steps.map(st => `
            <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; padding:7px 9px; background:#111827; border-left:3px solid ${st.zone.color}; border-radius:6px; margin-top:5px;">
              <div style="min-width:0; flex:1;">
                <div style="font-weight:700; color:var(--text); font-size:13px;">
                  ${escapeHtml(st.durToken)}
                  <span style="color:${st.zone.color}; font-size:12.5px; font-weight:800; margin-left:6px;">${escapeHtml(st.zone.key)} ${escapeHtml(st.zone.name)}</span>
                  ${st.cadence ? `<span class="sub" style="margin-left:6px;">• ${escapeHtml(st.cadence)}</span>` : ""}
                </div>
                <div class="sub" style="font-size:11.5px; margin-top:1px;">${escapeHtml(st.raw)}</div>
              </div>
              <div style="text-align:right; flex-shrink:0;">
                <div style="font-weight:800; font-size:13px; color:var(--text);">${escapeHtml(st.wattsText || "--")}</div>
                <div class="sub" style="font-size:12.5px;">${escapeHtml(st.pctText || "")}</div>
              </div>
            </div>
          `).join("");

          return `
            <div style="background:#0f172a; border:1px solid var(--border); border-radius:10px; padding:9px 10px;">
              <div style="display:flex; justify-content:space-between; align-items:center; gap:8px;">
                <div style="font-size:12.5px; font-weight:800; color:var(--accent); text-transform:uppercase; letter-spacing:0.03em;">${escapeHtml(sec.title)}</div>
                ${repBadge}
              </div>
              ${rows}
            </div>
          `;
        }).join("");
      } else if (item.description) {
        stepsHtml = `<pre style="margin:0; padding:10px; background:#0f172a; border:1px solid var(--border); border-radius:9px; font-size:12px; color:#cbd5e1; white-space:pre-wrap; font-family:inherit;">${escapeHtml(item.description)}</pre>`;
      } else {
        stepsHtml = `<div class="sub" style="padding:8px 0;">No structured interval steps attached to this item.</div>`;
      }

      bodyEl.innerHTML = `${profileHtml}${rationaleHtml}${stepsHtml}${actionHtml}`;
      modal.style.display = "flex";
    }

    function closeWorkoutDetail() {
      const modal = document.getElementById("workoutDetailModal");
      if (modal) modal.style.display = "none";
    }

    // ============================================================
    // EASY READ MODE (Aa+) & KEY METRICS GUIDE MODAL
    // ============================================================
    function toggleEasyReadMode(forceState) {
      const isCurrentlyOn = document.body.classList.contains("easy-read");
      const nextState = typeof forceState === "boolean" ? forceState : !isCurrentlyOn;
      document.body.classList.toggle("easy-read", nextState);
      localStorage.setItem("coach_ana_easy_read", nextState ? "1" : "0");
      const btn = document.getElementById("easyReadToggleBtn");
      if (btn) btn.classList.toggle("active", nextState);
    }

    const METRIC_GLOSSARY_ITEMS = [
      { abbr: "CTL · Fitness", color: "#38bdf8", desc: "Chronic Training Load (42-day exponentially weighted average of daily TSS). Higher CTL means stronger aerobic durability." },
      { abbr: "ATL · Fatigue", color: "#a78bfa", desc: "Acute Training Load (7-day rolling average of recent training stress). Spikes after big climbs or hard interval blocks." },
      { abbr: "TSB · Form", color: "#22c55e", desc: "Training Stress Balance = Fitness (CTL) minus Fatigue (ATL). +5 to +20 is fresh; -10 to -25 is productive build; below -25 signals heavy fatigue." },
      { abbr: "eFTP", color: "#38bdf8", desc: "Estimated Functional Threshold Power (watts you can sustain for ~1 hour), derived from your 42-day power-duration curve." },
      { abbr: "W/kg", color: "#f59e0b", desc: "Watts per kilogram of body mass — the key climbing metric. Dropping from 83 kg toward 78 kg raises W/kg even at identical wattage." },
      { abbr: "NP · Normalized Power", color: "#38bdf8", desc: "Physiologically weighted power accounting for surges, steep ramps, and coasting — truer cost than raw average watts." },
      { abbr: "IF · Intensity Factor", color: "#f59e0b", desc: "Ratio of Normalized Power to your FTP (NP ÷ FTP). ~0.65–0.75 is Z2 endurance; 0.85–0.94 is Sweet Spot; ~1.00 is max 1-hr threshold." },
      { abbr: "VI · Variability Index", color: "#e2e8f0", desc: "Pacing smoothness (NP ÷ Average Power). 1.00–1.05 is steady climbing/TT pacing; >1.12 indicates punchy surges or hilly stop-start riding." },
      { abbr: "TSS · Load", color: "#f472b6", desc: "Training Stress Score combining ride duration and intensity (1 hour all-out at FTP = 100 TSS)." },
      { abbr: "HRV & Sleep", color: "#22c55e", desc: "Heart Rate Variability (ms) and sleep duration/score track autonomic recovery. Suppressed HRV + short sleep triggers Ana's recovery guardrail." }
    ];

    function toggleMetricsHelp(forceOpen) {
      const modal = document.getElementById("metricsHelpModal");
      const body = document.getElementById("metricsHelpBody");
      if (!modal) return;
      const open = typeof forceOpen === "boolean" ? forceOpen : modal.style.display !== "flex";
      if (open && body && !body.dataset.populated) {
        body.innerHTML = METRIC_GLOSSARY_ITEMS.map(item => `
          <div style="background:#0f172a; border:1px solid var(--border); border-radius:9px; padding:9px 11px;">
            <div style="font-weight:800; color:${item.color}; margin-bottom:2px;">${escapeHtml(item.abbr)}</div>
            <div class="sub" style="color:var(--text); line-height:1.45;">${escapeHtml(item.desc)}</div>
          </div>
        `).join("");
        body.dataset.populated = "1";
      }
      modal.style.display = open ? "flex" : "none";
    }

    document.addEventListener("keydown", e => {
      if (e.key === "Escape") {
        toggleMetricsHelp(false);
        closeWorkoutDetail();
      }
    });

    // ============================================================
    // INITIALIZATION
    // ============================================================
    (function init() {
      if (localStorage.getItem("coach_ana_easy_read") === "1") {
        toggleEasyReadMode(true);
      }

      syncSettingsDrawerFields();
      const { icuKey } = getCreds();

      loadCoachProtocols().catch(() => {});
 hydrateStravaArchive();
      hydrateCachedData();
      renderFeedbackWidget();
        if (typeof renderScienceAiBar === "function") renderScienceAiBar();
      syncClimbSimDefaults();
      fetchWeather();



      if (icuKey) {
        syncAll(false);
      } else {
        setStatus("Tap the gear icon for API keys");
      }
    })();


// ============================================================
// COACH ANA SCIENCE AI UPGRADE (v420)
// Deterministic CP/W', durability/decoupling, TSB forecast,
// protocol loading & plan validation
// ============================================================
var coachProtocolsCache = window.coachProtocolsCache || null;

async function loadCoachProtocols() {
  if (coachProtocolsCache) return coachProtocolsCache;
  try {
    const res = await fetch("./protocols.json?v=460", { cache: "no-store" });
    if (res.ok) {
      coachProtocolsCache = await res.json();
      if (typeof renderScienceAiBar === "function") renderScienceAiBar();
      return coachProtocolsCache;
    }
  } catch {}
  return null;
}

function computeCpAndWPrimeFromCurve(curveObj) {
  if (curveObj && typeof curveObj === "object" && typeof pickPreferredPowerModel === "function") {
    const pm = pickPreferredPowerModel(curveObj);
    const pmCp = Number(pm?.criticalPower ?? pm?.cp ?? pm?.ftp);
    const pmW = Number(pm?.wPrime ?? pm?.w_prime);
    if (Number.isFinite(pmCp) && pmCp >= 80 && pmCp <= 650 && Number.isFinite(pmW) && pmW > 1000 && pmW < 120000) {
      return {
        cpWatts: Math.round(pmCp),
        wPrimeKj: Number((pmW / 1000).toFixed(1)),
        pointsUsed: pm?.inputPointIndexes?.length || 2,
        modelType: pm?.type || "ICU"
      };
    }
  }
  const durations = [180, 240, 480, 720, 1200, 1800, 3600];
  const pairs = [];
  for (const t of durations) {
    const w = typeof getWattsAtDurationFromCurve === "function"
      ? getWattsAtDurationFromCurve(curveObj, t)
      : null;
    if (Number.isFinite(Number(w)) && Number(w) > 50) {
      pairs.push({ t, workJ: Number(w) * t });
    }
  }
  if (pairs.length < 2) return null;
  const n = pairs.length;
  const meanT = pairs.reduce((s, p) => s + p.t, 0) / n;
  const meanWork = pairs.reduce((s, p) => s + p.workJ, 0) / n;
  let num = 0, den = 0;
  for (const p of pairs) {
    num += (p.t - meanT) * (p.workJ - meanWork);
    den += (p.t - meanT) * (p.t - meanT);
  }
  if (den <= 0) return null;
  const cp = num / den;
  const wPrimeJ = meanWork - cp * meanT;
  if (!(cp > 80 && cp < 700 && wPrimeJ > 2000 && wPrimeJ < 80000)) return null;
  const directWPrime = Number(curveObj?.w_prime ?? curveObj?.wPrime ?? curveObj?.icu_w_prime);
  const finalWPrimeKj = (Number.isFinite(directWPrime) && directWPrime > 1000 && directWPrime < 120000)
    ? Number((directWPrime / 1000).toFixed(1))
    : Number((wPrimeJ / 1000).toFixed(1));
  return {
    cpWatts: Math.round(cp),
    wPrimeKj: finalWPrimeKj,
    pointsUsed: n
  };
}

function computeDurabilityMetrics(rides) {
  const list = Array.isArray(rides) ? rides.slice(0, 10) : [];
  const valid = list.filter(r => (Number(r.moving_time) || 0) >= 2400);
  if (!valid.length) return { sampleCount: 0, avgKjPerHour: null, avgEfficiencyFactor: null, highWorkRides: 0 };

  let kjHrSum = 0, kjHrCnt = 0;
  let efSum = 0, efCnt = 0;
  let highWorkRides = 0;

  for (const r of valid) {
    const hrs = (Number(r.moving_time) || 0) / 3600;
    const avgW = Number(r.average_watts) || 0;
    const npW = Number(r.icu_weighted_avg_watts) || avgW;
    const avgHr = Number(r.average_heartrate) || 0;
    const kj = Number(r.icu_joules) ? Number(r.icu_joules) / 1000 : (avgW > 0 ? (avgW * Number(r.moving_time)) / 1000 : 0);

    if (kj >= 1500) highWorkRides++;
    if (hrs > 0 && kj > 0) {
      kjHrSum += kj / hrs;
      kjHrCnt++;
    }
    const ef = Number(r.icu_efficiency_factor) || (avgHr > 0 && npW > 0 ? npW / avgHr : 0);
    if (ef > 0) {
      efSum += ef;
      efCnt++;
    }
  }

  return {
    sampleCount: valid.length,
    avgKjPerHour: kjHrCnt ? Math.round(kjHrSum / kjHrCnt) : null,
    avgEfficiencyFactor: efCnt ? Number((efSum / efCnt).toFixed(2)) : null,
    highWorkRides
  };
}

function forecast7DayLoad(daysArray) {
  const latest = Array.isArray(cachedWellness) && cachedWellness.length
    ? cachedWellness[cachedWellness.length - 1]
    : {};
  let ctl = Number(latest.ctl) || 0;
  let atl = Number(latest.atl) || 0;
  const tauCtl = 42;
  const tauAtl = 7;

  const byDate = {};
  (daysArray || []).forEach(d => {
    if (d && d.date) byDate[String(d.date).slice(0, 10)] = Number(d.targetTSS ?? d.tss ?? 0) || 0;
  });

  for (let i = 0; i < 7; i++) {
    const tss = byDate[isoDate(i)] || 0;
    ctl = ctl + (tss - ctl) / tauCtl;
    atl = atl + (tss - atl) / tauAtl;
  }
  return {
    projectedCtl: Math.round(ctl),
    projectedAtl: Math.round(atl),
    projectedTsb: Math.round(ctl - atl)
  };
}

function buildScienceTelemetrySnapshot() {
  const wt = typeof getLatestWeight === "function" ? getLatestWeight() : 86.5;
  const rawCurve = powerCurve?.raw || powerCurve || safeJsonParse(localStorage.getItem("icu_cache_power_curve_42d") || "null")?.raw;
  const cpModel = computeCpAndWPrimeFromCurve(rawCurve);
  const dur = computeDurabilityMetrics(cachedRides);
  const planItems = typeof get7DayPlanItems === "function" ? get7DayPlanItems() : [];
  const forecastInput = planItems.map(d => ({
    date: d.dateStr,
    targetTSS: d.completedToday?.length
      ? d.completedToday.reduce((s, r) => s + (Number(r.icu_training_load) || 0), 0)
      : (d.scheduledEvents?.length
          ? d.scheduledEvents.reduce((s, e) => s + (Number(e.icu_training_load) || 0), 0)
          : (d.recommendation?.isRest ? 0 : (Number(d.recommendation?.tss) || 0)))
  }));
  const forecast = forecast7DayLoad(forecastInput);

  const lines = [];
  if (cpModel) {
    lines.push(`- 2-Param CP/W' Fit: CP ${cpModel.cpWatts}W (${(cpModel.cpWatts / Math.max(30, wt)).toFixed(2)} W/kg), W' ${cpModel.wPrimeKj} kJ (n=${cpModel.pointsUsed} durations).`);
  }
  if (dur.sampleCount > 0) {
    lines.push(`- Durability (${dur.sampleCount} rides >=40m): avg ${dur.avgKjPerHour ?? "N/A"} kJ/h, EF ${dur.avgEfficiencyFactor ?? "N/A"}, ${dur.highWorkRides} rides >=1500 kJ.`);
  }
  lines.push(`- 7-Day Load Forecast: CTL ${forecast.projectedCtl}, ATL ${forecast.projectedAtl}, TSB ${forecast.projectedTsb >= 0 ? "+" : ""}${forecast.projectedTsb}.`);
  return lines.join("\n");
}

function validateAndSanitizePlanDays(daysArray) {
  if (!Array.isArray(daysArray) || !daysArray.length) return { validDays: [], warnings: ["Empty plan array"] };
  const readiness = typeof evaluateReadinessFlags === "function" ? evaluateReadinessFlags() : { fatigueFlag: false };
  const todayStr = isoDate(0);
  const warnings = [];
  const validDays = [];

  for (const raw of daysArray) {
    if (!raw || !raw.date) continue;
    const dateStr = String(raw.date).slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) continue;

    let isRest = Boolean(raw.isRest) || String(raw.type || "").toLowerCase() === "rest" || Number(raw.durationMins) === 0;
    let durationMins = isRest ? 0 : Math.max(15, Math.min(360, Math.round(Number(raw.durationMins) || 60)));
    let targetTSS = isRest ? 0 : Math.max(0, Math.min(350, Math.round(Number(raw.targetTSS ?? raw.tss) || 50)));
    const title = String(raw.title || raw.name || (isRest ? "Rest & Recovery Day" : "Coach Session")).trim();

    if (dateStr === todayStr && restOverrideToday && !isRest) {
      isRest = true;
      durationMins = 0;
      targetTSS = 0;
      warnings.push(`Enforced today's rest override on ${dateStr}.`);
    }

    if (!isRest && readiness.fatigueFlag && /vo2|4x4|5x4|max|interval/i.test(title) && dateStr === todayStr) {
      durationMins = Math.min(durationMins, 45);
      targetTSS = Math.min(targetTSS, 35);
      warnings.push(`Capped high-intensity VO2 prescription on ${dateStr} due to fatigue guardrail.`);
    }

    validDays.push({
      ...raw,
      date: dateStr,
      title,
      isRest,
      durationMins,
      targetTSS
    });
  }

  return { validDays, warnings };
}


// ============================================================
// SCIENCE AI VISUAL STATUS BAR & INSPECTOR (v422)
// ============================================================
var lastGeminiModelUsed = window.lastGeminiModelUsed || null;

function getFtpSourceLabel() {
  const liveEftp = typeof get42dEstimatedFtp === "function" ? Number(get42dEstimatedFtp()) : 0;
  if (Number.isFinite(liveEftp) && liveEftp >= 100 && liveEftp <= 650) {
    return `eFTP ${Math.round(liveEftp)}W (Live ICU)`;
  }
  const latestWithFtp = Array.isArray(cachedWellness)
    ? [...cachedWellness].reverse().find(w => w && Number(w.ftp) >= 100 && Number(w.ftp) <= 600)
    : null;
  if (latestWithFtp) return `Wellness ${Math.round(Number(latestWithFtp.ftp))}W`;
  const manualFtp = Number(localStorage.getItem("icu_manual_ftp_w") || 0);
  if (manualFtp >= 100 && manualFtp <= 600) return `Manual ${Math.round(manualFtp)}W`;
  return `Default ${DEFAULT_FTP}W`;
}

function renderScienceAiBar() {
  const ftpEl = document.getElementById("sciPillFtp");
  const cpEl = document.getElementById("sciPillCp");
  const tsbEl = document.getElementById("sciPillTsb");
  const modelEl = document.getElementById("sciPillModel");
  const protoEl = document.getElementById("scienceProtoStatus");
  const preEl = document.getElementById("scienceInputsPre");

  if (ftpEl) ftpEl.textContent = getFtpSourceLabel();

  const rawCurve = powerCurve?.raw || powerCurve || safeJsonParse(localStorage.getItem("icu_cache_power_curve_42d") || "null")?.raw;
  const cpModel = typeof computeCpAndWPrimeFromCurve === "function" ? computeCpAndWPrimeFromCurve(rawCurve) : null;
  if (cpEl) {
    cpEl.textContent = cpModel
      ? `CP ${cpModel.cpWatts}W • W' ${cpModel.wPrimeKj} kJ`
      : `CP / W': awaiting curve`;
  }

  const planItems = typeof get7DayPlanItems === "function" ? get7DayPlanItems() : [];
  const forecastInput = planItems.map(d => ({
    date: d.dateStr,
    targetTSS: d.completedToday?.length
      ? d.completedToday.reduce((s, r) => s + (Number(r.icu_training_load) || 0), 0)
      : (d.scheduledEvents?.length
          ? d.scheduledEvents.reduce((s, e) => s + (Number(e.icu_training_load) || 0), 0)
          : (d.recommendation?.isRest ? 0 : (Number(d.recommendation?.tss) || 0)))
  }));
  const forecast = typeof forecast7DayLoad === "function" ? forecast7DayLoad(forecastInput) : null;
  if (tsbEl && forecast) {
    tsbEl.textContent = `7d TSB: ${forecast.projectedTsb >= 0 ? "+" : ""}${forecast.projectedTsb}`;
    if (forecast.projectedTsb < -20) {
      tsbEl.style.background = "rgba(239,68,68,0.18)";
      tsbEl.style.color = "#fca5a5";
    } else if (forecast.projectedTsb < -10) {
      tsbEl.style.background = "rgba(251,191,36,0.16)";
      tsbEl.style.color = "#fde68a";
    } else {
      tsbEl.style.background = "rgba(34,197,94,0.16)";
      tsbEl.style.color = "#86efac";
    }
  }

  if (modelEl) {
    const savedModel = lastGeminiModelUsed || localStorage.getItem("icu_last_gemini_model") || "";
    modelEl.textContent = savedModel ? `Model: ${savedModel}` : "Model: ready";
  }

  if (protoEl) {
    protoEl.textContent = coachProtocolsCache
      ? `● protocols.json loaded (v${coachProtocolsCache?.metadata?.version || "1.0"})`
      : "○ protocols.json not loaded yet (tap Sync or refresh)";
    protoEl.style.color = coachProtocolsCache ? "#86efac" : "#fbbf24";
  }

  if (preEl && typeof buildScienceTelemetrySnapshot === "function") {
    preEl.textContent = buildScienceTelemetrySnapshot() || "No science telemetry available yet.";
  }
}


function formatCoachMarkdown(text) {
  const cleaned = String(text || "")
    .replace(/\s*\(\s*protocolRef\s*:[^)]*\)/gi, "")
    .replace(/\s*protocolRef\s*:\s*[^.\n;)]+/gi, "")
    .replace(/^\s*-?\s*Protocol Rule\s*:.*$/gim, "")
    .replace(/^\s*\*+\s+/gm, "• ")
    .replace(/\*{3,}/g, "**")
    .replace(/\s{2,}/g, " ");
  let safe = cleaned
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
  safe = safe
    .replace(/\*\*\*([^*]+)\*\*\*/g, "<strong><em>$1</em></strong>")
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/(^|[\s(>])\*([^*\n]+?)\*(?=[\s)<.,!?:;]|$)/g, "$1<em>$2</em>")
    .replace(/\*+/g, "");
  return safe;
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", () => {
    setTimeout(() => {
      if (typeof loadCoachProtocols === "function") loadCoachProtocols();
      if (typeof renderScienceAiBar === "function") renderScienceAiBar();
    }, 300);
  });
} else {
  setTimeout(() => {
    if (typeof loadCoachProtocols === "function") loadCoachProtocols();
    if (typeof renderScienceAiBar === "function") renderScienceAiBar();
  }, 300);
}


function getWorkoutZoneLabel(pct) {
  const p = Number(pct) || 0;
  if (p <= 0) return "";
  if (p <= 55) return "Z1 Rec";
  if (p <= 75) return "Z2 End";
  if (p <= 90) return "Z3 Temp";
  if (p <= 105) return "Z4 Thr";
  if (p <= 120) return "Z5 VO2";
  return "Z6+ Ana";
}

function getEstimatedHrRangeForPct(pct) {
  const p = Number(pct) || 0;
  if (p <= 0) return "";
  const lthr = Number(localStorage.getItem("icu_lthr_bpm") || 0);
  const maxHr = Number(localStorage.getItem("icu_max_hr_bpm") || 0);
  // Use LTHR if configured, else fallback to typical 167 bpm threshold from Intervals settings only if user saves it
  if (lthr >= 110 && lthr <= 210) {
    let low = 0.55, high = 0.65;
    if (p <= 55) { low = 0.50; high = 0.68; }
    else if (p <= 75) { low = 0.69; high = 0.83; }
    else if (p <= 90) { low = 0.84; high = 0.94; }
    else if (p <= 105) { low = 0.95; high = 1.05; }
    else if (p <= 120) { low = 1.06; high = 1.15; }
    else { low = 1.15; high = 1.25; }
    return `${Math.round(lthr * low)}–${Math.round(lthr * high)} bpm`;
  }
  if (maxHr >= 140 && maxHr <= 230) {
    let low = 0.55, high = 0.65;
    if (p <= 55) { low = 0.50; high = 0.60; }
    else if (p <= 75) { low = 0.60; high = 0.72; }
    else if (p <= 90) { low = 0.72; high = 0.82; }
    else if (p <= 105) { low = 0.82; high = 0.90; }
    else if (p <= 120) { low = 0.90; high = 0.97; }
    else { low = 0.97; high = 1.00; }
    return `${Math.round(maxHr * low)}–${Math.round(maxHr * high)} bpm`;
  }
  return "";
}

function getZonePillStyle(pct) {
  const p = Number(pct) || 0;
  if (p <= 55) return "background:rgba(148,163,184,0.16); color:#cbd5e1; border-color:rgba(148,163,184,0.3);";
  if (p <= 75) return "background:rgba(56,189,248,0.15); color:#7dd3fc; border-color:rgba(56,189,248,0.35);";
  if (p <= 90) return "background:rgba(34,197,94,0.15); color:#86efac; border-color:rgba(34,197,94,0.35);";
  if (p <= 105) return "background:rgba(251,191,36,0.16); color:#fde68a; border-color:rgba(251,191,36,0.38);";
  if (p <= 120) return "background:rgba(249,115,22,0.18); color:#fdba74; border-color:rgba(249,115,22,0.4);";
  return "background:rgba(239,68,68,0.18); color:#fca5a5; border-color:rgba(239,68,68,0.4);";
}

function parseStepDurMins(durStr) {
  const m = String(durStr || "").trim().match(/^(\d+)([smh])$/i);
  if (!m) return 0;
  const val = Number(m[1]) || 0;
  const unit = m[2].toLowerCase();
  if (unit === "h") return val * 60;
  if (unit === "s") return val / 60;
  return val;
}

function formatWorkoutDescriptionReadable(rawText, ftp) {
  const safeFtp = Math.max(100, Number(ftp) || DEFAULT_FTP);
  const text = String(rawText || "").trim();
  if (!text) return "";

  const lines = text.split(/\r?\n/);
  const blocks = [];
  let current = { title: "Session", reps: 1, steps: [] };

  const flushCurrent = () => {
    if (current.steps.length || blocks.length === 0 && current.title !== "Session") {
      blocks.push(current);
    }
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    const repMatch = line.match(/^Main Set\s+(\d+)x$/i);
    if (repMatch) {
      if (current.steps.length) flushCurrent();
      current = { title: "Main Set", reps: Math.max(1, Number(repMatch[1]) || 1), steps: [] };
      continue;
    }

    if (/^(Warmup|Main Set|Cooldown)$/i.test(line)) {
      if (current.steps.length) flushCurrent();
      current = { title: line, reps: 1, steps: [] };
      continue;
    }

    const stepMatch = line.match(/^-\s*([0-9]+(?:[smh]))\s+(\d+)%(?:\s+(\d+)w)?(.*)$/i);
    if (stepMatch) {
      const dur = stepMatch[1];
      const pct = Number(stepMatch[2]);
      const watts = stepMatch[3] ? Number(stepMatch[3]) : Math.round((pct / 100) * safeFtp);
      const zone = getWorkoutZoneLabel(pct);
      const hrRange = getEstimatedHrRangeForPct(pct);
      const extra = stepMatch[4] ? stepMatch[4].trim() : "";
      current.steps.push({ dur, pct, watts, zone, hrRange, extra });
      continue;
    }

    current.steps.push({ raw: line });
  }
  if (current.steps.length) flushCurrent();

  if (!blocks.length) return escapeHtml(text);

  const htmlBlocks = blocks.map(blk => {
    const stepMinsSum = blk.steps.reduce((acc, s) => acc + (s.dur ? parseStepDurMins(s.dur) : 0), 0);
    const totalBlkMins = Math.round(stepMinsSum * blk.reps);
    const headerMeta = blk.reps > 1
      ? `${blk.reps}× repeat · ${totalBlkMins}m total`
      : (totalBlkMins > 0 ? `${totalBlkMins}m` : "");

    const rowsHtml = blk.steps.map(s => {
      if (s.raw) {
        return `<div style="padding:5px 8px; font-size:12px; color:#cbd5e1;">${escapeHtml(s.raw)}</div>`;
      }
      const pillStyle = getZonePillStyle(s.pct);
      const hrHtml = s.hrRange
        ? `<span style="color:#fda4af; font-size:11.5px; white-space:nowrap;">♥ ${escapeHtml(s.hrRange)}</span>`
        : "";
      const extraHtml = s.extra
        ? `<span style="color:#94a3b8; font-size:11.5px; margin-left:4px;">${escapeHtml(s.extra)}</span>`
        : "";

      return `
        <div style="display:grid; grid-template-columns:62px minmax(0,1fr) auto; align-items:center; gap:10px; padding:9px 12px; border-radius:9px; background:rgba(15,23,42,0.72); border:1px solid rgba(148,163,184,0.14);">
          <span style="font-weight:800; color:#f8fafc; font-size:14.5px; font-variant-numeric:tabular-nums;">${escapeHtml(s.dur)}</span>
          <div style="display:flex; flex-wrap:wrap; align-items:center; gap:6px; min-width:0;">
            <span style="display:inline-flex; align-items:center; padding:3px 9px; border-radius:999px; border:1px solid; font-size:12.5px; font-weight:700; ${pillStyle}">${s.pct}% FTP · ${s.watts}W</span>
            <span style="color:#94a3b8; font-size:11.5px; font-weight:600;">${escapeHtml(s.zone)}</span>
            ${extraHtml}
          </div>
          ${hrHtml}
        </div>
      `;
    }).join("");

    return `
      <div style="background:rgba(2,6,23,0.45); border:1px solid rgba(148,163,184,0.18); border-radius:9px; padding:8px 9px;">
        <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:6px;">
          <span style="font-size:13px; font-weight:800; letter-spacing:0.03em; text-transform:uppercase; color:#f1f5f9;">${escapeHtml(blk.title)}</span>
          ${headerMeta ? `<span style="font-size:12.5px; color:#94a3b8; font-weight:600;">${escapeHtml(headerMeta)}</span>` : ""}
        </div>
        <div style="display:flex; flex-direction:column; gap:5px;">
          ${rowsHtml}
        </div>
      </div>
    `;
  });

  return `<div style="display:flex; flex-direction:column; gap:8px;">${htmlBlocks.join("")}</div>`;
}


function renderWorkoutProfileSvg(parsed, ftp) {
  if (!parsed || !Array.isArray(parsed.sections) || !parsed.sections.length) return "";
  const blocks = [];
  for (const sec of parsed.sections) {
    const reps = Math.max(1, Number(sec.repeats) || 1);
    for (let r = 0; r < reps; r++) {
      for (const st of (sec.steps || [])) {
        let secs = Number(st.secs || st.durationSecs || 0);
        if (!secs && st.durToken) {
          const m = String(st.durToken).match(/(\d+)\s*([smh])/i);
          if (m) {
            const v = Number(m[1]) || 0;
            const u = m[2].toLowerCase();
            secs = u === "h" ? v * 3600 : (u === "m" ? v * 60 : v);
          }
        }
        if (!(secs > 0)) continue;
        let pctLow = Number(st.pctLow);
        let pctHigh = Number(st.pctHigh);
        if (!Number.isFinite(pctLow) || pctLow <= 0) {
          const pm = String(st.pctText || "").match(/(\d+)(?:\D+(\d+))?/);
          pctLow = pm ? Number(pm[1]) : 60;
          pctHigh = (pm && pm[2]) ? Number(pm[2]) : pctLow;
        }
        if (!Number.isFinite(pctHigh) || pctHigh <= 0) pctHigh = pctLow;
        blocks.push({
          secs,
          pctLow,
          pctHigh,
          color: st.zone?.color || "#38bdf8",
          zoneKey: st.zone?.key || ""
        });
      }
    }
  }
  if (!blocks.length) return "";

  const totalSecs = blocks.reduce((s, b) => s + b.secs, 0);
  const maxPct = Math.max(115, ...blocks.map(b => b.pctHigh)) + 10;
  const W = 360, H = 128;
  const padL = 6, padR = 6, padT = 14, padB = 20;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  const yForPct = p => padT + plotH - Math.max(0, Math.min(1, p / maxPct)) * plotH;

  let x = padL;
  const shapes = [];
  for (const b of blocks) {
    const bw = Math.max(2, (b.secs / totalSecs) * plotW);
    const x1 = x;
    const x2 = Math.min(W - padR, x + bw - 0.8);
    const yBase = padT + plotH;
    if (Math.abs(b.pctHigh - b.pctLow) >= 3) {
      const y1 = yForPct(b.pctLow);
      const y2 = yForPct(b.pctHigh);
      shapes.push(`<polygon points="${x1.toFixed(1)},${yBase} ${x1.toFixed(1)},${y1.toFixed(1)} ${x2.toFixed(1)},${y2.toFixed(1)} ${x2.toFixed(1)},${yBase}" fill="${b.color}" fill-opacity="0.88" stroke="#0f172a" stroke-width="0.6"/>`);
    } else {
      const yTop = yForPct(b.pctHigh);
      const bh = Math.max(2, yBase - yTop);
      shapes.push(`<rect x="${x1.toFixed(1)}" y="${yTop.toFixed(1)}" width="${Math.max(1.5, x2 - x1).toFixed(1)}" height="${bh.toFixed(1)}" rx="1.5" fill="${b.color}" fill-opacity="0.88"/>`);
    }
    x += bw;
  }

  const ftpY = yForPct(100);
  const totalMins = Math.round(totalSecs / 60);
  const midMins = Math.round(totalMins / 2);

  return `
    <div style="background:#0b1220; border:1px solid var(--border); border-radius:10px; padding:10px 10px 6px; margin-bottom:2px;">
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:4px;">
        <span style="font-size:12.5px; font-weight:800; color:var(--accent); letter-spacing:0.04em; text-transform:uppercase;">Workout Profile</span>
        <span style="font-size:12.5px; color:#94a3b8; font-weight:600;">FTP ${Math.round(Number(ftp) || DEFAULT_FTP)}W (dashed line)</span>
      </div>
      <svg viewBox="0 0 ${W} ${H}" style="width:100%; height:auto; display:block;" role="img" aria-label="Workout intensity profile chart">
        <line x1="${padL}" y1="${padT + plotH}" x2="${W - padR}" y2="${padT + plotH}" stroke="rgba(148,163,184,0.28)" stroke-width="1"/>
        <line x1="${padL}" y1="${ftpY.toFixed(1)}" x2="${W - padR}" y2="${ftpY.toFixed(1)}" stroke="rgba(248,250,252,0.45)" stroke-width="1" stroke-dasharray="4 3"/>
        <text x="${W - padR - 2}" y="${(ftpY - 3).toFixed(1)}" text-anchor="end" fill="#cbd5e1" font-size="8.5" font-weight="700">100% FTP</text>
        ${shapes.join("")}
        <text x="${padL}" y="${H - 5}" text-anchor="start" fill="#94a3b8" font-size="8.5">0m</text>
        <text x="${(W / 2).toFixed(1)}" y="${H - 5}" text-anchor="middle" fill="#94a3b8" font-size="8.5">${midMins}m</text>
        <text x="${W - padR}" y="${H - 5}" text-anchor="end" fill="#94a3b8" font-size="8.5">${totalMins}m</text>
      </svg>
      <div style="display:flex; flex-wrap:wrap; justify-content:center; gap:8px; margin-top:4px; font-size:10px; color:#94a3b8;">
        <span style="display:inline-flex; align-items:center; gap:4px;"><span style="width:8px; height:8px; border-radius:2px; background:#94a3b8; display:inline-block;"></span>Z1 Rec</span>
        <span style="display:inline-flex; align-items:center; gap:4px;"><span style="width:8px; height:8px; border-radius:2px; background:#38bdf8; display:inline-block;"></span>Z2 End</span>
        <span style="display:inline-flex; align-items:center; gap:4px;"><span style="width:8px; height:8px; border-radius:2px; background:#22c55e; display:inline-block;"></span>Z3 Temp</span>
        <span style="display:inline-flex; align-items:center; gap:4px;"><span style="width:8px; height:8px; border-radius:2px; background:#f59e0b; display:inline-block;"></span>Z4 Thr</span>
        <span style="display:inline-flex; align-items:center; gap:4px;"><span style="width:8px; height:8px; border-radius:2px; background:#ef4444; display:inline-block;"></span>Z5 VO2</span>
        <span style="display:inline-flex; align-items:center; gap:4px;"><span style="width:8px; height:8px; border-radius:2px; background:#a78bfa; display:inline-block;"></span>Z6+ Ana</span>
      </div>
    </div>
  `;
}


// ============================================================
// kJ-CONDITIONED DURABILITY & AUTO-TRIGGERED SUMMARIES (v471)
// ============================================================
function computeKjConditionedDurability(rides) {
  const list = Array.isArray(rides) ? rides : [];
  const buckets = [
    { key: "fresh", label: "Fresh (0–750 kJ)", min: 0, max: 750, color: "#38bdf8", rides: [] },
    { key: "mid", label: "Mid (750–1,500 kJ)", min: 750, max: 1500, color: "#f59e0b", rides: [] },
    { key: "deep", label: "Deep (1,500+ kJ)", min: 1500, max: Infinity, color: "#22c55e", rides: [] }
  ];

  for (const r of list) {
    if (!r) continue;
    const mt = Number(r.moving_time) || 0;
    if (mt < 1800) continue; // skip short commutes/spins < 30m
    const tssVal = Number(r.icu_training_load) || 0;
    if (tssVal > 0 && tssVal < 15) continue; // skip very easy recovery spins
    const avgW = Number(r.average_watts) || 0;
    const npW = Number(r.icu_weighted_avg_watts) || avgW;
    const avgHr = Number(r.average_heartrate) || 0;
    const kj = Number(r.icu_joules)
      ? Number(r.icu_joules) / 1000
      : (avgW > 0 ? (avgW * mt) / 1000 : 0);
    if (kj < 150 || npW <= 0) continue;

    const ef = Number(r.icu_efficiency_factor) || (avgHr > 0 ? npW / avgHr : 0);
    const dec = Number(r.icu_power_hr_z2) || Number(r.decoupling) || null;
    const entry = { kj, npW, avgW, ef, dec, name: r.name || "Ride", date: String(r.start_date_local || "").slice(0, 10) };

    for (const b of buckets) {
      if (kj >= b.min && kj < b.max) {
        b.rides.push(entry);
        break;
      }
    }
  }

  const stats = buckets.map(b => {
    const n = b.rides.length;
    const avgNp = n ? Math.round(b.rides.reduce((s, x) => s + x.npW, 0) / n) : null;
    const avgEf = n
      ? (() => {
          const validEf = b.rides.filter(x => x.ef > 0);
          return validEf.length ? Number((validEf.reduce((s, x) => s + x.ef, 0) / validEf.length).toFixed(2)) : null;
        })()
      : null;
    const maxKj = n ? Math.round(Math.max(...b.rides.map(x => x.kj))) : 0;
    return { key: b.key, label: b.label, color: b.color, count: n, avgNp, avgEf, maxKj };
  });

  const freshEf = stats[0].avgEf;
  const deepEf = stats[2].avgEf || stats[1].avgEf;
  let retentionPct = null;
  if (freshEf && deepEf && freshEf > 0) {
    retentionPct = Math.round((deepEf / freshEf) * 100);
  } else if (stats[0].avgNp && (stats[2].avgNp || stats[1].avgNp)) {
    retentionPct = Math.round(((stats[2].avgNp || stats[1].avgNp) / stats[0].avgNp) * 100);
  }

  return { stats, retentionPct, totalRides: stats.reduce((s, x) => s + x.count, 0) };
}

function renderKjDurabilityCard() {
  const grid = document.getElementById("kjDurabilityGrid");
  const badge = document.getElementById("kjDurabilityBadge");
  const summary = document.getElementById("kjDurabilitySummary");
  if (!grid || !summary) return;

  const rides = Array.isArray(typeof cachedRides !== "undefined" ? cachedRides : null)
    ? cachedRides
    : [];
  const res = computeKjConditionedDurability(rides);

  if (!res.totalRides) {
    grid.innerHTML = "";
    if (badge) badge.textContent = "No data";
    summary.textContent = "Sync Intervals.icu to compute your kJ-conditioned durability buckets across recent rides.";
    return;
  }

  if (badge) {
    badge.textContent = res.retentionPct != null
      ? `Retention: ${res.retentionPct}%`
      : `${res.totalRides} rides`;
    badge.style.color = res.retentionPct != null && res.retentionPct >= 95
      ? "var(--green)"
      : (res.retentionPct != null && res.retentionPct >= 88 ? "var(--amber)" : "var(--accent)");
  }

  grid.innerHTML = res.stats.map(s => `
    <div style="background:#0f172a; border:1px solid var(--border); border-radius:9px; padding:8px 6px;">
      <div style="font-size:10px; font-weight:700; color:${s.color}; text-transform:uppercase; letter-spacing:0.03em;">${s.key === "fresh" ? "0–750 kJ" : (s.key === "mid" ? "750–1.5k" : "1,500+ kJ")}</div>
      <div style="font-size:16px; font-weight:800; color:var(--text); margin:2px 0;">${s.avgNp != null ? s.avgNp + "W" : "--"}</div>
      <div class="sub" style="font-size:10.5px;">${s.avgEf != null ? "EF " + s.avgEf : "n=" + s.count}</div>
    </div>
  `).join("");

  const deepCount = res.stats[2].count;
  const midCount = res.stats[1].count;
  if (res.retentionPct != null) {
    summary.textContent = `Across ${res.totalRides} recent rides (≥30m, TSS ≥15), your fatigued output holds ${res.retentionPct}% of your fresh baseline (${deepCount} deep 1,500+ kJ rides, ${midCount} mid 750–1,500 kJ rides).` +
      (deepCount < 2 ? " For Mallorca mountain days, aim to log more 1,500+ kJ rides to harden late-ride power." : " Solid deep-work volume for sustained Mallorca climbs.");
  } else {
    summary.textContent = `Logged ${res.totalRides} recent rides (${deepCount} ≥1,500 kJ). Keep riding across varied durations to unlock a full fresh-vs-fatigued retention score.`;
  }
}

function getIsoWeekKey(dateObj) {
  const d = new Date(Date.UTC(dateObj.getFullYear(), dateObj.getMonth(), dateObj.getDate()));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil((((d - yearStart) / 86400000) + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(weekNo).padStart(2, "0")}`;
}

function generateLocalPostRideSummary(ride) {
  if (!ride) return "No recent ride found.";
  const name = ride.name || "Untitled Ride";
  const dateStr = String(ride.start_date_local || "").slice(0, 10) || "Recent";
  const mins = Math.round((Number(ride.moving_time) || 0) / 60);
  const km = ride.distance ? (Number(ride.distance) / 1000).toFixed(1) : "0.0";
  const npW = Math.round(Number(ride.icu_weighted_avg_watts) || Number(ride.average_watts) || 0);
  const avgW = Math.round(Number(ride.average_watts) || 0);
  const tss = Math.round(Number(ride.icu_training_load) || 0);
  const kj = Math.round(Number(ride.icu_joules) ? Number(ride.icu_joules) / 1000 : (avgW * (Number(ride.moving_time) || 0)) / 1000);
  const elev = Math.round(Number(ride.total_elevation_gain) || 0);
  const fuelNote = kj >= 1200
    ? "High work day — prioritise carbs + electrolytes within 30 min."
    : (tss >= 85 ? "Solid load — keep tomorrow easy Z2 or spin out." : "Manageable stress — good aerobic maintenance.");
  return `${name} (${dateStr}): ${km} km · ${mins} min · ${elev} m climbing. NP ${npW}W${avgW > 0 ? ` (avg ${avgW}W)` : ""}, ${kj} kJ, Load ${tss} TSS. ${fuelNote}`;
}

function generateLocalWeeklyDigest(rides, wellness) {
  const cutoff = Date.now() - 7 * 86400000;
  const weekRides = (Array.isArray(rides) ? rides : []).filter(r => {
    const dt = new Date(r.start_date_local || r.start_date || 0).getTime();
    return !Number.isNaN(dt) && dt >= cutoff;
  });
  const totalKm = weekRides.reduce((s, r) => s + (Number(r.distance) || 0) / 1000, 0);
  const totalElev = weekRides.reduce((s, r) => s + (Number(r.total_elevation_gain) || 0), 0);
  const totalTss = weekRides.reduce((s, r) => s + (Number(r.icu_training_load) || 0), 0);
  const totalHrs = weekRides.reduce((s, r) => s + (Number(r.moving_time) || 0) / 3600, 0);
  const latest = Array.isArray(wellness) && wellness.length ? wellness[wellness.length - 1] : {};
  const ctl = Math.round(Number(latest.ctl) || 0);
  const tsb = Math.round((Number(latest.ctl) || 0) - (Number(latest.atl) || 0));
  const dur = computeKjConditionedDurability(weekRides);

  return `7-day totals: ${weekRides.length} rides · ${totalKm.toFixed(1)} km · ${totalHrs.toFixed(1)} h · ${Math.round(totalElev)} m gain · ${Math.round(totalTss)} TSS. ` +
    `Fitness CTL ${ctl}, Form TSB ${tsb > 0 ? "+" + tsb : tsb}. ` +
    (dur.retentionPct != null ? `Durability retention: ${dur.retentionPct}%.` : `Add a longer 1,500+ kJ ride to score late-ride durability.`);
}

function runAutoSummaries(force = false) {
  const rides = Array.isArray(typeof cachedRides !== "undefined" ? cachedRides : null) ? cachedRides : [];
  const wellness = Array.isArray(typeof cachedWellness !== "undefined" ? cachedWellness : null) ? cachedWellness : [];

  const postTextEl = document.getElementById("autoPostRideText");
  const postStampEl = document.getElementById("autoPostRideStamp");
  const weekTextEl = document.getElementById("autoWeeklyText");
  const weekStampEl = document.getElementById("autoWeeklyStamp");

  // 1. Auto-triggered Post-Ride Summary (triggers when latest ride ID changes or force=true)
  const latestRide = rides.length ? rides[0] : null;
  const latestId = latestRide ? String(latestRide.id || latestRide.start_date_local || "") : "";
  const storedRideId = localStorage.getItem("coach_ana_last_summary_ride_id") || "";
  let postSummary = localStorage.getItem("coach_ana_last_post_ride_summary") || "";

  if (latestRide && (force || latestId !== storedRideId || !postSummary)) {
    postSummary = generateLocalPostRideSummary(latestRide);
    try {
      localStorage.setItem("coach_ana_last_summary_ride_id", latestId);
      localStorage.setItem("coach_ana_last_post_ride_summary", postSummary);
      localStorage.setItem("coach_ana_last_post_ride_at", new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }));
    } catch (_) {}
  }
  if (postTextEl) postTextEl.textContent = postSummary || "Sync Intervals.icu to auto-generate your latest post-ride summary.";
  if (postStampEl) postStampEl.textContent = localStorage.getItem("coach_ana_last_post_ride_at")
    ? `Auto · ${localStorage.getItem("coach_ana_last_post_ride_at")}`
    : "Pending";

  // 2. Auto-triggered Weekly Summary (triggers on new ISO week or force=true)
  const weekKey = getIsoWeekKey(new Date());
  const storedWeekKey = localStorage.getItem("coach_ana_last_summary_week_key") || "";
  let weekSummary = localStorage.getItem("coach_ana_last_weekly_summary") || "";

  if (rides.length && (force || weekKey !== storedWeekKey || !weekSummary)) {
    weekSummary = generateLocalWeeklyDigest(rides, wellness);
    try {
      localStorage.setItem("coach_ana_last_summary_week_key", weekKey);
      localStorage.setItem("coach_ana_last_weekly_summary", weekSummary);
      localStorage.setItem("coach_ana_last_weekly_at", `${weekKey} · ${new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`);
    } catch (_) {}
  }
  if (weekTextEl) weekTextEl.textContent = weekSummary || "Sync Intervals.icu to auto-generate your weekly digest.";
  if (weekStampEl) weekStampEl.textContent = localStorage.getItem("coach_ana_last_weekly_at") || weekKey;
}

// Wrap syncAll completion gently via DOMContentLoaded + MutationObserver/interval hook so we don't risk breaking syncAll internals
document.addEventListener("DOMContentLoaded", function () {
  setTimeout(function () {
    renderKjDurabilityCard();
    runAutoSummaries(false);
  }, 600);
  const statusEl = document.getElementById("statusText");
  if (statusEl && window.MutationObserver) {
    new MutationObserver(function () {
      const txt = statusEl.textContent || "";
      if (/Synced/i.test(txt)) {
        renderKjDurabilityCard();
        runAutoSummaries(false);
      }
    }).observe(statusEl, { childList: true, characterData: true, subtree: true });
  }
});

// --- Integrated Intervals.icu Activity Streams Module (v481 · Outdoor GPS Fix) ---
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
        // Intervals.icu returns latlng as either [[lat,lng], ...] OR { data: [lats], data2: [lngs] }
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
    if (!wrap.dataset.v481) {
      wrap.dataset.v481 = "1";
      wrap.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:8px;flex-wrap:wrap;">
          <div>
            <div class="kpi-label" style="color:var(--accent);font-size:11px;">Ride Debrief · Best Power on Map</div>
            <div id="rideStreamSummary" class="sub" style="font-size:11px;color:var(--muted);">Loading streams...</div>
          </div>
          <div id="bpToggleBar" style="display:flex;gap:4px;align-items:center;flex-wrap:wrap;"></div>
        </div>
        <div id="rideStreamNotice" class="sub" style="display:none;font-size:12px;color:var(--amber);margin-bottom:6px;"></div>
        <div id="bpMapWrap" style="position:relative;border-radius:10px;overflow:hidden;border:1px solid rgba(51,65,85,0.8);background:radial-gradient(circle at 30% 20%, #16243a 0%, #0b1322 70%);margin-bottom:8px;">
          <canvas id="bpMapCanvas" style="width:100%;height:195px;display:block;"></canvas>
          <div id="bpMapEmptyBadge" style="display:none;position:absolute;bottom:8px;right:8px;background:rgba(15,23,42,0.88);border:1px solid rgba(148,163,184,0.35);border-radius:999px;padding:3px 9px;font-size:10.5px;color:#cbd5e1;">Indoor / No GPS track</div>
        </div>
        <canvas id="bpProfileCanvas" style="width:100%;height:116px;display:block;border-radius:8px;background:#0b1322;border:1px solid rgba(51,65,85,0.65);margin-bottom:8px;"></canvas>
        <div style="font-size:11.5px;font-weight:800;color:#e2e8f0;margin-bottom:6px;">Best Power Efforts <span style="color:var(--muted);font-weight:500;">(Intervals.icu Streams)</span></div>
        <div id="bpEffortCards" style="display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:6px;margin-bottom:8px;"></div>
        <div id="bpCoachNote" style="display:none;background:rgba(30,41,59,0.75);border:1px solid rgba(56,189,248,0.3);border-radius:10px;padding:8px 10px;font-size:12px;line-height:1.45;color:#e2e8f0;"></div>
      `;
    }
    return {
      wrap,
      summary: document.getElementById("rideStreamSummary"),
      toggleBar: document.getElementById("bpToggleBar"),
      notice: document.getElementById("rideStreamNotice"),
      mapWrap: document.getElementById("bpMapWrap"),
      mapCanvas: document.getElementById("bpMapCanvas"),
      mapEmpty: document.getElementById("bpMapEmptyBadge"),
      profileCanvas: document.getElementById("bpProfileCanvas"),
      cards: document.getElementById("bpEffortCards"),
      coachNote: document.getElementById("bpCoachNote")
    };
  }

  function renderTogglePills(ui) {
    if (!ui.toggleBar) return;
    ui.toggleBar.innerHTML = EFFORT_CONFIGS.map((cfg) => {
      const on = !!activeEffortFilter[cfg.key];
      const hasData = !!lastBestEfforts[cfg.key];
      return `<button type="button" data-bp-key="${cfg.key}" style="padding:3px 8px;font-size:11px;font-weight:800;border-radius:6px;border:1px solid ${on ? cfg.border : "rgba(71,85,105,0.6)"};background:${on ? cfg.bg : "rgba(15,23,42,0.8)"};color:${on ? cfg.color : "#64748b"};opacity:${hasData ? 1 : 0.45};cursor:pointer;">${cfg.shortLabel}</button>`;
    }).join("");
    ui.toggleBar.querySelectorAll("button[data-bp-key]").forEach((btn) => {
      btn.onclick = () => {
        const k = btn.getAttribute("data-bp-key");
        activeEffortFilter[k] = !activeEffortFilter[k];
        renderAllVisuals(lastStreamsData, lastRideObj, lastBestEfforts);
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

  function drawMapCanvas(ui, streams, efforts) {
    const canvas = ui.mapCanvas;
    if (!canvas) return;
    const pts = extractValidLatLng(streams);

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = canvas.getBoundingClientRect();
    const cssW = Math.max(260, Math.floor(rect.width || canvas.clientWidth || 520));
    const cssH = Math.max(150, Math.floor(rect.height || 195));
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
      if (ui.mapEmpty) ui.mapEmpty.style.display = "block";
      ctx.fillStyle = "rgba(148,163,184,0.72)";
      ctx.font = "600 12px -apple-system, BlinkMacSystemFont, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("No GPS route data for this ride — effort profile shown below", cssW / 2, cssH / 2 + 4);
      return;
    }
    if (ui.mapEmpty) ui.mapEmpty.style.display = "none";

    let minLat = Infinity, maxLat = -Infinity, minLng = Infinity, maxLng = -Infinity;
    for (const [lat, lng] of pts) {
      if (lat < minLat) minLat = lat;
      if (lat > maxLat) maxLat = lat;
      if (lng < minLng) minLng = lng;
      if (lng > maxLng) maxLng = lng;
    }
    const pad = 28;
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
    ctx.strokeStyle = "rgba(125,211,252,0.55)";
    ctx.lineWidth = 3;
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
      ctx.lineWidth = 5;
      ctx.stroke();

      const mid = pts[Math.floor((s + e) / 2)];
      const [mx, my] = toXY(mid);
      ctx.beginPath();
      ctx.arc(mx, my, 5.5, 0, Math.PI * 2);
      ctx.fillStyle = cfg.color;
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = "#0b1120";
      ctx.stroke();

      labels.push({ cfg, eff, mx, my });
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

  function drawProfileCanvas(ui, streams, efforts) {
    const canvas = ui.profileCanvas;
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = canvas.getBoundingClientRect();
    const cssW = Math.max(260, Math.floor(rect.width || canvas.clientWidth || 520));
    const cssH = Math.max(90, Math.floor(rect.height || 116));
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

  function renderEffortCards(ui, efforts) {
    if (!ui.cards) return;
    ui.cards.innerHTML = EFFORT_CONFIGS.map((cfg) => {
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

  function renderAllVisuals(streams, ride, efforts) {
    const ui = ensureBestPowerUi();
    if (!ui) return;
    renderTogglePills(ui);
    drawMapCanvas(ui, streams, efforts);
    drawProfileCanvas(ui, streams, efforts);
    renderEffortCards(ui, efforts);
    renderCoachNote(ui, ride, efforts);
    if (ui.summary) {
      const pts = (streams?.watts || streams?.altitude || []).length || 0;
      const distKm = ride?.distance ? `${(ride.distance / 1000).toFixed(1)} km` : "";
      const hasGps = extractValidLatLng(streams).length >= 5;
      const tag = hasGps ? "GPS" : "Indoor";
      ui.summary.textContent = [distKm, pts ? `${pts.toLocaleString()} pts` : "", tag].filter(Boolean).join(" • ") || "Loaded";
    }
  }

  async function loadDebriefStreamsForRide(ride) {
    const ui = ensureBestPowerUi();
    lastRideObj = ride;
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

// --- v487 Debrief Route Map & Effort Pins ---
var debriefMapState = window.debriefMapState || (window.debriefMapState = {
  inlineMap: null,
  modalMap: null,
  markers: { inline: {}, modal: {} },
  coords: [],
  efforts: {},
  currentRide: null
});

function getAthleteWeightKg() {
  const w = Number(window.ATHLETE_WEIGHT_KG || window.coachAnaState?.weightKg || 86.5);
  return Number.isFinite(w) && w > 0 ? w : 86.5;
}

function buildEffortPopupHtml(pin) {
  const wattsText = Number.isFinite(pin.watts) ? `${Math.round(pin.watts)} W` : "n/a";
  const wkgText = Number.isFinite(pin.wkg) ? `${pin.wkg.toFixed(2)} W/kg` : "n/a";
  const distText = Number.isFinite(pin.distanceKm) ? `${pin.distanceKm.toFixed(2)} km` : "n/a";
  const idxText = Number.isInteger(pin.streamIndex) ? `#${pin.streamIndex}` : "n/a";
  return `
    <div style="min-width:165px; font-size:12px; line-height:1.45;">
      <strong>${pin.label}</strong><br/>
      Power: <b>${wattsText}</b> (${wkgText})<br/>
      Distance: <b>${distText}</b><br/>
      Stream index: <b>${idxText}</b>
    </div>
  `;
}

function spreadOrClusterPins(pins, zoom = 14, minDeg = 0.00035) {
  if (zoom < 13) {
    const clusters = [];
    pins.forEach(pin => {
      const existing = clusters.find(c => Math.hypot(c.latlng[0] - pin.latlng[0], c.latlng[1] - pin.latlng[1]) < minDeg * 4);
      if (existing) {
        existing.items.push(pin);
      } else {
        clusters.push({ latlng: [...pin.latlng], items: [pin] });
      }
    });
    return clusters.map(c => {
      if (c.items.length === 1) return { ...c.items[0], isCluster: false };
      return {
        key: `cluster-${c.items.map(i => i.key).join("-")}`,
        latlng: c.latlng,
        color: "#a855f7",
        label: `${c.items.length} pins (${c.items.map(i => i.label).join(", ")})`,
        isCluster: true,
        items: c.items
      };
    });
  }

  const placed = [];
  return pins.map(pin => {
    let [lat, lng] = pin.latlng;
    let ring = 0;
    while (placed.some(p => Math.hypot(p[0] - lat, p[1] - lng) < minDeg)) {
      ring += 1;
      const angle = ring * 2.39996;
      const radius = minDeg * Math.sqrt(ring);
      lat = pin.latlng[0] + Math.sin(angle) * radius;
      lng = pin.latlng[1] + Math.cos(angle) * radius;
    }
    placed.push([lat, lng]);
    return { ...pin, latlng: [lat, lng], isCluster: false };
  });
}

function mountLeafletInstance(containerId, existing, mapKey, coords, rawPins) {
  const el = document.getElementById(containerId);
  if (!el || typeof L === "undefined") return existing;

  if (existing) existing.remove();
  debriefMapState.markers[mapKey] = {};

  const map = L.map(el, { preferCanvas: true, zoomControl: true });
  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19,
    attribution: "&copy; OpenStreetMap"
  }).addTo(map);

  const group = L.layerGroup().addTo(map);
  if (coords.length > 1) {
    const line = L.polyline(coords, { color: "#38bdf8", weight: 4 }).addTo(group);
    map.fitBounds(line.getBounds(), { padding: [20, 20] });
  } else if (coords.length === 1) {
    map.setView(coords[0], 13);
  }

  const drawMarkers = () => {
    group.clearLayers();
    if (coords.length > 1) {
      L.polyline(coords, { color: "#38bdf8", weight: 4 }).addTo(group);
    }
    const zoom = map.getZoom() || 14;
    const entries = spreadOrClusterPins(rawPins, zoom);

    entries.forEach(entry => {
      if (entry.isCluster) {
        const icon = L.divIcon({
          className: "debrief-cluster-badge",
          html: `<div style="background:#7e22ce;color:#fff;border:2px solid #0b1120;border-radius:999px;padding:2px 7px;font-size:11px;font-weight:700;white-space:nowrap;">${entry.items.length}</div>`,
          iconSize: [28, 22],
          iconAnchor: [14, 11]
        });
        const m = L.marker(entry.latlng, { icon }).addTo(group);
        m.bindTooltip(entry.label, { direction: "top" });
        m.on("click", () => map.flyTo(entry.latlng, 15));
      } else {
        const marker = L.circleMarker(entry.latlng, {
          radius: 7,
          color: "#0b1120",
          weight: 2,
          fillColor: entry.color || "#f59e0b",
          fillOpacity: 1
        }).addTo(group);
        marker.bindTooltip(entry.label, { direction: "top" });
        marker.bindPopup(buildEffortPopupHtml(entry));
        marker.on("click", () => {
          map.flyTo(entry.latlng, 15);
          marker.openPopup();
          if (entry.effortKey) setActiveEffortPill(entry.effortKey);
        });
        if (entry.key) debriefMapState.markers[mapKey][entry.key] = marker;
      }
    });
  };

  drawMarkers();
  map.on("zoomend", drawMarkers);
  setTimeout(() => map.invalidateSize(), 60);
  return map;
}

function setActiveEffortPill(key) {
  document.querySelectorAll(".effort-jump-pill").forEach(btn => {
    btn.classList.toggle("active", btn.dataset.effort === key);
  });
}

function normalizeDebriefLatLngs(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (let i = 0; i < raw.length; i++) {
    const pt = raw[i];
    if (Array.isArray(pt) && pt.length >= 2) {
      const lat = Number(pt[0]);
      const lng = Number(pt[1]);
      if (Number.isFinite(lat) && Number.isFinite(lng) && !(lat === 0 && lng === 0)) {
        out.push([lat, lng]);
      }
    } else if (pt && typeof pt === "object") {
      const lat = Number(pt.lat ?? pt.latitude);
      const lng = Number(pt.lng ?? pt.lon ?? pt.longitude);
      if (Number.isFinite(lat) && Number.isFinite(lng) && !(lat === 0 && lng === 0)) {
        out.push([lat, lng]);
      }
    }
  }
  return out;
}

function ensureDebriefMapPopoutButton() {
  const wrap = document.getElementById("debriefMapWrap");
  if (!wrap) return;
  let btn = document.getElementById("debriefMapPopoutBtn");
  if (!btn) {
    btn = document.createElement("button");
    btn.id = "debriefMapPopoutBtn";
    btn.type = "button";
    btn.textContent = "Pop out ⤢";
    btn.style.cssText = "background:#0f172a;color:#38bdf8;border:1px solid #334155;border-radius:8px;padding:4px 10px;font-size:12px;font-weight:600;cursor:pointer;margin-left:auto;";
    btn.addEventListener("click", () => openDebriefMapModal(true));
    const header = wrap.querySelector(".debrief-map-header") || wrap.firstElementChild;
    if (header && header.id !== "debriefMapCanvas") {
      header.appendChild(btn);
    } else {
      const bar = document.createElement("div");
      bar.className = "debrief-map-header";
      bar.style.cssText = "display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px;flex-wrap:wrap;";
      bar.appendChild(btn);
      wrap.insertBefore(bar, wrap.firstChild);
    }
  }
}

function renderDebriefRouteMap(ride) {
  ensureDebriefMapPopoutButton();
  debriefMapState.currentRide = ride || debriefMapState.currentRide;
  const baseRide = debriefMapState.currentRide || {};
  const cachedStreams = (baseRide.id && window.__icuStreamCache && window.__icuStreamCache[baseRide.id]) || null;
  const streamLatLngs = cachedStreams ? (cachedStreams.latlng || cachedStreams.latlngs || []) : [];
  const rawLatLngs = (Array.isArray(baseRide.latlngs) && baseRide.latlngs.length)
    ? baseRide.latlngs
    : (Array.isArray(baseRide.latlng) && baseRide.latlng.length)
      ? baseRide.latlng
      : streamLatLngs;

  const activeRide = {
    ...baseRide,
    latlngs: rawLatLngs,
    distance_km_stream: (Array.isArray(baseRide.distance_km_stream) && baseRide.distance_km_stream.length)
      ? baseRide.distance_km_stream
      : (cachedStreams?.distance_km || cachedStreams?.distance || []),
    watts_stream: (Array.isArray(baseRide.watts_stream) && baseRide.watts_stream.length)
      ? baseRide.watts_stream
      : (cachedStreams?.watts || [])
  };

  const coords = normalizeDebriefLatLngs(activeRide.latlngs);
  debriefMapState.coords = coords;

  const weightKg = getAthleteWeightKg();
  const distancesKm = Array.isArray(activeRide.distance_km_stream) ? activeRide.distance_km_stream : [];
  const wattsStream = Array.isArray(activeRide.watts_stream) ? activeRide.watts_stream : [];

  const pins = [];
  if (coords.length) {
    const startIdx = 0;
    const endIdx = coords.length - 1;
    pins.push({
      key: "start",
      latlng: coords[startIdx],
      label: "Start",
      color: "#22c55e",
      watts: wattsStream[startIdx],
      wkg: Number.isFinite(wattsStream[startIdx]) ? wattsStream[startIdx] / weightKg : NaN,
      distanceKm: distancesKm[startIdx] ?? 0,
      streamIndex: startIdx
    });
    pins.push({
      key: "finish",
      latlng: coords[endIdx],
      label: "Finish",
      color: "#ef4444",
      watts: wattsStream[endIdx],
      wkg: Number.isFinite(wattsStream[endIdx]) ? wattsStream[endIdx] / weightKg : NaN,
      distanceKm: distancesKm[endIdx] ?? activeRide.distance_km,
      streamIndex: endIdx
    });

    ["5s", "1m", "5m", "20m"].forEach((k, i) => {
      const idxRaw = activeRide.best_effort_indices?.[k];
      const idx = Number.isInteger(idxRaw) && coords[idxRaw]
        ? idxRaw
        : Math.min(coords.length - 1, Math.floor(((i + 1) / 5) * coords.length));
      const watts = activeRide.best_efforts_watts?.[k] ?? wattsStream[idx];
      const pin = {
        key: `effort-${k}`,
        effortKey: k,
        latlng: coords[idx],
        label: `${k} peak`,
        color: "#f59e0b",
        watts,
        wkg: Number.isFinite(watts) ? watts / weightKg : NaN,
        distanceKm: distancesKm[idx],
        streamIndex: idx
      };
      debriefMapState.efforts[k] = pin;
      pins.push(pin);
    });
  }

  debriefMapState.inlineMap = mountLeafletInstance("debriefMapCanvas", debriefMapState.inlineMap, "inline", coords, pins);
  if (document.getElementById("debriefMapModal")?.style.display === "flex") {
    debriefMapState.modalMap = mountLeafletInstance("debriefMapModalCanvas", debriefMapState.modalMap, "modal", coords, pins);
  }
}

function jumpDebriefMapEffort(key) {
  const pin = debriefMapState.efforts[key];
  setActiveEffortPill(key);
  if (!pin?.latlng) return;

  [
    [debriefMapState.inlineMap, debriefMapState.markers.inline[`effort-${key}`]],
    [debriefMapState.modalMap, debriefMapState.markers.modal[`effort-${key}`]]
  ].forEach(([map, marker]) => {
    if (!map) return;
    map.flyTo(pin.latlng, 15);
    if (marker) marker.openPopup();
  });
}

function openDebriefMapModal(open) {
  const modal = document.getElementById("debriefMapModal");
  if (!modal) return;
  modal.style.display = open ? "flex" : "none";
  if (open) {
    renderDebriefRouteMap(getSelectedDebriefRide());
    setTimeout(() => {
      if (debriefMapState.modalMap) debriefMapState.modalMap.invalidateSize();
    }, 100);
  }
}

document.addEventListener("keydown", e => {
  if (e.key === "Escape") openDebriefMapModal(false);
});
[debriefMapState.inlineMap, debriefMapState.modalMap].forEach((map, idx) => {
    if (!map) return;
    const mapKey = idx === 0 ? "inline" : "modal";
    map.flyTo(pin.latlng, 15);
    const marker = debriefMapState.markers[mapKey]?.[`effort-${key}`];
    if (marker && typeof marker.openPopup === "function") marker.openPopup();
  });
}

function closeDebriefMapModal() {
  const modal = document.getElementById("debriefMapModal");
  if (modal) modal.style.display = "none";
  if (debriefMapState.modalMap) {
    debriefMapState.modalMap.remove();
    debriefMapState.modalMap = null;
  }
}

function openDebriefMapModal(forceRender = false) {
  const modal = document.getElementById("debriefMapModal");
  if (!modal) return;
  modal.style.display = "flex";
  if (forceRender || !debriefMapState.modalMap) {
    renderDebriefRouteMap(debriefMapState.currentRide);
  } else {
    setTimeout(() => debriefMapState.modalMap?.invalidateSize(), 60);
  }
}
