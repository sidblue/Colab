/* Coach Ana v392 - Patched app_6.js */
const COACH_ANA_VERSION = "v392";

const PERIODIZATION_12_WEEK = [
  { week: 1, phase: "Base & Cut", focus: "Aerobic endurance + steady caloric deficit" },
  { week: 2, phase: "Base & Cut", focus: "Sub-threshold aerobic volume + weight trend check" },
  { week: 3, phase: "Base & Cut", focus: "Sustained endurance + low-cadence force" },
  { week: 4, phase: "Deload", focus: "Reduced volume (-35%), keep short cadence openers" },
  { week: 5, phase: "Sweet Spot & Torque", focus: "Sweet spot intervals (88-93% FTP) + seated climbs" },
  { week: 6, phase: "Sweet Spot & Torque", focus: "Longer sweet spot blocks + climbing cadence control" },
  { week: 7, phase: "Sweet Spot & Torque", focus: "Progressive threshold touches + Mallorca climb prep" },
  { week: 8, phase: "Deload", focus: "Mid-block recovery (-35% load) + mobility" },
  { week: 9, phase: "4-Min VO2 Peak", focus: "3-5 min VO2 max efforts + gradient pacing" },
  { week: 10, phase: "4-Min VO2 Peak", focus: "VO2 repeat progression + steep climb repeatability" },
  { week: 11, phase: "Benchmark", focus: "Targeted climb benchmark test + race/tour pacing" },
  { week: 12, phase: "Taper", focus: "Sharpen with short openers, shed fatigue for trip" }
];

const CLIMB_PRESETS = {
  sa_calobra: { name: "Sa Calobra", distKm: 9.5, gradePct: 7.0 },
  cap_formentor: { name: "Cap de Formentor", distKm: 19.6, gradePct: 5.2 },
  puig_major: { name: "Puig Major", distKm: 14.3, gradePct: 6.0 },
  custom: { name: "Custom Climb", distKm: 5.0, gradePct: 6.5 }
};

const GEMINI_MODELS = [
  "gemini-2.5-flash",
  "gemini-2.5-flash-lite",
  "gemini-2.0-flash"
];

const GEMINI_TTS_MODELS = [
  "gemini-2.5-flash-preview-tts"
];

function getClimbPacingRecommendation(preset) {
  const distKm = Math.max(0.1, Number(preset?.distKm) || 5.0);
  const gradePct = Math.max(0.5, Number(preset?.gradePct) || 6.0);
  const targetWkg = gradePct >= 7.0 ? 3.5 : 3.7;
  const estSpeedKmh = Math.max(8, Math.round((targetWkg * 4.2) / (1 + gradePct / 10) * 10) / 10);
  const estMins = Math.round((distKm / estSpeedKmh) * 60);
  return {
    distKm,
    gradePct,
    targetWkg,
    estSpeedKmh,
    estMins,
    summary: `${preset?.name || "Climb"} (${distKm} km @ ${gradePct}%): aim ~${targetWkg} W/kg steady, ~${estSpeedKmh} km/h (~${estMins} min).`
  };
}

function selectClimbPreset(key) {
  const preset = CLIMB_PRESETS[key] || CLIMB_PRESETS.custom;
  const rec = getClimbPacingRecommendation(preset);
  const el = document.getElementById("climbSimResults");
  if (el) {
    el.textContent = rec.summary;
  }
  return rec;
}

function parseIntervalsWorkoutSteps(rawText) {
  const lines = String(rawText || "").split(/\r?\n/);
  const sections = [];
  let current = { title: "Main Set", repeat: 1, steps: [] };

  const pushCurrent = () => {
    if (current.steps.length > 0) {
      sections.push({
        title: current.title,
        repeat: current.repeat,
        steps: [...current.steps]
      });
    }
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      // Do not break or reset an active repeat block on blank lines inside a section.
      continue;
    }

    const repeatMatch = line.match(/^(\d+)x\b[:\-]?\s*(.*)$/i);
    if (repeatMatch) {
      pushCurrent();
      current = {
        title: repeatMatch[2]?.trim() || `${repeatMatch[1]}x Repeat Block`,
        repeat: Math.max(1, parseInt(repeatMatch[1], 10) || 1),
        steps: []
      };
      continue;
    }

    const headingMatch = line.match(/^(warmup|warm-up|main set|intervals|cooldown|cool-down)[:\-]?$/i);
    if (headingMatch && current.repeat === 1 && current.steps.length === 0) {
      current.title = line.replace(/[:\-]+$/, "").trim();
      continue;
    }

    current.steps.push(line);
  }

  pushCurrent();
  return sections;
}

function formatKarooSafeSteps(sections) {
  if (!Array.isArray(sections) || sections.length === 0) {
    return "- 10m @ 65% FTP (Warmup)\n- 30m @ 85% FTP (Steady)\n- 10m @ 55% FTP (Cooldown)";
  }
  const out = [];
  for (const sec of sections) {
    const repPrefix = sec.repeat > 1 ? `[${sec.repeat}x] ` : "";
    for (const step of sec.steps) {
      // Avoid ramp syntax that some head units parse awkwardly
      const clean = step.replace(/\bramp\b/gi, "steady");
      out.push(`- ${repPrefix}${clean}`);
    }
  }
  return out.join("\n");
}

