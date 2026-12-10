if ("serviceWorker" in navigator) {
  navigator.serviceWorker
    .register("sw.js")
    .then(reg => reg.update().catch(() => {}))
    .catch(() => {});
}

let cachedWellness = [];
let cachedRides = [];
let cachedPdc = null;
let cachedFutureEvents = [];
let activeClimbReport = null;
let activeClimbPlot = null;
let activeClimbRideIdx = null;
let activeClimbIdx = 0;
let chartMode = "load";
let pdcUnit = "w";
let selectedIndex = null;
let selectedLoadIdx = null;
let activeCoachTab = "brief";
let pdcStatusMsg = "";
let hasBooted = false;
let isAskingCoach = false;
let coachChatHistory = [];
let showMallorcaPlan = true;
let showNutritionPlan = true;
let showRecentRides = true;
let nutritionDayMode = "baseline"; // "baseline" | "hard"

const WEIGHT_PLAN = {
  startDate: "2026-12-07",
  startKg: 85.5,
  goalDate: "2027-04-26",
  goalKg: 78.0
};

const PERIODIZED_NUTRITION = {
  proteinMinGPerKg: 2.0,
  proteinMaxGPerKg: 2.4,
  modes: {
    baseline: {
      label: "Baseline / Recovery Day",
      badgeColor: "var(--accent)",
      carbsGPerKg: [3.0, 4.0],
      fatGPerKg: 0.9,
      focus: "Steady protein-forward meals with controlled carbs to support fat loss toward 78.0 kg without power loss.",
      meals: [
        {
          slot: "Breakfast (10m)",
          title: "Apple & Mixed Berry Overnight Oats",
          detail: "Rolled oats, milk/plant milk, chia seeds, diced apple & berries (~430 kcal • 20g P)"
        },
        {
          slot: "Lunch (5–12m)",
          title: "Herbed Chicken & Avocado Wrap",
          detail: "Pre-cooked chicken strips, sliced avocado, greens & tomatoes in high-fiber wrap (~450 kcal • 36g P)"
        },
        {
          slot: "Dinner (15m)",
          title: "Spinach & Turmeric Tofu Scramble (or Lean Protein + Veg)",
          detail: "Crisp tofu scramble with wilted spinach, or herb-crusted chicken tenders & roasted asparagus (~410–490 kcal • 28–44g P)"
        }
      ],
      checklist: [
        "Hit daily protein target (2.0–2.4 g/kg) across 3–4 meals",
        "Keep dinner starch moderate (no extra ride-fuel add-ons)",
        "Hydrate with electrolytes + 7.5h sleep target"
      ]
    },
    hard: {
      label: "Hard Ride / Climb Day",
      badgeColor: "var(--amber)",
      carbsGPerKg: [5.0, 6.5],
      fatGPerKg: 0.8,
      focus: "Keep your steady baseline, then layer fast-digesting carbs 60–90m pre-ride, on the bike, and post-session.",
      meals: [
        {
          slot: "Pre-Ride Boost (60–90m before)",
          title: "Overnight Oats + Banana & Honey Drizzle",
          detail: "Add 1 ripe banana + 1 tbsp honey/maple syrup (or extra sourdough toast with tofu scramble) for +40–50g fast carbs"
        },
        {
          slot: "On-Bike Fuel (4m Climbs / Intervals)",
          title: "45–60g Carbs/hr + Electrolytes",
          detail: "Mix maltodextrin/sugar + sodium in bottles or energy chews/gels to protect 4-min repeat power"
        },
        {
          slot: "Post-Ride Recovery (15m)",
          title: "Sheet-Pan Salmon, Potatoes & Asparagus (or Quinoa Bowl)",
          detail: "Larger potato or microwave quinoa portion with salmon/chicken (~560–580 kcal • 38–40g P) to replenish glycogen"
        }
      ],
      checklist: [
        "Top up pre-ride carbs 60–90 min before rolling out",
        "Take 45–60g carbs/hr during threshold or climbing efforts",
        "Anchor recovery meal with 35–40g protein + starch within 60m"
      ]
    }
  }
};

const FEEL_OPTIONS = [
  { val: 1, label: "Strong" },
  { val: 2, label: "Good" },
  { val: 3, label: "Normal" },
  { val: 4, label: "Tired" },
  { val: 5, label: "Drained" }
];

const POWER_ZONES = [
  { key: "Z1", name: "Active Recovery", minPct: 0.0,  maxPct: 0.55, color: "#64748b" },
  { key: "Z2", name: "Endurance",         minPct: 0.55, maxPct: 0.75, color: "#38bdf8" },
  { key: "Z3", name: "Tempo",             minPct: 0.75, maxPct: 0.90, color: "#22c55e" },
  { key: "Z4", name: "Threshold",         minPct: 0.90, maxPct: 1.05, color: "#f59e0b" },
  { key: "Z5", name: "VO2 Max",           minPct: 1.05, maxPct: 1.20, color: "#f97316" },
  { key: "Z6", name: "Anaerobic",         minPct: 1.20, maxPct: 1.50, color: "#ec4899" },
  { key: "Z7", name: "Neuromuscular",     minPct: 1.50, maxPct: Infinity, color: "#a78bfa" }
];

