if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("./sw.js?v=404").then(reg => reg.update()).catch(() => {});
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
    const PLAN_STORE_KEY = "icu_rec_7day_plan_v1";

    function safeJsonParse(raw, fallback) {
      if (!raw || typeof raw !== "string") return fallback;
      try {
        const parsed = JSON.parse(raw);
        return parsed === null && fallback !== undefined ? fallback : parsed;
      } catch (_) {
        return fallback;
      }
    }

    // ============================================================
    // DATE & FORMATTING HELPERS (DECLARED BEFORE INITIAL STATE)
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

    function parseDurationSeconds(val) {
      if (val == null) return 0;
      const s = String(val).trim().replace(/,/g, "");
      if (!s) return 0;
      if (s.includes(":")) {
        const parts = s.split(":").map(p => Number(p.trim())).filter(n => Number.isFinite(n));
        if (parts.length === 3) return (parts[0] * 3600) + (parts[1] * 60) + parts[2];
        if (parts.length === 2) return (parts[0] * 60) + parts[1];
      }
      const num = Number(s);
      return Number.isFinite(num) && num >= 0 ? num : 0;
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

    // ============================================================
    // NAVIGATION & SWIPE DECK
    // ============================================================
    function enterCoachApp(targetPage = 0) {
      window.__coachBootTargetPage = null;
      if (typeof window.__clearWelcomeUnlockListeners === "function") {
        window.__clearWelcomeUnlockListeners();
      }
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
        const navBtn = document.getElementById("navBtn" + i);
        if (navBtn) {
          navBtn.classList.toggle("active", i === clamped);
          if (i === clamped) {
            navBtn.setAttribute("aria-current", "page");
          } else {
            navBtn.removeAttribute("aria-current");
          }
        }
      }

      if (changed) {
        window.scrollTo({ top: 0, behavior: "smooth" });
      }
      if (clamped === 1) {
        requestAnimationFrame(() => {
          if (typeof drawTrendChart === "function") drawTrendChart();
          if (typeof drawDailyLoadChart === "function") drawDailyLoadChart();
          if (typeof drawStravaYearlyChart === "function") drawStravaYearlyChart();
        });
      }
      if (clamped === 3) {
        requestAnimationFrame(() => {
          const activeRide = typeof getSelectedDebriefRide === "function" ? getSelectedDebriefRide() : null;
          if (activeRide && typeof renderLastRidePowerZones === "function") renderLastRidePowerZones(activeRide);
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
        if (e.target.closest("canvas, input, textarea, select, table, .tab-bar, #coachChatThread")) {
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
      if (icuKey) {
        syncAll(true);
      } else {
        setStatus("Settings saved");
      }
    }

    function get42dEstimatedFtp() {
      const fromCurve = powerCurve?.eftp;
      if (Number.isFinite(Number(fromCurve)) && Number(fromCurve) > 50) return Math.round(Number(fromCurve));
      try {
        const cached = safeJsonParse(localStorage.getItem("icu_cache_power_curve_42d") || "null");
        if (cached && Number.isFinite(Number(cached.eftp)) && Number(cached.eftp) > 50) {
          return Math.round(Number(cached.eftp));
        }
      } catch {}
      return null;
    }

    function getEffectiveFtp() {
      const manualFtp = Number(localStorage.getItem("icu_manual_ftp_w") || 0);
      if (manualFtp >= 100 && manualFtp <= 600) return Math.round(manualFtp);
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
    // INTERVALS.ICU API FETCHING
    // ============================================================
    async function icuFetch(path, options = {}) {
      const { athleteId, icuKey } = getCreds();
      if (!icuKey) throw new Error("Missing Intervals.icu API key. Tap the settings gear to configure.");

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
        cachedUpcoming = cachedAllUpcomingEvents.filter(e => e.category === "WORKOUT");

        localStorage.setItem("icu_cache_wellness", JSON.stringify(cachedWellness));
        localStorage.setItem("icu_cache_rides", JSON.stringify(cachedRides));
        localStorage.setItem("icu_cache_upcoming", JSON.stringify(cachedUpcoming));
        localStorage.setItem("icu_cache_all_events", JSON.stringify(cachedAllUpcomingEvents));

        restOverrideToday =
          localStorage.getItem("icu_rest_override_date") === isoDate(0) &&
          localStorage.getItem("icu_rest_override_val") === "1";
        if (typeof renderAll === "function") renderAll();
        if (typeof fetchWeather === "function") fetchWeather();

        const nowStr = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
        setStatus(`Synced ${nowStr}`);
        if (typeof generateDailyBrief === "function") generateDailyBrief(forceAi);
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
        cachedWellness = safeJsonParse(localStorage.getItem("icu_cache_wellness") || "[]", []);
        cachedRides = safeJsonParse(localStorage.getItem("icu_cache_rides") || "[]", []);
        cachedUpcoming = safeJsonParse(localStorage.getItem("icu_cache_upcoming") || "[]", []);
        cachedAllUpcomingEvents = safeJsonParse(localStorage.getItem("icu_cache_all_events") || "[]", []);
        if (!cachedAllUpcomingEvents.length && cachedUpcoming.length) cachedAllUpcomingEvents = [...cachedUpcoming];
        cachedWorkoutLibrary = safeJsonParse(localStorage.getItem("icu_cache_workout_library") || "[]", []);
        recommended7DayPlan = safeJsonParse(localStorage.getItem(PLAN_STORE_KEY) || "{}", {});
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

      if (typeof renderAll === "function") renderAll();
    }

    function initApp() {
      const startInput = document.getElementById("plan12wStartInput");
      if (startInput && !startInput.dataset.boundChange) {
        startInput.dataset.boundChange = "1";
        startInput.addEventListener("change", () => {
          if (typeof set12WeekStartDate === "function" && startInput.value) {
            set12WeekStartDate(startInput.value);
          }
        });
      }
    }

    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", initApp);
    } else {
      initApp();
    }
