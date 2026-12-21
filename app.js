const SCIENCE_NOTES = [
  {
    id: 'storoschuk-2025',
    citation: 'Storoschuk et al., Sports Medicine (2025)',
    shortTag: 'Z2 vs Intensity',
    title: 'Much Ado About Zone 2',
    takeaways: [
      { label: 'Mitochondria', text: 'Higher intensities (>Z2) drive stronger acute mitochondrial signaling and respiratory adaptations than Z2 alone.' },
      { label: 'CRF / VO2', text: 'Higher-intensity bouts yield equal or greater VO2 max gains per unit time—key on time-crunched weeks.' },
      { label: 'Fat Oxidation', text: 'Z2 improves FAO mainly in untrained adults; trained riders still need heavy/VO2 work to push thresholds.' },
      { label: 'App Rule', text: 'Use Z1/Z2 for low-cost volume & recovery durability—do not trade away 4m VO2 or threshold sessions for pure Z2 compliance.' }
    ]
  }
];

const DEFAULT_STATE = {
  syncedAt: '17:43',
  ftp: 280,
  ftpSource: '42d eFTP',
  weightKg: 86.5,
  targetWeightKg: 78.0,
  ctl: 59,
  atl: 49,
  tsb: 10,
  sleep: '9h 37m',
  hrv: 45,
  fourMinPeak: null,
  climbTargetWkg: 5.0,
  trends: {
    ctlSeries: [46, 48, 50, 52, 54, 56, 58, 59],
    atlSeries: [41, 52, 58, 47, 55, 61, 53, 49],
    tsbSeries: [5, -4, -8, 5, -1, -5, 5, 10],
    labels: ['W-7', 'W-6', 'W-5', 'W-4', 'W-3', 'W-2', 'W-1', 'Now'],
    weightSeries: [89.2, 88.7, 88.3, 87.9, 87.5, 87.1, 86.8, 86.5],
    eFtpSeries: [272, 274, 275, 276, 278, 279, 280, 280],
    sleepSeries: [7.6, 8.1, 7.9, 8.5, 8.2, 8.8, 9.1, 9.6],
    hrvSeries: [38, 41, 39, 43, 42, 44, 46, 45],
    weeklyDistanceKm: [118, 134, 152, 98, 146, 165, 138, 121],
    weeklyTimeHrs: [4.6, 5.2, 6.0, 3.9, 5.7, 6.4, 5.4, 4.8]
  },
  latestRide: {
    title: 'Extensive Z2 Aerobic Long Ride',
    date: '2026-12-20',
    rating: 4,
    meta: '2h 6m · 49 km · 238 m · NP 178W · Load 85',
    zones: [
      { id: 'Z1', name: 'Recovery', badge: 'TODAY', pct: 26, color: '#38bdf8' },
      { id: 'Z2', name: 'Endurance', badge: null, pct: 56, color: '#22c55e' },
      { id: 'Z3', name: 'Tempo', badge: null, pct: 11, color: '#eab308' },
      { id: 'Z4', name: 'Threshold', badge: null, pct: 2, color: '#f97316' },
      { id: 'Z5', name: 'VO2', badge: null, pct: 1, color: '#ef4444' },
      { id: 'Z6', name: 'Anaerobic', badge: null, pct: 4, color: '#a855f7' }
    ]
  },
  plan: [
    {
      day: 'Tue',
      title: 'Sweet Spot / Threshold 3x10m',
      target: '260–280W · 75m',
      status: 'Ready',
      accent: '#f97316',
      zone: 'Z3–Z4',
      why: 'Heavy-domain stimulus for mitochondrial & threshold gains',
      details: 'Warm up 15m progressive (150–210W). Main set: 3 × 10m at 260–280W (85–90 rpm) with 5m Z1 spin between reps. Cool down 15m easy.',
      fueling: '60g carbs/hr in bottles; recovery protein shake within 45m.'
    },
    {
      day: 'Wed',
      title: 'Z1/Z2 Spin or Rest',
      target: '150–190W · 45m',
      status: 'Optional',
      accent: '#38bdf8',
      zone: 'Z1–Z2',
      why: 'Low-cost aerobic flush; keep fatigue down for Thu',
      details: 'Easy cadence spin (90–95 rpm). Keep heart rate low and skip any climbs above Z2. If legs feel heavy, take it completely off.',
      fueling: 'Water + electrolytes only; normal deficit meals.'
    },
    {
      day: 'Thu',
      title: '4-Min VO2 Climbing Repeats',
      target: '314–336W · 65m',
      status: 'Key',
      accent: '#ef4444',
      zone: 'Z5 VO2',
      why: 'Protects VO2 max / CRF & 4m Mallorca power',
      details: 'Warm up 15m with 2 × 1m fast-spin openers. Main set: 4 × 4m at 314–336W (seated climbing cadence 75–85 rpm) with 4m very easy recovery. Cool down 10m.',
      fueling: '30g quick carbs 20m pre-ride + 60–75g/hr during.'
    },
    {
      day: 'Fri',
      title: 'Recovery / Mobility',
      target: 'Off bike',
      status: 'Rest',
      accent: '#a855f7',
      zone: 'Rest',
      why: 'Absorb high-intensity stress',
      details: '20m hips/hamstrings/thoracic mobility and a light walk. No cycling load—let Thursday adapt.',
      fueling: 'Hit 156g protein floor; prioritize sleep.'
    },
    {
      day: 'Sat',
      title: 'Bristol Gravel Endurance',
      target: '185–210W · 3h',
      status: 'Key',
      accent: '#22c55e',
      zone: 'Z2–Z3',
      why: 'Durability & volume; Z3 drift on hills is fine',
      details: 'Steady aerobic pacing on rolling gravel. Don\'t stress Z3 spikes on steep pitches—just settle back into Z2 on flats.',
      fueling: '60–80g carbs/hr + sodium; start fueling in the first 30m.'
    },
    {
      day: 'Sun',
      title: 'Z2 Aerobic Flush',
      target: '165–205W · 90m',
      status: 'Ready',
      accent: '#14b8a6',
      zone: 'Z2 Base',
      why: 'Easy volume & recovery support, not a rigid ceiling',
      details: 'Relaxed endurance ride to stack weekly volume without spiking ATL before Tuesday.',
      fueling: '1 bottle carb mix (~45–60g/hr) + water.'
    },
    {
      day: 'Mon',
      title: 'Rest / Cut Check-in',
      target: 'Weigh-in',
      status: 'Rest',
      accent: '#eab308',
      zone: 'Check-in',
      why: 'Track 78 kg cut & protein floor',
      details: 'Morning weigh-in, review weekly CTL/ATL/TSB trend, and adjust Tue–Sun targets if fatigue feels high.',
      fueling: 'Stay consistent with protein floor and hydration.'
    }
  ],
  fontScale: 1,
  activeTab: 'Overview',
  intervalsApiKey: '',
  intervalsAthleteId: '0',
  coachQaHistory: [],
  welcomeDismissed: false
};

const STORAGE_KEY = 'coach_ana_state_v9_15';
const LEGACY_KEYS = ['coach_ana_state_v9_14', 'coach_ana_state_v9_13', 'coach_ana_state_v9_12', 'coach_ana_state_v9_11', 'coach_ana_state_v9_10', 'coach_ana_state_v9_9', 'coach_ana_state_v9_8', 'coach_ana_state_v9_7', 'coach_ana_state_v9_6', 'coach_ana_state_v9_5', 'coach_ana_state_v9_4', 'coach_ana_state_v9_3', 'coach_ana_state_v9_2', 'coach_ana_state_v9_1', 'coach_ana_state_v9_0', 'coach_ana_state_v8_9', 'coach_ana_state_v8_8', 'coach_ana_state_v8_7', 'coach_ana_state_v8_6', 'coach_ana_state_v8_5', 'coach_ana_state_v8_4', 'coach_ana_state_v8_3', 'coach_ana_state_v8_2', 'coach_ana_state_v8_1', 'coach_ana_state_v8_0', 'coach_ana_state_v7_9', 'coach_ana_state_v7_8', 'coach_ana_state_v7_7', 'coach_ana_state_v7_6', 'coach_ana_state_v7_5', 'coach_ana_state_v7_4', 'coach_ana_state_v7_3', 'coach_ana_state_v7_2', 'coach_ana_state_v7_1', 'coach_ana_state_v7', 'coach_ana_state_v6', 'coach_ana_state_v5', 'coach_ana_state_v4'];

function cloneDefault() {
  return JSON.parse(JSON.stringify(DEFAULT_STATE));
}

function loadState() {
  try {
    let raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      for (const k of LEGACY_KEYS) {
        const prev = localStorage.getItem(k);
        if (prev) { raw = prev; break; }
      }
    }
    if (!raw) return cloneDefault();
    const parsed = JSON.parse(raw);
    const base = cloneDefault();
    const activeTab = parsed && parsed.activeTab === 'Last Ride' ? 'Overview' : (parsed && parsed.activeTab) || 'Overview';
    return {
      ...base,
      ...parsed,
      activeTab,
      welcomeDismissed: false,
      trends: { ...base.trends, ...(parsed && parsed.trends ? parsed.trends : {}) },
      latestRide: {
        ...base.latestRide,
        ...(parsed && parsed.latestRide ? parsed.latestRide : {}),
        zones: Array.isArray(parsed && parsed.latestRide && parsed.latestRide.zones) && parsed.latestRide.zones.length === 6
          ? parsed.latestRide.zones
          : base.latestRide.zones
      },
      plan: Array.isArray(parsed && parsed.plan) && parsed.plan.length ? parsed.plan : base.plan
    };
  } catch {
    return cloneDefault();
  }
}

