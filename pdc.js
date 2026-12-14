let simPreset = "sacalobra", simWeightKg = null, simWatts = null, showAllTimePdc = true;
let customClimbKm = 8.0, customClimbElevM = 500;
let showAddClimbDrawer = false;
let userClimbs = {};

try {
  const savedClimbs = localStorage.getItem("icu_user_climbs");
  if (savedClimbs) userClimbs = JSON.parse(savedClimbs) || {};
} catch (_) {}

const CLIMB_PRESETS = {
  sacalobra: {
    label: "Sa Calobra (Mallorca)",
    title: "Sa Calobra (Coll dels Reis)",
    sub: "9.50 km • 7.0% avg (668m gain)",
    dist: 9500,
    grade: 7.0,
    powerMode: "20m",
    goalSec: 2100,
    goalLabel: "Sub-35:00 Target"
  },
  puigmajor: {
    label: "Puig Major via Sóller (Mallorca)",
    title: "Puig Major (from Sóller)",
    sub: "14.40 km • 5.7% avg (815m gain)",
    dist: 14400,
    grade: 5.7,
    powerMode: "20m",
    goalSec: 2880,
    goalLabel: "Sub-48:00 Target"
  },
  femenia: {
    label: "Coll de Femenia (Mallorca)",
    title: "Coll de Femenia (from Pollença)",
    sub: "7.20 km • 5.7% avg (416m gain)",
    dist: 7200,
    grade: 5.7,
    powerMode: "20m",
    goalSec: 1380,
    goalLabel: "Sub-23:00 Target"
  },
  collsoller: {
    label: "Coll de Sóller (Mallorca)",
    title: "Coll de Sóller (North / Bunyola)",
    sub: "8.90 km • 5.3% avg (473m gain)",
    dist: 8900,
    grade: 5.3,
    powerMode: "20m",
    goalSec: 1620,
    goalLabel: "Sub-27:00 Target"
  },
  formentor: {
    label: "Cap de Formentor (Mallorca)",
    title: "Cap de Formentor Lighthouse",
    sub: "10.80 km • 2.9% avg (309m gain)",
    dist: 10800,
    grade: 2.9,
    powerMode: "20m",
    goalSec: 1500,
    goalLabel: "Sub-25:00 Target"
  },
  alpedhuez: {
    label: "Alpe d'Huez (21 Hairpins)",
    title: "Alpe d'Huez (21 Hairpins)",
    sub: "13.80 km • 8.1% avg (1071m gain)",
    dist: 13800,
    grade: 8.1,
    powerMode: "20m",
    goalSec: 3300,
    goalLabel: "Sub-55:00 Target"
  },
  ventoux: {
    label: "Mont Ventoux via Bédoin",
    title: "Mont Ventoux (from Bédoin)",
    sub: "21.40 km • 7.4% avg (1639m gain)",
    dist: 21400,
    grade: 7.4,
    powerMode: "20m",
    goalSec: 5400,
    goalLabel: "Sub-1:30:00 Target"
  },
  tourmalet: {
    label: "Col du Tourmalet (Luz)",
    title: "Col du Tourmalet (Luz-St-Sauveur)",
    sub: "19.00 km • 7.4% avg (1404m gain)",
    dist: 19000,
    grade: 7.4,
    powerMode: "20m",
    goalSec: 4680,
    goalLabel: "Sub-1:18:00 Target"
  },
  stelvio: {
    label: "Passo dello Stelvio (Prato)",
    title: "Passo dello Stelvio (from Prato)",
    sub: "24.30 km • 7.4% avg (1808m gain)",
    dist: 24300,
    grade: 7.4,
    powerMode: "20m",
    goalSec: 6300,
    goalLabel: "Sub-1:45:00 Target"
  },
  brockley: {
    label: "Brockley to Tall Pine Sign (Local)",
    title: "Brockley Combe to Tall Pine Sign",
    sub: "3.30 km • 5.5% avg (181m gain)",
    dist: 3300,
    grade: 5.5,
    powerMode: "20m",
    goalSec: 600,
    goalLabel: "Sub-10:00 Target"
  },
  cheddargorge: {
    label: "Cheddar Gorge (Local)",
    title: "Cheddar Gorge",
    sub: "4.20 km • 4.0% avg (168m gain)",
    dist: 4200,
    grade: 4.0,
    powerMode: "20m",
    goalSec: 720,
    goalLabel: "Sub-12:00 Target"
  },
  local4m: {
    label: "Blackhorse Hill (4-Min Hill)",
    title: "Local 4-Min Benchmark",
    sub: "1.41 km • 7.4% avg (104m gain)",
    dist: 1410,
    grade: 7.4,
    powerMode: "4m",
    goalSec: 240,
    goalLabel: "Sub-4:00 Target"
  },
  custom: {
    label: "Quick Custom Scratchpad...",
    title: "Custom Climb",
    sub: "Custom distance & elevation",
    dist: 8000,
    grade: 6.3,
    powerMode: "20m",
    goalSec: 1800,
    goalLabel: "Sub-30:00 Target"
  }
};