const MALLORCA_5DAY_PLAN = [
  {
    id: "day1",
    dayLabel: "Day 1",
    title: "Bay & Countryside Warmup",
    route: "Port d'Alcúdia → Pollença → Inland Lanes → Port d'Alcúdia",
    waypoints: "Port d'Alcúdia, Pollença, Sa Pobla, Port d'Alcúdia",
    km: 50.0,
    elevM: 320,
    zone: "Z2 Easy",
    notes: "Flat-to-rolling bay and foothill spin to test bike fit and open the legs.",
    pts: [
      { lat: 39.8407, lon: 3.1286, ele: 5, name: "Port d'Alcudia Start" },
      { lat: 39.8654, lon: 3.0952, ele: 12, name: "Alcudia West" },
      { lat: 39.8768, lon: 3.0163, ele: 48, name: "Pollenca" },
      { lat: 39.8211, lon: 3.0085, ele: 55, name: "Campanet Lanes" },
      { lat: 39.7695, lon: 3.0218, ele: 28, name: "Sa Pobla" },
      { lat: 39.7950, lon: 3.0890, ele: 10, name: "Albufera Edge" },
      { lat: 39.8407, lon: 3.1286, ele: 5, name: "Port d'Alcudia Finish" }
    ]
  },
  {
    id: "day2",
    dayLabel: "Day 2",
    title: "Foothills & Valley Loop",
    route: "Port d'Alcúdia → Campanet → Quiet Lanes → Port d'Alcúdia",
    waypoints: "Port d'Alcúdia, Campanet, Búger, Sa Pobla, Port d'Alcúdia",
    km: 60.0,
    elevM: 540,
    zone: "Z2–Z3 Tempo",
    notes: "Rolling agricultural lanes with short, controlled drags back toward the coast.",
    pts: [
      { lat: 39.8407, lon: 3.1286, ele: 5, name: "Port d'Alcudia Start" },
      { lat: 39.8525, lon: 3.1210, ele: 15, name: "Alcudia Old Town" },
      { lat: 39.8768, lon: 3.0163, ele: 48, name: "Pollenca" },
      { lat: 39.8260, lon: 2.9765, ele: 115, name: "Ullaro Foothills" },
      { lat: 39.7745, lon: 2.9640, ele: 105, name: "Campanet" },
      { lat: 39.7585, lon: 2.9845, ele: 92, name: "Buger" },
      { lat: 39.7695, lon: 3.0218, ele: 28, name: "Sa Pobla" },
      { lat: 39.8407, lon: 3.1286, ele: 5, name: "Port d'Alcudia Finish" }
    ]
  },
  {
    id: "day3",
    dayLabel: "Day 3",
    title: "Tramuntana Climb Test",
    route: "Port d'Alcúdia → Pollença → Coll de Femenia → Return",
    waypoints: "Port d'Alcúdia, Pollença, Coll de Femenia, Port d'Alcúdia",
    km: 68.0,
    elevM: 920,
    zone: "Threshold / Climb",
    notes: "Sustained mountain climb under 80 km round-trip; steady effort on the ascent and watch for goats/traffic.",
    pts: [
      { lat: 39.8407, lon: 3.1286, ele: 5, name: "Port d'Alcudia Start" },
      { lat: 39.8768, lon: 3.0163, ele: 48, name: "Pollenca" },
      { lat: 39.8690, lon: 2.9680, ele: 140, name: "Femenia Base" },
      { lat: 39.8515, lon: 2.9195, ele: 515, name: "Coll de Femenia Summit" },
      { lat: 39.8285, lon: 2.8935, ele: 485, name: "Lluc Plateau" },
      { lat: 39.8690, lon: 2.9680, ele: 140, name: "Femenia Descent" },
      { lat: 39.8768, lon: 3.0163, ele: 48, name: "Pollenca Return" },
      { lat: 39.8407, lon: 3.1286, ele: 5, name: "Port d'Alcudia Finish" }
    ]
  },
  {
    id: "day4",
    dayLabel: "Day 4",
    title: "Central Plains Recovery Spin",
    route: "Port d'Alcúdia → Sa Pobla → Petra → Port d'Alcúdia",
    waypoints: "Port d'Alcúdia, Sa Pobla, Petra, Muro, Port d'Alcúdia",
    km: 58.0,
    elevM: 290,
    zone: "Z1–Z2 Recovery",
    notes: "Quiet central lanes to flush legs and absorb Day 3's climbing.",
    pts: [
      { lat: 39.8407, lon: 3.1286, ele: 5, name: "Port d'Alcudia Start" },
      { lat: 39.7695, lon: 3.0218, ele: 28, name: "Sa Pobla" },
      { lat: 39.7095, lon: 3.0355, ele: 65, name: "Llubi" },
      { lat: 39.6140, lon: 3.1120, ele: 112, name: "Petra" },
      { lat: 39.6880, lon: 3.1190, ele: 72, name: "Santa Margalida" },
      { lat: 39.7355, lon: 3.0560, ele: 45, name: "Muro" },
      { lat: 39.8407, lon: 3.1286, ele: 5, name: "Port d'Alcudia Finish" }
    ]
  },
  {
    id: "day5",
    dayLabel: "Day 5",
    title: "Peninsula Finale",
    route: "Port d'Alcúdia → Cap de Formentor → Port d'Alcúdia",
    waypoints: "Port d'Alcúdia, Port de Pollença, Cap de Formentor, Port d'Alcúdia",
    km: 66.0,
    elevM: 880,
    zone: "Z2–Tempo",
    notes: "Early start to beat traffic and viewpoint rules; punchy coastal rollers and brisk finish.",
    pts: [
      { lat: 39.8407, lon: 3.1286, ele: 5, name: "Port d'Alcudia Start" },
      { lat: 39.9070, lon: 3.0815, ele: 6, name: "Port de Pollenca" },
      { lat: 39.9295, lon: 3.1115, ele: 232, name: "Mirador Es Colomer" },
      { lat: 39.9395, lon: 3.1490, ele: 35, name: "Cala Figuera Turn" },
      { lat: 39.9612, lon: 3.2125, ele: 210, name: "Cap de Formentor Lighthouse" },
      { lat: 39.9070, lon: 3.0815, ele: 6, name: "Port de Pollenca Return" },
      { lat: 39.8407, lon: 3.1286, ele: 5, name: "Port d'Alcudia Finish" }
    ]
  }
];

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatLocalIsoDate(dateObj = new Date(), offsetDays = 0) {
  const d = new Date(dateObj.getFullYear(), dateObj.getMonth(), dateObj.getDate() + offsetDays);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function getRideFeedbackMap() {
  try {
    return JSON.parse(localStorage.getItem("icu_ride_feedback") || "{}");
  } catch (_) {
    return {};
  }
}

function getRideFeedback(ride) {
  if (!ride) return { rpe: null, feel: null };
  const saved = getRideFeedbackMap()[String(ride.id)] || {};
  return {
    rpe: saved.rpe ?? ride.rpe ?? null,
    feel: saved.feel ?? ride.feel ?? null
  };
}

function renderPostRideRpeBox(ride, statusMsg = "") {
  const box = document.getElementById("postRideRpeBox");
  if (!box) return;
  if (!ride?.id) {
    box.innerHTML = "";
    return;
  }

  const fb = getRideFeedback(ride);
  const rpeButtons = Array.from({ length: 10 }, (_, i) => {
    const val = i + 1;
    const active = fb.rpe === val;
    return `<button type="button" class="tab-btn ${active ? "active" : ""}" style="flex:0 0 auto; min-width:34px; padding:6px 8px;" onclick="setRideFeedback('${escapeHtml(ride.id)}', 'rpe', ${val})">${val}</button>`;
  }).join("");

  const feelButtons = FEEL_OPTIONS.map(opt => {
    const active = fb.feel === opt.val;
    return `<button type="button" class="tab-btn ${active ? "active" : ""}" style="flex:0 0 auto; padding:6px 10px;" onclick="setRideFeedback('${escapeHtml(ride.id)}', 'feel', ${opt.val})">${opt.label}</button>`;
  }).join("");

  box.innerHTML = `
    <div style="background:#0f172a; border:1px solid var(--border); border-radius:9px; padding:10px;">
      <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:6px;">
        <span class="kpi-label">RPE (1–10)</span>
        <span class="sub" style="color:var(--accent); font-weight:700;">${fb.rpe ? `RPE ${fb.rpe}/10` : "Not logged"}</span>
      </div>
      <div style="display:flex; gap:5px; flex-wrap:wrap; margin-bottom:10px;">${rpeButtons}</div>
      <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:6px;">
        <span class="kpi-label">How It Felt</span>
        <span class="sub" style="color:var(--green); font-weight:700;">${fb.feel ? escapeHtml(FEEL_OPTIONS.find(f => f.val === fb.feel)?.label || "") : "Not logged"}</span>
      </div>
      <div style="display:flex; gap:5px; flex-wrap:wrap;">${feelButtons}</div>
      ${statusMsg ? `<div class="sub" style="margin-top:8px; color:var(--green);">${escapeHtml(statusMsg)}</div>` : ""}
    </div>
  `;
}

async function setRideFeedback(rideId, field, value) {
  const ride = cachedRides.find(r => String(r.id) === String(rideId));
  if (!ride) return;

  const map = getRideFeedbackMap();
  const current = { ...(map[String(rideId)] || { rpe: ride.rpe ?? null, feel: ride.feel ?? null }) };
  current[field] = current[field] === value ? null : value;
  map[String(rideId)] = current;
  localStorage.setItem("icu_ride_feedback", JSON.stringify(map));

  ride.rpe = current.rpe;
  ride.feel = current.feel;
  localStorage.setItem("icu_cached_rides", JSON.stringify(cachedRides));

  renderPostRideRpeBox(ride, "Saved locally • syncing to Intervals.icu...");

  const icuKey = (localStorage.getItem("icu_key") || "").trim();
  if (!icuKey) {
    renderPostRideRpeBox(ride, "Saved locally (add Intervals.icu key to sync)");
    return;
  }

  const payload = {};
  if (current.rpe != null) payload.icu_rpe = current.rpe;
  if (current.feel != null) payload.feel = current.feel;

  try {
    const res = await fetch(`https://intervals.icu/api/v1/activity/${encodeURIComponent(ride.id)}`, {
      method: "PUT",
      headers: {
        Authorization: "Basic " + btoa("API_KEY:" + icuKey),
        "Content-Type": "application/json"
      },
      body: JSON.stringify(payload)
    });
    if (!res.ok) throw new Error("HTTP " + res.status);
    renderPostRideRpeBox(ride, "Synced RPE & feel to Intervals.icu");
  } catch (err) {
    renderPostRideRpeBox(ride, `Saved locally (${err.message})`);
  }
}

function setPushStatus(msg, autoHideMs = 0) {
  const statusEl = document.getElementById("pushStatus");
  if (!statusEl) return;
  clearTimeout(statusEl._hideTimer);
  if (!msg) {
    statusEl.textContent = "";
    statusEl.style.display = "none";
    return;
  }
  statusEl.style.display = "";
  statusEl.textContent = msg;
  if (autoHideMs > 0) {
    statusEl._hideTimer = setTimeout(() => {
      statusEl.textContent = "";
      statusEl.style.display = "none";
    }, autoHideMs);
  }
}

function applyWorkoutPreset(focusText) {
  const goalEl = document.getElementById("workoutGoal");
  if (goalEl) goalEl.value = focusText;
  generateWorkout();
}

function renderWorkoutsPageExtras() {
  const ftp = getAthleteFtp();
  const ftpBadge = document.getElementById("workoutFtpBadge");
  if (ftpBadge) ftpBadge.textContent = `FTP ${ftp}W`;

  const readinessEl = document.getElementById("workoutReadinessBody");
  if (readinessEl) {
    const latest = cachedWellness[cachedWellness.length - 1] || {};
    const tsb = latest.tsb;
    const sleep = latestMetric(cachedWellness, "sleepSecs");
    const hrv = latestMetric(cachedWellness, "hrv");
    const shortSleep = sleep && sleep.val < 6 * 3600;
    let advice = "Sync telemetry to tailor intensity.";
    let badgeColor = "var(--accent)";

    if (tsb != null) {
      if (tsb < -20) {
        advice = `High fatigue (TSB ${tsb}). Keep today aerobic Z2 (${Math.round(ftp * 0.56)}–${Math.round(ftp * 0.74)}W) or an active recovery spin.`;
        badgeColor = "var(--red)";
      } else if (shortSleep) {
        advice = `Fresh form (+${tsb}), but short sleep (${formatSleep(sleep.val)}). Favor Sweet Spot (${Math.round(ftp * 0.88)}–${Math.round(ftp * 0.94)}W) or Z2 over max VO2 repeats.`;
        badgeColor = "var(--amber)";
      } else if (tsb > 5) {
        advice = `Form is Fresh (+${tsb}). Ideal window for 4-minute VO2 climbs (${Math.round(ftp * 1.06)}–${Math.round(ftp * 1.18)}W) or threshold repeats.`;
        badgeColor = "var(--green)";
      } else {
        advice = `Productive load (TSB ${tsb}). Sweet Spot (${Math.round(ftp * 0.88)}–${Math.round(ftp * 0.94)}W) or controlled tempo fits well.`;
        badgeColor = "var(--amber)";
      }
    }

    const z2 = `${Math.round(ftp * 0.56)}–${Math.round(ftp * 0.75)}W`;
    const ss = `${Math.round(ftp * 0.88)}–${Math.round(ftp * 0.94)}W`;
    const vo2 = `${Math.round(ftp * 1.06)}–${Math.round(ftp * 1.20)}W`;
    const metaBits = [
      sleep ? `Sleep ${formatSleep(sleep.val)}` : null,
      hrv ? `HRV ${Math.round(hrv.val)}ms` : null
    ].filter(Boolean).join(" • ");

    readinessEl.innerHTML = `
      <div style="color:${badgeColor}; font-weight:600; font-size:14px; margin-bottom:8px;">${escapeHtml(advice)}</div>
      <div style="display:grid; grid-template-columns:repeat(3,1fr); gap:8px; text-align:center;">
        <div style="background:#0f172a; border:1px solid var(--border); border-radius:9px; padding:8px;">
          <div class="kpi-label">Z2 Endurance</div>
          <div style="font-size:14px; font-weight:700; color:var(--accent); margin-top:3px;">${z2}</div>
        </div>
        <div style="background:#0f172a; border:1px solid var(--border); border-radius:9px; padding:8px;">
          <div class="kpi-label">Sweet Spot</div>
          <div style="font-size:14px; font-weight:700; color:var(--green); margin-top:3px;">${ss}</div>
        </div>
        <div style="background:#0f172a; border:1px solid var(--border); border-radius:9px; padding:8px;">
          <div class="kpi-label">4m VO2 Climb</div>
          <div style="font-size:14px; font-weight:700; color:var(--amber); margin-top:3px;">${vo2}</div>
        </div>
      </div>
      ${metaBits ? `<div class="sub" style="margin-top:8px;">Recovery snapshot: ${escapeHtml(metaBits)}</div>` : ""}
    `;
  }

  const upcomingHost = document.getElementById("upcomingWorkoutsList");
  const countBadge = document.getElementById("upcomingCountBadge");
  const events = (Array.isArray(cachedFutureEvents) ? cachedFutureEvents : [])
    .slice()
    .sort((a, b) => String(a.date || "").localeCompare(String(b.date || "")));

  if (countBadge) countBadge.textContent = `${events.length} planned`;
  if (upcomingHost) {
    if (!events.length) {
      upcomingHost.textContent = "No upcoming workouts scheduled on Intervals.icu.";
    } else {
      upcomingHost.innerHTML = events.slice(0, 8).map(ev => {
        const evId = ev.id != null ? String(ev.id) : "";
        return `<div class="ride-row" style="cursor:default; align-items:center; gap:8px;">
          <div>
            <div style="font-weight:600; color:var(--text);">${escapeHtml(ev.name || "Planned Workout")}</div>
            <div class="sub">${escapeHtml(formatUkLongDate(ev.date))} &bull; ${escapeHtml(ev.type || "Ride")}${ev.load != null ? ` &bull; Load ${escapeHtml(ev.load)}` : ""}</div>
          </div>
          <button class="secondary" style="padding:6px 10px; font-size:12px; color:var(--red); border-color:var(--border); flex-shrink:0;" onclick="deleteIcuEvent('${escapeHtml(evId)}', '${escapeHtml(ev.date)}', true, '${escapeHtml(ev.name || "")}')">Delete</button>
        </div>`;
      }).join("");
    }
  }
}

function renderRidesSummary() {
  const badge = document.getElementById("ridesSummaryBadge");
  const grid = document.getElementById("ridesSummaryGrid");
  if (!grid) return;

  const recent7Cutoff = formatLocalIsoDate(new Date(), -6);
  const recent7Rides = cachedRides.filter(r => r.date >= recent7Cutoff);

  const totalKm = recent7Rides.reduce((s, r) => s + (Number(r.km) || 0), 0);
  const totalMin = recent7Rides.reduce((s, r) => s + (Number(r.min) || 0), 0);
  const totalElev = recent7Rides.reduce((s, r) => s + (Number(r.elevM) || 0), 0);
  const totalLoad = recent7Rides.reduce((s, r) => s + (Number(r.load) || 0), 0);

  if (badge) badge.textContent = `${recent7Rides.length} ride${recent7Rides.length === 1 ? "" : "s"} • Load ${Math.round(totalLoad)}`;
  grid.innerHTML = `
    <div style="background:#0f172a; border:1px solid var(--border); border-radius:9px; padding:10px;">
      <div class="kpi-label">Distance</div>
      <div style="font-size:18px; font-weight:800; color:var(--accent); margin-top:3px;">${totalKm.toFixed(1)} km</div>
    </div>
    <div style="background:#0f172a; border:1px solid var(--border); border-radius:9px; padding:10px;">
      <div class="kpi-label">Time</div>
      <div style="font-size:18px; font-weight:800; color:var(--green); margin-top:3px;">${formatDurationShort(totalMin * 60)}</div>
    </div>
    <div style="background:#0f172a; border:1px solid var(--border); border-radius:9px; padding:10px;">
      <div class="kpi-label">Climbing</div>
      <div style="font-size:18px; font-weight:800; color:var(--amber); margin-top:3px;">${Math.round(totalElev)} m</div>
    </div>
  `;
}

const WEATHER_CODES = {
  0: "Clear sky", 1: "Mainly clear", 2: "Partly cloudy", 3: "Overcast",
  45: "Fog", 48: "Rime fog",
  51: "Light drizzle", 53: "Drizzle", 55: "Heavy drizzle",
  61: "Light rain", 63: "Rain", 65: "Heavy rain",
  71: "Light snow", 73: "Snow", 75: "Heavy snow",
  80: "Rain showers", 81: "Mod. showers", 82: "Heavy showers",
  95: "Thunderstorm", 96: "Storm + hail", 99: "Heavy hail storm"
};

function degToCompass(deg) {
  if (deg == null || isNaN(deg)) return "";
  const dirs = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
  return dirs[Math.round(deg / 45) % 8];
}

function getWeatherCoords() {
  return new Promise(resolve => {
    const fallback = { lat: 51.4545, lon: -2.5879, label: "Bristol" };
    if (!navigator.geolocation) return resolve(fallback);
    navigator.geolocation.getCurrentPosition(
      pos => resolve({
        lat: Number(pos.coords.latitude.toFixed(4)),
        lon: Number(pos.coords.longitude.toFixed(4)),
        label: "Local GPS"
      }),
      () => resolve(fallback),
      { timeout: 3500, maximumAge: 600000 }
    );
  });
}

async function fetchAndRenderWeather(forceRefresh = false) {
  const host = document.getElementById("weatherCard");
  if (!host) return;

  const cacheKey = "icu_cached_weather_v1";
  if (!forceRefresh) {
    try {
      const cached = JSON.parse(localStorage.getItem(cacheKey) || "null");
      if (cached && Date.now() - cached.ts < 30 * 60 * 1000) {
        renderWeatherHtml(host, cached.data, cached.label);
        return;
      }
    } catch (_) {}
  }

  host.innerHTML = `<div class="card"><div class="kpi-label">Ride Weather</div><div class="sub" style="margin-top:4px;">Loading forecast...</div></div>`;

  try {
    const loc = await getWeatherCoords();
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${loc.lat}&longitude=${loc.lon}&current=temperature_2m,apparent_temperature,precipitation,weather_code,wind_speed_10m,wind_direction_10m,wind_gusts_10m&hourly=temperature_2m,precipitation_probability,precipitation,wind_speed_10m&wind_speed_unit=mph&timezone=auto&forecast_days=2`;
    const res = await fetch(url);
    if (!res.ok) throw new Error("Weather HTTP " + res.status);
    const data = await res.json();
    localStorage.setItem(cacheKey, JSON.stringify({ ts: Date.now(), label: loc.label, data }));
    renderWeatherHtml(host, data, loc.label);
  } catch (err) {
    host.innerHTML = `<div class="card"><div class="kpi-label">Ride Weather</div><div class="sub" style="color:var(--red); margin-top:4px;">${escapeHtml(err.message)}</div></div>`;
  }
}

function renderWeatherHtml(host, data, locLabel) {
  const cur = data?.current || {};
  const hourly = data?.hourly || {};
  const temp = cur.temperature_2m != null ? `${Math.round(cur.temperature_2m)}°C` : "--";
  const feels = cur.apparent_temperature != null ? `${Math.round(cur.apparent_temperature)}°C` : "--";
  const wind = cur.wind_speed_10m != null ? `${Math.round(cur.wind_speed_10m)} mph ${degToCompass(cur.wind_direction_10m)}` : "--";
  const gusts = cur.wind_gusts_10m != null ? `${Math.round(cur.wind_gusts_10m)} mph` : "--";
  const cond = WEATHER_CODES[cur.weather_code] || "Conditions";

  const nowIso = String(cur.time || "").slice(0, 13);
  const times = Array.isArray(hourly.time) ? hourly.time : [];
  let startIdx = times.findIndex(t => t.startsWith(nowIso));
  if (startIdx < 0) startIdx = 0;

  const slots = [];
  for (let i = startIdx + 1; i <= startIdx + 6 && i < times.length; i += 2) {
    const hrLabel = times[i].slice(11, 16);
    const tVal = hourly.temperature_2m?.[i] != null ? `${Math.round(hourly.temperature_2m[i])}°` : "--";
    const pop = hourly.precipitation_probability?.[i] != null ? `${hourly.precipitation_probability[i]}%` : "0%";
    const wVal = hourly.wind_speed_10m?.[i] != null ? `${Math.round(hourly.wind_speed_10m[i])}mph` : "--";
    slots.push(`
      <div style="background:#0f172a; border:1px solid var(--border); border-radius:9px; padding:7px; text-align:center;">
        <div class="kpi-label">${escapeHtml(hrLabel)}</div>
        <div style="font-size:14px; font-weight:700; color:var(--text); margin-top:2px;">${tVal}</div>
        <div class="sub" style="font-size:11px;">${pop} rain &bull; ${wVal}</div>
      </div>
    `);
  }

  host.innerHTML = `
    <div class="card">
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
        <div class="kpi-label">Ride Weather (${escapeHtml(locLabel)})</div>
        <button class="secondary" style="padding:4px 9px; font-size:11px;" onclick="fetchAndRenderWeather(true)">Refresh</button>
      </div>
      <div style="display:flex; justify-content:space-between; align-items:baseline; gap:8px;">
        <div style="font-size:20px; font-weight:800; color:var(--accent);">${temp} <span style="font-size:13px; font-weight:600; color:var(--text);">(${escapeHtml(cond)})</span></div>
        <div class="sub">Feels ${feels}</div>
      </div>
      <div class="sub" style="margin-top:4px; color:var(--text);">
        Wind <strong style="color:var(--amber);">${wind}</strong> (gusts ${gusts})
      </div>
      ${slots.length ? `<div style="display:grid; grid-template-columns:repeat(3,1fr); gap:6px; margin-top:10px;">${slots.join("")}</div>` : ""}
    </div>
  `;
}

function renderOverviewSnapshots() {
  fetchAndRenderWeather(false);
  const host = document.getElementById("overviewSnapshotCards");
  if (!host) return;

  const latest = cachedWellness[cachedWellness.length - 1] || {};
  const todayStr = formatLocalIsoDate();
  const ftp = getAthleteFtp();
  const tsb = latest.tsb;
  const sleep = latestMetric(cachedWellness, "sleepSecs");
  const shortSleep = sleep && sleep.val < 6 * 3600;

  let readinessHeadline = "Sync telemetry to assess readiness";
  let readinessColor = "var(--accent)";
  let sessionHint = "Tap Workouts to generate an adaptive session.";
  if (tsb != null) {
    if (tsb < -20) {
      readinessHeadline = `High Fatigue (TSB ${tsb}) — Prioritize Recovery`;
      readinessColor = "var(--red)";
      sessionHint = `Keep today easy Z1–Z2 (${Math.round(ftp * 0.55)}–${Math.round(ftp * 0.72)}W) or rest.`;
    } else if (shortSleep) {
      readinessHeadline = `Fresh Form (+${tsb}) • Short Sleep (${formatSleep(sleep.val)})`;
      readinessColor = "var(--amber)";
      sessionHint = `Keep efforts controlled at Sweet Spot (${Math.round(ftp * 0.88)}–${Math.round(ftp * 0.94)}W) or Z2.`;
    } else if (tsb > 5) {
      readinessHeadline = `Fresh Form (+${tsb}) — Green Light for Intensity`;
      readinessColor = "var(--green)";
      sessionHint = `Prime window for 4m VO2 climbs (${Math.round(ftp * 1.06)}–${Math.round(ftp * 1.18)}W).`;
    } else {
      readinessHeadline = `Productive Load (TSB ${tsb}) — Steady Aerobic / Tempo`;
      readinessColor = "var(--amber)";
      sessionHint = `Good day for Sweet Spot (${Math.round(ftp * 0.88)}–${Math.round(ftp * 0.94)}W) or Z2 volume.`;
    }
  }

  const nextEv = (Array.isArray(cachedFutureEvents) ? cachedFutureEvents : [])
    .slice()
    .sort((a, b) => String(a.date || "").localeCompare(String(b.date || "")))[0] || null;

  const nextEvHtml = nextEv
    ? `<div style="margin-top:10px; padding-top:10px; border-top:1px solid var(--border); display:flex; justify-content:space-between; align-items:center; gap:8px;">
        <div>
          <div class="kpi-label">Next Session</div>
          <div style="font-size:14px; font-weight:700; color:var(--text); margin-top:2px;">${escapeHtml(nextEv.name)}</div>
          <div class="sub">${escapeHtml(formatUkLongDate(nextEv.date))}${nextEv.load != null ? ` &bull; Load ${escapeHtml(nextEv.load)}` : ""}</div>
        </div>
        <button class="secondary" style="padding:6px 11px; font-size:12px; flex-shrink:0;" onclick="goToPage(4)">Workouts &rarr;</button>
      </div>`
    : `<div style="margin-top:10px; padding-top:10px; border-top:1px solid var(--border); display:flex; justify-content:space-between; align-items:center; gap:8px;">
        <div class="sub">No upcoming workout scheduled on Intervals.icu.</div>
        <button class="secondary" style="padding:6px 11px; font-size:12px; flex-shrink:0;" onclick="goToPage(4)">Build &rarr;</button>
      </div>`;

  const lastRide = cachedRides[0] || null;
  const rideHtml = lastRide
    ? `<div class="card" onclick="goToPage(5)" style="cursor:pointer;">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:4px;">
          <div class="kpi-label">Latest Ride</div>
          <span class="sub" style="color:var(--accent); font-weight:600;">${escapeHtml(formatUkDate(lastRide.date))} &rarr;</span>
        </div>
        <div style="font-size:15px; font-weight:700; color:var(--text);">${escapeHtml(lastRide.name)}</div>
        <div class="sub" style="margin-top:4px; color:var(--text);">
          <strong style="color:var(--accent);">${escapeHtml(lastRide.km)} km</strong> &bull; ${escapeHtml(lastRide.min)} min &bull; ${escapeHtml(lastRide.elevM)}m${lastRide.np ? ` &bull; ${escapeHtml(lastRide.np)}W NP` : ""}${lastRide.load ? ` &bull; Load ${escapeHtml(lastRide.load)}` : ""}
        </div>
      </div>`
    : "";

  const recent7Cutoff = formatLocalIsoDate(new Date(), -6);
  const recent7Rides = cachedRides.filter(r => r.date >= recent7Cutoff);
  const totalKm = recent7Rides.reduce((s, r) => s + (Number(r.km) || 0), 0);
  const totalMin = recent7Rides.reduce((s, r) => s + (Number(r.min) || 0), 0);
  const totalElev = recent7Rides.reduce((s, r) => s + (Number(r.elevM) || 0), 0);
  const totalLoad = recent7Rides.reduce((s, r) => s + (Number(r.load) || 0), 0);

  const dayDotsHtml = Array.from({ length: 7 }, (_, i) => {
    const dStr = formatLocalIsoDate(new Date(), i - 6);
    const rode = recent7Rides.some(r => r.date === dStr);
    const dayLetter = new Date(dStr + "T12:00:00").toLocaleDateString("en-GB", { weekday: "narrow" });
    return `<div style="flex:1; text-align:center;">
      <div style="height:8px; border-radius:999px; background:${rode ? "var(--accent)" : "#0f172a"}; border:1px solid ${rode ? "var(--accent)" : "var(--border)"};"></div>
      <div class="sub" style="font-size:12px; margin-top:4px; color:${dStr === todayStr ? "var(--text)" : "var(--muted)"}; font-weight:${dStr === todayStr ? "700" : "400"};">${dayLetter}</div>
    </div>`;
  }).join("");

  const weekSummaryHtml = `
    <div class="card" onclick="goToPage(5)" style="cursor:pointer;">
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
        <div class="kpi-label">7-Day Volume &amp; Consistency</div>
        <span class="sub" style="color:var(--accent); font-weight:700;">${recent7Rides.length} ride${recent7Rides.length === 1 ? "" : "s"} &bull; Load ${Math.round(totalLoad)}</span>
      </div>
      <div style="display:grid; grid-template-columns:repeat(3,1fr); gap:8px; text-align:center; margin-bottom:10px;">
        <div style="background:#0f172a; border:1px solid var(--border); border-radius:9px; padding:8px;">
          <div class="kpi-label">Distance</div>
          <div style="font-size:15px; font-weight:700; color:var(--accent); margin-top:3px;">${totalKm.toFixed(1)} km</div>
        </div>
        <div style="background:#0f172a; border:1px solid var(--border); border-radius:9px; padding:8px;">
          <div class="kpi-label">Time</div>
          <div style="font-size:15px; font-weight:700; color:var(--green); margin-top:3px;">${formatDurationShort(totalMin * 60)}</div>
        </div>
        <div style="background:#0f172a; border:1px solid var(--border); border-radius:9px; padding:8px;">
          <div class="kpi-label">Climbing</div>
          <div style="font-size:15px; font-weight:700; color:var(--amber); margin-top:3px;">${Math.round(totalElev)} m</div>
        </div>
      </div>
      <div style="display:flex; gap:6px; align-items:center;">${dayDotsHtml}</div>
    </div>
  `;

  const recent7 = cachedWellness.slice(-7);
  const avgOf = field => {
    const vals = recent7.map(w => w[field]).filter(v => v != null && Number.isFinite(Number(v)));
    return vals.length ? vals.reduce((a, b) => a + Number(b), 0) / vals.length : null;
  };
  const avgSleep = avgOf("sleepSecs");
  const avgHrv = avgOf("hrv");
  const avgRhr = avgOf("restingHR");
  const wVals = cachedWellness.map(w => w.weight).filter(v => v != null);
  const wDelta = wVals.length >= 2 ? Number(wVals[wVals.length - 1]) - Number(wVals[0]) : null;

  const sleepTagEl = document.getElementById("sleepTag");
  if (sleepTagEl && avgSleep != null) {
    sleepTagEl.textContent = `${sleep && sleep.date !== todayStr ? formatUkShortDate(sleep.date) : "last night"} • avg ${formatSleep(avgSleep)}`;
  }
  const hrvTagEl = document.getElementById("hrvTag");
  if (hrvTagEl && avgHrv != null) {
    hrvTagEl.textContent = `ms • 7d avg ${Math.round(avgHrv)}`;
  }
  const rhrTagEl = document.getElementById("rhrTag");
  if (rhrTagEl && avgRhr != null) {
    rhrTagEl.textContent = `bpm • 7d avg ${Math.round(avgRhr)}`;
  }
  const weightTagEl = document.getElementById("weightTag");
  if (weightTagEl) {
    const latestW = latestMetric(cachedWellness, "weight");
    const datePart = latestW && latestW.date !== todayStr ? ` (${formatUkShortDate(latestW.date)})` : "";
    const deltaPart = wDelta != null ? ` • ${wDelta > 0 ? "+" : ""}${wDelta.toFixed(1)} kg (14d)` : "";
    weightTagEl.textContent = `kg${datePart}${deltaPart}`;
  }

  host.innerHTML = `
    <div class="card">
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
        <div class="kpi-label">Today</div>
        <button class="secondary" style="padding:5px 10px; font-size:12px;" onclick="goToPage(3)">AI Brief &rarr;</button>
      </div>
      <div style="font-size:15px; font-weight:700; color:${readinessColor};">${escapeHtml(readinessHeadline)}</div>
      <div class="sub" style="margin-top:4px; color:var(--text);">${escapeHtml(sessionHint)}</div>
      ${nextEvHtml}
    </div>

    ${rideHtml}
    ${weekSummaryHtml}
  `;
}

function getNutritionChecklistState() {
  const todayStr = formatLocalIsoDate();
  try {
    const saved = JSON.parse(localStorage.getItem("icu_nutrition_checks") || "{}");
    return saved.date === todayStr ? (saved.checks || {}) : {};
  } catch (_) {
    return {};
  }
}

function toggleNutritionCheck(idx) {
  const todayStr = formatLocalIsoDate();
  const key = `${nutritionDayMode}_${idx}`;
  const checks = getNutritionChecklistState();
  checks[key] = !checks[key];
  localStorage.setItem("icu_nutrition_checks", JSON.stringify({ date: todayStr, checks }));
  renderNutritionPlanCard();
}

function setNutritionDayMode(mode) {
  nutritionDayMode = mode === "hard" ? "hard" : "baseline";
  renderNutritionPlanCard();
}

function toggleNutritionPlanCollapse() {
  showNutritionPlan = !showNutritionPlan;
  renderNutritionPlanCard();
}

function renderNutritionPlanCard() {
  const host = document.getElementById("nutritionPlanCard");
  if (!host) return;

  const latestW = latestMetric(cachedWellness, "weight");
  const currentKg = latestW ? Number(latestW.val) : WEIGHT_PLAN.startKg;
  const modeCfg = PERIODIZED_NUTRITION.modes[nutritionDayMode];
  const checks = getNutritionChecklistState();

  const protMin = Math.round(currentKg * PERIODIZED_NUTRITION.proteinMinGPerKg);
  const protMax = Math.round(currentKg * PERIODIZED_NUTRITION.proteinMaxGPerKg);
  const carbMin = Math.round(currentKg * modeCfg.carbsGPerKg[0]);
  const carbMax = Math.round(currentKg * modeCfg.carbsGPerKg[1]);
  const fatG = Math.round(currentKg * modeCfg.fatGPerKg);

  host.innerHTML = `<div class="card">
    <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:${showNutritionPlan ? "10px" : "0"};">
      <div>
        <div class="kpi-label">Periodized Fueling Plan</div>
        <div style="font-size:15px; font-weight:700; color:var(--text); margin-top:3px;">
          ${currentKg.toFixed(1)} kg &bull; Protein ${protMin}–${protMax}g &bull; Carbs ${carbMin}–${carbMax}g
        </div>
      </div>
      <button class="secondary" onclick="toggleNutritionPlanCollapse()" style="padding:6px 11px; font-size:13px; flex-shrink:0;">
        ${showNutritionPlan ? "Hide" : "Show"}
      </button>
    </div>

    ${showNutritionPlan ? `
      <div class="tab-bar" style="margin-bottom:10px;">
        <button class="tab-btn ${nutritionDayMode === "baseline" ? "active" : ""}" onclick="setNutritionDayMode('baseline')">Baseline Day</button>
        <button class="tab-btn ${nutritionDayMode === "hard" ? "active" : ""}" onclick="setNutritionDayMode('hard')">Hard Ride / Climb</button>
      </div>

      <div style="background:#0f172a; border:1px solid var(--border); border-radius:9px; padding:10px; margin-bottom:10px;">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:4px;">
          <span style="font-size:13px; font-weight:700; color:${modeCfg.badgeColor};">${escapeHtml(modeCfg.label)}</span>
          <span class="sub">Fat ~${fatG}g/day</span>
        </div>
        <div class="sub" style="color:var(--text);">${escapeHtml(modeCfg.focus)}</div>
      </div>

      <div style="display:grid; gap:8px; margin-bottom:10px;">
        ${modeCfg.meals.map(m => `
          <div style="background:#0f172a; border:1px solid var(--border); border-radius:9px; padding:9px 11px;">
            <div style="font-size:12px; font-weight:700; color:var(--accent); text-transform:uppercase;">${escapeHtml(m.slot)}</div>
            <div style="font-size:14px; font-weight:700; color:var(--text); margin-top:2px;">${escapeHtml(m.title)}</div>
            <div class="sub" style="margin-top:3px;">${escapeHtml(m.detail)}</div>
          </div>
        `).join("")}
      </div>

      <div style="display:grid; gap:6px;">
        ${modeCfg.checklist.map((item, idx) => {
          const isChecked = !!checks[`${nutritionDayMode}_${idx}`];
          return `<label style="display:flex; align-items:flex-start; gap:8px; margin:0; cursor:pointer; font-size:13px; color:var(--text); background:#0f172a; border:1px solid ${isChecked ? "var(--green)" : "var(--border)"}; border-radius:8px; padding:8px 10px;">
            <input type="checkbox" ${isChecked ? "checked" : ""} onchange="toggleNutritionCheck(${idx})" style="width:auto; margin:2px 0 0 0;" />
            <span style="${isChecked ? "text-decoration:line-through; opacity:0.65;" : ""}">${escapeHtml(item)}</span>
          </label>`;
        }).join("")}
      </div>
    ` : ""}
  </div>`;
}

function getAthleteFtp() {
  const saved = Number(localStorage.getItem("icu_ftp"));
  if (saved > 50) return saved;
  const p20Obj = Array.isArray(cachedPdc) ? cachedPdc.find(d => d.sec === 1200) : null;
  const p20W = p20Obj?.w42 || p20Obj?.wAll;
  if (p20W && p20W > 50) return Math.round(p20W * 0.95);
  return 280;
}

function getFtpProvenance() {
  const saved = Number(localStorage.getItem("icu_ftp"));
  if (saved > 50) return "manual_localStorage_icu_ftp";
  const p20Obj = Array.isArray(cachedPdc) ? cachedPdc.find(d => d.sec === 1200) : null;
  if ((p20Obj?.w42 || p20Obj?.wAll) > 50) return "power_curve_pdc_95pct_20m";
  return "app_default_fallback_280";
}

function formatDurationShort(secs) {
  const s = Math.max(0, Math.round(secs || 0));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  if (m >= 60) {
    const h = Math.floor(m / 60);
    const rm = m % 60;
    return `${h}h${String(rm).padStart(2, "0")}`;
  }
  return m > 0 ? `${m}m${rem > 0 ? rem + "s" : ""}` : `${rem}s`;
}

function computePowerZoneDistribution(streamsArr, ftp) {
  const byType = {};
  (streamsArr || []).forEach(s => {
    if (s.type && Array.isArray(s.data)) byType[s.type] = s.data;
  });
  const watts = byType.watts || byType.fixed_watts || [];
  if (!watts.length) return null;

  const time = byType.time || [];
  const buckets = POWER_ZONES.map(z => ({ ...z, secs: 0 }));
  let totalSecs = 0;

  for (let i = 0; i < watts.length; i++) {
    const w = Number(watts[i]);
    if (!Number.isFinite(w) || w < 0) continue;

    let dt = 1;
    if (time.length > i && i > 0 && time[i] > time[i - 1]) {
      dt = Math.min(10, time[i] - time[i - 1]);
    } else if (time.length > i + 1 && time[i + 1] > time[i]) {
      dt = Math.min(10, time[i + 1] - time[i]);
    }

    const pct = w / ftp;
    let zIdx = buckets.length - 1;
    for (let j = 0; j < buckets.length - 1; j++) {
      if (pct >= buckets[j].minPct && pct < buckets[j].maxPct) {
        zIdx = j;
        break;
      }
    }
    buckets[zIdx].secs += dt;
    totalSecs += dt;
  }

  if (!totalSecs) return null;

  return {
    ftp,
    totalSecs,
    zones: buckets.map(b => ({
      ...b,
      pctTime: Number(((b.secs / totalSecs) * 100).toFixed(1)),
      minW: Math.round(b.minPct * ftp),
      maxW: Number.isFinite(b.maxPct) ? Math.round(b.maxPct * ftp) : null
    }))
  };
}

function drawPowerZonesChart(zoneData) {
  const wrap = document.getElementById("postRideZoneWrap");
  const canvas = document.getElementById("postRideZoneCanvas");
  if (!wrap || !canvas || !zoneData?.zones?.length) {
    if (wrap) wrap.style.display = "none";
    return;
  }
  wrap.style.display = "block";

  const dpr = window.devicePixelRatio || 1;
  const rect = canvas.getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  canvas.width = rect.width * dpr;
  canvas.height = rect.height * dpr;

  const ctx = canvas.getContext("2d");
  ctx.scale(dpr, dpr);
  const W = rect.width;
  const H = rect.height;
  ctx.clearRect(0, 0, W, H);

  const zones = zoneData.zones;
  const maxPct = Math.max(25, ...zones.map(z => z.pctTime));
  const pad = { top: 10, right: 64, bottom: 10, left: 36 };
  const plotW = W - pad.left - pad.right;
  const plotH = H - pad.top - pad.bottom;
  const rowH = plotH / zones.length;
  const barH = Math.max(9, rowH - 4);

  ctx.font = "12px -apple-system,sans-serif";
  ctx.textBaseline = "middle";

  zones.forEach((z, idx) => {
    const yCenter = pad.top + idx * rowH + rowH / 2;
    const barY = yCenter - barH / 2;
    const barW = Math.max(2, (z.pctTime / maxPct) * plotW);

    ctx.fillStyle = "#94a3b8";
    ctx.textAlign = "right";
    ctx.fillText(z.key, pad.left - 7, yCenter);

    ctx.fillStyle = "rgba(30,41,59,0.65)";
    ctx.fillRect(pad.left, barY, plotW, barH);

    ctx.fillStyle = z.color;
    ctx.fillRect(pad.left, barY, barW, barH);

    ctx.fillStyle = "#e2e8f0";
    ctx.textAlign = "left";
    ctx.fillText(`${z.pctTime}% (${formatDurationShort(z.secs)})`, pad.left + plotW + 7, yCenter);
  });
}

async function renderLastRidePowerZones(ride, forceRefresh = false) {
  const sumEl = document.getElementById("postRideZoneSummary");
  const wrap = document.getElementById("postRideZoneWrap");
  if (!ride?.id) {
    if (sumEl) sumEl.textContent = "";
    if (wrap) wrap.style.display = "none";
    return;
  }

  const ftp = getAthleteFtp();
  const cacheKey = `icu_pzones_${ride.id}_${ftp}`;
  if (!forceRefresh) {
    const cachedJson = localStorage.getItem(cacheKey);
    if (cachedJson) {
      try {
        const parsed = JSON.parse(cachedJson);
        drawPowerZonesChart(parsed);
        if (sumEl) {
          const topZones = parsed.zones
            .filter(z => z.secs >= 15)
            .map(z => `${escapeHtml(z.key)} ${z.pctTime}%`)
            .join(" • ");
          sumEl.innerHTML = `<strong>Power Zones (FTP ${ftp}W):</strong> ${topZones || "Minimal time in zones"}`;
        }
        return;
      } catch (_) {}
    }
  }

  const icuKey = (localStorage.getItem("icu_key") || "").trim();
  if (!icuKey) return;

  try {
    const res = await fetch(
      `https://intervals.icu/api/v1/activity/${ride.id}/streams.json?types=time,watts`,
      { headers: { Authorization: "Basic " + btoa("API_KEY:" + icuKey) } }
    );
    if (!res.ok) throw new Error("Streams HTTP " + res.status);
    const zoneData = computePowerZoneDistribution(await res.json(), ftp);
    if (!zoneData) {
      if (sumEl) sumEl.textContent = "No power stream available for this ride.";
      if (wrap) wrap.style.display = "none";
      return;
    }

    localStorage.setItem(cacheKey, JSON.stringify(zoneData));
    drawPowerZonesChart(zoneData);
    if (sumEl) {
      const topZones = zoneData.zones
        .filter(z => z.secs >= 15)
        .map(z => `${escapeHtml(z.key)} ${z.pctTime}%`)
        .join(" • ");
      sumEl.innerHTML = `<strong>Power Zones (FTP ${ftp}W):</strong> ${topZones || "Minimal time in zones"}`;
    }
  } catch (_) {
    if (sumEl) sumEl.textContent = "";
    if (wrap) wrap.style.display = "none";
  }
}