function saveState(s) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
  } catch {}
}


function getIntervalsAthleteId() {
  const raw = (state.intervalsAthleteId || '0').trim();
  return raw || '0';
}

function getIntervalsUrls() {
  const raw = getIntervalsAthleteId();
  if (!raw || raw === '0') {
    return {
      calendar: 'https://intervals.icu/',
      activities: 'https://intervals.icu/',
      workouts: 'https://intervals.icu/'
    };
  }
  const id = encodeURIComponent(raw);
  return {
    calendar: `https://intervals.icu/athlete/${id}/calendar`,
    activities: `https://intervals.icu/athlete/${id}/activities`,
    workouts: `https://intervals.icu/athlete/${id}/workouts`
  };
}

function buildWorkoutDescription(item, ftp) {
  const lines = [
    `Coach Ana 7-Day Plan (${item.day})`,
    `Target: ${item.target} (FTP ${ftp} W)`
  ];
  if (item.why) lines.push(`Rationale: ${item.why}`);
  return lines.join('\n');
}

async function pushWorkoutToIntervals(item, statusElId) {
  const statusEl = statusElId ? $(statusElId) : null;
  const apiKey = (state.intervalsApiKey || '').trim();
  const athleteId = getIntervalsAthleteId();
  if (!apiKey) {
    if (statusEl) statusEl.textContent = 'Add your Intervals.icu API key in Settings (⚙) first.';
    return;
  }
  const today = new Date().toISOString().slice(0, 10);
  const payload = {
    category: 'WORKOUT',
    start_date_local: `${today}T09:00:00`,
    name: `${item.day}: ${item.title}`,
    description: buildWorkoutDescription(item, Number(state.ftp) || 280),
    type: 'Ride'
  };
  if (statusEl) statusEl.textContent = `Pushing "${item.title}" to Intervals.icu...`;
  try {
    const auth = btoa(`API_KEY:${apiKey}`);
    const res = await fetch(`https://intervals.icu/api/v1/athlete/${encodeURIComponent(athleteId)}/events`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Basic ${auth}`
      },
      body: JSON.stringify(payload)
    });
    if (!res.ok) {
      const txt = await res.text().catch(() => '');
      throw new Error(`HTTP ${res.status}${txt ? ': ' + txt.slice(0, 120) : ''}`);
    }
    if (statusEl) statusEl.textContent = `Pushed "${item.title}" to Intervals.icu calendar (${today}).`;
  } catch (err) {
    if (statusEl) {
      statusEl.textContent = `Push failed (${err && err.message ? err.message : 'network/CORS error'}). Use the Intervals.icu Calendar link below to import manually.`;
    }
  }
}


function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderStarsHtml(rating, interactive = false) {
  const r = Math.max(0, Math.min(5, Number(rating) || 0));
  return [1, 2, 3, 4, 5].map(n => {
    const filled = n <= r;
    if (interactive) {
      return `<button type="button" class="star-btn ${filled ? 'is-filled' : ''}" data-star="${n}" aria-label="Rate ${n} stars">${filled ? '★' : '☆'}</button>`;
    }
    return `<span class="star-static ${filled ? 'is-filled' : ''}">${filled ? '★' : '☆'}</span>`;
  }).join('');
}

async function pushAllPlanToIntervals(statusElId) {
  const statusEl = statusElId ? $(statusElId) : null;
  const apiKey = (state.intervalsApiKey || '').trim();
  const athleteId = getIntervalsAthleteId();
  if (!apiKey) {
    if (statusEl) statusEl.textContent = 'Add your Intervals.icu API key in Settings (⚙) first.';
    return;
  }
  const baseDate = new Date();
  const auth = btoa(`API_KEY:${apiKey}`);
  let okCount = 0;
  let lastErr = '';
  if (statusEl) statusEl.textContent = `Pushing ${state.plan.length} sessions to Intervals.icu calendar...`;
  for (let i = 0; i < state.plan.length; i++) {
    const item = state.plan[i];
    const d = new Date(baseDate);
    d.setDate(baseDate.getDate() + i);
    const isoDay = d.toISOString().slice(0, 10);
    const payload = {
      category: 'WORKOUT',
      start_date_local: `${isoDay}T09:00:00`,
      name: `${item.day}: ${item.title}`,
      description: buildWorkoutDescription(item, Number(state.ftp) || 280),
      type: 'Ride'
    };
    try {
      const res = await fetch(`https://intervals.icu/api/v1/athlete/${encodeURIComponent(athleteId)}/events`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Basic ${auth}`
        },
        body: JSON.stringify(payload)
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      okCount++;
    } catch (err) {
      lastErr = err && err.message ? err.message : 'network/CORS error';
    }
  }
  if (statusEl) {
    statusEl.textContent = okCount === state.plan.length
      ? `Pushed all ${okCount} sessions to Intervals.icu calendar.`
      : `Pushed ${okCount}/${state.plan.length} sessions${lastErr ? ` (${lastErr})` : ''}.`;
  }
}


let expandedPlanIdx = null;

function getPlanAccent(item) {
  if (item.accent) return item.accent;
  const s = (item.status || '').toLowerCase();
  if (s === 'key') return '#ef4444';
  if (s === 'ready') return '#22c55e';
  if (s === 'optional') return '#38bdf8';
  if (s === 'rest') return '#a855f7';
  return '#38bdf8';
}

let editingPlanIndex = null;

function updatePlanTotalPreview() {
  const wu = parseInt($('plan-warmup-input')?.value, 10) || 0;
  const mn = parseInt($('plan-main-input')?.value, 10) || 0;
  const cd = parseInt($('plan-cooldown-input')?.value, 10) || 0;
  const total = wu + mn + cd;
  setText('plan-total-mins', `Total Duration: ${total} min (Warm-up ${wu}m · Main ${mn}m · Cooldown ${cd}m)`);
}

function openPlanEditor(idx) {
  const item = state.plan[idx];
  if (!item) return;
  editingPlanIndex = idx;
  const modal = $('plan-modal');
  if (!modal) return;
  const fields = [
    $('plan-title-input'),
    $('plan-target-input'),
    $('plan-status-input'),
    $('plan-why-input'),
    $('plan-warmup-input'),
    $('plan-main-input'),
    $('plan-cooldown-input'),
    $('plan-details-input'),
    $('plan-fueling-input')
  ];
  fields.forEach(el => {
    if (!el) return;
    el.disabled = false;
    el.readOnly = false;
  });
  $('plan-day-label').textContent = `Edit ${item.day} Workout`;
  if ($('plan-title-input')) $('plan-title-input').value = item.title || '';
  if ($('plan-target-input')) $('plan-target-input').value = item.target || '';
  if ($('plan-status-input')) $('plan-status-input').value = item.status || 'Ready';
  if ($('plan-why-input')) $('plan-why-input').value = item.why || '';
  if ($('plan-warmup-input')) $('plan-warmup-input').value = item.warmupMin ?? 15;
  if ($('plan-main-input')) $('plan-main-input').value = item.mainMin ?? 45;
  if ($('plan-cooldown-input')) $('plan-cooldown-input').value = item.cooldownMin ?? 15;
  if ($('plan-details-input')) $('plan-details-input').value = item.details || '';
  if ($('plan-fueling-input')) $('plan-fueling-input').value = item.fueling || '';
  updatePlanTotalPreview();
  modal.classList.remove('hidden');
  setTimeout(() => {
    const t = $('plan-warmup-input') || $('plan-title-input');
    if (t) { t.focus(); }
  }, 30);
}


