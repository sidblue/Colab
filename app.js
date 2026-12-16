if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("./sw.js?v=396").then(reg => reg.update()).catch(() => {});
    }

    window.addEventListener("error", function (e) {
      const msg = e && e.message ? String(e.message) : "";
      if (msg) showError("Script error: " + msg);
    });

    // ============================================================
    // CONFIG & STATE
    // ============================================================
    const DEFAULT_FTP = 280;
    const TARGET_WEIGHT = 78.0;
    const TARGET_4M_WKG = 5.0;
    const MAX_PAGE_IDX = 4;

    let currentPageIdx = 0;
    let cachedWellness = [];
    let cachedRides = [];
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
        const ftp = getEffectiveFtp();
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
            // Ensure Karoo-safe explicit wattage suffix on percentage lines if missing
            desc = desc.split("\n").map(line => {
              const trimmed = line.trim();
              if (!trimmed.startsWith("-")) return trimmed;
              if (/\d+w\b/i.test(trimmed)) return trimmed;
              return `${trimmed} ${ftp}w`;
            }).join("\n");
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

    function toggleSettings(forceOpen) {
      const panel = document.getElementById("settingsPanel");
      if (!panel) return;
      panel.classList.toggle("open", typeof forceOpen === "boolean" ? forceOpen : !panel.classList.contains("open"));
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
          // Find closest sample within 15% tolerance if exact second bucket isn't present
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

      // Determine relative strengths & weaknesses vs benchmark curve ratios (relative to eFTP/20m)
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

      const p1200 = getWattsAtDurationFromCurve(curveObj, 1200);
      if (Number.isFinite(p1200) && p1200 > 50 && p1200 < 900) return Math.round(p1200 * 0.95);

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
      const fromCurve = powerCurve?.eftp ?? extractEstimatedFtpFromCurve(powerCurve?.raw || powerCurve);
      if (Number.isFinite(Number(fromCurve)) && Number(fromCurve) > 50) return Math.round(Number(fromCurve));
      try {
        const cached = safeJsonParse(localStorage.getItem("icu_cache_power_curve_42d") || "null");
        const cachedEftp = cached?.eftp ?? extractEstimatedFtpFromCurve(cached?.raw || cached);
        if (Number.isFinite(Number(cachedEftp)) && Number(cachedEftp) > 50) return Math.round(Number(cachedEftp));
      } catch {}
      return null;
    }

    // ============================================================
    // INTERVALS.ICU API FETCHING
    // ============================================================
    async function icuFetch(path, options = {}) {
      const { athleteId, icuKey } = getCreds();
      if (!icuKey) throw new Error("Missing Intervals.icu API key. Tap Keys to configure.");

      const url = `https://intervals.icu/api/v1/athlete/${encodeURIComponent(athleteId)}${path}`;
      const res = await fetch(url, {
        ...options,
        headers: {
          "Authorization": "Basic " + btoa("API_KEY:" + icuKey),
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
          icuFetch(`/activities?oldest=${oldest}&newest=${newest}`),
          icuFetch(`/events?oldest=${newest}&newest=${future}`).catch(() => [])
        ]);

        cachedWellness = Array.isArray(wellness) ? wellness : [];
        cachedRides = (Array.isArray(activities) ? activities : [])
          .filter(a => /Ride|VirtualRide|GravelRide|MountainBikeRide/i.test(a.type || ""))
          .sort((a, b) => String(b.start_date_local || "").localeCompare(String(a.start_date_local || "")));

        cachedAllUpcomingEvents = (Array.isArray(events) ? events : [])
          .sort((a, b) => String(a.start_date_local || "").localeCompare(String(b.start_date_local || "")));
        cachedUpcoming = cachedAllUpcomingEvents
          .filter(e => e.category === "WORKOUT");

        powerCurve = await fetchPowerCurves(42).catch(() => null);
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

    function hydrateCachedData() {
      try {
        cachedWellness = safeJsonParse(localStorage.getItem("icu_cache_wellness") || "[]");
        cachedRides = safeJsonParse(localStorage.getItem("icu_cache_rides") || "[]");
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
      renderYourZonesCard();
      renderNutritionCard();
      drawTrendChart();
      drawDailyLoadChart();
      renderMallorcaRoutes();
      renderLocalAndTopClimbs();
      renderWorkoutBuilderState();
      renderUpcomingWorkouts();
      renderRidesTab();
      render7DayCalendar();
    }


    function renderPowerProfileCard() {
      const host = document.getElementById("powerProfileCard");
      if (!host) return;
      const wt = getLatestWeight();
      const prof = get42dPowerProfile(wt);
      if (!prof || !prof.peaks || !Object.keys(prof.peaks).length) {
        host.innerHTML = "";
        return;
      }

      const order = ["5s", "1m", "4m", "8m", "20m"];
      const validKeys = order.filter(k => prof.peaks[k]);
      const cells = validKeys.map((k, idx) => {
        const p = prof.peaks[k];
        const highlight = k === "4m" ? "color:var(--green);" : "color:var(--text);";
        const borderRight = idx < validKeys.length - 1 ? "border-right:1px solid rgba(51,65,85,0.55);" : "";
        return `
          <div style="padding:7px 4px; text-align:center; ${borderRight}">
            <div class="sub" style="font-size:10.5px;">${escapeHtml(k)}</div>
            <div style="font-size:14px; font-weight:800; ${highlight}">${p.watts}W</div>
            <div class="sub" style="font-size:10.5px;">${p.wkg.toFixed(2)} W/kg</div>
          </div>
        `;
      }).join("");

      const gap = prof.gapTo5Wkg4m;
      const gapBadge = gap
        ? `<span class="sub" style="color:${gap.wkgGap <= 0 ? "var(--green)" : "var(--amber)"}; font-weight:700;">4m 5.0 W/kg Gap: ${gap.wkgGap <= 0 ? "Target Hit!" : "+" + gap.wkgGap.toFixed(2) + " W/kg"}</span>`
        : "";

      host.innerHTML = `
        <div class="card" style="padding:11px 12px;">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:7px;">
            <div class="kpi-label">42-Day Power Curve</div>
            ${gapBadge}
          </div>
          <div style="display:grid; grid-template-columns:repeat(${validKeys.length}, 1fr); background:#0f172a; border:1px solid var(--border); border-radius:10px; overflow:hidden;">
            ${cells}
          </div>
        </div>
      `;
    }

    function renderOverviewKpis() {
      const latest = cachedWellness[cachedWellness.length - 1] || {};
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

      const ftp = getEffectiveFtp();
      const wt = getLatestWeight();
      document.getElementById("ftpKpiVal").textContent = `${ftp}W`;
      document.getElementById("ftpWkgTag").textContent = `${(ftp / wt).toFixed(2)} W/kg`;

      const lastW = [...cachedWellness].reverse().find(w => w.weight > 0);
      document.getElementById("weightVal").textContent = lastW ? `${Number(lastW.weight).toFixed(1)}` : "--";
      document.getElementById("weightTag").textContent = lastW ? `${Math.max(0, lastW.weight - TARGET_WEIGHT).toFixed(1)} kg to ${TARGET_WEIGHT} kg` : `Target ${TARGET_WEIGHT} kg`;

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

      host.innerHTML = `
        <div class="card" style="padding:11px 12px;">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:7px;">
            <div class="kpi-label">Mallorca Climbing Target</div>
            <span class="sub" style="color:var(--accent); font-weight:700;">5.0 W/kg 4-Min Goal</span>
          </div>
          <div style="display:grid; grid-template-columns:repeat(3,1fr); background:#0f172a; border:1px solid var(--border); border-radius:10px; overflow:hidden; text-align:center;">
            <div style="padding:8px 6px; border-right:1px solid rgba(51,65,85,0.55);">
              <div class="sub" style="font-size:11px;">4m @ ${wt.toFixed(1)}kg</div>
              <div style="font-size:15px; font-weight:800; color:var(--green); margin-top:2px;">${target4mW} W</div>
            </div>
            <div style="padding:8px 6px; border-right:1px solid rgba(51,65,85,0.55);">
              <div class="sub" style="font-size:11px;">4m @ 78.0kg</div>
              <div style="font-size:15px; font-weight:800; color:var(--accent); margin-top:2px;">390 W</div>
            </div>
            <div style="padding:8px 6px;">
              <div class="sub" style="font-size:11px;">VO2 Zone</div>
              <div style="font-size:15px; font-weight:800; margin-top:2px;">${Math.round(ftp * 1.12)}–${Math.round(ftp * 1.20)} W</div>
            </div>
          </div>
        </div>

        ${lastRide ? `
          <div class="card" style="padding:11px 12px; cursor:pointer;" onclick="goToPage(3)">
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:3px;">
              <div class="kpi-label">Latest Ride</div>
              <span class="sub">${escapeHtml((lastRide.start_date_local || "").slice(0, 10))}</span>
            </div>
            <div style="display:flex; justify-content:space-between; align-items:baseline; gap:8px; margin-bottom:3px;">
              <div style="font-size:15px; font-weight:800; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHtml(lastRide.name || "Ride")}</div>
              <span class="sub" style="color:var(--accent); font-weight:700; flex-shrink:0;">Debrief ›</span>
            </div>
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

    function renderYourZonesCard() {
      const host = document.getElementById("overviewSnapshotCards");
      if (!host) return;

      let card = document.getElementById("yourZonesCard");
      if (!card) {
        card = document.createElement("div");
        card.id = "yourZonesCard";
        card.className = "card";
        host.appendChild(card);
      }

      const ftp = getEffectiveFtp();
      const defs = getPowerZoneDefs(ftp);
      const activeZones = getActiveSessionZones();

      const rowsHtml = defs.map((z, idx) => {
        const inSession = activeZones.has(z.key);
        return `
          <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; padding:8px 10px; ${idx < defs.length - 1 ? "border-bottom:1px solid var(--border);" : ""} ${inSession ? "background:rgba(56,189,248,0.08);" : ""}">
            <div style="display:flex; align-items:center; gap:9px; min-width:0;">
              <span style="width:3px; height:18px; border-radius:2px; background:${z.color}; flex-shrink:0;"></span>
              <span style="font-size:13px; font-weight:700; color:var(--text); white-space:nowrap;">${escapeHtml(z.key)} · ${escapeHtml(z.name)}</span>
              ${inSession ? `<span style="font-size:10px; font-weight:800; letter-spacing:0.04em; padding:2px 6px; border-radius:5px; background:rgba(56,189,248,0.18); color:var(--accent); white-space:nowrap;">TODAY</span>` : ""}
            </div>
            <span class="sub" style="color:var(--text); font-weight:600; white-space:nowrap;">${escapeHtml(z.range)}</span>
          </div>
        `;
      }).join("");

      card.innerHTML = `
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
          <div class="kpi-label">Power Zones · FTP ${ftp} W</div>
          <span class="sub" style="color:var(--accent); font-weight:700;">Live Targets</span>
        </div>
        <div style="background:#0f172a; border:1px solid var(--border); border-radius:10px; overflow:hidden;">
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
        <div class="card">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
            <div class="kpi-label">78 kg Cut &amp; Fueling Guardrails</div>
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
        const daysHtml = daysArr.map((d, i) => `
          <div style="padding:8px 6px; text-align:center; ${i < daysArr.length - 1 ? "border-right:1px solid rgba(51,65,85,0.55);" : ""}">
            <div class="sub" style="font-size:11px;">${d.slice(5)}</div>
            <div style="font-size:14px; font-weight:800; margin:2px 0;">${Math.round(daily.temperature_2m_max?.[i] ?? 0)}°C</div>
            <div class="sub" style="font-size:10.5px;">Rain ${daily.precipitation_probability_max?.[i] ?? 0}% • ${Math.round(daily.wind_speed_10m_max?.[i] ?? 0)} km/h</div>
          </div>
        `).join("");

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

        if (i % 4 === 0 || i === days.length - 1) {
          ctx.fillStyle = "#94a3b8";
          const lbl = d.date.slice(5);
          const lblW = ctx.measureText(lbl).width;
          const lblX = Math.min(w - padR - lblW, Math.max(padL, x + barW / 2 - lblW / 2));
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
          [39.8408, 3.1286, 4],   // Port d'Alcúdia
          [39.8788, 3.0156, 48],  // Pollença
          [39.8525, 2.9482, 195], // Base of Femenia
          [39.8256, 2.9052, 515], // Coll de Femenia Summit
          [39.8195, 2.8850, 485], // Lluc junction
          [39.7942, 2.9315, 235], // Caimari descent
          [39.7738, 2.9635, 92],  // Campanet
          [39.7695, 3.0228, 28],  // Sa Pobla flat corridor
          [39.8055, 3.0912, 8],   // Muro / Albufera flats
          [39.8408, 3.1286, 4]    // Port d'Alcúdia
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
          [39.8408, 3.1286, 4],   // Port d'Alcúdia
          [39.8745, 3.0992, 5],   // Es Barcares / coastal road
          [39.9068, 3.0815, 6],   // Port de Pollença flat
          [39.9278, 3.1065, 228], // Mirador Es Colomer climb
          [39.9345, 3.1285, 85],  // Cala Figuera dip
          [39.9465, 3.1680, 265], // Formentor ridge climb
          [39.9612, 3.2125, 210], // Cap de Formentor Lighthouse
          [39.9465, 3.1680, 265], // Return ridge
          [39.9068, 3.0815, 6],   // Port de Pollença flat
          [39.8408, 3.1286, 4]    // Port d'Alcúdia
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
          [39.8408, 3.1286, 4],   // Port d'Alcúdia
          [39.7985, 3.0840, 12],  // Parc Natural de s'Albufera
          [39.7358, 3.0562, 85],  // Muro
          [39.6852, 3.0585, 118], // Llubí
          [39.6448, 3.0115, 145], // Sineu
          [39.6135, 3.1125, 112], // Petra square
          [39.6685, 3.1560, 74],  // Santa Margalida
          [39.7545, 3.1540, 18],  // Can Picafort coastal flat
          [39.8050, 3.1180, 6],   // Playa de Muro flat
          [39.8408, 3.1286, 4]    // Port d'Alcúdia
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
          [39.8408, 3.1286, 4],   // Port d'Alcúdia
          [39.7720, 3.0245, 28],  // Sa Pobla flat
          [39.7485, 2.9520, 115], // Selva
          [39.7725, 2.9310, 192], // Caimari base
          [39.8115, 2.8935, 576], // Coll de sa Batalla summit
          [39.8256, 2.9052, 515], // Femenia top
          [39.8525, 2.9482, 195], // Pollença valley descent
          [39.8788, 3.0156, 48],  // Pollença
          [39.8408, 3.1286, 4]    // Port d'Alcúdia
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
          [39.8408, 3.1286, 4],   // Port d'Alcúdia
          [39.7615, 3.1525, 12],  // Can Picafort flat
          [39.7425, 3.2180, 18],  // Son Serra de Marina flat
          [39.7355, 3.2740, 22],  // Colònia de Sant Pere
          [39.7392, 3.3115, 245], // Ermita de Betlem climb
          [39.7355, 3.2740, 22],  // Colònia de Sant Pere
          [39.7180, 3.2250, 88],  // Artà foothills
          [39.7545, 3.1540, 18],  // Can Picafort return
          [39.8408, 3.1286, 4]    // Port d'Alcúdia
        ]
      }
    ];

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

      return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="Coach Ana - Connected Athlete Lab" xmlns="http://www.topografix.com/GPX/1/1">
  <metadata>
    <name>${escapeHtml(route.title)}</name>
    <desc>${escapeHtml(route.meta)}</desc>
  </metadata>
  <trk>
    <name>${escapeHtml(route.title)}</name>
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
        // OSRM GeoJSON returns [lon, lat]
        return coords.map(([lon, lat]) => ({ lat: Number(lat), lon: Number(lon) }));
      } catch {
        return null;
      } finally {
        clearTimeout(timer);
      }
    }

    async function fetchElevationsForCoords(coords) {
      if (!Array.isArray(coords) || !coords.length) return [];
      // Subsample up to 260 points evenly so URL stays compact and fast
      const maxPts = 260;
      const step = Math.max(1, Math.ceil(coords.length / maxPts));
      const sampled = coords.filter((_, i) => i % step === 0 || i === coords.length - 1);

      const elevations = new Array(sampled.length).fill(null);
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
                }
              });
            }
          }
        } catch {}
        clearTimeout(timer);
      }

      return sampled.map((pt, idx) => ({
        lat: pt.lat.toFixed(6),
        lon: pt.lon.toFixed(6),
        ele: (elevations[idx] != null ? elevations[idx] : 10).toFixed(1)
      }));
    }

    async function buildRoadSnappedGpxXml(route) {
      const wps = route.waypoints || [];
      if (wps.length < 2) return buildDetailedGpxXml(route);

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
        return buildDetailedGpxXml(route);
      }

      const ptsWithEle = await fetchElevationsForCoords(roadPts);
      const startMs = Date.UTC(2027, 3, 26, 8, 30, 0);
      const trkptsXml = ptsWithEle.map((p, idx) => {
        const ts = new Date(startMs + idx * 12000).toISOString();
        return `      <trkpt lat="${p.lat}" lon="${p.lon}"><ele>${p.ele}</ele><time>${ts}</time></trkpt>`;
      }).join("\n");

      return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="Coach Ana - Road Routed GPX" xmlns="http://www.topografix.com/GPX/1/1">
  <metadata>
    <name>${escapeHtml(route.title)}</name>
    <desc>${escapeHtml(route.meta + " (Road-routed track)")}</desc>
  </metadata>
  <trk>
    <name>${escapeHtml(route.title)}</name>
    <type>cycling</type>
    <trkseg>
${trkptsXml}
    </trkseg>
  </trk>
</gpx>`;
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

      const xml = await buildRoadSnappedGpxXml(route);
      const fileName = `${route.id}_mallorca_${route.distKm}km.gpx`;

      try {
        lastParsedGpx = parseGpxXml(xml, fileName);
      } catch {}

      const blob = new Blob([xml], { type: "application/gpx+xml;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1500);

      if (typeof setStatus === "function") {
        setStatus(`Exported ${fileName}`);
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

    function renderMallorcaRoutes() {
      const mCard = document.getElementById("mallorcaPlanCard");
      if (!mCard) return;

      mCard.innerHTML = `
        <div class="card">
          <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:8px;">
            <div>
              <div class="kpi-label">Mallorca Camp Routes (&lt;80 km)</div>
              <div class="sub" style="font-size:11px;">Port d'Alcúdia • Hill &amp; Flat Mix</div>
            </div>
            <button type="button" class="secondary" style="padding:5px 10px; font-size:11px; border-radius:7px; color:var(--accent); border-color:rgba(56,189,248,0.45); flex-shrink:0;" onclick="exportAllMallorcaRoutesGpx()">Export All GPX</button>
          </div>
          ${MALLORCA_CAMP_ROUTES.map((r, idx) => `
            <div class="climb-pill" style="cursor:pointer; ${idx === MALLORCA_CAMP_ROUTES.length - 1 ? "margin-bottom:0;" : ""}" onclick="simulateMallorcaRoute('${escapeHtml(r.id)}')">
              <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:8px;">
                <div style="min-width:0; flex:1;">
                  <strong>${escapeHtml(r.title)}</strong>
                  <div class="sub" style="margin-top:2px;">${escapeHtml(r.meta)}</div>
                </div>
                <button type="button" class="secondary" style="padding:4px 9px; font-size:11px; border-radius:6px; color:var(--green); border-color:rgba(34,197,94,0.45); flex-shrink:0; white-space:nowrap;" onclick="exportMallorcaRouteGpx('${escapeHtml(r.id)}', event)">GPX ↓</button>
              </div>
            </div>
          `).join("")}
        </div>
      `;
    }

    // ============================================================
    // GEMINI AI COACH (UNIFIED BRIEF, CHAT & RIDE REVIEW)
    // ============================================================
    const GEMINI_MODELS = ["gemini-3.8-flash", "gemini-3.5-flash-lite", "gemini-4-hydrogen"];

    async function callGemini(promptText) {
      const { geminiKey } = getCreds();
      if (!geminiKey) throw new Error("Missing Gemini API key. Tap Keys to configure.");

      let lastErr = null;
      for (const model of GEMINI_MODELS) {
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(geminiKey)}`;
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

      return `Athlete Profile & Telemetry:
- Today's Local Date: ${todayStr} (always check ride dates against ${todayStr}—never call a ride from ${todayStr} "yesterday's ride").
- Coach Persona: Ana coaching a 51yo road cyclist (eFTP ${ftp}W, current weight ${wt.toFixed(1)}kg, target ${TARGET_WEIGHT}kg, goal: 5.0 W/kg 4-min climbing power for Mallorca).
- Wellness: CTL ${Math.round(latest.ctl || 0)}, ATL ${Math.round(latest.atl || 0)}, TSB ${Math.round((latest.ctl || 0) - (latest.atl || 0))}, Sleep ${latest.sleepSecs ? fmtSleep(latest.sleepSecs) : "N/A"}, HRV ${latest.hrv || "N/A"}ms, RHR ${latest.restingHR || "N/A"}bpm.
- Manual Feel: ${selectedFeelScore ? selectedFeelScore + "/10 (" + getFeelLabel(selectedFeelScore) + ")" : "Not set"} • Rest Day Override Today: ${restOverrideToday ? "YES" : "NO"}.${pdcLine}${archiveLine}${climbSimLine}${gpxLine}${periodizationLine}${upcomingLine}
- Recent Rides:
${recentRidesSummary || "None"}`;
    }

    function getTodayScheduledContext() {
      const todayStr = isoDate(0);
      const todayEvents = (cachedUpcoming || []).filter(e => String(e.start_date_local || "").startsWith(todayStr));
      const isRestScheduled = todayEvents.some(e => /rest|recovery\s*day|off/i.test(`${e.name || ""} ${e.description || ""}`));
      return { todayStr, todayEvents, isRestScheduled };
    }

    function evaluateReadinessFlags() {
      const latest = cachedWellness[cachedWellness.length - 1] || {};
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
        out.textContent = localStorage.getItem("icu_cached_brief");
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

Write a clear, punchy daily brief (around 130–170 words) as Ana: state today's call, give a proper debrief of today's ride if one was done today, and give one 78 kg fueling/climbing cue.`;
        const reply = await callGemini(prompt);
        out.textContent = reply;
        localStorage.setItem("icu_cached_brief", reply);
        localStorage.setItem("icu_brief_date", todayStr);
        localStorage.setItem("icu_brief_sig", currentSig);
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
        renderYourZonesCard();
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

        const wantsScheduleUpdate = /7[-\s]?day|week\s*plan|plan\s*(my|the)\s*week|update\s*(my|the)?\s*(calendar|plan|schedule)|move\s*(today|tomorrow|monday|tuesday|wednesday|thursday|friday|saturday|sunday)|swap\s*(days|workouts)|reschedule|adjust\s*(my|the)?\s*(week|plan|calendar)|recommend\s*a\s*7/i.test(q);
        const scheduleJsonInstruction = wantsScheduleUpdate
          ? `\nCALENDAR SYNC RULE: Because the athlete is asking about their 7-day plan or schedule changes, AFTER your concise coaching response, append a valid JSON array wrapped in <PLAN_JSON>...</PLAN_JSON> tags containing all 7 days starting ${isoDate(0)}. Each object must have: {"date":"YYYY-MM-DD","title":"Session Name","isRest":false,"durationMins":60,"targetTSS":55,"rationale":"Short reason","description":"- 15m 60% ${getEffectiveFtp()}w\n- 3x4m 112% ${getEffectiveFtp()}w\n- 10m 55% ${getEffectiveFtp()}w"}. For rest days set "isRest":true, "durationMins":0, "targetTSS":0, "description":"".`
          : "";

        const prompt = `${buildAthleteSnapshot()}${modeNote}${pdcInstruction}${scheduleJsonInstruction}

Athlete question: ${q}

Respond directly as Ana, a sharp road cycling coach. Keep it concise, specific with numbers, and actionable.`;
        const rawReply = await callGemini(prompt);
        const parsedReply = extractAndApplyCoachPlanJson(rawReply);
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

    function extractAndApplyCoachPlanJson(rawText) {
      if (!rawText || typeof rawText !== "string") return { cleanText: "", updatedCount: 0 };
      const match = rawText.match(/<PLAN_JSON>([\s\S]*?)<\/PLAN_JSON>/i);
      if (!match) return { cleanText: rawText.trim(), updatedCount: 0 };

      const cleanText = rawText.replace(/<PLAN_JSON>[\s\S]*?<\/PLAN_JSON>/gi, "").trim();
      let jsonStr = match[1].trim().replace(/^```(?:json)?/i, "").replace(/```$/i, "").trim();
      const parsed = safeJsonParse(jsonStr, null);
      if (Array.isArray(parsed) && parsed.length) {
        PlanStore.saveDays(parsed);
        return {
          cleanText: `${cleanText}\n\n✓ 7-Day Calendar updated (${parsed.length} days synced).`,
          updatedCount: parsed.length
        };
      }
      return { cleanText, updatedCount: 0 };
    }

    async function generateCoach7DayPlan(fromCalendarTab = false) {
      const btnCoach = document.getElementById("gen7DayCoachBtn");
      const btnCal = document.getElementById("calAskCoachPlanBtn");
      if (btnCoach) { btnCoach.disabled = true; btnCoach.textContent = "Planning..."; }
      if (btnCal) { btnCal.disabled = true; btnCal.textContent = "Planning..."; }
      setStatus("Coach Ana is building your 7-day plan...");
      showError("");

      try {
        const ftp = getEffectiveFtp();
        const startStr = isoDate(0);
        const prompt = `${buildAthleteSnapshot()}

Task: Build a tailored 7-day cycling training plan starting ${startStr} through ${isoDate(6)}.
Rules:
1. Respect any [COMPLETED] rides or [SCHEDULED IN ICU] workouts already on the calendar unless adjustment is clearly needed, and fill/optimize the remaining days around my current CTL/ATL/TSB, readiness, and 4-min Mallorca climbing goal.
2. First write a brief 3-4 bullet coaching overview explaining the focus of this 7-day block.
3. Then output a valid JSON array of all 7 days wrapped strictly in <PLAN_JSON>...</PLAN_JSON> tags.
Each day object must follow this exact schema:
{"date":"YYYY-MM-DD","title":"Workout Title","isRest":false,"durationMins":60,"targetTSS":55,"rationale":"Why this session fits today","description":"- 15m 60% ${ftp}w\n- 4x4m 110% ${ftp}w\n- 3m 50% ${ftp}w\n- 10m 55% ${ftp}w"}
For Rest days set "isRest":true, "durationMins":0, "targetTSS":0, "description":"".`;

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
      return cachedRides[0];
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

      const ftp = getEffectiveFtp();
      const wt = getLatestWeight();
      const durStr = fmtDur(ride.moving_time);
      const distKm = ((ride.distance || 0) / 1000).toFixed(1);
      const elevM = Math.round(ride.total_elevation_gain || 0);
      const npW = Math.round(ride.icu_weighted_avg_watts || ride.average_watts || 0);
      const avgW = Math.round(ride.average_watts || 0);
      const avgHr = Math.round(ride.average_heartrate || 0);
      const maxHr = Math.round(ride.max_heartrate || 0);
      const load = Math.round(ride.icu_training_load || 0);
      const ifVal = ftp > 0 && npW > 0 ? (npW / ftp).toFixed(2) : "N/A";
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
        if (inlineOut) inlineOut.textContent = reply;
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
            ${m.role === "Ana" ? `<button type="button" data-chat-speak-idx="${idx}" class="secondary ${anaSpeechActiveTarget === `chat_${idx}` || anaSpeechActiveTarget === `chat_${idx}_loading` ? "speaking-stop" : ""}" style="padding:3px 8px; font-size:11px; border-radius:6px;" onclick="speakChatReply(${idx})">${anaSpeechActiveTarget === `chat_${idx}` || anaSpeechActiveTarget === `chat_${idx}_loading` ? "Stop" : "Listen"}</button>` : ""}
          </div>
          <div style="white-space:pre-wrap; line-height:1.5;">${escapeHtml(m.text)}</div>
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
      const ftp = getEffectiveFtp();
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

    function applyWorkoutPreset(goalText) {
      const goalInput = document.getElementById("workoutGoal");
      if (goalInput) goalInput.value = goalText;
    }

    async function generateWorkout() {
      const ftp = getEffectiveFtp();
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
        const prompt = `Create an Intervals.icu text workout for a cyclist with FTP ${ftp}W.${phaseCtx} Goal: ${goal}. Target duration: ~${mins} minutes. Output ONLY valid Intervals.icu workout builder lines using % or W grouped under Warmup, Main Set, Cooldown. No markdown code fences.`;
        const steps = await callGemini(prompt);
        stepsEl.value = steps.replace(/```[a-z]*\n?/gi, "").trim();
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
        const ftp = getEffectiveFtp();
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
        const ifVal = npW > 0 && ftp > 0 ? (npW / ftp) : null;
        const viVal = npW > 0 && avgW > 0 ? (npW / avgW) : null;
        const kjWork = activeRide.icu_joules
          ? Math.round(activeRide.icu_joules / 1000)
          : (avgW > 0 && activeRide.moving_time > 0 ? Math.round((avgW * activeRide.moving_time) / 1000) : null);
        const stravaId = activeRide.strava_id || (activeRide.external_id && /^\d+$/.test(String(activeRide.external_id)) ? activeRide.external_id : null);

        if (cardLabel) cardLabel.textContent = isLatest ? "Ride Debrief · Latest Ride" : "Ride Debrief · Selected Ride";
        if (titleEl) titleEl.textContent = activeRide.name || "Ride";
        if (metaEl) {
          metaEl.innerHTML = `${escapeHtml(dateStr)}${startTimeStr ? " at " + escapeHtml(startTimeStr) : ""} • ${escapeHtml(activeRide.type || "Ride")}${stravaId ? ` • <a href="https://www.strava.com/activities/${escapeHtml(String(stravaId))}" target="_blank" rel="noopener" style="color:var(--amber); font-weight:700;">View on Strava ↗</a>` : ""}`;
        }

        if (metricsEl) {
          metricsEl.innerHTML = `
            <div style="padding:8px 8px; border-right:1px solid rgba(51,65,85,0.55); border-bottom:1px solid rgba(51,65,85,0.55); text-align:left;">
              <div style="font-size:15px; font-weight:800; color:var(--text); line-height:1.2;">${durStr}</div>
              <div class="sub" style="font-size:11px; margin-top:2px;">Time${avgSpdKmh > 0 ? " • " + avgSpdKmh.toFixed(1) + " km/h" : ""}</div>
            </div>
            <div style="padding:8px 8px; border-right:1px solid rgba(51,65,85,0.55); border-bottom:1px solid rgba(51,65,85,0.55); text-align:left;">
              <div style="font-size:15px; font-weight:800; color:var(--text); line-height:1.2;">${distKm.toFixed(1)} km</div>
              <div class="sub" style="font-size:11px; margin-top:2px;">Dist${kjWork != null ? " • " + kjWork + " kJ" : ""}</div>
            </div>
            <div style="padding:8px 8px; border-bottom:1px solid rgba(51,65,85,0.55); text-align:left;">
              <div style="font-size:15px; font-weight:800; color:var(--green); line-height:1.2;">${elevM} m</div>
              <div class="sub" style="font-size:11px; margin-top:2px;">Climb${distKm > 0.5 ? " • " + Math.round(elevM / distKm) + " m/km" : ""}</div>
            </div>
            <div style="padding:8px 8px; border-right:1px solid rgba(51,65,85,0.55); text-align:left;">
              <div style="font-size:15px; font-weight:800; color:var(--accent); line-height:1.2;">${npW > 0 ? npW + " W" : "--"}</div>
              <div class="sub" style="font-size:11px; margin-top:2px;">NP${avgW > 0 ? " • Avg " + avgW + "W" : ""}</div>
            </div>
            <div style="padding:8px 8px; border-right:1px solid rgba(51,65,85,0.55); text-align:left;">
              <div style="font-size:15px; font-weight:800; color:var(--text); line-height:1.2;">${wkg} W/kg</div>
              <div class="sub" style="font-size:11px; margin-top:2px;">${ifVal != null ? "IF " + ifVal.toFixed(2) : "IF --"}${viVal != null ? " • VI " + viVal.toFixed(2) : ""}</div>
            </div>
            <div style="padding:8px 8px; text-align:left;">
              <div style="font-size:15px; font-weight:800; color:var(--amber); line-height:1.2;">${load} TSS</div>
              <div class="sub" style="font-size:11px; margin-top:2px;">Load${avgHr > 0 ? " • " + avgHr + " bpm" : ""}</div>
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
            pills.push(`<span style="background:#0f172a; border:1px solid var(--border); border-radius:999px; padding:4px 9px; font-size:11px; font-weight:700; color:${stimColor};">Stimulus: ${stimLabel}</span>`);
          }
          if (viVal != null) {
            const paceTag = viVal <= 1.05 ? "Steady Pacing" : (viVal <= 1.12 ? "Moderate Surge" : "Punchy / Variable");
            pills.push(`<span style="background:#0f172a; border:1px solid var(--border); border-radius:999px; padding:4px 9px; font-size:11px; font-weight:700; color:var(--text);">Pacing: ${paceTag} (VI ${viVal.toFixed(2)})</span>`);
          }
          if (avgW > 0 && avgHr > 0) {
            const ef = (npW / avgHr).toFixed(2);
            pills.push(`<span style="background:#0f172a; border:1px solid var(--border); border-radius:999px; padding:4px 9px; font-size:11px; font-weight:700; color:var(--accent);">EF: ${ef} W/bpm</span>`);
          }
          if (kjWork != null && kjWork > 0) {
            const estCarbG = Math.round(kjWork * 0.14);
            pills.push(`<span style="background:#0f172a; border:1px solid var(--border); border-radius:999px; padding:4px 9px; font-size:11px; font-weight:700; color:var(--green);">Refuel ~${estCarbG}g carbs</span>`);
          }
          insightsEl.innerHTML = pills.join("");
        }

        renderLastRidePowerZones(activeRide);
      }

      const list = document.getElementById("ridesList");
      if (!list) return;
      if (!cachedRides.length) {
        list.textContent = "No rides recorded in the last 14 days.";
        return;
      }

      const activeIdStr = activeRide ? String(activeRide.id) : "";
      list.innerHTML = cachedRides.slice(0, 14).map(r => {
        const isSelected = String(r.id) === activeIdStr;
        const stravaId = r.strava_id || (r.external_id && /^\d+$/.test(String(r.external_id)) ? r.external_id : null);
        const rowNp = Math.round(r.icu_weighted_avg_watts || r.average_watts || 0);
        const rowTss = Math.round(r.icu_training_load || 0);
        return `
          <div class="ride-row" style="padding:8px 0; ${isSelected ? "background:rgba(56,189,248,0.09); margin:0 -8px; padding:8px 8px; border-radius:8px; border-bottom-color:transparent;" : ""}" onclick="selectDebriefRide('${escapeHtml(String(r.id))}')">
            <div style="min-width:0; flex:1;">
              <div style="display:flex; justify-content:space-between; align-items:baseline; gap:8px;">
                <div style="font-weight:700; font-size:13.5px; color:${isSelected ? "var(--accent)" : "var(--text)"}; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">
                  ${isSelected ? "▶ " : ""}${escapeHtml(r.name || "Ride")}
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
                  ${stravaId ? `<a href="https://www.strava.com/activities/${escapeHtml(String(stravaId))}" target="_blank" rel="noopener" onclick="event.stopPropagation()" class="sub" style="font-size:11px; color:var(--amber); font-weight:700; text-decoration:none;">Strava ↗</a>` : ""}
                  <a href="#" onclick="event.preventDefault(); event.stopPropagation(); analyzeRideClimb('${escapeHtml(String(r.id))}')" class="sub" style="font-size:11px; color:var(--green); font-weight:700; text-decoration:none;">Climb →</a>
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
        summary.textContent = vals.slice(0, 4).map((v, i) => `${labels[i]} ${Math.round((v / total) * 100)}%`).join(" · ");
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
        out.textContent = analysisText;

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
      const ftp = getEffectiveFtp();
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
      renderYourZonesCard();
      generateDailyBrief(true);
    }

    function toggleRestOverrideToday(checked) {
      restOverrideToday = Boolean(checked);
      localStorage.setItem("icu_rest_override_date", isoDate(0));
      localStorage.setItem("icu_rest_override_val", restOverrideToday ? "1" : "0");
      renderFeedbackWidget();
      renderYourZonesCard();
      render7DayCalendar();
      generateDailyBrief(true);
    }

    function refresh7DayPlan() {
      restOverrideToday =
        localStorage.getItem("icu_rest_override_date") === isoDate(0) &&
        localStorage.getItem("icu_rest_override_val") === "1";
      renderFeedbackWidget();
      renderYourZonesCard();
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
                  prebuiltVoiceConfig: {
                    voiceName: ANA_GEMINI_VOICE
                  }
                }
              }
            }
          })
        });
        if (!res.ok) return null;
        const data = await res.json();
        const parts = data?.candidates?.[0]?.content?.parts || [];
        const audioPart = parts.find(p => p.inlineData && p.inlineData.data);
        if (!audioPart) return null;
        return {
          model,
          base64: audioPart.inlineData.data,
          mimeType: audioPart.inlineData.mimeType || "audio/wav"
        };
      } catch {
        return null;
      } finally {
        clearTimeout(timer);
      }
    }

    async function synthesizeWithGeminiTts(phrase) {
      const { geminiKey } = getCreds();
      if (!geminiKey) return null;

      if (anaTtsMemoryCache.has(phrase)) {
        return anaTtsMemoryCache.get(phrase);
      }
      if (anaTtsInflight.has(phrase)) {
        return anaTtsInflight.get(phrase);
      }

      const task = (async () => {
        if (preferredTtsModel) {
          const hit = await fetchSingleTtsModel(preferredTtsModel, phrase, geminiKey, 12000);
          if (hit) {
            anaTtsMemoryCache.set(phrase, hit);
            return hit;
          }
          preferredTtsModel = "";
          localStorage.removeItem("ana_preferred_tts_model");
        }

        try {
          const winner = await Promise.any(
            GEMINI_TTS_MODELS.map(async m => {
              const r = await fetchSingleTtsModel(m, phrase, geminiKey, 12000);
              if (!r) throw new Error("no audio");
              return r;
            })
          );
          if (winner) {
            preferredTtsModel = winner.model;
            localStorage.setItem("ana_preferred_tts_model", winner.model);
            anaTtsMemoryCache.set(phrase, winner);
            return winner;
          }
        } catch {}

        return null;
      })();

      anaTtsInflight.set(phrase, task);
      try {
        return await task;
      } finally {
        anaTtsInflight.delete(phrase);
      }
    }

    function speakBrowserFallback(phrase, opts = {}) {
      if (!phrase || typeof window === "undefined" || !("speechSynthesis" in window)) return false;
      try {
        const synth = window.speechSynthesis;
        if (synth.paused && typeof synth.resume === "function") synth.resume();
        if (opts.cancelFirst !== false) synth.cancel();

        const utter = new SpeechSynthesisUtterance(phrase);
        utter.rate = opts.rate || 0.99;
        utter.pitch = opts.pitch || 1.02;
        utter.volume = 1.0;

        const voices = synth.getVoices ? synth.getVoices() : [];
        const preferred =
          voices.find(v => /en-GB/i.test(v.lang) && /natural|neural|female|kate|serena|sonia|libby|google uk english female/i.test(v.name)) ||
          voices.find(v => /natural|neural|female/i.test(v.name)) ||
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

    function playAudioBlob(audioObj, phrase, target, seq) {
      if (seq !== anaSpeechSeq) return;
      const blob = base64ToBlob(audioObj.base64, audioObj.mimeType);
      anaAudioUrl = URL.createObjectURL(blob);
      anaAudioPlayer = new Audio(anaAudioUrl);
      anaSpeechActiveTarget = target || null;
      updateSpeechButtonsUI();

      anaAudioPlayer.onended = () => {
        if (seq === anaSpeechSeq) {
          stopAnaSpeech();
        }
      };
      anaAudioPlayer.onerror = () => {
        if (seq === anaSpeechSeq) {
          speakBrowserFallback(phrase, { target, cancelFirst: false });
        }
      };
      anaAudioPlayer.play().catch(() => {
        if (seq === anaSpeechSeq) {
          speakBrowserFallback(phrase, { target, cancelFirst: false });
        }
      });
    }

    function speakAnaPhrase(text, opts = {}) {
      const phrase = cleanSpeechText(text);
      if (!phrase) return false;

      if (opts.cancelFirst !== false) {
        stopAnaSpeech();
      }

      const seq = ++anaSpeechSeq;
      const target = opts.target || null;
      const { geminiKey } = getCreds();

      if (anaTtsMemoryCache.has(phrase)) {
        playAudioBlob(anaTtsMemoryCache.get(phrase), phrase, target, seq);
        return true;
      }

      if (!geminiKey) {
        return speakBrowserFallback(phrase, { ...opts, cancelFirst: false });
      }

      if (opts.instant === true) {
        const started = speakBrowserFallback(phrase, { ...opts, cancelFirst: false });
        synthesizeWithGeminiTts(phrase).catch(() => {});
        return started;
      }

      anaSpeechActiveTarget = target ? `${target}_loading` : "global_loading";
      updateSpeechButtonsUI();

      synthesizeWithGeminiTts(phrase).then(audioObj => {
        if (seq !== anaSpeechSeq) return;
        if (!audioObj) {
          speakBrowserFallback(phrase, { ...opts, target, cancelFirst: true });
          return;
        }
        playAudioBlob(audioObj, phrase, target, seq);
      }).catch(() => {
        if (seq !== anaSpeechSeq) return;
        speakBrowserFallback(phrase, { ...opts, target, cancelFirst: true });
      });

      return true;
    }

    function setAnaVoice(voiceName) {
      if (!voiceName) return;
      ANA_GEMINI_VOICE = voiceName;
      localStorage.setItem("ana_gemini_voice", voiceName);
      anaTtsMemoryCache.clear();
      const sel = document.getElementById("anaVoiceSelect");
      if (sel) sel.value = voiceName;
      speakAnaPhrase("Hi Simon, how's this voice?", { target: "coach" });
    }

    function toggleSpeakCoach() {
      if (anaSpeechActiveTarget === "coach" || anaSpeechActiveTarget === "coach_loading") {
        stopAnaSpeech();
        return;
      }
      const lastAnaMsg = [...coachChatHistory].reverse().find(m => m.role === "Ana");
      const textToRead =
        activeCoachTab === "climb"
          ? document.getElementById("climbOutput")?.textContent
          : (lastAnaMsg ? lastAnaMsg.text : document.getElementById("coachOutput")?.textContent);
      speakAnaPhrase(textToRead, { target: "coach" });
    }

    function speakChatReply(idx) {
      const item = coachChatHistory[idx];
      if (!item) return;
      if (anaSpeechActiveTarget === `chat_${idx}` || anaSpeechActiveTarget === `chat_${idx}_loading`) {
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
      if (typeof window !== "undefined" && "speechSynthesis" in window && window.speechSynthesis.addEventListener) {
        try { window.speechSynthesis.addEventListener("voiceschanged", () => {}); } catch {}
      }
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
    // GPX FILE UPLOAD & TRAINING ROUTE ANALYSIS
    // ============================================================

    function toggleGpxPanel(forceOpen) {
      const panel = document.getElementById("gpxRoutePanel");
      const btn = document.getElementById("toggleGpxDrawerBtn");
      if (!panel) return;
      const shouldShow = typeof forceOpen === "boolean" ? forceOpen : panel.style.display === "none";
      panel.style.display = shouldShow ? "block" : "none";
      if (btn) btn.textContent = shouldShow ? "− GPX" : "+ GPX";
    }

    function handleGpxDrop(e) {
      e.preventDefault();
      const zone = document.getElementById("gpxDropZone");
      if (zone) zone.style.borderColor = "var(--border)";
      const file = e.dataTransfer?.files?.[0];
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
      if (label) label.textContent = `Reading ${file.name}...`;

      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = parseGpxXml(String(reader.result || ""), file.name);
          lastParsedGpx = parsed;
          renderGpxAnalysis(parsed);
        } catch (err) {
          showError(err.message || "Could not parse GPX file.");
          if (label) label.textContent = `Failed to parse ${file.name}`;
        }
      };
      reader.onerror = () => showError("Unable to read GPX file.");
      reader.readAsText(file);
    }

    function haversineMeters(lat1, lon1, lat2, lon2) {
      const R = 6371000;
      const toRad = d => (d * Math.PI) / 180;
      const dLat = toRad(lat2 - lat1);
      const dLon = toRad(lon2 - lon1);
      const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
      return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    }

    function parseGpxXml(xmlText, fallbackName = "Uploaded GPX") {
      const parser = new DOMParser();
      const doc = parser.parseFromString(xmlText, "application/xml");
      if (doc.querySelector("parsererror")) {
        throw new Error("Invalid GPX XML format.");
      }

      const nameNode = doc.querySelector("metadata > name") || doc.querySelector("trk > name") || doc.querySelector("rte > name");
      const routeName = (nameNode?.textContent || fallbackName.replace(/\.gpx$/i, "")).trim();

      let ptNodes = Array.from(doc.querySelectorAll("trkpt"));
      if (!ptNodes.length) ptNodes = Array.from(doc.querySelectorAll("rtept"));
      if (ptNodes.length < 2) {
        throw new Error("GPX needs at least 2 track/route points.");
      }

      const rawPts = [];
      for (const node of ptNodes) {
        const lat = parseFloat(node.getAttribute("lat"));
        const lon = parseFloat(node.getAttribute("lon"));
        if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
        const eleNode = node.querySelector("ele");
        const ele = eleNode ? parseFloat(eleNode.textContent) : null;
        rawPts.push({ lat, lon, ele: Number.isFinite(ele) ? ele : null });
      }

      if (rawPts.length < 2) {
        throw new Error("No valid coordinates found in GPX.");
      }

      const hasEle = rawPts.some(p => p.ele != null);
      let lastValidEle = rawPts.find(p => p.ele != null)?.ele ?? 0;
      const filledEle = rawPts.map(p => {
        if (p.ele != null) { lastValidEle = p.ele; return p.ele; }
        return lastValidEle;
      });

      const smoothEle = filledEle.map((_, i) => {
        const start = Math.max(0, i - 2);
        const end = Math.min(filledEle.length, i + 3);
        const slice = filledEle.slice(start, end);
        return slice.reduce((a, b) => a + b, 0) / slice.length;
      });

      let cumDistM = 0;
      let gainM = 0;
      let lossM = 0;
      let climbDistM = 0;
      let steep8DistM = 0;
      let steep12DistM = 0;
      let maxGradePct = 0;

      const samples = [{ distKm: 0, ele: smoothEle[0], gradePct: 0 }];

      for (let i = 1; i < rawPts.length; i++) {
        const segM = haversineMeters(rawPts[i - 1].lat, rawPts[i - 1].lon, rawPts[i].lat, rawPts[i].lon);
        if (segM < 0.2) continue;
        const dEle = smoothEle[i] - smoothEle[i - 1];
        if (dEle > 0) gainM += dEle;
        else lossM += Math.abs(dEle);

        const gradePct = (dEle / segM) * 100;
        if (gradePct > 0.5) {
          climbDistM += segM;
          if (gradePct > maxGradePct && segM >= 5) maxGradePct = Math.min(35, gradePct);
        }
        if (gradePct >= 8.0) steep8DistM += segM;
        if (gradePct >= 12.0) steep12DistM += segM;

        cumDistM += segM;
        samples.push({ distKm: cumDistM / 1000, ele: smoothEle[i], gradePct });
      }

      const climbs = [];
      let inClimb = false;
      let cStartIdx = 0;
      for (let i = 1; i < samples.length; i++) {
        const g = samples[i].gradePct;
        if (!inClimb && g >= 2.5) {
          inClimb = true;
          cStartIdx = Math.max(0, i - 1);
        } else if (inClimb && g < 1.0) {
          const cDistM = (samples[i - 1].distKm - samples[cStartIdx].distKm) * 1000;
          const cGainM = samples[i - 1].ele - samples[cStartIdx].ele;
          if (cDistM >= 350 && cGainM >= 25) {
            climbs.push({
              distKm: +(cDistM / 1000).toFixed(2),
              gainM: Math.round(cGainM),
              avgGradePct: +((cGainM / cDistM) * 100).toFixed(1)
            });
          }
          inClimb = false;
        }
      }
      if (inClimb) {
        const last = samples[samples.length - 1];
        const cDistM = (last.distKm - samples[cStartIdx].distKm) * 1000;
        const cGainM = last.ele - samples[cStartIdx].ele;
        if (cDistM >= 350 && cGainM >= 25) {
          climbs.push({
            distKm: +(cDistM / 1000).toFixed(2),
            gainM: Math.round(cGainM),
            avgGradePct: +((cGainM / cDistM) * 100).toFixed(1)
          });
        }
      }

      climbs.sort((a, b) => b.gainM - a.gainM);

      const distKm = cumDistM / 1000;
      const ftp = getEffectiveFtp();
      const wt = getLatestWeight();
      const totalMass = wt + 8.0;

      const avgSlope = cumDistM > 0 ? Math.max(0, gainM / cumDistM) : 0;
      const estAvgWatts = Math.round(ftp * (0.68 + Math.min(0.24, avgSlope * 2.2)));
      const fGrav = totalMass * 9.80665 * Math.sin(Math.atan(avgSlope));
      const fRoll = totalMass * 9.80665 * 0.0045 * Math.cos(Math.atan(avgSlope));
      const fAeroK = 0.5 * 1.225 * 0.36;
      let v = 6.5;
      for (let i = 0; i < 25; i++) {
        const fTot = fGrav + fRoll + fAeroK * v * v;
        const pNow = v * fTot;
        const dpDv = fTot + 2 * fAeroK * v * v;
        if (Math.abs(dpDv) < 1e-6) break;
        v = Math.max(1.5, v - (pNow - estAvgWatts * 0.975) / dpDv);
      }

      const estDurationSecs = Math.round(cumDistM / v);
      const intensityFactor = +(estAvgWatts / Math.max(100, ftp)).toFixed(2);
      const estTss = Math.round((estDurationSecs / 3600) * intensityFactor * intensityFactor * 100);
      const climbSharePct = cumDistM > 0 ? Math.round((climbDistM / cumDistM) * 100) : 0;

      let focusTag = "Endurance / Aerobic Base";
      if (steep12DistM >= 250 || climbs.some(c => c.avgGradePct >= 8 && c.distKm >= 1.2)) {
        focusTag = "Climbing & Torque / VO2 Repeats";
      } else if (gainM >= 900 || climbSharePct >= 35) {
        focusTag = "Sustained Climbing & Threshold";
      } else if (distKm >= 85) {
        focusTag = "Long Endurance & Carb Fueling";
      }

      return {
        name: routeName,
        hasEle,
        distKm: +distKm.toFixed(1),
        gainM: hasEle ? Math.round(gainM) : 0,
        lossM: hasEle ? Math.round(lossM) : 0,
        climbSharePct,
        steep8Km: +(steep8DistM / 1000).toFixed(2),
        steep12Km: +(steep12DistM / 1000).toFixed(2),
        maxGradePct: +maxGradePct.toFixed(1),
        climbs: climbs.slice(0, 4),
        estDurationSecs,
        estAvgWatts,
        estTss,
        intensityFactor,
        focusTag,
        samples
      };
    }

    function renderGpxAnalysis(gpx) {
      const label = document.getElementById("gpxFileLabel");
      const body = document.getElementById("gpxAnalysisBody");
      const stats = document.getElementById("gpxStatsGrid");
      const climbsEl = document.getElementById("gpxClimbsList");
      const sumEl = document.getElementById("gpxTrainingSummary");

      toggleGpxPanel(true);
      if (label) label.textContent = `Route: ${gpx.name}`;
      if (body) body.style.display = "block";

      if (stats) {
        stats.innerHTML = `
          <div style="background:#111827; border:1px solid var(--border); border-radius:8px; padding:8px;">
            <div class="sub">Distance / Gain</div>
            <div style="font-size:15px; font-weight:800; color:var(--accent);">${gpx.distKm} km</div>
            <div class="sub">${gpx.hasEle ? gpx.gainM + " m gain" : "No elevation"}</div>
          </div>
          <div style="background:#111827; border:1px solid var(--border); border-radius:8px; padding:8px;">
            <div class="sub">Est. Time / Load</div>
            <div style="font-size:15px; font-weight:800; color:var(--amber);">${gpx.estTss} TSS</div>
            <div class="sub">~${fmtDur(gpx.estDurationSecs)} @ ~${gpx.estAvgWatts}W</div>
          </div>
          <div style="background:#111827; border:1px solid var(--border); border-radius:8px; padding:8px;">
            <div class="sub">Climbing / Steep</div>
            <div style="font-size:15px; font-weight:800; color:var(--green);">${gpx.climbSharePct}% climb</div>
            <div class="sub">Max ~${gpx.maxGradePct}% • ≥8%: ${gpx.steep8Km}km</div>
          </div>
        `;
      }

      if (climbsEl) {
        if (gpx.climbs.length) {
          climbsEl.innerHTML = gpx.climbs.map((c, idx) => `
            <div class="climb-pill" style="padding:7px 10px; margin-bottom:6px; display:flex; justify-content:space-between; align-items:center;">
              <div>
                <strong>Climb ${idx + 1}</strong> <span class="sub">• ${c.distKm} km @ ${c.avgGradePct}% avg</span>
              </div>
              <span style="color:var(--accent); font-weight:800; font-size:12px;">+${c.gainM} m</span>
            </div>
          `).join("");
        } else {
          climbsEl.innerHTML = "";
        }
      }

      if (sumEl) {
        const carbCue = gpx.estDurationSecs >= 4500 || gpx.gainM >= 900 ? "Target 60–80 g carbs/hr on-bike." : "Light pre-ride fuel; keep deficit off-bike.";
        sumEl.innerHTML = `<strong>Training Focus: ${escapeHtml(gpx.focusTag)}</strong><div class="sub">Est. IF ${gpx.intensityFactor} • ${escapeHtml(carbCue)}</div>`;
      }

      drawGpxElevationProfile(gpx.samples);
    }

    function drawGpxElevationProfile(samples) {
      const canvas = document.getElementById("gpxProfileCanvas");
      if (!canvas || !Array.isArray(samples) || samples.length < 2) return;

      const dpr = window.devicePixelRatio || 1;
      const rect = canvas.getBoundingClientRect();
      const parentW = canvas.parentElement?.getBoundingClientRect().width || 0;
      const w = Math.max(240, rect.width || parentW || 320);
      const h = 120;
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      const ctx = canvas.getContext("2d");
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, w, h);

      const eles = samples.map(s => s.ele);
      const minE = Math.min(...eles);
      const maxE = Math.max(...eles);
      const spanE = maxE - minE || 10;
      const maxD = samples[samples.length - 1].distKm || 1;

      const padL = 34, padR = 10, padT = 10, padB = 20;
      const plotW = w - padL - padR;
      const plotH = h - padT - padB;

      ctx.strokeStyle = "#334155";
      ctx.fillStyle = "#94a3b8";
      ctx.font = "10px sans-serif";
      ctx.beginPath();
      ctx.moveTo(padL, padT);
      ctx.lineTo(padL, padT + plotH);
      ctx.lineTo(padL + plotW, padT + plotH);
      ctx.stroke();
      ctx.fillText(`${Math.round(maxE)}m`, 2, padT + 8);
      ctx.fillText(`${Math.round(minE)}m`, 2, padT + plotH);
      ctx.fillText("0km", padL, h - 5);
      ctx.fillText(`${maxD.toFixed(1)}km`, Math.max(padL + 20, padL + plotW - 34), h - 5);

      ctx.beginPath();
      samples.forEach((s, idx) => {
        const x = padL + (s.distKm / maxD) * plotW;
        const y = padT + plotH - ((s.ele - minE) / spanE) * plotH;
        if (idx === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.strokeStyle = "#a78bfa";
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.lineTo(padL + plotW, padT + plotH);
      ctx.lineTo(padL, padT + plotH);
      ctx.closePath();
      ctx.fillStyle = "rgba(167, 139, 250, 0.18)";
      ctx.fill();
    }

    function loadGpxMainClimbToSim() {
      if (!lastParsedGpx) return;
      const mainClimb = lastParsedGpx.climbs[0];
      const distKm = mainClimb ? mainClimb.distKm : Math.max(0.5, lastParsedGpx.distKm);
      const gradePct = mainClimb
        ? mainClimb.avgGradePct
        : (lastParsedGpx.distKm > 0 ? +((lastParsedGpx.gainM / (lastParsedGpx.distKm * 1000)) * 100).toFixed(1) : 4.0);

      const dEl = document.getElementById("simClimbDistKm");
      const gEl = document.getElementById("simClimbGradePct");
      if (dEl) dEl.value = distKm;
      if (gEl) gEl.value = gradePct;

      const sumBox = document.getElementById("climbSummaryBox");
      if (sumBox) {
        sumBox.innerHTML = `<div class="climb-pill"><strong>${escapeHtml(lastParsedGpx.name)} (${mainClimb ? "Key Climb" : "Route Avg"})</strong><div class="sub">${distKm} km • ${gradePct}% avg • ${lastParsedGpx.focusTag}</div></div>`;
      }
      runClimbSimulation();
    }

    async function askAnaAboutGpxRoute() {
      const gpx = lastParsedGpx;
      const out = document.getElementById("climbOutput");

      if (!gpx) {
        if (out) out.textContent = "Upload a .gpx file first so Ana can analyse the route.";
        return;
      }

      if (out) {
        out.style.display = "block";
        out.textContent = "Ana is analysing your GPX route for training...";
        out.scrollIntoView({ behavior: "smooth", block: "nearest" });
      }

      const climbsDesc = Array.isArray(gpx.climbs) && gpx.climbs.length
        ? gpx.climbs.map((c, i) => `C${i + 1}: ${c.distKm}km @ ${c.avgGradePct}% (+${c.gainM}m)`).join(", ")
        : "Rolling / no major categorised climbs";

      const summaryMsg = `GPX Route "${gpx.name}": ${gpx.distKm} km, ${gpx.gainM} m gain, ${gpx.climbSharePct}% climbing, ≥8% gradients: ${gpx.steep8Km} km (max ~${gpx.maxGradePct}%), climbs [${climbsDesc}], est. ~${fmtDur(gpx.estDurationSecs)} / ~${gpx.estTss} TSS @ ~${gpx.estAvgWatts}W (${gpx.focusTag}).`;

      const fallbackText = `${summaryMsg}

Training Takeaway: ${gpx.focusTag}. Pace climbs steadily below threshold before pushing final ramps, and fuel 60–80 g/hr carbs if out over 75 minutes.`;

      const { geminiKey } = getCreds();
      if (!geminiKey) {
        if (out) out.textContent = fallbackText;
        return;
      }

      try {
        const prompt = `${buildAthleteSnapshot()}

${summaryMsg}

As Ana, give a concise, practical training analysis of this GPX route (under 110 words):
1) Physiological demand & pacing strategy (including 4-min climbing/Mallorca prep relevance)
2) Where it fits in a training week (and recovery/placement around key intervals)
3) One fueling cue for the 78 kg target.`;
        const reply = await callGemini(prompt);
        if (out) out.textContent = reply || fallbackText;
        if (typeof speakAnaPhrase === "function") {
          speakAnaPhrase(reply || fallbackText, { target: "coach" });
        }
      } catch (err) {
        if (out) out.textContent = `${fallbackText}

(Note: live AI call hit an error — ${err.message})`;
      }
    }

    // ============================================================
    // STRAVA ARCHIVE (ACTIVITIES.CSV) IMPORTER & PR EXTRACTOR
    // ============================================================
    function handleStravaCsvDrop(e) {
      e.preventDefault();
      const zone = document.getElementById("stravaArchiveDropZone");
      if (zone) zone.style.borderColor = "var(--border)";
      const file = e.dataTransfer?.files?.[0];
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
          const parsed = parseStravaActivitiesCsv(String(reader.result || ""));
          cachedStravaArchive = parsed;
          localStorage.setItem("strava_archive_summary_v1", JSON.stringify(parsed));
          renderStravaArchive();
        } catch (err) {
          showError(err.message || "Could not parse Strava activities.csv.");
          if (statusEl) statusEl.textContent = `Failed to parse ${file.name}`;
        }
      };
      reader.onerror = () => showError("Unable to read Strava CSV file.");
      reader.readAsText(file);
    }

    function clearStravaArchive() {
      cachedStravaArchive = null;
      localStorage.removeItem("strava_archive_summary_v1");
      renderStravaArchive();
    }

    function parseCsvMatrix(text) {
      const cleanText = String(text || "").replace(/^\uFEFF/, "");
      const firstLine = cleanText.split(/\r?\n/)[0] || "";
      const delim = (firstLine.split(";").length > firstLine.split(",").length) ? ";" : ",";
      const rows = [];
      let row = [];
      let field = "";
      let inQuotes = false;

      for (let i = 0; i < cleanText.length; i++) {
        const ch = cleanText[i];
        if (inQuotes) {
          if (ch === '"') {
            if (cleanText[i + 1] === '"') {
              field += '"';
              i++;
            } else {
              inQuotes = false;
            }
          } else {
            field += ch;
          }
        } else {
          if (ch === '"') {
            inQuotes = true;
          } else if (ch === delim) {
            row.push(field);
            field = "";
          } else if (ch === "\r") {
            if (cleanText[i + 1] === "\n") i++;
            row.push(field);
            rows.push(row);
            row = [];
            field = "";
          } else if (ch === "\n") {
            row.push(field);
            rows.push(row);
            row = [];
            field = "";
          } else {
            field += ch;
          }
        }
      }
      if (field.length > 0 || row.length > 0) {
        row.push(field);
        rows.push(row);
      }
      return rows;
    }

    function parseStravaActivitiesCsv(csvText) {
      const matrix = parseCsvMatrix(csvText);
      if (matrix.length < 2) {
        throw new Error("CSV appears empty or missing activity rows.");
      }

      // Deduplicate Strava's repeated column headers (e.g., Distance, Distance.1) & strip UTF-8 BOM
      const seen = {};
      const headers = matrix[0].map(raw => {
        const clean = String(raw || "").replace(/^\uFEFF/, "").trim();
        const key = clean.toLowerCase();
        if (!seen[key]) {
          seen[key] = 1;
          return key;
        }
        const suffix = seen[key];
        seen[key] += 1;
        return `${key}.${suffix}`;
      });

      const colIdx = (...names) => {
        for (const n of names) {
          const idx = headers.indexOf(String(n).toLowerCase());
          if (idx >= 0) return idx;
        }
        return -1;
      };
      const iId = colIdx("activity id", "id", "activity_id", "strava id");
      const iDate = colIdx("activity date", "date", "start_date_local", "start date");
      const iName = colIdx("activity name", "name", "title");
      const iType = colIdx("activity type", "type", "sport_type");
      const iDist = colIdx("distance");
      const iDistM = colIdx("distance.1");
      const iMove = colIdx("moving time", "moving_time");
      const iAvgSpd = colIdx("average speed", "average_speed");
      const iMaxSpd = colIdx("max speed", "max_speed");
      const iElev = colIdx("elevation gain", "total_elevation_gain");
      const iMaxW = colIdx("max watts", "max_watts");
      const iWap = colIdx("weighted average power", "weighted_average_watts");
      const iAvgW = colIdx("average watts", "average_watts");
      const iCal = colIdx("calories");
      const iFlag = colIdx("flagged");

      if (iType < 0 || iDist < 0) {
        throw new Error("Missing expected Strava columns (Activity Type, Distance).");
      }

      let totalActivities = 0;
      let rideCount = 0;
      let totalKm = 0;
      let totalElevM = 0;
      let totalSecs = 0;
      let minTs = Infinity;
      let maxTs = -Infinity;
      let minDateStr = "";
      let maxDateStr = "";

      const yearlyMap = {};
      const allRides = [];
      const prs = {
        longestDist: null,
        biggestClimb: null,
        longestTime: null,
        maxWatts: null,
        bestNp: null,
        fastestAvg: null,
        maxCalories: null
      };

      const maybeUpdatePr = (key, val, item) => {
        if (!Number.isFinite(val) || val <= 0) return;
        if (!prs[key] || val > prs[key].val) {
          prs[key] = { val, ...item };
        }
      };

      for (let r = 1; r < matrix.length; r++) {
        const cols = matrix[r];
        if (!cols || cols.length < 3) continue;
        totalActivities++;

        const actType = String(cols[iType] || "").trim();
        if (!/Ride|Virtual Ride|E-Bike Ride|Gravel Ride|Mountain Bike Ride/i.test(actType)) continue;

        const flaggedVal = iFlag >= 0 ? String(cols[iFlag] || "").trim().toLowerCase() : "";
        if (flaggedVal === "true" || flaggedVal === "1") continue;

        rideCount++;
        const rawDate = iDate >= 0 ? String(cols[iDate] || "").trim() : "";
        const shortDate = rawDate.split(",").slice(0, 2).join(",").trim() || rawDate.slice(0, 12);
        const actName = (iName >= 0 ? String(cols[iName] || "").trim() : "") || actType;

        const ts = Date.parse(rawDate);
        let yearKey = "Unknown";
        if (Number.isFinite(ts)) {
          const dObj = new Date(ts);
          yearKey = String(dObj.getFullYear());
          if (ts < minTs) { minTs = ts; minDateStr = shortDate; }
          if (ts > maxTs) { maxTs = ts; maxDateStr = shortDate; }
        } else {
          const ym = rawDate.match(/\b(20\d{2})\b/);
          if (ym) yearKey = ym[1];
        }

        let distKm = parseFloat(cols[iDist]);
        if (!Number.isFinite(distKm) && iDistM >= 0) {
          const dm = parseFloat(cols[iDistM]);
          if (Number.isFinite(dm)) distKm = dm / 1000;
        }
        if (!Number.isFinite(distKm) || distKm < 0) distKm = 0;

        const elevM = iElev >= 0 ? (parseFloat(cols[iElev]) || 0) : 0;
        const moveSecs = iMove >= 0 ? (parseFloat(cols[iMove]) || 0) : 0;
        const avgSpdMs = iAvgSpd >= 0 ? parseFloat(cols[iAvgSpd]) : NaN;
        const maxW = iMaxW >= 0 ? parseFloat(cols[iMaxW]) : NaN;
        const wap = iWap >= 0 ? parseFloat(cols[iWap]) : NaN;
        const avgW = iAvgW >= 0 ? parseFloat(cols[iAvgW]) : NaN;
        const cals = iCal >= 0 ? parseFloat(cols[iCal]) : NaN;

        totalKm += distKm;
        totalElevM += Math.max(0, elevM);
        totalSecs += Math.max(0, moveSecs);

        if (yearKey !== "Unknown") {
          if (!yearlyMap[yearKey]) yearlyMap[yearKey] = { year: yearKey, rides: 0, km: 0, elevM: 0 };
          yearlyMap[yearKey].rides += 1;
          yearlyMap[yearKey].km += distKm;
          yearlyMap[yearKey].elevM += Math.max(0, elevM);
        }

        const rawActId = iId >= 0 ? String(cols[iId] || "").trim() : "";
        const idMatch = rawActId.match(/(\d{6,})/);
        const actId = idMatch ? idMatch[1] : "";
        const metaBase = { id: actId, name: actName, date: shortDate, type: actType };
        allRides.push({
          id: actId,
          name: actName,
          date: shortDate,
          type: actType,
          ts: Number.isFinite(ts) ? ts : 0,
          distStr: `${distKm.toFixed(1)} km`,
          elevStr: `${Math.round(elevM).toLocaleString()} m`,
          durStr: fmtDur(moveSecs)
        });
        maybeUpdatePr("longestDist", distKm, { ...metaBase, valStr: `${distKm.toFixed(1)} km` });
        maybeUpdatePr("biggestClimb", elevM, { ...metaBase, valStr: `${Math.round(elevM).toLocaleString()} m` });
        maybeUpdatePr("longestTime", moveSecs, { ...metaBase, valStr: fmtDur(moveSecs) });

        if (Number.isFinite(maxW) && maxW > 0 && maxW <= 2200) {
          maybeUpdatePr("maxWatts", maxW, { ...metaBase, valStr: `${Math.round(maxW)} W` });
        }

        const powerMetric = Number.isFinite(wap) && wap > 0 ? wap : (Number.isFinite(avgW) && avgW > 0 && avgW <= 600 && moveSecs >= 600 ? avgW : NaN);
        if (Number.isFinite(powerMetric) && powerMetric <= 600) {
          maybeUpdatePr("bestNp", powerMetric, { ...metaBase, valStr: `${Math.round(powerMetric)} W` });
        }

        // Filter out obvious GPS glitches (>48 km/h outdoor or >55 km/h virtual, or "GPS failure" title)
        const avgKmh = Number.isFinite(avgSpdMs) ? avgSpdMs * 3.6 : (moveSecs > 0 ? (distKm / (moveSecs / 3600)) : 0);
        const isGlitch = /gps\s*fail|battery\s*died/i.test(actName) || avgKmh > (/virtual/i.test(actType) ? 55 : 48);
        if (!isGlitch && distKm >= 10 && avgKmh > 0) {
          maybeUpdatePr("fastestAvg", avgKmh, { ...metaBase, valStr: `${avgKmh.toFixed(1)} km/h` });
        }

        if (Number.isFinite(cals) && cals > 0) {
          maybeUpdatePr("maxCalories", cals, { ...metaBase, valStr: `${Math.round(cals).toLocaleString()} kcal` });
        }
      }

      if (!rideCount) {
        throw new Error("No cycling activities found in this CSV.");
      }

      const yearly = Object.values(yearlyMap).sort((a, b) => a.year.localeCompare(b.year));
      const dateRange = minDateStr && maxDateStr ? `${minDateStr} – ${maxDateStr}` : `${yearly[0]?.year || ""} – ${yearly[yearly.length - 1]?.year || ""}`;

      // Keep up to 1500 most recent cycling rides with Strava links so localStorage stays compact
      const sortedActivities = allRides
        .sort((a, b) => (b.ts || 0) - (a.ts || 0))
        .slice(0, 1500)
        .map(({ ts, ...rest }) => rest);

      return {
        importedAt: new Date().toISOString().slice(0, 10),
        totalActivities,
        rideCount,
        totalKm: +totalKm.toFixed(1),
        totalElevM: Math.round(totalElevM),
        totalHours: Math.round(totalSecs / 3600),
        dateRange,
        yearly,
        prs,
        activities: sortedActivities
      };
    }

    function renderStravaArchive() {
      const statusEl = document.getElementById("stravaArchiveStatus");
      const bodyEl = document.getElementById("stravaArchiveBody");
      const clearBtn = document.getElementById("clearStravaCsvBtn");
      const gridEl = document.getElementById("stravaCareerGrid");
      const prListEl = document.getElementById("stravaPrList");

      if (!cachedStravaArchive) {
        if (statusEl) statusEl.textContent = "Drop or upload Strava activities.csv to unlock all-time PRs & yearly volume";
        if (bodyEl) bodyEl.style.display = "none";
        if (clearBtn) clearBtn.style.display = "none";
        return;
      }

      const arc = cachedStravaArchive;
      if (statusEl) statusEl.textContent = `${arc.rideCount.toLocaleString()} rides imported (${arc.dateRange})`;
      if (bodyEl) bodyEl.style.display = "block";
      if (clearBtn) clearBtn.style.display = "inline-block";

      if (gridEl) {
        gridEl.innerHTML = `
          <div style="background:#111827; border:1px solid var(--border); border-radius:8px; padding:8px;">
            <div class="sub">Career Distance</div>
            <div style="font-size:15px; font-weight:800; color:var(--amber);">${Math.round(arc.totalKm).toLocaleString()} km</div>
            <div class="sub">${arc.rideCount.toLocaleString()} rides</div>
          </div>
          <div style="background:#111827; border:1px solid var(--border); border-radius:8px; padding:8px;">
            <div class="sub">Total Climbing</div>
            <div style="font-size:15px; font-weight:800; color:var(--accent);">${arc.totalElevM.toLocaleString()} m</div>
            <div class="sub">${(arc.totalElevM / 8848).toFixed(1)}× Everest</div>
          </div>
          <div style="background:#111827; border:1px solid var(--border); border-radius:8px; padding:8px;">
            <div class="sub">Saddle Time</div>
            <div style="font-size:15px; font-weight:800; color:var(--green);">${arc.totalHours.toLocaleString()} hrs</div>
            <div class="sub">all-time</div>
          </div>
        `;
      }

      const prRows = [
        { label: "Longest Ride", item: arc.prs.longestDist },
        { label: "Biggest Climb", item: arc.prs.biggestClimb },
        { label: "Longest Moving Time", item: arc.prs.longestTime },
        { label: "Peak Sprint Watts", item: arc.prs.maxWatts },
        { label: "Best Weighted Power", item: arc.prs.bestNp },
        { label: "Fastest Avg Speed (≥10km)", item: arc.prs.fastestAvg },
        { label: "Biggest Burn", item: arc.prs.maxCalories }
      ].filter(r => r.item);

      if (prListEl) {
        const allActs = Array.isArray(arc.activities) ? arc.activities : [];
        prListEl.innerHTML = prRows.map((r, idx) => {
          let cleanId = r.item.id && /^\d+$/.test(String(r.item.id)) ? String(r.item.id) : "";
          if (!cleanId && allActs.length) {
            const matched = allActs.find(a => a.id && a.name === r.item.name && a.date === r.item.date);
            if (matched) cleanId = String(matched.id);
          }
          const stravaUrl = cleanId ? `https://www.strava.com/activities/${cleanId}` : "";
          const titleHtml = stravaUrl
            ? `<a href="${stravaUrl}" target="_blank" rel="noopener" style="font-weight:700; color:var(--text); text-decoration:none; display:block; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHtml(r.item.name)}</a>`
            : `<div style="font-weight:700; color:var(--text); white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHtml(r.item.name)}</div>`;
          const linkHtml = stravaUrl
            ? ` • <a href="${stravaUrl}" target="_blank" rel="noopener" style="color:var(--amber); font-weight:700; text-decoration:underline;">Open in Strava ↗</a>`
            : ` • <span style="color:var(--muted);">Re-import CSV for Strava link</span>`;
          return `
          <div class="climb-pill" style="padding:7px 10px; ${idx === prRows.length - 1 ? "margin-bottom:0;" : "margin-bottom:6px;"} display:flex; justify-content:space-between; align-items:center; gap:8px;">
            <div style="min-width:0;">
              <div style="font-size:11px; font-weight:700; text-transform:uppercase; color:var(--muted);">${escapeHtml(r.label)}</div>
              ${titleHtml}
              <div class="sub">${escapeHtml(r.item.date)} • ${escapeHtml(r.item.type)}${linkHtml}</div>
            </div>
            <div style="color:var(--amber); font-weight:800; font-size:14px; white-space:nowrap;">${escapeHtml(r.item.valStr)}</div>
          </div>
        `;
        }).join("");
      }

      renderStravaActivitiesList();
      requestAnimationFrame(() => drawStravaYearlyChart());
    }

    let stravaActivitiesExpanded = false;
    function toggleStravaActivitiesList(forceOpen) {
      stravaActivitiesExpanded = typeof forceOpen === "boolean" ? forceOpen : !stravaActivitiesExpanded;
      const panel = document.getElementById("stravaActivitiesPanel");
      const btn = document.getElementById("toggleStravaActivitiesBtn");
      if (panel) panel.style.display = stravaActivitiesExpanded ? "block" : "none";
      if (btn) btn.textContent = stravaActivitiesExpanded ? "Hide List" : "Show List";
      if (stravaActivitiesExpanded) renderStravaActivitiesList();
    }

    function renderStravaActivitiesList() {
      const listEl = document.getElementById("stravaActivitiesList");
      const badgeEl = document.getElementById("stravaActivitiesCountBadge");
      const items = Array.isArray(cachedStravaArchive?.activities) ? cachedStravaArchive.activities : [];

      if (badgeEl) {
        badgeEl.textContent = items.length ? `(${items.length.toLocaleString()})` : "";
      }
      if (!listEl) return;

      if (!items.length) {
        listEl.innerHTML = `<div class="sub">Re-import activities.csv to populate the full rides list with Strava links.</div>`;
        return;
      }

      const q = (document.getElementById("stravaActivitySearch")?.value || "").trim().toLowerCase();
      const filtered = q
        ? items.filter(a =>
            String(a.name || "").toLowerCase().includes(q) ||
            String(a.date || "").toLowerCase().includes(q) ||
            String(a.type || "").toLowerCase().includes(q)
          )
        : items;

      if (!filtered.length) {
        listEl.innerHTML = `<div class="sub">No matching rides found.</div>`;
        return;
      }

      listEl.innerHTML = filtered.slice(0, 200).map(a => {
        const cleanId = a.id && /^\d+$/.test(String(a.id)) ? String(a.id) : "";
        const url = cleanId ? `https://www.strava.com/activities/${cleanId}` : "";
        const titleHtml = url
          ? `<a href="${url}" target="_blank" rel="noopener" style="font-weight:700; color:var(--text); text-decoration:none;">${escapeHtml(a.name)}</a>`
          : `<span style="font-weight:700; color:var(--text);">${escapeHtml(a.name)}</span>`;
        const linkHtml = url
          ? ` • <a href="${url}" target="_blank" rel="noopener" style="color:var(--amber); font-weight:700; text-decoration:underline;">Open in Strava ↗</a>`
          : ` • <span class="sub">No ID</span>`;

        return `
          <div class="ride-row" style="cursor:default; padding:8px 0;">
            <div style="min-width:0;">
              <div style="white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${titleHtml}</div>
              <div class="sub">${escapeHtml(a.date || "")} • ${escapeHtml(a.durStr || "")} • ${escapeHtml(a.distStr || "")} • ${escapeHtml(a.elevStr || "")}${linkHtml}</div>
            </div>
          </div>
        `;
      }).join("");
    }

    function drawStravaYearlyChart() {
      const canvas = document.getElementById("stravaYearlyCanvas");
      if (!canvas || !cachedStravaArchive || !Array.isArray(cachedStravaArchive.yearly) || !cachedStravaArchive.yearly.length) return;

      const data = cachedStravaArchive.yearly;
      const dpr = window.devicePixelRatio || 1;
      const rect = canvas.getBoundingClientRect();
      const parentW = canvas.parentElement?.getBoundingClientRect().width || 0;
      const w = Math.max(240, rect.width || parentW || 320);
      const h = 140;
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      const ctx = canvas.getContext("2d");
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, w, h);

      const maxKm = Math.max(1000, ...data.map(d => d.km));
      const padL = 36, padR = 10, padT = 14, padB = 22;
      const plotW = w - padL - padR;
      const plotH = h - padT - padB;
      const barW = (plotW / data.length) * 0.62;

      ctx.strokeStyle = "#334155";
      ctx.fillStyle = "#94a3b8";
      ctx.font = "10px sans-serif";
      [0, 0.5, 1].forEach(frac => {
        const y = padT + plotH * (1 - frac);
        ctx.beginPath();
        ctx.moveTo(padL, y);
        ctx.lineTo(w - padR, y);
        ctx.stroke();
        ctx.fillText(`${Math.round((maxKm * frac) / 1000)}k`, 4, y + 3);
      });

      data.forEach((d, i) => {
        const x = padL + (i + 0.5) * (plotW / data.length) - barW / 2;
        const barH = (d.km / maxKm) * plotH;
        const y = padT + plotH - barH;
        ctx.fillStyle = i === data.length - 1 ? "#f59e0b" : "#38bdf8";
        ctx.fillRect(x, y, barW, Math.max(2, barH));

        ctx.fillStyle = "#94a3b8";
        ctx.fillText(d.year.slice(2), x + Math.max(0, barW / 2 - 7), h - 6);
      });
    }

    
    

    // ============================================================
    // 12-WEEK PERIODIZATION OUTLINE ENGINE (SINGLE SOURCE OF TRUTH)
    // ============================================================
    // Every week 1..12 directly defines Monday..Sunday workouts using clean,
    // Karoo 2-safe Intervals.icu step syntax (no ramp steps, explicit % targets).
    const PERIODIZATION_12_WEEK = [
      {
        weeks: [1, 2, 3],
        phase: "Phase 1 · Aerobic Base & 78 kg Cut",
        focus: "Z2 endurance, cadence efficiency, 1.8 g/kg protein floor, steady deficit",
        keySession: "Sweet Spot 3x10m @ 90% FTP + Z2 endurance",
        days: {
          1: { isRest: true, name: "Rest Day / Mobility", durationMins: 0, tss: 0, rationale: "Recovery & 1.8 g/kg protein floor before Tuesday climbing.", description: "" },
          2: { name: "Sweet Spot Climbing 3x10m", durationMins: 60, tss: 64, rationale: "Phase 1 aerobic torque & 78 kg cut.", steps: [{ t: "10m", p: "55%" }, { t: "10m", p: "90%" }, { t: "4m", p: "55%" }, { t: "10m", p: "90%" }, { t: "4m", p: "55%" }, { t: "10m", p: "90%" }, { t: "12m", p: "52%" }] },
          3: { name: "Zone 2 Aerobic Endurance", durationMins: 75, tss: 55, rationale: "Steady fat-max endurance for the 78 kg cut.", steps: [{ t: "10m", p: "55%" }, { t: "55m", p: "68%" }, { t: "10m", p: "52%" }] },
          4: { name: "Cadence & Tempo Blocks 2x15m", durationMins: 60, tss: 58, rationale: "Smooth climbing rhythm & aerobic stamina.", steps: [{ t: "10m", p: "55%" }, { t: "15m", p: "82%" }, { t: "5m", p: "55%" }, { t: "15m", p: "82%" }, { t: "15m", p: "52%" }] },
          5: { name: "Easy Spin + 3x30s Openers", durationMins: 40, tss: 28, rationale: "Light leg activation ahead of weekend climb ride.", steps: [{ t: "15m", p: "55%" }, { t: "30s", p: "110%" }, { t: "3m", p: "52%" }, { t: "30s", p: "110%" }, { t: "3m", p: "52%" }, { t: "30s", p: "110%" }, { t: "14m", p: "50%" }] },
          6: { name: "Endurance + 2x12m Sweet Spot", durationMins: 115, tss: 95, rationale: "Weekend aerobic volume with controlled climbing blocks.", steps: [{ t: "20m", p: "65%" }, { t: "12m", p: "89%" }, { t: "6m", p: "58%" }, { t: "12m", p: "89%" }, { t: "65m", p: "65%" }] },
          0: { name: "Steady Zone 2 Ride", durationMins: 90, tss: 66, rationale: "Low-stress aerobic durability.", steps: [{ t: "15m", p: "60%" }, { t: "65m", p: "68%" }, { t: "10m", p: "52%" }] }
        }
      },
      {
        weeks: [4],
        phase: "Week 4 · Recovery & Adaptation",
        focus: "Deload volume ~35%, shed fatigue (ATL), check weight & eFTP",
        keySession: "Easy Z1/Z2 spins + 4x20s openers",
        days: {
          1: { isRest: true, name: "Rest Day", durationMins: 0, tss: 0, rationale: "Deload recovery.", description: "" },
          2: { name: "Recovery Spin + 4x20s Openers", durationMins: 45, tss: 34, rationale: "Week 4 deload — keep legs fresh without fatigue.", steps: [{ t: "15m", p: "52%" }, { t: "20s", p: "110%" }, { t: "3m", p: "50%" }, { t: "20s", p: "110%" }, { t: "3m", p: "50%" }, { t: "20s", p: "110%" }, { t: "3m", p: "50%" }, { t: "20s", p: "110%" }, { t: "18m", p: "50%" }] },
          3: { name: "Light Z2 Spin", durationMins: 50, tss: 36, rationale: "Week 4 deload aerobic spin.", steps: [{ t: "10m", p: "52%" }, { t: "30m", p: "65%" }, { t: "10m", p: "50%" }] },
          4: { name: "Easy Z1/Z2 Spin", durationMins: 45, tss: 30, rationale: "Absorb training load.", steps: [{ t: "10m", p: "50%" }, { t: "25m", p: "62%" }, { t: "10m", p: "50%" }] },
          5: { isRest: true, name: "Rest Day", durationMins: 0, tss: 0, rationale: "Fresh legs for Saturday.", description: "" },
          6: { name: "Deload Endurance Ride", durationMins: 75, tss: 52, rationale: "Trimmed weekend volume (~35% deload).", steps: [{ t: "15m", p: "55%" }, { t: "50m", p: "68%" }, { t: "10m", p: "52%" }] },
          0: { name: "Easy Recovery Spin", durationMins: 50, tss: 32, rationale: "Finish deload week fresh.", steps: [{ t: "10m", p: "50%" }, { t: "30m", p: "60%" }, { t: "10m", p: "50%" }] }
        }
      },
      {
        weeks: [5, 6, 7],
        phase: "Phase 2 · Climbing Torque & Sweet Spot",
        focus: "Sustained muscular endurance (88–94% FTP) for 15–30 min climbs",
        keySession: "Sweet Spot Climbing 3x15m @ 91% FTP",
        days: {
          1: { isRest: true, name: "Rest Day / Mobility", durationMins: 0, tss: 0, rationale: "Recovery before Phase 2 climbing blocks.", description: "" },
          2: { name: "Sweet Spot Climbing 3x15m", durationMins: 70, tss: 76, rationale: "Phase 2 sustained climbing torque for Mallorca ascents.", steps: [{ t: "12m", p: "58%" }, { t: "15m", p: "91%" }, { t: "4m", p: "55%" }, { t: "15m", p: "91%" }, { t: "4m", p: "55%" }, { t: "15m", p: "91%" }, { t: "5m", p: "52%" }] },
          3: { name: "Zone 2 Aerobic Endurance", durationMins: 80, tss: 58, rationale: "Aerobic base between climbing days.", steps: [{ t: "10m", p: "55%" }, { t: "60m", p: "68%" }, { t: "10m", p: "52%" }] },
          4: { name: "Over-Unders 3x9m (88% / 102%)", durationMins: 65, tss: 74, rationale: "Lactate clearance & gradient surges on climbs.", steps: [{ t: "12m", p: "58%" }, { t: "6m", p: "88%" }, { t: "3m", p: "102%" }, { t: "4m", p: "55%" }, { t: "6m", p: "88%" }, { t: "3m", p: "102%" }, { t: "4m", p: "55%" }, { t: "6m", p: "88%" }, { t: "3m", p: "102%" }, { t: "13m", p: "52%" }] },
          5: { name: "Easy Spin + 3x30s Openers", durationMins: 40, tss: 28, rationale: "Keep legs sharp before Saturday.", steps: [{ t: "15m", p: "55%" }, { t: "30s", p: "112%" }, { t: "3m", p: "52%" }, { t: "30s", p: "112%" }, { t: "3m", p: "52%" }, { t: "30s", p: "112%" }, { t: "14m", p: "50%" }] },
          6: { name: "Long Climb Endurance + 2x15m SST", durationMins: 135, tss: 115, rationale: "Sustained climbing durability & 65–80 g/hr carb fueling.", steps: [{ t: "25m", p: "65%" }, { t: "15m", p: "90%" }, { t: "6m", p: "58%" }, { t: "15m", p: "90%" }, { t: "74m", p: "66%" }] },
          0: { name: "Steady Zone 2 Ride", durationMins: 90, tss: 66, rationale: "Aerobic recovery & volume.", steps: [{ t: "15m", p: "60%" }, { t: "65m", p: "68%" }, { t: "10m", p: "52%" }] }
        }
      },
      {
        weeks: [8],
        phase: "Week 8 · Recovery & 4-Min Benchmark",
        focus: "Deload volume ~35%, mid-block 4-min & 20-min climbing power test",
        keySession: "4-Min Max Climb Benchmark + Z2 recovery",
        days: {
          1: { isRest: true, name: "Rest Day", durationMins: 0, tss: 0, rationale: "Rest ahead of Tuesday 4-min benchmark.", description: "" },
          2: { name: "4-Min Climbing Power Benchmark", durationMins: 55, tss: 54, rationale: "Mid-block 4-min power test toward 5.0 W/kg.", steps: [{ t: "15m", p: "58%" }, { t: "4m", p: "118%" }, { t: "15m", p: "55%" }, { t: "21m", p: "52%" }] },
          3: { name: "Light Z2 Spin", durationMins: 50, tss: 36, rationale: "Week 8 deload spin.", steps: [{ t: "10m", p: "52%" }, { t: "30m", p: "65%" }, { t: "10m", p: "50%" }] },
          4: { name: "Easy Z1/Z2 Spin", durationMins: 45, tss: 30, rationale: "Shed fatigue before weekend.", steps: [{ t: "10m", p: "50%" }, { t: "25m", p: "62%" }, { t: "10m", p: "50%" }] },
          5: { isRest: true, name: "Rest Day", durationMins: 0, tss: 0, rationale: "Freshness before Saturday.", description: "" },
          6: { name: "Deload Endurance Ride", durationMins: 80, tss: 56, rationale: "Trimmed weekend volume (~35% deload).", steps: [{ t: "15m", p: "55%" }, { t: "55m", p: "68%" }, { t: "10m", p: "52%" }] },
          0: { name: "Easy Recovery Spin", durationMins: 50, tss: 32, rationale: "Enter Phase 3 fresh.", steps: [{ t: "10m", p: "50%" }, { t: "30m", p: "60%" }, { t: "10m", p: "50%" }] }
        }
      },
      {
        weeks: [9, 10, 11],
        phase: "Phase 3 · 4-Min VO2 Max Peak (5.0 W/kg)",
        focus: "High-intensity 4-min repeatability (114–118% FTP) & Mallorca climb pacing",
        keySession: "5x4m VO2 Climb Repeats @ 115% FTP",
        days: {
          1: { isRest: true, name: "Rest Day / Mobility", durationMins: 0, tss: 0, rationale: "Full recovery before peak VO2 repeats.", description: "" },
          2: { name: "4-Min VO2 Climb Repeats (5x4m)", durationMins: 65, tss: 78, rationale: "Directly targets 4-minute climbing power toward 5.0 W/kg.", steps: [{ t: "15m", p: "60%" }, { t: "4m", p: "115%" }, { t: "4m", p: "52%" }, { t: "4m", p: "115%" }, { t: "4m", p: "52%" }, { t: "4m", p: "115%" }, { t: "4m", p: "52%" }, { t: "4m", p: "115%" }, { t: "4m", p: "52%" }, { t: "4m", p: "115%" }, { t: "10m", p: "52%" }] },
          3: { name: "Zone 2 Aerobic Endurance", durationMins: 75, tss: 55, rationale: "Aerobic support between hard VO2 sessions.", steps: [{ t: "10m", p: "55%" }, { t: "55m", p: "68%" }, { t: "10m", p: "52%" }] },
          4: { name: "Threshold Climb Efforts 3x8m", durationMins: 65, tss: 75, rationale: "Sustained climbing threshold repeatability.", steps: [{ t: "12m", p: "58%" }, { t: "8m", p: "100%" }, { t: "4m", p: "55%" }, { t: "8m", p: "100%" }, { t: "4m", p: "55%" }, { t: "8m", p: "100%" }, { t: "21m", p: "55%" }] },
          5: { name: "Easy Spin + 3x30s Openers", durationMins: 40, tss: 28, rationale: "Prime legs for Saturday's long climb ride.", steps: [{ t: "15m", p: "55%" }, { t: "30s", p: "115%" }, { t: "3m", p: "52%" }, { t: "30s", p: "115%" }, { t: "3m", p: "52%" }, { t: "30s", p: "115%" }, { t: "14m", p: "50%" }] },
          6: { name: "Long Climb Endurance + 2x12m SST", durationMins: 145, tss: 125, rationale: "Long climbing endurance & race-pace fueling.", steps: [{ t: "25m", p: "65%" }, { t: "12m", p: "92%" }, { t: "6m", p: "58%" }, { t: "12m", p: "92%" }, { t: "90m", p: "66%" }] },
          0: { name: "Steady Zone 2 Ride", durationMins: 90, tss: 66, rationale: "Aerobic endurance without added fatigue.", steps: [{ t: "15m", p: "60%" }, { t: "65m", p: "68%" }, { t: "10m", p: "52%" }] }
        }
      },
      {
        weeks: [12],
        phase: "Week 12 · Taper & Peak Freshness",
        focus: "Cut volume ~45%, keep short 2-min VO2 sharpness, arrive TSB +8 to +15",
        keySession: "3x2m sharp openers + full recovery",
        days: {
          1: { isRest: true, name: "Rest Day", durationMins: 0, tss: 0, rationale: "Taper rest.", description: "" },
          2: { name: "Taper Openers 3x2m @ 115%", durationMins: 45, tss: 36, rationale: "Keep VO2 snap while shedding fatigue.", steps: [{ t: "12m", p: "55%" }, { t: "2m", p: "115%" }, { t: "3m", p: "52%" }, { t: "2m", p: "115%" }, { t: "3m", p: "52%" }, { t: "2m", p: "115%" }, { t: "21m", p: "52%" }] },
          3: { name: "Easy Z2 Spin", durationMins: 45, tss: 32, rationale: "Taper aerobic spin.", steps: [{ t: "10m", p: "52%" }, { t: "25m", p: "65%" }, { t: "10m", p: "50%" }] },
          4: { name: "Easy Z1/Z2 Spin", durationMins: 40, tss: 26, rationale: "Keep legs moving lightly.", steps: [{ t: "10m", p: "50%" }, { t: "20m", p: "62%" }, { t: "10m", p: "50%" }] },
          5: { isRest: true, name: "Rest Day", durationMins: 0, tss: 0, rationale: "Rest ahead of weekend.", description: "" },
          6: { name: "Taper Endurance Ride", durationMins: 65, tss: 45, rationale: "Cut volume ~45% for peak freshness.", steps: [{ t: "12m", p: "55%" }, { t: "43m", p: "68%" }, { t: "10m", p: "50%" }] },
          0: { name: "Easy Recovery Spin", durationMins: 45, tss: 28, rationale: "Arrive fresh.", steps: [{ t: "10m", p: "50%" }, { t: "25m", p: "60%" }, { t: "10m", p: "50%" }] }
        }
      }
    ];

    function formatKarooSafeSteps(steps, ftp) {
      if (!Array.isArray(steps) || !steps.length) return "";
      const w = Math.max(100, Number(ftp) || DEFAULT_FTP);
      return steps.map(s => `- ${s.t} ${s.p} ${w}w`).join("\n");
    }

    function getDefaultMondayStart() {
      const saved = localStorage.getItem("icu_12w_start_date");
      if (saved) return saved;
      const d = new Date();
      const day = d.getDay();
      const diffToMonday = day === 0 ? -6 : 1 - day;
      d.setDate(d.getDate() + diffToMonday);
      const iso = formatLocalDateIso(d);
      localStorage.setItem("icu_12w_start_date", iso);
      return iso;
    }

    function get12WeekPhaseForDate(targetDateStr = isoDate(0)) {
      const startStr = getDefaultMondayStart();
      const startMs = Date.parse(startStr + "T00:00:00");
      const targetMs = Date.parse(targetDateStr + "T00:00:00");
      const diffDays = Math.floor((targetMs - startMs) / 86400000);
      const weekNum = Math.floor(diffDays / 7) + 1;

      if (weekNum < 1) {
        return { weekNum: 0, phase: "Pre-Block Preparation", focus: "Aerobic readiness before Week 1 begins", keySession: "Steady Z2 endurance", days: PERIODIZATION_12_WEEK[0].days };
      }
      if (weekNum > 12) {
        return { weekNum, phase: "Event / Maintenance Week", focus: "Maintain freshness and execute climb pacing", keySession: "Steady Z2 + openers", days: PERIODIZATION_12_WEEK[4].days };
      }

      const block = PERIODIZATION_12_WEEK.find(b => b.weeks.includes(weekNum)) || PERIODIZATION_12_WEEK[0];
      return { weekNum, ...block };
    }

    function render12WeekPeriodizationCard() {
      const startStr = getDefaultMondayStart();
      const inputEl = document.getElementById("plan12wStartInput");
      if (inputEl && inputEl.value !== startStr) inputEl.value = startStr;

      const p = get12WeekPhaseForDate(isoDate(0));
      const titleEl = document.getElementById("periodizationPhaseTitle");
      const badgeEl = document.getElementById("periodizationWeekBadge");
      const descEl = document.getElementById("periodizationFocusDesc");

      if (titleEl) titleEl.textContent = p.phase;
      if (badgeEl) badgeEl.textContent = p.weekNum >= 1 && p.weekNum <= 12 ? `Week ${p.weekNum} of 12` : `Week ${p.weekNum}`;
      if (descEl) descEl.textContent = `${p.focus} • Key: ${p.keySession}`;
    }

    function set12WeekStartDate(dateStr) {
      if (!dateStr) return;
      localStorage.setItem("icu_12w_start_date", dateStr);
      render12WeekPeriodizationCard();
      renderWorkoutBuilderState();
      render7DayCalendar();
      setStatus(`12-week plan updated (${dateStr})`);
    }

    // ============================================================
    // 7-DAY CALENDAR & INTERVALS.ICU SYNC (KAROO 2 SAFE)
    // ============================================================
    async function loadIcuWorkoutLibrary(force = false) {
      const statusEl = document.getElementById("icuLibraryStatus");
      const { icuKey } = getCreds();
      if (!icuKey) {
        if (statusEl) statusEl.textContent = "Add Intervals.icu API key to load your workout library.";
        renderIcuWorkoutLibrary();
        return;
      }

      if (!force && cachedWorkoutLibrary.length) {
        renderIcuWorkoutLibrary();
        return;
      }

      if (statusEl) statusEl.textContent = "Loading workouts from Intervals.icu...";
      try {
        const [workoutsRes, foldersRes] = await Promise.all([
          icuFetch("/workouts").catch(() => []),
          icuFetch("/folders").catch(() => [])
        ]);
        const folderMap = {};
        if (Array.isArray(foldersRes)) {
          foldersRes.forEach(f => { if (f && f.id != null) folderMap[String(f.id)] = f.name || "Folder"; });
        }
        const list = Array.isArray(workoutsRes) ? workoutsRes : [];
        cachedWorkoutLibrary = list
          .filter(w => w && (w.name || w.description))
          .map(w => ({
            id: w.id,
            name: w.name || "Untitled Workout",
            type: "Ride",
            folder: w.folder_id != null ? (folderMap[String(w.folder_id)] || "Library") : "Library",
            moving_time: Number(w.moving_time) || 0,
            icu_training_load: Number(w.icu_training_load) || 0,
            description: w.description || ""
          }));
        localStorage.setItem("icu_cache_workout_library", JSON.stringify(cachedWorkoutLibrary));
        renderIcuWorkoutLibrary();
      } catch (err) {
        if (statusEl) statusEl.textContent = `Library note: ${err.message}`;
        renderIcuWorkoutLibrary();
      }
    }

    function buildDefaultRecommendedWorkoutForDay(dayOffset, dateStr, ftp) {
      const p12 = get12WeekPhaseForDate(dateStr);
      const dow = new Date(dateStr + "T12:00:00").getDay();
      const readiness = evaluateReadinessFlags();

      if (dayOffset === 0 && restOverrideToday) {
        return {
          source: `Wk ${p12.weekNum}/12 · Rest Override`,
          isRest: true,
          name: "Rest & Recovery Day",
          type: "Ride",
          durationMins: 0,
          tss: 0,
          rationale: "Rest day override active today — planned key session carried forward into your 7-day block.",
          description: ""
        };
      }

      if (dayOffset === 0 && readiness.fatigueFlag) {
        return {
          source: `Wk ${p12.weekNum}/12 · Readiness Guard`,
          isRest: false,
          name: "Easy Recovery Spin",
          type: "Ride",
          durationMins: 35,
          tss: 20,
          rationale: "Readiness flags active today — keep legs easy.",
          description: formatKarooSafeSteps([{ t: "10m", p: "50%" }, { t: "20m", p: "55%" }, { t: "5m", p: "48%" }], ftp)
        };
      }

      const coachOverride = recommended7DayPlan && recommended7DayPlan[dateStr];
      if (coachOverride && !(skippedPlanDates && skippedPlanDates[dateStr])) {
        return {
          source: coachOverride.source || "Coach Ana · AI Plan",
          isCoachOverride: true,
          isRest: Boolean(coachOverride.isRest),
          name: coachOverride.name || "Coach Session",
          type: coachOverride.type || "Ride",
          durationMins: Number(coachOverride.durationMins) || 0,
          tss: Number(coachOverride.tss) || 0,
          rationale: coachOverride.rationale || "Recommended by Coach Ana.",
          description: coachOverride.isRest ? "" : (coachOverride.description || "")
        };
      }

      if (dayOffset === 1 && restOverrideToday && !(skippedPlanDates && skippedPlanDates[dateStr])) {
        const todayStr = isoDate(0);
        const todayP12 = get12WeekPhaseForDate(todayStr);
        const todayDow = new Date(todayStr + "T12:00:00").getDay();
        const displacedSpec = todayP12.days?.[todayDow];
        if (displacedSpec && !displacedSpec.isRest) {
          return {
            source: `Wk ${p12.weekNum}/12 · Shifted from Today`,
            isRest: false,
            name: displacedSpec.name,
            type: "Ride",
            durationMins: displacedSpec.durationMins,
            tss: displacedSpec.tss,
            rationale: `Shifted forward 1 day after today's rest override. ${displacedSpec.rationale || ""}`.trim(),
            description: formatKarooSafeSteps(displacedSpec.steps, ftp)
          };
        }
      }

      if (skippedPlanDates && skippedPlanDates[dateStr]) {
        return {
          source: `Wk ${p12.weekNum}/12 · Removed / Rest`,
          isRest: true,
          isSkippedWorkout: true,
          name: "Rest / Workout Removed",
          type: "Ride",
          durationMins: 0,
          tss: 0,
          rationale: "Workout removed from plan for this day — tap Restore to bring it back.",
          description: ""
        };
      }

      const daySpec = p12.days?.[dow] || p12.days?.[2];
      if (daySpec.isRest) {
        return {
          source: `Wk ${p12.weekNum}/12 · ${p12.phase}`,
          isRest: true,
          name: daySpec.name,
          type: "Ride",
          durationMins: 0,
          tss: 0,
          rationale: daySpec.rationale,
          description: ""
        };
      }

      return {
        source: `Wk ${p12.weekNum}/12 · ${p12.phase}`,
        isRest: false,
        name: daySpec.name,
        type: "Ride",
        durationMins: daySpec.durationMins,
        tss: daySpec.tss,
        rationale: daySpec.rationale,
        description: formatKarooSafeSteps(daySpec.steps, ftp)
      };
    }

    function get7DayPlanItems() {
      const ftp = getEffectiveFtp();
      const days = [];
      for (let i = 0; i < 7; i++) {
        const dateStr = isoDate(i);
        const dObj = new Date(dateStr + "T12:00:00");
        const dayName = i === 0 ? "Today" : (i === 1 ? "Tomorrow" : dObj.toLocaleDateString("en-GB", { weekday: "short" }));
        const shortDate = dObj.toLocaleDateString("en-GB", { day: "numeric", month: "short" });

        const scheduledEvents = (cachedAllUpcomingEvents.length ? cachedAllUpcomingEvents : cachedUpcoming)
          .filter(e => String(e.start_date_local || "").startsWith(dateStr));

        const completedToday = cachedRides.filter(r => String(r.start_date_local || "").startsWith(dateStr));

        const recommendation = buildDefaultRecommendedWorkoutForDay(i, dateStr, ftp);
        days.push({ offset: i, dateStr, dayName, shortDate, scheduledEvents, completedToday, recommendation });
      }
      return days;
    }

    function render7DayCalendar() {
      render12WeekPeriodizationCard();
      const listEl = document.getElementById("sevenDayCalendarList");
      const sumGrid = document.getElementById("planWeekSummaryGrid");
      const subEl = document.getElementById("planWeekSubtitle");
      if (!listEl) return;

      const days = get7DayPlanItems();
      const startLabel = days[0]?.shortDate || "";
      const endLabel = days[6]?.shortDate || "";
      const hasCoachOverrides = days.some(d => d.recommendation && d.recommendation.isCoachOverride);
      const resetCoachBtn = document.getElementById("resetCoachPlanBtn");
      if (resetCoachBtn) {
        resetCoachBtn.style.display = hasCoachOverrides ? "inline-block" : "none";
      }
      if (subEl && startLabel && endLabel) {
        subEl.textContent = `${startLabel} – ${endLabel} · ${hasCoachOverrides ? "Coach Ana + 12-Week Plan" : "12-Week Plan"}`;
      }

      let scheduledCount = 0;
      let plannedTss = 0;
      let plannedMins = 0;

      days.forEach(d => {
        if (d.scheduledEvents.length) {
          scheduledCount += d.scheduledEvents.length;
          d.scheduledEvents.forEach(ev => {
            plannedTss += Number(ev.icu_training_load) || 0;
            plannedMins += ev.moving_time ? Math.round(ev.moving_time / 60) : 60;
          });
        } else if (d.recommendation && !d.recommendation.isRest) {
          plannedTss += Number(d.recommendation.tss) || 0;
          plannedMins += Number(d.recommendation.durationMins) || 0;
        }
      });

      if (sumGrid) {
        sumGrid.innerHTML = `
          <div style="background:#0f172a; border:1px solid var(--border); border-radius:8px; padding:8px;">
            <div class="sub">Scheduled in ICU</div>
            <div style="font-size:15px; font-weight:800; color:var(--green);">${scheduledCount} event${scheduledCount === 1 ? "" : "s"}</div>
          </div>
          <div style="background:#0f172a; border:1px solid var(--border); border-radius:8px; padding:8px;">
            <div class="sub">Est. 7d Volume</div>
            <div style="font-size:15px; font-weight:800; color:var(--accent);">${(plannedMins / 60).toFixed(1)} hrs</div>
          </div>
          <div style="background:#0f172a; border:1px solid var(--border); border-radius:8px; padding:8px;">
            <div class="sub">Est. 7d Load</div>
            <div style="font-size:15px; font-weight:800; color:var(--amber);">${Math.round(plannedTss)} TSS</div>
          </div>
        `;
      }

      listEl.innerHTML = days.map(d => {
        const hasScheduled = d.scheduledEvents.length > 0;
        const hasCompleted = d.completedToday.length > 0;
        const rec = d.recommendation;

        const completedHtml = hasCompleted ? d.completedToday.map(r => `
          <div style="background:rgba(34,197,94,0.12); border:1px solid rgba(34,197,94,0.45); border-radius:8px; padding:8px 10px; margin-bottom:6px;">
            <div style="display:flex; justify-content:space-between; align-items:center; gap:8px;">
              <span style="font-size:11px; font-weight:800; color:var(--green); text-transform:uppercase;">Completed Today</span>
              <span class="sub" style="color:var(--green); font-weight:700;">${Math.round(r.icu_training_load || 0)} TSS</span>
            </div>
            <div style="font-weight:700; font-size:14px; color:var(--text);">${escapeHtml(r.name || "Ride")}</div>
            <div class="sub">${fmtDur(r.moving_time)} • ${((r.distance || 0) / 1000).toFixed(1)} km • NP ${Math.round(r.icu_weighted_avg_watts || r.average_watts || 0)}W</div>
          </div>
        `).join("") : "";

        const scheduledHtml = hasScheduled ? d.scheduledEvents.map((ev, evIdx) => {
          const evKey = ev.id != null ? String(ev.id) : `${d.dateStr}_${evIdx}`;
          const miniChart = renderMiniWorkoutChartHtml(ev.description, 44);
          return `
          <div onclick="openWorkoutDetail('scheduled', '${escapeHtml(evKey)}', '${escapeHtml(d.dateStr)}', ${evIdx})" style="cursor:pointer; background:rgba(56,189,248,0.10); border:1px solid rgba(56,189,248,0.45); border-radius:8px; padding:8px 10px; margin-bottom:6px;">
            <div style="display:flex; justify-content:space-between; align-items:center; gap:8px;">
              <span style="font-size:11px; font-weight:800; color:var(--accent); text-transform:uppercase;">Intervals.icu · ${escapeHtml(ev.category || "WORKOUT")}</span>
              <div style="display:flex; align-items:center; gap:6px;">
                <span style="font-size:10px; font-weight:700; color:var(--accent);">Details ›</span>
                ${ev.id ? `<button type="button" class="secondary" style="padding:2px 7px; font-size:10px; color:var(--red); border-color:rgba(239,68,68,0.4);" onclick="event.stopPropagation(); deleteIcuCalendarEvent('${escapeHtml(String(ev.id))}')">Remove</button>` : ""}
              </div>
            </div>
            <div style="font-weight:800; font-size:14px; color:var(--text); margin-top:2px;">${escapeHtml(ev.name || "Scheduled Workout")}</div>
            <div class="sub">${escapeHtml(ev.type || "Ride")}${ev.moving_time ? " • " + fmtDur(ev.moving_time) : ""}${ev.icu_training_load ? " • " + Math.round(ev.icu_training_load) + " TSS" : ""}</div>
            ${miniChart}
            ${ev.description ? `<div class="sub" style="margin-top:4px; color:var(--muted); white-space:pre-line; max-height:54px; overflow:hidden;">${escapeHtml(ev.description)}</div>` : ""}
          </div>
        `;
        }).join("") : "";

        const recHtml = (!hasScheduled && !hasCompleted && rec) ? `
          <div ${!rec.isRest ? `onclick="openWorkoutDetail('recommended', '${escapeHtml(d.dateStr)}', '${escapeHtml(d.dateStr)}', 0)"` : ""} style="${!rec.isRest ? "cursor:pointer;" : ""} background:#0f172a; border:1px dashed ${rec.isRest ? "var(--border)" : "rgba(245,158,11,0.55)"}; border-radius:8px; padding:9px 10px;">
            <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:3px;">
              <span style="font-size:11px; font-weight:800; color:${rec.isRest ? "var(--muted)" : "var(--amber)"}; text-transform:uppercase;">${escapeHtml(rec.source || "12-Week Plan")}</span>
              ${!rec.isRest ? `<span class="sub" style="color:var(--text); font-weight:700;">${rec.durationMins}m • ~${rec.tss} TSS • <span style="color:var(--accent);">Details ›</span></span>` : ""}
            </div>
            <div style="font-weight:800; font-size:14px; color:var(--text);">${escapeHtml(rec.name)}</div>
            <div class="sub" style="margin-top:2px;">${escapeHtml(rec.rationale || "")}</div>
            ${!rec.isRest ? renderMiniWorkoutChartHtml(rec.description, 40) : ""}
            ${!rec.isRest ? `
              <div style="display:flex; gap:6px; flex-wrap:wrap; margin-top:8px;" onclick="event.stopPropagation()">
                <button type="button" style="padding:5px 10px; font-size:11px;" onclick="scheduleRecommendedDayToIcu('${escapeHtml(d.dateStr)}')">Push to Intervals.icu</button>
                <button type="button" class="secondary" style="padding:5px 10px; font-size:11px;" onclick="openRecommendedInBuilder('${escapeHtml(d.dateStr)}')">Edit in Builder</button>
                <button type="button" class="secondary" style="padding:5px 10px; font-size:11px; color:var(--red); border-color:rgba(239,68,68,0.4);" onclick="removeRecommendedPlanDay('${escapeHtml(d.dateStr)}')">Remove</button>
              </div>
            ` : (rec.isSkippedWorkout ? `
              <div style="display:flex; gap:6px; flex-wrap:wrap; margin-top:8px;" onclick="event.stopPropagation()">
                <button type="button" class="secondary" style="padding:5px 10px; font-size:11px; color:var(--accent); border-color:rgba(56,189,248,0.45);" onclick="restoreRecommendedPlanDay('${escapeHtml(d.dateStr)}')">Restore Workout</button>
              </div>
            ` : "")}
          </div>
        ` : "";

        return `
          <div class="card" style="padding:12px; ${d.offset === 0 ? "border-color:rgba(56,189,248,0.6);" : ""}">
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
              <div style="display:flex; align-items:center; gap:8px;">
                <span style="font-size:14px; font-weight:800; color:${d.offset === 0 ? "var(--accent)" : "var(--text)"};">${escapeHtml(d.dayName)}</span>
                <span class="sub">${escapeHtml(d.shortDate)}</span>
              </div>
              <span class="sub" style="font-weight:700; color:${hasScheduled || hasCompleted ? "var(--green)" : "var(--muted)"};">
                ${hasCompleted ? "Done" : (hasScheduled ? "On Calendar" : (rec?.isRest ? "Rest" : "Open Slot"))}
              </span>
            </div>
            ${completedHtml}
            ${scheduledHtml}
            ${recHtml}
          </div>
        `;
      }).join("");
    }

    function renderIcuWorkoutLibrary() {
      const statusEl = document.getElementById("icuLibraryStatus");
      const listEl = document.getElementById("icuLibraryList");
      if (!listEl) return;

      if (!cachedWorkoutLibrary.length) {
        if (statusEl && getCreds().icuKey) {
          statusEl.textContent = "12-Week Periodization workouts generate clean Karoo 2-ready Ride steps automatically.";
        }
        listEl.innerHTML = "";
        return;
      }

      if (statusEl) {
        statusEl.textContent = `${cachedWorkoutLibrary.length} saved workout${cachedWorkoutLibrary.length === 1 ? "" : "s"} in Intervals.icu`;
      }

      const tomorrowStr = isoDate(1);
      listEl.innerHTML = cachedWorkoutLibrary.slice(0, 15).map(w => `
        <div class="climb-pill" onclick="openWorkoutDetail('library', '${escapeHtml(String(w.id))}')" style="cursor:pointer; display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:6px;">
          <div style="min-width:0;">
            <div style="font-weight:700; color:var(--text); white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHtml(w.name)}</div>
            <div class="sub">${escapeHtml(w.folder)} • Ride${w.moving_time ? " • " + fmtDur(w.moving_time) : ""}${w.icu_training_load ? " • " + Math.round(w.icu_training_load) + " TSS" : ""} • <span style="color:var(--accent);">Inspect ›</span></div>
          </div>
          <button type="button" class="secondary" style="padding:5px 9px; font-size:11px; flex-shrink:0; color:var(--accent); border-color:rgba(56,189,248,0.45);" onclick="event.stopPropagation(); scheduleLibraryWorkoutToIcu(${Number(w.id)}, '${tomorrowStr}')">+ Tomorrow</button>
        </div>
      `).join("");
    }

    async function scheduleRecommendedDayToIcu(dateStr, silent = false) {
      const dayItem = get7DayPlanItems().find(d => d.dateStr === dateStr);
      const rec = dayItem?.recommendation;
      if (!rec || rec.isRest || !rec.description) return false;

      if (!silent) {
        setStatus(`Pushing ${rec.name}...`);
        showError("");
      }

      await icuFetch("/events", {
        method: "POST",
        body: JSON.stringify({
          category: "WORKOUT",
          start_date_local: `${dateStr}T09:00:00`,
          name: rec.name,
          type: "Ride",
          description: rec.description
        })
      });

      if (!silent) {
        await syncAll(false);
      }
      return true;
    }

    async function pushWeekToIcu() {
      const btn = document.getElementById("pushWeekIcuBtn");
      const openDays = get7DayPlanItems().filter(d => !d.scheduledEvents.length && !d.completedToday.length && d.recommendation && !d.recommendation.isRest);

      if (!openDays.length) {
        setStatus("No open ride days to push");
        return;
      }

      if (btn) {
        btn.disabled = true;
        btn.textContent = "Pushing...";
      }
      showError("");

      try {
        let pushed = 0;
        for (const d of openDays) {
          setStatus(`Pushing ${d.dayName} (${d.recommendation.name})...`);
          await scheduleRecommendedDayToIcu(d.dateStr, true);
          pushed++;
        }
        await syncAll(false);
        setStatus(`Pushed ${pushed} workout${pushed === 1 ? "" : "s"} to Intervals.icu`);
      } catch (err) {
        showError(`Week push error: ${err.message}`);
        setStatus("Push error");
      } finally {
        if (btn) {
          btn.disabled = false;
          btn.textContent = "Push Week to ICU";
        }
      }
    }

    async function scheduleLibraryWorkoutToIcu(workoutId, dateStr) {
      const w = cachedWorkoutLibrary.find(item => Number(item.id) === Number(workoutId));
      if (!w) return;
      setStatus(`Scheduling ${w.name}...`);
      showError("");
      try {
        await icuFetch("/events", {
          method: "POST",
          body: JSON.stringify({
            category: "WORKOUT",
            start_date_local: `${dateStr}T09:00:00`,
            workout_id: w.id,
            name: w.name,
            type: "Ride",
            description: w.description || ""
          })
        });
        await syncAll(false);
      } catch (err) {
        showError(`Could not schedule library workout: ${err.message}`);
        setStatus("Schedule error");
      }
    }

    async function deleteIcuCalendarEvent(eventId) {
      if (!eventId) return;
      setStatus("Removing event...");
      showError("");
      try {
        await icuFetch(`/events/${encodeURIComponent(eventId)}`, { method: "DELETE" });
        await syncAll(false);
      } catch (err) {
        showError(`Could not remove event: ${err.message}`);
        setStatus("Delete error");
      }
    }

    function removeRecommendedPlanDay(dateStr) {
      if (!dateStr) return;
      skippedPlanDates[dateStr] = true;
      localStorage.setItem("icu_skipped_plan_dates_v1", JSON.stringify(skippedPlanDates));
      render7DayCalendar();
      setStatus(`Removed workout for ${dateStr}`);
    }

    function restoreRecommendedPlanDay(dateStr) {
      if (!dateStr) return;
      delete skippedPlanDates[dateStr];
      localStorage.setItem("icu_skipped_plan_dates_v1", JSON.stringify(skippedPlanDates));
      render7DayCalendar();
      setStatus(`Restored workout for ${dateStr}`);
    }

    function openRecommendedInBuilder(dateStr) {
      const dayItem = get7DayPlanItems().find(d => d.dateStr === dateStr);
      const rec = dayItem?.recommendation;
      if (!rec) return;

      goToPage(2);
      switchCoachTab("workout");
      const editor = document.getElementById("workoutEditor");
      const dateEl = document.getElementById("workoutDate");
      const nameEl = document.getElementById("workoutName");
      const typeEl = document.getElementById("workoutType");
      const stepsEl = document.getElementById("workoutSteps");
      const goalEl = document.getElementById("workoutGoal");

      if (editor) editor.style.display = "block";
      if (dateEl) dateEl.value = dateStr;
      if (nameEl) nameEl.value = rec.name;
      if (typeEl) typeEl.value = "Ride";
      if (stepsEl) stepsEl.value = rec.description || "";
      if (goalEl) goalEl.value = rec.rationale || rec.name;
    }

    // ============================================================
    // KEY METRICS EXPLAINER MODAL (?)
    // ============================================================
    const KEY_METRICS_GUIDE = [
      { term: "Form (TSB)", badge: "CTL − ATL", color: "var(--accent)", desc: "Training Stress Balance: positive values (+5 to +25) mean fresher legs; −15 to +5 is optimal race/climbing form; below −25 signals heavy fatigue." },
      { term: "Fitness (CTL)", badge: "42d Load", color: "#38bdf8", desc: "Chronic Training Load: rolling ~42-day average daily training stress. Tracks your long-term aerobic and climbing base." },
      { term: "Fatigue (ATL)", badge: "7d Load", color: "var(--purple)", desc: "Acute Training Load: rolling ~7-day average daily stress. Shows recent short-term workload." },
      { term: "42d eFTP & W/kg", badge: "Threshold", color: "var(--green)", desc: "Estimated Functional Threshold Power over the last 42 days, divided by body weight (kg). Key benchmark for 4-minute and sustained climbs." },
      { term: "Sleep & HRV", badge: "Readiness", color: "#60a5fa", desc: "Last night's sleep duration/score and Heart Rate Variability (ms). Dips alongside high ATL or low feel suggest dialing back intensity." },
      { term: "NP · IF · VI · TSS", badge: "Ride Metrics", color: "var(--amber)", desc: "Normalised Power (physiological cost of surges), Intensity Factor (NP ÷ FTP), Variability Index (NP ÷ Avg Power, ~1.00 = steady), and Training Stress Score (load)." }
    ];

    function renderMetricsHelp() {
      const body = document.getElementById("metricsHelpBody");
      if (!body) return;
      body.innerHTML = KEY_METRICS_GUIDE.map(item => `
        <div style="background:#0f172a; border:1px solid var(--border); border-radius:9px; padding:10px 12px;">
          <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:4px;">
            <strong style="color:var(--text); font-size:14px;">${escapeHtml(item.term)}</strong>
            <span style="font-size:11px; font-weight:800; color:${item.color};">${escapeHtml(item.badge)}</span>
          </div>
          <div class="sub" style="color:var(--muted); line-height:1.45;">${escapeHtml(item.desc)}</div>
        </div>
      `).join("");
    }

    function toggleMetricsHelp(forceOpen) {
      const modal = document.getElementById("metricsHelpModal");
      if (!modal) return;
      const shouldOpen = typeof forceOpen === "boolean" ? forceOpen : modal.style.display === "none";
      if (shouldOpen) {
        renderMetricsHelp();
        modal.style.display = "flex";
      } else {
        modal.style.display = "none";
      }
    }

    // ============================================================
    // INTERVALS.ICU-STYLE WORKOUT PARSER & DETAIL MODAL
    // ============================================================
    function getZoneStyleForPct(pct) {
      if (pct <= 55) return { zone: "Z1", label: "Recovery", color: "#94a3b8" };
      if (pct <= 75) return { zone: "Z2", label: "Endurance", color: "#38bdf8" };
      if (pct <= 90) return { zone: "Z3", label: "Tempo / SS", color: "#22c55e" };
      if (pct <= 105) return { zone: "Z4", label: "Threshold", color: "#f59e0b" };
      if (pct <= 120) return { zone: "Z5", label: "VO2 Max", color: "#f97316" };
      if (pct <= 150) return { zone: "Z6", label: "Anaerobic", color: "#ef4444" };
      return { zone: "Z7", label: "Sprint", color: "#a78bfa" };
    }

    function parseDurationTokenSecs(line) {
      let total = 0;
      let matched = false;
      const hrMatch = line.match(/(?:^|\s)(\d+(?:\.\d+)?)\s*h(?:r|rs|our|ours)?(?=\s|$|,)/i);
      if (hrMatch) {
        total += Math.round(parseFloat(hrMatch[1]) * 3600);
        matched = true;
      }
      const minMatch = line.match(/(?:^|\s)(\d+(?:\.\d+)?)\s*m(?:in|ins|inute|inutes)?(?=\s|$|,)/i);
      if (minMatch) {
        total += Math.round(parseFloat(minMatch[1]) * 60);
        matched = true;
      }
      const secMatch = line.match(/(?:^|\s)(\d+(?:\.\d+)?)\s*s(?:ec|ecs|econd|econds)?(?=\s|$|,)/i);
      if (secMatch) {
        total += Math.round(parseFloat(secMatch[1]));
        matched = true;
      }
      return matched ? total : 0;
    }

    function parseIntensityToken(line, ftp) {
      const safeFtp = Math.max(100, Number(ftp) || DEFAULT_FTP);
      // 1. Percentage range e.g. 50%-70% or 50-70%
      const pctRange = line.match(/(\d+(?:\.\d+)?)\s*%?\s*[-–to]+\s*(\d+(?:\.\d+)?)\s*%/i);
      if (pctRange) {
        const startPct = parseFloat(pctRange[1]);
        const endPct = parseFloat(pctRange[2]);
        const avgPct = (startPct + endPct) / 2;
        return {
          startPct,
          endPct,
          avgPct,
          startWatts: Math.round((startPct / 100) * safeFtp),
          endWatts: Math.round((endPct / 100) * safeFtp),
          avgWatts: Math.round((avgPct / 100) * safeFtp),
          isRamp: /ramp/i.test(line) || Math.abs(endPct - startPct) >= 5,
          displayTarget: `${Math.round(startPct)}–${Math.round(endPct)}% FTP (${Math.round((startPct / 100) * safeFtp)}–${Math.round((endPct / 100) * safeFtp)}W)`
        };
      }
      // 2. Single percentage e.g. 90% FTP or 90% 280w
      const pctSingle = line.match(/(\d+(?:\.\d+)?)\s*%/i);
      if (pctSingle) {
        const pct = parseFloat(pctSingle[1]);
        const w = Math.round((pct / 100) * safeFtp);
        return {
          startPct: pct,
          endPct: pct,
          avgPct: pct,
          startWatts: w,
          endWatts: w,
          avgWatts: w,
          isRamp: false,
          displayTarget: `${Math.round(pct)}% FTP (${w}W)`
        };
      }
      // 3. Watt range e.g. 150-200w
      const wRange = line.match(/(\d+(?:\.\d+)?)\s*[-–]\s*(\d+(?:\.\d+)?)\s*w(?:atts?)?(?=\s|$|,)/i);
      if (wRange) {
        const sw = parseFloat(wRange[1]);
        const ew = parseFloat(wRange[2]);
        const aw = (sw + ew) / 2;
        const sp = (sw / safeFtp) * 100;
        const ep = (ew / safeFtp) * 100;
        return {
          startPct: sp,
          endPct: ep,
          avgPct: (sp + ep) / 2,
          startWatts: Math.round(sw),
          endWatts: Math.round(ew),
          avgWatts: Math.round(aw),
          isRamp: /ramp/i.test(line) || Math.abs(ew - sw) >= 15,
          displayTarget: `${Math.round(sw)}–${Math.round(ew)}W (${Math.round((sp + ep) / 2)}% FTP)`
        };
      }
      // 4. Single watt value e.g. 250w
      const wSingle = line.match(/(?:^|\s)(\d+(?:\.\d+)?)\s*w(?:atts?)?(?=\s|$|,)/i);
      if (wSingle) {
        const w = parseFloat(wSingle[1]);
        const pct = (w / safeFtp) * 100;
        return {
          startPct: pct,
          endPct: pct,
          avgPct: pct,
          startWatts: Math.round(w),
          endWatts: Math.round(w),
          avgWatts: Math.round(w),
          isRamp: false,
          displayTarget: `${Math.round(w)}W (${Math.round(pct)}% FTP)`
        };
      }
      // 5. Zone fallback e.g. Z2
      const zMatch = line.match(/\bZ([1-7])\b/i);
      if (zMatch) {
        const zMap = { 1: 50, 2: 68, 3: 83, 4: 96, 5: 112, 6: 130, 7: 165 };
        const pct = zMap[Number(zMatch[1])] || 65;
        const w = Math.round((pct / 100) * safeFtp);
        return {
          startPct: pct,
          endPct: pct,
          avgPct: pct,
          startWatts: w,
          endWatts: w,
          avgWatts: w,
          isRamp: false,
          displayTarget: `Z${zMatch[1]} (~${pct}% · ${w}W)`
        };
      }
      return {
        startPct: 60,
        endPct: 60,
        avgPct: 60,
        startWatts: Math.round(0.6 * safeFtp),
        endWatts: Math.round(0.6 * safeFtp),
        avgWatts: Math.round(0.6 * safeFtp),
        isRamp: false,
        displayTarget: `Free Ride (~60% · ${Math.round(0.6 * safeFtp)}W)`
      };
    }

    function parseIntervalsWorkoutSteps(description, ftp = getEffectiveFtp()) {
      const text = String(description || "").trim();
      if (!text) return { sections: [], flatSteps: [], totalSecs: 0, estTss: 0, estIf: 0, estKj: 0, zoneTimes: [0, 0, 0, 0, 0, 0, 0] };

      const rawLines = text.split(/\r?\n/);
      const sections = [];
      let currentSection = { title: "Workout Steps", repeat: 1, items: [] };

      const pushSectionIfNotEmpty = () => {
        if (currentSection.items.length > 0) {
          sections.push(currentSection);
        }
      };

      for (const rawLine of rawLines) {
        const line = rawLine.trim();
        if (!line) {
          if (currentSection.items.length > 0 && currentSection.repeat > 1) {
            pushSectionIfNotEmpty();
            currentSection = { title: "Main Set", repeat: 1, items: [] };
          }
          continue;
        }

        const isBullet = /^[-*•]/.test(line);
        const clean = line.replace(/^[-*•]\s*/, "").trim();
        const durSecs = parseDurationTokenSecs(clean);

        if (!isBullet && durSecs === 0) {
          pushSectionIfNotEmpty();
          const repMatch = clean.match(/(\d+)\s*x\b/i);
          const repeat = repMatch ? Math.max(1, parseInt(repMatch[1], 10)) : 1;
          currentSection = { title: clean, repeat, items: [] };
          continue;
        }

        if (durSecs > 0) {
          const inlineRep = clean.match(/^(\d+)\s*x\s+(.+)$/i);
          const itemRepeat = inlineRep ? Math.max(1, parseInt(inlineRep[1], 10)) : 1;
          const stepBody = inlineRep ? inlineRep[2] : clean;
          const intensity = parseIntensityToken(stepBody, ftp);
          const zInfo = getZoneStyleForPct(intensity.avgPct);
          const cadenceMatch = stepBody.match(/(\d+(?:[-–]\d+)?)\s*rpm/i);
          const noteText = stepBody
            .replace(/(?:^|\s)\d+(?:\.\d+)?\s*(?:h(?:r|rs|our|ours)?|m(?:in|ins|inute|inutes)?|s(?:ec|ecs|econd|econds)?)(?=\s|$|,)/gi, " ")
            .replace(/ramp/gi, " ")
            .replace(/\d+(?:\.\d+)?\s*%?\s*[-–to]+\s*\d+(?:\.\d+)?\s*%/gi, " ")
            .replace(/\d+(?:\.\d+)?\s*%\s*(?:FTP)?/gi, " ")
            .replace(/\d+(?:\.\d+)?\s*[-–]\s*\d+(?:\.\d+)?\s*w(?:atts?)?/gi, " ")
            .replace(/(?:^|\s)\d+(?:\.\d+)?\s*w(?:atts?)?(?=\s|$|,)/gi, " ")
            .replace(/\s+/g, " ")
            .trim();

          currentSection.items.push({
            raw: stepBody,
            durationSecs: durSecs,
            repeat: itemRepeat,
            note: noteText,
            cadence: cadenceMatch ? `${cadenceMatch[1]} rpm` : "",
            ...intensity,
            ...zInfo
          });
        }
      }
      pushSectionIfNotEmpty();

      const flatSteps = [];
      sections.forEach(sec => {
        for (let r = 0; r < sec.repeat; r++) {
          sec.items.forEach(item => {
            for (let ir = 0; ir < item.repeat; ir++) {
              flatSteps.push({
                ...item,
                sectionTitle: sec.title,
                repIndex: sec.repeat > 1 ? r + 1 : (item.repeat > 1 ? ir + 1 : null),
                repTotal: sec.repeat > 1 ? sec.repeat : (item.repeat > 1 ? item.repeat : null)
              });
            }
          });
        }
      });

      const totalSecs = flatSteps.reduce((s, st) => s + st.durationSecs, 0);
      const zoneTimes = [0, 0, 0, 0, 0, 0, 0];
      let weightedFourthSum = 0;
      let totalJoules = 0;

      flatSteps.forEach(st => {
        const zIdx = Math.min(6, Math.max(0, parseInt(st.zone.replace("Z", ""), 10) - 1));
        zoneTimes[zIdx] += st.durationSecs;
        const fracFtp = (st.avgPct || 60) / 100;
        weightedFourthSum += Math.pow(fracFtp, 4) * st.durationSecs;
        totalJoules += (st.avgWatts || 0) * st.durationSecs;
      });

      const estIf = totalSecs > 0 ? Math.pow(weightedFourthSum / totalSecs, 0.25) : 0;
      const estTss = totalSecs > 0 ? Math.round(((totalSecs * (estIf * ftp) * estIf) / (ftp * 3600)) * 100) : 0;
      const estKj = Math.round(totalJoules / 1000);

      return { sections, flatSteps, totalSecs, estTss, estIf, estKj, zoneTimes };
    }

    function renderWorkoutStructureSvg(parsed, heightPx = 110, compact = false) {
      if (!parsed || !parsed.flatSteps.length || !parsed.totalSecs) return "";
      const maxPct = Math.max(115, ...parsed.flatSteps.map(s => Math.max(s.startPct, s.endPct) + 8));
      const viewW = 600;
      const viewH = heightPx;
      const padBottom = compact ? 2 : 18;
      const padTop = compact ? 3 : 10;
      const plotH = Math.max(20, viewH - padBottom - padTop);

      let cursorX = 0;
      const shapes = parsed.flatSteps.map(st => {
        const w = Math.max(1.5, (st.durationSecs / parsed.totalSecs) * viewW);
        const h1 = Math.max(4, (Math.min(maxPct, st.startPct) / maxPct) * plotH);
        const h2 = Math.max(4, (Math.min(maxPct, st.endPct) / maxPct) * plotH);
        const y1 = padTop + (plotH - h1);
        const y2 = padTop + (plotH - h2);
        const x1 = cursorX;
        const x2 = cursorX + w;
        const baseY = padTop + plotH;
        cursorX += w;

        const pts = `${x1.toFixed(1)},${baseY} ${x1.toFixed(1)},${y1.toFixed(1)} ${x2.toFixed(1)},${y2.toFixed(1)} ${x2.toFixed(1)},${baseY}`;
        return `<polygon points="${pts}" fill="${st.color}" fill-opacity="0.88" stroke="#0b1120" stroke-width="${compact ? 0.7 : 1.1}" />`;
      }).join("");

      const ftpY = padTop + (plotH - (100 / maxPct) * plotH);
      const ftpLine = !compact
        ? `<line x1="0" y1="${ftpY.toFixed(1)}" x2="${viewW}" y2="${ftpY.toFixed(1)}" stroke="rgba(248,250,252,0.35)" stroke-dasharray="4,4" stroke-width="1" />
           <text x="6" y="${Math.max(11, ftpY - 3).toFixed(1)}" fill="#94a3b8" font-size="10" font-weight="700">100% FTP</text>`
        : "";

      const axisLabels = !compact
        ? `<text x="4" y="${viewH - 4}" fill="#94a3b8" font-size="10">0:00</text>
           <text x="${viewW / 2}" y="${viewH - 4}" text-anchor="middle" fill="#94a3b8" font-size="10">${fmtDur(Math.round(parsed.totalSecs / 2))}</text>
           <text x="${viewW - 4}" y="${viewH - 4}" text-anchor="end" fill="#94a3b8" font-size="10">${fmtDur(parsed.totalSecs)}</text>`
        : "";

      return `
        <svg viewBox="0 0 ${viewW} ${viewH}" preserveAspectRatio="none" style="width:100%; height:${heightPx}px; display:block; background:#0b1120; border:1px solid var(--border); border-radius:8px;">
          ${shapes}
          ${ftpLine}
          ${axisLabels}
        </svg>
      `;
    }

    function renderMiniWorkoutChartHtml(description, heightPx = 42) {
      if (!description) return "";
      const parsed = parseIntervalsWorkoutSteps(description, getEffectiveFtp());
      if (!parsed.flatSteps.length) return "";
      const svg = renderWorkoutStructureSvg(parsed, heightPx, true);
      return `<div style="margin-top:6px;">${svg}</div>`;
    }

    function openWorkoutDetail(sourceType, key, dateStr = "", fallbackIdx = 0) {
      const modal = document.getElementById("workoutDetailModal");
      const titleEl = document.getElementById("workoutDetailTitle");
      const subEl = document.getElementById("workoutDetailSubtitle");
      const metaEl = document.getElementById("workoutDetailMeta");
      const bodyEl = document.getElementById("workoutDetailBody");
      if (!modal || !bodyEl) return;

      const ftp = getEffectiveFtp();
      let workoutObj = null;

      if (sourceType === "scheduled") {
        const pool = cachedAllUpcomingEvents.length ? cachedAllUpcomingEvents : cachedUpcoming;
        workoutObj = pool.find(e => e.id != null && String(e.id) === String(key));
        if (!workoutObj && dateStr) {
          const dayMatches = pool.filter(e => String(e.start_date_local || "").startsWith(dateStr));
          workoutObj = dayMatches[Number(fallbackIdx) || 0] || dayMatches[0];
        }
        if (workoutObj) {
          workoutObj = {
            badge: `Intervals.icu · ${workoutObj.category || "WORKOUT"}`,
            name: workoutObj.name || "Scheduled Workout",
            date: String(workoutObj.start_date_local || dateStr || "").slice(0, 10),
            type: workoutObj.type || "Ride",
            moving_time: Number(workoutObj.moving_time) || 0,
            tss: Number(workoutObj.icu_training_load) || 0,
            description: workoutObj.description || "",
            rationale: ""
          };
        }
      } else if (sourceType === "recommended") {
        const dayItem = get7DayPlanItems().find(d => d.dateStr === String(key));
        const rec = dayItem?.recommendation;
        if (rec) {
          workoutObj = {
            badge: rec.source || "12-Week Plan",
            name: rec.name || "Planned Session",
            date: dayItem.dateStr,
            type: rec.type || "Ride",
            moving_time: (Number(rec.durationMins) || 0) * 60,
            tss: Number(rec.tss) || 0,
            description: rec.description || "",
            rationale: rec.rationale || ""
          };
        }
      } else if (sourceType === "library") {
        const libItem = cachedWorkoutLibrary.find(w => String(w.id) === String(key));
        if (libItem) {
          workoutObj = {
            badge: `Library · ${libItem.folder || "Saved"}`,
            name: libItem.name || "Library Workout",
            date: "",
            type: libItem.type || "Ride",
            moving_time: Number(libItem.moving_time) || 0,
            tss: Number(libItem.icu_training_load) || 0,
            description: libItem.description || "",
            rationale: ""
          };
        }
      }

      if (!workoutObj) return;

      const parsed = parseIntervalsWorkoutSteps(workoutObj.description, ftp);
      const displaySecs = workoutObj.moving_time || parsed.totalSecs;
      const displayTss = workoutObj.tss ? Math.round(workoutObj.tss) : parsed.estTss;

      if (subEl) subEl.textContent = workoutObj.badge;
      if (titleEl) titleEl.textContent = workoutObj.name;
      if (metaEl) {
        const parts = [
          workoutObj.date || null,
          workoutObj.type,
          displaySecs ? fmtDur(displaySecs) : null,
          displayTss ? `${displayTss} TSS` : null,
          `FTP ${ftp}W`
        ].filter(Boolean);
        metaEl.textContent = parts.join(" • ");
      }

      const chartHtml = parsed.flatSteps.length
        ? `<div>
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:5px;">
              <span class="kpi-label">Interval Profile</span>
              <span class="sub">Width = Time • Height = % FTP</span>
            </div>
            ${renderWorkoutStructureSvg(parsed, 128, false)}
          </div>`
        : "";

      const metricsHtml = parsed.flatSteps.length
        ? `<div style="display:grid; grid-template-columns:repeat(4,1fr); gap:6px; text-align:center;">
            <div style="background:#0f172a; border:1px solid var(--border); border-radius:8px; padding:7px 4px;">
              <div class="sub">Duration</div>
              <div style="font-size:14px; font-weight:800; color:var(--text);">${fmtDur(displaySecs)}</div>
            </div>
            <div style="background:#0f172a; border:1px solid var(--border); border-radius:8px; padding:7px 4px;">
              <div class="sub">Load</div>
              <div style="font-size:14px; font-weight:800; color:var(--amber);">${displayTss} TSS</div>
            </div>
            <div style="background:#0f172a; border:1px solid var(--border); border-radius:8px; padding:7px 4px;">
              <div class="sub">Est. IF</div>
              <div style="font-size:14px; font-weight:800; color:var(--accent);">${parsed.estIf.toFixed(2)}</div>
            </div>
            <div style="background:#0f172a; border:1px solid var(--border); border-radius:8px; padding:7px 4px;">
              <div class="sub">Work</div>
              <div style="font-size:14px; font-weight:800; color:var(--green);">${parsed.estKj} kJ</div>
            </div>
          </div>`
        : "";

      const zLabels = ["Z1", "Z2", "Z3", "Z4", "Z5", "Z6", "Z7"];
      const zColors = ["#94a3b8", "#38bdf8", "#22c55e", "#f59e0b", "#f97316", "#ef4444", "#a78bfa"];
      const activeZones = parsed.zoneTimes
        .map((secs, idx) => ({ label: zLabels[idx], color: zColors[idx], secs }))
        .filter(z => z.secs > 0);

      const zoneBarHtml = activeZones.length && parsed.totalSecs > 0
        ? `<div style="background:#0f172a; border:1px solid var(--border); border-radius:9px; padding:9px 10px;">
            <div class="kpi-label" style="margin-bottom:6px;">Time in Target Zones</div>
            <div style="display:flex; height:10px; border-radius:999px; overflow:hidden; background:#1e293b; margin-bottom:7px;">
              ${activeZones.map(z => `<div style="width:${((z.secs / parsed.totalSecs) * 100).toFixed(1)}%; background:${z.color};"></div>`).join("")}
            </div>
            <div style="display:flex; flex-wrap:wrap; gap:8px; font-size:11px;">
              ${activeZones.map(z => `<span style="color:var(--text); font-weight:700;"><i class="dot" style="background:${z.color};"></i>${z.label} ${fmtDur(z.secs)} (${Math.round((z.secs / parsed.totalSecs) * 100)}%)</span>`).join("")}
            </div>
          </div>`
        : "";

      const stepsHtml = parsed.sections.length
        ? `<div style="display:flex; flex-direction:column; gap:8px;">
            <div class="kpi-label">Structured Intervals</div>
            ${parsed.sections.map(sec => `
              <div style="background:#0f172a; border:1px solid var(--border); border-radius:9px; padding:9px 10px;">
                <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:6px;">
                  <span style="font-weight:800; font-size:13px; color:var(--text);">${escapeHtml(sec.title)}</span>
                  ${sec.repeat > 1 ? `<span style="background:rgba(56,189,248,0.16); color:var(--accent); border:1px solid rgba(56,189,248,0.45); border-radius:999px; padding:1px 8px; font-size:11px; font-weight:800;">Repeat ${sec.repeat}x</span>` : ""}
                </div>
                <div style="display:flex; flex-direction:column; gap:5px;">
                  ${sec.items.map(it => `
                    <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; padding:6px 8px; background:rgba(15,23,42,0.85); border-left:3px solid ${it.color}; border-radius:6px;">
                      <div style="min-width:0;">
                        <div style="font-weight:700; color:var(--text); font-size:13px;">
                          ${it.repeat > 1 ? `${it.repeat}x · ` : ""}${fmtDur(it.durationSecs)} @ <span style="color:${it.color};">${escapeHtml(it.displayTarget)}</span>
                        </div>
                        ${(it.cadence || it.note) ? `<div class="sub" style="margin-top:1px;">${escapeHtml([it.cadence, it.note].filter(Boolean).join(" • "))}</div>` : ""}
                      </div>
                      <span style="font-size:11px; font-weight:800; color:${it.color}; background:rgba(255,255,255,0.04); border:1px solid ${it.color}44; border-radius:6px; padding:2px 6px; flex-shrink:0;">${it.zone}</span>
                    </div>
                  `).join("")}
                </div>
              </div>
            `).join("")}
          </div>`
        : "";

      const notesHtml = workoutObj.rationale
        ? `<div style="background:#0f172a; border:1px solid var(--border); border-radius:9px; padding:9px 10px;">
            <div class="kpi-label" style="margin-bottom:3px;">Coach Note</div>
            <div class="sub" style="color:var(--text);">${escapeHtml(workoutObj.rationale)}</div>
          </div>`
        : "";

      const rawTextHtml = workoutObj.description
        ? `<details style="background:#0f172a; border:1px solid var(--border); border-radius:9px; padding:8px 10px;">
            <summary style="cursor:pointer; font-size:11px; font-weight:700; color:var(--muted); text-transform:uppercase; letter-spacing:0.04em;">Raw Intervals.icu Workout Text</summary>
            <pre style="margin:8px 0 0 0; white-space:pre-wrap; font-family:ui-monospace, SFMono-Regular, Menlo, monospace; font-size:12px; color:var(--text);">${escapeHtml(workoutObj.description)}</pre>
          </details>`
        : `<div class="sub">No structured workout text attached to this event.</div>`;

      const actionBtnHtml = workoutObj.description
        ? `<div style="display:flex; gap:8px; flex-wrap:wrap; margin-top:2px;">
            <button type="button" class="secondary" onclick="loadWorkoutDetailIntoBuilder()">Open in Workout Builder</button>
          </div>`
        : "";

      window.__activeWorkoutDetail = workoutObj;
      bodyEl.innerHTML = [chartHtml, metricsHtml, zoneBarHtml, stepsHtml, notesHtml, rawTextHtml, actionBtnHtml].filter(Boolean).join("");
      modal.style.display = "flex";
    }

    function closeWorkoutDetail() {
      const modal = document.getElementById("workoutDetailModal");
      if (modal) modal.style.display = "none";
    }

    function loadWorkoutDetailIntoBuilder() {
      const w = window.__activeWorkoutDetail;
      if (!w) return;
      closeWorkoutDetail();
      goToPage(2);
      switchCoachTab("workout");
      const editor = document.getElementById("workoutEditor");
      const nameEl = document.getElementById("workoutName");
      const stepsEl = document.getElementById("workoutSteps");
      const dateEl = document.getElementById("workoutDate");
      if (editor) editor.style.display = "block";
      if (nameEl) nameEl.value = w.name || "Custom Workout";
      if (stepsEl) stepsEl.value = w.description || "";
      if (dateEl && w.date) dateEl.value = w.date;
    }

    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape") {
        const wModal = document.getElementById("workoutDetailModal");
        if (wModal && wModal.style.display !== "none") {
          closeWorkoutDetail();
          return;
        }
        const modal = document.getElementById("metricsHelpModal");
        if (modal && modal.style.display !== "none") {
          toggleMetricsHelp(false);
        }
      }
    });

    // ============================================================
    // BOOTSTRAP
    // ============================================================

    // ============================================================
    // EASY READ / LARGE TEXT MODE
    // ============================================================
    function applyEasyReadMode(enabled) {
      const isOn = Boolean(enabled);
      document.body.classList.toggle("easy-read", isOn);
      const btn = document.getElementById("easyReadToggleBtn");
      if (btn) {
        btn.classList.toggle("active", isOn);
        btn.textContent = isOn ? "Aa✓" : "Aa+";
        btn.setAttribute("aria-pressed", isOn ? "true" : "false");
      }
      if (typeof drawTrendChart === "function") drawTrendChart();
      if (typeof drawDailyLoadChart === "function") drawDailyLoadChart();
    }

    function toggleEasyReadMode() {
      const next = !document.body.classList.contains("easy-read");
      try {
        localStorage.setItem("coach_ana_easy_read_v1", next ? "1" : "0");
      } catch {}
      applyEasyReadMode(next);
      if (typeof setStatus === "function") {
        setStatus(next ? "Large text enabled" : "Standard text restored");
      }
    }

    function initEasyReadMode() {
      let saved = "1"; // Default ON so reading without glasses is immediately comfortable
      try {
        const raw = localStorage.getItem("coach_ana_easy_read_v1");
        if (raw === "0" || raw === "1") saved = raw;
      } catch {}
      applyEasyReadMode(saved === "1");
    }

    function initApp() {
      initEasyReadMode();
      renderFeedbackWidget();
      runClimbSimulation();

      const { athleteId, icuKey, geminiKey } = getCreds();
      const aEl = document.getElementById("athleteIdInput");
      const iEl = document.getElementById("icuKeyInput");
      const vEl = document.getElementById("anaVoiceSelect");
      if (vEl) vEl.value = ANA_GEMINI_VOICE;
      const gEl = document.getElementById("geminiKeyInput");
      if (aEl) aEl.value = athleteId;
      if (iEl) iEl.value = icuKey;
      if (gEl) gEl.value = geminiKey;

      try {
        cachedStravaArchive = safeJsonParse(localStorage.getItem("strava_archive_summary_v1") || "null");
      } catch {
        cachedStravaArchive = null;
      }
      renderStravaArchive();

      hydrateCachedData();
      armAutoWelcomeSpeech();

      if (icuKey) {
        syncAll(false);
      } else {
        setStatus("Tap Keys to start");
      }
    }

    document.addEventListener("DOMContentLoaded", initApp);