function getCompletedPlanDays() {
  try {
    return JSON.parse(localStorage.getItem("icu_mallorca_plan_done") || "{}");
  } catch (_) {
    return {};
  }
}

function getHiddenPlanDays() {
  try {
    return JSON.parse(localStorage.getItem("icu_mallorca_plan_hidden") || "{}");
  } catch (_) {
    return {};
  }
}

function togglePlanDayHidden(dayId) {
  const hidden = getHiddenPlanDays();
  hidden[dayId] = !hidden[dayId];
  localStorage.setItem("icu_mallorca_plan_hidden", JSON.stringify(hidden));
  renderMallorcaPlanCard();
}

function unhideAllPlanDays() {
  localStorage.setItem("icu_mallorca_plan_hidden", "{}");
  renderMallorcaPlanCard();
}

function getSavedRouteUrls(platform) {
  try {
    return JSON.parse(localStorage.getItem(`icu_mallorca_${platform}_urls`) || "{}");
  } catch (_) {
    return {};
  }
}

function saveDayRouteUrls(dayId) {
  const komootUrls = getSavedRouteUrls("komoot");
  const stravaUrls = getSavedRouteUrls("strava");

  const nextKomoot = window.prompt(
    "Paste saved Komoot URL for this day (leave blank to clear):",
    komootUrls[dayId] || ""
  );
  if (nextKomoot !== null) {
    if (nextKomoot.trim()) komootUrls[dayId] = nextKomoot.trim();
    else delete komootUrls[dayId];
    localStorage.setItem("icu_mallorca_komoot_urls", JSON.stringify(komootUrls));
  }

  const nextStrava = window.prompt(
    "Paste saved Strava Route URL for this day (leave blank to clear):",
    stravaUrls[dayId] || ""
  );
  if (nextStrava !== null) {
    if (nextStrava.trim()) stravaUrls[dayId] = nextStrava.trim();
    else delete stravaUrls[dayId];
    localStorage.setItem("icu_mallorca_strava_urls", JSON.stringify(stravaUrls));
  }

  renderMallorcaPlanCard();
}

function openRoutePlatformForDay(dayId, platform) {
  const day = MALLORCA_5DAY_PLAN.find(d => d.id === dayId);
  if (!day) return;
  const savedUrls = getSavedRouteUrls(platform);
  if (savedUrls[dayId]) {
    window.open(savedUrls[dayId], "_blank", "noopener");
    return;
  }
  if (navigator.clipboard?.writeText) {
    navigator.clipboard.writeText(day.waypoints).catch(() => {});
  }
  const label = platform === "strava" ? "Strava Route Builder" : "Komoot Route Planner";
  const targetUrl = platform === "strava"
    ? "https://www.strava.com/routes/new"
    : "https://www.komoot.com/plan?sport=racebike";

  const toastEl = document.getElementById("mallorcaPlanToast");
  if (toastEl) {
    toastEl.textContent = `Copied "${day.waypoints}" — drop waypoints or upload the GPX in ${label}.`;
  }
  window.open(targetUrl, "_blank", "noopener");
}

function formatOsrmManeuver(step) {
  const m = step?.maneuver || {};
  const road = step?.name ? ` onto ${step.name}` : "";
  const type = m.type || "";
  const mod = m.modifier ? ` ${m.modifier}` : "";

  if (type === "arrive") return `Arrive${road || " at destination"}`;
  if (type === "depart") return `Depart${road}`;
  if (type === "roundabout" || type === "rotary") {
    const exit = m.exit ? ` exit ${m.exit}` : "";
    return `Roundabout${exit}${road}`;
  }
  if (type === "fork") return `Keep${mod}${road}`;
  if (type === "merge") return `Merge${mod}${road}`;
  if (type === "ramp") return `Take ramp${mod}${road}`;
  if (type === "end of road") return `At end of road, turn${mod}${road}`;
  if (type === "turn" || type === "new name") {
    const verb = type === "new name" ? "Continue" : "Turn";
    return `${verb}${mod}${road}`.trim();
  }
  return `${type || "Continue"}${mod}${road}`.trim();
}

async function fetchRoadRouteData(pts) {
  if (!Array.isArray(pts) || pts.length < 2) {
    return { coords: pts || [], cues: [], usedRoadRouting: false };
  }
  const coordStr = pts.map(p => `${p.lon},${p.lat}`).join(";");
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);

  try {
    const res = await fetch(
      `https://router.project-osrm.org/route/v1/driving/${coordStr}?overview=full&geometries=geojson&steps=true`,
      { signal: controller.signal }
    );
    clearTimeout(timer);
    if (!res.ok) throw new Error("OSRM HTTP " + res.status);
    const data = await res.json();
    const route = data?.routes?.[0];
    const rawCoords = route?.geometry?.coordinates;
    if (!Array.isArray(rawCoords) || rawCoords.length < 2) {
      throw new Error("Empty OSRM geometry");
    }

    const coords = rawCoords.map(([lon, lat], idx) => {
      const approxIdx = Math.min(
        pts.length - 1,
        Math.floor((idx / Math.max(1, rawCoords.length - 1)) * pts.length)
      );
      return {
        lat: Number(lat.toFixed(6)),
        lon: Number(lon.toFixed(6)),
        ele: pts[approxIdx]?.ele ?? 10
      };
    });

    const cues = [];
    (route.legs || []).forEach(leg => {
      (leg.steps || []).forEach(step => {
        const loc = step?.maneuver?.location;
        if (Array.isArray(loc) && loc.length >= 2) {
          cues.push({
            lon: Number(loc[0].toFixed(6)),
            lat: Number(loc[1].toFixed(6)),
            name: formatOsrmManeuver(step),
            distM: Math.round(step.distance || 0)
          });
        }
      });
    });

    return { coords, cues, usedRoadRouting: coords.length > pts.length };
  } catch (_) {
    clearTimeout(timer);
    return { coords: pts, cues: [], usedRoadRouting: false };
  }
}

async function applyRealElevations(coords) {
  if (!Array.isArray(coords) || coords.length < 2) return { coords, realElev: false };

  const maxSamples = 120;
  const step = Math.max(1, Math.floor((coords.length - 1) / (maxSamples - 1)));
  const sampleIndices = [];
  for (let i = 0; i < coords.length; i += step) sampleIndices.push(i);
  if (sampleIndices[sampleIndices.length - 1] !== coords.length - 1) {
    sampleIndices.push(coords.length - 1);
  }

  const locations = sampleIndices.map(i => ({
    latitude: coords[i].lat,
    longitude: coords[i].lon
  }));

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);

  try {
    const res = await fetch("https://api.open-elevation.com/api/v1/lookup", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ locations }),
      signal: controller.signal
    });
    clearTimeout(timer);
    if (!res.ok) throw new Error("Elevation HTTP " + res.status);
    const data = await res.json();
    const results = data?.results;
    if (!Array.isArray(results) || results.length !== sampleIndices.length) {
      throw new Error("Elevation mismatch");
    }

    const sampledEle = results.map((r, idx) =>
      typeof r?.elevation === "number" ? r.elevation : coords[sampleIndices[idx]].ele
    );

    const updated = coords.map((pt, i) => {
      let sIdx = 0;
      for (let k = 0; k < sampleIndices.length - 1; k++) {
        if (i >= sampleIndices[k] && i <= sampleIndices[k + 1]) {
          sIdx = k;
          break;
        }
        if (k === sampleIndices.length - 2) sIdx = k;
      }
      const i0 = sampleIndices[sIdx];
      const i1 = sampleIndices[sIdx + 1];
      const e0 = sampledEle[sIdx];
      const e1 = sampledEle[sIdx + 1];
      const frac = i1 > i0 ? (i - i0) / (i1 - i0) : 0;
      const interpEle = e0 + (e1 - e0) * frac;
      return { ...pt, ele: Number(interpEle.toFixed(1)) };
    });

    return { coords: updated, realElev: true };
  } catch (_) {
    clearTimeout(timer);
    return { coords, realElev: false };
  }
}

