if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("./sw.js?v=337").then(reg => reg.update()).catch(() => {});
    }

    window.addEventListener("error", function (e) {
      const box = document.getElementById("errorBox");
      if (box) box.textContent = "Script error: " + (e.message || "unknown error");
    });

    // ============================================================
    // CONFIG & STATE
    // ============================================================
    const DEFAULT_FTP = 280;
    const TARGET_WEIGHT = 78.0;
    const TARGET_4M_WKG = 5.0;
    const MAX_PAGE_IDX = 3;

    let currentPageIdx = 0;
    let cachedWellness = [];
    let cachedRides = [];
    let cachedUpcoming = [];
    let powerCurve = null;
    let chartMode = "load";
    let activeCoachTab = "brief";
    let selectedClimbRideId = null;
    let coachChatHistory = [];
    let lastParsedGpx = null;

    let selectedFeelScore = Number(localStorage.getItem("icu_manual_feel_10") || 0) || null;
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
      if (clamped === 3 && cachedRides[0]) {
        requestAnimationFrame(() => renderLastRidePowerZones(cachedRides[0]));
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
      if (box) box.textContent = msg || "";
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
        .replace(/"/g, "&quot;");\n    }\n\n    function getEffectiveFtp() {\n      const est42d = get42dEstimatedFtp();\n      if (est42d) return est42d;\n      const latestWithFtp = [...cachedWellness].reverse().find(w => w.ftp && w.ftp > 0);\n      return latestWithFtp ? Math.round(latestWithFtp.ftp) : DEFAULT_FTP;\n    }\n\n    function getLatestWeight() {\n      const latestWithW = [...cachedWellness].reverse().find(w => w.weight && w.weight > 0);\n      return latestWithW ? Number(latestWithW.weight) : 83.0;\n    }\n\n    // ============================================================\n    // 42-DAY POWER CURVES & ESTIMATED FTP (eFTP)\n    // ============================================================\n    function extractEstimatedFtpFromCurve(curveObj) {\n      if (!curveObj || typeof curveObj !== "object") return null;\n\n      for (const k of ["eftp", "icu_eftp", "estimated_ftp", "ftp", "mftp"]) {\n        const val = Number(curveObj[k]);\n        if (Number.isFinite(val) && val > 50 && val < 900) return Math.round(val);\n      }\n\n      if (curveObj.curve && typeof curveObj.curve === "object") {\n        const nested = extractEstimatedFtpFromCurve(curveObj.curve);\n        if (nested) return nested;\n      }\n\n      const wattsArr = Array.isArray(curveObj.watts) ? curveObj.watts : (Array.isArray(curveObj.values) ? curveObj.values : null);\n      const secsArr = Array.isArray(curveObj.secs) ? curveObj.secs : null;\n      if (Array.isArray(wattsArr) && wattsArr.length) {\n        let p1200 = null;\n        if (Array.isArray(secsArr) && secsArr.length === wattsArr.length) {\n          const idx1200 = secsArr.findIndex(s => Number(s) >= 1200);\n          if (idx1200 >= 0) p1200 = Number(wattsArr[idx1200]);\n        } else if (wattsArr.length >= 1200) {\n          p1200 = Number(wattsArr[1199]);\n        }\n        if (Number.isFinite(p1200) && p1200 > 50 && p1200 < 900) return Math.round(p1200 * 0.95);\n      }\n\n      return null;\n    }\n\n    async function fetchPowerCurves(days = 42) {\n      const safeDays = Math.max(7, Math.min(365, Number(days) || 42));\n      const candidates = [\n        `/power-curves?type=Ride&days=${safeDays}`,\n        `/power-curves?days=${safeDays}`,\n        `/power-curve?type=Ride&days=${safeDays}`,\n        `/power-curves/Ride?days=${safeDays}`\n      ];\n\n      for (const path of candidates) {\n        try {\n          const data = await icuFetch(path);\n          if (!data) continue;\n          const curveObj = Array.isArray(data)\n            ? (data.find(item => item && (item.days === safeDays || item.period === `${safeDays}d`)) || data[0] || null)\n            : data;\n          if (curveObj) {\n            const parsed = { days: safeDays, raw: curveObj, eftp: extractEstimatedFtpFromCurve(curveObj) };\n            localStorage.setItem("icu_cache_power_curve_42d", JSON.stringify(parsed));\n            return parsed;\n          }\n        } catch {}\n      }\n\n      try {\n        return JSON.parse(localStorage.getItem("icu_cache_power_curve_42d") || "null");\n      } catch {\n        return null;\n      }\n    }\n\n    function get42dEstimatedFtp() {\n      const fromCurve = powerCurve?.eftp ?? extractEstimatedFtpFromCurve(powerCurve?.raw || powerCurve);\n      if (Number.isFinite(Number(fromCurve)) && Number(fromCurve) > 50) return Math.round(Number(fromCurve));\n      try {\n        const cached = JSON.parse(localStorage.getItem("icu_cache_power_curve_42d") || "null");\n        const cachedEftp = cached?.eftp ?? extractEstimatedFtpFromCurve(cached?.raw || cached);\n        if (Number.isFinite(Number(cachedEftp)) && Number(cachedEftp) > 50) return Math.round(Number(cachedEftp));\n      } catch {}\n      return null;\n    }\n\n    // ============================================================\n    // INTERVALS.ICU API FETCHING\n    // ============================================================\n    async function icuFetch(path, options = {}) {\n      const { athleteId, icuKey } = getCreds();\n      if (!icuKey) throw new Error("Missing Intervals.icu API key. Tap Keys to configure.");\n\n      const url = `https://intervals.icu/api/v1/athlete/${encodeURIComponent(athleteId)}${path}`;\n      const res = await fetch(url, {\n        ...options,\n        headers: {\n          "Authorization": "Basic " + btoa("API_KEY:" + icuKey),\n          "Content-Type": "application/json",\n          ...(options.headers || {})\n        }\n      });\n\n      if (!res.ok) {\n        const txt = await res.text().catch(() => "");\n        throw new Error(`Intervals.icu (${res.status}): ${txt.slice(0, 140) || res.statusText}`);\n      }\n\n      const ct = res.headers.get("content-type") || "";\n      return ct.includes("application/json") ? res.json() : res.text();\n    }\n\n    async function syncAll(forceAi = false) {\n      const { icuKey } = getCreds();\n      if (!icuKey) {\n        toggleSettings(true);\n        setStatus("Add API keys");\n        return;\n      }\n\n      const syncBtn = document.getElementById("syncBtn");\n      if (syncBtn) syncBtn.disabled = true;\n      showError("");\n      setStatus("Syncing...");\n\n      try {\n        const oldest = isoDate(-14);\n        const newest = isoDate(0);\n        const future = isoDate(14);\n\n        const [wellness, activities, events] = await Promise.all([\n          icuFetch(`/wellness?oldest=${oldest}&newest=${newest}`),\n          icuFetch(`/activities?oldest=${oldest}&newest=${newest}`),\n          icuFetch(`/events?oldest=${newest}&newest=${future}`).catch(() => [])\n        ]);\n\n        cachedWellness = Array.isArray(wellness) ? wellness : [];\n        cachedRides = (Array.isArray(activities) ? activities : [])\n          .filter(a => /Ride|VirtualRide|GravelRide|MountainBikeRide/i.test(a.type || ""))\n          .sort((a, b) => String(b.start_date_local || "").localeCompare(String(a.start_date_local || "")));\n\n        cachedUpcoming = (Array.isArray(events) ? events : [])\n          .filter(e => e.category === "WORKOUT")\n          .sort((a, b) => String(a.start_date_local || "").localeCompare(String(b.start_date_local || "")));\n\n        powerCurve = await fetchPowerCurves(42).catch(() => null);\n\n        localStorage.setItem("icu_cache_wellness", JSON.stringify(cachedWellness));\n        localStorage.setItem("icu_cache_rides", JSON.stringify(cachedRides));\n        localStorage.setItem("icu_cache_upcoming", JSON.stringify(cachedUpcoming));\n\n        renderAll();\n        fetchWeather();\n\n        const nowStr = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });\n        setStatus(`Synced ${nowStr}`);\n        generateDailyBrief(forceAi);\n      } catch (err) {\n        showError(err.message || "Sync failed");\n        setStatus("Sync error");\n      } finally {\n        if (syncBtn) syncBtn.disabled = false;\n      }\n    }\n\n    function hydrateCachedData() {\n      try {\n        cachedWellness = JSON.parse(localStorage.getItem("icu_cache_wellness") || "[]");\n        cachedRides = JSON.parse(localStorage.getItem("icu_cache_rides") || "[]");\n        cachedUpcoming = JSON.parse(localStorage.getItem("icu_cache_upcoming") || "[]");\n      } catch {\n        cachedWellness = [];\n        cachedRides = [];\n        cachedUpcoming = [];\n      }\n\n      const savedBrief = localStorage.getItem("icu_cached_brief");\n      if (savedBrief) {\n        const out = document.getElementById("coachOutput");\n        if (out) out.textContent = savedBrief;\n      }\n\n      renderAll();\n    }\n\n    // ============================================================\n    // MAIN RENDER PIPELINE\n    // ============================================================\n    function renderAll() {\n      renderOverviewKpis();\n      renderOverviewSnapshots();\n      renderYourZonesCard();\n      renderNutritionCard();\n      drawTrendChart();\n      drawDailyLoadChart();\n      renderMallorcaRoutes();\n      renderLocalAndTopClimbs();\n      renderWorkoutBuilderState();\n      renderUpcomingWorkouts();\n      renderRidesTab();\n    }\n\n    function renderOverviewKpis() {\n      const latest = cachedWellness[cachedWellness.length - 1] || {};\n      const ctl = latest.ctl != null ? Math.round(latest.ctl) : null;\n      const atl = latest.atl != null ? Math.round(latest.atl) : null;\n      const tsb = (ctl != null && atl != null) ? Math.round(ctl - atl) : null;\n\n      const tsbEl = document.getElementById("tsbVal");\n      const tsbTag = document.getElementById("tsbTag");\n      if (tsb != null) {\n        tsbEl.textContent = (tsb > 0 ? "+" : "") + tsb;\n        if (tsb >= 5) {\n          tsbEl.style.color = "var(--green)";\n          tsbTag.textContent = "Fresh";\n        } else if (tsb >= -15) {\n          tsbEl.style.color = "var(--accent)";\n          tsbTag.textContent = "Optimal";\n        } else if (tsb >= -25) {\n          tsbEl.style.color = "var(--amber)";\n          tsbTag.textContent = "Building";\n        } else {\n          tsbEl.style.color = "var(--red)";\n          tsbTag.textContent = "Fatigued";\n        }\n      } else {\n        tsbEl.textContent = "--";\n        tsbTag.textContent = "--";\n      }\n\n      const ftp = getEffectiveFtp();\n      const wt = getLatestWeight();\n      document.getElementById("ftpKpiVal").textContent = `${ftp}W`;\n      document.getElementById("ftpWkgTag").textContent = `${(ftp / wt).toFixed(2)} W/kg`;\n\n      const lastW = [...cachedWellness].reverse().find(w => w.weight > 0);\n      document.getElementById("weightVal").textContent = lastW ? `${Number(lastW.weight).toFixed(1)}` : "--";\n      document.getElementById("weightTag").textContent = lastW ? `${Math.max(0, lastW.weight - TARGET_WEIGHT).toFixed(1)} kg to ${TARGET_WEIGHT}` : `Target ${TARGET_WEIGHT} kg`;\n\n      const lastSleep = [...cachedWellness].reverse().find(w => w.sleepSecs > 0);\n      document.getElementById("sleepVal").textContent = lastSleep ? fmtSleep(lastSleep.sleepSecs) : "--";\n      document.getElementById("sleepTag").textContent = lastSleep?.sleepScore ? `Score ${lastSleep.sleepScore}` : "last night";\n\n      const lastHrv = [...cachedWellness].reverse().find(w => w.hrv > 0);\n      document.getElementById("hrvVal").textContent = lastHrv ? Math.round(lastHrv.hrv) : "--";\n\n      drawSparkline("spSleep", cachedWellness.map(w => w.sleepSecs ? w.sleepSecs / 3600 : null), "#60a5fa");\n      drawSparkline("spHrv", cachedWellness.map(w => w.hrv ?? null), "#22c55e");\n    }\n\n    function drawSparkline(canvasId, values, color) {\n      const canvas = document.getElementById(canvasId);\n      if (!canvas) return;\n      const pts = values.map((v, i) => ({ v, i })).filter(p => p.v != null && !isNaN(p.v));\n      const dpr = window.devicePixelRatio || 1;\n      const rect = canvas.getBoundingClientRect();\n      const w = Math.max(80, rect.width || 140);\n      const h = Math.max(22, rect.height || 26);\n      canvas.width = w * dpr;\n      canvas.height = h * dpr;\n      const ctx = canvas.getContext("2d");\n      ctx.scale(dpr, dpr);\n      ctx.clearRect(0, 0, w, h);\n\n      if (pts.length < 2) return;\n      const min = Math.min(...pts.map(p => p.v));\n      const max = Math.max(...pts.map(p => p.v));\n      const span = max - min || 1;\n\n      ctx.strokeStyle = color;\n      ctx.lineWidth = 2;\n      ctx.beginPath();\n      pts.forEach((p, idx) => {\n        const x = (p.i / Math.max(1, values.length - 1)) * (w - 6) + 3;\n        const y = h - 4 - ((p.v - min) / span) * (h - 8);\n        if (idx === 0) ctx.moveTo(x, y);\n        else ctx.lineTo(x, y);\n      });\n      ctx.stroke();\n    }\n\n    function renderOverviewSnapshots() {\n      const host = document.getElementById("overviewSnapshotCards");\n      if (!host) return;\n\n      const ftp = getEffectiveFtp();\n      const wt = getLatestWeight();\n      const target4mW = Math.round(wt * TARGET_4M_WKG);\n      const lastRide = cachedRides[0];\n\n      host.innerHTML = `\n        <div class="card">\n          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">\n            <div class="kpi-label">Mallorca Climbing Target</div>\n            <span class="sub" style="color:var(--accent); font-weight:700;">5.0 W/kg 4-Min Goal</span>\n          </div>\n          <div style="display:grid; grid-template-columns:repeat(3,1fr); gap:8px; text-align:center;">\n            <div style="background:#0f172a; border:1px solid var(--border); border-radius:8px; padding:8px;">\n              <div class="sub">4m @ ${wt.toFixed(1)}kg</div>\n              <div style="font-size:15px; font-weight:800; color:var(--green);">${target4mW} W</div>\n            </div>\n            <div style="background:#0f172a; border:1px solid var(--border); border-radius:8px; padding:8px;">\n              <div class="sub">4m @ 78.0kg</div>\n              <div style="font-size:15px; font-weight:800; color:var(--accent);">390 W</div>\n            </div>\n            <div style="background:#0f172a; border:1px solid var(--border); border-radius:8px; padding:8px;">\n              <div class="sub">VO2 Zone</div>\n              <div style="font-size:15px; font-weight:800;">${Math.round(ftp * 1.12)}–${Math.round(ftp * 1.20)} W</div>\n            </div>\n          </div>\n        </div>\n\n        ${lastRide ? `\n          <div class="card" style="cursor:pointer;" onclick="goToPage(3)">\n            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:4px;">\n              <div class="kpi-label">Latest Ride</div>\n              <span class="sub">${escapeHtml((lastRide.start_date_local || "").slice(0, 10))}</span>\n            </div>\n            <div style="font-size:15px; font-weight:800; margin-bottom:4px;">${escapeHtml(lastRide.name || "Ride")}</div>\n            <div class="sub" style="color:var(--text);">\n              ${fmtDur(lastRide.moving_time)} • ${Math.round((lastRide.distance || 0) / 1000)} km •\n              ${Math.round(lastRide.total_elevation_gain || 0)} m •\n              NP ${Math.round(lastRide.icu_weighted_avg_watts || lastRide.average_watts || 0)}W •\n              Load ${Math.round(lastRide.icu_training_load || 0)}\n            </div>\n          </div>\n        ` : ""}\n      `;\n    }\n\n    // ============================================================\n    // YOUR ZONES & NUTRITION CARDS\n    // ============================================================\n    function getPowerZoneDefs(ftp) {\n      const safeFtp = Math.max(100, Number(ftp) || DEFAULT_FTP);\n      const z1Max = Math.round(safeFtp * 0.55);\n      const z2Min = z1Max + 1;\n      const z2Max = Math.round(safeFtp * 0.75);\n      const z3Min = z2Max + 1;\n      const z3Max = Math.round(safeFtp * 0.90);\n      const z4Min = z3Max + 1;\n      const z4Max = Math.round(safeFtp * 1.05);\n      const z5Min = z4Max + 1;\n      const z5Max = Math.round(safeFtp * 1.20);\n      const z6Min = z5Max + 1;\n\n      return [\n        { key: "Z1", name: "Recovery", color: "#94a3b8", range: `under ${z2Min} W` },\n        { key: "Z2", name: "Endurance", color: "#38bdf8", range: `${z2Min}–${z2Max} W` },\n        { key: "Z3", name: "Tempo", color: "#22c55e", range: `${z3Min}–${z3Max} W` },\n        { key: "Z4", name: "Threshold", color: "#f59e0b", range: `${z4Min}–${z4Max} W` },\n        { key: "Z5", name: "VO2", color: "#ef4444", range: `${z5Min}–${z5Max} W` },\n        { key: "Z6", name: "Anaerobic", color: "#a78bfa", range: `${z6Min}+ W` }\n      ];\n    }\n\n    function getActiveSessionZones() {\n      const { todayEvents, isRestScheduled } = getTodayScheduledContext();\n      const readiness = evaluateReadinessFlags();\n      if (isRestScheduled || readiness.fatigueFlag) return new Set(["Z1"]);\n      const combinedText = todayEvents.map(e => `${e.name || ""} ${e.description || ""}`).join(" ");\n      if (/vo2|4-?min|repeat|interval|climb/i.test(combinedText) || !todayEvents.length) return new Set(["Z1", "Z5"]);\n      return new Set(["Z1", "Z2"]);\n    }\n\n    function renderYourZonesCard() {\n      const host = document.getElementById("overviewSnapshotCards");\n      if (!host) return;\n\n      let card = document.getElementById("yourZonesCard");\n      if (!card) {\n        card = document.createElement("div");\n        card.id = "yourZonesCard";\n        card.className = "card";\n        host.appendChild(card);\n      }\n\n      const ftp = getEffectiveFtp();\n      const defs = getPowerZoneDefs(ftp);\n      const activeZones = getActiveSessionZones();\n\n      const rowsHtml = defs.map((z, idx) => {\n        const inSession = activeZones.has(z.key);\n        return `\n          <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; padding:8px 10px; ${idx < defs.length - 1 ? "border-bottom:1px solid var(--border);" : ""} ${inSession ? "background:rgba(56,189,248,0.08);" : ""}">\n            <div style="display:flex; align-items:center; gap:9px; min-width:0;">\n              <span style="width:3px; height:18px; border-radius:2px; background:${z.color}; flex-shrink:0;"></span>\n              <span style="font-size:13px; font-weight:700; color:var(--text); white-space:nowrap;">${escapeHtml(z.key)} · ${escapeHtml(z.name)}</span>\n              ${inSession ? `<span style="font-size:10px; font-weight:800; letter-spacing:0.04em; padding:2px 6px; border-radius:5px; background:rgba(56,189,248,0.18); color:var(--accent); white-space:nowrap;">TODAY</span>` : ""}\n            </div>\n            <span class="sub" style="color:var(--text); font-weight:600; white-space:nowrap;">${escapeHtml(z.range)}</span>\n          </div>\n        `;\n      }).join("");\n\n      card.innerHTML = `\n        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">\n          <div class="kpi-label">Power Zones · FTP ${ftp} W</div>\n          <span class="sub" style="color:var(--accent); font-weight:700;">Live Targets</span>\n        </div>\n        <div style="background:#0f172a; border:1px solid var(--border); border-radius:10px; overflow:hidden;">\n          ${rowsHtml}\n        </div>\n      `;\n    }\n\n    function renderNutritionCard() {\n      const nCard = document.getElementById("nutritionPlanCard");\n      if (!nCard) return;\n      const wt = getLatestWeight();\n      const restProtein = Math.round(wt * 1.8);\n      const kgToGo = Math.max(0, +(wt - TARGET_WEIGHT).toFixed(1));\n\n      nCard.innerHTML = `\n        <div class="card">\n          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">\n            <div class="kpi-label">78 kg Cut &amp; Fueling Guardrails</div>\n            <span class="sub" style="color:var(--amber); font-weight:700;">${kgToGo.toFixed(1)} kg to go</span>\n          </div>\n          <div style="display:grid; grid-template-columns:repeat(2,1fr); gap:8px;">\n            <div style="background:#0f172a; border:1px solid var(--border); border-radius:8px; padding:9px;">\n              <div class="sub">Daily Protein Floor</div>\n              <div style="font-size:16px; font-weight:800; color:var(--green);">${restProtein} g/day</div>\n              <div class="sub">1.8 g/kg to protect power</div>\n            </div>\n            <div style="background:#0f172a; border:1px solid var(--border); border-radius:8px; padding:9px;">\n              <div class="sub">On-Bike Carbs (&gt;75m)</div>\n              <div style="font-size:16px; font-weight:800; color:var(--accent);">60–80 g/hr</div>\n              <div class="sub">Fuel climbs; deficit off-bike</div>\n            </div>\n          </div>\n        </div>\n      `;\n    }\n\n    // ============================================================\n    // WEATHER (BRISTOL UK)\n    // ============================================================\n    async function fetchWeather() {\n      const host = document.getElementById("weatherCard");\n      if (!host) return;\n      try {\n        const res = await fetch(\n          "https://api.open-meteo.com/v1/forecast?latitude=51.4545&longitude=-2.5879&current=temperature_2m,wind_speed_10m,precipitation&daily=temperature_2m_max,precipitation_probability_max,wind_speed_10m_max&forecast_days=3&timezone=Europe%2FLondon"\n        );\n        if (!res.ok) return;\n        const data = await res.json();\n        const cur = data.current || {};\n        const daily = data.daily || {};\n\n        const daysHtml = (daily.time || []).map((d, i) => `\n          <div style="background:#0f172a; border:1px solid var(--border); border-radius:8px; padding:7px; text-align:center;">\n            <div class="sub">${d.slice(5)}</div>\n            <div style="font-size:14px; font-weight:800;">${Math.round(daily.temperature_2m_max?.[i] ?? 0)}°C</div>\n            <div class="sub">Rain ${daily.precipitation_probability_max?.[i] ?? 0}% • ${Math.round(daily.wind_speed_10m_max?.[i] ?? 0)} km/h</div>\n          </div>\n        `).join("");\n\n        host.innerHTML = `\n          <div class="card">\n            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">\n              <div class="kpi-label">Bristol Ride Weather</div>\n              <span class="sub" style="color:var(--text); font-weight:600;">Now ${Math.round(cur.temperature_2m ?? 0)}°C • Wind ${Math.round(cur.wind_speed_10m ?? 0)} km/h</span>\n            </div>\n            <div style="display:grid; grid-template-columns:repeat(3,1fr); gap:8px;">\n              ${daysHtml}\n            </div>\n          </div>\n        `;\n      } catch {}\n    }\n\n    // ============================================================\n    // TRENDS CHARTS & MALLORCA BENCHMARK ROUTES\n    // ============================================================\n    function setChartMode(mode) {\n      chartMode = mode;\n      ["Load", "Weight", "Hrv"].forEach(m => {\n        const btn = document.getElementById("tab" + m);\n        if (btn) btn.classList.toggle("active", m.toLowerCase() === mode);\n      });\n      drawTrendChart();\n    }\n\n    function drawTrendChart() {\n      const canvas = document.getElementById("trendCanvas");\n      const legend = document.getElementById("chartLegend");\n      const readout = document.getElementById("chartReadout");\n      if (!canvas) return;\n\n      const dpr = window.devicePixelRatio || 1;\n      const rect = canvas.getBoundingClientRect();\n      const w = Math.max(260, rect.width || 340);\n      const h = 220;\n      canvas.width = w * dpr;\n      canvas.height = h * dpr;\n      const ctx = canvas.getContext("2d");\n      ctx.scale(dpr, dpr);\n      ctx.clearRect(0, 0, w, h);\n\n      if (!cachedWellness.length) {\n        ctx.fillStyle = "#94a3b8";\n        ctx.font = "13px sans-serif";\n        ctx.fillText("Sync Intervals.icu to view trends.", 14, 40);\n        return;\n      }\n\n      let seriesList = [];\n      if (chartMode === "load") {\n        seriesList = [\n          { label: "Fitness (CTL)", color: "#38bdf8", data: cachedWellness.map(d => d.ctl ?? null) },\n          { label: "Fatigue (ATL)", color: "#a78bfa", data: cachedWellness.map(d => d.atl ?? null) }\n        ];\n      } else if (chartMode === "weight") {\n        seriesList = [\n          { label: "Weight (kg)", color: "#f59e0b", data: cachedWellness.map(d => d.weight ?? null) }\n        ];\n      } else if (chartMode === "hrv") {\n        seriesList = [\n          { label: "HRV (ms)", color: "#22c55e", data: cachedWellness.map(d => d.hrv ?? null) }\n        ];\n      }\n\n      const allVals = seriesList.flatMap(s => s.data.filter(v => v != null && !isNaN(v)));\n      if (!allVals.length) {\n        ctx.fillStyle = "#94a3b8";\n        ctx.font = "13px sans-serif";\n        ctx.fillText("No data available for this metric.", 14, 40);\n        if (legend) legend.innerHTML = "";\n        if (readout) readout.textContent = "";\n        return;\n      }\n\n      const minVal = Math.min(...allVals);\n      const maxVal = Math.max(...allVals);\n      const padVal = (maxVal - minVal) * 0.12 || 2;\n      const yMin = minVal - padVal;\n      const yMax = maxVal + padVal;\n\n      const padL = 36, padR = 12, padT = 14, padB = 24;\n      const plotW = w - padL - padR;\n      const plotH = h - padT - padB;\n\n      ctx.strokeStyle = "#334155";\n      ctx.lineWidth = 1;\n      ctx.fillStyle = "#94a3b8";\n      ctx.font = "11px sans-serif";\n\n      for (let i = 0; i <= 3; i++) {\n        const y = padT + (plotH * i) / 3;\n        const val = yMax - ((yMax - yMin) * i) / 3;\n        ctx.beginPath();\n        ctx.moveTo(padL, y);\n        ctx.lineTo(w - padR, y);\n        ctx.stroke();\n        ctx.fillText(val.toFixed(chartMode === "weight" ? 1 : 0), 4, y + 4);\n      }\n\n      const n = cachedWellness.length;\n      seriesList.forEach(s => {\n        ctx.strokeStyle = s.color;\n        ctx.lineWidth = 2.4;\n        ctx.beginPath();\n        let started = false;\n        s.data.forEach((v, idx) => {\n          if (v == null || isNaN(v)) return;\n          const x = padL + (idx / Math.max(1, n - 1)) * plotW;\n          const y = padT + plotH - ((v - yMin) / (yMax - yMin)) * plotH;\n          if (!started) { ctx.moveTo(x, y); started = true; }\n          else ctx.lineTo(x, y);\n        });\n        ctx.stroke();\n\n        s.data.forEach((v, idx) => {\n          if (v == null || isNaN(v)) return;\n          const x = padL + (idx / Math.max(1, n - 1)) * plotW;\n          const y = padT + plotH - ((v - yMin) / (yMax - yMin)) * plotH;\n          ctx.fillStyle = s.color;\n          ctx.beginPath();\n          ctx.arc(x, y, 3, 0, Math.PI * 2);\n          ctx.fill();\n        });\n      });\n\n      ctx.fillStyle = "#94a3b8";\n      ctx.font = "10px sans-serif";\n      [0, Math.floor((n - 1) / 2), n - 1].forEach(idx => {\n        if (!cachedWellness[idx]) return;\n        const x = padL + (idx / Math.max(1, n - 1)) * plotW;\n        ctx.fillText((cachedWellness[idx].id || "").slice(5), Math.max(padL, x - 14), h - 6);\n      });\n\n      if (legend) legend.innerHTML = seriesList.map(s => `<span><i class="dot" style="background:${s.color};"></i>${s.label}</span>`).join("");\n      if (readout) {\n        readout.textContent = seriesList.map(s => {\n          const last = [...s.data].reverse().find(v => v != null);\n          return last != null ? `${s.label.split(" ")[0]}: ${last}` : null;\n        }).filter(Boolean).join(" • ");\n      }\n    }\n\n    function drawDailyLoadChart() {\n      const canvas = document.getElementById("dailyLoadCanvas");\n      const readout = document.getElementById("dailyLoadReadout");\n      if (!canvas) return;\n\n      const dpr = window.devicePixelRatio || 1;\n      const rect = canvas.getBoundingClientRect();\n      const w = Math.max(260, rect.width || 340);\n      const h = 170;\n      canvas.width = w * dpr;\n      canvas.height = h * dpr;\n      const ctx = canvas.getContext("2d");\n      ctx.scale(dpr, dpr);\n      ctx.clearRect(0, 0, w, h);\n\n      const days = [];\n      for (let i = 13; i >= 0; i--) {\n        const dStr = isoDate(-i);\n        const load = cachedRides\n          .filter(r => (r.start_date_local || "").startsWith(dStr))\n          .reduce((sum, r) => sum + (Number(r.icu_training_load) || 0), 0);\n        days.push({ date: dStr, load: Math.round(load) });\n      }\n\n      const total14 = days.reduce((s, d) => s + d.load, 0);\n      if (readout) readout.textContent = `14d Total: ${total14} TSS`;\n\n      const maxLoad = Math.max(120, ...days.map(d => d.load));\n      const padL = 32, padR = 10, padT = 12, padB = 22;\n      const plotW = w - padL - padR;\n      const plotH = h - padT - padB;\n      const barW = (plotW / days.length) * 0.68;\n\n      ctx.strokeStyle = "#334155";\n      ctx.fillStyle = "#94a3b8";\n      ctx.font = "10px sans-serif";\n      [0, 0.5, 1].forEach(frac => {\n        const y = padT + plotH * (1 - frac);\n        ctx.beginPath();\n        ctx.moveTo(padL, y);\n        ctx.lineTo(w - padR, y);\n        ctx.stroke();\n        ctx.fillText(Math.round(maxLoad * frac), 4, y + 3);\n      });\n\n      days.forEach((d, i) => {\n        const x = padL + (i + 0.5) * (plotW / days.length) - barW / 2;\n        const barH = (d.load / maxLoad) * plotH;\n        const y = padT + plotH - barH;\n        ctx.fillStyle = d.load >= 120 ? "#f472b6" : d.load >= 75 ? "#f59e0b" : "#38bdf8";\n        ctx.fillRect(x, y, barW, Math.max(2, barH));\n\n        if (i % 3 === 0 || i === days.length - 1) {\n          ctx.fillStyle = "#94a3b8";\n          ctx.fillText(d.date.slice(5), x - 4, h - 6);\n        }\n      });\n    }\n\n    function renderMallorcaRoutes() {\n      const mCard = document.getElementById("mallorcaPlanCard");\n      if (!mCard) return;\n\n      const routes = [\n        { title: "Day 1 • Coll de Femenia & Lluc", meta: "78 km • 1,450 m • Steady Z2/Z3 tempo pacing" },\n        { title: "Day 2 • Sa Calobra (Coll dels Reis)", meta: "105 km • 2,350 m • 9.4 km @ 7.1% — Sweet Spot, save match for final 3 km" },\n        { title: "Day 3 • Cap de Formentor", meta: "64 km • 1,100 m • Punchy 4-min VO2 rollers & coastal recovery" },\n        { title: "Day 4 • Puig Major via Sóller", meta: "118 km • 2,400 m • 14 km sustained climb — 65–80 g carbs/hr" },\n        { title: "Day 5 • Serra d'Artà & Betlem", meta: "88 km • 1,280 m • Rolling climbs & endurance finish around the bay" }\n      ];\n\n      mCard.innerHTML = `\n        <div class="card">\n          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">\n            <div class="kpi-label">Mallorca Camp Routes</div>\n            <span class="sub" style="color:var(--accent); font-weight:700;">Port d'Alcúdia</span>
          </div>
          ${routes.map((r, idx) => `
            <div class="climb-pill" style="${idx === routes.length - 1 ? "margin-bottom:0;" : ""}">
              <strong>${escapeHtml(r.title)}</strong>
              <div class="sub">${escapeHtml(r.meta)}</div>
            </div>
          `).join("")}
        </div>
      `;
    }

    // ============================================================
    // GEMINI AI COACH (UNIFIED BRIEF, CHAT & RIDE REVIEW)
    // ============================================================
    const GEMINI_MODELS = ["gemini-2.5-flash", "gemini-2.5-flash-lite"];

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
      const recentRidesSummary = cachedRides.slice(0, 5).map(r =>
        `${(r.start_date_local || "").slice(0, 10)}: ${r.name} (${fmtDur(r.moving_time)}, ${Math.round((r.distance || 0) / 1000)}km, ${Math.round(r.total_elevation_gain || 0)}m, NP ${Math.round(r.icu_weighted_avg_watts || r.average_watts || 0)}W, Load ${Math.round(r.icu_training_load || 0)})`
      ).join("
");

      return `Athlete Profile & Telemetry:
- Coach Persona: Ana coaching a 51yo road cyclist (eFTP ${ftp}W, current weight ${wt.toFixed(1)}kg, target ${TARGET_WEIGHT}kg, goal: 5.0 W/kg 4-min climbing power for Mallorca).
- Wellness: CTL ${Math.round(latest.ctl || 0)}, ATL ${Math.round(latest.atl || 0)}, TSB ${Math.round((latest.ctl || 0) - (latest.atl || 0))}, Sleep ${latest.sleepSecs ? fmtSleep(latest.sleepSecs) : "N/A"}, HRV ${latest.hrv || "N/A"}ms, RHR ${latest.restingHR || "N/A"}bpm.
- Manual Feel: ${selectedFeelScore ? selectedFeelScore + "/10 (" + getFeelLabel(selectedFeelScore) + ")" : "Not set"} • Rest Day Override Today: ${restOverrideToday ? "YES" : "NO"}.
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
      const currentSig = `${todayStr}|rest=${isRestScheduled}|ovr=${restOverrideToday}|feel=${selectedFeelScore ?? ""}|flag=${readiness.fatigueFlag}|ev=${todayEvents.map(e => e.name).join(",")}|tsb=${readiness.tsb ?? ""}|hrv=${readiness.hrv ?? ""}|slp=${readiness.sleepHours ?? ""}`;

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

        const prompt = `${buildAthleteSnapshot()}
Today Scheduled: ${eventSummary}
${guardInstruction}

Write a crisp daily brief (max 120 words) as Ana: state today's call, note any latest ride impact, and give one 78 kg fueling/climbing cue.`;\n        const reply = await callGemini(prompt);\n        out.textContent = reply;\n        localStorage.setItem("icu_cached_brief", reply);\n        localStorage.setItem("icu_brief_date", todayStr);\n        localStorage.setItem("icu_brief_sig", currentSig);\n      } catch (err) {\n        out.textContent = `Could not generate brief: ${err.message}`;\n      }\n    }\n\n    async function runGemini(overridePrompt = null) {\n      const input = document.getElementById("customQuestion");\n      const btn = document.getElementById("askCoachBtn");\n      const q = (overridePrompt ?? input?.value ?? "").trim();\n      if (!q) return;\n\n      const isSkipOrEasyHome = /skip|skipping|not doing|don't want|do not want|ride home|riding home|easy ride|recovery spin|spin home/i.test(q);
      if (isSkipOrEasyHome) {
        restOverrideToday = true;
        localStorage.setItem("icu_rest_override_date", isoDate(0));
        localStorage.setItem("icu_rest_override_val", "1");
        renderFeedbackWidget();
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

    function askAnaAboutLatestRide() {
      const latest = cachedRides[0];
      goToPage(2);
      switchCoachTab("brief");
      if (!latest) return;
      runGemini(`Review my latest ride "${latest.name}" (${fmtDur(latest.moving_time)}, ${Math.round((latest.distance || 0) / 1000)} km, ${Math.round(latest.total_elevation_gain || 0)} m, NP ${Math.round(latest.icu_weighted_avg_watts || latest.average_watts || 0)}W, Load ${Math.round(latest.icu_training_load || 0)}) and tell me how to recover.`);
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
            ${m.role === "Ana" ? `<button type="button" class="secondary" style="padding:3px 8px; font-size:11px; border-radius:6px;" onclick="speakChatReply(${idx})">Listen</button>` : ""}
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
      document.getElementById("coachTabBrief")?.classList.toggle("active", tab === "brief");
      document.getElementById("coachTabWorkout")?.classList.toggle("active", tab === "workout");
      document.getElementById("coachTabClimb")?.classList.toggle("active", tab === "climb");

      const bView = document.getElementById("briefView");
      const wView = document.getElementById("workoutView");
      const cView = document.getElementById("climbView");
      if (bView) bView.style.display = tab === "brief" ? "block" : "none";
      if (wView) wView.style.display = tab === "workout" ? "block" : "none";
      if (cView) cView.style.display = tab === "climb" ? "block" : "none";
      if (tab === "climb") syncClimbSimDefaults();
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

      const body = document.getElementById("workoutReadinessBody");
      if (body) {
        body.innerHTML = `
          <div class="sub" style="color:var(--text);">
            Z2: <strong>${Math.round(ftp * 0.62)}–${Math.round(ftp * 0.75)}W</strong> •
            Sweet Spot: <strong>${Math.round(ftp * 0.88)}–${Math.round(ftp * 0.94)}W</strong> •
            4m VO2: <strong>${Math.round(ftp * 1.12)}–${Math.round(ftp * 1.20)}W</strong>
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
        const prompt = `Create an Intervals.icu text workout for a cyclist with FTP ${ftp}W. Goal: ${goal}. Target duration: ~${mins} minutes. Output ONLY valid Intervals.icu workout builder lines using % or W grouped under Warmup, Main Set, Cooldown. No markdown code fences.`;
        const steps = await callGemini(prompt);
        stepsEl.value = steps.replace(/```[a-z]*
?/gi, "").trim();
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
    // RIDES & POWER ZONE DISTRIBUTION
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
          ? `${latest.name} (${(latest.start_date_local || "").slice(0, 10)}) • ${fmtDur(latest.moving_time)} • NP ${Math.round(latest.icu_weighted_avg_watts || latest.average_watts || 0)}W • Load ${Math.round(latest.icu_training_load || 0)}`
          : "No recent ride found.";
      }

      if (latest) renderLastRidePowerZones(latest);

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
              ${stravaId ? `<a href="https://www.strava.com/activities/${stravaId}" target="_blank" rel="noopener" onclick="event.stopPropagation()" class="sub" style="color:var(--amber);">Strava</a>` : ""}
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
        const barH = (v / maxV) * (h - 36);
        const y = h - 20 - barH;
        ctx.fillStyle = colors[i] || "#38bdf8";
        ctx.fillRect(x, y, barW, Math.max(2, barH));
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
      brockley_combe: { name: "Brockley Combe (North Somerset)", distKm: 1.6, gradePct: 7.8, pr: null, note: "Punchy 4–6 minute effort close to Bristol — ideal for threshold/VO2 repeatability." },
      brockley_tall_pine: {
        name: "Brockley Combe to Tall Pine Sign",
        distKm: 3.23,
        gradePct: 3.4,
        elevGainM: 112,
        pr: { time: "6:57", date: "6 August", efforts: 14, rankAllTime: 211, rankMen: 206, stars: 443 },
        note: "112 m gain — full Strava segment up Brockley Combe to the Tall Pine Sign."
      },
      bridge_valley: { name: "Bridge Valley Road (Avon Gorge)", distKm: 1.2, gradePct: 7.2, pr: null, note: "Right on Bristol's doorstep — steady gradient leading up toward Clifton & the Downs." },
      blagdon_two_trees: { name: "Blagdon Hill / Two Trees", distKm: 1.5, gradePct: 11.5, pr: null, note: "Steep punchy Mendip ramp overlooking Blagdon Lake — test seated torque & low-cadence power." },
      bealach_na_ba: { name: "Bealach na Bà (Applecross)", distKm: 9.1, gradePct: 7.0, pr: null, note: "Iconic Scottish Highlands ascent (~623 m gain, max ~20%) — true mountain endurance test." },
      great_dun_fell: { name: "Great Dun Fell (North Pennines)", distKm: 7.5, gradePct: 8.5, pr: null, note: "High-altitude radar station slog (~638 m gain, steep ramps near 20%+)." },
      hardknott_pass: { name: "Hardknott Pass (Lake District)", distKm: 2.8, gradePct: 12.5, pr: null, note: "Brutal Lake District hairpins with ~30% pitches — pack easy gears and manage leg burn." },
      custom: { name: "Custom Climb", distKm: 5.0, gradePct: 7.5, pr: null, note: "Enter your own distance and gradient below." }
    };

    const LOCAL_BRISTOL_CLIMBS = [
      { key: "burrington_combe", title: "1. Burrington Combe", meta: "4.0 km • 5.4% avg • ~212 m gain • Mendip staple for steady threshold/VO2 work" },
      { key: "cheddar_gorge", title: "2. Cheddar Gorge (Full Ascent)", meta: "3.5 km • 4.7% avg • ~160 m gain • Steep opening bends (~16%) into rolling moorland" },
      { key: "brockley_combe", title: "3. Brockley Combe (Steep Section)", meta: "1.6 km • 7.8% avg • ~125 m gain • Crisp local climb near Bristol Airport for 4–6m efforts" },
      { key: "brockley_tall_pine", title: "4. Brockley Combe to Tall Pine Sign (Full Segment)", meta: "3.23 km • 3.4% avg • 112 m gain • PR 6:57 (6 August • 14 efforts • #211 All-Time)" },
      { key: "bridge_valley", title: "5. Bridge Valley Road (Avon Gorge)", meta: "1.2 km • 7.2% avg • ~86 m gain • Direct gorge climb linking the river valley to Clifton" },
      { key: "blagdon_two_trees", title: "6. Blagdon Hill ('Two Trees')", meta: "1.5 km • 11.5% avg • ~170 m gain • Steep punchy ramp above Blagdon Lake" },
      { key: "custom", title: "7. Harptree Hill / Chew Valley Ramps", meta: "1.8 km • 6.8% avg • ~122 m gain • Great Mendip northern escarpment repeats" }
    ];

    const TOP_TEN_CLIMBS = [
      { rank: 1, key: "bealach_na_ba", title: "1. Bealach na Bà (Scottish Highlands)", meta: "9.1 km • 7.0% avg • ~623 m gain • Max ~20% — Benchmark British mountain climb" },
      { rank: 2, key: "great_dun_fell", title: "2. Great Dun Fell (Cumbria / Pennines)", meta: "7.5 km • 8.5% avg • ~638 m gain • Long exposed climb to the summit radar" },
      { rank: 3, key: "hardknott_pass", title: "3. Hardknott Pass (Lake District)", meta: "2.8 km • 12.5% avg • ~350 m gain • Infamous switchbacks & pitches up to ~30%" },
      { rank: 4, key: "wrynose_pass", keyFallback: "hardknott_pass", title: "4. Wrynose Pass (Lake District)", meta: "2.5 km • 11.0% avg • ~278 m gain • Steep west-side ramps & rough hairpins" },
      { rank: 5, key: "honister_pass", keyFallback: "burrington_combe", title: "5. Honister Pass (Lake District)", meta: "3.2 km • 8.2% avg • ~262 m gain • Sustained valley climb into slate country" },
      { rank: 6, key: "rosedale_chimney", keyFallback: "blagdon_two_trees", title: "6. Rosedale Chimney Bank (North York Moors)", meta: "1.3 km • 14.0% avg • ~183 m gain • Short steep brute with ~30% hairpins" },
      { rank: 7, key: "trooper_lane", keyFallback: "brockley_combe", title: "7. Trooper Lane (West Yorkshire)", meta: "0.7 km • 18.0% avg • ~125 m gain • Cobbled wall testing traction & max torque" },
      { rank: 8, key: "oxnop_scar", keyFallback: "burrington_combe", title: "8. Oxnop Scar (Yorkshire Dales)", meta: "2.1 km • 9.2% avg • ~193 m gain • Punchy Dales climb linking Swaledale & Wensleydale" },
      { rank: 9, key: "bwlch_penbarras", keyFallback: "cheddar_gorge", title: "9. Bwlch Penbarras (Clwydian Range, Wales)", meta: "3.4 km • 6.5% avg • ~221 m gain • Steady Welsh ridge climb" },
      { rank: 10, key: "burrington_combe", title: "10. Burrington Combe / Cheddar Loop (South West)", meta: "4.0 km • 5.4% avg • ~212 m gain • Premier South West training climb near Bristol" }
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
      const activePreset = Object.values(CLIMB_PRESETS).find(p => Math.abs(p.distKm - distKm) < 0.01 && Math.abs(p.gradePct - gradePct) < 0.05 && p.elevGainM);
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
          <div class="kpi-label" style="color:var(--accent);">Today's Readiness Feel</div>\n          <span class="sub" style="color:var(--text); font-weight:700;">${escapeHtml(getFeelLabel(selectedFeelScore))}</span>\n        </div>\n        <div style="display:grid; grid-template-columns:repeat(10,1fr); gap:4px; margin-bottom:9px;">\n          ${pillsHtml}\n        </div>\n        <label style="display:flex; align-items:center; gap:9px; font-size:12px; color:var(--text); margin:0; cursor:pointer;">\n          <input type="checkbox" ${restOverrideToday ? "checked" : ""} onchange="toggleRestOverrideToday(this.checked)" style="width:17px; height:17px; flex:0 0 17px; margin:0; accent-color:var(--accent);" />\n          <span>Rest day override today (overrides green readiness numbers)</span>\n        </label>\n      `;\n    }\n\n    function setFeelScore(score) {\n      selectedFeelScore = score;\n      localStorage.setItem("icu_manual_feel_10", String(score));\n      localStorage.setItem("icu_manual_feel_date", isoDate(0));\n      renderFeedbackWidget();\n      renderYourZonesCard();\n      generateDailyBrief(true);\n    }\n\n    function toggleRestOverrideToday(checked) {\n      restOverrideToday = Boolean(checked);\n      localStorage.setItem("icu_rest_override_date", isoDate(0));\n      localStorage.setItem("icu_rest_override_val", restOverrideToday ? "1" : "0");\n      renderFeedbackWidget();\n      renderYourZonesCard();\n      generateDailyBrief(true);\n    }\n\n    // ============================================================\n    // TEXT-TO-SPEECH (NATURAL GEMINI NEURAL VOICE + SMART FALLBACK)\n    // ============================================================\n    const GEMINI_TTS_MODELS = ["gemini-2.5-flash-preview-tts", "gemini-2.5-flash-tts"];\n    const ANA_GEMINI_VOICE = "Aoede";\n\n    localStorage.removeItem("ana_preferred_tts_model");\n    let preferredTtsModel = "";\n    const anaTtsMemoryCache = new Map();\n    const anaTtsInflight = new Map();\n    let anaSpeechSeq = 0;\n\n    let anaWelcomeSpokenThisLoad = false;\n    let anaSpeechActiveTarget = null;\n    let anaAudioPlayer = null;\n    let anaAudioUrl = null;\n\n    function stopAnaSpeech() {\n      anaSpeechSeq++;\n      if (anaAudioPlayer) {\n        try {\n          anaAudioPlayer.pause();\n          anaAudioPlayer.currentTime = 0;\n        } catch {}\n        anaAudioPlayer = null;\n      }\n      if (anaAudioUrl) {\n        try { URL.revokeObjectURL(anaAudioUrl); } catch {}\n        anaAudioUrl = null;\n      }\n      if (typeof window !== "undefined" && "speechSynthesis" in window) {\n        try { window.speechSynthesis.cancel(); } catch {}\n      }\n      anaSpeechActiveTarget = null;\n      updateSpeechButtonsUI();\n    }\n\n    function updateSpeechButtonsUI() {\n      const coachBtn = document.getElementById("speakCoachBtn");\n      if (coachBtn) {\n        if (anaSpeechActiveTarget === "coach_loading") {\n          coachBtn.textContent = "Loading...";\n        } else if (anaSpeechActiveTarget === "coach") {\n          coachBtn.textContent = "Stop";\n        } else {\n          coachBtn.textContent = "Listen";\n        }\n      }\n    }\n\n    function cleanSpeechText(raw) {\n      return String(raw || "").replace(/[*#_`>•-]+/g, " ").replace(/\s+/g, " ").trim();\n    }\n\n    function base64ToBlob(base64, mimeType = "audio/wav") {\n      const binStr = atob(base64);\n      const len = binStr.length;\n      const bytes = new Uint8Array(len);\n      for (let i = 0; i < len; i++) bytes[i] = binStr.charCodeAt(i);\n      return new Blob([bytes], { type: mimeType });\n    }\n\n    async function fetchSingleTtsModel(model, phrase, geminiKey, timeoutMs = 4500) {\n      const controller = new AbortController();\n      const timer = setTimeout(() => controller.abort(), timeoutMs);\n      try {\n        const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(geminiKey)}`;\n        const res = await fetch(url, {\n          method: "POST",\n          signal: controller.signal,\n          headers: { "Content-Type": "application/json" },\n          body: JSON.stringify({\n            contents: [{ parts: [{ text: phrase }] }],\n            generationConfig: {\n              responseModalities: ["AUDIO"],\n              speechConfig: {\n                voiceConfig: {\n                  prebuiltVoiceConfig: {\n                    voiceName: ANA_GEMINI_VOICE\n                  }\n                }\n              }\n            }\n          })\n        });\n        if (!res.ok) return null;\n        const data = await res.json();\n        const parts = data?.candidates?.[0]?.content?.parts || [];\n        const audioPart = parts.find(p => p.inlineData && p.inlineData.data);\n        if (!audioPart) return null;\n        return {\n          model,\n          base64: audioPart.inlineData.data,\n          mimeType: audioPart.inlineData.mimeType || "audio/wav"\n        };\n      } catch {\n        return null;\n      } finally {\n        clearTimeout(timer);\n      }\n    }\n\n    async function synthesizeWithGeminiTts(phrase) {\n      const { geminiKey } = getCreds();\n      if (!geminiKey) return null;\n\n      if (anaTtsMemoryCache.has(phrase)) {\n        return anaTtsMemoryCache.get(phrase);\n      }\n      if (anaTtsInflight.has(phrase)) {\n        return anaTtsInflight.get(phrase);\n      }\n\n      const task = (async () => {\n        if (preferredTtsModel) {\n          const hit = await fetchSingleTtsModel(preferredTtsModel, phrase, geminiKey, 4500);\n          if (hit) {\n            anaTtsMemoryCache.set(phrase, hit);\n            return hit;\n          }\n          preferredTtsModel = "";\n          localStorage.removeItem("ana_preferred_tts_model");\n        }\n\n        try {\n          const winner = await Promise.any(\n            GEMINI_TTS_MODELS.map(async m => {\n              const r = await fetchSingleTtsModel(m, phrase, geminiKey, 4500);\n              if (!r) throw new Error("no audio");\n              return r;\n            })\n          );\n          if (winner) {\n            preferredTtsModel = winner.model;\n            localStorage.setItem("ana_preferred_tts_model", winner.model);\n            anaTtsMemoryCache.set(phrase, winner);\n            return winner;\n          }\n        } catch {}\n\n        return null;\n      })();\n\n      anaTtsInflight.set(phrase, task);\n      try {\n        return await task;\n      } finally {\n        anaTtsInflight.delete(phrase);\n      }\n    }\n\n    function speakBrowserFallback(phrase, opts = {}) {\n      if (!phrase || typeof window === "undefined" || !("speechSynthesis" in window)) return false;\n      try {\n        const synth = window.speechSynthesis;\n        if (synth.paused && typeof synth.resume === "function") synth.resume();\n        if (opts.cancelFirst !== false) synth.cancel();\n\n        const utter = new SpeechSynthesisUtterance(phrase);\n        utter.rate = opts.rate || 0.99;\n        utter.pitch = opts.pitch || 1.02;\n        utter.volume = 1.0;\n\n        const voices = synth.getVoices ? synth.getVoices() : [];\n        const preferred =\n          voices.find(v => /en-GB/i.test(v.lang) && /natural|neural|female|kate|serena|sonia|libby|google uk english female/i.test(v.name)) ||\n          voices.find(v => /natural|neural|female/i.test(v.name)) ||\n          voices.find(v => /en-GB/i.test(v.lang)) ||\n          voices.find(v => /^en[-_]/i.test(v.lang)) ||\n          null;\n        if (preferred) utter.voice = preferred;\n\n        anaSpeechActiveTarget = opts.target || null;\n        updateSpeechButtonsUI();\n\n        utter.onend = () => {\n          if (anaSpeechActiveTarget === (opts.target || null)) {\n            anaSpeechActiveTarget = null;\n            updateSpeechButtonsUI();\n          }\n        };\n        utter.onerror = () => {\n          anaSpeechActiveTarget = null;\n          updateSpeechButtonsUI();\n        };\n\n        synth.speak(utter);\n        return true;\n      } catch {\n        anaSpeechActiveTarget = null;\n        updateSpeechButtonsUI();\n        return false;\n      }\n    }\n\n    function playAudioBlob(audioObj, phrase, target, seq) {\n      if (seq !== anaSpeechSeq) return;\n      const blob = base64ToBlob(audioObj.base64, audioObj.mimeType);\n      anaAudioUrl = URL.createObjectURL(blob);\n      anaAudioPlayer = new Audio(anaAudioUrl);\n      anaSpeechActiveTarget = target || null;\n      updateSpeechButtonsUI();\n\n      anaAudioPlayer.onended = () => {\n        if (seq === anaSpeechSeq) {\n          stopAnaSpeech();\n        }\n      };\n      anaAudioPlayer.onerror = () => {\n        if (seq === anaSpeechSeq) {\n          speakBrowserFallback(phrase, { target, cancelFirst: false });\n        }\n      };\n      anaAudioPlayer.play().catch(() => {\n        if (seq === anaSpeechSeq) {\n          speakBrowserFallback(phrase, { target, cancelFirst: false });\n        }\n      });\n    }\n\n    function speakAnaPhrase(text, opts = {}) {\n      const phrase = cleanSpeechText(text);\n      if (!phrase) return false;\n\n      if (opts.cancelFirst !== false) {\n        stopAnaSpeech();\n      }\n\n      const seq = ++anaSpeechSeq;\n      const target = opts.target || null;\n      const { geminiKey } = getCreds();\n\n      if (anaTtsMemoryCache.has(phrase)) {\n        playAudioBlob(anaTtsMemoryCache.get(phrase), phrase, target, seq);\n        return true;\n      }\n\n      if (!geminiKey) {\n        return speakBrowserFallback(phrase, { ...opts, cancelFirst: false });\n      }\n\n      if (opts.instant === true) {\n        const started = speakBrowserFallback(phrase, { ...opts, cancelFirst: false });\n        synthesizeWithGeminiTts(phrase).catch(() => {});\n        return started;\n      }\n\n      anaSpeechActiveTarget = target === "coach" ? "coach_loading" : target;\n      updateSpeechButtonsUI();\n\n      synthesizeWithGeminiTts(phrase).then(audioObj => {\n        if (seq !== anaSpeechSeq) return;\n        if (!audioObj) {\n          speakBrowserFallback(phrase, { ...opts, target, cancelFirst: true });\n          return;\n        }\n        playAudioBlob(audioObj, phrase, target, seq);\n      }).catch(() => {\n        if (seq !== anaSpeechSeq) return;\n        speakBrowserFallback(phrase, { ...opts, target, cancelFirst: true });\n      });\n\n      return true;\n    }\n\n    function toggleSpeakCoach() {\n      if (anaSpeechActiveTarget === "coach") {\n        stopAnaSpeech();\n        return;\n      }\n      const lastAnaMsg = [...coachChatHistory].reverse().find(m => m.role === "Ana");\n      const textToRead =\n        activeCoachTab === "climb"\n          ? document.getElementById("climbOutput")?.textContent\n          : (lastAnaMsg ? lastAnaMsg.text : document.getElementById("coachOutput")?.textContent);\n      speakAnaPhrase(textToRead, { target: "coach" });\n    }\n\n    function speakChatReply(idx) {\n      const item = coachChatHistory[idx];\n      if (!item) return;\n      if (anaSpeechActiveTarget === `chat_${idx}`) {\n        stopAnaSpeech();\n        return;\n      }\n      speakAnaPhrase(item.text, { target: `chat_${idx}` });\n    }\n\n    function speakAnaWelcomeBack(force = false) {\n      if (!force && anaWelcomeSpokenThisLoad) return false;\n      const spoken = speakAnaPhrase("Welcome back Simon", { cancelFirst: true });\n      if (spoken) anaWelcomeSpokenThisLoad = true;\n      return spoken;\n    }\n\n    function armAutoWelcomeSpeech() {\n      if (typeof window !== "undefined" && "speechSynthesis" in window && window.speechSynthesis.addEventListener) {\n        try { window.speechSynthesis.addEventListener("voiceschanged", () => {}); } catch {}\n      }\n      if (typeof window === "undefined" || !("speechSynthesis" in window)) return;\n      if (!speakAnaWelcomeBack(false)) {\n        const unlock = () => {\n          speakAnaWelcomeBack(false);\n          document.removeEventListener("pointerdown", unlock, true);\n          document.removeEventListener("touchstart", unlock, true);\n          document.removeEventListener("keydown", unlock, true);\n        };\n        document.addEventListener("pointerdown", unlock, true);\n        document.addEventListener("touchstart", unlock, true);\n        document.addEventListener("keydown", unlock, true);\n      }\n    }\n\n    // ============================================================\n    // GPX FILE UPLOAD & TRAINING ROUTE ANALYSIS\n    // ============================================================\n    function handleGpxDrop(e) {\n      e.preventDefault();\n      const zone = document.getElementById("gpxDropZone");\n      if (zone) zone.style.borderColor = "var(--border)";\n      const file = e.dataTransfer?.files?.[0];\n      if (file) processGpxFile(file);\n    }\n\n    function handleGpxFileUpload(input) {\n      const file = input?.files?.[0];\n      if (file) processGpxFile(file);\n      if (input) input.value = "";\n    }\n\n    function processGpxFile(file) {\n      if (!file) return;\n      const label = document.getElementById("gpxFileLabel");\n      if (label) label.textContent = `Reading ${file.name}...`;\n\n      const reader = new FileReader();\n      reader.onload = () => {\n        try {\n          const parsed = parseGpxXml(String(reader.result || ""), file.name);\n          lastParsedGpx = parsed;\n          renderGpxAnalysis(parsed);\n        } catch (err) {\n          showError(err.message || "Could not parse GPX file.");\n          if (label) label.textContent = `Failed to parse ${file.name}`;\n        }\n      };\n      reader.onerror = () => showError("Unable to read GPX file.");\n      reader.readAsText(file);\n    }\n\n    function haversineMeters(lat1, lon1, lat2, lon2) {\n      const R = 6371000;\n      const toRad = d => (d * Math.PI) / 180;\n      const dLat = toRad(lat2 - lat1);\n      const dLon = toRad(lon2 - lon1);\n      const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;\n      return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));\n    }\n\n    function parseGpxXml(xmlText, fallbackName = "Uploaded GPX") {\n      const parser = new DOMParser();\n      const doc = parser.parseFromString(xmlText, "application/xml");\n      if (doc.querySelector("parsererror")) {\n        throw new Error("Invalid GPX XML format.");\n      }\n\n      const nameNode = doc.querySelector("metadata > name") || doc.querySelector("trk > name") || doc.querySelector("rte > name");\n      const routeName = (nameNode?.textContent || fallbackName.replace(/\.gpx$/i, "")).trim();\n\n      let ptNodes = Array.from(doc.querySelectorAll("trkpt"));\n      if (!ptNodes.length) ptNodes = Array.from(doc.querySelectorAll("rtept"));\n      if (ptNodes.length < 2) {\n        throw new Error("GPX needs at least 2 track/route points.");\n      }\n\n      const rawPts = [];\n      for (const node of ptNodes) {\n        const lat = parseFloat(node.getAttribute("lat"));\n        const lon = parseFloat(node.getAttribute("lon"));\n        if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;\n        const eleNode = node.querySelector("ele");\n        const ele = eleNode ? parseFloat(eleNode.textContent) : null;\n        rawPts.push({ lat, lon, ele: Number.isFinite(ele) ? ele : null });\n      }\n\n      if (rawPts.length < 2) {\n        throw new Error("No valid coordinates found in GPX.");\n      }\n\n      const hasEle = rawPts.some(p => p.ele != null);\n      let lastValidEle = rawPts.find(p => p.ele != null)?.ele ?? 0;\n      const filledEle = rawPts.map(p => {\n        if (p.ele != null) { lastValidEle = p.ele; return p.ele; }\n        return lastValidEle;\n      });\n\n      const smoothEle = filledEle.map((_, i) => {\n        const start = Math.max(0, i - 2);\n        const end = Math.min(filledEle.length, i + 3);\n        const slice = filledEle.slice(start, end);\n        return slice.reduce((a, b) => a + b, 0) / slice.length;\n      });\n\n      let cumDistM = 0;\n      let gainM = 0;\n      let lossM = 0;\n      let climbDistM = 0;\n      let steep8DistM = 0;\n      let steep12DistM = 0;\n      let maxGradePct = 0;\n\n      const samples = [{ distKm: 0, ele: smoothEle[0], gradePct: 0 }];\n\n      for (let i = 1; i < rawPts.length; i++) {\n        const segM = haversineMeters(rawPts[i - 1].lat, rawPts[i - 1].lon, rawPts[i].lat, rawPts[i].lon);\n        if (segM < 0.2) continue;\n        const dEle = smoothEle[i] - smoothEle[i - 1];\n        if (dEle > 0) gainM += dEle;\n        else lossM += Math.abs(dEle);\n\n        const gradePct = (dEle / segM) * 100;\n        if (gradePct > 0.5) {\n          climbDistM += segM;\n          if (gradePct > maxGradePct && segM >= 5) maxGradePct = Math.min(35, gradePct);\n        }\n        if (gradePct >= 8.0) steep8DistM += segM;\n        if (gradePct >= 12.0) steep12DistM += segM;\n\n        cumDistM += segM;\n        samples.push({ distKm: cumDistM / 1000, ele: smoothEle[i], gradePct });\n      }\n\n      const climbs = [];\n      let inClimb = false;\n      let cStartIdx = 0;\n      for (let i = 1; i < samples.length; i++) {\n        const g = samples[i].gradePct;\n        if (!inClimb && g >= 2.5) {\n          inClimb = true;\n          cStartIdx = Math.max(0, i - 1);\n        } else if (inClimb && g < 1.0) {\n          const cDistM = (samples[i - 1].distKm - samples[cStartIdx].distKm) * 1000;\n          const cGainM = samples[i - 1].ele - samples[cStartIdx].ele;\n          if (cDistM >= 350 && cGainM >= 25) {\n            climbs.push({\n              distKm: +(cDistM / 1000).toFixed(2),\n              gainM: Math.round(cGainM),\n              avgGradePct: +((cGainM / cDistM) * 100).toFixed(1)\n            });\n          }\n          inClimb = false;\n        }\n      }\n      if (inClimb) {\n        const last = samples[samples.length - 1];\n        const cDistM = (last.distKm - samples[cStartIdx].distKm) * 1000;\n        const cGainM = last.ele - samples[cStartIdx].ele;\n        if (cDistM >= 350 && cGainM >= 25) {\n          climbs.push({\n            distKm: +(cDistM / 1000).toFixed(2),\n            gainM: Math.round(cGainM),\n            avgGradePct: +((cGainM / cDistM) * 100).toFixed(1)\n          });\n        }\n      }\n\n      climbs.sort((a, b) => b.gainM - a.gainM);\n\n      const distKm = cumDistM / 1000;\n      const ftp = getEffectiveFtp();\n      const wt = getLatestWeight();\n      const totalMass = wt + 8.0;\n\n      const avgSlope = cumDistM > 0 ? Math.max(0, gainM / cumDistM) : 0;\n      const estAvgWatts = Math.round(ftp * (0.68 + Math.min(0.24, avgSlope * 2.2)));\n      const fGrav = totalMass * 9.80665 * Math.sin(Math.atan(avgSlope));\n      const fRoll = totalMass * 9.80665 * 0.0045 * Math.cos(Math.atan(avgSlope));\n      const fAeroK = 0.5 * 1.225 * 0.36;\n      let v = 6.5;\n      for (let i = 0; i < 25; i++) {\n        const fTot = fGrav + fRoll + fAeroK * v * v;\n        const pNow = v * fTot;\n        const dpDv = fTot + 2 * fAeroK * v * v;\n        if (Math.abs(dpDv) < 1e-6) break;\n        v = Math.max(1.5, v - (pNow - estAvgWatts * 0.975) / dpDv);\n      }\n\n      const estDurationSecs = Math.round(cumDistM / v);\n      const intensityFactor = +(estAvgWatts / Math.max(100, ftp)).toFixed(2);\n      const estTss = Math.round((estDurationSecs / 3600) * intensityFactor * intensityFactor * 100);\n      const climbSharePct = cumDistM > 0 ? Math.round((climbDistM / cumDistM) * 100) : 0;\n\n      let focusTag = "Endurance / Aerobic Base";\n      if (steep12DistM >= 250 || climbs.some(c => c.avgGradePct >= 8 && c.distKm >= 1.2)) {\n        focusTag = "Climbing & Torque / VO2 Repeats";\n      } else if (gainM >= 900 || climbSharePct >= 35) {\n        focusTag = "Sustained Climbing & Threshold";\n      } else if (distKm >= 85) {\n        focusTag = "Long Endurance & Carb Fueling";\n      }\n\n      return {\n        name: routeName,\n        hasEle,\n        distKm: +distKm.toFixed(1),\n        gainM: hasEle ? Math.round(gainM) : 0,\n        lossM: hasEle ? Math.round(lossM) : 0,\n        climbSharePct,\n        steep8Km: +(steep8DistM / 1000).toFixed(2),\n        steep12Km: +(steep12DistM / 1000).toFixed(2),\n        maxGradePct: +maxGradePct.toFixed(1),\n        climbs: climbs.slice(0, 4),\n        estDurationSecs,\n        estAvgWatts,\n        estTss,\n        intensityFactor,\n        focusTag,\n        samples\n      };\n    }\n\n    function renderGpxAnalysis(gpx) {\n      const label = document.getElementById("gpxFileLabel");\n      const body = document.getElementById("gpxAnalysisBody");\n      const stats = document.getElementById("gpxStatsGrid");\n      const climbsEl = document.getElementById("gpxClimbsList");\n      const sumEl = document.getElementById("gpxTrainingSummary");\n\n      if (label) label.textContent = `Route: ${gpx.name}`;\n      if (body) body.style.display = "block";\n\n      if (stats) {\n        stats.innerHTML = `\n          <div style="background:#111827; border:1px solid var(--border); border-radius:8px; padding:8px;">\n            <div class="sub">Distance / Gain</div>\n            <div style="font-size:15px; font-weight:800; color:var(--accent);">${gpx.distKm} km</div>\n            <div class="sub">${gpx.hasEle ? gpx.gainM + " m gain" : "No elevation"}</div>\n          </div>\n          <div style="background:#111827; border:1px solid var(--border); border-radius:8px; padding:8px;">\n            <div class="sub">Est. Time / Load</div>\n            <div style="font-size:15px; font-weight:800; color:var(--amber);">${gpx.estTss} TSS</div>\n            <div class="sub">~${fmtDur(gpx.estDurationSecs)} @ ~${gpx.estAvgWatts}W</div>\n          </div>\n          <div style="background:#111827; border:1px solid var(--border); border-radius:8px; padding:8px;">\n            <div class="sub">Climbing / Steep</div>\n            <div style="font-size:15px; font-weight:800; color:var(--green);">${gpx.climbSharePct}% climb</div>\n            <div class="sub">Max ~${gpx.maxGradePct}% • ≥8%: ${gpx.steep8Km}km</div>\n          </div>\n        `;\n      }\n\n      if (climbsEl) {\n        if (gpx.climbs.length) {\n          climbsEl.innerHTML = gpx.climbs.map((c, idx) => `\n            <div class="climb-pill" style="padding:7px 10px; margin-bottom:6px; display:flex; justify-content:space-between; align-items:center;">\n              <div>\n                <strong>Climb ${idx + 1}</strong> <span class="sub">• ${c.distKm} km @ ${c.avgGradePct}% avg</span>\n              </div>\n              <span style="color:var(--accent); font-weight:800; font-size:12px;">+${c.gainM} m</span>\n            </div>\n          `).join("");\n        } else {\n          climbsEl.innerHTML = "";\n        }\n      }\n\n      if (sumEl) {\n        const carbCue = gpx.estDurationSecs >= 4500 || gpx.gainM >= 900 ? "Target 60–80 g carbs/hr on-bike." : "Light pre-ride fuel; keep deficit off-bike.";\n        sumEl.innerHTML = `<strong>Training Focus: ${escapeHtml(gpx.focusTag)}</strong><div class="sub">Est. IF ${gpx.intensityFactor} • ${escapeHtml(carbCue)}</div>`;\n      }\n\n      drawGpxElevationProfile(gpx.samples);\n    }\n\n    function drawGpxElevationProfile(samples) {\n      const canvas = document.getElementById("gpxProfileCanvas");\n      if (!canvas || !Array.isArray(samples) || samples.length < 2) return;\n\n      const dpr = window.devicePixelRatio || 1;\n      const rect = canvas.getBoundingClientRect();\n      const w = Math.max(240, rect.width || 320);\n      const h = 120;\n      canvas.width = w * dpr;\n      canvas.height = h * dpr;\n      const ctx = canvas.getContext("2d");\n      ctx.scale(dpr, dpr);\n      ctx.clearRect(0, 0, w, h);\n\n      const eles = samples.map(s => s.ele);\n      const minE = Math.min(...eles);\n      const maxE = Math.max(...eles);\n      const spanE = maxE - minE || 10;\n      const maxD = samples[samples.length - 1].distKm || 1;\n\n      const padL = 34, padR = 10, padT = 10, padB = 20;\n      const plotW = w - padL - padR;\n      const plotH = h - padT - padB;\n\n      ctx.strokeStyle = "#334155";\n      ctx.fillStyle = "#94a3b8";\n      ctx.font = "10px sans-serif";\n      ctx.beginPath();\n      ctx.moveTo(padL, padT);\n      ctx.lineTo(padL, padT + plotH);\n      ctx.lineTo(padL + plotW, padT + plotH);\n      ctx.stroke();\n      ctx.fillText(`${Math.round(maxE)}m`, 2, padT + 8);\n      ctx.fillText(`${Math.round(minE)}m`, 2, padT + plotH);\n      ctx.fillText("0km", padL, h - 5);\n      ctx.fillText(`${maxD.toFixed(1)}km`, Math.max(padL + 20, padL + plotW - 34), h - 5);\n\n      ctx.beginPath();\n      samples.forEach((s, idx) => {\n        const x = padL + (s.distKm / maxD) * plotW;\n        const y = padT + plotH - ((s.ele - minE) / spanE) * plotH;\n        if (idx === 0) ctx.moveTo(x, y);\n        else ctx.lineTo(x, y);\n      });\n      ctx.strokeStyle = "#a78bfa";\n      ctx.lineWidth = 2;\n      ctx.stroke();\n\n      ctx.lineTo(padL + plotW, padT + plotH);\n      ctx.lineTo(padL, padT + plotH);\n      ctx.closePath();\n      ctx.fillStyle = "rgba(167, 139, 250, 0.18)";\n      ctx.fill();\n    }\n\n    function loadGpxMainClimbToSim() {\n      if (!lastParsedGpx) return;\n      const mainClimb = lastParsedGpx.climbs[0];\n      const distKm = mainClimb ? mainClimb.distKm : Math.max(0.5, lastParsedGpx.distKm);\n      const gradePct = mainClimb\n        ? mainClimb.avgGradePct\n        : (lastParsedGpx.distKm > 0 ? +((lastParsedGpx.gainM / (lastParsedGpx.distKm * 1000)) * 100).toFixed(1) : 4.0);\n\n      const dEl = document.getElementById("simClimbDistKm");\n      const gEl = document.getElementById("simClimbGradePct");\n      if (dEl) dEl.value = distKm;\n      if (gEl) gEl.value = gradePct;\n\n      const sumBox = document.getElementById("climbSummaryBox");\n      if (sumBox) {\n        sumBox.innerHTML = `<div class="climb-pill"><strong>${escapeHtml(lastParsedGpx.name)} (${mainClimb ? "Key Climb" : "Route Avg"})</strong><div class="sub">${distKm} km • ${gradePct}% avg • ${lastParsedGpx.focusTag}</div></div>`;\n      }\n      runClimbSimulation();\n    }\n\n    async function askAnaAboutGpxRoute() {\n      const gpx = lastParsedGpx;\n      const out = document.getElementById("climbOutput");\n\n      if (!gpx) {\n        if (out) out.textContent = "Upload a .gpx file first so Ana can analyse the route.";\n        return;\n      }\n\n      if (out) {\n        out.style.display = "block";\n        out.textContent = "Ana is analysing your GPX route for training...";\n        out.scrollIntoView({ behavior: "smooth", block: "nearest" });\n      }\n\n      const climbsDesc = Array.isArray(gpx.climbs) && gpx.climbs.length\n        ? gpx.climbs.map((c, i) => `C${i + 1}: ${c.distKm}km @ ${c.avgGradePct}% (+${c.gainM}m)`).join(", ")\n        : "Rolling / no major categorised climbs";\n\n      const summaryMsg = `GPX Route "${gpx.name}": ${gpx.distKm} km, ${gpx.gainM} m gain, ${gpx.climbSharePct}% climbing, ≥8% gradients: ${gpx.steep8Km} km (max ~${gpx.maxGradePct}%), climbs [${climbsDesc}], est. ~${fmtDur(gpx.estDurationSecs)} / ~${gpx.estTss} TSS @ ~${gpx.estAvgWatts}W (${gpx.focusTag}).`;\n\n      const fallbackText = `${summaryMsg}\n\nTraining Takeaway: ${gpx.focusTag}. Pace climbs steadily below threshold before pushing final ramps, and fuel 60–80 g/hr carbs if out over 75 minutes.`;\n\n      const { geminiKey } = getCreds();\n      if (!geminiKey) {\n        if (out) out.textContent = fallbackText;\n        return;\n      }\n\n      try {\n        const prompt = `${buildAthleteSnapshot()}\n\n${summaryMsg}\n\nAs Ana, give a concise, practical training analysis of this GPX route (under 110 words):\n1) Physiological demand & pacing strategy (including 4-min climbing/Mallorca prep relevance)\n2) Where it fits in a training week (and recovery/placement around key intervals)\n3) One fueling cue for the 78 kg target.`;\n        const reply = await callGemini(prompt);\n        if (out) out.textContent = reply || fallbackText;\n        if (typeof speakAnaPhrase === "function") {\n          speakAnaPhrase(reply || fallbackText, { target: "coach" });\n        }\n      } catch (err) {\n        if (out) out.textContent = `${fallbackText}\n\n(Note: live AI call hit an error — ${err.message})`;\n      }\n    }\n\n    // ============================================================\n    // BOOTSTRAP\n    // ============================================================\n    function initApp() {\n      renderFeedbackWidget();\n      runClimbSimulation();\n\n      const { athleteId, icuKey, geminiKey } = getCreds();\n      const aEl = document.getElementById("athleteIdInput");\n      const iEl = document.getElementById("icuKeyInput");\n      const gEl = document.getElementById("geminiKeyInput");\n      if (aEl) aEl.value = athleteId;\n      if (iEl) iEl.value = icuKey;\n      if (gEl) gEl.value = geminiKey;\n\n      hydrateCachedData();\n      armAutoWelcomeSpeech();\n\n      if (icuKey) {\n        syncAll(false);\n      } else {\n        setStatus("Tap Keys to start");\n      }\n    }\n\n    document.addEventListener("DOMContentLoaded", initApp);\n