function safeEscapeHtml(str) {
  if (typeof escapeHtml === "function") return escapeHtml(str);
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function getAllClimbPresets() {
  const merged = {};
  Object.entries(CLIMB_PRESETS).forEach(([k, v]) => {
    if (k !== "custom") merged[k] = v;
  });
  Object.entries(userClimbs).forEach(([k, v]) => {
    if (v && typeof v === "object") merged[k] = { ...v, isUserSaved: true };
  });
  merged.custom = CLIMB_PRESETS.custom;
  return merged;
}

function getActiveClimbConfig(p4, p20) {
  const base4m = p4 || 340;
  const base20m = Math.round((p20 || 225) * 0.96);

  if (simPreset === "custom") {
    const distM = Math.max(200, Math.round(customClimbKm * 1000));
    const grade = distM > 0 ? Number(((customClimbElevM / distM) * 100).toFixed(1)) : 6.0;
    return {
      title: "Custom Climb",
      sub: `${customClimbKm.toFixed(2)} km • ${grade}% avg (${Math.round(customClimbElevM)}m gain)`,
      dist: distM,
      grade,
      baseW: base20m,
      goalSec: 1800,
      goalLabel: "Target 30:00"
    };
  }

  const allPresets = getAllClimbPresets();
  const preset = allPresets[simPreset] || CLIMB_PRESETS.sacalobra;
  return {
    title: preset.title,
    sub: preset.sub,
    dist: preset.dist,
    grade: preset.grade,
    baseW: preset.powerMode === "4m" ? base4m : base20m,
    goalSec: preset.goalSec,
    goalLabel: preset.goalLabel,
    isUserSaved: !!preset.isUserSaved
  };
}

function toggleAddClimbDrawer() {
  showAddClimbDrawer = !showAddClimbDrawer;
  renderClimbSimulator();
}

async function importClimbViaGemini() {
  const query = (document.getElementById("importClimbQuery")?.value || "").trim();
  const statusEl = document.getElementById("importClimbStatus");
  if (!query) {
    if (statusEl) statusEl.textContent = "Enter a climb or road name first.";
    return;
  }
  if (typeof callGemini !== "function") {
    if (statusEl) statusEl.textContent = "Gemini helper unavailable.";
    return;
  }

  if (statusEl) statusEl.textContent = `Looking up "${query}"...`;
  const prompt = `Look up the cycling climb stats for: "${query}".
Return ONLY valid JSON (no markdown fences) with these exact keys:
{
  "name": "Clean climb name",
  "region": "Short region or town (e.g. Bristol, Mallorca, Alps)",
  "distanceKm": 4.2,
  "elevationGainM": 180,
  "avgGradePct": 4.3,
  "targetMinutes": 12
}
Use accurate cycling segment data.`;

  try {
    let raw = await callGemini(prompt);
    raw = String(raw || "").replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();
    const data = JSON.parse(raw);

    const nameEl = document.getElementById("newClimbName");
    const kmEl = document.getElementById("newClimbKm");
    const elevEl = document.getElementById("newClimbElev");
    const gradeEl = document.getElementById("newClimbGrade");
    const targetEl = document.getElementById("newClimbTargetMin");

    const cleanTitle = data.region ? `${data.name} (${data.region})` : (data.name || query);
    if (nameEl) nameEl.value = cleanTitle;
    if (kmEl && Number(data.distanceKm) > 0) kmEl.value = Number(data.distanceKm).toFixed(2);
    if (elevEl && Number(data.elevationGainM) >= 0) elevEl.value = Math.round(Number(data.elevationGainM));
    if (gradeEl && Number(data.avgGradePct) > 0) gradeEl.value = Number(data.avgGradePct).toFixed(1);
    if (targetEl && Number(data.targetMinutes) > 0) targetEl.value = Math.max(1, Math.round(Number(data.targetMinutes)));

    if (statusEl) statusEl.textContent = "Imported — review numbers below and tap Save Climb.";
  } catch (err) {
    if (statusEl) statusEl.textContent = "Lookup failed: " + err.message;
  }
}

function saveNewUserClimb() {
  const name = (document.getElementById("newClimbName")?.value || "").trim();
  const km = parseFloat(document.getElementById("newClimbKm")?.value);
  const elevM = parseFloat(document.getElementById("newClimbElev")?.value);
  let grade = parseFloat(document.getElementById("newClimbGrade")?.value);
  const targetMin = parseFloat(document.getElementById("newClimbTargetMin")?.value);
  const statusEl = document.getElementById("importClimbStatus");

  if (!name || isNaN(km) || km <= 0 || isNaN(elevM) || elevM < 0) {
    if (statusEl) statusEl.textContent = "Please fill in a valid name, distance (km), and elevation (m).";
    return;
  }

  const distM = Math.round(km * 1000);
  if (isNaN(grade) || grade <= 0) {
    grade = Number(((elevM / distM) * 100).toFixed(1));
  }
  const goalSec = !isNaN(targetMin) && targetMin > 0 ? Math.round(targetMin * 60) : Math.round(distM / 4.2);
  const goalStr = fmtClimbClock(goalSec);

  const id = "user_" + Date.now();
  userClimbs[id] = {
    label: name,
    title: name,
    sub: `${km.toFixed(2)} km • ${grade.toFixed(1)}% avg (${Math.round(elevM)}m gain)`,
    dist: distM,
    grade: Number(grade.toFixed(1)),
    powerMode: distM <= 1800 ? "4m" : "20m",
    goalSec,
    goalLabel: `Sub-${goalStr} Target`
  };

  localStorage.setItem("icu_user_climbs", JSON.stringify(userClimbs));
  showAddClimbDrawer = false;
  setSimPreset(id);
}

function deleteCurrentUserClimb() {
  if (!userClimbs[simPreset]) return;
  delete userClimbs[simPreset];
  localStorage.setItem("icu_user_climbs", JSON.stringify(userClimbs));
  setSimPreset("sacalobra");
}

function parsePowerCurves(raw) {
  const list = Array.isArray(raw) ? raw : (raw?.list || []);
  const targets = [
    { sec: 5, label: "5s", tag: "Sprint" },
    { sec: 60, label: "1m", tag: "Punch" },
    { sec: 240, label: "4m", tag: "Climb" },
    { sec: 1200, label: "20m", tag: "Threshold" }
  ];
  const extractCurve = (curveObj) => {
    if (!curveObj) return {};
    const secs = curveObj.secs || [];
    const watts = curveObj.watts || curveObj.values || curveObj.bb || [];
    const out = {};
    targets.forEach(t => {
      if (secs.length) {
        const idx = secs.indexOf(t.sec);
        if (idx !== -1 && watts[idx] != null) out[t.sec] = Math.round(watts[idx]);
      } else if (Array.isArray(watts)) {
        if (watts.length > t.sec && typeof watts[t.sec] === "number") out[t.sec] = Math.round(watts[t.sec]);
        else if (watts.length > t.sec - 1 && typeof watts[t.sec - 1] === "number") out[t.sec] = Math.round(watts[t.sec - 1]);
      }
    });
    return out;
  };
  const c42 = extractCurve(list[0]);
  const cAll = extractCurve(list[1] || list[0]);
  return targets.map(t => ({ ...t, w42: c42[t.sec] || null, wAll: cAll[t.sec] || null }));
}

async function fetchPowerCurves(athleteId, headers) {
  const urls = [
    `https://intervals.icu/api/v1/athlete/${encodeURIComponent(athleteId)}/power-curves.json?curves=r.42d,r.all&type=Ride`,
    `https://intervals.icu/api/v1/athlete/${encodeURIComponent(athleteId)}/power-curves.json?curves=42d,0&type=Ride`,
    `https://intervals.icu/api/v1/athlete/${encodeURIComponent(athleteId)}/power-curves?curves=42d,all&type=Ride`
  ];
  for (const url of urls) {
    try {
      const res = await fetch(url, { headers });
      if (!res.ok) { pdcStatusMsg = `Power curve HTTP ${res.status}`; continue; }
      const parsed = parsePowerCurves(await res.json());
      if (parsed.some(d => d.w42 || d.wAll)) { pdcStatusMsg = ""; return parsed; }
      pdcStatusMsg = "No power curve points returned";
    } catch (e) { pdcStatusMsg = e.message; }
  }
  return null;
}

function solveClimbSeconds(distM, gradePct, riderKg, watts) {
  const totalKg = riderKg + 8.5;
  const g = 9.80665, slope = gradePct / 100, crr = 0.004, cda = 0.34, rho = 1.2;
  const fGrav = totalKg * g * Math.sin(Math.atan(slope));
  const fRoll = totalKg * g * Math.cos(Math.atan(slope)) * crr;
  let v = 4.0;
  for (let i = 0; i < 30; i++) {
    const fAero = 0.5 * rho * cda * v * v;
    const pEst = ((fGrav + fRoll + fAero) * v) / 0.975;
    const dPdV = (fGrav + fRoll + 3 * fAero) / 0.975;
    v = Math.max(1.0, v - (pEst - watts) / dPdV);
  }
  return Math.round(distM / v);
}

function fmtClimbClock(sec) {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  return `${m}:${String(s).padStart(2, "0")}`;
}

function setSimPreset(preset) {
  simPreset = preset;
  const p4 = Array.isArray(cachedPdc) ? (cachedPdc.find(d => d.sec === 240)?.w42 || 340) : 340;
  const p20 = Array.isArray(cachedPdc) ? (cachedPdc.find(d => d.sec === 1200)?.w42 || 225) : 225;
  const cfg = getActiveClimbConfig(p4, p20);
  simWatts = cfg.baseW;
  renderClimbSimulator();
}

function updateCustomClimb(kmVal, elevVal) {
  if (kmVal != null && !isNaN(Number(kmVal)) && Number(kmVal) > 0) customClimbKm = Number(kmVal);
  if (elevVal != null && !isNaN(Number(elevVal)) && Number(elevVal) >= 0) customClimbElevM = Number(elevVal);
  renderClimbSimulator();
}

function updateSimSliders(kgVal, wVal) {
  if (kgVal != null) simWeightKg = Number(kgVal);
  if (wVal != null) simWatts = Number(wVal);
  renderClimbSimulator();
}

function renderClimbSimulator() {
  const host = document.getElementById("climbSimCard");
  if (!host) return;
  const activeId = document.activeElement?.id;
  if (["customClimbKmInput", "customClimbElevInput", "importClimbQuery", "newClimbName", "newClimbKm", "newClimbElev", "newClimbGrade", "newClimbTargetMin"].includes(activeId)) return;

  const wObj = typeof latestMetric === "function" ? latestMetric(cachedWellness, "weight") : null;
  const liveKg = wObj ? Number(wObj.val) : 86.0;
  const p4 = Array.isArray(cachedPdc) ? (cachedPdc.find(d => d.sec === 240)?.w42 || 340) : 340;
  const p20 = Array.isArray(cachedPdc) ? (cachedPdc.find(d => d.sec === 1200)?.w42 || 225) : 225;

  const allPresets = getAllClimbPresets();
  const cfg = getActiveClimbConfig(p4, p20);
  if (simWeightKg == null) simWeightKg = liveKg;
  if (simWatts == null) simWatts = cfg.baseW;

  const baselineSec = solveClimbSeconds(cfg.dist, cfg.grade, liveKg, cfg.baseW);
  const simSec = solveClimbSeconds(cfg.dist, cfg.grade, simWeightKg, simWatts);
  const diffSec = simSec - baselineSec;
  const diffStr = diffSec === 0 ? "Baseline" : (diffSec < 0 ? `-${fmtClimbClock(Math.abs(diffSec))} faster` : `+${fmtClimbClock(diffSec)} slower`);
  const diffColor = diffSec <= 0 ? "var(--green)" : "var(--amber)";
  const wkg = (simWatts / simWeightKg).toFixed(2);
  const vam = Math.round(((cfg.dist * (cfg.grade / 100)) / simSec) * 3600);

  host.innerHTML = `<div class="card">
    <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; margin-bottom:6px;">
      <div class="kpi-label">Climb Time Simulator</div>
      <div style="display:flex; align-items:center; gap:5px; max-width:66%;">
        <select id="climbPresetSelect" onchange="setSimPreset(this.value)" style="padding:4px 6px; font-size:11px; width:auto; max-width:165px;">
          ${Object.entries(allPresets).map(([key, item]) =>
            `<option value="${safeEscapeHtml(key)}" ${simPreset === key ? "selected" : ""}>${safeEscapeHtml(item.label)}</option>`
          ).join("")}
        </select>
        <button class="secondary" onclick="toggleAddClimbDrawer()" style="padding:4px 8px; font-size:11px; white-space:nowrap;">${showAddClimbDrawer ? "Close" : "+ Add"}</button>
      </div>
    </div>

    ${showAddClimbDrawer ? `<div style="background:#0f172a; border:1px solid var(--border); border-radius:8px; padding:9px 10px; margin-bottom:10px;">
      <div class="kpi-label" style="margin-bottom:6px;">Import or Add Climb</div>
      <div style="display:flex; gap:6px; margin-bottom:6px;">
        <input id="importClimbQuery" placeholder="e.g. Spaniorum Hill Bristol or Galibier" style="padding:5px 8px; font-size:12px; margin:0;" />
        <button onclick="importClimbViaGemini()" style="padding:5px 10px; font-size:11px; white-space:nowrap;">Import</button>
      </div>
      <div id="importClimbStatus" class="sub" style="margin-bottom:6px; color:var(--accent);"></div>

      <label style="margin-top:0;">Climb Name</label>
      <input id="newClimbName" placeholder="Climb title" style="padding:5px 8px; font-size:12px; margin-bottom:6px;" />

      <div style="display:grid; grid-template-columns:repeat(4, 1fr); gap:6px; margin-bottom:8px;">
        <div>
          <label style="margin-top:0;">Dist (km)</label>
          <input id="newClimbKm" type="number" step="0.05" placeholder="3.3" style="padding:5px 6px; font-size:12px;" />
        </div>
        <div>
          <label style="margin-top:0;">Elev (m)</label>
          <input id="newClimbElev" type="number" step="1" placeholder="181" style="padding:5px 6px; font-size:12px;" />
        </div>
        <div>
          <label style="margin-top:0;">Grade %</label>
          <input id="newClimbGrade" type="number" step="0.1" placeholder="5.5" style="padding:5px 6px; font-size:12px;" />
        </div>
        <div>
          <label style="margin-top:0;">Goal (m)</label>
          <input id="newClimbTargetMin" type="number" step="1" placeholder="10" style="padding:5px 6px; font-size:12px;" />
        </div>
      </div>

      <button onclick="saveNewUserClimb()" style="width:100%; padding:6px; font-size:12px;">Save Climb to Dropdown</button>
    </div>` : ""}

    ${simPreset === "custom" ? `<div style="display:grid; grid-template-columns:1fr 1fr; gap:8px; margin-bottom:8px;">
      <div>
        <label style="margin-top:0;">Distance (km)</label>
        <input id="customClimbKmInput" type="number" step="0.1" min="0.2" value="${customClimbKm}" onchange="updateCustomClimb(this.value, null)" style="padding:5px 8px; font-size:12px;" />
      </div>
      <div>
        <label style="margin-top:0;">Elevation (m)</label>
        <input id="customClimbElevInput" type="number" step="5" min="0" value="${customClimbElevM}" onchange="updateCustomClimb(null, this.value)" style="padding:5px 8px; font-size:12px;" />
      </div>
    </div>` : ""}

    <div style="display:flex; justify-content:space-between; align-items:baseline; margin:4px 0 10px;">
      <div>
        <div style="font-size:13px; font-weight:700; color:var(--text);">
          ${safeEscapeHtml(cfg.title)}
          ${cfg.isUserSaved ? `<span onclick="deleteCurrentUserClimb()" style="margin-left:6px; font-size:10px; font-weight:600; color:var(--red); cursor:pointer;">[Delete]</span>` : ""}
        </div>
        <div class="sub">${safeEscapeHtml(cfg.sub)}</div>
      </div>
      <div style="text-align:right;">
        <div style="font-size:26px; font-weight:800; color:var(--accent); line-height:1.1;">${fmtClimbClock(simSec)}</div>
        <div style="font-size:11px; font-weight:700; color:${diffColor};">${safeEscapeHtml(diffStr)} &bull; ${wkg} W/kg &bull; ${vam} VAM</div>
      </div>
    </div>
    <div style="background:#0f172a; border:1px solid var(--border); border-radius:8px; padding:8px 10px;">
      <div style="display:flex; justify-content:space-between; font-size:11px; color:var(--muted);">
        <span>Target Weight: <strong style="color:var(--amber);">${simWeightKg.toFixed(1)} kg</strong> (Live: ${liveKg.toFixed(1)} kg)</span>
        <span style="cursor:pointer; color:var(--accent);" onclick="simWeightKg=${liveKg}; simWatts=${cfg.baseW}; renderClimbSimulator();">Reset</span>
      </div>
      <input type="range" min="68" max="92" step="0.5" value="${simWeightKg}" style="margin:4px 0 8px; padding:0;" oninput="updateSimSliders(this.value, null)" />
      <div style="display:flex; justify-content:space-between; font-size:11px; color:var(--muted);">
        <span>Target Power: <strong style="color:var(--accent);">${simWatts} W</strong> (42d Ref: ${cfg.baseW} W)</span>
        <span>${safeEscapeHtml(cfg.goalLabel)}: <strong>${fmtClimbClock(cfg.goalSec)}</strong></span>
      </div>
      <input type="range" min="180" max="430" step="5" value="${simWatts}" style="margin:4px 0 0; padding:0;" oninput="updateSimSliders(null, this.value)" />
    </div>
  </div>`;
}

function updateGoalWeightLive(valStr) {
  const wEl = document.getElementById("goalWeightInput");
  if (wEl && document.activeElement === wEl && (valStr === "" || valStr === "-")) return;
  const num = Number(valStr);
  if (isNaN(num) || num <= 0) return;
  localStorage.setItem("icu_goal_weight", String(num));

  const goalDateStr = localStorage.getItem("icu_goal_date") || "2027-04-26";
  const todayStr = new Date().toISOString().slice(0, 10);
  const goalDate = new Date(goalDateStr + "T00:00:00");
  const daysLeft = Math.max(0, Math.ceil((goalDate - new Date(todayStr + "T00:00:00")) / 86400000));
  const wObj = typeof latestMetric === "function" ? latestMetric(cachedWellness, "weight") : null;
  const liveKg = wObj ? Number(wObj.val) : 86.0;
  const kgToLose = Number((liveKg - num).toFixed(1));
  const reqWeeklyKg = daysLeft > 0 ? (kgToLose / (daysLeft / 7)) : 0;

  const valEl = document.getElementById("weightDeltaVal");
  const subEl = document.getElementById("weightDeltaSub");
  if (valEl) valEl.textContent = kgToLose > 0 ? "-" + kgToLose + " kg" : "On Target";
  if (subEl) subEl.textContent = kgToLose > 0 ? reqWeeklyKg.toFixed(2) + " kg/wk needed" : liveKg.toFixed(1) + " → " + num + " kg";
}

function saveEventGoalSettings(shouldRerender = true) {
  const dEl = document.getElementById("goalDateInput");
  const wEl = document.getElementById("goalWeightInput");
  const lEl = document.getElementById("goalWeeklyLoadInput");
  if (dEl?.value) localStorage.setItem("icu_goal_date", dEl.value);
  if (wEl && wEl.value !== "" && !isNaN(Number(wEl.value))) localStorage.setItem("icu_goal_weight", wEl.value);
  if (lEl && lEl.value !== "" && !isNaN(Number(lEl.value))) localStorage.setItem("icu_goal_weekly_load", lEl.value);
  if (shouldRerender) renderEventGoalCard();
}

function renderEventGoalCard() {
  const host = document.getElementById("eventGoalCard");
  if (!host) return;
  const activeId = document.activeElement?.id;
  if (activeId === "goalWeightInput" || activeId === "goalWeeklyLoadInput") return;

  const goalDateStr = localStorage.getItem("icu_goal_date") || "2027-04-26";
  const targetKg = Number(localStorage.getItem("icu_goal_weight") || 78.0);
  const today = new Date();
  const todayStr = today.toISOString().slice(0, 10);
  const goalDate = new Date(goalDateStr + "T00:00:00");
  const daysLeft = Math.max(0, Math.ceil((goalDate - new Date(todayStr + "T00:00:00")) / 86400000));
  const weeksLeft = (daysLeft / 7).toFixed(1);

  const wObj = typeof latestMetric === "function" ? latestMetric(cachedWellness, "weight") : null;
  const liveKg = wObj ? Number(wObj.val) : 86.0;
  const kgToLose = Number((liveKg - targetKg).toFixed(1));
  const reqWeeklyKg = daysLeft > 0 ? (kgToLose / (daysLeft / 7)) : 0;

  const latest = cachedWellness[cachedWellness.length - 1] || {};
  const curCtl = latest.ctl != null ? Number(latest.ctl) : 0;
  let projCtl = curCtl;
  let projAtl = latest.atl != null ? Number(latest.atl) : 0;

  const savedWeeklyLoad = localStorage.getItem("icu_goal_weekly_load");
  const defaultWeeklyLoad = curCtl > 0 ? Math.round(curCtl * 7) : 350;
  const assumedWeeklyLoad = savedWeeklyLoad != null && savedWeeklyLoad !== "" ? Number(savedWeeklyLoad) : defaultWeeklyLoad;
  const dailyFallbackLoad = assumedWeeklyLoad / 7;

  const loadByDate = {};
  (Array.isArray(cachedFutureEvents) ? cachedFutureEvents : []).forEach(ev => {
    if (!ev?.date) return;
    loadByDate[ev.date] = (loadByDate[ev.date] || 0) + (Number(ev.load) || 0);
  });

  const simSteps = Math.min(daysLeft, 365);
  for (let i = 1; i <= simSteps; i++) {
    const dStr = new Date(today.getTime() + i * 86400000).toISOString().slice(0, 10);
    const daysToGoal = simSteps - i;
    const taperFactor = daysToGoal < 6 ? 0.55 : 1.0;
    const tss = Object.prototype.hasOwnProperty.call(loadByDate, dStr) ? loadByDate[dStr] : (dailyFallbackLoad * taperFactor);
    projCtl = projCtl + (tss - projCtl) / 42;
    projAtl = projAtl + (tss - projAtl) / 7;
  }

  const projTsb = Number((projCtl - projAtl).toFixed(1));
  const plannedCount = (Array.isArray(cachedFutureEvents) ? cachedFutureEvents : []).length;
  const loadNote = plannedCount > 0 ? `${plannedCount} planned` : `~${assumedWeeklyLoad} TSS/wk`;
  const tsbColor = (projTsb >= 5 && projTsb <= 18) ? "var(--green)" : (projTsb < -10 ? "var(--red)" : "var(--amber)");

  host.innerHTML = `<div class="card">
    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
      <div>
        <div class="kpi-label">Mallorca Peak &amp; Taper Tracker</div>
        <div style="font-size:13px; font-weight:700; color:var(--text); margin-top:2px;">${daysLeft} days (${weeksLeft} wks) to target</div>
      </div>
      <div style="display:flex; gap:6px; align-items:center;">
        <input id="goalDateInput" type="date" value="${safeEscapeHtml(goalDateStr)}" onchange="saveEventGoalSettings(true)" style="padding:3px 6px; font-size:11px; width:auto;" />
        <input id="goalWeightInput" type="number" step="0.5" min="60" max="100" value="${targetKg}" oninput="updateGoalWeightLive(this.value)" onchange="saveEventGoalSettings(true)" style="padding:3px 6px; font-size:11px; width:58px;" title="Target kg" />
      </div>
    </div>

    <div style="display:grid; grid-template-columns:repeat(3, 1fr); gap:8px;">
      <div style="background:#0f172a; border:1px solid var(--border); border-radius:8px; padding:8px; text-align:center;">
        <div class="kpi-label">Weight Delta</div>
        <div id="weightDeltaVal" style="font-size:16px; font-weight:800; color:var(--amber); margin:2px 0;">${kgToLose > 0 ? "-" + kgToLose + " kg" : "On Target"}</div>
        <div id="weightDeltaSub" style="font-size:10px; color:var(--muted);">${kgToLose > 0 ? reqWeeklyKg.toFixed(2) + " kg/wk needed" : liveKg.toFixed(1) + " → " + targetKg + " kg"}</div>
      </div>

      <div style="background:#0f172a; border:1px solid var(--border); border-radius:8px; padding:8px; text-align:center;">
        <div class="kpi-label">Proj. Race CTL</div>
        <div style="font-size:16px; font-weight:800; color:var(--accent); margin:2px 0;">${Math.round(projCtl)}</div>
        <div style="font-size:10px; color:var(--muted);">Now ${latest.ctl != null ? Math.round(latest.ctl) : "--"} (${safeEscapeHtml(loadNote)})</div>
      </div>

      <div style="background:#0f172a; border:1px solid var(--border); border-radius:8px; padding:8px; text-align:center;">
        <div class="kpi-label">Proj. Race TSB</div>
        <div style="font-size:16px; font-weight:800; color:${tsbColor}; margin:2px 0;">${projTsb > 0 ? "+" + projTsb : projTsb}</div>
        <div style="font-size:10px; color:var(--muted);">Target +5 to +15</div>
      </div>
    </div>

    <div style="display:flex; justify-content:space-between; align-items:center; margin-top:8px; padding-top:6px; border-top:1px solid var(--border); font-size:11px; color:var(--muted);">
      <span>Fallback Weekly Load (unscheduled days):</span>
      <input id="goalWeeklyLoadInput" type="number" step="25" min="0" max="1500" value="${assumedWeeklyLoad}" oninput="saveEventGoalSettings(false)" onchange="saveEventGoalSettings(true)" style="padding:2px 6px; font-size:11px; width:68px; text-align:right;" title="Assumed weekly TSS on days without a planned workout" />
    </div>
  </div>`;
}

function toggleAllTimePdc() {
  showAllTimePdc = !showAllTimePdc;
  drawPdcChart();
}

function drawPdcChart() {
  const canvas = document.getElementById("pdcCanvas"), pillsEl = document.getElementById("pdcPills");
  if (!canvas || !pillsEl) return;

  const cardScope = canvas.closest(".card") || document;
  const legendSpan = Array.from(cardScope.querySelectorAll("span")).find(el => el.textContent.includes("All-Time Best"));
  if (legendSpan) {
    legendSpan.style.cursor = "pointer";
    legendSpan.style.userSelect = "none";
    legendSpan.style.opacity = showAllTimePdc ? "1" : "0.4";
    legendSpan.style.textDecoration = showAllTimePdc ? "none" : "line-through";
    legendSpan.title = "Tap to show/hide All-Time Best";
    legendSpan.onclick = toggleAllTimePdc;
  }

  const dpr = window.devicePixelRatio || 1, rect = canvas.getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  canvas.width = rect.width * dpr; canvas.height = rect.height * dpr;
  const ctx = canvas.getContext("2d"); ctx.scale(dpr, dpr);
  const W = rect.width, H = rect.height; ctx.clearRect(0, 0, W, H);

  if (!Array.isArray(cachedPdc) || !cachedPdc.some(d => d.w42 || d.wAll)) {
    ctx.fillStyle = "#94a3b8"; ctx.font = "12px -apple-system,sans-serif"; ctx.textAlign = "center";
    ctx.fillText(pdcStatusMsg || "Tap Sync to load power duration curve...", W / 2, H / 2);
    pillsEl.innerHTML = ""; renderClimbSimulator(); renderEventGoalCard(); return;
  }

  const wObj = typeof latestMetric === "function" ? latestMetric(cachedWellness, "weight") : null;
  const kg = wObj ? Number(wObj.val) : 86.0;
  const isWkg = pdcUnit === "wkg";
  const fmt = w => w == null ? "--" : (isWkg ? (w / kg).toFixed(2) : Math.round(w) + "W");
  const valOf = w => w == null ? 0 : (isWkg ? w / kg : w);

  const vals = [];
  cachedPdc.forEach(d => {
    if (d.w42) vals.push(valOf(d.w42));
    if (showAllTimePdc && d.wAll) vals.push(valOf(d.wAll));
  });
  const maxV = Math.max(...vals, isWkg ? 10 : 800) * 1.1;

  const pad = { top: 14, right: 12, bottom: 20, left: 34 };
  const plotW = W - pad.left - pad.right, plotH = H - pad.top - pad.bottom;
  const yFor = v => pad.top + ((maxV - v) / maxV) * plotH;

  ctx.strokeStyle = "#334155"; ctx.lineWidth = 1; ctx.font = "10px -apple-system,sans-serif"; ctx.fillStyle = "#94a3b8"; ctx.textAlign = "right";
  [maxV, maxV / 2, 0].forEach(t => {
    const y = yFor(t);
    ctx.beginPath(); ctx.moveTo(pad.left, y); ctx.lineTo(W - pad.right, y); ctx.stroke();
    ctx.fillText(isWkg ? t.toFixed(1) : Math.round(t), pad.left - 5, y + 3);
  });

  const groupW = plotW / cachedPdc.length, barW = Math.min(22, groupW * 0.28);
  cachedPdc.forEach((d, i) => {
    const cx = pad.left + groupW * (i + 0.5);
    if (showAllTimePdc && d.wAll) {
      const yA = yFor(valOf(d.wAll));
      ctx.fillStyle = "#475569";
      ctx.fillRect(cx + 2, yA, barW, pad.top + plotH - yA);
    }
    if (d.w42) {
      const y4 = yFor(valOf(d.w42));
      const x4 = showAllTimePdc ? (cx - barW - 2) : (cx - barW * 0.65);
      const w4 = showAllTimePdc ? barW : (barW * 1.3);
      ctx.fillStyle = "#38bdf8";
      ctx.fillRect(x4, y4, w4, pad.top + plotH - y4);
      ctx.fillStyle = "#f8fafc"; ctx.textAlign = "center"; ctx.font = "bold 10px -apple-system,sans-serif";
      ctx.fillText(isWkg ? (d.w42 / kg).toFixed(1) : d.w42, x4 + w4 / 2, Math.max(10, y4 - 3));
    }
    ctx.fillStyle = "#94a3b8"; ctx.font = "11px -apple-system,sans-serif"; ctx.textAlign = "center";
    ctx.fillText(d.label, cx, H - 4);
  });

  pillsEl.innerHTML = cachedPdc.map(d => {
    const pct = (d.w42 && d.wAll) ? Math.round((d.w42 / d.wAll) * 100) : null;
    return `<div style="background:#0f172a; border:1px solid var(--border); border-radius:8px; padding:7px 6px; text-align:center;">
      <div class="kpi-label">${safeEscapeHtml(d.label)} &bull; ${safeEscapeHtml(d.tag)}</div>
      <div style="font-size:15px; font-weight:800; color:var(--accent); margin:2px 0;">${fmt(d.w42)}</div>
      ${showAllTimePdc ? `<div style="font-size:10px; color:var(--muted);">Best ${fmt(d.wAll)}${pct ? ` (${pct}%)` : ""}</div>` : ""}
    </div>`;
  }).join("");

  renderClimbSimulator();
  renderEventGoalCard();
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", renderClimbSimulator);
} else {
  renderClimbSimulator();
}