function answerCoachQuestion(question, currentState) {
  const q = (question || '').toLowerCase();
  const ftp = Number(currentState.ftp) || 280;
  const weight = Number(currentState.weightKg) || 86.5;
  const targetWeight = Number(currentState.targetWeightKg) || 78.0;
  const tsb = Number(currentState.tsb) || 0;
  const ctl = Number(currentState.ctl) || 59;
  const atl = Number(currentState.atl) || 49;
  const proteinFloor = Math.round(targetWeight * 2.0);
  const wPkg = (ftp / weight).toFixed(2);
  const target4m = Math.round((currentState.climbTargetWkg || 5.0) * targetWeight);

  if (q.includes('vo2') || q.includes('4-min') || q.includes('4 min') || q.includes('mallorca') || q.includes('climb')) {
    return `VO2 target is ${Math.round(ftp * 1.12)}–${Math.round(ftp * 1.20)} W (FTP ${ftp} W). For the ${currentState.climbTargetWkg || 5.0} W/kg 4-min climbing benchmark at ${targetWeight.toFixed(1)} kg, aim for ~${target4m} W on 4-minute climbing efforts while protecting recovery.`;
  }
  if (q.includes('z2') || q.includes('zone 2') || q.includes('endurance') || q.includes('aerob')) {
    return `At ${ftp} W FTP, Z2 sits roughly around ${Math.round(ftp * 0.56)}–${Math.round(ftp * 0.75)} W. Keep easy rides durable, and don't sacrifice your 4-min VO2 or threshold sessions for pure Z2 compliance.`;
  }
  if (q.includes('sleep') || q.includes('hrv') || q.includes('recover') || q.includes('fatigue') || q.includes('tsb') || q.includes('tired')) {
    return `Current form is TSB ${tsb >= 0 ? '+' + tsb : tsb} (CTL ${ctl}, ATL ${atl}) with ${currentState.sleep} sleep and HRV ${currentState.hrv} ms. ${tsb < -10 ? 'Dial back intensity and prioritise rest.' : 'You have room for planned work—watch late-session drift.'}`;
  }
  if (q.includes('weight') || q.includes('cut') || q.includes('protein') || q.includes('carb') || q.includes('fuel')) {
    return `You are at ${weight.toFixed(1)} kg (${wPkg} W/kg) vs ${targetWeight.toFixed(1)} kg target. Keep daily protein around ${proteinFloor} g/day and fuel rides >75m with 60–80 g/hr carbs.`;
  }
  return `With FTP ${ftp} W, weight ${weight.toFixed(1)} kg (${wPkg} W/kg), and TSB ${tsb >= 0 ? '+' + tsb : tsb}: keep key VO2/threshold work protected, take easy spins genuinely easy, and hold ~${proteinFloor} g/day protein.`;
}


function getTodayPlanItem(currentState) {
  const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const todayAbbr = days[new Date().getDay()];
  const plan = Array.isArray(currentState.plan) ? currentState.plan : [];
  const matched = plan.find(p => (p.day || '').toLowerCase() === todayAbbr.toLowerCase());
  return { todayAbbr, item: matched || null };
}

let state = loadState();

function $(id) {
  return document.getElementById(id);
}

function setText(id, val) {
  const el = $(id);
  if (el) el.textContent = val;
}

function computeZones(ftp) {
  const z1Max = Math.round(ftp * 0.55);
  const z2Max = Math.round(ftp * 0.75);
  const z3Max = Math.round(ftp * 0.90);
  const z4Max = Math.round(ftp * 1.05);
  const z5Max = Math.round(ftp * 1.20);
  return [
    { range: `under ${z1Max} W` },
    { range: `${z1Max + 1}–${z2Max} W` },
    { range: `${z2Max + 1}–${z3Max} W` },
    { range: `${z3Max + 1}–${z4Max} W` },
    { range: `${z4Max + 1}–${z5Max} W` },
    { range: `${z5Max + 1}+ W` }
  ];
}

function buildMultiChartSvg(seriesList, labels, opts = {}) {
  const w = 340;
  const h = 92;
  const padL = 34;
  const padR = 10;
  const padT = 10;
  const padB = 18;
  const allVals = seriesList.flatMap(s => s.values);
  const min = opts.min !== undefined ? opts.min : Math.min(...allVals);
  const max = opts.max !== undefined ? opts.max : Math.max(...allVals);
  const span = Math.max(1e-6, max - min);
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const toX = (i, len) => padL + (i / Math.max(1, len - 1)) * plotW;
  const toY = (v) => padT + plotH - ((v - min) / span) * plotH;

  const zeroLine = (min < 0 && max > 0)
    ? `<line x1="${padL}" y1="${toY(0).toFixed(1)}" x2="${w - padR}" y2="${toY(0).toFixed(1)}" stroke="rgba(148,163,184,0.35)" stroke-width="1" stroke-dasharray="3,3"></line>`
    : '';

  const gridLines = [0, 0.5, 1].map(frac => {
    const y = padT + plotH * (1 - frac);
    const val = min + span * frac;
    const fmt = opts.decimals !== undefined ? val.toFixed(opts.decimals) : Math.round(val);
    return `
      <line x1="${padL}" y1="${y.toFixed(1)}" x2="${w - padR}" y2="${y.toFixed(1)}" stroke="rgba(148,163,184,0.12)" stroke-width="1"></line>
      <text x="${padL - 5}" y="${(y + 3).toFixed(1)}" text-anchor="end" fill="#94a3b8" font-size="8.5" font-weight="600">${fmt}</text>
    `;
  }).join('');

  const seriesSvg = seriesList.map(s => {
    const vals = s.values;
    const pts = vals.map((v, i) => `${toX(i, vals.length).toFixed(1)},${toY(v).toFixed(1)}`);
    const area = s.fill
      ? `<polygon points="${padL},${padT + plotH} ${pts.join(' ')} ${w - padR},${padT + plotH}" fill="${s.color}" fill-opacity="0.14"></polygon>`
      : '';
    const dots = vals.map((v, i) => {
      const cx = toX(i, vals.length).toFixed(1);
      const cy = toY(v).toFixed(1);
      const isLast = i === vals.length - 1;
      return `<circle cx="${cx}" cy="${cy}" r="${isLast ? 3.2 : 2}" fill="${s.color}" fill-opacity="${isLast ? 1 : 0.75}"></circle>`;
    }).join('');
    return `
      ${area}
      <polyline points="${pts.join(' ')}" fill="none" stroke="${s.color}" stroke-width="${s.width || 2.1}" stroke-linecap="round" stroke-linejoin="round" ${s.dash ? `stroke-dasharray="${s.dash}"` : ''}></polyline>
      ${dots}
    `;
  }).join('');

  const xLabels = (labels || []).map((lbl, i) => {
    if (i > 0 && i < labels.length - 1 && i % 2 === 1) return '';
    const x = toX(i, labels.length).toFixed(1);
    return `<text x="${x}" y="${h - 4}" text-anchor="middle" fill="#94a3b8" font-size="8.5" font-weight="600">${escapeHtml(lbl)}</text>`;
  }).join('');

  return `
    <svg viewBox="0 0 ${w} ${h}" class="spark-multi" role="img" aria-label="${escapeHtml(opts.label || 'Trend chart')}">
      ${gridLines}
      ${zeroLine}
      ${seriesSvg}
      ${xLabels}
    </svg>
  `;
}

let trendsRange = 8;
let trendsScrubIdx = null;