async function downloadPlanDayGpx(dayId) {
  const day = MALLORCA_5DAY_PLAN.find(d => d.id === dayId);
  if (!day || !day.pts?.length) return;

  const toastEl = document.getElementById("mallorcaPlanToast");
  if (toastEl) {
    toastEl.textContent = `Snapping ${day.dayLabel} route, cues & elevation...`;
  }

  const routeData = await fetchRoadRouteData(day.pts);
  const elevResult = await applyRealElevations(routeData.coords);
  const snappedPts = elevResult.coords;

  const esc = s => String(s || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

  const trackName = `Mallorca ${day.dayLabel} - ${day.title}`;
  const wptXml = day.pts.map(p =>
    `  <wpt lat="${p.lat}" lon="${p.lon}"><ele>${p.ele}</ele><name>${esc(p.name)}</name></wpt>`
  ).join("\n");

  const rteXml = routeData.cues.length
    ? `  <rte>\n    <name>${esc(trackName + " Cues")}</name>\n${
        routeData.cues.map(c =>
          `    <rtept lat="${c.lat}" lon="${c.lon}"><name>${esc(c.name)}</name><type>Generic</type></rtept>`
        ).join("\n")
      }\n  </rte>`
    : "";

  const trkXml = snappedPts.map(p =>
    `      <trkpt lat="${p.lat}" lon="${p.lon}"><ele>${p.ele}</ele></trkpt>`
  ).join("\n");

  const gpx = `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="ICU + Gemini Coach" xmlns="http://www.topografix.com/GPX/1/1">
  <metadata><name>${esc(trackName)}</name><desc>${esc(day.route)}</desc></metadata>
${wptXml}
${rteXml ? rteXml + "\n" : ""}  <trk>
    <name>${esc(trackName)}</name>
    <type>cycling</type>
    <trkseg>
${trkXml}
    </trkseg>
  </trk>
</gpx>`;

  const blob = new Blob([gpx], { type: "application/gpx+xml" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `mallorca-${day.id}-${day.title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.gpx`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);

  if (toastEl) {
    const modeParts = [];
    modeParts.push(routeData.usedRoadRouting ? `${snappedPts.length} road pts` : `${snappedPts.length} raw pts`);
    modeParts.push(routeData.cues.length ? `${routeData.cues.length} turn cues` : "no turn cues");
    modeParts.push(elevResult.realElev ? "DEM elevation" : "est. elevation");
    toastEl.textContent = `Downloaded ${a.download} (${modeParts.join(" • ")}).`;
  }
}

function togglePlanDayComplete(dayId) {
  const done = getCompletedPlanDays();
  done[dayId] = !done[dayId];
  localStorage.setItem("icu_mallorca_plan_done", JSON.stringify(done));
  renderMallorcaPlanCard();
}

function toggleMallorcaPlanCollapse() {
  showMallorcaPlan = !showMallorcaPlan;
  renderMallorcaPlanCard();
}

function simulatePlanDayClimb(km, elevM) {
  try {
    if (typeof customClimbKm !== "undefined") customClimbKm = Number(km);
    if (typeof customClimbElevM !== "undefined") customClimbElevM = Number(elevM);
  } catch (_) {}
  if (typeof setSimPreset === "function") {
    setSimPreset("custom");
  } else if (typeof renderClimbSimulator === "function") {
    renderClimbSimulator();
  }
  if (typeof goToPage === "function") goToPage(2);
  document.getElementById("climbSimCard")?.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

function renderMallorcaPlanCard() {
  const host = document.getElementById("mallorcaPlanCard");
  if (!host) return;
  const doneMap = getCompletedPlanDays();
  const hiddenMap = getHiddenPlanDays();
  const komootUrls = getSavedRouteUrls("komoot");
  const stravaUrls = getSavedRouteUrls("strava");

  const visibleDays = MALLORCA_5DAY_PLAN.filter(d => !hiddenMap[d.id]);
  const hiddenCount = MALLORCA_5DAY_PLAN.length - visibleDays.length;
  const completedCount = MALLORCA_5DAY_PLAN.filter(d => !!doneMap[d.id]).length;
  const totalKm = visibleDays.reduce((s, d) => s + d.km, 0);
  const totalElev = visibleDays.reduce((s, d) => s + d.elevM, 0);

  host.innerHTML = `<div class="card">
    <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:${showMallorcaPlan ? "10px" : "0"};">
      <div>
        <div class="kpi-label">Mallorca 5-Day Sub-80 km Plan</div>
        <div style="font-size:15px; font-weight:700; color:var(--text); margin-top:3px;">
          Port d'Alcúdia Loop &bull; ${completedCount}/${MALLORCA_5DAY_PLAN.length} done &bull; ${Math.round(totalKm)} km &bull; ${totalElev.toLocaleString()}m
        </div>
      </div>
      <div style="display:flex; gap:6px; flex-shrink:0; flex-wrap:wrap; justify-content:flex-end;">
        ${hiddenCount > 0 ? `<button class="secondary" onclick="unhideAllPlanDays()" style="padding:6px 10px; font-size:12px; color:var(--amber);">Show Hidden (${hiddenCount})</button>` : ""}
        <a href="https://www.strava.com/athlete/routes" target="_blank" rel="noopener" style="background:#0f172a; border:1px solid var(--border); color:#fc4c02; border-radius:8px; padding:6px 9px; font-size:12px; font-weight:700; text-decoration:none;">Strava &#8599;</a>
        <a href="https://www.komoot.com/guide/1541055/road-cycling-routes-around-alcudia" target="_blank" rel="noopener" style="background:#0f172a; border:1px solid var(--border); color:var(--accent); border-radius:8px; padding:6px 9px; font-size:12px; font-weight:700; text-decoration:none;">Komoot &#8599;</a>
        <button class="secondary" onclick="toggleMallorcaPlanCollapse()" style="padding:6px 10px; font-size:13px;">${showMallorcaPlan ? "Hide" : "Show"}</button>
      </div>
    </div>
    <div id="mallorcaPlanToast" class="sub" style="color:var(--green); margin-bottom:${showMallorcaPlan ? "8px" : "0"};"></div>
    ${showMallorcaPlan ? `<div style="display:grid; gap:8px;">
      ${visibleDays.length ? visibleDays.map(d => {
        const isDone = !!doneMap[d.id];
        const hasKomoot = !!komootUrls[d.id];
        const hasStrava = !!stravaUrls[d.id];
        return `<div style="background:#0f172a; border:1px solid ${isDone ? "var(--green)" : "var(--border)"}; border-radius:9px; padding:10px 12px;">
          <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:8px;">
            <label style="display:flex; align-items:flex-start; gap:8px; margin:0; cursor:pointer; color:var(--text); font-size:14px; font-weight:700;">
              <input type="checkbox" ${isDone ? "checked" : ""} onchange="togglePlanDayComplete('${escapeHtml(d.id)}')" style="width:auto; margin:3px 0 0 0;" />
              <span style="${isDone ? "text-decoration:line-through; opacity:0.65;" : ""}">${escapeHtml(d.dayLabel)}: ${escapeHtml(d.title)}</span>
            </label>
            <div style="display:flex; gap:5px; flex-shrink:0;">
              <button class="secondary" onclick="simulatePlanDayClimb(${d.km}, ${d.elevM})" style="padding:5px 9px; font-size:12px;">Sim</button>
              <button class="secondary" onclick="togglePlanDayHidden('${escapeHtml(d.id)}')" style="padding:5px 9px; font-size:12px; color:var(--muted);">Hide</button>
            </div>
          </div>
          <div class="sub" style="margin-top:4px; padding-left:24px;">${escapeHtml(d.route)}</div>
          <div class="sub" style="margin-top:3px; padding-left:24px; color:var(--accent); font-weight:600;">~${d.km.toFixed(0)} km &bull; ~${d.elevM}m &bull; ${escapeHtml(d.zone)}</div>
          <div class="sub" style="margin-top:3px; padding-left:24px;">${escapeHtml(d.notes)}</div>
          <div style="display:flex; gap:6px; flex-wrap:wrap; margin-top:8px; padding-left:24px;">
            <button class="secondary" onclick="downloadPlanDayGpx('${escapeHtml(d.id)}')" style="padding:5px 10px; font-size:12px; color:var(--green);">GPX &#11015;</button>
            <button class="secondary" onclick="openRoutePlatformForDay('${escapeHtml(d.id)}', 'strava')" style="padding:5px 10px; font-size:12px; color:#fc4c02;">${hasStrava ? "Strava Route" : "Strava"} &#8599;</button>
            <button class="secondary" onclick="openRoutePlatformForDay('${escapeHtml(d.id)}', 'komoot')" style="padding:5px 10px; font-size:12px; color:var(--accent);">${hasKomoot ? "Komoot Tour" : "Komoot"} &#8599;</button>
            <button class="secondary" onclick="saveDayRouteUrls('${escapeHtml(d.id)}')" style="padding:5px 10px; font-size:12px;">Save URLs</button>
          </div>
        </div>`;
      }).join("") : `<div class="sub" style="padding:6px 2px;">All day tiles hidden. Tap <strong>Show Hidden (${hiddenCount})</strong> above to restore them.</div>`}
    </div>` : ""}
  </div>`;
}

function parseIsoDateParts(dateStr) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(dateStr || "").trim());
  if (!m) return null;
  return { year: m[1], month: m[2], day: m[3] };
}

function formatUkDate(dateStr) {
  const parts = parseIsoDateParts(dateStr);
  if (parts) return `${parts.day}/${parts.month}/${parts.year}`;
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return String(dateStr || "");
  return d.toLocaleDateString("en-GB", { day: "2-digit", month: "2-digit", year: "numeric" });
}

function formatUkShortDate(dateStr) {
  const parts = parseIsoDateParts(dateStr);
  if (parts) return `${parts.day}/${parts.month}`;
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return String(dateStr || "");
  return d.toLocaleDateString("en-GB", { day: "2-digit", month: "2-digit" });
}

function formatUkLongDate(dateStr) {
  const parts = parseIsoDateParts(dateStr);
  const d = parts
    ? new Date(Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day)))
    : new Date(dateStr);
  if (isNaN(d.getTime())) return String(dateStr || "");
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

function getTargetWeightForDate(dateStr) {
  const startMs = new Date(WEIGHT_PLAN.startDate + "T00:00:00Z").getTime();
  const goalMs = new Date(WEIGHT_PLAN.goalDate + "T00:00:00Z").getTime();
  const curMs = new Date(dateStr + "T00:00:00Z").getTime();
  if (isNaN(curMs)) return WEIGHT_PLAN.startKg;
  const ratio = Math.max(0, Math.min(1, (curMs - startMs) / (goalMs - startMs)));
  return Number((WEIGHT_PLAN.startKg + (WEIGHT_PLAN.goalKg - WEIGHT_PLAN.startKg) * ratio).toFixed(2));
}

function getDefaultWorkoutDate() {
  const todayStr = formatLocalIsoDate(new Date(), 0);
  const tomorrowStr = formatLocalIsoDate(new Date(), 1);
  return cachedRides.some(r => r.date === todayStr) ? tomorrowStr : todayStr;
}

function getEffectiveAthleteId() {
  const saved = (localStorage.getItem("icu_athlete") || "").trim();
  return saved && saved !== "i304327" ? saved : "0";
}

function shiftIsoDate(dateStr, deltaDays) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateStr || "").trim());
  if (!m) return dateStr;
  const dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + deltaDays));
  const y = dt.getUTCFullYear();
  const mo = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const d = String(dt.getUTCDate()).padStart(2, "0");
  return `${y}-${mo}-${d}`;
}

function renderConflictActions(matches, dateStr) {
  const host = document.getElementById("conflictActions");
  if (!host) return;

  if (!matches.length) {
    host.innerHTML = "";
    host.style.display = "none";
    return;
  }

  host.style.display = "flex";
  host.style.flexWrap = "wrap";
  host.style.gap = "6px";
  host.style.marginTop = "8px";

  const deleteBtns = matches.map(ev => {
    const evId = ev.id != null ? String(ev.id) : "";
    const evName = ev.name || "Workout";
    const label = `Delete "${escapeHtml(evName)}"${ev.load != null ? ` (Load ${ev.load})` : ""}`;
    return `<button class="secondary" onclick="deleteIcuEvent('${escapeHtml(evId)}', '${escapeHtml(dateStr)}', true, '${escapeHtml(evName)}')" style="padding:6px 10px; font-size:12px; color:var(--red); border-color:var(--red);">${label}</button>`;
  }).join("");

  const clearAllBtn = `<button class="secondary" onclick="clearAllWorkoutsOnDate('${escapeHtml(dateStr)}')" style="padding:6px 10px; font-size:12px; color:var(--red); border-color:var(--red);">Clear All on Date (${matches.length})</button>`;
  const replaceBtn = `<button class="secondary" onclick="replaceWorkoutOnDate('${escapeHtml(dateStr)}')" style="padding:6px 10px; font-size:12px; color:var(--amber); border-color:var(--amber);">Delete Existing &amp; Push Current</button>`;

  host.innerHTML = deleteBtns + clearAllBtn + replaceBtn;
}

function checkWorkoutDateConflict(dateStr) {
  const cleanDate = String(dateStr || "").trim().slice(0, 10);
  const noticeEl = document.getElementById("conflictNotice");

  if (!/^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) {
    if (noticeEl) noticeEl.textContent = "";
    renderConflictActions([], cleanDate);
    return [];
  }

  const matches = (Array.isArray(cachedFutureEvents) ? cachedFutureEvents : [])
    .filter(ev => ev && String(ev.date || "").slice(0, 10) === cleanDate);

  if (noticeEl) {
    if (matches.length > 0) {
      const summary = matches
        .map(ev => `${ev.name || "Planned Workout"}${ev.load != null ? ` (Load ${ev.load})` : ""}`)
        .join(", ");
      noticeEl.textContent = `Schedule check for ${formatUkLongDate(cleanDate)}: workout already scheduled — ${summary}.`;
    } else {
      noticeEl.textContent = "";
    }
  }

  renderConflictActions(matches, cleanDate);
  return matches;
}

async function fetchLiveEventsOnDate(athleteId, icuKey, dateStr) {
  const id = athleteId || getEffectiveAthleteId();
  const headers = { Authorization: "Basic " + btoa("API_KEY:" + icuKey) };
  const oldest = shiftIsoDate(dateStr, -1);
  const newest = shiftIsoDate(dateStr, 1);
  const res = await fetch(
    `https://intervals.icu/api/v1/athlete/${encodeURIComponent(id)}/events?oldest=${encodeURIComponent(oldest)}&newest=${encodeURIComponent(newest)}`,
    { headers }
  );
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`Lookup HTTP ${res.status}${body ? ": " + body.slice(0, 120) : ""}`);
  }
  const raw = await res.json();
  return (Array.isArray(raw) ? raw : [])
    .filter(e => {
      const localDay = String(e.start_date_local || "").slice(0, 10);
      const utcDay = String(e.start_date || "").slice(0, 10);
      const onDate = localDay === dateStr || (!localDay && utcDay === dateStr);
      return onDate && (!e.category || e.category === "WORKOUT");
    })
    .map(e => ({
      id: e.id,
      date: dateStr,
      name: e.name || "Planned Workout",
      type: e.type || "Ride",
      load: e.icu_training_load != null ? Number(e.icu_training_load) : null
    }));
}

async function resolveEventIdOnDate(athleteId, icuKey, dateStr, eventName = "") {
  const matches = await fetchLiveEventsOnDate(athleteId, icuKey, dateStr);
  if (!matches.length) return null;
  if (eventName) {
    const exact = matches.find(e => e.name.trim() === eventName.trim() && e.id != null);
    if (exact) return exact.id;
  }
  return matches.find(e => e.id != null)?.id ?? null;
}

async function deleteIcuEvent(eventId, dateStr, _skipConfirm = true, eventName = "") {
  const athleteId = getEffectiveAthleteId();
  const icuKey = (localStorage.getItem("icu_key") || "").trim();
  if (!icuKey) {
    showError("Tap Keys to enter your Intervals.icu API key.");
    return false;
  }

  let targetId = eventId && eventId !== "null" && eventId !== "undefined" ? String(eventId) : null;
  const targetDate = String(dateStr || document.getElementById("workoutDate")?.value || "").trim().slice(0, 10);

  if (!targetId && targetDate) {
    try {
      targetId = await resolveEventIdOnDate(athleteId, icuKey, targetDate, eventName);
    } catch (err) {
      showError("Lookup failed: " + err.message);
      setPushStatus("Lookup failed: " + err.message, 0);
      return false;
    }
  }

  if (!targetId) {
    showError("Could not find a matching Intervals.icu event ID for that date.");
    setPushStatus("No event ID found on Intervals.icu for " + formatUkDate(targetDate), 0);
    return false;
  }

  setPushStatus(`Deleting event #${targetId}...`, 0);

  try {
    const res = await fetch(
      `https://intervals.icu/api/v1/athlete/${encodeURIComponent(athleteId)}/events/${encodeURIComponent(targetId)}`,
      {
        method: "DELETE",
        headers: { Authorization: "Basic " + btoa("API_KEY:" + icuKey) }
      }
    );
    if (!res.ok) {
      const errText = await res.text().catch(() => "");
      throw new Error(`Delete HTTP ${res.status}${errText ? ": " + errText.slice(0, 120) : ""}`);
    }

    const liveRemaining = targetDate
      ? await fetchLiveEventsOnDate(athleteId, icuKey, targetDate).catch(() => null)
      : null;

    if (Array.isArray(liveRemaining)) {
      cachedFutureEvents = [
        ...(Array.isArray(cachedFutureEvents) ? cachedFutureEvents : []).filter(
          ev => ev && String(ev.date || "").slice(0, 10) !== targetDate
        ),
        ...liveRemaining
      ];
    } else {
      cachedFutureEvents = (Array.isArray(cachedFutureEvents) ? cachedFutureEvents : [])
        .filter(ev => !(ev && ev.id != null && String(ev.id) === String(targetId)));
    }
    localStorage.setItem("icu_cached_future_events", JSON.stringify(cachedFutureEvents));

    showError("");
    renderWorkoutsPageExtras();
    renderOverviewSnapshots();
    const remaining = checkWorkoutDateConflict(targetDate);
    setPushStatus(
      remaining.length
        ? `Deleted event #${targetId}; ${remaining.length} left on ${formatUkDate(targetDate)}.`
        : `Deleted from Intervals.icu (${formatUkDate(targetDate)}).`,
      5000
    );
    return true;
  } catch (err) {
    showError("Delete failed: " + err.message);
    setPushStatus("Delete failed: " + err.message, 0);
    return false;
  }
}

async function clearAllWorkoutsOnDate(dateStr) {
  const athleteId = getEffectiveAthleteId();
  const icuKey = (localStorage.getItem("icu_key") || "").trim();
  const cleanDate = String(dateStr || document.getElementById("workoutDate")?.value || "").trim().slice(0, 10);

  if (!icuKey) {
    showError("Tap Keys to enter your Intervals.icu API key.");
    return;
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) {
    showError("Select a valid workout date first.");
    return;
  }

  let liveMatches = [];
  try {
    liveMatches = await fetchLiveEventsOnDate(athleteId, icuKey, cleanDate);
  } catch (err) {
    showError("Failed to fetch live Intervals.icu events: " + err.message);
    setPushStatus("Lookup failed: " + err.message, 0);
    return;
  }

  if (!liveMatches.length) {
    cachedFutureEvents = (Array.isArray(cachedFutureEvents) ? cachedFutureEvents : [])
      .filter(ev => ev && String(ev.date || "").slice(0, 10) !== cleanDate);
    localStorage.setItem("icu_cached_future_events", JSON.stringify(cachedFutureEvents));
    renderWorkoutsPageExtras();
    renderOverviewSnapshots();
    checkWorkoutDateConflict(cleanDate);
    setPushStatus(`No workouts found on ${formatUkDate(cleanDate)}.`, 5000);
    return;
  }

  setPushStatus(`Deleting ${liveMatches.length} workout(s) on ${formatUkDate(cleanDate)}...`, 0);

  let deletedCount = 0;
  for (const ev of liveMatches) {
    const ok = await deleteIcuEvent(ev.id, cleanDate, true, ev.name || "");
    if (!ok) {
      setPushStatus(`Stopped after ${deletedCount}/${liveMatches.length} deleted on ${formatUkDate(cleanDate)}.`, 0);
      return;
    }
    deletedCount++;
  }

  showError("");
  checkWorkoutDateConflict(cleanDate);
  setPushStatus(`Cleared all ${deletedCount} workout(s) on ${formatUkDate(cleanDate)}.`, 5000);
}

async function replaceWorkoutOnDate(dateStr) {
  const athleteId = getEffectiveAthleteId();
  const icuKey = (localStorage.getItem("icu_key") || "").trim();
  const cleanDate = String(dateStr || document.getElementById("workoutDate")?.value || "").trim().slice(0, 10);
  const name = (document.getElementById("workoutName")?.value || "").trim();
  const description = (document.getElementById("workoutSteps")?.value || "").trim();

  if (!icuKey || !name || !description) {
    showError("Ensure API key, workout title, and steps are filled in before replacing.");
    return;
  }

  let liveMatches = [];
  try {
    liveMatches = await fetchLiveEventsOnDate(athleteId, icuKey, cleanDate);
  } catch (err) {
    showError("Failed to check live Intervals.icu events: " + err.message);
    setPushStatus("Lookup failed: " + err.message, 0);
    return;
  }

  for (const ev of liveMatches) {
    const ok = await deleteIcuEvent(ev.id, cleanDate, true, ev.name || "");
    if (!ok) return;
  }

  await pushWorkoutToIcu();
}

function showError(msg) {
  const el = document.getElementById("errorBox");
  if (el) el.textContent = msg || "";
}

function toggleSettings() {
  document.getElementById("settingsPanel")?.classList.toggle("open");
}

function saveKeys() {
  localStorage.setItem("icu_athlete", (document.getElementById("athleteIdInput")?.value || "i304327").trim());
  localStorage.setItem("icu_key", (document.getElementById("icuKeyInput")?.value || "").trim());
  localStorage.setItem("gemini_key", (document.getElementById("geminiKeyInput")?.value || "").trim());
  localStorage.removeItem("icu_gemini_quota_block");
  document.getElementById("settingsPanel")?.classList.remove("open");
  syncAll(true);
}

