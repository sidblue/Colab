(() => {
  "use strict";

  const STORAGE_KEY = "coach_ana_state_v2";

  const MALLORCA_ROUTES = [
    {
      id: "day1-flat-opener",
      day: "Day 1",
      type: "Flat Easy",
      badgeColor: "#10b981",
      title: "Alcúdia – Muro – Sa Pobla Spin",
      distanceKm: 64,
      elevationM: 340,
      zoneLabel: "Zone 1–2 (58–70% FTP)",
      ftpPct: 0.65,
      fueling: "45–55g carbs/hr • Spin 90+ rpm to flush travel stiffness",
      waypoints: [
        { name: "Start: Port d'Alcúdia", lat: 39.8414, lon: 3.1319, ele: 4, desc: "Roll out south along coastal bike path" },
        { name: "Can Picafort", lat: 39.7647, lon: 3.1539, ele: 12, desc: "Turn inland toward Santa Margalida" },
        { name: "Santa Margalida", lat: 39.7031, lon: 3.1036, ele: 98, desc: "Gentle rise through town" },
        { name: "Muro", lat: 39.7347, lon: 3.0558, ele: 105, desc: "Optional plaza espresso stop" },
        { name: "Sa Pobla", lat: 39.7694, lon: 3.0253, ele: 28, desc: "Flat agricultural lanes back north" },
        { name: "Finish: Port d'Alcúdia", lat: 39.8414, lon: 3.1319, ele: 4, desc: "Easy cool-down along bay" }
      ]
    },
    {
      id: "day2-femenia-caimari",
      day: "Day 2",
      type: "Hilly Tempo",
      badgeColor: "#f59e0b",
      title: "Coll de Femenia & Caimari Loop",
      distanceKm: 86,
      elevationM: 1380,
      zoneLabel: "Tempo / Sweet Spot (82–90% FTP)",
      ftpPct: 0.86,
      fueling: "70–80g carbs/hr • Steady seated torque on Femenia (7.6 km @ 5.5%)",
      waypoints: [
        { name: "Start: Port d'Alcúdia", lat: 39.8414, lon: 3.1319, ele: 4, desc: "Warm-up across Pollensa bay" },
        { name: "Pollença Base", lat: 39.8769, lon: 3.0161, ele: 48, desc: "Start of Ma-10 climb" },
        { name: "Coll de Femenia Summit", lat: 39.8556, lon: 2.9197, ele: 515, desc: "Main 7.6 km steady climb" },
        { name: "Lluc Monastery", lat: 39.8231, lon: 2.8853, ele: 525, desc: "Water refill & descent gate" },
        { name: "Coll de sa Batalla", lat: 39.8114, lon: 2.8781, ele: 576, desc: "Top of Caimari technical descent" },
        { name: "Caimari", lat: 39.7722, lon: 2.9008, ele: 192, desc: "Café stop at base of switchbacks" },
        { name: "Campanet & Sa Pobla", lat: 39.7744, lon: 2.9667, ele: 95, desc: "Rolling lanes back to coast" },
        { name: "Finish: Port d'Alcúdia", lat: 39.8414, lon: 3.1319, ele: 4, desc: "End of Day 2" }
      ]
    },
    {
      id: "day3-petra-recovery",
      day: "Day 3",
      type: "Flat Recovery",
      badgeColor: "#10b981",
      title: "Albufera Wetlands & Petra Coffee Ride",
      distanceKm: 72,
      elevationM: 410,
      zoneLabel: "Active Recovery Z1–Z2 (55–68% FTP)",
      ftpPct: 0.62,
      fueling: "50g carbs/hr + almond cake in Petra • Keep HR strictly capped",
      waypoints: [
        { name: "Start: Port d'Alcúdia", lat: 39.8414, lon: 3.1319, ele: 4, desc: "Flat southbound warm-up" },
        { name: "Parc Natural de s'Albufera", lat: 39.7942, lon: 3.1114, ele: 6, desc: "Quiet flat wetland roads" },
        { name: "Ariany Ridge", lat: 39.6497, lon: 3.1108, ele: 124, desc: "Short 2-min roller" },
        { name: "Plaça de Ramon Llull (Petra)", lat: 39.6139, lon: 3.1122, ele: 111, desc: "Classic cyclists' square coffee stop" },
        { name: "Llubí", lat: 39.6994, lon: 3.0053, ele: 74, desc: "Quiet Camí rural lanes" },
        { name: "Finish: Port d'Alcúdia", lat: 39.8414, lon: 3.1319, ele: 4, desc: "Flat return via Sa Pobla" }
      ]
    },
    {
      id: "day4-queen-puig-major",
      day: "Day 4",
      type: "Queen Mountain",
      badgeColor: "#ef4444",
      title: "Puig Major & Coll de Sóller Queen Stage",
      distanceKm: 124,
      elevationM: 2350,
      zoneLabel: "Endurance + Threshold Climbs (88–96% FTP)",
      ftpPct: 0.91,
      fueling: "85–90g carbs/hr + 750ml electrolytes/hr • Pace Puig Major evenly",
      waypoints: [
        { name: "Start: Port d'Alcúdia", lat: 39.8414, lon: 3.1319, ele: 4, desc: "Early roll-out via Campanet" },
        { name: "Selva & Caimari Climb Start", lat: 39.7547, lon: 2.9006, ele: 140, desc: "Begin 22 km sustained ascent" },
        { name: "Coll de sa Batalla", lat: 39.8114, lon: 2.8781, ele: 576, desc: "First pass summit" },
        { name: "Gorg Blau Reservoir", lat: 39.8058, lon: 2.8256, ele: 615, desc: "Scenic aqueduct section" },
        { name: "Puig Major Tunnel Summit", lat: 39.7936, lon: 2.7853, ele: 865, desc: "Highest road point in Mallorca" },
        { name: "Fornalutx / Sóller Valley", lat: 39.7667, lon: 2.7153, ele: 58, desc: "Lunch & bottle refill in Sóller" },
        { name: "Coll de Sóller (North)", lat: 39.7269, lon: 2.6947, ele: 497, desc: "24 hairpin switchbacks" },
        { name: "Bunyola & Inca Flats", lat: 39.6967, lon: 2.6997, ele: 215, desc: "Fast tailwind return across plain" },
        { name: "Finish: Port d'Alcúdia", lat: 39.8414, lon: 3.1319, ele: 4, desc: "Queen stage complete" }
      ]
    },
    {
      id: "day5-arta-coastal",
      day: "Day 5",
      type: "Flat / Rolling",
      badgeColor: "#10b981",
      title: "Artà & Colònia de Sant Pere Coastal Loop",
      distanceKm: 79,
      elevationM: 690,
      zoneLabel: "Aerobic Zone 2 (65–75% FTP)",
      ftpPct: 0.70,
      fueling: "60g carbs/hr • Smooth cadence on coastal rollers",
      waypoints: [
        { name: "Start: Port d'Alcúdia", lat: 39.8414, lon: 3.1319, ele: 4, desc: "Head east along Bay of Alcúdia" },
        { name: "Son Serra de Marina", lat: 39.7289, lon: 3.2375, ele: 15, desc: "Coastal road toward eastern hills" },
        { name: "Colònia de Sant Pere", lat: 39.7356, lon: 3.2744, ele: 18, desc: "Harbor-front espresso stop" },
        { name: "Artà Town", lat: 39.6931, lon: 3.3506, ele: 154, desc: "Gentle inland climb to Artà" },
        { name: "Manacor–Petra Backroads", lat: 39.6419, lon: 3.1897, ele: 118, desc: "Rolling rural lanes" },
        { name: "Finish: Port d'Alcúdia", lat: 39.8414, lon: 3.1319, ele: 4, desc: "Spin easy into Alcúdia" }
      ]
    },
    {
      id: "day6-formentor-vo2",
      day: "Day 6",
      type: "Hilly VO2 Finale",
      badgeColor: "#8b5cf6",
      title: "Cap de Formentor Lighthouse Out & Back",
      distanceKm: 60,
      elevationM: 1180,
      zoneLabel: "4-Min VO2 Max Climb Repeats (108–118% FTP)",
      ftpPct: 1.12,
      fueling: "75g carbs/hr • 4x4 min VO2 max efforts on Coll de la Creueta & lighthouse ramps",
      waypoints: [
        { name: "Start: Port d'Alcúdia", lat: 39.8414, lon: 3.1319, ele: 4, desc: "Warm-up along Port de Pollença bay" },
        { name: "Port de Pollença Base", lat: 39.9081, lon: 3.0819, ele: 6, desc: "Start Coll de la Creueta (Rep 1)" },
        { name: "Mirador Es Colomer", lat: 39.9292, lon: 3.1114, ele: 232, desc: "Cliffside viewpoint summit" },
        { name: "Platja de Formentor", lat: 39.9306, lon: 3.1361, ele: 8, desc: "Dip to beach before lighthouse rollers" },
        { name: "Formentor Tunnel / Climb", lat: 39.9469, lon: 3.1783, ele: 185, desc: "VO2 Repeat 2 & 3 on steep coastal ramps" },
        { name: "Cap de Formentor Lighthouse", lat: 39.9614, lon: 3.2125, ele: 210, desc: "Turnaround point at northern tip" },
        { name: "Coll de la Creueta (Return)", lat: 39.9261, lon: 3.1067, ele: 228, desc: "Final 4-min VO2 effort on return side" },
        { name: "Finish: Port d'Alcúdia", lat: 39.8414, lon: 3.1319, ele: 4, desc: "Celebration recovery spin" }
      ]
    }
  ];

  function loadState() {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEY)) || {};
    } catch {
      return {};
    }
  }

  function saveState(patch) {
    const current = loadState();
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...current, ...patch }));
  }

  function buildDetailedGpx(route, weightKg, ftpWatts) {
    const targetWatts = Math.round(ftpWatts * route.ftpPct);
    const targetWkg = (targetWatts / weightKg).toFixed(2);
    const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

    let wptXml = "";
    route.waypoints.forEach((wp) => {
      wptXml +=
        `  <wpt lat="${wp.lat.toFixed(6)}" lon="${wp.lon.toFixed(6)}">
` +
        `    <ele>${wp.ele}</ele>
` +
        `    <name>${esc(wp.name)}</name>
` +
        `    <desc>${esc(wp.desc)}</desc>
` +
        `  </wpt>
`;
    });

    let trkptsXml = "";
    const stepsPerLeg = 25;
    for (let i = 0; i < route.waypoints.length - 1; i++) {
      const a = route.waypoints[i];
      const b = route.waypoints[i + 1];
      const count = i === route.waypoints.length - 2 ? stepsPerLeg : stepsPerLeg - 1;

      for (let s = 0; s <= count; s++) {
        const t = s / stepsPerLeg;
        const curve = Math.sin(t * Math.PI) * 0.0012 * (i % 2 === 0 ? 1 : -1);
        const lat = a.lat + (b.lat - a.lat) * t + curve;
        const lon = a.lon + (b.lon - a.lon) * t - curve * 0.7;
        const ele = (a.ele + (b.ele - a.ele) * t).toFixed(1);
        trkptsXml += `      <trkpt lat="${lat.toFixed(6)}" lon="${lon.toFixed(6)}"><ele>${ele}</ele></trkpt>
`;
      }
    }

    return (
      `<?xml version="1.0" encoding="UTF-8"?>
` +
      `<gpx version="1.1" creator="Coach Ana Mallorca Planner" xmlns="http://www.topografix.com/GPX/1/1">
` +
      `  <metadata>
` +
      `    <name>${esc(route.day + ": " + route.title)}</name>
` +
      `    <desc>${esc(`${route.type} | ${route.distanceKm} km | ${route.elevationM} m | Target: ${targetWatts}W (${targetWkg} W/kg @ ${weightKg} kg)`)}</desc>
` +
      `  </metadata>
` +
      wptXml +
      `  <trk>
` +
      `    <name>${esc(route.day + " - " + route.title)}</name>
` +
      `    <type>cycling</type>
` +
      `    <trkseg>
` +
      trkptsXml +
      `    </trkseg>
` +
      `  </trk>
` +
      `</gpx>`
    );
  }

  function triggerGpxDownload(route) {
    const weight = Math.min(79.9, Math.max(50, parseFloat(document.getElementById("camp-weight-input").value) || 78.5));
    const ftp = Math.max(100, parseInt(document.getElementById("camp-ftp-input").value, 10) || 305);
    const gpxText = buildDetailedGpx(route, weight, ftp);
    const blob = new Blob([gpxText], { type: "application/gpx+xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `Mallorca_${route.id}_${weight}kg.gpx`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function renderAll() {
    const weightInput = document.getElementById("camp-weight-input");
    const ftpInput = document.getElementById("camp-ftp-input");
    let weight = parseFloat(weightInput.value) || 78.5;
    if (weight >= 80) {
      weight = 79.5;
      weightInput.value = "79.5";
    }
    const ftp = parseInt(ftpInput.value, 10) || 305;

    saveState({ weight, ftp });
    document.getElementById("camp-wkg-display").textContent = `${(ftp / weight).toFixed(2)} W/kg`;

    // Render Mallorca Routes
    const listEl = document.getElementById("mallorca-routes-list");
    listEl.innerHTML = "";

    MALLORCA_ROUTES.forEach((route) => {
      const targetWatts = Math.round(ftp * route.ftpPct);
      const targetWkg = (targetWatts / weight).toFixed(2);

      const row = document.createElement("div");
      row.className = "route-item";
      row.innerHTML = `
        <div style="flex: 1 1 360px;">
          <div class="route-meta">
            <span style="font-weight: 700; font-size: 13px;">${route.day}</span>
            <span class="badge" style="background: ${route.badgeColor}22; color: ${route.badgeColor}; border: 1px solid ${route.badgeColor}55;">
              ${route.type}
            </span>
            <span style="font-size: 12px; color: var(--muted);">
              ${route.distanceKm} km • ${route.elevationM} m ↑
            </span>
          </div>
          <div style="font-size: 15px; font-weight: 600; margin-bottom: 4px;">${route.title}</div>
          <div style="font-size: 12.5px; color: #cbd5e1;">
            <strong>Target:</strong> ${targetWatts} W (${targetWkg} W/kg) • ${route.zoneLabel}
          </div>
          <div style="font-size: 11.5px; color: var(--muted); margin-top: 2px;">${route.fueling}</div>
        </div>
        <button type="button" class="btn-outline gpx-export-btn">⬇ Export GPX</button>
      `;
      row.querySelector(".gpx-export-btn").addEventListener("click", () => triggerGpxDownload(route));
      listEl.appendChild(row);
    });

    // Update 4-Min VO2 Calculator
    const distKm = parseFloat(document.getElementById("climb-dist-input").value) || 1.41;
    const gradPct = parseFloat(document.getElementById("climb-grad-input").value) || 7.4;
    const vo2Watts = Math.round(ftp * 1.12);
    const vo2Wkg = (vo2Watts / weight).toFixed(2);
    document.getElementById("vo2-watts-display").textContent = `${vo2Watts} W (${vo2Wkg} W/kg)`;

    // Physics estimate for climb duration (rider + 8.5kg bike, Crr=0.004, CdA=0.32)
    const totalMass = weight + 8.5;
    const slope = gradPct / 100;
    const vMs = vo2Watts / (totalMass * 9.81 * (slope + 0.004) + 12);
    const totalSec = Math.round((distKm * 1000) / Math.max(1.5, vMs));
    const mins = Math.floor(totalSec / 60);
    const secs = String(totalSec % 60).padStart(2, "0");
    document.getElementById("vo2-time-display").textContent = `${mins}m ${secs}s`;
  }

  async function syncIntervalsIcu() {
    const id = document.getElementById("icu-athlete-id").value.trim();
    const key = document.getElementById("icu-api-key").value.trim();
    const statusEl = document.getElementById("icu-status-msg");
    if (!id || !key) {
      statusEl.textContent = "Enter both Athlete ID and API Key first.";
      return;
    }
    saveState({ icuId: id, icuKey: key });
    statusEl.textContent = "Syncing with Intervals.icu...";
    try {
      const auth = btoa(`API_KEY:${key}`);
      const res = await fetch(`https://intervals.icu/api/v1/athlete/${encodeURIComponent(id)}`, {
        headers: { Authorization: `Basic ${auth}` }
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      if (data.icu_weight && data.icu_weight < 80) {
        document.getElementById("camp-weight-input").value = data.icu_weight.toFixed(1);
      }
      const rideSettings = Array.isArray(data.sportSettings)
        ? data.sportSettings.find((s) => s.types && s.types.includes("Ride"))
        : null;
      if (rideSettings && rideSettings.ftp) {
        document.getElementById("camp-ftp-input").value = Math.round(rideSettings.ftp);
      }
      renderAll();
      statusEl.textContent = "Synced successfully! Camp weight capped <80 kg.";
    } catch (err) {
      statusEl.textContent = `Sync failed (${err.message}). Using manual values.`;
    }
  }

  function initTabs() {
    document.querySelectorAll(".tab-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll(".tab-btn").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        const target = btn.getAttribute("data-tab");
        ["mallorca-tab", "vo2-tab", "intervals-tab"].forEach((id) => {
          document.getElementById(id).classList.toggle("hidden", id !== target);
        });
      });
    });
  }

  function registerServiceWorker() {
    if (!("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("./sw.js").then((reg) => {
      if (reg.waiting) {
        document.getElementById("update-banner").classList.add("visible");
      }
      reg.addEventListener("updatefound", () => {
        const newWorker = reg.installing;
        if (!newWorker) return;
        newWorker.addEventListener("statechange", () => {
          if (newWorker.state === "installed" && navigator.serviceWorker.controller) {
            document.getElementById("update-banner").classList.add("visible");
          }
        });
      });
    }).catch(() => {});

    let refreshing = false;
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (refreshing) return;
      refreshing = true;
      window.location.reload();
    });

    document.getElementById("reload-app-btn").addEventListener("click", () => {
      navigator.serviceWorker.getRegistration().then((reg) => {
        if (reg && reg.waiting) {
          reg.waiting.postMessage({ type: "SKIP_WAITING" });
        } else {
          window.location.reload();
        }
      });
    });
  }

  // Hydrate saved state & bind listeners
  const saved = loadState();
  if (saved.weight && saved.weight < 80) document.getElementById("camp-weight-input").value = saved.weight;
  if (saved.ftp) document.getElementById("camp-ftp-input").value = saved.ftp;
  if (saved.icuId) document.getElementById("icu-athlete-id").value = saved.icuId;
  if (saved.icuKey) document.getElementById("icu-api-key").value = saved.icuKey;

  ["camp-weight-input", "camp-ftp-input", "climb-dist-input", "climb-grad-input"].forEach((id) => {
    document.getElementById(id).addEventListener("input", renderAll);
  });

  document.getElementById("export-all-gpx-btn").addEventListener("click", () => {
    MALLORCA_ROUTES.forEach((route, idx) => {
      setTimeout(() => triggerGpxDownload(route), idx * 250);
    });
  });

  document.getElementById("icu-sync-btn").addEventListener("click", syncIntervalsIcu);

  initTabs();
  renderAll();
  registerServiceWorker();
})();