function renderTrends(weight, targetWeight, ftp) {
  const t = state.trends;
  const labelsAll = t.labels || ['W-7', 'W-6', 'W-5', 'W-4', 'W-3', 'W-2', 'W-1', 'Now'];
  const ctlAll = [...t.ctlSeries.slice(0, -1), state.ctl];
  const atlAll = [...t.atlSeries.slice(0, -1), state.atl];
  const tsbAll = [...t.tsbSeries.slice(0, -1), state.tsb];
  const wtAll = [...t.weightSeries.slice(0, -1), weight];
  const ftpAll = [...t.eFtpSeries.slice(0, -1), ftp];
  const sleepAll = t.sleepSeries || [7.6, 8.1, 7.9, 8.5, 8.2, 8.8, 9.1, 9.6];
  const hrvAll = t.hrvSeries || [38, 41, 39, 43, 42, 44, 46, 45];
  const distAll = t.weeklyDistanceKm || [118, 134, 152, 98, 146, 165, 138, 121];
  const timeAll = t.weeklyTimeHrs || [4.6, 5.2, 6.0, 3.9, 5.7, 6.4, 5.4, 4.8];

  const sliceLen = Math.min(trendsRange, labelsAll.length);
  const start = labelsAll.length - sliceLen;
  const labels = labelsAll.slice(start);
  const ctlArr = ctlAll.slice(start);
  const atlArr = atlAll.slice(start);
  const tsbArr = tsbAll.slice(start);
  const wtArr = wtAll.slice(start);
  const ftpArr = ftpAll.slice(start);
  const sleepArr = sleepAll.slice(start);
  const hrvArr = hrvAll.slice(start);
  const distArr = distAll.slice(start);
  const timeArr = timeAll.slice(start);
  const totalDistKm = Math.round(distArr.reduce((a, b) => a + b, 0));
  const totalTimeHrs = timeArr.reduce((a, b) => a + b, 0);
  const avgDistKm = Math.round(totalDistKm / Math.max(1, distArr.length));
  const avgTimeHrs = totalTimeHrs / Math.max(1, timeArr.length);
  const fmtHrs = (hrs) => {
    const h = Math.floor(hrs);
    const m = Math.round((hrs - h) * 60);
    return `${h}h ${String(m).padStart(2, '0')}m`;
  };
  const avgTimeFmt = fmtHrs(avgTimeHrs);

  const idx = trendsScrubIdx !== null && trendsScrubIdx < labels.length ? trendsScrubIdx : labels.length - 1;
  const ctlVal = ctlArr[idx];
  const atlVal = atlArr[idx];
  const tsbVal = tsbArr[idx];
  const wtVal = wtArr[idx];
  const ftpVal = ftpArr[idx];
  const sleepVal = sleepArr[idx];
  const hrvVal = hrvArr[idx];

  const wPkgNow = (ftp / weight).toFixed(2);
  const wPkgTarget = (ftp / targetWeight).toFixed(2);
  const kgToGo = Math.max(0, weight - targetWeight).toFixed(1);
  const wtDelta = (wtArr[wtArr.length - 1] - wtArr[0]).toFixed(1);
  const ftpDelta = ftpArr[ftpArr.length - 1] - ftpArr[0];
  const mallorca4mTarget = Math.round((state.climbTargetWkg || 5.0) * targetWeight);
  const est4mFromFtp = Math.round(ftp * 1.16);
  const gapToMallorca = mallorca4mTarget - est4mFromFtp;

  const wrap = $('trends-view');
  if (!wrap) return;
  wrap.innerHTML = `
    <div class="card" style="padding:9px 12px;">
      <div class="trends-toolbar">
        <div class="range-pills">
          <button type="button" class="range-pill ${trendsRange === 4 ? 'is-active' : ''}" data-range="4">4W</button>
          <button type="button" class="range-pill ${trendsRange === 8 ? 'is-active' : ''}" data-range="8">8W</button>
        </div>
        <div class="scrub-readout">Inspecting: <strong>${escapeHtml(labels[idx])}</strong>${trendsScrubIdx !== null ? ' · <button type="button" class="link-btn" id="trends-reset-scrub">Latest</button>' : ''}</div>
      </div>
    </div>

    <section class="card">
      <div class="card-head">
        <span>Fitness / Fatigue / Form</span>
        <span>${escapeHtml(labels[idx])} · CTL ${ctlVal} · ATL ${atlVal} · TSB ${tsbVal >= 0 ? '+' + tsbVal : tsbVal}</span>
      </div>
      <div class="chart-box">
        ${buildMultiChartSvg([
          { values: ctlArr, color: '#38bdf8', width: 2.3, fill: true },
          { values: atlArr, color: '#f59e0b', width: 2.0, dash: '4,2' },
          { values: tsbArr, color: '#22c55e', width: 2.0 }
        ], labels, { label: 'PMC chart' })}
        <div class="chart-legend">
          <span style="color:#38bdf8;">● CTL ${ctlVal}</span>
          <span style="color:#f59e0b;">┄ ATL ${atlVal}</span>
          <span style="color:#22c55e;">● TSB ${tsbVal >= 0 ? '+' + tsbVal : tsbVal}</span>
        </div>
      </div>
    </section>

    <section class="card">
      <div class="card-head">
        <span>Weekly Volume</span>
        <span>${sliceLen}W Avg · ${escapeHtml(labels[idx])}</span>
      </div>
      <div class="grid-3" style="margin-bottom:8px;">
        <div class="metric">
          <div class="metric-lbl">Avg Distance</div>
          <div class="metric-val">${avgDistKm} km</div>
          <div class="metric-sub">${distArr[idx]} km (${escapeHtml(labels[idx])})</div>
        </div>
        <div class="metric">
          <div class="metric-lbl">Avg Time</div>
          <div class="metric-val ok">${avgTimeFmt}</div>
          <div class="metric-sub">${fmtHrs(timeArr[idx])} (${escapeHtml(labels[idx])})</div>
        </div>
        <div class="metric">
          <div class="metric-lbl">${sliceLen}W Totals</div>
          <div class="metric-val">${totalDistKm} km</div>
          <div class="metric-sub">${fmtHrs(totalTimeHrs)} riding</div>
        </div>
      </div>
      <div class="chart-box">
        ${buildMultiChartSvg([
          { values: distArr, color: '#38bdf8', width: 2.3, fill: true },
          { values: timeArr.map(h => Math.round(h * 25)), color: '#22c55e', width: 1.9, dash: '4,2' }
        ], labels, { label: 'Weekly distance and riding time' })}
        <div class="chart-legend">
          <span style="color:#38bdf8;">● Distance (${distArr[idx]} km)</span>
          <span style="color:#22c55e;">┄ Time (${fmtHrs(timeArr[idx])})</span>
        </div>
      </div>
    </section>

    <section class="card">
      <div class="card-head">
        <span>Weight &amp; W/kg Trajectory</span>
        <span>${wtDelta <= 0 ? wtDelta : '+' + wtDelta} kg · ${kgToGo} kg to go</span>
      </div>
      <div class="grid-3" style="margin-bottom:8px;">
        <div class="metric">
          <div class="metric-lbl">${escapeHtml(labels[idx])} Weight</div>
          <div class="metric-val">${wtVal.toFixed(1)}</div>
          <div class="metric-sub">${wPkgNow} W/kg now</div>
        </div>
        <div class="metric">
          <div class="metric-lbl">At ${targetWeight.toFixed(0)} kg</div>
          <div class="metric-val ok">${wPkgTarget}</div>
          <div class="metric-sub">W/kg @ ${ftp} W</div>
        </div>
        <div class="metric">
          <div class="metric-lbl">4m Gate Gap</div>
          <div class="metric-val" style="color:${gapToMallorca <= 0 ? '#22c55e' : '#f59e0b'};">${gapToMallorca <= 0 ? 'On track' : '-' + gapToMallorca + ' W'}</div>
          <div class="metric-sub">vs ${mallorca4mTarget} W goal</div>
        </div>
      </div>
      <div class="chart-box">
        ${buildMultiChartSvg([
          { values: wtArr, color: '#22c55e', width: 2.3, fill: true }
        ], labels, { decimals: 1, min: Math.min(...wtArr) - 0.6, max: Math.max(...wtArr) + 0.6, label: 'Weight trend' })}
      </div>
    </section>

    <section class="card">
      <div class="card-head">
        <span>eFTP &amp; Recovery Trends</span>
        <span>${ftpDelta >= 0 ? '+' + ftpDelta : ftpDelta} W (${sliceLen}W)</span>
      </div>
      <div class="grid-3" style="margin-bottom:8px;">
        <div class="metric">
          <div class="metric-lbl">eFTP</div>
          <div class="metric-val">${ftpVal} W</div>
          <div class="metric-sub">4m Peak: ${state.fourMinPeak ? state.fourMinPeak + ' W' : 'Log in ⚙'}</div>
        </div>
        <div class="metric">
          <div class="metric-lbl">Sleep</div>
          <div class="metric-val ok">${sleepVal.toFixed(1)}h</div>
          <div class="metric-sub">Last: ${escapeHtml(state.sleep)}</div>
        </div>
        <div class="metric">
          <div class="metric-lbl">HRV</div>
          <div class="metric-val">${hrvVal} ms</div>
          <div class="metric-sub">Baseline ~42 ms</div>
        </div>
      </div>
      <div class="chart-box">
        ${buildMultiChartSvg([
          { values: ftpArr, color: '#a855f7', width: 2.3, fill: true },
          { values: hrvArr.map(v => Math.round(240 + (v - 35) * 4)), color: '#38bdf8', width: 1.6, dash: '3,3' }
        ], labels, { label: 'eFTP and HRV index' })}
        <div class="chart-legend">
          <span style="color:#a855f7;">● eFTP (${ftpVal} W)</span>
          <span style="color:#38bdf8;">┄ HRV Index (${hrvVal} ms)</span>
        </div>
      </div>
    </section>
  `;

  wrap.querySelectorAll('.range-pill').forEach(btn => {
    btn.addEventListener('click', () => {
      trendsRange = parseInt(btn.dataset.range, 10) || 8;
      trendsScrubIdx = null;
      render();
    });
  });

  $('trends-reset-scrub')?.addEventListener('click', () => {
    trendsScrubIdx = null;
    render();
  });

  wrap.querySelectorAll('.chart-box').forEach(box => {
    const pickIdx = (clientX) => {
      const rect = box.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(0.999, (clientX - rect.left) / Math.max(1, rect.width)));
      trendsScrubIdx = Math.min(labels.length - 1, Math.floor(ratio * labels.length));
      render();
    };
    box.addEventListener('click', (e) => pickIdx(e.clientX));
  });
}


const TOP_LOCAL_CLIMBS = [
  {
    id: 'brockley-combe-tall-pine-pb',
    group: 'local',
    name: 'Brockley Combe to Tall Pine Sign',
    type: 'Climb',
    distanceKm: 1.4,
    elevM: 104,
    pb: 'Personal Best · Tall Pine Sign',
    summary: 'Top local climb with steep ramps and a sustained push to the Tall Pine sign.',
    points: [
      [51.3840, -2.7390, 48],
      [51.3785, -2.7520, 138],
      [51.3742, -2.7655, 178]
    ]
  },
  {
    id: 'cheddar-gorge-climb',
    group: 'local',
    name: 'Cheddar Gorge Climb',
    type: 'Climb',
    distanceKm: 4.3,
    elevM: 205,
    pb: null,
    summary: 'Sustained limestone gorge ascent for threshold and climbing pacing.',
    points: [
      [51.2805, -2.7685, 45],
      [51.2870, -2.7560, 145],
      [51.2945, -2.7420, 250]
    ]
  },
  {
    id: 'leigh-woods-climb',
    name: 'Leigh Woods / Bridge Valley Climb',
    type: 'Climb',
    distanceKm: 1.6,
    elevM: 86,
    pb: null,
    summary: 'Short punchy climb ideal for 4-minute VO2 repeats and openers.',
    points: [
      [51.4545, -2.6280, 22],
      [51.4550, -2.6360, 68],
      [51.4530, -2.6460, 108]
    ]
  }
];