function latestMetric(arr, field) {
  for (let i = arr.length - 1; i >= 0; i--) {
    if (arr[i][field] != null) return { val: arr[i][field], date: arr[i].date };
  }
  return null;
}

function formatSleep(secs) {
  if (secs == null) return "--";
  const h = Math.floor(secs / 3600);
  const m = Math.round((secs % 3600) / 60);
  return `${h}h${String(m).padStart(2, "0")}`;
}

function switchCoachTab(tab) {
  activeCoachTab = tab;
  document.getElementById("coachTabBrief")?.classList.toggle("active", tab === "brief");
  document.getElementById("coachTabClimb")?.classList.toggle("active", tab === "climb");
  const briefView = document.getElementById("briefView");
  const climbView = document.getElementById("climbView");
  if (briefView) briefView.style.display = tab === "brief" ? "block" : "none";
  if (climbView) climbView.style.display = tab === "climb" ? "block" : "none";
  if (tab === "climb") {
    requestAnimationFrame(() => {
      if (activeClimbPlot) drawClimbCanvas(activeClimbPlot.splits, activeClimbPlot.alt);
      else if (cachedRides.length) analyzeLatestClimb();
    });
  }
}

function refreshActiveCoach() {
  if (activeCoachTab === "brief") runGemini(true);
  else analyzeLatestClimb(activeClimbRideIdx);
}

function setPdcUnit(unit) {
  pdcUnit = unit;
  document.getElementById("pdcUnitW")?.classList.toggle("active", unit === "w");
  document.getElementById("pdcUnitWkg")?.classList.toggle("active", unit === "wkg");
  if (typeof drawPdcChart === "function") drawPdcChart();
}

function drawSparkline(canvasId, values, color, isBars = false) {
  const c = document.getElementById(canvasId);
  if (!c) return;
  const dpr = window.devicePixelRatio || 1;
  const r = c.getBoundingClientRect();
  if (!r.width || !r.height) return;
  c.width = r.width * dpr;
  c.height = r.height * dpr;
  const ctx = c.getContext("2d");
  ctx.scale(dpr, dpr);
  const pts = values.map((v, i) => ({ v, i })).filter(p => p.v != null);
  if (pts.length < 2) return;
  const min = Math.min(...pts.map(p => p.v));
  const max = Math.max(...pts.map(p => p.v));
  const span = max - min || 1;
  const xFor = i => (i / Math.max(1, values.length - 1)) * (r.width - 4) + 2;
  const yFor = v => r.height - 3 - ((v - min) / span) * (r.height - 6);

  if (isBars) {
    const bw = Math.max(2, (r.width / values.length) - 2);
    pts.forEach(p => {
      ctx.fillStyle = color;
      const y = yFor(p.v);
      ctx.fillRect(xFor(p.i) - bw / 2, y, bw, r.height - y);
    });
  } else {
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.8;
    ctx.lineJoin = "round";
    ctx.beginPath();
    pts.forEach((p, idx) => idx === 0 ? ctx.moveTo(xFor(p.i), yFor(p.v)) : ctx.lineTo(xFor(p.i), yFor(p.v)));
    ctx.stroke();
  }
}

function setChartMode(mode) {
  chartMode = mode;
  selectedIndex = cachedWellness.length ? cachedWellness.length - 1 : null;
  ["Load", "Sleep", "Hrv", "Rhr", "Weight"].forEach(k => {
    document.getElementById("tab" + k)?.classList.toggle("active", k.toLowerCase() === mode);
  });
  const legends = {
    load: `<span><i class="dot" style="background:var(--accent);"></i>CTL</span><span><i class="dot" style="background:var(--purple);"></i>ATL</span><span><i class="dot" style="background:var(--green);"></i>TSB</span>`,
    sleep: `<span><i class="dot" style="background:#60a5fa;"></i>Sleep (hrs)</span><span><i class="dot" style="background:var(--green);"></i>7.5h Target</span>`,
    hrv: `<span><i class="dot" style="background:var(--green);"></i>HRV (ms)</span><span><i class="dot" style="background:#94a3b8;"></i>14d Avg</span>`,
    rhr: `<span><i class="dot" style="background:var(--pink);"></i>Rest HR (bpm)</span><span><i class="dot" style="background:#94a3b8;"></i>14d Avg</span>`,
    weight: `<span><i class="dot" style="background:var(--amber);"></i>Weight (kg)</span><span><i class="dot" style="background:var(--green);"></i>78.0 kg Goal</span>`
  };
  const legendEl = document.getElementById("chartLegend");
  if (legendEl) legendEl.innerHTML = legends[mode] || "";
  drawTrendChart();
}

function drawTrendChart() {
  const canvas = document.getElementById("trendCanvas");
  const readout = document.getElementById("chartReadout");
  if (!canvas) return;
  const dpr = window.devicePixelRatio || 1;
  const rect = canvas.getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  canvas.width = rect.width * dpr;
  canvas.height = rect.height * dpr;
  const ctx = canvas.getContext("2d");
  ctx.scale(dpr, dpr);
  const W = rect.width;
  const H = rect.height;
  ctx.clearRect(0, 0, W, H);

  if (!cachedWellness.length) {
    ctx.fillStyle = "#94a3b8";
    ctx.font = "13px -apple-system,sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("Tap Sync to load 14-day telemetry...", W / 2, H / 2);
    if (readout) readout.textContent = "";
    return;
  }

  const data = cachedWellness;
  const n = data.length;
  if (selectedIndex == null || selectedIndex >= n) selectedIndex = n - 1;
  const pad = { top: 12, right: 12, bottom: 24, left: 36 };
  const plotW = W - pad.left - pad.right;
  const plotH = H - pad.top - pad.bottom;
  const xFor = i => pad.left + (n === 1 ? plotW / 2 : (i / (n - 1)) * plotW);

  const drawGrid = (minV, maxV, dec = 0) => {
    const yFor = v => pad.top + ((maxV - v) / (maxV - minV || 1)) * plotH;
    ctx.strokeStyle = "#334155";
    ctx.lineWidth = 1;
    ctx.font = "12px -apple-system,sans-serif";
    ctx.fillStyle = "#94a3b8";
    ctx.textAlign = "right";
    [maxV, (maxV + minV) / 2, minV].forEach(t => {
      const y = yFor(t);
      ctx.beginPath();
      ctx.moveTo(pad.left, y);
      ctx.lineTo(W - pad.right, y);
      ctx.stroke();
      ctx.fillText(t.toFixed(dec), pad.left - 6, y + 4);
    });
    return yFor;
  };

  const sel = data[selectedIndex];
  const sx = xFor(selectedIndex);
  const selShort = formatUkShortDate(sel.date);

  if (chartMode === "load") {
    const vals = [];
    data.forEach(d => [d.ctl, d.atl, d.tsb].forEach(v => v != null && vals.push(v)));
    const minV = Math.floor((vals.length ? Math.min(...vals, -10) : -20) - 5);
    const maxV = Math.ceil((vals.length ? Math.max(...vals, 30) : 60) + 5);
    const yFor = drawGrid(minV, maxV, 0);
    if (minV < 0 && maxV > 0) {
      ctx.strokeStyle = "rgba(148,163,184,0.4)";
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(pad.left, yFor(0));
      ctx.lineTo(W - pad.right, yFor(0));
      ctx.stroke();
      ctx.setLineDash([]);
    }
    const line = (k, c, w) => {
      ctx.strokeStyle = c;
      ctx.lineWidth = w;
      ctx.lineJoin = "round";
      ctx.beginPath();
      let started = false;
      data.forEach((d, i) => {
        if (d[k] == null) return;
        const x = xFor(i);
        const y = yFor(d[k]);
        started ? ctx.lineTo(x, y) : (ctx.moveTo(x, y), started = true);
      });
      ctx.stroke();
    };
    line("tsb", "#22c55e", 1.85);
    line("atl", "#a78bfa", 2.1);
    line("ctl", "#38bdf8", 2.6);
    ctx.strokeStyle = "rgba(248,250,252,0.35)";
    ctx.beginPath();
    ctx.moveTo(sx, pad.top);
    ctx.lineTo(sx, pad.top + plotH);
    ctx.stroke();
    if (readout) {
      readout.textContent = `${selShort} • CTL ${sel.ctl != null ? Math.round(sel.ctl) : "--"} | ATL ${sel.atl != null ? Math.round(sel.atl) : "--"} | TSB ${sel.tsb != null ? (sel.tsb > 0 ? "+" + sel.tsb : sel.tsb) : "--"}`;
    }
  } else if (chartMode === "sleep") {
    const yFor = drawGrid(0, 10, 1);
    const yTarget = yFor(7.5);
    ctx.strokeStyle = "rgba(34,197,94,0.55)";
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(pad.left, yTarget);
    ctx.lineTo(W - pad.right, yTarget);
    ctx.stroke();
    ctx.setLineDash([]);
    const bw = Math.max(6, (plotW / n) * 0.58);
    data.forEach((d, i) => {
      if (d.sleepHours == null) return;
      const x = xFor(i);
      const y = yFor(Math.min(10, d.sleepHours));
      ctx.fillStyle = i === selectedIndex ? "#ffffff" : (d.sleepHours >= 7.2 ? "#60a5fa" : "#f59e0b");
      ctx.fillRect(x - bw / 2, y, bw, pad.top + plotH - y);
    });
    if (readout) readout.textContent = `${selShort}: ${sel.sleepSecs != null ? formatSleep(sel.sleepSecs) : "no log"}`;
  } else if (chartMode === "weight") {
    const pts = data.map((d, i) => ({ i, v: d.weight })).filter(p => p.v != null);
    const targets = data.map(d => getTargetWeightForDate(d.date));
    const allVals = [...pts.map(p => p.v), ...targets];
    const yFor = drawGrid(Math.floor((Math.min(...allVals) - 0.5) * 2) / 2, Math.ceil((Math.max(...allVals) + 0.5) * 2) / 2, 1);
    ctx.strokeStyle = "rgba(34,197,94,0.75)";
    ctx.lineWidth = 1.85;
    ctx.setLineDash([5, 4]);
    ctx.beginPath();
    targets.forEach((tv, idx) => idx === 0 ? ctx.moveTo(xFor(idx), yFor(tv)) : ctx.lineTo(xFor(idx), yFor(tv)));
    ctx.stroke();
    ctx.setLineDash([]);
    if (pts.length) {
      ctx.strokeStyle = "#f59e0b";
      ctx.lineWidth = 2.6;
      ctx.lineJoin = "round";
      ctx.beginPath();
      pts.forEach((p, idx) => idx === 0 ? ctx.moveTo(xFor(p.i), yFor(p.v)) : ctx.lineTo(xFor(p.i), yFor(p.v)));
      ctx.stroke();
      pts.forEach(p => {
        ctx.fillStyle = p.i === selectedIndex ? "#ffffff" : "#f59e0b";
        ctx.beginPath();
        ctx.arc(xFor(p.i), yFor(p.v), p.i === selectedIndex ? 5 : 3.5, 0, Math.PI * 2);
        ctx.fill();
      });
    }
    const selTarget = getTargetWeightForDate(sel.date);
    if (readout) {
      readout.textContent = sel.weight != null
        ? `${selShort}: ${Number(sel.weight).toFixed(1)} kg (Target ${selTarget.toFixed(1)} kg)`
        : `${selShort}: no log (Target ${selTarget.toFixed(1)} kg)`;
    }
  } else {
    const cfg = chartMode === "hrv"
      ? { k: "hrv", c: "#22c55e", unit: "ms" }
      : { k: "restingHR", c: "#f472b6", unit: "bpm" };
    const pts = data.map((d, i) => ({ i, v: d[cfg.k] })).filter(p => p.v != null);
    if (!pts.length) {
      ctx.fillStyle = "#94a3b8";
      ctx.font = "13px -apple-system,sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(`No ${cfg.unit} logged in last 14 days`, W / 2, H / 2);
      if (readout) readout.textContent = "No data";
      return;
    }
    const raw = pts.map(p => p.v);
    const yFor = drawGrid(Math.floor(Math.min(...raw) - 3), Math.ceil(Math.max(...raw) + 3), 0);
    const avg = raw.reduce((a, b) => a + b, 0) / raw.length;
    ctx.strokeStyle = "rgba(148,163,184,0.45)";
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(pad.left, yFor(avg));
    ctx.lineTo(W - pad.right, yFor(avg));
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.strokeStyle = cfg.c;
    ctx.lineWidth = 2.6;
    ctx.lineJoin = "round";
    ctx.beginPath();
    pts.forEach((p, idx) => idx === 0 ? ctx.moveTo(xFor(p.i), yFor(p.v)) : ctx.lineTo(xFor(p.i), yFor(p.v)));
    ctx.stroke();
    pts.forEach(p => {
      ctx.fillStyle = p.i === selectedIndex ? "#ffffff" : cfg.c;
      ctx.beginPath();
      ctx.arc(xFor(p.i), yFor(p.v), p.i === selectedIndex ? 5 : 3.5, 0, Math.PI * 2);
      ctx.fill();
    });
    if (readout) readout.textContent = `${selShort}: ${sel[cfg.k] != null ? Math.round(sel[cfg.k]) + " " + cfg.unit : "no log"}`;
  }

  ctx.fillStyle = "#94a3b8";
  ctx.font = "12px -apple-system,sans-serif";
  ctx.textAlign = "center";
  [...new Set(n > 2 ? [0, Math.floor((n - 1) / 2), n - 1] : [0, n - 1])].forEach(idx => {
    ctx.fillText(formatUkShortDate(data[idx].date), xFor(idx), H - 5);
  });
}

function buildDailyLoadSeries() {
  const days = cachedWellness.length
    ? cachedWellness.map(w => w.date)
    : Array.from({ length: 14 }, (_, i) => formatLocalIsoDate(new Date(), i - 13));

  const loadByDate = {};
  const ridesByDate = {};
  cachedRides.forEach(r => {
    if (!r?.date) return;
    loadByDate[r.date] = (loadByDate[r.date] || 0) + (Number(r.load) || 0);
    if (!ridesByDate[r.date]) ridesByDate[r.date] = [];
    ridesByDate[r.date].push(r.name);
  });

  return days.map(date => ({
    date,
    load: Math.round(loadByDate[date] || 0),
    rides: ridesByDate[date] || []
  }));
}

function drawDailyLoadChart() {
  const canvas = document.getElementById("dailyLoadCanvas");
  const readout = document.getElementById("dailyLoadReadout");
  if (!canvas) return;

  const dpr = window.devicePixelRatio || 1;
  const rect = canvas.getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  canvas.width = rect.width * dpr;
  canvas.height = rect.height * dpr;

  const ctx = canvas.getContext("2d");
  ctx.scale(dpr, dpr);
  const W = rect.width;
  const H = rect.height;
  ctx.clearRect(0, 0, W, H);

  const series = buildDailyLoadSeries();
  const n = series.length;
  if (!n) return;

  if (selectedLoadIdx == null || selectedLoadIdx >= n) selectedLoadIdx = n - 1;

  const pad = { top: 12, right: 12, bottom: 24, left: 36 };
  const plotW = W - pad.left - pad.right;
  const plotH = H - pad.top - pad.bottom;
  const maxLoad = Math.max(100, Math.ceil(Math.max(...series.map(d => d.load)) / 25) * 25);
  const yFor = v => pad.top + ((maxLoad - v) / maxLoad) * plotH;

  ctx.strokeStyle = "#334155";
  ctx.lineWidth = 1;
  ctx.font = "12px -apple-system,sans-serif";
  ctx.fillStyle = "#94a3b8";
  ctx.textAlign = "right";
  [maxLoad, Math.round(maxLoad / 2), 0].forEach(val => {
    const y = yFor(val);
    ctx.beginPath();
    ctx.moveTo(pad.left, y);
    ctx.lineTo(W - pad.right, y);
    ctx.stroke();
    ctx.fillText(String(val), pad.left - 6, y + 4);
  });

  const slotW = plotW / n;
  const barW = Math.max(6, slotW * 0.62);

  series.forEach((d, i) => {
    const xCenter = pad.left + slotW * i + slotW / 2;
    const isSel = i === selectedLoadIdx;

    if (isSel) {
      ctx.fillStyle = "rgba(248,250,252,0.06)";
      ctx.fillRect(pad.left + slotW * i, pad.top, slotW, plotH);
    }

    if (d.load > 0) {
      const topY = yFor(d.load);
      const barH = Math.max(3, pad.top + plotH - topY);
      ctx.fillStyle = isSel
        ? "#ffffff"
        : d.load >= 120
          ? "#f472b6"
          : d.load >= 75
            ? "#f59e0b"
            : "#38bdf8";
      ctx.fillRect(xCenter - barW / 2, topY, barW, barH);
    } else {
      ctx.fillStyle = "rgba(148,163,184,0.28)";
      ctx.fillRect(xCenter - barW / 2, pad.top + plotH - 2, barW, 2);
    }
  });

  ctx.fillStyle = "#94a3b8";
  ctx.font = "12px -apple-system,sans-serif";
  ctx.textAlign = "center";
  [...new Set(n > 2 ? [0, Math.floor((n - 1) / 2), n - 1] : [0, n - 1])].forEach(idx => {
    const xCenter = pad.left + slotW * idx + slotW / 2;
    ctx.fillText(formatUkShortDate(series[idx].date), xCenter, H - 5);
  });

  const sel = series[selectedLoadIdx];
  if (readout && sel) {
    const label = sel.rides.length ? sel.rides.join(" + ") : "Rest day";
    readout.textContent = `${formatUkShortDate(sel.date)}: ${sel.load} Load (${label})`;
  }
}

function handleLoadCanvasTouch(cx) {
  const canvas = document.getElementById("dailyLoadCanvas");
  if (!canvas) return;
  const series = buildDailyLoadSeries();
  if (!series.length) return;
  const rect = canvas.getBoundingClientRect();
  const relX = Math.max(0, Math.min(rect.width - 48, cx - rect.left - 36));
  selectedLoadIdx = Math.min(series.length - 1, Math.floor((relX / Math.max(1, rect.width - 48)) * series.length));
  drawDailyLoadChart();
}

function drawClimbCanvas(splits, altSlice) {
  const wrap = document.getElementById("climbVisualWrap");
  const canvas = document.getElementById("climbCanvas");
  if (!wrap || !canvas || !splits?.length) {
    if (wrap) wrap.style.display = "none";
    return;
  }
  wrap.style.display = "block";
  const dpr = window.devicePixelRatio || 1;
  const rect = canvas.getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  canvas.width = rect.width * dpr;
  canvas.height = rect.height * dpr;
  const ctx = canvas.getContext("2d");
  ctx.scale(dpr, dpr);
  const W = rect.width;
  const H = rect.height;
  ctx.clearRect(0, 0, W, H);
  const pad = { top: 10, right: 10, bottom: 20, left: 34 };
  const plotW = W - pad.left - pad.right;
  const plotH = H - pad.top - pad.bottom;
  const xFor = i => pad.left + (i / Math.max(1, splits.length - 1)) * plotW;

  if (altSlice?.length > 1) {
    const minA = Math.min(...altSlice);
    const maxA = Math.max(...altSlice);
    const spanA = maxA - minA || 1;
    ctx.fillStyle = "rgba(100,116,139,0.22)";
    ctx.beginPath();
    altSlice.forEach((a, i) => {
      const x = pad.left + (i / (altSlice.length - 1)) * plotW;
      const y = pad.top + ((maxA - a) / spanA) * plotH;
      i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
    });
    ctx.lineTo(pad.left + plotW, pad.top + plotH);
    ctx.lineTo(pad.left, pad.top + plotH);
    ctx.closePath();
    ctx.fill();
  }

  const wVals = splits.map(s => s.w).filter(Boolean);
  if (wVals.length) {
    const minW = Math.max(0, Math.min(...wVals) - 30);
    const maxW = Math.max(...wVals) + 30;
    const yW = v => pad.top + ((maxW - v) / (maxW - minW || 1)) * plotH;

    ctx.strokeStyle = "#38bdf8";
    ctx.lineWidth = 2.3;
    ctx.beginPath();
    splits.forEach((s, i) => {
      if (!s.w) return;
      i === 0 ? ctx.moveTo(xFor(i), yW(s.w)) : ctx.lineTo(xFor(i), yW(s.w));
    });
    ctx.stroke();
  }

  const hrVals = splits.map(s => s.hr).filter(Boolean);
  if (hrVals.length) {
    const minH = Math.min(...hrVals) - 5;
    const maxH = Math.max(...hrVals) + 5;
    const yH = v => pad.top + ((maxH - v) / (maxH - minH || 1)) * plotH;
    ctx.strokeStyle = "#f472b6";
    ctx.lineWidth = 1.9;
    ctx.beginPath();
    splits.forEach((s, i) => {
      if (!s.hr) return;
      i === 0 ? ctx.moveTo(xFor(i), yH(s.hr)) : ctx.lineTo(xFor(i), yH(s.hr));
    });
    ctx.stroke();
  }
}

