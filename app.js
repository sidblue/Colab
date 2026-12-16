(function () {
  "use strict";

  function safeRegisterSw() {
    try {
      if ("serviceWorker" in navigator) {
        navigator.serviceWorker.register("./sw.js?v=407").then(function (reg) {
          if (reg && typeof reg.update === "function") reg.update();
        }).catch(function () {});
      }
    } catch (_) {}
  }
  safeRegisterSw();

  var DEFAULT_FTP = 280;
  var TARGET_WEIGHT = Number(localStorage.getItem("icu_target_weight_kg")) || 78.0;
  var TARGET_4M_WKG = Number(localStorage.getItem("icu_target_4m_wkg")) || 5.0;
  var MAX_PAGE_IDX = 4;

  var currentPageIdx = 0;
  var cachedWellness = [];
  var cachedRides = [];
  var cachedUpcoming = [];
  var cachedAllUpcomingEvents = [];
  var cachedWorkoutLibrary = [];
  var recommended7DayPlan = {};
  var PLAN_STORE_KEY = "icu_rec_7day_plan_v1";

  function safeJsonParse(raw, fallback) {
    if (!raw || typeof raw !== "string") return fallback;
    try {
      var parsed = JSON.parse(raw);
      return parsed === null && fallback !== undefined ? fallback : parsed;
    } catch (_) {
      return fallback;
    }
  }

  function formatLocalDateIso(d) {
    var y = d.getFullYear();
    var m = String(d.getMonth() + 1).padStart(2, "0");
    var day = String(d.getDate()).padStart(2, "0");
    return y + "-" + m + "-" + day;
  }

  function isoDate(offsetDays) {
    var d = new Date();
    d.setDate(d.getDate() + (offsetDays || 0));
    return formatLocalDateIso(d);
  }

  function fmtDur(secs) {
    if (!secs || secs <= 0) return "0m";
    var h = Math.floor(secs / 3600);
    var m = Math.round((secs % 3600) / 60);
    return h > 0 ? h + "h " + m + "m" : m + "m";
  }

  function fmtSleep(secs) {
    if (!secs || secs <= 0) return "--";
    var h = Math.floor(secs / 3600);
    var m = Math.round((secs % 3600) / 60);
    return h + "h " + String(m).padStart(2, "0") + "m";
  }

  function escapeHtml(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function parseDurationSeconds(val) {
    if (val == null) return 0;
    var s = String(val).trim().replace(/,/g, "");
    if (!s) return 0;
    if (s.indexOf(":") !== -1) {
      var parts = s.split(":").map(function (p) { return Number(p.trim()); }).filter(function (n) { return Number.isFinite(n); });
      if (parts.length === 3) return (parts[0] * 3600) + (parts[1] * 60) + parts[2];
      if (parts.length === 2) return (parts[0] * 60) + parts[1];
    }
    var num = Number(s);
    return Number.isFinite(num) && num >= 0 ? num : 0;
  }

  var skippedPlanDates = safeJsonParse(localStorage.getItem("icu_skipped_plan_dates_v1"), {});
  var powerCurve = null;
  var chartMode = "load";
  var activeCoachTab = "brief";
  var selectedClimbRideId = null;
  var selectedDebriefRideId = null;
  var debriefWindowDays = 7;
  var lastDebriefAnalysisText = "";
  var coachChatHistory = [];
  var lastParsedGpx = null;
  var cachedStravaArchive = null;

  var selectedFeelScore =
    localStorage.getItem("icu_manual_feel_date") === isoDate(0)
      ? (Number(localStorage.getItem("icu_manual_feel_10") || 0) || null)
      : null;
  var restOverrideToday =
    localStorage.getItem("icu_rest_override_date") === isoDate(0) &&
    localStorage.getItem("icu_rest_override_val") === "1";

  function ensureVisibleContent() {
    try {
      if (document.body) {
        document.body.style.opacity = "1";
        document.body.style.visibility = "visible";
      }
      var splash = document.getElementById("anaSplash");
      if (splash && !document.getElementById("pagesTrack")) {
        splash.classList.add("hidden");
        splash.style.display = "none";
      }
    } catch (_) {}
  }

  function clearErrorBanner() {
    try {
      var errBox = document.getElementById("errorBox");
      if (errBox) {
        errBox.textContent = "";
        errBox.style.display = "none";
      }
    } catch (_) {}
  }

  window.addEventListener("error", function (event) {
    try {
      var msg = (event && event.message) ? String(event.message) : "";
      if (!msg) return;
      var errBox = document.getElementById("errorBox");
      if (errBox) {
        errBox.textContent = "Error: " + msg;
        errBox.style.display = "block";
      }
      ensureVisibleContent();
    } catch (_) {}
  });

  // ============================================================
  // COACH TABS & UI HANDLERS (PREVENTS ReferenceError ON INLINE HANDLERS)
  // ============================================================
  function normalizeCoachTab(tabName) {
    var t = String(tabName || "brief").toLowerCase().trim();
    if (t === "coach" || t === "brief" || t === "daily" || t === "chat") return "brief";
    if (t === "workout" || t === "workouts" || t === "builder") return "workout";
    if (t === "climb" || t === "climbsim" || t === "climb sim" || t === "sim") return "climb";
    return t;
  }

  function switchCoachTab(tabName) {
    var normalized = normalizeCoachTab(tabName);
    activeCoachTab = normalized;

    var tabMap = {
      brief: ["coachTabBrief", "coachPanelBrief", "briefPanel", "coachBriefSection"],
      workout: ["coachTabWorkout", "coachPanelWorkout", "workoutPanel", "coachWorkoutSection"],
      climb: ["coachTabClimb", "coachPanelClimb", "climbPanel", "coachClimbSection"]
    };

    var buttons = document.querySelectorAll("[data-coach-tab], .coach-tab, .sub-tab");
    buttons.forEach(function (btn) {
      var btnTab = normalizeCoachTab(btn.getAttribute("data-coach-tab") || btn.dataset.tab || btn.textContent);
      var isMatch = btnTab === normalized;
      if (btn.getAttribute("data-coach-tab") || btn.dataset.tab) {
        btn.classList.toggle("active", isMatch);
        btn.setAttribute("aria-selected", isMatch ? "true" : "false");
      }
    });

    ["brief", "workout", "climb"].forEach(function (key) {
      var ids = tabMap[key] || [];
      var activeKey = key === normalized;
      ids.forEach(function (id) {
        var el = document.getElementById(id);
        if (el) {
          el.classList.toggle("active", activeKey);
          el.style.display = activeKey ? "" : "none";
        }
      });
    });

    if (typeof window.onCoachTabSwitched === "function") {
      try { window.onCoachTabSwitched(normalized); } catch (_) {}
    }
    clearErrorBanner();
  }
  window.switchCoachTab = switchCoachTab;
  window.setCoachTab = switchCoachTab;

  var PlanStore = {
    getOverrides: function () {
      var raw = safeJsonParse(localStorage.getItem(PLAN_STORE_KEY), {});
      return (raw && typeof raw === "object" && !Array.isArray(raw)) ? raw : {};
    },
    saveDays: function (daysArray) {
      if (!Array.isArray(daysArray) || !daysArray.length) return {};
      var ftp = getEffectiveFtp();
      var current = this.getOverrides();
      daysArray.forEach(function (item) {
        if (!item || !item.date) return;
        var dateStr = String(item.date).slice(0, 10);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return;
        var isRest = Boolean(item.isRest) || String(item.type || "").toLowerCase() === "rest" || Number(item.durationMins) === 0;
        var desc = String(item.description || "").trim();
        if (!isRest && !desc && Array.isArray(item.steps) && typeof window.formatKarooSafeSteps === "function") {
          desc = window.formatKarooSafeSteps(item.steps, ftp);
        }
        if (!isRest && desc && typeof window.sanitizeIcuWorkoutForKaroo === "function") {
          desc = window.sanitizeIcuWorkoutForKaroo(desc, ftp);
        }
        current[dateStr] = {
          source: "Coach Ana · AI Plan",
          isCoachOverride: true,
          isRest: isRest,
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
    clearAll: function () {
      recommended7DayPlan = {};
      localStorage.removeItem(PLAN_STORE_KEY);
      window.dispatchEvent(new CustomEvent("coachPlanUpdated", { detail: {} }));
    }
  };
  window.PlanStore = PlanStore;

  function enterCoachApp(targetPage) {
    if (typeof targetPage !== "number") targetPage = 0;
    window.__coachBootTargetPage = null;
    if (typeof window.__clearWelcomeUnlockListeners === "function") {
      window.__clearWelcomeUnlockListeners();
    }
    if (typeof window.speakAnaWelcomeBack === "function") {
      window.speakAnaWelcomeBack(false);
    }
    var splash = document.getElementById("anaSplash");
    if (splash) {
      splash.classList.add("hidden");
      splash.style.display = "none";
    }
    goToPage(targetPage);
    ensureVisibleContent();
  }
  window.enterCoachApp = enterCoachApp;

  function goToPage(idx, instant) {
    var clamped = Math.max(0, Math.min(MAX_PAGE_IDX, Number(idx) || 0));
    var changed = clamped !== currentPageIdx;
    currentPageIdx = clamped;

    var track = document.getElementById("pagesTrack");
    if (track) {
      if (instant) track.classList.add("dragging");
      track.style.transform = "translate3d(-" + (clamped * 100) + "%, 0, 0)";
      if (instant) {
        track.offsetHeight;
        track.classList.remove("dragging");
      }
    }

    for (var i = 0; i <= MAX_PAGE_IDX; i++) {
      var pageEl = document.getElementById("page" + i);
      if (pageEl) pageEl.classList.toggle("active", i === clamped);
      var navBtn = document.getElementById("navBtn" + i);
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
      try { window.scrollTo({ top: 0, behavior: "smooth" }); } catch (_) {}
    }
    if (clamped === 1) {
      requestAnimationFrame(function () {
        if (typeof window.drawTrendChart === "function") window.drawTrendChart();
        if (typeof window.drawDailyLoadChart === "function") window.drawDailyLoadChart();
        if (typeof window.drawStravaYearlyChart === "function") window.drawStravaYearlyChart();
      });
    }
    if (clamped === 3) {
      requestAnimationFrame(function () {
        var activeRide = typeof window.getSelectedDebriefRide === "function" ? window.getSelectedDebriefRide() : null;
        if (activeRide && typeof window.renderLastRidePowerZones === "function") window.renderLastRidePowerZones(activeRide);
        if (typeof window.drawStravaYearlyChart === "function") window.drawStravaYearlyChart();
      });
    }
    if (clamped === 4) {
      requestAnimationFrame(function () {
        if (typeof window.render7DayCalendar === "function") window.render7DayCalendar();
        if (!cachedWorkoutLibrary.length && getCreds().icuKey && typeof window.loadIcuWorkoutLibrary === "function") {
          window.loadIcuWorkoutLibrary(false);
        }
      });
    }
  }
  window.goToPage = goToPage;

  (function enablePageSwipe() {
    var track = document.getElementById("pagesTrack");
    if (!track) return;

    var startX = 0;
    var startY = 0;
    var startTime = 0;
    var deltaX = 0;
    var lockAxis = null;
    var active = false;

    document.addEventListener("touchstart", function (e) {
      if (!e.touches || e.touches.length !== 1) return;
      var x = e.touches[0].clientX;
      var vw = window.innerWidth || document.documentElement.clientWidth;

      if (x < 28 || x > vw - 28) {
        active = false;
        return;
      }
      if (e.target && e.target.closest && e.target.closest("canvas, input, textarea, select, table, .tab-bar, #coachChatThread")) {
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

    document.addEventListener("touchmove", function (e) {
      if (!active || !e.touches || e.touches.length !== 1) return;
      var dx = e.touches[0].clientX - startX;
      var dy = e.touches[0].clientY - startY;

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
        var atStart = currentPageIdx === 0 && dx > 0;
        var atEnd = currentPageIdx === MAX_PAGE_IDX && dx < 0;
        deltaX = (atStart || atEnd) ? dx * 0.28 : dx;

        var vw = (track.parentElement && track.parentElement.clientWidth) || window.innerWidth || 1;
        var pct = -currentPageIdx * 100 + (deltaX / vw) * 100;
        track.style.transform = "translate3d(" + pct + "%, 0, 0)";
      }
    }, { passive: true });

    var finishSwipe = function () {
      if (!active) return;
      active = false;
      track.classList.remove("dragging");

      if (lockAxis !== "x") return;

      var vw = (track.parentElement && track.parentElement.clientWidth) || window.innerWidth || 360;
      var elapsed = Math.max(1, Date.now() - startTime);
      var velocity = Math.abs(deltaX) / elapsed;
      var shouldAdvance = Math.abs(deltaX) > vw * 0.22 || (velocity > 0.45 && Math.abs(deltaX) > 30);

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

  function getCreds() {
    return {
      athleteId: (localStorage.getItem("icu_athlete_id") || "i304327").trim(),
      icuKey: (localStorage.getItem("icu_key") || "").trim(),
      geminiKey: (localStorage.getItem("gemini_key") || "").trim()
    };
  }
  window.getCreds = getCreds;

  function setStatus(msg) {
    var el = document.getElementById("statusText");
    if (el) el.textContent = msg;
  }
  window.setStatus = setStatus;

  function showError(msg) {
    var box = document.getElementById("errorBox");
    if (!box) return;
    var text = msg ? String(msg).trim() : "";
    box.textContent = text;
    box.style.display = text ? "block" : "";
  }
  window.showError = showError;

  function syncSettingsDrawerFields() {
    var creds = getCreds();
    var idEl = document.getElementById("athleteIdInput");
    var icuEl = document.getElementById("icuKeyInput");
    var gemEl = document.getElementById("geminiKeyInput");
    var voiceEl = document.getElementById("anaVoiceSelect");
    var ftpEl = document.getElementById("settingsFtpInput");
    var wtEl = document.getElementById("settingsTargetWeightInput");
    var wkgEl = document.getElementById("settingsTargetWkgInput");
    var easyBtn = document.getElementById("settingsEasyReadBtn");

    if (idEl) idEl.value = creds.athleteId;
    if (icuEl) icuEl.value = creds.icuKey;
    if (gemEl) gemEl.value = creds.geminiKey;
    if (voiceEl && typeof window.ANA_GEMINI_VOICE !== "undefined") voiceEl.value = window.ANA_GEMINI_VOICE;
    if (ftpEl) ftpEl.value = localStorage.getItem("icu_manual_ftp_w") || "";
    if (wtEl) wtEl.value = TARGET_WEIGHT.toFixed(1);
    if (wkgEl) wkgEl.value = TARGET_4M_WKG.toFixed(1);
    if (easyBtn) {
      var isEasy = document.body.classList.contains("easy-read");
      easyBtn.textContent = isEasy ? "On" : "Off";
      easyBtn.classList.toggle("active", isEasy);
    }
  }
  window.syncSettingsDrawerFields = syncSettingsDrawerFields;

  function toggleSettings(forceOpen) {
    var panel = document.getElementById("settingsPanel");
    var gearBtn = document.getElementById("settingsGearBtn");
    if (!panel) return;
    var willOpen = typeof forceOpen === "boolean" ? forceOpen : !panel.classList.contains("open");
    if (willOpen) syncSettingsDrawerFields();
    panel.classList.toggle("open", willOpen);
    if (gearBtn) gearBtn.classList.toggle("active", willOpen);
  }
  window.toggleSettings = toggleSettings;

  function toggleKeyVisibility(inputId, btn) {
    var inp = document.getElementById(inputId);
    if (!inp) return;
    var showing = inp.type === "text";
    inp.type = showing ? "password" : "text";
    if (btn) btn.textContent = showing ? "Show" : "Hide";
  }
  window.toggleKeyVisibility = toggleKeyVisibility;

  function testAnaVoice() {
    if (typeof window.speakAnaPhrase === "function") {
      window.speakAnaPhrase("Hi, I am Coach Ana. Your voice settings are ready.");
    }
  }
  window.testAnaVoice = testAnaVoice;

  function clearAppCacheAndReload() {
    setStatus("Clearing cache...");
    var cleanup = [];
    try {
      if ("caches" in window) {
        cleanup.push(caches.keys().then(function (keys) {
          return Promise.all(keys.map(function (k) { return caches.delete(k); }));
        }));
      }
      if ("serviceWorker" in navigator) {
        cleanup.push(navigator.serviceWorker.getRegistrations().then(function (regs) {
          return Promise.all(regs.map(function (r) { return r.unregister(); }));
        }));
      }
    } catch (_) {}
    Promise.all(cleanup).catch(function () {}).then(function () {
      window.location.reload();
    });
  }
  window.clearAppCacheAndReload = clearAppCacheAndReload;

  function saveKeys() {
    var athleteId = (document.getElementById("athleteIdInput") && document.getElementById("athleteIdInput").value.trim()) || "i304327";
    var icuKey = (document.getElementById("icuKeyInput") && document.getElementById("icuKeyInput").value.trim()) || "";
    var geminiKey = (document.getElementById("geminiKeyInput") && document.getElementById("geminiKeyInput").value.trim()) || "";

    localStorage.setItem("icu_athlete_id", athleteId);
    localStorage.setItem("icu_key", icuKey);
    localStorage.setItem("gemini_key", geminiKey);

    var ftpVal = Number((document.getElementById("settingsFtpInput") && document.getElementById("settingsFtpInput").value) || 0);
    if (ftpVal >= 100 && ftpVal <= 600) {
      localStorage.setItem("icu_manual_ftp_w", String(Math.round(ftpVal)));
    } else {
      localStorage.removeItem("icu_manual_ftp_w");
    }

    var wtVal = Number((document.getElementById("settingsTargetWeightInput") && document.getElementById("settingsTargetWeightInput").value) || 0);
    if (wtVal >= 45 && wtVal <= 130) {
      TARGET_WEIGHT = Number(wtVal.toFixed(1));
      localStorage.setItem("icu_target_weight_kg", String(TARGET_WEIGHT));
    }

    var wkgVal = Number((document.getElementById("settingsTargetWkgInput") && document.getElementById("settingsTargetWkgInput").value) || 0);
    if (wkgVal >= 2.5 && wkgVal <= 7.5) {
      TARGET_4M_WKG = Number(wkgVal.toFixed(1));
      localStorage.setItem("icu_target_4m_wkg", String(TARGET_4M_WKG));
    }

    toggleSettings(false);
    if (typeof window.renderAll === "function") window.renderAll();
    if (icuKey) {
      syncAll(true);
    } else {
      setStatus("Settings saved");
    }
  }
  window.saveKeys = saveKeys;

  function get42dEstimatedFtp() {
    var fromCurve = powerCurve && powerCurve.eftp;
    if (Number.isFinite(Number(fromCurve)) && Number(fromCurve) > 50) return Math.round(Number(fromCurve));
    try {
      var cached = safeJsonParse(localStorage.getItem("icu_cache_power_curve_42d") || "null");
      if (cached && Number.isFinite(Number(cached.eftp)) && Number(cached.eftp) > 50) {
        return Math.round(Number(cached.eftp));
      }
    } catch (_) {}
    return null;
  }

  function getEffectiveFtp() {
    var manualFtp = Number(localStorage.getItem("icu_manual_ftp_w") || 0);
    if (manualFtp >= 100 && manualFtp <= 600) return Math.round(manualFtp);
    var est42d = get42dEstimatedFtp();
    if (est42d) return est42d;
    var latestWithFtp = cachedWellness.slice().reverse().find(function (w) { return w && w.ftp && w.ftp > 0; });
    return latestWithFtp ? Math.round(latestWithFtp.ftp) : DEFAULT_FTP;
  }
  window.getEffectiveFtp = getEffectiveFtp;

  function getLatestWeight() {
    var latestWithW = cachedWellness.slice().reverse().find(function (w) { return w && w.weight && w.weight > 0; });
    return latestWithW ? Number(latestWithW.weight) : 83.0;
  }
  window.getLatestWeight = getLatestWeight;

  async function icuFetch(path, options) {
    options = options || {};
    var creds = getCreds();
    if (!creds.icuKey) throw new Error("Missing Intervals.icu API key. Tap the settings gear to configure.");

    var url = "https://intervals.icu/api/v1/athlete/" + encodeURIComponent(creds.athleteId) + path;
    var headers = Object.assign(
      {
        "Authorization": "Basic " + btoa("API_KEY:" + creds.icuKey),
        "Content-Type": "application/json"
      },
      options.headers || {}
    );
    var res = await fetch(url, Object.assign({}, options, { headers: headers }));

    if (!res.ok) {
      var txt = await res.text().catch(function () { return ""; });
      throw new Error("Intervals.icu (" + res.status + "): " + (txt.slice(0, 140) || res.statusText));
    }

    var ct = res.headers.get("content-type") || "";
    return ct.indexOf("application/json") !== -1 ? res.json() : res.text();
  }
  window.icuFetch = icuFetch;

  async function syncAll(forceAi) {
    forceAi = Boolean(forceAi);
    var creds = getCreds();
    if (!creds.icuKey) {
      toggleSettings(true);
      setStatus("Add API keys");
      return;
    }

    var syncBtn = document.getElementById("syncBtn");
    if (syncBtn) syncBtn.disabled = true;
    showError("");
    setStatus("Syncing...");

    try {
      var oldest = isoDate(-14);
      var newest = isoDate(0);
      var future = isoDate(14);

      var results = await Promise.all([
        icuFetch("/wellness?oldest=" + oldest + "&newest=" + newest),
        icuFetch("/activities?oldest=" + oldest + "&newest=" + newest),
        icuFetch("/events?oldest=" + newest + "&newest=" + future).catch(function () { return []; })
      ]);

      var wellness = results[0];
      var activities = results[1];
      var events = results[2];

      cachedWellness = Array.isArray(wellness) ? wellness : [];
      cachedRides = (Array.isArray(activities) ? activities : [])
        .filter(function (a) { return /Ride|VirtualRide|GravelRide|MountainBikeRide/i.test(a.type || ""); })
        .sort(function (a, b) { return String(b.start_date_local || "").localeCompare(String(a.start_date_local || "")); });

      cachedAllUpcomingEvents = (Array.isArray(events) ? events : [])
        .sort(function (a, b) { return String(a.start_date_local || "").localeCompare(String(b.start_date_local || "")); });
      cachedUpcoming = cachedAllUpcomingEvents.filter(function (e) { return e.category === "WORKOUT"; });

      localStorage.setItem("icu_cache_wellness", JSON.stringify(cachedWellness));
      localStorage.setItem("icu_cache_rides", JSON.stringify(cachedRides));
      localStorage.setItem("icu_cache_upcoming", JSON.stringify(cachedUpcoming));
      localStorage.setItem("icu_cache_all_events", JSON.stringify(cachedAllUpcomingEvents));

      restOverrideToday =
        localStorage.getItem("icu_rest_override_date") === isoDate(0) &&
        localStorage.getItem("icu_rest_override_val") === "1";
      if (typeof window.renderAll === "function") window.renderAll();
      if (typeof window.fetchWeather === "function") window.fetchWeather();

      var nowStr = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
      setStatus("Synced " + nowStr);
      if (typeof window.generateDailyBrief === "function") window.generateDailyBrief(forceAi);
    } catch (err) {
      showError((err && err.message) || "Sync failed");
      setStatus("Sync error");
    } finally {
      if (syncBtn) syncBtn.disabled = false;
      ensureVisibleContent();
    }
  }
  window.syncAll = syncAll;

  function hydrateCachedData() {
    try {
      cachedWellness = safeJsonParse(localStorage.getItem("icu_cache_wellness") || "[]", []);
      cachedRides = safeJsonParse(localStorage.getItem("icu_cache_rides") || "[]", []);
      cachedUpcoming = safeJsonParse(localStorage.getItem("icu_cache_upcoming") || "[]", []);
      cachedAllUpcomingEvents = safeJsonParse(localStorage.getItem("icu_cache_all_events") || "[]", []);
      if (!cachedAllUpcomingEvents.length && cachedUpcoming.length) cachedAllUpcomingEvents = cachedUpcoming.slice();
      cachedWorkoutLibrary = safeJsonParse(localStorage.getItem("icu_cache_workout_library") || "[]", []);
      recommended7DayPlan = safeJsonParse(localStorage.getItem(PLAN_STORE_KEY) || "{}", {});
    } catch (_) {
      cachedWellness = [];
      cachedRides = [];
      cachedUpcoming = [];
    }

    var savedBrief = localStorage.getItem("icu_cached_brief");
    if (savedBrief) {
      var out = document.getElementById("coachOutput");
      if (out) out.textContent = savedBrief;
    }

    if (typeof window.renderAll === "function") window.renderAll();
    ensureVisibleContent();
  }
  window.hydrateCachedData = hydrateCachedData;

  function initApp() {
    ensureVisibleContent();
    var startInput = document.getElementById("plan12wStartInput");
    if (startInput && !startInput.dataset.boundChange) {
      startInput.dataset.boundChange = "1";
      startInput.addEventListener("change", function () {
        if (typeof window.set12WeekStartDate === "function" && startInput.value) {
          window.set12WeekStartDate(startInput.value);
        }
      });
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initApp);
  } else {
    initApp();
  }
})();