const MALLORCA_RIDES = [
  {
    id: 'alcudia-pollenca-bay-loop',
    group: 'mallorca',
    name: 'Alcúdia · Pollença Bay Easy Loop',
    type: 'Easy',
    distanceKm: 34.2,
    elevM: 210,
    pb: null,
    summary: 'Flat coastal spin and recovery flush starting from Port d\'Alcúdia.',
    points: [
      [39.8395, 3.1214, 4],
      [39.8540, 3.1120, 8],
      [39.8780, 3.0950, 12],
      [39.9035, 3.0815, 6],
      [39.8395, 3.1214, 4]
    ]
  },
  {
    id: 'alcudia-sa-pobla-muro-spin',
    group: 'mallorca',
    name: 'Alcúdia · Sa Pobla · Muro Spin',
    type: 'Easy',
    distanceKm: 52.8,
    elevM: 320,
    pb: null,
    summary: 'Aerobic Z1/Z2 loop under 80 km with gentle rollers.',
    points: [
      [39.8395, 3.1214, 4],
      [39.8120, 3.0840, 18],
      [39.7700, 3.0240, 32],
      [39.7350, 3.0580, 48],
      [39.8395, 3.1214, 4]
    ]
  },
  {
    id: 'alcudia-ermita-victoria',
    group: 'mallorca',
    name: 'Alcúdia · Ermita de la Victòria',
    type: 'Climb',
    distanceKm: 26.5,
    elevM: 640,
    pb: null,
    summary: 'Short peninsula climb starting from Alcúdia for VO2/threshold work.',
    points: [
      [39.8395, 3.1214, 4],
      [39.8565, 3.1420, 55],
      [39.8710, 3.1540, 185],
      [39.8765, 3.1635, 345],
      [39.8395, 3.1214, 4]
    ]
  },
  {
    id: 'alcudia-cap-formentor',
    group: 'mallorca',
    name: 'Alcúdia · Cap de Formentor Out & Back',
    type: 'Climb',
    distanceKm: 66.4,
    elevM: 1280,
    pb: null,
    summary: 'Coastal ridge climbing day under 80 km with exposed wind.',
    points: [
      [39.8395, 3.1214, 4],
      [39.9035, 3.0815, 10],
      [39.9480, 3.1640, 275],
      [39.9610, 3.2080, 220],
      [39.8395, 3.1214, 4]
    ]
  },
  {
    id: 'alcudia-femenia-lluc',
    group: 'mallorca',
    name: 'Alcúdia · Coll de Femenia / Lluc',
    type: 'Climb',
    distanceKm: 74.6,
    elevM: 1420,
    pb: null,
    summary: 'Tramuntana climbing ride under 80 km from Alcúdia.',
    points: [
      [39.8395, 3.1214, 4],
      [39.8820, 3.0180, 62],
      [39.8650, 2.9520, 290],
      [39.8250, 2.8850, 525],
      [39.8395, 3.1214, 4]
    ]
  }
];

let routesFilter = 'all';

function haversineMeters(lat1, lon1, lat2, lon2) {
  const R = 6371000;
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) *
    Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function interpolateRouteTrackpoints(points, stepMeters = 150) {
  if (!Array.isArray(points) || points.length === 0) return [];
  const out = [];
  const baseMs = Date.now();
  let cumDistM = 0;

  for (let i = 0; i < points.length - 1; i++) {
    const [lat1, lon1, ele1] = points[i];
    const [lat2, lon2, ele2] = points[i + 1];
    const segDistM = Math.max(1, haversineMeters(lat1, lon1, lat2, lon2));
    const steps = Math.max(1, Math.round(segDistM / stepMeters));

    for (let s = 0; s < steps; s++) {
      const frac = s / steps;
      const lat = lat1 + (lat2 - lat1) * frac;
      const lon = lon1 + (lon2 - lon1) * frac;
      const ele = ele1 + (ele2 - ele1) * frac;
      const distAtPt = cumDistM + segDistM * frac;
      const elapsedSec = Math.round(distAtPt / 7.5); // ~27 km/h reference pacing
      out.push({
        lat,
        lon,
        ele: Number(ele.toFixed(1)),
        time: new Date(baseMs + elapsedSec * 1000).toISOString()
      });
    }
    cumDistM += segDistM;
  }

  const [lastLat, lastLon, lastEle] = points[points.length - 1];
  const finalSec = Math.round(cumDistM / 7.5);
  out.push({
    lat: lastLat,
    lon: lastLon,
    ele: Number(Number(lastEle).toFixed(1)),
    time: new Date(baseMs + finalSec * 1000).toISOString()
  });
  return out;
}

function buildDetailedGpx(route) {
  const nowIso = new Date().toISOString();
  const densePts = interpolateRouteTrackpoints(route.points, 150);
  const trkpts = densePts
    .map(p => `        <trkpt lat="${p.lat.toFixed(6)}" lon="${p.lon.toFixed(6)}"><ele>${p.ele}</ele><time>${p.time}</time></trkpt>`)
    .join('\n');
  const rtepts = route.points.map(([lat, lon, ele], idx) => {
    const label = idx === 0 ? 'Start' : (idx === route.points.length - 1 ? 'Finish' : `Waypoint ${idx}`);
    return `    <rtept lat="${Number(lat).toFixed(6)}" lon="${Number(lon).toFixed(6)}"><ele>${Number(ele).toFixed(1)}</ele><name>${escapeHtml(route.name)} - ${label}</name></rtept>`;
  }).join('\n');
  const pbLine = route.pb ? ` · ${route.pb}` : '';
  return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="Coach Ana PWA v9.15" xmlns="http://www.topografix.com/GPX/1/1" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:schemaLocation="http://www.topografix.com/GPX/1/1 http://www.topografix.com/GPX/1/1/gpx.xsd">
  <metadata>
    <name>${escapeHtml(route.name)}</name>
    <desc>Distance: ${route.distanceKm} km · Elevation: ${route.elevM} m · Type: ${route.type}${escapeHtml(pbLine)}</desc>
    <time>${nowIso}</time>
  </metadata>
  <trk>
    <name>${escapeHtml(route.name)}</name>
    <type>Cycling</type>
    <trkseg>
${trkpts}
    </trkseg>
  </trk>
  <rte>
    <name>${escapeHtml(route.name)}</name>
    <type>Cycling</type>
${rtepts}
  </rte>
</gpx>`;
}

function downloadRouteGpx(route) {
  const xml = buildDetailedGpx(route);
  const blob = new Blob([xml], { type: 'application/gpx+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${route.id}.gpx`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function copyRouteGpxXml(route) {
  const xml = buildDetailedGpx(route);
  if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
    try {
      await navigator.clipboard.writeText(xml);
      return true;
    } catch {}
  }
  const ta = document.createElement('textarea');
  ta.value = xml;
  ta.setAttribute('readonly', '');
  ta.style.cssText = 'position:fixed;left:-9999px;top:0;';
  document.body.appendChild(ta);
  ta.select();
  let ok = false;
  try { ok = document.execCommand('copy'); } catch {}
  ta.remove();
  return ok;
}

function renderRouteCard(r, key) {
  const tagCls = r.type === 'Climb' ? 'climb' : 'easy';
  return `
    <div class="route-card">
      <div class="route-top">
        <div class="route-name">${escapeHtml(r.name)}</div>
        <span class="route-tag ${tagCls}">${escapeHtml(r.type)}</span>
      </div>
      <div class="route-meta">${r.distanceKm.toFixed(1)} km · ${r.elevM} m elev · Detailed GPX (Komoot &amp; Karoo 2)</div>
      ${r.pb ? `<div class="route-pb">★ ${escapeHtml(r.pb)}</div>` : ''}
      <div class="route-desc">${escapeHtml(r.summary)}</div>
      <div class="route-actions">
        <button type="button" class="gpx-btn" data-gpx-key="${escapeHtml(key)}">Export GPX (Komoot / Karoo)</button>
      </div>
    </div>
  `;
}

function renderRoutesView() {
  const routesEl = $('routes-view');
  if (!routesEl) return;
  const showLocal = routesFilter === 'all' || routesFilter === 'local';
  const showMallorca = routesFilter === 'all' || routesFilter === 'mallorca';
  const allByKey = {};
  TOP_LOCAL_CLIMBS.forEach((r, i) => { allByKey[`local:${i}`] = r; });
  MALLORCA_RIDES.forEach((r, i) => { allByKey[`mallorca:${i}`] = r; });

  routesEl.innerHTML = `
    <section class="card">
      <div class="card-head"><span>Mallorca &amp; Top Local Climbs</span><span>5 Mallorca Rides</span></div>
      <div class="route-filters">
        <button type="button" class="route-filter ${routesFilter === 'all' ? 'is-active' : ''}" data-rfilter="all">All</button>
        <button type="button" class="route-filter ${routesFilter === 'mallorca' ? 'is-active' : ''}" data-rfilter="mallorca">Mallorca (5)</button>
        <button type="button" class="route-filter ${routesFilter === 'local' ? 'is-active' : ''}" data-rfilter="local">Top Local Climbs</button>
      </div>
      ${showMallorca ? `
        <div class="route-section-lbl">Mallorca Rides · Alcúdia (&lt; 80 km)</div>
        ${MALLORCA_RIDES.map((r, i) => renderRouteCard(r, `mallorca:${i}`)).join('')}
      ` : ''}
      ${showLocal ? `
        <div class="route-section-lbl">Top Local Climbs</div>
        ${TOP_LOCAL_CLIMBS.map((r, i) => renderRouteCard(r, `local:${i}`)).join('')}
      ` : ''}
      <div id="routes-gpx-status" class="metric-sub">Ready to export detailed GPX files.</div>
    </section>
  `;

  routesEl.querySelectorAll('.route-filter').forEach(btn => {
    btn.addEventListener('click', () => {
      routesFilter = btn.dataset.rfilter || 'all';
      renderRoutesView();
    });
  });

  routesEl.querySelectorAll('.gpx-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const route = allByKey[btn.dataset.gpxKey || ''];
      if (!route) return;
      downloadRouteGpx(route);
      const st = $('routes-gpx-status');
      if (st) st.textContent = `Downloaded ${route.id}.gpx (${route.distanceKm.toFixed(1)} km · ${route.elevM} m).`;
    });
  });
}