function selectClimbEffort(idx) {
  if (!activeClimbReport?.climbs?.[idx]) return;
  activeClimbIdx = idx;
  const c = activeClimbReport.climbs[idx];
  activeClimbPlot = { splits: c.splits10s, alt: c.altTrace };
  renderClimbSummaryPills(activeClimbReport.climbs, idx);
  drawClimbCanvas(c.splits10s, c.altTrace);
}

function renderClimbSummaryPills(climbs, selectedIdx = 0) {
  const summaryBox = document.getElementById("climbSummaryBox");
  if (!summaryBox) return;
  summaryBox.innerHTML = climbs.map((c, idx) => {
    const isSel = idx === selectedIdx;
    return `<div class="climb-pill" onclick="selectClimbEffort(${idx})" style="cursor:pointer; border-color:${isSel ? "var(--accent)" : "var(--border)"}; background:${isSel ? "rgba(56,189,248,0.12)" : "#0f172a"};"><strong style="color:var(--accent);">Effort #${escapeHtml(c.climbNum)} (${Math.floor(c.durationSec / 60)}m${c.durationSec % 60}s &bull; ${escapeHtml(c.elevGainM)}m @ ${escapeHtml(c.avgGradePct)}%)</strong><br/>Avg ${escapeHtml(c.avgWatts ?? "--")}W &bull; 1st Half: ${escapeHtml(c.firstHalfWatts ?? "--")}W &rarr; 2nd Half: ${escapeHtml(c.secondHalfWatts ?? "--")}W</div>`;
  }).join("");
}

function handleCanvasTouch(cx) {
  if (!cachedWellness.length) return;
  const canvas = document.getElementById("trendCanvas");
  if (!canvas) return;
  const rect = canvas.getBoundingClientRect();
  const relX = Math.max(0, Math.min(rect.width - 48, cx - rect.left - 36));
  selectedIndex = Math.round((relX / Math.max(1, rect.width - 48)) * (cachedWellness.length - 1));
  drawTrendChart();
}

window.addEventListener("resize", () => {
  drawTrendChart();
  drawDailyLoadChart();
  drawSparkline("spSleep", cachedWellness.map(d => d.sleepHours), "#60a5fa", true);
  drawSparkline("spHrv", cachedWellness.map(d => d.hrv), "#22c55e");
  drawSparkline("spRhr", cachedWellness.map(d => d.restingHR), "#f472b6");
  drawSparkline("spWeight", cachedWellness.map(d => d.weight), "#f59e0b");
  if (typeof drawPdcChart === "function") drawPdcChart();
  if (activeClimbPlot && activeCoachTab === "climb") drawClimbCanvas(activeClimbPlot.splits, activeClimbPlot.alt);
  const latestDebriefRide = cachedRides[0];
  if (latestDebriefRide) {
    const savedZones = localStorage.getItem(`icu_pzones_${latestDebriefRide.id}_${getAthleteFtp()}`);
    if (savedZones) {
      try { drawPowerZonesChart(JSON.parse(savedZones)); } catch (_) {}
    }
  }
});

const GEMINI_MODELS = [
  "models/gemini-2.5-flash",
  "models/gemini-2.5-flash-lite",
  "models/gemini-flash-latest"
];

function getActiveQuotaBlock() {
  try {
    const raw = JSON.parse(localStorage.getItem("icu_gemini_quota_block") || "null");
    if (!raw || typeof raw.untilMs !== "number") return null;
    if (Date.now() >= raw.untilMs) {
      localStorage.removeItem("icu_gemini_quota_block");
      return null;
    }
    return raw;
  } catch (_) {
    return null;
  }
}

function parseQuotaRetryMs(errMsg, apiErrorObj) {
  const retryDelayStr = apiErrorObj?.details?.find(d => typeof d?.retryDelay === "string")?.retryDelay || "";
  const delaySecMatch = /^(\d+(?:\.\d+)?)s$/i.exec(retryDelayStr.trim());
  if (delaySecMatch) {
    return Math.min(24 * 3600 * 1000, Math.max(30000, Math.round(Number(delaySecMatch[1]) * 1000)));
  }
  const msgSecMatch = /retry in\s+(\d+(?:\.\d+)?)s/i.exec(String(errMsg || ""));
  if (msgSecMatch) {
    return Math.min(24 * 3600 * 1000, Math.max(30000, Math.round(Number(msgSecMatch[1]) * 1000)));
  }
  return 6 * 3600 * 1000;
}

function recordQuotaBlock(errMsg, apiErrorObj) {
  const blockMs = parseQuotaRetryMs(errMsg, apiErrorObj);
  const block = {
    untilMs: Date.now() + blockMs,
    reason: String(errMsg || "Gemini quota reached (HTTP 429).")
  };
  localStorage.setItem("icu_gemini_quota_block", JSON.stringify(block));
  return block;
}

function extractJsonObject(rawText) {
  const cleaned = String(rawText || "")
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
  try {
    return JSON.parse(cleaned);
  } catch (_) {
    const firstBrace = cleaned.indexOf("{");
    const lastBrace = cleaned.lastIndexOf("}");
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      return JSON.parse(cleaned.slice(firstBrace, lastBrace + 1));
    }
    throw new Error("Could not parse JSON from Gemini response.");
  }
}

async function callGemini(promptText) {
  const geminiKey = (localStorage.getItem("gemini_key") || "").replace(/[\s"']/g, "");
  if (!geminiKey) throw new Error("Tap Keys to enter your Gemini API key.");

  const quotaBlock = getActiveQuotaBlock();
  if (quotaBlock) {
    const minsLeft = Math.max(1, Math.ceil((quotaBlock.untilMs - Date.now()) / 60000));
    throw new Error(`Gemini quota paused (~${minsLeft}m left). Check AI Studio billing/key or try again later.`);
  }

  let lastErr = "No Gemini model responded.";
  for (const m of GEMINI_MODELS) {
    for (let attempt = 0; attempt < 2; attempt++) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 20000);
      try {
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/${m}:generateContent?key=${geminiKey}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ contents: [{ parts: [{ text: promptText }] }] }),
            signal: controller.signal
          }
        );
        clearTimeout(timer);
        if (res.ok) {
          const d = await res.json();
          const text = d.candidates?.[0]?.content?.parts?.[0]?.text;
          if (text) return text;
        } else {
          const e = await res.json().catch(() => ({}));
          const shortName = m.replace("models/", "");
          lastErr = `Gemini HTTP ${res.status} (${shortName}): ${e.error?.message || res.statusText}`;
          if (res.status === 429) {
            recordQuotaBlock(lastErr, e.error);
            throw new Error(lastErr);
          }
          if (res.status === 503 && attempt === 0) {
            await new Promise(r => setTimeout(r, 1500));
            continue;
          }
        }
      } catch (err) {
        clearTimeout(timer);
        if (/HTTP 429\b/.test(err.message)) throw err;
        lastErr = err.name === "AbortError" ? `Timed out waiting for ${m.replace("models/", "")}` : err.message;
      }
      break;
    }
  }
  throw new Error(lastErr);
}

async function callGeminiChat(systemInstruction, turns) {
  const geminiKey = (localStorage.getItem("gemini_key") || "").replace(/[\s"']/g, "");
  if (!geminiKey) throw new Error("Tap Keys to enter your Gemini API key.");

  const quotaBlock = getActiveQuotaBlock();
  if (quotaBlock) {
    const minsLeft = Math.max(1, Math.ceil((quotaBlock.untilMs - Date.now()) / 60000));
    throw new Error(`Gemini quota paused (~${minsLeft}m left). Check AI Studio billing/key or try again later.`);
  }

  const contents = (turns || []).map(t => ({
    role: t.role === "model" ? "model" : "user",
    parts: [{ text: String(t.text || "") }]
  }));

  let lastErr = "No Gemini model responded.";
  for (const m of GEMINI_MODELS) {
    for (let attempt = 0; attempt < 2; attempt++) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 20000);
      try {
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/${m}:generateContent?key=${geminiKey}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              system_instruction: { parts: [{ text: systemInstruction }] },
              contents
            }),
            signal: controller.signal
          }
        );
        clearTimeout(timer);
        if (res.ok) {
          const d = await res.json();
          const text = d.candidates?.[0]?.content?.parts?.[0]?.text;
          if (text) return text;
        } else {
          const e = await res.json().catch(() => ({}));
          const shortName = m.replace("models/", "");
          lastErr = `Gemini HTTP ${res.status} (${shortName}): ${e.error?.message || res.statusText}`;
          if (res.status === 429) {
            recordQuotaBlock(lastErr, e.error);
            throw new Error(lastErr);
          }
          if (res.status === 503 && attempt === 0) {
            await new Promise(r => setTimeout(r, 1500));
            continue;
          }
        }
      } catch (err) {
        clearTimeout(timer);
        if (/HTTP 429\b/.test(err.message)) throw err;
        lastErr = err.name === "AbortError" ? `Timed out waiting for ${m.replace("models/", "")}` : err.message;
      }
      break;
    }
  }
  throw new Error(lastErr);
}

