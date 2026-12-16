(function () {
  "use strict";

  function safeRegisterSw() {
    try {
      if ("serviceWorker" in navigator) {
        navigator.serviceWorker.register("./sw.js?v=411").then(function (reg) {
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
  var PLAN_12W_START_KEY = "icu_12w_plan_start_v1";
  var EASY_READ_KEY = "coach_ana_easy_read_v1";

  var chartMode = "load";
  var activeCoachTab = "brief";
  var selectedDebriefRideId = null;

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

  function escapeHtml(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function showError(msg) {
    var box = document.getElementById("errorBox");
    if (!box) return;
    var text = msg ? String(msg).trim() : "";
    box.textContent = text;
    box.style.display = text ? "block" : "none";
  }
  window.showError = showError;

  function clearErrorBanner() {
    showError("");
  }

  function ensureVisibleContent() {
    try {
      if (document.body) {
        document.body.style.opacity = "1";
        document.body.style.visibility = "visible";
      }
      var splash = document.getElementById("anaSplash");
      if (splash) {
        splash.classList.add("hidden");
        splash.style.display = "none";
      }
    } catch (_) {}
  }

  window.addEventListener("error", function (event) {
    try {
      var msg = (event && event.message) ? String(event.message) : "";
      if (!msg) return;
      showError("Error: " + msg);
      ensureVisibleContent();
    } catch (_) {}
  });

  function applyEasyReadState(enabled) {
    var isOn = Boolean(enabled);
    if (document.body) {
      document.body.classList.toggle("easy-read", isOn);
    }
    try {
      localStorage.setItem(EASY_READ_KEY, isOn ? "1" : "0");
    } catch (_) {}
    var settingsBtn = document.getElementById("settingsEasyReadBtn");
    if (settingsBtn) {
      settingsBtn.textContent = isOn ? "Easy Read: On" : "Easy Read: Off";
      settingsBtn.classList.toggle("active", isOn);
    }
    var headerBtn = document.getElementById("easyReadBtn");
    if (headerBtn) {
      headerBtn.classList.toggle("active", isOn);
      headerBtn.setAttribute("aria-pressed", isOn ? "true" : "false");
    }
  }

  function toggleEasyReadMode(forceState) {
    var currentOn = document.body ? document.body.classList.contains("easy-read") : false;
    var nextOn = typeof forceState === "boolean" ? forceState : !currentOn;
    applyEasyReadState(nextOn);
    clearErrorBanner();
    return nextOn;
  }
  window.toggleEasyReadMode = toggleEasyReadMode;

  function toggleHelpModal(forceOpen) {
    var modal = document.getElementById("helpModal");
    if (!modal) return;
    var willOpen = typeof forceOpen === "boolean" ? forceOpen : !modal.classList.contains("open");
    modal.classList.toggle("open", willOpen);
    modal.style.display = willOpen ? "block" : "none";
  }
  window.toggleHelpModal = toggleHelpModal;
  window.openHelpModal = function () { toggleHelpModal(true); };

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
      if (!btn.hasAttribute("data-coach-tab") && !btn.dataset.tab) return;
      var btnTab = normalizeCoachTab(btn.getAttribute("data-coach-tab") || btn.dataset.tab);
      var isMatch = btnTab === normalized;
      btn.classList.toggle("active", isMatch);
      btn.setAttribute("aria-selected", isMatch ? "true" : "false");
    });

    ["brief", "workout", "climb"].forEach(function (key) {
      var activeKey = key === normalized;
      (tabMap[key] || []).forEach(function (id) {
        var el = document.getElementById(id);
        if (el) {
          el.classList.toggle("active", activeKey);
          el.style.display = activeKey ? "block" : "none";
        }
      });
    });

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
      var current = this.getOverrides();
      daysArray.forEach(function (item) {
        if (!item || !item.date) return;
        var dateStr = String(item.date).slice(0, 10);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return;
        var isRest = Boolean(item.isRest) || String(item.type || "").toLowerCase() === "rest" || Number(item.durationMins) === 0;
        current[dateStr] = {
          source: "Coach Ana · Plan",
          isRest: isRest,
          name: String(item.title || item.name || (isRest ? "Rest & Recovery Day" : "Coach Session")).trim(),
          durationMins: isRest ? 0 : Math.max(15, Math.round(Number(item.durationMins) || 60)),
          tss: isRest ? 0 : Math.max(0, Math.round(Number(item.targetTSS ?? item.tss) || 50)),
          rationale: String(item.rationale || "Scheduled for readiness & progression.").trim()
        };
      });
      recommended7DayPlan = current;
      localStorage.setItem(PLAN_STORE_KEY, JSON.stringify(current));
      render7DayCalendar();
      return current;
    }
  };
  window.PlanStore = PlanStore;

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
      if (navBtn) navBtn.classList.toggle("active", i === clamped);
      var pillBtn = document.getElementById("pill" + i);
      if (pillBtn) pillBtn.classList.toggle("active", i === clamped);
    }

    if (changed) {
      try { window.scrollTo({ top: 0, behavior: "smooth" }); } catch (_) {}
    }
    if (clamped === 1) {
      requestAnimationFrame(function () {
        drawTrendChart();
        drawDailyLoadChart();
      });
    }
    if (clamped === 3) {
      requestAnimationFrame(function () {
        renderDebrief();
      });
    }
    if (clamped === 4) {
      requestAnimationFrame(function () {
        render7DayCalendar();
      });
    }
  }
  window.goToPage = goToPage;

  (function enablePageSwipe() {
    var track = document.getElementById("pagesTrack");
    if (!track) return;

    var startX = 0;
    var startY = 0;
    var deltaX = 0;
    var lockAxis = null;
    var active = false;

    document.addEventListener("touchstart", function (e) {
      if (!e.touches || e.touches.length !== 1) return;
      var x = e.touches[0].clientX;
      var vw = window.innerWidth || document.documentElement.clientWidth;
      if (x < 24 || x > vw - 24) {
        active = false;
        return;
      }
      if (e.target && e.target.closest && e.target.closest("canvas, input, textarea, select, table")) {
        active = false;
        return;
      }
      startX = x;
      startY = e.touches[0].clientY;
      deltaX = 0;
      lockAxis = null;
      active = true;
    }, { passive: true });

    document.addEventListener("touchmove", function (e) {
      if (!active || !e.touches || e.touches.length !== 1) return;
      var dx = e.touches[0].clientX - startX;
      var dy = e.touches[0].clientY - startY;
      if (!lockAxis) {
        if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
        lockAxis = Math.abs(dx) > Math.abs(dy) * 1.2 ? "x" : "y";
        if (lockAxis === "x") track.classList.add("dragging");
        else { active = false; return; }
      }
      if (lockAxis === "x") {
        var atStart = currentPageIdx === 0 && dx > 0;
        var atEnd = currentPageIdx === MAX_PAGE_IDX && dx < 0;
        deltaX = (atStart || atEnd) ? dx * 0.25 : dx;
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
      if (Math.abs(deltaX) > vw * 0.22) {
        if (deltaX < 0 && currentPageIdx < MAX_PAGE_IDX) goToPage(currentPageIdx + 1);
        else if (deltaX > 0 && currentPageIdx > 0) goToPage(currentPageIdx - 1);
        else goToPage(currentPageIdx);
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

  function getEffectiveFtp() {
    var manualFtp = Number(localStorage.getItem("icu_manual_ftp_w") || 0);
    if (manualFtp >= 100 && manualFtp <= 600) return Math.round(manualFtp);
    var latestWithFtp = cachedWellness.slice().reverse().find(function (w) { return w && w.ftp && w.ftp > 0; });
    return latestWithFtp ? Math.round(latestWithFtp.ftp) : DEFAULT_FTP;
  }
  window.getEffectiveFtp = getEffectiveFtp;

  function getLatestWeight() {
    var latestWithW = cachedWellness.slice().reverse().find(function (w) { return w && w.weight && w.weight > 0; });
    return latestWithW ? Number(latestWithW.weight) : 83.0;
  }
  window.getLatestWeight = getLatestWeight;

  function syncSettingsDrawerFields() {
    var creds = getCreds();
    var idEl = document.getElementById("athleteIdInput");
    var icuEl = document.getElementById("icuKeyInput");
    var gemEl = document.getElementById("geminiKeyInput");
    var ftpEl = document.getElementById("settingsFtpInput");
    var wtEl = document.getElementById("settingsTargetWeightInput");

    if (idEl) idEl.value = creds.athleteId;
    if (icuEl) icuEl.value = creds.icuKey;
    if (gemEl) gemEl.value = creds.geminiKey;
    if (ftpEl) ftpEl.value = localStorage.getItem("icu_manual_ftp_w") || "";
    if (wtEl) wtEl.value = TARGET_WEIGHT.toFixed(1);
    applyEasyReadState(document.body && document.body.classList.contains("easy-read"));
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

  function clearAppCacheAndReload() {
    setStatus("Clearing cache...");
    var tasks = [];
    try {
      if ("caches" in window) {
        tasks.push(caches.keys().then(function (keys) {
          return Promise.all(keys.map(function (k) { return caches.delete(k); }));
        }));
      }
      if ("serviceWorker" in navigator) {
        tasks.push(navigator.serviceWorker.getRegistrations().then(function (regs) {
          return Promise.all(regs.map(function (r) { return r.unregister(); }));
        }));
      }
    } catch (_) {}
    Promise.all(tasks).catch(function () {}).then(function () {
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

    toggleSettings(false);
    renderAll();
    if (icuKey) syncAll(true);
    else setStatus("Settings saved");
  }
  window.saveKeys = saveKeys;

  function setTrendMode(mode) {
    chartMode = mode || "load";
    var map = { load: "trendBtnLoad", weight: "trendBtnWeight", hrv: "trendBtnHrv" };
    Object.keys(map).forEach(function (k) {
      var btn = document.getElementById(map[k]);
      if (btn) btn.classList.toggle("active", k === chartMode);
    });
    drawTrendChart();
    drawDailyLoadChart();
    clearErrorBanner();
  }
  window.setTrendMode = setTrendMode;
  window.switchTrendMode = setTrendMode;

  function drawTrendChart() {
    var canvas = document.getElementById("trendChart");
    if (!canvas || !canvas.getContext) return;
    var ctx = canvas.getContext("2d");
    var w = canvas.width || 360;
    var h = canvas.height || 180;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = "#17243f";
    ctx.fillRect(0, 0, w, h);

    var pts = cachedWellness.filter(function (d) {
      if (!d) return false;
      if (chartMode === "weight") return typeof d.weight === "number" && d.weight > 0;
      if (chartMode === "hrv") return typeof d.hrv === "number" && d.hrv > 0;
      return typeof d.ctl === "number" || typeof d.atl === "number";
    });

    if (!pts.length) {
      ctx.fillStyle = "#94a3b8";
      ctx.font = "12px system-ui, sans-serif";
      ctx.fillText("Sync Intervals.icu to plot " + chartMode + " data.", 14, 28);
      return;
    }

    var values = pts.map(function (p) {
      if (chartMode === "weight") return Number(p.weight);
      if (chartMode === "hrv") return Number(p.hrv);
      return Number(p.ctl || 0);
    });
    var minV = Math.min.apply(null, values);
    var maxV = Math.max.apply(null, values);
    if (maxV === minV) { maxV += 10; minV = Math.max(0, minV - 10); }

    ctx.strokeStyle = "#38bdf8";
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    values.forEach(function (val, idx) {
      var x = values.length === 1 ? w / 2 : 18 + (idx / (values.length - 1)) * (w - 36);
      var y = h - 22 - (((val - minV) / (maxV - minV)) * (h - 42));
      if (idx === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();

    ctx.fillStyle = "#e2e8f0";
    ctx.font = "11px system-ui, sans-serif";
    ctx.fillText("Latest: " + values[values.length - 1].toFixed(1), 14, 16);
  }
  window.drawTrendChart = drawTrendChart;

  function drawDailyLoadChart() {
    var canvas = document.getElementById("dailyLoadChart");
    if (!canvas || !canvas.getContext) return;
    var ctx = canvas.getContext("2d");
    var w = canvas.width || 360;
    var h = canvas.height || 140;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = "#17243f";
    ctx.fillRect(0, 0, w, h);

    var byDay = {};
    cachedRides.forEach(function (r) {
      var d = String(r.start_date_local || "").slice(0, 10);
      if (!d) return;
      byDay[d] = (byDay[d] || 0) + Number(r.icu_training_load || 0);
    });

    var days = [];
    for (var i = -13; i <= 0; i++) {
      var key = isoDate(i);
      days.push({ date: key, load: byDay[key] || 0 });
    }
    var maxLoad = Math.max(80, Math.max.apply(null, days.map(function (x) { return x.load; })));
    var barW = Math.max(8, Math.floor((w - 36) / days.length) - 4);

    days.forEach(function (item, i) {
      var x = 18 + i * ((w - 36) / days.length);
      var bh = Math.round((item.load / maxLoad) * (h - 34));
      var y = h - 18 - bh;
      ctx.fillStyle = item.load >= 120 ? "#ec4899" : (item.load >= 75 ? "#f59e0b" : "#38bdf8");
      ctx.fillRect(x, y, barW, Math.max(2, bh));
    });
  }
  window.drawDailyLoadChart = drawDailyLoadChart;

  function getSelectedDebriefRide() {
    if (!Array.isArray(cachedRides) || !cachedRides.length) return null;
    if (selectedDebriefRideId) {
      var match = cachedRides.find(function (r) { return String(r.id) === String(selectedDebriefRideId); });
      if (match) return match;
    }
    return cachedRides[0];
  }
  window.getSelectedDebriefRide = getSelectedDebriefRide;

  function selectDebriefRide(id) {
    selectedDebriefRideId = id;
    renderDebrief();
  }
  window.selectDebriefRide = selectDebriefRide;

  function renderDebrief() {
    var summaryEl = document.getElementById("debriefSummary");
    var zonesEl = document.getElementById("lastRideZones");
    var listEl = document.getElementById("recentRidesList");
    var ride = getSelectedDebriefRide();

    if (!ride) {
      if (summaryEl) summaryEl.textContent = "No ride synced yet. Tap Sync to load recent rides.";
      if (zonesEl) zonesEl.textContent = "";
      if (listEl) listEl.textContent = "No rides available.";
      return;
    }

    var ftp = getEffectiveFtp();
    var avgW = ride.average_watts ? Math.round(ride.average_watts) + "W" : "--";
    var npW = ride.icu_weighted_avg_watts ? Math.round(ride.icu_weighted_avg_watts) + "W" : "--";
    var load = ride.icu_training_load ? Math.round(ride.icu_training_load) : "--";
    var ifRatio = ride.icu_weighted_avg_watts && ftp ? (ride.icu_weighted_avg_watts / ftp).toFixed(2) : "--";

    if (summaryEl) {
      summaryEl.innerHTML =
        "<strong>" + escapeHtml(ride.name || "Ride") + "</strong> · " +
        escapeHtml(String(ride.start_date_local || "").slice(0, 10)) + " · " +
        escapeHtml(fmtDur(ride.moving_time));
    }
    if (zonesEl) {
      zonesEl.textContent =
        "Avg Power: " + avgW + " · NP: " + npW + " · IF: " + ifRatio + " · Load: " + load + " (FTP ref: " + ftp + "W)";
    }
    if (listEl) {
      listEl.innerHTML = cachedRides.slice(0, 8).map(function (r) {
        var isSel = String(r.id) === String(ride.id);
        return (
          "<div style='padding:8px 0;border-bottom:1px solid var(--border);display:flex;justify-content:space-between;align-items:center;gap:8px;'>" +
            "<div><strong>" + escapeHtml(r.name || "Ride") + "</strong><br/><span style='color:var(--muted);font-size:12px;'>" +
              escapeHtml(String(r.start_date_local || "").slice(0, 10)) + " · " + escapeHtml(fmtDur(r.moving_time)) +
              (r.icu_training_load ? " · Load " + Math.round(r.icu_training_load) : "") +
            "</span></div>" +
            "<button class='" + (isSel ? "active" : "secondary") + "' type='button' onclick='selectDebriefRide(\"" + escapeHtml(r.id) + "\")'>" +
              (isSel ? "Selected" : "View") +
            "</button>" +
          "</div>"
        );
      }).join("");
    }
  }
  window.renderDebrief = renderDebrief;

  function render7DayCalendar() {
    var el = document.getElementById("sevenDayPlanList");
    if (!el) return;
    var overrides = PlanStore.getOverrides();
    var rows = [];
    for (var i = 0; i < 7; i++) {
      var dStr = isoDate(i);
      var item = overrides[dStr];
      if (item) {
        rows.push(
          "<div style='padding:8px 0;border-bottom:1px solid var(--border);'>" +
            "<strong>" + escapeHtml(dStr) + ":</strong> " + escapeHtml(item.name) +
            (item.isRest ? " · <em>Rest</em>" : " · " + item.durationMins + "m · Load ~" + item.tss) +
          "</div>"
        );
      } else {
        rows.push(
          "<div style='padding:8px 0;border-bottom:1px solid var(--border);color:var(--muted);'>" +
            "<strong>" + escapeHtml(dStr) + ":</strong> Open day (ready for Coach Ana plan)" +
          "</div>"
        );
      }
    }
    el.innerHTML = rows.join("");
  }
  window.render7DayCalendar = render7DayCalendar;

  function askCoachAna() {
    var inp = document.getElementById("coachAskInput");
    var out = document.getElementById("coachWorkspaceBrief");
    var q = inp ? inp.value.trim() : "";
    var ftp = getEffectiveFtp();
    var wt = getLatestWeight();
    var wkg4m = (ftp * 1.15 / wt).toFixed(2);
    var reply =
      (q ? "Question: \"" + q + "\"\n\n" : "") +
      "At " + wt.toFixed(1) + " kg (target " + TARGET_WEIGHT.toFixed(1) + " kg) and FTP " + ftp + "W (~" + wkg4m + " W/kg est. 4m climbing index):\n" +
      "• Keep easy/endurance days strictly controlled (Z2) and protect 1–2 targeted climbing/VO2 or threshold efforts per week.\n" +
      "• Log sleep and readiness before heavy gradient or 4-minute efforts.";
    if (out) out.textContent = reply;
  }
  window.askCoachAna = askCoachAna;

  function buildQuickWorkout() {
    var out = document.getElementById("workoutBuilderOutput");
    var ftp = getEffectiveFtp();
    var z2Low = Math.round(ftp * 0.60);
    var z2High = Math.round(ftp * 0.72);
    var climbTarget = Math.round(ftp * 1.12);
    var text =
      "Climbing Repeats (FTP " + ftp + "W)\n" +
      "• Warmup: 12m ramp " + Math.round(ftp * 0.5) + "W -> " + z2High + "W + 3x30s cadence spin-ups\n" +
      "• Main Set: 4x 4m @ " + climbTarget + "W (seated/standing climb cadence ~70-80 rpm), 3m easy @ " + z2Low + "W between\n" +
      "• Cooldown: 10m @ " + z2Low + "W";
    if (out) out.textContent = text;
  }
  window.buildQuickWorkout = buildQuickWorkout;

  function runClimbSimulation() {
    var distKm = Number((document.getElementById("climbDistKm") && document.getElementById("climbDistKm").value) || 1.41);
    var gradePct = Number((document.getElementById("climbGradePct") && document.getElementById("climbGradePct").value) || 7.4);
    var out = document.getElementById("climbSimOutput");
    var wt = getLatestWeight() + 8.5; // rider + bike/kit
    var elevM = distKm * 1000 * (gradePct / 100);
    var targetW = Math.round(wt * 9.81 * (gradePct / 100) * 4.5); // rough climbing power estimate
    var mins = Math.max(1, (elevM / Math.max(0.2, (targetW / (wt * 9.81)))) / 60);
    var text =
      "Climb: " + distKm.toFixed(2) + " km @ " + gradePct.toFixed(1) + "% (~" + Math.round(elevM) + " m gain)\n" +
      "• Estimated steady climbing power: ~" + targetW + "W (" + (targetW / getLatestWeight()).toFixed(2) + " W/kg at " + getLatestWeight().toFixed(1) + " kg)\n" +
      "• Approx. effort duration: ~" + mins.toFixed(1) + " min";
    if (out) out.textContent = text;
  }
  window.runClimbSimulation = runClimbSimulation;

  function generateDailyBrief(forceAi) {
    var out = document.getElementById("coachOutput");
    var wsOut = document.getElementById("coachWorkspaceBrief");
    var latestW = cachedWellness.length ? cachedWellness[cachedWellness.length - 1] : null;
    var ftp = getEffectiveFtp();
    var wt = getLatestWeight();
    var ctl = latestW && typeof latestW.ctl === "number" ? latestW.ctl.toFixed(1) : "--";
    var atl = latestW && typeof latestW.atl === "number" ? latestW.atl.toFixed(1) : "--";
    var brief =
      "Date: " + isoDate(0) + (forceAi ? " (Fresh Sync)" : "") + "\n" +
      "• FTP: " + ftp + "W · Weight: " + wt.toFixed(1) + " kg (Target: " + TARGET_WEIGHT.toFixed(1) + " kg)\n" +
      "• Fitness (CTL): " + ctl + " · Fatigue (ATL): " + atl + "\n" +
      "• Rides synced (14d): " + cachedRides.length;
    localStorage.setItem("icu_cached_brief", brief);
    if (out) out.textContent = brief;
    if (wsOut) wsOut.textContent = brief;
    return brief;
  }
  window.generateDailyBrief = generateDailyBrief;

  function renderAll() {
    var latestW = cachedWellness.length ? cachedWellness[cachedWellness.length - 1] : null;
    var ftpEl = document.getElementById("kpiFtp");
    var wtEl = document.getElementById("kpiWeight");
    var ctlEl = document.getElementById("kpiCtl");
    var atlEl = document.getElementById("kpiAtl");

    if (ftpEl) ftpEl.textContent = getEffectiveFtp() + " W";
    if (wtEl) wtEl.textContent = getLatestWeight().toFixed(1) + " kg";
    if (ctlEl) ctlEl.textContent = latestW && typeof latestW.ctl === "number" ? latestW.ctl.toFixed(1) : "--";
    if (atlEl) atlEl.textContent = latestW && typeof latestW.atl === "number" ? latestW.atl.toFixed(1) : "--";

    var startInput = document.getElementById("plan12wStartInput");
    var savedStart = localStorage.getItem(PLAN_12W_START_KEY);
    if (startInput && savedStart && !startInput.value) {
      startInput.value = savedStart;
    }

    drawTrendChart();
    drawDailyLoadChart();
    renderDebrief();
    render7DayCalendar();
  }
  window.renderAll = renderAll;

  async function icuFetch(path, options) {
    options = options || {};
    var creds = getCreds();
    if (!creds.icuKey) throw new Error("Missing Intervals.icu API key. Tap Settings to add your key.");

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
      setStatus("Add API key");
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

      cachedWellness = Array.isArray(results[0]) ? results[0] : [];
      cachedRides = (Array.isArray(results[1]) ? results[1] : [])
        .filter(function (a) { return /Ride|VirtualRide|GravelRide|MountainBikeRide/i.test(a.type || ""); })
        .sort(function (a, b) { return String(b.start_date_local || "").localeCompare(String(a.start_date_local || "")); });

      cachedAllUpcomingEvents = (Array.isArray(results[2]) ? results[2] : [])
        .sort(function (a, b) { return String(a.start_date_local || "").localeCompare(String(b.start_date_local || "")); });
      cachedUpcoming = cachedAllUpcomingEvents.filter(function (e) { return e.category === "WORKOUT"; });

      localStorage.setItem("icu_cache_wellness", JSON.stringify(cachedWellness));
      localStorage.setItem("icu_cache_rides", JSON.stringify(cachedRides));
      localStorage.setItem("icu_cache_upcoming", JSON.stringify(cachedUpcoming));
      localStorage.setItem("icu_cache_all_events", JSON.stringify(cachedAllUpcomingEvents));

      renderAll();
      var nowStr = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
      setStatus("Synced " + nowStr);
      generateDailyBrief(forceAi);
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
    cachedWellness = safeJsonParse(localStorage.getItem("icu_cache_wellness") || "[]", []);
    cachedRides = safeJsonParse(localStorage.getItem("icu_cache_rides") || "[]", []);
    cachedUpcoming = safeJsonParse(localStorage.getItem("icu_cache_upcoming") || "[]", []);
    cachedAllUpcomingEvents = safeJsonParse(localStorage.getItem("icu_cache_all_events") || "[]", []);
    cachedWorkoutLibrary = safeJsonParse(localStorage.getItem("icu_cache_workout_library") || "[]", []);
    recommended7DayPlan = safeJsonParse(localStorage.getItem(PLAN_STORE_KEY) || "{}", {});

    var savedBrief = localStorage.getItem("icu_cached_brief");
    if (savedBrief) {
      var out = document.getElementById("coachOutput");
      if (out) out.textContent = savedBrief;
    }

    renderAll();
    ensureVisibleContent();
  }
  window.hydrateCachedData = hydrateCachedData;

  function initApp() {
    ensureVisibleContent();
    if (localStorage.getItem(EASY_READ_KEY) === "1") {
      applyEasyReadState(true);
    }
    hydrateCachedData();
    switchCoachTab(activeCoachTab);

    var startInput = document.getElementById("plan12wStartInput");
    if (startInput && !startInput.dataset.boundChange) {
      startInput.dataset.boundChange = "1";
      startInput.addEventListener("change", function () {
        if (startInput.value) {
          localStorage.setItem(PLAN_12W_START_KEY, String(startInput.value).slice(0, 10));
          render7DayCalendar();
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
