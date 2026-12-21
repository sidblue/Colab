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
  mallorcaWkg: 5.0,
  trends: {
    ctlSeries: [46, 48, 50, 52, 54, 56, 58, 59],
    atlSeries: [41, 52, 58, 47, 55, 61, 53, 49],
    tsbSeries: [5, -4, -8, 5, -1, -5, 5, 10],
    labels: ['W-7', 'W-6', 'W-5', 'W-4', 'W-3', 'W-2', 'W-1', 'Now'],
    weightSeries: [89.2, 88.7, 88.3, 87.9, 87.5, 87.1, 86.8, 86.5],
    eFtpSeries: [272, 274, 275, 276, 278, 279, 280, 280],
    sleepSeries: [7.6, 8.1, 7.9, 8.5, 8.2, 8.8, 9.1, 9.6],
    hrvSeries: [38, 41, 39, 43, 42, 44, 46, 45]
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
  coachQaHistory: []
};

const STORAGE_KEY = 'coach_ana_state_v7_7';
const LEGACY_KEYS = ['coach_ana_state_v7_6', 'coach_ana_state_v7_5', 'coach_ana_state_v7_4', 'coach_ana_state_v7_3', 'coach_ana_state_v7_2', 'coach_ana_state_v7_1', 'coach_ana_state_v7', 'coach_ana_state_v6', 'coach_ana_state_v5', 'coach_ana_state_v4'];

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
  const id = encodeURIComponent(getIntervalsAthleteId());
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
  const target4m = Math.round((currentState.mallorcaWkg || 5.0) * targetWeight);

  if (q.includes('vo2') || q.includes('4-min') || q.includes('4 min') || q.includes('mallorca') || q.includes('climb')) {
    return `VO2 target is ${Math.round(ftp * 1.12)}–${Math.round(ftp * 1.20)} W (FTP ${ftp} W). For the ${currentState.mallorcaWkg || 5.0} W/kg Mallorca benchmark at ${targetWeight.toFixed(1)} kg, aim for ~${target4m} W on 4-minute climbing efforts while protecting recovery.`;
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

function buildSparklineSvg(values, color, minOverride, maxOverride) {
  const w = 320;
  const h = 66;
  const pad = 6;
  const min = minOverride !== undefined ? minOverride : Math.min(...values);
  const max = maxOverride !== undefined ? maxOverride : Math.max(...values);
  const span = Math.max(1e-6, max - min);
  const pts = values.map((v, i) => {
    const x = pad + (i / Math.max(1, values.length - 1)) * (w - pad * 2);
    const y = h - pad - ((v - min) / span) * (h - pad * 2);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });
  const areaPts = [`${pad},${h - pad}`, ...pts, `${w - pad},${h - pad}`].join(' ');
  return `
    <svg viewBox="0 0 ${w} ${h}" class="spark" role="img" aria-label="Trend chart">
      <polygon points="${areaPts}" fill="${color}" fill-opacity="0.14"></polygon>
      <polyline points="${pts.join(' ')}" fill="none" stroke="${color}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"></polyline>
    </svg>
  `;
}

function renderTrends(weight, targetWeight, ftp) {
  const t = state.trends;
  const ctlLatest = state.ctl;
  const atlLatest = state.atl;
  const tsbLatest = state.tsb;
  const wPkgNow = (ftp / weight).toFixed(2);
  const wPkgTarget = (ftp / targetWeight).toFixed(2);
  const kgToGo = Math.max(0, weight - targetWeight).toFixed(1);

  const ctlArr = [...t.ctlSeries.slice(0, -1), ctlLatest];
  const atlArr = [...t.atlSeries.slice(0, -1), atlLatest];
  const tsbArr = [...t.tsbSeries.slice(0, -1), tsbLatest];
  const wtArr = [...t.weightSeries.slice(0, -1), weight];
  const ftpArr = [...t.eFtpSeries.slice(0, -1), ftp];

  const loadMin = Math.min(...ctlArr, ...atlArr, ...tsbArr);
  const loadMax = Math.max(...ctlArr, ...atlArr, ...tsbArr);

  const wrap = $('trends-view');
  if (!wrap) return;
  wrap.innerHTML = `
    <section class="card">
      <div class="card-head">
        <span>Fitness / Fatigue / Form</span>
        <span>8-Week Model</span>
      </div>
      <div class="grid-3" style="margin-bottom:8px;">
        <div class="metric">
          <div class="metric-lbl">CTL</div>
          <div class="metric-val">${ctlLatest}</div>
        </div>
        <div class="metric">
          <div class="metric-lbl">ATL</div>
          <div class="metric-val" style="color:#f59e0b;">${atlLatest}</div>
        </div>
        <div class="metric">
          <div class="metric-lbl">TSB</div>
          <div class="metric-val ok">${tsbLatest >= 0 ? '+' + tsbLatest : tsbLatest}</div>
        </div>
      </div>
      <div class="chart-box">
        ${buildSparklineSvg(ctlArr, '#38bdf8', loadMin, loadMax)}
        <div class="chart-legend">
          <span style="color:#38bdf8;">● CTL</span>
          <span style="color:#f59e0b;">● ATL</span>
          <span style="color:#22c55e;">● TSB ${tsbLatest >= 0 ? '+' + tsbLatest : tsbLatest}</span>
        </div>
      </div>
    </section>

    <section class="card">
      <div class="card-head">
        <span>Weight &amp; W/kg Trajectory</span>
        <span>${kgToGo} kg to go</span>
      </div>
      <div class="grid-2x2" style="margin-bottom:8px;">
        <div class="metric">
          <div class="metric-lbl">Current W/kg</div>
          <div class="metric-val">${wPkgNow}</div>
          <div class="metric-sub">at ${weight.toFixed(1)} kg</div>
        </div>
        <div class="metric">
          <div class="metric-lbl">At 78 kg Target</div>
          <div class="metric-val ok">${wPkgTarget}</div>
          <div class="metric-sub">FTP ${ftp} W</div>
        </div>
      </div>
      <div class="chart-box">
        ${buildSparklineSvg(wtArr, '#22c55e', Math.min(...wtArr) - 0.5, Math.max(...wtArr) + 0.5)}
        <div class="chart-labels">${t.labels.map(l => `<span>${l}</span>`).join('')}</div>
      </div>
    </section>

    <section class="card">
      <div class="card-head">
        <span>42d eFTP &amp; Recovery</span>
        <span>${state.ftpSource}</span>
      </div>
      <div class="grid-2x2" style="margin-bottom:8px;">
        <div class="metric">
          <div class="metric-lbl">eFTP Trend</div>
          <div class="metric-val">${ftp} W</div>
          <div class="metric-sub">4m Peak: ${state.fourMinPeak ? state.fourMinPeak + ' W' : '--'}</div>
        </div>
        <div class="metric">
          <div class="metric-lbl">Sleep / HRV</div>
          <div class="metric-val ok">${state.sleep}</div>
          <div class="metric-sub">HRV ${state.hrv} ms</div>
        </div>
      </div>
      <div class="chart-box">
        ${buildSparklineSvg(ftpArr, '#a855f7', Math.min(...ftpArr) - 4, Math.max(...ftpArr) + 4)}
      </div>
    </section>
  `;
}

function renderSecondaryTabs(weight, targetWeight, ftp) {
  const trendsEl = $('trends-view');
  const coachEl = $('coach-view');
  const debriefEl = $('debrief-view');
  const planEl = $('plan-view');

  trendsEl?.classList.toggle('hidden', state.activeTab !== 'Trends');
  coachEl?.classList.toggle('hidden', state.activeTab !== 'Coach');
  debriefEl?.classList.toggle('hidden', state.activeTab !== 'Debrief');
  planEl?.classList.toggle('hidden', state.activeTab !== '7-Day Plan');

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
          <div class="card-head"><span>Mallorca Gate</span><span>${state.mallorcaWkg.toFixed(1)} W/kg</span></div>
          <div class="ride-meta">4-min power target is ${Math.round(state.mallorcaWkg * targetWeight)} W at ${targetWeight.toFixed(1)} kg (currently ${Math.round(state.mallorcaWkg * weight)} W at ${weight.toFixed(1)} kg).</div>
        </section>
        <section class="card">
          <div class="card-head"><span>Intervals.icu Links</span><span>Athlete ${getIntervalsAthleteId()}</span></div>
          <div class="verdict-cta" style="flex-wrap:wrap;">
            <a class="ext-link" href="${getIntervalsUrls().calendar}" target="_blank" rel="noopener">Open Calendar</a>
            <a class="ext-link" href="${getIntervalsUrls().activities}" target="_blank" rel="noopener">Activities</a>
            <a class="ext-link" href="${getIntervalsUrls().workouts}" target="_blank" rel="noopener">Workouts</a>
          </div>
          <div id="coach-push-status" class="metric-sub" style="margin-top:8px;">Ready to push workouts when API key is saved in ⚙.</div>
        </section>
        <section class="card">
          <div class="card-head"><span>Ask Coach Ana</span><span>Local Q&amp;A</span></div>
          <div class="metric-sub" style="margin-bottom:8px;">Ask about today's session, VO2 targets, Z2 pacing, TSB/recovery, or fueling.</div>
          <div class="qa-form">
            <input id="coach-qa-input" type="text" placeholder="e.g. Should I do VO2 repeats tomorrow?" />
            <button type="button" class="primary" id="coach-qa-send">Ask</button>
          </div>
          <div class="qa-chips" style="margin-top:8px;">
            <button type="button" class="qa-chip" data-qa="VO2 & Mallorca target?">VO2 target</button>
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
      debriefEl.innerHTML = `
        <section class="card">
          <div class="card-head"><span>${state.latestRide.date}</span><span>Debrief</span></div>
          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
            <div class="ride-title">${state.latestRide.title}</div>
            <div class="stars-row" id="debrief-stars">${renderStarsHtml(state.latestRide.rating, true)}</div>
          </div>
          <div class="ride-meta">${state.latestRide.meta}</div>
          <div class="grid-3" style="margin-top:10px;">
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
          <div class="zones-list" style="margin-top:10px;">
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
          <div class="foot-meta" style="margin-top:10px;">
            <span>Note: Easy volume stays durable; Z3+ surges on Bristol climbs are normal.</span>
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
            <a class="ext-link" href="${urls.calendar}" target="_blank" rel="noopener">Intervals Calendar</a>
            <a class="ext-link" href="${urls.workouts}" target="_blank" rel="noopener">Workouts Library</a>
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
  }
}

function render() {
  document.documentElement.style.setProperty('--font-scale', String(state.fontScale || 1));
  const weight = Number(state.weightKg) || 86.5;
  const targetWeight = Number(state.targetWeightKg) || 78.0;
  const ftp = Number(state.ftp) || 280;
  const wPkg = (ftp / weight).toFixed(2);
  const kgToGo = Math.max(0, weight - targetWeight).toFixed(1);
  const w4mNow = Math.round(state.mallorcaWkg * weight);
  const w4mTarget = Math.round(state.mallorcaWkg * targetWeight);
  const vo2Low = Math.round(ftp * 1.12);
  const vo2High = Math.round(ftp * 1.20);
  const proteinFloor = Math.round(targetWeight * 2.0);
  const tsbSign = state.tsb >= 0 ? `+${state.tsb}` : `${state.tsb}`;

  setText('synced-label', `Synced ${state.syncedAt}`);
  setText(
    'verdict-text',
    state.tsb >= 5 ? `Fresh (${tsbSign}) · Green to train` :
    state.tsb >= -15 ? `Productive (${tsbSign}) · Watch fatigue` :
    `Fatigued (${tsbSign}) · Prioritise recovery`
  );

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

  setText('mallorca-goal', `${state.mallorcaWkg.toFixed(1)} W/kg 4-Min Goal`);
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
  const planModal = $('plan-modal');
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

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').then((reg) => reg.update()).catch(() => {});
  }
});