function renderSecondaryTabs(weight, targetWeight, ftp) {
  const trendsEl = $('trends-view');
  const coachEl = $('coach-view');
  const debriefEl = $('debrief-view');
  const planEl = $('plan-view');
  const routesEl = $('routes-view');

  trendsEl?.classList.toggle('hidden', state.activeTab !== 'Trends');
  coachEl?.classList.toggle('hidden', state.activeTab !== 'Coach');
  debriefEl?.classList.toggle('hidden', state.activeTab !== 'Debrief');
  planEl?.classList.toggle('hidden', state.activeTab !== '7-Day Plan');
  routesEl?.classList.toggle('hidden', state.activeTab !== 'Routes');

  if (state.activeTab === 'Trends') {
    renderTrends(weight, targetWeight, ftp);
  } else if (state.activeTab === 'Coach') {
    const tsbSign = state.tsb >= 0 ? `+${state.tsb}` : `${state.tsb}`;
    const note = SCIENCE_NOTES[0];
    const { todayAbbr, item: todayPlan } = getTodayPlanItem(state);
    const isRestStatus = todayPlan && String(todayPlan.status || '').toLowerCase() === 'rest';
    const didRideYesterday = state.latestRide && state.latestRide.date === (() => {
      const d = new Date();
      d.setDate(d.getDate() - 1);
      return d.toISOString().slice(0, 10);
    })();
    const rxTitle = todayPlan
      ? `${todayPlan.day}: ${todayPlan.title}`
      : 'Rest / Recovery Day';
    const rxBadge = todayPlan ? `${todayPlan.day} · ${todayPlan.status}` : `TSB ${tsbSign}`;
    const rxNote = isRestStatus
      ? `Scheduled rest/recovery day after ${didRideYesterday ? `yesterday's ride (${state.latestRide.title})` : 'recent load'}. Form is ${tsbSign} (${state.sleep} sleep, HRV ${state.hrv} ms)—protect the ${Math.round(targetWeight * 2.0)} g/day protein floor.`
      : `Form is fresh (${tsbSign}) with ${state.sleep} sleep and HRV ${state.hrv} ms. Target: ${todayPlan ? todayPlan.target : 'Keep easy volume controlled'}. Protect the ${Math.round(targetWeight * 2.0)} g/day protein floor.`;
    if (coachEl) {
      coachEl.innerHTML = `
        <section class="card">
          <div class="card-head"><span>Today's Prescription (${todayAbbr})</span><span>${escapeHtml(rxBadge)}</span></div>
          <div class="ride-title">${escapeHtml(rxTitle)}</div>
          <div class="ride-meta">${escapeHtml(rxNote)}</div>
        </section>
        <section class="card">
          <div class="card-head"><span>4-Min Climbing Gate</span><span>${state.climbTargetWkg.toFixed(1)} W/kg</span></div>
          <div class="ride-meta">4-min power target is ${Math.round(state.climbTargetWkg * targetWeight)} W at ${targetWeight.toFixed(1)} kg (currently ${Math.round(state.climbTargetWkg * weight)} W at ${weight.toFixed(1)} kg).</div>
        </section>
        <section class="card">
          <div class="card-head"><span>Ask Coach Ana</span><span>Local Q&amp;A</span></div>
          <div class="metric-sub" style="margin-bottom:8px;">Ask about today's session, VO2 targets, Z2 pacing, TSB/recovery, or fueling.</div>
          <div class="qa-form">
            <input id="coach-qa-input" type="text" placeholder="e.g. Should I do VO2 repeats tomorrow?" />
            <button type="button" class="primary" id="coach-qa-send">Ask</button>
          </div>
          <div class="qa-chips" style="margin-top:8px;">
            <button type="button" class="qa-chip" data-qa="VO2 & climbing target?">VO2 target</button>
            <button type="button" class="qa-chip" data-qa="How is my recovery & TSB?">Recovery</button>
            <button type="button" class="qa-chip" data-qa="Fueling & protein check">Fueling</button>
          </div>
          <div id="coach-qa-log" class="qa-log" style="margin-top:10px;">
            ${(Array.isArray(state.coachQaHistory) ? state.coachQaHistory : []).slice(-6).reverse().map(entry => `
              <div class="qa-entry">
                <div class="qa-q"><strong>You:</strong> ${escapeHtml(entry.q)}</div>
                <div class="qa-a"><strong>Ana:</strong> ${escapeHtml(entry.a)}</div>
              </div>
            `).join('')}
          </div>
          ${(Array.isArray(state.coachQaHistory) && state.coachQaHistory.length) ? `<button type="button" class="link-btn" id="coach-qa-clear" style="margin-top:8px;">Clear history</button>` : ''}
        </section>
        <section class="card">
          <div class="card-head"><span>Science Notes · Evidence Guardrails</span><span>${note.shortTag}</span></div>
          <div class="ride-title" style="margin-bottom:4px;">${note.title}</div>
          <div class="metric-sub" style="margin-bottom:8px;">${note.citation} (narrative review)</div>
          <ul class="evidence-list">
            ${note.takeaways.map(item => `<li><strong>${item.label}:</strong> ${item.text}</li>`).join('')}
          </ul>
        </section>
      `;
      const submitQa = (presetText) => {
        const input = $('coach-qa-input');
        const question = (presetText !== undefined ? presetText : (input ? input.value : '')).trim();
        if (!question) return;
        const answer = answerCoachQuestion(question, state);
        if (!Array.isArray(state.coachQaHistory)) state.coachQaHistory = [];
        state.coachQaHistory.push({ q: question, a: answer, at: new Date().toISOString() });
        saveState(state);
        if (input) input.value = '';
        render();
      };
      $('coach-qa-send')?.addEventListener('click', () => submitQa());
      $('coach-qa-input')?.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          submitQa();
        }
      });
      coachEl.querySelectorAll('.qa-chip').forEach(btn => {
        btn.addEventListener('click', () => submitQa(btn.dataset.qa || ''));
      });
      $('coach-qa-clear')?.addEventListener('click', () => {
        state.coachQaHistory = [];
        saveState(state);
        render();
      });
    }
  } else if (state.activeTab === 'Debrief') {
    if (debriefEl) {
      const ranges = computeZones(ftp);
      const z1z2 = (state.latestRide.zones[0]?.pct || 0) + (state.latestRide.zones[1]?.pct || 0);
      const z3plus = 100 - z1z2;
      const metaChips = String(state.latestRide.meta || '')
        .split('·')
        .map(s => s.trim())
        .filter(Boolean);
      const stackSegs = state.latestRide.zones
        .filter(z => (z.pct || 0) > 0)
        .map(z => `<div class="zone-stack-seg" style="width:${z.pct}%;--seg-color:${z.color};" title="${escapeHtml(z.id)} ${z.pct}%"></div>`)
        .join('');
      debriefEl.innerHTML = `
        <section class="card">
          <div class="debrief-hero">
            <div>
              <div class="debrief-kicker">${escapeHtml(state.latestRide.date)} · Ride Debrief</div>
              <div class="ride-title">${escapeHtml(state.latestRide.title)}</div>
            </div>
            <div class="stars-row" id="debrief-stars">${renderStarsHtml(state.latestRide.rating, true)}</div>
          </div>
          <div class="debrief-chips">
            ${metaChips.map(c => `<span class="debrief-chip">${escapeHtml(c)}</span>`).join('')}
          </div>
          <div class="grid-3" style="margin-top:11px;">
            <div class="metric">
              <div class="metric-lbl">FTP Ref</div>
              <div class="metric-val">${ftp} W</div>
              <div class="metric-sub">${(ftp / weight).toFixed(2)} W/kg</div>
            </div>
            <div class="metric">
              <div class="metric-lbl">Z1–Z2 Share</div>
              <div class="metric-val ok">${z1z2}%</div>
              <div class="metric-sub">Aerobic base</div>
            </div>
            <div class="metric">
              <div class="metric-lbl">Z3+ Share</div>
              <div class="metric-val">${z3plus}%</div>
              <div class="metric-sub">Hills / surges</div>
            </div>
          </div>
          <div class="card-head" style="margin-top:12px;margin-bottom:6px;">
            <span>Power Distribution</span>
            <span>FTP ${ftp} W</span>
          </div>
          <div class="zone-stack" aria-label="Power zone distribution bar">${stackSegs}</div>
          <div class="zones-list">
            ${state.latestRide.zones.map((z, i) => `
              <div class="zone-row" style="--z-color:${z.color}; --z-pct:${z.pct}%">
                <div class="zone-bar-bg"></div>
                <div class="zone-left"><span class="zone-bar-cap"></span><span class="zone-name">${z.id} · ${z.name}</span></div>
                <div class="zone-right">
                  <span class="zone-range">${ranges[i].range}</span>
                  <span class="zone-pct">${z.pct}%</span>
                </div>
              </div>
            `).join('')}
          </div>
          <div class="debrief-note">
            Easy volume stays durable; Z3+ surges on Bristol climbs are normal.
          </div>
        </section>
      `;
      debriefEl.querySelectorAll('.star-btn').forEach(btn => {
        btn.addEventListener('click', () => {
          const val = parseInt(btn.dataset.star, 10) || 0;
          state.latestRide.rating = state.latestRide.rating === val ? 0 : val;
          saveState(state);
          render();
        });
      });
    }
  } else if (state.activeTab === '7-Day Plan') {
    if (planEl) {
      const urls = getIntervalsUrls();
      planEl.innerHTML = `
        <section class="card">
          <div class="card-head"><span>7-Day Microcycle</span><span>FTP ${ftp} W</span></div>
          <div class="metric-sub" style="margin-bottom:8px;">Rationale: Z1/Z2 builds durable volume without spiking fatigue; heavy/VO2 days stay protected for mitochondrial &amp; CRF gains (Storoschuk et al., 2025).</div>
          <div class="verdict-cta" style="flex-wrap:wrap;margin-bottom:10px;">
            <button type="button" class="primary" id="push-7day-btn">Push 7-Day Calendar</button>
            <a class="ext-link" href="${urls.calendar}" target="_top">Intervals Calendar</a>
            <a class="ext-link" href="${urls.workouts}" target="_top">Workouts Library</a>
          </div>
          <div id="plan-push-status" class="metric-sub" style="margin-bottom:8px;">Tap Push to send a session to Intervals.icu.</div>
          <div class="plan-list">
            ${state.plan.map((item, idx) => {
              const color = getPlanAccent(item);
              const isOpen = expandedPlanIdx === idx;
              const statusCls = 'status-' + (item.status || 'ready').toLowerCase();
              return `
                <div class="plan-item ${isOpen ? 'is-open' : ''}" style="--p-color:${color};" data-toggle-idx="${idx}">
                  <div class="plan-row-main">
                    <div class="zone-left" style="min-width:0;flex:1;">
                      <span class="day-pill">${item.day}</span>
                      <div style="min-width:0;">
                        <div class="plan-title">${escapeHtml(item.title)}</div>
                        <div class="metric-sub">${escapeHtml(item.target)}${item.zone ? ` · <span style="color:${color};font-weight:700;">${escapeHtml(item.zone)}</span>` : ''}</div>
                      </div>
                    </div>
                    <div class="zone-right">
                      <span class="zone-badge ${statusCls}">${escapeHtml(item.status)}</span>
                      <span class="chev" aria-hidden="true">${isOpen ? '▾' : '▸'}</span>
                    </div>
                  </div>
                  ${isOpen ? `
                    <div class="plan-details">
                      ${item.why ? `<div class="detail-line"><strong>Why:</strong> ${escapeHtml(item.why)}</div>` : ''}
                      ${(item.warmupMin !== undefined || item.mainMin !== undefined || item.cooldownMin !== undefined) ? `<div class="detail-line"><strong>Duration:</strong> ${(item.warmupMin ?? 15) + (item.mainMin ?? 45) + (item.cooldownMin ?? 15)} min (Warm-up ${item.warmupMin ?? 15}m · Main ${item.mainMin ?? 45}m · Cooldown ${item.cooldownMin ?? 15}m)</div>` : ''}${item.details ? `<div class="detail-line"><strong>Session:</strong> ${escapeHtml(item.details)}</div>` : `<div class="detail-line"><strong>Session:</strong> Tap Edit to add warm-up, main set, and cooldown notes.</div>`}
                      ${item.fueling ? `<div class="detail-line"><strong>Fueling:</strong> ${escapeHtml(item.fueling)}</div>` : ''}
                      <div class="plan-actions">
                        <button type="button" class="edit-workout-btn" data-edit-idx="${idx}">Edit</button>
                        <button type="button" class="push-workout-btn" data-plan-idx="${idx}">Push to Intervals</button>
                      </div>
                    </div>
                  ` : ''}
                </div>
              `;
            }).join('')}
          </div>
        </section>
      `;
      $('push-7day-btn')?.addEventListener('click', () => {
        pushAllPlanToIntervals('plan-push-status');
      });
      planEl.querySelectorAll('.plan-item').forEach(card => {
        card.addEventListener('click', (e) => {
          if (e.target.closest('button')) return;
          const i = parseInt(card.dataset.toggleIdx, 10);
          expandedPlanIdx = expandedPlanIdx === i ? null : i;
          render();
        });
      });
      planEl.querySelectorAll('.edit-workout-btn').forEach(btn => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          const i = parseInt(btn.dataset.editIdx, 10);
          openPlanEditor(i);
        });
      });
      planEl.querySelectorAll('.push-workout-btn').forEach(btn => {
        btn.addEventListener('click', (e) => {
          e.stopPropagation();
          const i = parseInt(btn.dataset.planIdx, 10);
          const targetItem = state.plan[i];
          if (targetItem) pushWorkoutToIntervals(targetItem, 'plan-push-status');
        });
      });
    }
  } else if (state.activeTab === 'Routes') {
    renderRoutesView();
  }
}