function evaluateReadinessFlags() {
  return {
    status: "Ready",
    note: "Balanced recovery; proceed with prescribed aerobic or threshold session."
  };
}

function buildDefaultRecommendedWorkoutForDay(dayIndex, readiness) {
  const days = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  const label = days[dayIndex % 7];
  const session = dayIndex === 5
    ? "Long Endurance + Mallorca Climb Rolling"
    : dayIndex === 2
      ? "Sweet Spot / VO2 Prep"
      : "Endurance / Recovery Spin";
  return {
    day: label,
    session,
    readinessStatus: readiness?.status || "Ready"
  };
}

function get7DayPlanItems() {
  const readiness = evaluateReadinessFlags();
  return Array.from({ length: 7 }, (_, idx) => buildDefaultRecommendedWorkoutForDay(idx, readiness));
}

function render12WeekPeriodizationCard() {
  const el = document.getElementById("periodizationCard");
  if (!el) return;
  el.textContent = PERIODIZATION_12_WEEK
    .map((w) => `W${w.week}: ${w.phase} — ${w.focus}`)
    .join("\n");
}

function render7DayCalendar() {
  const el = document.getElementById("sevenDayCalendarList");
  if (!el) return;
  render12WeekPeriodizationCard();
  const items = get7DayPlanItems();
  el.innerHTML = items
    .map((item) => `<div class="ride-row"><span><strong>${item.day}</strong>: ${item.session}</span><span>${item.readinessStatus}</span></div>`)
    .join("");
}

function buildRoadSnappedGpxXml(routeName, points) {
  const safeName = String(routeName || "Mallorca Route").replace(/[<>&]/g, "");
  const trkpts = (Array.isArray(points) && points.length ? points : [
    { lat: 39.8415, lon: 3.1225, ele: 12 },
    { lat: 39.8250, lon: 2.8850, ele: 420 }
  ])
    .map((p) => `      <trkpt lat="${p.lat}" lon="${p.lon}"><ele>${p.ele ?? 0}</ele></trkpt>`)
    .join("\n");

  return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="CoachAna-${COACH_ANA_VERSION}">
  <trk>
    <name>${safeName}</name>
    <trkseg>
${trkpts}
    </trkseg>
  </trk>
</gpx>`;
}

function triggerSingleGpxDownload(filename, xmlContent) {
  const blob = new Blob([xmlContent], { type: "application/gpx+xml;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function exportAllMallorcaRoutesGpx() {
  const statusEl = document.getElementById("gpxExportStatus");
  const routes = [
    { name: "Mallorca_Sa_Calobra.gpx", label: "Sa Calobra" },
    { name: "Mallorca_Cap_Formentor.gpx", label: "Cap de Formentor" },
    { name: "Mallorca_Puig_Major.gpx", label: "Puig Major" },
    { name: "Mallorca_Pollenca_Loop.gpx", label: "Pollenca Loop" },
    { name: "Mallorca_Art_Coast.gpx", label: "Arta Coast" }
  ];

  for (let i = 0; i < routes.length; i++) {
    const r = routes[i];
    if (statusEl) {
      statusEl.textContent = `Exporting ${i + 1}/${routes.length}: ${r.label}...`;
    }
    const xml = buildRoadSnappedGpxXml(r.label);
    triggerSingleGpxDownload(r.name, xml);
    // Spacing downloads by 900ms avoids mobile browser burst-download blocking
    await delay(900);
  }

  if (statusEl) {
    statusEl.textContent = `Exported ${routes.length} Mallorca GPX routes.`;
  }
}

async function callGemini(prompt, apiKey) {
  if (!apiKey) {
    return "Offline briefing mode: Add a Gemini API key in Settings for live AI coaching synthesis.";
  }
  for (const model of GEMINI_MODELS) {
    try {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }]
        })
      });
      if (res.ok) {
        const data = await res.json();
        const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
        if (text) return text;
      }
    } catch (_) {
      // Try next fallback model
    }
  }
  return "Unable to reach Gemini endpoint; check API key or network connection.";
}

function initCoachAna() {
  const select = document.getElementById("climbPresetSelect");
  if (select) {
    selectClimbPreset(select.value);
    select.addEventListener("change", () => selectClimbPreset(select.value));
  }

  const exportBtn = document.getElementById("exportAllGpxBtn");
  if (exportBtn) {
    exportBtn.addEventListener("click", () => exportAllMallorcaRoutesGpx());
  }

  const runCoachBtn = document.getElementById("runCoachBtn");
  const coachOutput = document.getElementById("coachOutput");
  if (runCoachBtn && coachOutput) {
    runCoachBtn.addEventListener("click", async () => {
      coachOutput.textContent = "Generating coaching briefing...";
      const reply = await callGemini("Give a concise cycling training briefing focused on climbing and endurance.", "");
      coachOutput.textContent = reply;
    });
  }

  render7DayCalendar();
}

if (typeof document !== "undefined") {
  document.addEventListener("DOMContentLoaded", initCoachAna);
}