function extractWorkoutStepsFromReply(text) {
  const lines = String(text || "").split(/\r?\n/);
  const stepLines = lines.filter(line => {
    const t = line.trim();
    if (!t) return false;
    return (
      /^\d+\s*x\s*\(/i.test(t) ||
      /\b\d+\s*(?:m|min|mins|s|sec|secs)\b.*(?:@|\b(?:z[1-7]|zone\s*[1-7]|ftp|ss|sweet\s*spot|w)\b)/i.test(t) ||
      /^(?:warmup|warm\s*up|main(?:\s*set)?|cooldown|cool\s*down):?$/i.test(t)
    );
  });
  return stepLines.length >= 2 ? stepLines.join("\n") : "";
}

function applyChatWorkoutToBuilder(msgIdx) {
  const msg = coachChatHistory[msgIdx];
  if (!msg || msg.role !== "model") return;
  const steps = extractWorkoutStepsFromReply(msg.text) || msg.text.trim();

  const editor = document.getElementById("workoutEditor");
  const nameEl = document.getElementById("workoutName");
  const dateEl = document.getElementById("workoutDate");
  const stepsEl = document.getElementById("workoutSteps");

  if (editor) editor.style.display = "block";
  if (nameEl && !nameEl.value.trim()) nameEl.value = "Coach Chat Session";
  if (dateEl && !dateEl.value) dateEl.value = getDefaultWorkoutDate();
  if (stepsEl) {
    stepsEl.value = steps;
    updateWorkoutDurationPreview();
  }
  if (dateEl?.value) checkWorkoutDateConflict(dateEl.value);

  if (typeof goToPage === "function") goToPage(4);
  editor?.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

function renderCoachChatThread() {
  const threadEl = document.getElementById("coachChatThread");
  const clearBtn = document.getElementById("clearChatBtn");
  if (!threadEl) return;

  if (!coachChatHistory.length) {
    threadEl.innerHTML = "";
    threadEl.style.display = "none";
    if (clearBtn) clearBtn.style.display = "none";
    return;
  }

  threadEl.style.display = "grid";
  if (clearBtn) clearBtn.style.display = "inline-block";

  threadEl.innerHTML = coachChatHistory.map((msg, idx) => {
    const isUser = msg.role === "user";
    const loadBtn = !isUser && msg.text !== "Thinking..."
      ? `<div style="margin-top:8px;"><button class="secondary" onclick="applyChatWorkoutToBuilder(${idx})" style="padding:5px 10px; font-size:12px; color:var(--accent);">Load into Workout Builder</button></div>`
      : "";
    return `<div style="
      background:${isUser ? "rgba(56,189,248,0.12)" : "#0f172a"};
      border:1px solid ${isUser ? "var(--accent)" : "var(--border)"};
      border-radius:9px;
      padding:10px 12px;
      font-size:14px;
      line-height:1.5;
      color:var(--text);
      white-space:pre-wrap;
    "><div style="font-size:12px; font-weight:700; color:${isUser ? "var(--accent)" : "var(--green)"}; margin-bottom:3px; text-transform:uppercase;">${isUser ? "You" : "Gemini Coach"}</div>${escapeHtml(msg.text)}${loadBtn}</div>`;
  }).join("");

  threadEl.scrollTop = threadEl.scrollHeight;
}

function clearCoachChat() {
  coachChatHistory = [];
  localStorage.removeItem("icu_coach_chat_history");
  renderCoachChatThread();
}

function extractClimbsFromStreams(streamsArr, rideMeta) {
  const byType = {};
  (streamsArr || []).forEach(s => { if (s.type && Array.isArray(s.data)) byType[s.type] = s.data; });
  const time = byType.time || [];
  const watts = byType.watts || byType.fixed_watts || [];
  const hr = byType.heartrate || byType.fixed_heartrate || [];
  const alt = byType.altitude || [];
  const dist = byType.distance || [];
  const n = Math.min(time.length, watts.length || time.length);
  if (n < 30) return { note: "No second-by-second power stream recorded for this ride." };

  const segments = [];
  if (alt.length >= n && dist.length >= n) {
    let start = null;
    for (let i = 15; i < n; i += 15) {
      const dDist = dist[i] - dist[i - 15];
      const dAlt = alt[i] - alt[i - 15];
      const grade = dDist > 5 ? (dAlt / dDist) * 100 : 0;
      if (grade >= 3.2 && start === null) start = i - 15;
      else if ((grade < 2.0 || i + 15 >= n) && start !== null) {
        if (time[i] - time[start] >= 90 && (alt[i] - alt[start]) >= 25) segments.push([start, i]);
        start = null;
      }
    }
  }
  if (!segments.length && watts.length >= 240) {
    let bestAvg = 0;
    let bestIdx = 0;
    for (let i = 0; i <= watts.length - 240; i += 5) {
      let sum = 0;
      for (let j = i; j < i + 240; j++) sum += (watts[j] || 0);
      if (sum / 240 > bestAvg) { bestAvg = sum / 240; bestIdx = i; }
    }
    segments.push([bestIdx, bestIdx + 240]);
  }

  const avgSlice = (arr, a, b) => {
    let s = 0;
    let c = 0;
    for (let k = a; k < b && k < arr.length; k++) {
      if (arr[k] > 0) { s += arr[k]; c++; }
    }
    return c ? Math.round(s / c) : null;
  };

  const climbs = segments.slice(0, 4).map(([a, b], idx) => {
    const mid = Math.floor((a + b) / 2);
    const durSec = Math.round((time[b] || 0) - (time[a] || 0));
    const elevGain = alt.length > b ? Math.round((alt[b] || 0) - (alt[a] || 0)) : 0;
    const distM = dist.length > b ? Math.round((dist[b] || 0) - (dist[a] || 0)) : 0;
    const trace = [];
    const altTrace = [];
    for (let k = a; k < b; k += 10) {
      const endK = Math.min(b, k + 10);
      trace.push({ t: Math.round((time[k] || 0) - (time[a] || 0)), w: avgSlice(watts, k, endK), hr: avgSlice(hr, k, endK) });
      if (alt.length > k) altTrace.push(alt[k]);
    }
    return {
      climbNum: idx + 1,
      durationSec: durSec,
      elevGainM: elevGain,
      avgGradePct: distM > 0 ? Number(((elevGain / distM) * 100).toFixed(1)) : 0,
      avgWatts: avgSlice(watts, a, b),
      firstHalfWatts: avgSlice(watts, a, mid),
      secondHalfWatts: avgSlice(watts, mid, b),
      splits10s: trace,
      altTrace
    };
  });
  return { ride: rideMeta.name, date: formatUkDate(rideMeta.date), climbs };
}

async function analyzeLatestClimb(rideIdx) {
  if (!cachedRides.length) { showError("Sync rides first to inspect climb streams."); return; }
  const icuKey = (localStorage.getItem("icu_key") || "").trim();
  if (!icuKey) { showError("Tap Keys to enter your Intervals.icu API key."); return; }
  activeClimbRideIdx = rideIdx != null ? rideIdx : 0;
  activeClimbIdx = 0;
  switchCoachTab("climb");
  if (typeof goToPage === "function") goToPage(3);
  const target = cachedRides[activeClimbRideIdx];
  const outEl = document.getElementById("climbOutput");
  const summaryBox = document.getElementById("climbSummaryBox");
  if (outEl) outEl.textContent = `Fetching stream for "${target.name}"...`;
  try {
    const res = await fetch(`https://intervals.icu/api/v1/activity/${target.id}/streams.json?types=time,watts,heartrate,altitude,distance`, {
      headers: { Authorization: "Basic " + btoa("API_KEY:" + icuKey) }
    });
    if (!res.ok) throw new Error("Streams HTTP " + res.status);
    const report = extractClimbsFromStreams(await res.json(), target);
    activeClimbReport = report;
    if (report.climbs?.length) {
      const c0 = report.climbs[0];
      activeClimbPlot = { splits: c0.splits10s, alt: c0.altTrace };
      renderClimbSummaryPills(report.climbs, 0);
      requestAnimationFrame(() => drawClimbCanvas(c0.splits10s, c0.altTrace));
    } else {
      activeClimbPlot = null;
      drawClimbCanvas([], []);
      if (summaryBox) summaryBox.innerHTML = `<div class="climb-pill">${escapeHtml(report.note || "No climbs detected.")}</div>`;
    }
    const reply = await callGemini(`Critique climb pacing briefly in plain text (no markdown asterisks) and use UK date format (DD/MM/YYYY):\n${JSON.stringify(report)}`);
    if (outEl) outEl.textContent = reply;
    localStorage.setItem("icu_cached_climb", JSON.stringify({
      pills: summaryBox?.innerHTML || "",
      text: reply,
      plot: activeClimbPlot,
      report: activeClimbReport
    }));
  } catch (err) {
    if (outEl) outEl.textContent = err.message;
  }
}

async function syncAll(forceBrief = false) {
  const athleteId = localStorage.getItem("icu_athlete") || "i304327";
  const icuKey = (localStorage.getItem("icu_key") || "").trim();
  if (!icuKey) {
    showError("Tap Keys to enter your Intervals.icu and Gemini API keys.");
    return;
  }
  showError("");
  const syncBtn = document.getElementById("syncBtn");
  const statusEl = document.getElementById("statusText");
  if (syncBtn) syncBtn.disabled = true;
  if (statusEl) statusEl.textContent = "Syncing 14-day telemetry...";

  const now = new Date();
  const newestStr = formatLocalIsoDate(now, 0);
  const oldest14Str = formatLocalIsoDate(now, -13);
  const oldest7Str = formatLocalIsoDate(now, -6);
  const goalDate = localStorage.getItem("icu_goal_date") || "2027-04-26";
  const headers = { Authorization: "Basic " + btoa("API_KEY:" + icuKey) };

  try {
    const [wRes, aRes, pdc, evRes] = await Promise.all([
      fetch(`https://intervals.icu/api/v1/athlete/${athleteId}/wellness?oldest=${oldest14Str}&newest=${newestStr}`, { headers }),
      fetch(`https://intervals.icu/api/v1/athlete/${athleteId}/activities?oldest=${oldest14Str}&newest=${newestStr}`, { headers }),
      typeof fetchPowerCurves === "function" ? fetchPowerCurves(athleteId, headers) : Promise.resolve(null),
      fetch(`https://intervals.icu/api/v1/athlete/${athleteId}/events?oldest=${oldest7Str}&newest=${goalDate}`, { headers })
    ]);
    if (!wRes.ok) throw new Error("Wellness HTTP " + wRes.status);
    if (!aRes.ok) throw new Error("Activities HTTP " + aRes.status);

    const wellnessRaw = await wRes.json();
    const activitiesRaw = await aRes.json();
    if (pdc) {
      cachedPdc = pdc;
      localStorage.setItem("icu_cached_pdc", JSON.stringify(cachedPdc));
    }

    cachedWellness = wellnessRaw.map(w => ({
      date: w.id,
      ctl: w.ctl,
      atl: w.atl,
      tsb: (w.ctl != null && w.atl != null) ? Number((w.ctl - w.atl).toFixed(1)) : null,
      restingHR: w.restingHR ?? w.restingHr ?? w.minRestingHR ?? null,
      hrv: w.hrv ?? w.hrvRMSSD ?? w.hrvSDNN ?? null,
      sleepSecs: w.sleepSecs,
      sleepHours: w.sleepSecs != null ? Number((w.sleepSecs / 3600).toFixed(2)) : null,
      weight: w.weight
    }));
    selectedIndex = cachedWellness.length ? cachedWellness.length - 1 : null;
    selectedLoadIdx = cachedWellness.length ? cachedWellness.length - 1 : null;

    const plannedByDate = {};
    if (evRes.ok) {
      const evRaw = await evRes.json();
      const workouts = (Array.isArray(evRaw) ? evRaw : []).filter(e => !e.category || e.category === "WORKOUT");
      workouts.forEach(e => {
        const d = (e.start_date_local || "").slice(0, 10);
        if (d && e.name && !plannedByDate[d]) plannedByDate[d] = e.name;
      });
      cachedFutureEvents = workouts
        .filter(e => (e.start_date_local || "").slice(0, 10) >= newestStr)
        .map(e => ({
          id: e.id,
          date: (e.start_date_local || "").slice(0, 10),
          name: e.name || "Planned Workout",
          type: e.type || "Ride",
          load: e.icu_training_load != null ? Number(e.icu_training_load) : null
        }));
      localStorage.setItem("icu_cached_future_events", JSON.stringify(cachedFutureEvents));
    }

    const savedFeedback = getRideFeedbackMap();
    cachedRides = activitiesRaw
      .filter(a => a && (a.name || a.type || a.workout_name) && (a.distance > 0 || a.moving_time > 0))
      .map(a => {
        const rideDate = a.start_date_local?.slice(0, 10);
        const workoutTitle = a.workout_name || (rideDate ? plannedByDate[rideDate] : null);
        const isGeneric = !a.name || /^(morning|afternoon|evening|night)\s+(ride|run|workout)$/i.test(a.name.trim());
        const localFb = savedFeedback[String(a.id)] || {};
        return {
          id: a.id,
          stravaId: a.strava_id || a.external_id || null,
          date: rideDate,
          name: (isGeneric && workoutTitle) ? workoutTitle : (a.name || workoutTitle || a.type),
          min: a.moving_time ? Math.round(a.moving_time / 60) : 0,
          km: a.distance ? (a.distance / 1000).toFixed(1) : "0",
          elevM: a.total_elevation_gain || 0,
          np: a.icu_weighted_avg_watts || null,
          load: a.icu_training_load || null,
          rpe: localFb.rpe ?? a.icu_rpe ?? null,
          feel: localFb.feel ?? a.feel ?? null
        };
      });

    cachedRides.sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")) || Number(b.id || 0) - Number(a.id || 0));

    localStorage.setItem("icu_cached_wellness", JSON.stringify(cachedWellness));
    localStorage.setItem("icu_cached_rides", JSON.stringify(cachedRides));
    localStorage.setItem("icu_last_sync", newestStr);

    const workoutDateEl = document.getElementById("workoutDate");
    if (workoutDateEl) {
      workoutDateEl.value = getDefaultWorkoutDate();
      checkWorkoutDateConflict(workoutDateEl.value);
    }

    renderDashboard();
    fetchAndRenderWeather(forceBrief);
    if (statusEl) statusEl.textContent = `Synced ${formatUkDate(newestStr)}`;
    await runGemini(forceBrief);
    await generatePostRideDebrief(false);
  } catch (err) {
    showError(err.message);
    if (statusEl) statusEl.textContent = "Sync failed";
  } finally {
    if (syncBtn) syncBtn.disabled = false;
  }
}

function toggleRecentRides() {
  showRecentRides = !showRecentRides;
  renderDashboard();
}

function renderDashboard() {
  const latest = cachedWellness[cachedWellness.length - 1] || {};
  const todayStr = latest.date || formatLocalIsoDate();
  if (document.getElementById("ctlVal")) document.getElementById("ctlVal").textContent = latest.ctl != null ? Math.round(latest.ctl) : "--";
  if (document.getElementById("atlVal")) document.getElementById("atlVal").textContent = latest.atl != null ? Math.round(latest.atl) : "--";

  const tsbEl = document.getElementById("tsbVal");
  const tagEl = document.getElementById("tsbTag");
  if (tsbEl && tagEl && latest.tsb != null) {
    tsbEl.textContent = latest.tsb > 0 ? `+${latest.tsb}` : latest.tsb;
    if (latest.tsb > 5) { tsbEl.style.color = tagEl.style.color = "var(--green)"; tagEl.textContent = "Fresh"; }
    else if (latest.tsb < -20) { tsbEl.style.color = tagEl.style.color = "var(--red)"; tagEl.textContent = "High Fatigue"; }
    else { tsbEl.style.color = tagEl.style.color = "var(--amber)"; tagEl.textContent = "Productive"; }
  }

  const sleep = latestMetric(cachedWellness, "sleepSecs");
  if (document.getElementById("sleepVal")) document.getElementById("sleepVal").textContent = sleep ? formatSleep(sleep.val) : "--";
  if (document.getElementById("sleepTag")) document.getElementById("sleepTag").textContent = sleep && sleep.date !== todayStr ? formatUkShortDate(sleep.date) : "last night";

  const hrv = latestMetric(cachedWellness, "hrv");
  if (document.getElementById("hrvVal")) document.getElementById("hrvVal").textContent = hrv ? Math.round(hrv.val) : "--";
  if (document.getElementById("hrvTag")) document.getElementById("hrvTag").textContent = hrv && hrv.date !== todayStr ? `ms (${formatUkShortDate(hrv.date)})` : "ms";

  const rhr = latestMetric(cachedWellness, "restingHR");
  if (document.getElementById("rhrVal")) document.getElementById("rhrVal").textContent = rhr ? Math.round(rhr.val) : "--";
  if (document.getElementById("rhrTag")) document.getElementById("rhrTag").textContent = rhr && rhr.date !== todayStr ? `bpm (${formatUkShortDate(rhr.date)})` : "bpm";

  const weight = latestMetric(cachedWellness, "weight");
  if (document.getElementById("weightVal")) document.getElementById("weightVal").textContent = weight ? Number(weight.val).toFixed(1) : "--";
  if (document.getElementById("weightTag")) document.getElementById("weightTag").textContent = weight && weight.date !== todayStr ? `kg (${formatUkShortDate(weight.date)})` : "kg";

  renderMallorcaPlanCard();
  renderNutritionPlanCard();
  renderWorkoutsPageExtras();
  renderRidesSummary();
  renderOverviewSnapshots();

  const recent7Cutoff = formatLocalIsoDate(new Date(), -6);
  const recent7Rides = cachedRides.filter(r => r.date >= recent7Cutoff);

  const listEl = document.getElementById("ridesList");
  if (listEl) {
    if (!recent7Rides.length) {
      listEl.textContent = "No rides recorded in the last 7 days.";
    } else {
      listEl.innerHTML = recent7Rides.map(r => {
        const fullIdx = cachedRides.findIndex(item => String(item.id) === String(r.id));
        const stravaNum = String(r.stravaId || "").replace(/\D/g, "");
        const stravaBtn = stravaNum
          ? ` &bull; <a href="https://www.strava.com/activities/${stravaNum}" target="_blank" rel="noopener" onclick="event.stopPropagation()" style="color:var(--accent); text-decoration:none; font-weight:700;">Strava &#8599;</a>`
          : "";
        const fb = getRideFeedback(r);
        const fbBits = [
          fb.rpe ? `RPE ${fb.rpe}/10` : null,
          fb.feel ? FEEL_OPTIONS.find(f => f.val === fb.feel)?.label : null
        ].filter(Boolean).join(" • ");
        return `<div class="ride-row" onclick="analyzeLatestClimb(${fullIdx >= 0 ? fullIdx : 0})">
          <div>
            <div style="font-weight:700; color:var(--text);">${escapeHtml(r.name)}</div>
            <div class="sub">${escapeHtml(formatUkDate(r.date))} &bull; ${escapeHtml(r.km)} km &bull; ${escapeHtml(r.min)} min &bull; ${escapeHtml(r.elevM)}m${stravaBtn}</div>
            ${fbBits ? `<div class="sub" style="color:var(--green); margin-top:2px;">${escapeHtml(fbBits)}</div>` : ""}
          </div>
          <div style="text-align:right; flex-shrink:0;">
            <div style="font-weight:700; color:var(--accent);">${r.np ? escapeHtml(r.np) + "W NP" : "--"}</div>
            <div class="sub">${r.load ? "Load " + escapeHtml(r.load) : "Tap for climbs"}</div>
          </div>
        </div>`;
      }).join("");
    }
  }

  requestAnimationFrame(() => {
    drawSparkline("spSleep", cachedWellness.map(d => d.sleepHours), "#60a5fa", true);
    drawSparkline("spHrv", cachedWellness.map(d => d.hrv), "#22c55e");
    drawSparkline("spRhr", cachedWellness.map(d => d.restingHR), "#f472b6");
    drawSparkline("spWeight", cachedWellness.map(d => d.weight), "#f59e0b");
    drawTrendChart();
    drawDailyLoadChart();
    if (typeof drawPdcChart === "function") drawPdcChart();
  });
}

async function runGemini(forceRefresh = false) {
  switchCoachTab("brief");
  const outEl = document.getElementById("coachOutput");
  const inputEl = document.getElementById("customQuestion");
  const askBtn = document.getElementById("askCoachBtn");
  const question = (inputEl?.value || "").trim();
  const todayStr = formatLocalIsoDate();
  const todayUk = formatUkLongDate(todayStr);
  const goalUk = formatUkLongDate(WEIGHT_PLAN.goalDate);
  const cachedBrief = localStorage.getItem("icu_cached_briefing");
  const cachedDate = localStorage.getItem("icu_briefing_date");
  const ftpWatts = getAthleteFtp();
  const ftpSource = getFtpProvenance();
  const recent7Cutoff = formatLocalIsoDate(new Date(), -6);

  const telemetryContext = {
    today: todayUk,
    ftpWatts,
    ftpSource,
    weightTarget: { goalKg: WEIGHT_PLAN.goalKg, goalDate: goalUk },
    wellness14d: cachedWellness.slice(-14),
    powerCurve: cachedPdc,
    recentRides7d: cachedRides
      .filter(r => r.date >= recent7Cutoff)
      .map(r => {
        const fb = getRideFeedback(r);
        return {
          ...r,
          rpe: fb.rpe,
          feelLabel: fb.feel ? FEEL_OPTIONS.find(f => f.val === fb.feel)?.label || null : null
        };
      }),
    upcomingScheduledWorkouts: (Array.isArray(cachedFutureEvents) ? cachedFutureEvents : []).slice(0, 10),
    activeClimbSummary: activeClimbReport?.climbs
      ? activeClimbReport.climbs.map(({ splits10s, altTrace, ...rest }) => rest)
      : null
  };

  if (question) {
    if (isAskingCoach) return;
    isAskingCoach = true;
    if (askBtn) askBtn.disabled = true;
    if (inputEl) inputEl.value = "";

    coachChatHistory.push({ role: "user", text: question });
    coachChatHistory.push({ role: "model", text: "Thinking..." });
    renderCoachChatThread();

    const systemInstruction = `You are an endurance cycling coach. Today is ${todayUk}.
Answer concisely in plain text with no markdown asterisks, using UK date format (DD/MM/YYYY or DD MMM YYYY).
Base your answers on the athlete's live telemetry below and maintain context across the conversation.
FTP provenance rule: ftpWatts (${ftpWatts}W) has ftpSource="${ftpSource}". "app_default_fallback_280" means a hardcoded fallback in this web app when no saved or PDC FTP is present, NOT synced from Intervals.icu athlete settings. "power_curve_pdc_95pct_20m" means derived from cached power curve data, and "manual_localStorage_icu_ftp" means manually saved in the browser. Never claim FTP was synced from Intervals.icu unless ftpSource explicitly says so.
If prescribing a structured workout, format each step cleanly on its own line (e.g., "10m 55% Z1-Z2", "4x (4m 108% Z5, 3m 50% Z1)", "10m 50% Z1") so it can be loaded directly into the workout builder.
Telemetry: ${JSON.stringify(telemetryContext)}`;

    try {
      const priorTurns = coachChatHistory.slice(0, -1).slice(-12);
      const reply = await callGeminiChat(systemInstruction, priorTurns);
      showError("");
      coachChatHistory[coachChatHistory.length - 1] = { role: "model", text: reply };
      localStorage.setItem("icu_coach_chat_history", JSON.stringify(coachChatHistory.slice(-12)));
      renderCoachChatThread();
    } catch (err) {
      coachChatHistory[coachChatHistory.length - 1] = { role: "model", text: "Error: " + err.message };
      renderCoachChatThread();
    } finally {
      isAskingCoach = false;
      if (askBtn) askBtn.disabled = false;
      inputEl?.focus();
    }
    return;
  }

  if (!forceRefresh && cachedBrief && cachedDate === todayStr) {
    if (outEl) outEl.textContent = cachedBrief;
    showError("");
    return;
  }

  if (outEl) outEl.textContent = "Analyzing telemetry with Gemini...";
  const briefPrompt = `You are an endurance cycling coach. Today is ${todayUk}.
Give a concise mobile briefing covering form/recovery, 14-day weight & power progression toward 78.0 kg by ${goalUk}, and today's/tomorrow's session.
Note that ftpWatts (${ftpWatts}W) has ftpSource="${ftpSource}" ("app_default_fallback_280" is a local app fallback, not synced from Intervals.icu). Never claim FTP came from Intervals.icu unless ftpSource indicates it.
Use UK date format (DD/MM/YYYY or DD MMM YYYY) whenever referencing dates, and keep formatting plain with no markdown asterisks.
Telemetry: ${JSON.stringify(telemetryContext)}`;

  try {
    const reply = await callGemini(briefPrompt);
    showError("");
    if (outEl) outEl.textContent = reply;
    localStorage.setItem("icu_cached_briefing", reply);
    localStorage.setItem("icu_briefing_date", todayStr);
  } catch (err) {
    if (cachedBrief) {
      if (outEl) outEl.textContent = cachedBrief;
    } else if (outEl) {
      outEl.textContent = err.message;
    }
  }
}

function getLineDurationSeconds(line) {
  const t = String(line || "").trim();
  if (!t || t.startsWith("#") || t.startsWith("//") || t.endsWith(":")) return 0;

  const sumTokens = str => {
    let sec = 0;
    const tokenRe = /\b(\d+(?:\.\d+)?)\s*(h|hr|hrs|m|min|mins|s|sec|secs)\b/gi;
    let m;
    while ((m = tokenRe.exec(str || "")) !== null) {
      const val = Number(m[1]);
      const unit = m[2].toLowerCase();
      if (!Number.isFinite(val)) continue;
      if (unit.startsWith("h")) sec += val * 3600;
      else if (unit.startsWith("m")) sec += val * 60;
      else sec += val;
    }
    return sec;
  };

  const repeatMatch = /^(\d+)\s*x\s*\(([^)]+)\)(.*)$/i.exec(t);
  if (repeatMatch) {
    const reps = Math.max(1, Number(repeatMatch[1]) || 1);
    return reps * sumTokens(repeatMatch[2]) + sumTokens(repeatMatch[3]);
  }

  return sumTokens(t);
}

function parseStepDurationMinutes(text) {
  const lines = String(text || "").split(/\r?\n/);
  let totalSec = 0;
  for (const line of lines) {
    totalSec += getLineDurationSeconds(line);
  }
  return Math.round(totalSec / 60);
}

function enforceWorkoutTimeCap(descriptionText, maxDurationMin) {
  const cleanText = String(descriptionText || "").trim();
  const rawMin = parseStepDurationMinutes(cleanText);
  if (!maxDurationMin) {
    return { text: cleanText, actualMin: rawMin, trimmed: false };
  }

  const capSec = maxDurationMin * 60;
  const lines = cleanText.split(/\r?\n/);

  const isStructuredStep = line => {
    const t = line.trim();
    if (!t || t.endsWith(":")) return false;
    return (
      /^\d+\s*x\s*\(/i.test(t) ||
      /^(?:-\s*)?\d+(?:\.\d+)?\s*(?:h|hr|hrs|m|min|mins|s|sec|secs)\b/i.test(t)
    );
  };

  let runningSec = 0;
  let trimmed = false;
  const keptSteps = [];

  for (const line of lines) {
    const t = line.trim();
    if (!t) continue;

    if (!isStructuredStep(t)) {
      if (t.endsWith(":")) {
        keptSteps.push(t);
      } else if (/\b\d+\s*(?:m|min|mins|h|hr)\b/i.test(t)) {
        trimmed = true;
      }
      continue;
    }

    const sec = getLineDurationSeconds(t);
    if (sec <= 0) continue;

    if (runningSec + sec <= capSec) {
      keptSteps.push(t);
      runningSec += sec;
      continue;
    }

    trimmed = true;
    const remainingSec = Math.max(0, capSec - runningSec);

    const repMatch = /^(\d+)\s*x\s*\(([^)]+)\)(.*)$/i.exec(t);
    if (repMatch) {
      const reps = Math.max(1, Number(repMatch[1]) || 1);
      const tailSec = getLineDurationSeconds(repMatch[3]);
      const perRepSec = (sec - tailSec) / reps;
      const fitReps = perRepSec > 0 ? Math.floor((remainingSec - tailSec) / perRepSec) : 0;
      if (fitReps >= 1) {
        keptSteps.push(`${fitReps}x (${repMatch[2]})${repMatch[3]}`.trim());
        runningSec += fitReps * perRepSec + tailSec;
      }
    } else if (remainingSec >= 60) {
      const remMin = Math.floor(remainingSec / 60);
      const replaced = t.replace(/\b(\d+(?:\.\d+)?)\s*(m|min|mins)\b/i, `${remMin}m`);
      if (replaced !== t) {
        keptSteps.push(replaced);
        runningSec += remMin * 60;
      }
    }
  }

  let finalText = keptSteps
    .filter((line, idx, arr) => !(line.endsWith(":") && (idx === arr.length - 1 || arr[idx + 1].endsWith(":"))))
    .join("\n")
    .trim();
  let finalMin = parseStepDurationMinutes(finalText);

  if (!finalText || finalMin === 0 || finalMin > maxDurationMin) {
    const warmMin = Math.max(5, Math.min(12, Math.floor(maxDurationMin * 0.2)));
    const coolMin = Math.max(5, Math.min(10, Math.floor(maxDurationMin * 0.15)));
    const mainMin = Math.max(5, maxDurationMin - warmMin - coolMin);
    finalText = [
      "Warmup:",
      `- ${warmMin}m 55% Z1-Z2`,
      "Main Set:",
      `- ${mainMin}m 88% Z3-Z4`,
      "Cooldown:",
      `- ${coolMin}m 50% Z1`
    ].join("\n");
    finalMin = parseStepDurationMinutes(finalText);
    trimmed = true;
  }

  return {
    text: finalText,
    actualMin: finalMin,
    trimmed: trimmed || rawMin > maxDurationMin
  };
}

function updateWorkoutDurationPreview() {
  const stepsEl = document.getElementById("workoutSteps");
  if (!stepsEl) return;
  const mins = parseStepDurationMinutes(stepsEl.value);
  const rawDur = (document.getElementById("workoutDuration")?.value || "auto").trim().toLowerCase();
  const cap = /^\d+$/.test(rawDur) ? Number(rawDur) : null;
  setPushStatus(
    cap ? `Estimated duration: ${mins}m (Limit: ${cap}m)` : `Estimated duration: ${mins}m`,
    0
  );
}

async function generateWorkout() {
  const dateInputVal = (document.getElementById("workoutDate")?.value || "").trim().slice(0, 10);
  const targetDate = /^\d{4}-\d{2}-\d{2}$/.test(dateInputVal) ? dateInputVal : getDefaultWorkoutDate();
  const targetUk = formatUkLongDate(targetDate);
  const goal = (document.getElementById("workoutGoal")?.value || "").trim();
  const rawDur = (document.getElementById("workoutDuration")?.value || "auto").trim().toLowerCase();
  const maxDurationMin = /^\d+$/.test(rawDur) ? Number(rawDur) : null;

  const existingOnDate = checkWorkoutDateConflict(targetDate);
  const hasConflict = existingOnDate.length > 0;
  const conflictNames = existingOnDate
    .map(ev => `${ev.name || "Planned Workout"}${ev.load != null ? ` (Load ${ev.load})` : ""}`)
    .join(", ");

  const latestWell = cachedWellness[cachedWellness.length - 1] || {};
  const recent7Well = cachedWellness.slice(-7);
  const latestSleep = latestMetric(cachedWellness, "sleepSecs");
  const latestHrv = latestMetric(cachedWellness, "hrv");
  const latestRhr = latestMetric(cachedWellness, "restingHR");
  const latestWeight = latestMetric(cachedWellness, "weight");
  const targetWeight = getTargetWeightForDate(targetDate);

  const lastRide = cachedRides[0] || null;
  const lastRideDate = lastRide?.date || null;
  const sameDayRides = lastRideDate ? cachedRides.filter(r => r.date === lastRideDate) : [];
  const sameDayLoad = sameDayRides.reduce((sum, r) => sum + (Number(r.load) || 0), 0);
  const sameDayMin = sameDayRides.reduce((sum, r) => sum + (Number(r.min) || 0), 0);
  const sameDayKm = sameDayRides.reduce((sum, r) => sum + (Number(r.km) || 0), 0);
  const recent7Cutoff = formatLocalIsoDate(new Date(), -6);
  const recent7Load = cachedRides
    .filter(r => r.date >= recent7Cutoff)
    .reduce((sum, r) => sum + (Number(r.load) || 0), 0);

  const adaptiveContext = {
    targetDate: targetUk,
    targetDateIso: targetDate,
    goalFocus: goal || "4-minute climbing and aerobic endurance",
    maxTotalDurationMinutes: maxDurationMin,
    ftpWatts: getAthleteFtp(),
    scheduleCheck: {
      hasExistingWorkoutOnTargetDate: hasConflict,
      existingWorkoutCount: existingOnDate.length,
      existingScheduledWorkouts: existingOnDate
    },
    readiness: {
      ctl: latestWell.ctl != null ? Math.round(latestWell.ctl) : null,
      atl: latestWell.atl != null ? Math.round(latestWell.atl) : null,
      tsb: latestWell.tsb ?? null,
      sleepLastNight: latestSleep ? formatSleep(latestSleep.val) : null,
      sleepDate: latestSleep?.date ? formatUkDate(latestSleep.date) : null,
      hrvMs: latestHrv ? Math.round(latestHrv.val) : null,
      hrvDate: latestHrv?.date ? formatUkDate(latestHrv.date) : null,
      restingHrBpm: latestRhr ? Math.round(latestRhr.val) : null,
      restingHrDate: latestRhr?.date ? formatUkDate(latestRhr.date) : null,
      weightKg: latestWeight ? Number(latestWeight.val) : null,
      projectedTargetWeightKg: targetWeight
    },
    recentLoad: {
      latestRide: lastRide ? {
        name: lastRide.name,
        date: formatUkDate(lastRide.date),
        km: Number(lastRide.km),
        min: lastRide.min,
        elevM: lastRide.elevM,
        np: lastRide.np,
        load: lastRide.load,
        ...getRideFeedback(lastRide)
      } : null,
      mostRecentRideDayTotals: lastRideDate ? {
        date: formatUkDate(lastRideDate),
        rideCount: sameDayRides.length,
        totalLoad: sameDayLoad || null,
        totalMinutes: sameDayMin,
        totalKm: Number(sameDayKm.toFixed(1))
      } : null,
      last7DaysTotalLoad: recent7Load || null,
      last7DaysWellness: recent7Well.map(w => ({
        date: formatUkShortDate(w.date),
        ctl: w.ctl != null ? Math.round(w.ctl) : null,
        atl: w.atl != null ? Math.round(w.atl) : null,
        tsb: w.tsb ?? null,
        sleepHours: w.sleepHours ?? null,
        hrv: w.hrv ?? null,
        restingHR: w.restingHR ?? null
      }))
    },
    powerCurveSummary: Array.isArray(cachedPdc) ? cachedPdc : null
  };

  const durationDirective = maxDurationMin
    ? `STRICT TIME CAP: Total workout duration MUST NOT exceed ${maxDurationMin} minutes (target ${maxDurationMin - 3} to ${maxDurationMin} minutes total INCLUDING warmup, all intervals, recoveries, and cooldown). Verify the sum of every step's minutes before responding.`
    : `DURATION: Auto — choose an appropriate total duration (typically 60–95 minutes) based on TSB, recent load, and recovery.`;

  const structureDirective = maxDurationMin && maxDurationMin <= 60
    ? `- Start with a compact 12-to-15-minute progressive warmup (e.g., 8m Z1-Z2 easy traffic roll-out + 4m Z2 steady + 2m progressive build with 2x20s spin-ups) so you still clear urban traffic without eating up the ${maxDurationMin}-minute time budget.
- End with an 8-to-10-minute easy Z1-Z2 cooldown for riding back through traffic, leaving ~${Math.max(20, maxDurationMin - 24)} minutes for the main set.`
    : `- Start with a 22-minute progressive warmup (e.g., 12m Z1-Z2 easy traffic roll-out + 6m Z2 steady + 4m progressive build with 2x30s spin-ups) so the rider clears urban traffic onto quiet roads before main intervals begin.
- End with a 15-minute easy Z1-Z2 cooldown for riding back through traffic.`;

  const prompt = `Create a structured, adaptive cycling workout in Intervals.icu workout builder syntax for ${targetUk} (API date: ${targetDate}).
Requested focus: ${adaptiveContext.goalFocus}.
${durationDirective}

ADAPTATION RULES (apply strictly based on the telemetry and schedule below):
1. Existing Calendar Conflict (${hasConflict ? "CONFLICT PRESENT" : "NONE"}): If scheduleCheck.hasExistingWorkoutOnTargetDate is true, warn clearly in a single short header line (without embedding extra minute numbers) about the existing workout(s) on ${targetUk} and adapt this session so it avoids doubling up on high intensity or excessive load.
2. Fatigue & Form (TSB / ATL / CTL): If TSB is deeply negative (e.g., below -20) or ATL is spiking sharply above CTL, trim intensity or interval count (favoring Z2/Z3 endurance or short, controlled efforts over max-effort repeats) while still respecting the ${maxDurationMin ? maxDurationMin + "-minute" : "auto"} time budget. If TSB is positive/fresh and recent load is manageable, keep or modestly progress the requested focus within the time cap.
3. Sleep, HRV & Resting HR: If sleep is short (e.g., under 6.5h), HRV is depressed relative to the week, or resting HR is elevated, scale back peak intensity and keep efforts aerobic/steady so you do not dig a deeper recovery hole.
4. Recent Ride Load: Account for all rides on the most recent ride day (including combined daily load across multiple rides) and the last 7 days' load so tomorrow's duration and intensity complement—rather than stack excessively on top of—recent fatigue.

WORKOUT STRUCTURE RULES:
${structureDirective}
- Format each step cleanly on its own line in Intervals.icu syntax (e.g., "- 10m 55% Z1-Z2" or "3x (4m 106% Z5, 3m 50% Z1)").

Telemetry & Context:
${JSON.stringify(adaptiveContext)}

Return ONLY JSON with keys "name" and "description". No markdown fences.`;

  try {
    const raw = await callGemini(prompt);
    const parsed = extractJsonObject(raw);
    const capped = enforceWorkoutTimeCap(parsed.description || "", maxDurationMin);

    if (document.getElementById("workoutName")) document.getElementById("workoutName").value = parsed.name || "Gemini Adaptive Workout";
    if (document.getElementById("workoutDate")) document.getElementById("workoutDate").value = targetDate;
    if (document.getElementById("workoutSteps")) document.getElementById("workoutSteps").value = capped.text;
    if (document.getElementById("workoutEditor")) document.getElementById("workoutEditor").style.display = "block";
    updateWorkoutDurationPreview();

    const noticeEl = document.getElementById("conflictNotice");
    if (hasConflict && noticeEl) {
      noticeEl.textContent = `Schedule check for ${targetUk}: workout already scheduled — ${conflictNames}. Session adapted to avoid doubling up.`;
    }
    showError(capped.trimmed ? `Adjusted steps to fit within ${maxDurationMin}m (${capped.actualMin}m parsed).` : "");
  } catch (err) {
    showError("Workout generation failed: " + err.message);
  }
}

async function pushWorkoutToIcu() {
  const athleteId = getEffectiveAthleteId();
  const icuKey = (localStorage.getItem("icu_key") || "").trim();
  const name = (document.getElementById("workoutName")?.value || "").trim();
  const dateStr = String(document.getElementById("workoutDate")?.value || "").trim().slice(0, 10);
  const type = document.getElementById("workoutType")?.value || "Ride";
  const description = (document.getElementById("workoutSteps")?.value || "").trim();
  if (!icuKey || !name || !dateStr || !description) {
    showError("Ensure API key, title, date, and workout steps are filled in.");
    return;
  }

  try {
    const res = await fetch(`https://intervals.icu/api/v1/athlete/${encodeURIComponent(athleteId)}/events`, {
      method: "POST",
      headers: { Authorization: "Basic " + btoa("API_KEY:" + icuKey), "Content-Type": "application/json" },
      body: JSON.stringify({ category: "WORKOUT", start_date_local: dateStr + "T00:00:00", type, name, description })
    });
    if (!res.ok) throw new Error("Push HTTP " + res.status);
    const created = await res.json().catch(() => ({}));
    const createdId = created?.id ?? await resolveEventIdOnDate(athleteId, icuKey, dateStr, name).catch(() => null);

    cachedFutureEvents = [
      ...(Array.isArray(cachedFutureEvents) ? cachedFutureEvents : []).filter(
        ev => !(ev && createdId != null && String(ev.id) === String(createdId))
      ),
      {
        id: createdId,
        date: dateStr,
        name,
        type,
        load: created?.icu_training_load != null ? Number(created.icu_training_load) : null
      }
    ];
    localStorage.setItem("icu_cached_future_events", JSON.stringify(cachedFutureEvents));
    showError("");
    renderWorkoutsPageExtras();
    renderOverviewSnapshots();
    checkWorkoutDateConflict(dateStr);
    setPushStatus(`Pushed "${name}" to ${formatUkDate(dateStr)} on Intervals.icu.`, 5000);
  } catch (err) {
    showError(err.message);
  }
}

async function generatePostRideDebrief(forceRefresh = false) {
  const metaEl = document.getElementById("postRideMeta");
  const bodyEl = document.getElementById("postRideDebriefBody");
  if (!metaEl || !bodyEl) return;
  if (!cachedRides.length) {
    bodyEl.textContent = "Sync rides to see your post-ride debrief.";
    renderPostRideRpeBox(null);
    renderLastRidePowerZones(null);
    return;
  }

  const latest = cachedRides[0];
  const fb = getRideFeedback(latest);
  const sameDayRides = cachedRides.filter(r => r.date === latest.date);
  const dayTotalLoad = sameDayRides.reduce((sum, r) => sum + (Number(r.load) || 0), 0);
  const dayTotalMin = sameDayRides.reduce((sum, r) => sum + (Number(r.min) || 0), 0);
  const dayTotalKm = sameDayRides.reduce((sum, r) => sum + (Number(r.km) || 0), 0);
  const hasMultiRides = sameDayRides.length > 1;

  const dayLoadSuffix = hasMultiRides
    ? ` • Day Total: ${dayTotalLoad || "--"} Load across ${sameDayRides.length} rides (${dayTotalKm.toFixed(1)} km / ${dayTotalMin}m)`
    : (latest.load ? ` • Load ${latest.load}` : "");

  metaEl.textContent = `${latest.name} • ${formatUkDate(latest.date)} • ${latest.km} km • ${latest.min}m${latest.np ? " • " + latest.np + "W NP" : ""}${dayLoadSuffix}`;
  renderPostRideRpeBox(latest);
  renderLastRidePowerZones(latest, forceRefresh);

  const cacheKey = `icu_debrief_${latest.id}_${sameDayRides.length}_${dayTotalLoad}_${fb.rpe || ""}_${fb.feel || ""}`;
  const cachedText = localStorage.getItem(cacheKey);
  if (!forceRefresh && cachedText) {
    bodyEl.textContent = cachedText;
    return;
  }

  const dayWellness = cachedWellness.find(w => w.date === latest.date) || cachedWellness[cachedWellness.length - 1] || null;
  const debriefPayload = {
    latestRide: {
      ...latest,
      date: formatUkDate(latest.date),
      rpe: fb.rpe,
      feelLabel: fb.feel ? FEEL_OPTIONS.find(f => f.val === fb.feel)?.label || null : null
    },
    sameDayRides: sameDayRides.map(r => {
      const rFb = getRideFeedback(r);
      return {
        ...r,
        date: formatUkDate(r.date),
        rpe: rFb.rpe,
        feelLabel: rFb.feel ? FEEL_OPTIONS.find(f => f.val === rFb.feel)?.label || null : null
      };
    }),
    sameDaySummary: {
      rideCount: sameDayRides.length,
      totalLoad: dayTotalLoad || null,
      totalMinutes: dayTotalMin,
      totalKm: Number(dayTotalKm.toFixed(1)),
      ctl: dayWellness?.ctl != null ? Math.round(dayWellness.ctl) : null,
      atl: dayWellness?.atl != null ? Math.round(dayWellness.atl) : null,
      tsb: dayWellness?.tsb ?? null
    }
  };

  try {
    const reply = await callGemini(
      `Write a plain-text post-ride debrief (no markdown asterisks, UK date format DD/MM/YYYY) with Execution Verdict, Pacing Check, and Recovery & Next Step. Factor in subjective RPE (1–10) and how it felt when provided, and account for ALL rides on that date and the combined daily load so recovery advice reflects the full day, not just the final short ride if multiple rides were done:\n${JSON.stringify(debriefPayload)}`
    );
    localStorage.setItem(cacheKey, reply);
    bodyEl.textContent = reply;
  } catch (err) {
    bodyEl.textContent = cachedText || err.message;
  }
}

function hydrateCachedData() {
  try {
    const w = localStorage.getItem("icu_cached_wellness");
    const r = localStorage.getItem("icu_cached_rides");
    const p = localStorage.getItem("icu_cached_pdc");
    const fe = localStorage.getItem("icu_cached_future_events");
    const b = localStorage.getItem("icu_cached_briefing");
    const c = localStorage.getItem("icu_cached_climb");
    const s = localStorage.getItem("icu_last_sync");
    const chatHist = localStorage.getItem("icu_coach_chat_history");
    if (w) cachedWellness = JSON.parse(w);
    if (r) cachedRides = JSON.parse(r);
    if (p) cachedPdc = JSON.parse(p);
    if (fe) cachedFutureEvents = JSON.parse(fe);
    if (chatHist) coachChatHistory = JSON.parse(chatHist);
    if (cachedWellness.length || cachedRides.length) {
      selectedIndex = cachedWellness.length ? cachedWellness.length - 1 : null;
      selectedLoadIdx = cachedWellness.length ? cachedWellness.length - 1 : null;
      renderDashboard();
      if (cachedRides[0]) {
        renderPostRideRpeBox(cachedRides[0]);
        renderLastRidePowerZones(cachedRides[0], false);
      }
    }
    if (b && document.getElementById("coachOutput")) document.getElementById("coachOutput").textContent = b;
    renderCoachChatThread();
    if (c) {
      const parsedC = JSON.parse(c);
      if (parsedC.report) {
        activeClimbReport = parsedC.report;
        activeClimbIdx = 0;
        if (parsedC.report.climbs?.length) {
          renderClimbSummaryPills(parsedC.report.climbs, 0);
        } else if (document.getElementById("climbSummaryBox")) {
          document.getElementById("climbSummaryBox").innerHTML = parsedC.pills || "";
        }
      } else if (document.getElementById("climbSummaryBox")) {
        document.getElementById("climbSummaryBox").innerHTML = parsedC.pills || "";
      }
      if (document.getElementById("climbOutput")) document.getElementById("climbOutput").textContent = parsedC.text || "";
      if (parsedC.plot) activeClimbPlot = parsedC.plot;
    }
    if (s && document.getElementById("statusText")) document.getElementById("statusText").textContent = `Cached ${formatUkDate(s)}`;
  } catch (_) {}
}

function initApp() {
  const athleteEl = document.getElementById("athleteIdInput");
  const icuEl = document.getElementById("icuKeyInput");
  const gemEl = document.getElementById("geminiKeyInput");
  if (athleteEl) athleteEl.value = localStorage.getItem("icu_athlete") || "i304327";
  if (icuEl) icuEl.value = localStorage.getItem("icu_key") || "";
  if (gemEl) gemEl.value = localStorage.getItem("gemini_key") || "";
  hydrateCachedData();
  renderMallorcaPlanCard();
  renderNutritionPlanCard();
  renderWorkoutsPageExtras();
  renderRidesSummary();
  renderOverviewSnapshots();
  renderCoachChatThread();

  const customQEl = document.getElementById("customQuestion");
  if (customQEl && !customQEl.dataset.enterBound) {
    customQEl.dataset.enterBound = "1";
    customQEl.addEventListener("keydown", e => {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        runGemini();
      }
    });
  }

  const workoutDateEl = document.getElementById("workoutDate");
  if (workoutDateEl) {
    workoutDateEl.value = getDefaultWorkoutDate();
    if (!workoutDateEl.dataset.conflictBound) {
      workoutDateEl.dataset.conflictBound = "1";
      const onDateChange = () => checkWorkoutDateConflict(workoutDateEl.value);
      workoutDateEl.addEventListener("change", onDateChange);
      workoutDateEl.addEventListener("input", onDateChange);
    }
    checkWorkoutDateConflict(workoutDateEl.value);
  }
  const workoutStepsEl = document.getElementById("workoutSteps");
  if (workoutStepsEl && !workoutStepsEl.dataset.stepsDurBound) {
    workoutStepsEl.dataset.stepsDurBound = "1";
    workoutStepsEl.addEventListener("input", updateWorkoutDurationPreview);
  }
  const workoutDurEl = document.getElementById("workoutDuration");
  if (workoutDurEl && !workoutDurEl.dataset.durCapBound) {
    workoutDurEl.dataset.durCapBound = "1";
    workoutDurEl.addEventListener("change", updateWorkoutDurationPreview);
  }
  setChartMode("load");
  drawDailyLoadChart();

  const trendCanvas = document.getElementById("trendCanvas");
  if (trendCanvas && !trendCanvas.dataset.bound) {
    trendCanvas.dataset.bound = "1";
    trendCanvas.addEventListener("click", e => handleCanvasTouch(e.clientX));
    trendCanvas.addEventListener("touchmove", e => e.touches.length && handleCanvasTouch(e.touches[0].clientX), { passive: true });
  }

  const loadCanvas = document.getElementById("dailyLoadCanvas");
  if (loadCanvas && !loadCanvas.dataset.bound) {
    loadCanvas.dataset.bound = "1";
    loadCanvas.addEventListener("click", e => handleLoadCanvasTouch(e.clientX));
    loadCanvas.addEventListener("touchmove", e => e.touches.length && handleLoadCanvasTouch(e.touches[0].clientX), { passive: true });
  }

  if (!localStorage.getItem("icu_key") || !localStorage.getItem("gemini_key")) {
    document.getElementById("settingsPanel")?.classList.add("open");
    const coachOut = document.getElementById("coachOutput");
    if (coachOut && !localStorage.getItem("icu_cached_briefing")) {
      coachOut.textContent = "Tap Keys above to enter your Intervals.icu and Gemini API keys.";
    }
    generatePostRideDebrief(false);
  } else {
    syncAll(false);
  }
}

function bootDashboard() {
  if (hasBooted) return;
  hasBooted = true;
  initApp();
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", bootDashboard);
} else {
  bootDashboard();
}