function render() {
  document.documentElement.style.setProperty('--font-scale', String(state.fontScale || 1));
  const weight = Number(state.weightKg) || 86.5;
  const targetWeight = Number(state.targetWeightKg) || 78.0;
  const ftp = Number(state.ftp) || 280;
  const wPkg = (ftp / weight).toFixed(2);
  const kgToGo = Math.max(0, weight - targetWeight).toFixed(1);
  const w4mNow = Math.round(state.climbTargetWkg * weight);
  const w4mTarget = Math.round(state.climbTargetWkg * targetWeight);
  const vo2Low = Math.round(ftp * 1.12);
  const vo2High = Math.round(ftp * 1.20);
  const proteinFloor = Math.round(targetWeight * 2.0);
  const tsbSign = state.tsb >= 0 ? `+${state.tsb}` : `${state.tsb}`;

  setText('synced-label', `Synced ${state.syncedAt}`);
  setText('welcome-tsb-pill', `TSB ${tsbSign}`);
  setText('welcome-ftp-pill', `${ftp} W · ${wPkg} W/kg`);
  setText('welcome-wt-pill', `${weight.toFixed(1)} kg → ${targetWeight.toFixed(0)} kg`);
  const welcomeOverlay = $('welcome-overlay');
  if (welcomeOverlay) {
    welcomeOverlay.classList.toggle('hidden', Boolean(state.welcomeDismissed));
  }

  setText('tsb-val', tsbSign);
  setText('load-sub', `CTL ${state.ctl} · ATL ${state.atl}`);
  setText('ftp-val', `${ftp}W`);
  setText('ftp-sub', `${wPkg} W/kg · ${state.ftpSource}`);
  setText('weight-val', weight.toFixed(1));
  setText('weight-sub', `${kgToGo} kg to ${targetWeight.toFixed(1)} kg`);
  setText('sleep-val', state.sleep);
  setText('hrv-val', `${state.hrv}`);
  setText('peak-meta', `FTP source: ${state.ftpSource} · 4m Peak: ${state.fourMinPeak ? state.fourMinPeak + ' W' : '--'}`);

  setText('ride-date', state.latestRide.date);
  setText('ride-title', state.latestRide.title);
  setText('ride-meta', state.latestRide.meta);
  const ovStars = $('overview-stars');
  if (ovStars) ovStars.innerHTML = renderStarsHtml(state.latestRide.rating, false);

  setText('mallorca-goal', `${state.climbTargetWkg.toFixed(1)} W/kg 4-Min Goal`);
  setText('m-now', `${w4mNow} W`);
  setText('m-now-lbl', `4m @ ${weight.toFixed(1)}kg`);
  setText('m-target', `${w4mTarget} W`);
  setText('m-target-lbl', `4m @ ${targetWeight.toFixed(1)}kg`);
  setText('m-vo2', `${vo2Low}–${vo2High} W`);

  setText('zones-ftp-lbl', `POWER ZONES · FTP ${ftp} W`);
  const ranges = computeZones(ftp);
  const zonesEl = $('zones-list');
  if (zonesEl) {
    zonesEl.innerHTML = state.latestRide.zones.map((z, i) => `
      <div class="zone-row" style="--z-color:${z.color}; --z-pct:${z.pct}%">
        <div class="zone-bar-bg"></div>
        <div class="zone-left">
          <span class="zone-bar-cap"></span>
          <span class="zone-name">${z.id} · ${z.name}</span>
          ${z.badge ? `<span class="zone-badge">${z.badge}</span>` : ''}
        </div>
        <div class="zone-right">
          <span class="zone-range">${ranges[i].range}</span>
          <span class="zone-pct">${z.pct}%</span>
        </div>
      </div>
    `).join('');
  }

  setText('cut-to-go', `${kgToGo} kg to go`);
  setText('protein-val', `${proteinFloor} g/day`);
  setText('protein-sub', `1.8–2.0 g/kg at ${targetWeight.toFixed(0)} kg`);

  document.querySelectorAll('.tab').forEach(btn => {
    btn.classList.toggle('is-active', btn.dataset.tab === state.activeTab);
  });
  $('overview-view')?.classList.toggle('hidden', state.activeTab !== 'Overview');
  $('secondary-shell')?.classList.toggle('hidden', state.activeTab === 'Overview');
  if (state.activeTab !== 'Overview') {
    setText('secondary-title', state.activeTab);
    renderSecondaryTabs(weight, targetWeight, ftp);
  }
}

