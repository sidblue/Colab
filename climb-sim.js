const FAMOUS_CLIMBS = [
  { id: "sa_calobra", name: "Sa Calobra (Mallorca)", km: 9.5, elevM: 660, grade: 7.2, targetSec: 2100 },
  { id: "puig_major", name: "Puig Major from Sóller (Mallorca)", km: 14.4, elevM: 815, grade: 5.7, targetSec: 2880 },
  { id: "coll_femenia", name: "Coll de Femenia (Mallorca)", km: 7.2, elevM: 416, grade: 5.7, targetSec: 1380 },
  { id: "coll_soller", name: "Coll de Sóller (Mallorca)", km: 8.9, elevM: 473, grade: 5.3, targetSec: 1620 },
  { id: "formentor", name: "Cap de Formentor Lighthouse (Mallorca)", km: 10.8, elevM: 309, grade: 2.9, targetSec: 1500 },
  { id: "alpe_dhuez", name: "Alpe d'Huez (21 Hairpins)", km: 13.8, elevM: 1071, grade: 8.1, targetSec: 3300 },
  { id: "mont_ventoux", name: "Mont Ventoux via Bédoin", km: 21.4, elevM: 1639, grade: 7.4, targetSec: 5400 },
  { id: "tourmalet", name: "Col du Tourmalet (Luz)", km: 19.0, elevM: 1404, grade: 7.4, targetSec: 4680 },
  { id: "stelvio", name: "Passo dello Stelvio (Prato)", km: 24.3, elevM: 1808, grade: 7.4, targetSec: 6300 },
  { id: "blackhorse_hill", name: "Blackhorse Hill (North Bristol)", km: 1.41, elevM: 104, grade: 7.4, targetSec: 240 },
  { id: "custom", name: "Custom Climb...", km: 8.0, elevM: 500, grade: 6.3, targetSec: 1800 }
];

let simState = {
  climbId: "sa_calobra",
  km: 9.5,
  elevM: 660,
  watts: 250,
  weightKg: 85.4
};

function formatClimbDuration(totalSec) {
  if (!isFinite(totalSec) || totalSec <= 0) return "--";
  const hrs = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = Math.round(totalSec % 60);
  if (hrs > 0) return `${hrs}h ${String(mins).padStart(2, "0")}m ${String(secs).padStart(2, "0")}s`;
  return `${mins}m ${String(secs).padStart(2, "0")}s`;
}

// Steady-state grade + aero solver (speed in m/s)
function solveClimbSpeedMs(watts, weightKg, gradeDecimal) {
  const g = 9.80665;
  const totalMass = weightKg + 8.5; // rider + bike/kit in kg
  const crr = 0.004;
  const cda = 0.34;
  const rho = 1.225;
  const drivetrainEff = 0.97;

  let v = 4.0;
  for (let i = 0; i < 30; i++) {
    const fGrav = totalMass * g * Math.sin(Math.atan(gradeDecimal));
    const fRoll = totalMass * g * crr * Math.cos(Math.atan(gradeDecimal));
    const fAero = 0.5 * rho * cda * v * v;
    const pRequired = ((fGrav + fRoll + fAero) * v) / drivetrainEff;
    const dPdV = ((fGrav + fRoll + 3 * 0.5 * rho * cda * v * v)) / drivetrainEff;
    v = Math.max(1.2, v - (pRequired - watts) / Math.max(1, dPdV));
  }
  return v;
}