document.addEventListener('DOMContentLoaded', () => {
  try {
    render();
  } catch (err) {
    const app = document.querySelector('.app');
    if (app) {
      const pre = document.createElement('pre');
      pre.style.cssText = 'color:#fca5a5;background:#2a0d12;padding:10px;border-radius:8px;white-space:pre-wrap;';
      pre.textContent = 'Render error: ' + (err && err.message ? err.message : String(err));
      app.prepend(pre);
    }
  }

  document.querySelectorAll('.tab').forEach(btn => {
    btn.addEventListener('click', () => {
      state.activeTab = btn.dataset.tab;
      saveState(state);
      render();
    });
  });

  $('back-overview')?.addEventListener('click', () => {
    state.activeTab = 'Overview';
    saveState(state);
    render();
  });

  $('aa-btn')?.addEventListener('click', () => {
    state.fontScale = state.fontScale >= 1.18 ? 1 : +(state.fontScale + 0.06).toFixed(2);
    saveState(state);
    render();
  });

  $('sync-btn')?.addEventListener('click', () => {
    const now = new Date();
    state.syncedAt = now.toTimeString().slice(0, 5);
    saveState(state);
    render();
  });

  const ftpModal = $('ftp-modal');
  const ftpInput = $('ftp-input');
  const weightInput = $('weight-input');
  const apiKeyInput = $('api-key-input');

  const openModal = () => {
    if (!ftpModal || !ftpInput || !weightInput || !apiKeyInput) return;
    ftpInput.value = state.ftp;
    weightInput.value = state.weightKg;
    apiKeyInput.value = state.intervalsApiKey || '';
    const athleteInput = $('athlete-id-input');
    if (athleteInput) athleteInput.value = state.intervalsAthleteId || '0';
    ftpModal.classList.remove('hidden');
  };

  $('settings-btn')?.addEventListener('click', openModal);
  $('ftp-edit-trigger')?.addEventListener('click', openModal);
  $('close-modal')?.addEventListener('click', () => ftpModal?.classList.add('hidden'));

  $('save-settings')?.addEventListener('click', () => {
    const nextFtp = parseInt(ftpInput.value, 10);
    const nextWeight = parseFloat(weightInput.value);
    const athleteInput = $('athlete-id-input');
    if (nextFtp >= 100 && nextFtp <= 500) state.ftp = nextFtp;
    if (nextWeight >= 40 && nextWeight <= 160) state.weightKg = nextWeight;
    state.intervalsApiKey = apiKeyInput.value.trim();
    if (athleteInput) state.intervalsAthleteId = athleteInput.value.trim() || '0';
    saveState(state);
    ftpModal?.classList.add('hidden');
    render();
  });

  const planModal = $('plan-modal');
  planModal?.querySelectorAll('.step-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const targetId = btn.dataset.stepTarget;
      const step = parseInt(btn.dataset.step, 10) || 5;
      const inp = $(targetId);
      if (!inp) return;
      const cur = parseInt(inp.value, 10) || 0;
      inp.value = String(Math.max(0, cur + step));
      updatePlanTotalPreview();
    });
  });
  ['plan-warmup-input', 'plan-main-input', 'plan-cooldown-input'].forEach(id => {
    $(id)?.addEventListener('input', updatePlanTotalPreview);
  });
  $('close-plan-modal')?.addEventListener('click', () => {
    editingPlanIndex = null;
    $('plan-modal')?.classList.add('hidden');
  });
  planModal?.querySelector('.modal')?.addEventListener('click', (e) => e.stopPropagation());
  planModal?.addEventListener('click', () => {
    editingPlanIndex = null;
    planModal.classList.add('hidden');
  });
  $('save-plan-workout')?.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (editingPlanIndex === null || !state.plan[editingPlanIndex]) return;
    const prev = state.plan[editingPlanIndex];
    const nextTitle = ($('plan-title-input')?.value ?? '').trim() || prev.title;
    const nextTarget = ($('plan-target-input')?.value ?? '').trim() || prev.target;
    const nextStatus = ($('plan-status-input')?.value ?? '').trim() || prev.status;
    const nextWhy = ($('plan-why-input')?.value ?? '').trim();
    const nextWarmup = Math.max(0, parseInt($('plan-warmup-input')?.value, 10) || 0);
    const nextMain = Math.max(0, parseInt($('plan-main-input')?.value, 10) || 0);
    const nextCooldown = Math.max(0, parseInt($('plan-cooldown-input')?.value, 10) || 0);
    const nextTotal = nextWarmup + nextMain + nextCooldown;
    const nextDetails = ($('plan-details-input')?.value ?? '').trim();
    const nextFueling = ($('plan-fueling-input')?.value ?? '').trim();
    state.plan[editingPlanIndex] = {
      ...prev,
      title: nextTitle,
      target: nextTarget,
      status: nextStatus,
      why: nextWhy,
      warmupMin: nextWarmup,
      mainMin: nextMain,
      cooldownMin: nextCooldown,
      totalMin: nextTotal,
      details: nextDetails,
      fueling: nextFueling
    };
    const savedIdx = editingPlanIndex;
    expandedPlanIdx = savedIdx;
    editingPlanIndex = null;
    saveState(state);
    planModal?.classList.add('hidden');
    render();
  });

  $('dismiss-welcome')?.addEventListener('click', () => {
    state.welcomeDismissed = true;
    saveState(state);
    render();
  });

  $('welcome-enter-btn')?.addEventListener('click', () => {
    state.welcomeDismissed = true;
    state.activeTab = 'Overview';
    saveState(state);
    render();
  });

  $('welcome-coach-btn')?.addEventListener('click', () => {
    state.welcomeDismissed = true;
    state.activeTab = 'Coach';
    saveState(state);
    render();
  });

  $('welcome-open-btn')?.addEventListener('click', () => {
    state.welcomeDismissed = false;
    saveState(state);
    render();
  });

  $('help-btn')?.addEventListener('click', () => {
    alert('Coach Ana: Overview telemetry + Z1–Z6 zones, Trends charts, Coach guidance + Science Notes, Debrief, and 7-Day Plan.');
  });

  $('go-coach')?.addEventListener('click', () => {
    state.activeTab = 'Coach';
    saveState(state);
    render();
  });

  $('go-debrief')?.addEventListener('click', () => {
    state.activeTab = 'Debrief';
    saveState(state);
    render();
  });


  // Horizontal swipe between main tabs (ignores modals, tab bar, and chart scrub boxes)
  const TAB_ORDER = ['Overview', 'Trends', 'Coach', 'Debrief', '7-Day Plan', 'Routes'];
  let swipeStartX = 0;
  let swipeStartY = 0;
  let swipeIgnored = false;
  const appEl = document.querySelector('.app');
  appEl?.addEventListener('touchstart', (e) => {
    if (!e.touches || e.touches.length !== 1) { swipeIgnored = true; return; }
    const target = e.target;
    if (target.closest('.welcome-overlay:not(.hidden), .modal-backdrop:not(.hidden), .tabs, .chart-box, input, textarea, select')) {
      swipeIgnored = true;
      return;
    }
    swipeIgnored = false;
    swipeStartX = e.touches[0].clientX;
    swipeStartY = e.touches[0].clientY;
  }, { passive: true });

  appEl?.addEventListener('touchend', (e) => {
    if (swipeIgnored || !e.changedTouches || e.changedTouches.length !== 1) return;
    const dx = e.changedTouches[0].clientX - swipeStartX;
    const dy = e.changedTouches[0].clientY - swipeStartY;
    if (Math.abs(dx) < 65 || Math.abs(dx) < Math.abs(dy) * 1.4) return;
    const curIdx = TAB_ORDER.indexOf(state.activeTab);
    if (curIdx === -1) return;
    const nextIdx = dx < 0
      ? Math.min(TAB_ORDER.length - 1, curIdx + 1)
      : Math.max(0, curIdx - 1);
    if (nextIdx !== curIdx) {
      state.activeTab = TAB_ORDER[nextIdx];
      saveState(state);
      render();
      document.querySelector(`.tab[data-tab="${state.activeTab}"]`)?.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    }
  }, { passive: true });

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').then((reg) => reg.update()).catch(() => {});
  }
});