function renderClimbSimulator() {
  const host = document.getElementById("climbSimCard");
  if (!host) return;

  const latestWeight = (typeof cachedWellness !== "undefined" && cachedWellness.length)
    ? [...cachedWellness].reverse().find(d => d.weight != null)?.weight
    : null;
  if (latestWeight && !simState.userSetWeight) simState.weightKg = Number(latestWeight);

  const selected = FAMOUS_CLIMBS.find(c => c.id === simState.climbId) || FAMOUS_CLIMBS[0];
  const isCustom = simState.climbId === "custom";
  const gradeDec = simState.km > 0 ? (simState.elevM / (simState.km * 1000)) : 0.06;
  const gradePct = (gradeDec * 100).toFixed(1);

  const speedNow = solveClimbSpeedMs(simState.watts, simState.weightKg, gradeDec);
  const timeNowSec = (simState.km * 1000) / speedNow;
  const vamNow = Math.round((simState.elevM / timeNowSec) * 3600);
  const wkgNow = (simState.watts / simState.weightKg).toFixed(2);

  const goalWeight = (typeof WEIGHT_PLAN !== "undefined" && WEIGHT_PLAN.goalKg) ? WEIGHT_PLAN.goalKg : 78.0;
  const speedGoalWt = solveClimbSpeedMs(simState.watts, goalWeight, gradeDec);
  const timeGoalWtSec = (simState.km * 1000) / speedGoalWt;
  const savedSec = Math.round(timeNowSec - timeGoalWtSec);

  host.className = "card";
  host.innerHTML = `
    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
      <div class="kpi-label">Climb Time Simulator</div>
      <div class="sub">${simState.km} km &bull; ${simState.elevM}m &bull; ${gradePct}%</div>
    </div>

    <label style="margin-top:0;">Select Climb</label>
    <select id="climbPresetSelect" onchange="onClimbPresetChange(this.value)" style="width:100%; margin-bottom:8px;">
      ${FAMOUS_CLIMBS.map(c => `<option value="${c.id}" ${c.id === simState.climbId ? "selected" : ""}>${c.name} (${c.km} km, ${c.elevM}m)</option>`).join("")}
    </select>

    <div id="customClimbInputs" style="display:${isCustom ? "grid" : "none"}; grid-template-columns:1fr 1fr; gap:8px; margin-bottom:8px;">
      <div>
        <label>Distance (km)</label>
        <input id="customClimbKm" type="number" step="0.1" min="0.2" value="${simState.km}" onchange="onCustomClimbChange()" />
      </div>
      <div>
        <label>Elevation Gain (m)</label>
        <input id="customClimbElev" type="number" step="5" min="10" value="${simState.elevM}" onchange="onCustomClimbChange()" />
      </div>
    </div>

    <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px; margin-bottom:10px;">
      <div>
        <div style="display:flex; justify-content:space-between;" class="sub">
          <span>Target Power</span><strong style="color:var(--accent);">${simState.watts} W</strong>
        </div>
        <input type="range" min="120" max="450" step="5" value="${simState.watts}" oninput="simState.watts=Number(this.value); renderClimbSimulator();" style="width:100%;" />
      </div>
      <div>
        <div style="display:flex; justify-content:space-between;" class="sub">
          <span>Body Weight</span><strong style="color:var(--amber);">${simState.weightKg.toFixed(1)} kg</strong>
        </div>
        <input type="range" min="65" max="105" step="0.1" value="${simState.weightKg}" oninput="simState.weightKg=Number(this.value); simState.userSetWeight=true; renderClimbSimulator();" style="width:100%;" />
      </div>
    </div>

    <div class="grid-3" style="margin-bottom:6px;">
      <div class="card" style="padding:8px; margin:0;">
        <div class="kpi-label">Est. Time</div>
        <div class="kpi-val" style="font-size:16px; color:var(--accent);">${formatClimbDuration(timeNowSec)}</div>
        <div class="kpi-tag">${wkgNow} W/kg</div>
      </div>
      <div class="card" style="padding:8px; margin:0;">
        <div class="kpi-label">VAM</div>
        <div class="kpi-val" style="font-size:16px; color:var(--purple);">${vamNow}</div>
        <div class="kpi-tag">m/hr</div>
      </div>
      <div class="card" style="padding:8px; margin:0;">
        <div class="kpi-label">At ${goalWeight.toFixed(1)} kg</div>
        <div class="kpi-val" style="font-size:16px; color:var(--green);">${formatClimbDuration(timeGoalWtSec)}</div>
        <div class="kpi-tag">${savedSec >= 0 ? `-${formatClimbDuration(savedSec)}` : `+${formatClimbDuration(Math.abs(savedSec))}`}</div>
      </div>
    </div>
    <div class="sub">${selected.name} &bull; Avg speed ${(speedNow * 3.6).toFixed(1)} km/h</div>
  `;
}

function onClimbPresetChange(id) {
  simState.climbId = id;
  const preset = FAMOUS_CLIMBS.find(c => c.id === id);
  if (preset && id !== "custom") {
    simState.km = preset.km;
    simState.elevM = preset.elevM;
  }
  renderClimbSimulator();
}

function onCustomClimbChange() {
  const kmVal = parseFloat(document.getElementById("customClimbKm")?.value);
  const elevVal = parseFloat(document.getElementById("customClimbElev")?.value);
  if (kmVal > 0) simState.km = kmVal;
  if (elevVal >= 0) simState.elevM = elevVal;
  renderClimbSimulator();
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", renderClimbSimulator);
} else {
  renderClimbSimulator();
}
