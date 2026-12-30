const APP_VERSION = 'v466';

const ATHLETE_PROFILES = {
  rider: {
    name: 'Rider',
    weightKg: 83.0,
    goalWeightKg: 78.0,
    anchors: [
      { label: '5s Peak', watts: 1067 },
      { label: '4m Climb', watts: 365 },
      { label: '20m / eFTP', watts: 305 }
    ],
    baseCtl: 58
  },
  nikki: {
    name: 'Nikki',
    weightKg: 64.0,
    goalWeightKg: 64.0,
    anchors: [
      { label: '5s Peak', watts: 620 },
      { label: '4m Climb', watts: 215 },
      { label: '20m / eFTP', watts: 185 }
    ],
    baseCtl: 42
  }
};

const PLAN_DAYS = [
  { day: 'Mon', title: 'Recovery Spin', detail: '45m Z1/Z2 · cadence 90+' },
  { day: 'Tue', title: '4m Climb Repeats', detail: '4 x 4m @ 7.4% gradient (VO2)' },
  { day: 'Wed', title: 'Endurance Base', detail: '90m steady Z2' },
  { day: 'Thu', title: 'Sweet Spot Block', detail: '3 x 12m @ 88–92% FTP' },
  { day: 'Fri', title: 'Rest / Mobility', detail: 'Off-bike core & hip mobility' },
  { day: 'Sat', title: 'Long Aerobic Ride', detail: '3h+ hilly route (fuelling test)' },
  { day: 'Sun', title: 'Tempo Progression', detail: '75m w/ 2 x 20m low Z3' }
];

const PROG_STATE = {
  targetDate: '2027-04-26',
  activeAthlete: 'rider',
  series: { ctl: true, atl: true, tsb: true },
  weightKg: 83.0,
  cache: {}
};

function switchPage(pageId) {
  document.querySelectorAll('.page').forEach((el) => {
    el.classList.toggle('active', el.id === pageId);
  });
  document.querySelectorAll('.nav-tab').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.page === pageId);
  });
  if (pageId === 'pageProgression') {
    renderProgressionView();
  } else if (pageId === 'page0') {
    renderOverview();
  } else if (pageId === 'pagePlan') {
    render7DayCalendar();
  }
}

function setAthlete(key, btnEl) {
  if (!ATHLETE_PROFILES[key]) return;
  PROG_STATE.activeAthlete = key;
  PROG_STATE.weightKg = ATHLETE_PROFILES[key].weightKg;

  document.querySelectorAll('.athlete-switch .chip').forEach((b) => {
    b.classList.toggle('active', b === btnEl);
  });

  renderOverview();
  renderProgressionView();
}

function buildFallbackProgressionSeries(athleteKey, days = 84) {
  const profile = ATHLETE_PROFILES[athleteKey] || ATHLETE_PROFILES.rider;
  const out = [];
  let ctl = profile.baseCtl;
  let atl = ctl + 4;
  const now = Date.now();
  for (let i = days - 1; i >= 0; i--) {
    const wave = Math.sin((days - i) / 7) * 8;
    ctl = Math.max(30, ctl + (0.24 + wave * 0.015));
    atl = Math.max(25, ctl + wave * 1.4);
    const tsb = ctl - atl;
    out.push({
      date: new Date(now - i * 86400000).toISOString().slice(0, 10),
      ctl: Number(ctl.toFixed(1)),
      atl: Number(atl.toFixed(1)),
      tsb: Number(tsb.toFixed(1))
    });
  }
  return out;
}

async function loadProgressionData(athleteKey) {
  if (PROG_STATE.cache[athleteKey]) {
    return PROG_STATE.cache[athleteKey];
  }
  // Hook: replace with your Intervals.icu wellness fetch
  const series = buildFallbackProgressionSeries(athleteKey, 84);
  PROG_STATE.cache[athleteKey] = series;
  return series;
}

async function renderOverview() {
  const profile = ATHLETE_PROFILES[PROG_STATE.activeAthlete];
  const series = await loadProgressionData(PROG_STATE.activeAthlete);
  const latest = series[series.length - 1] || { ctl: 0, atl: 0, tsb: 0 };

  const labelEl = document.getElementById('ovAthleteLabel');
  if (labelEl) labelEl.textContent = profile.name;

  const ctlEl = document.getElementById('ovCtl');
  const atlEl = document.getElementById('ovAtl');
  const tsbEl = document.getElementById('ovTsb');
  const wtEl = document.getElementById('ovWeight');
  if (ctlEl) ctlEl.textContent = latest.ctl.toFixed(0);
  if (atlEl) atlEl.textContent = latest.atl.toFixed(0);
  if (tsbEl) tsbEl.textContent = (latest.tsb >= 0 ? '+' : '') + latest.tsb.toFixed(0);
  if (wtEl) wtEl.textContent = `${profile.goalWeightKg.toFixed(1)} kg`;

  const anchorsEl = document.getElementById('ovPowerAnchors');
  if (anchorsEl) {
    anchorsEl.innerHTML = profile.anchors
      .map(
        (a) =>
          `<article class="card compact"><strong>${a.label}</strong><div class="muted">${a.watts} W · ${(a.watts / PROG_STATE.weightKg).toFixed(2)} W/kg</div></article>`
      )
      .join('');
  }
}

function render7DayCalendar() {
  const listEl = document.getElementById('planList');
  if (!listEl) return;
  listEl.innerHTML = PLAN_DAYS.map(
    (d) =>
      `<div class="plan-item"><div><strong>${d.day} — ${d.title}</strong><div class="muted">${d.detail}</div></div><span class="badge">Planned</span></div>`
  ).join('');
}

async function renderProgressionView() {
  const profile = ATHLETE_PROFILES[PROG_STATE.activeAthlete];
  const series = await loadProgressionData(PROG_STATE.activeAthlete);
  const latest = series[series.length - 1] || { ctl: 0, atl: 0, tsb: 0 };

  const daysLeft = Math.max(
    0,
    Math.ceil((new Date(PROG_STATE.targetDate) - new Date()) / 86400000)
  );
  const cdEl = document.getElementById('progCountdownText');
  if (cdEl) cdEl.textContent = `Target: April 26, 2027 (${daysLeft} days to go)`;

  const ctlEl = document.getElementById('progCtlVal');
  const tsbEl = document.getElementById('progTsbVal');
  if (ctlEl) ctlEl.textContent = latest.ctl.toFixed(0);
  if (tsbEl) tsbEl.textContent = (latest.tsb >= 0 ? '+' : '') + latest.tsb.toFixed(0);

  const athleteEl = document.getElementById('progAthleteLabel');
  if (athleteEl) athleteEl.textContent = `Active rider: ${profile.name}`;

  const slider = document.getElementById('progWeightSlider');
  if (slider) slider.value = String(PROG_STATE.weightKg);

  updateProgWeight(PROG_STATE.weightKg);
  drawProgressionCanvas(series);
}

function toggleProgSeries(key, btnEl) {
  PROG_STATE.series[key] = !PROG_STATE.series[key];
  if (btnEl) btnEl.classList.toggle('active', PROG_STATE.series[key]);
  const data = PROG_STATE.cache[PROG_STATE.activeAthlete];
  if (data) drawProgressionCanvas(data);
}

function updateProgWeight(kgValue) {
  const profile = ATHLETE_PROFILES[PROG_STATE.activeAthlete];
  const kg = Math.max(40, Number(kgValue) || profile.weightKg);
  PROG_STATE.weightKg = kg;

  const readout = document.getElementById('progWeightReadout');
  if (readout) readout.textContent = `${kg.toFixed(1)} kg`;

  const climb4m = profile.anchors.find((a) => a.label === '4m Climb');
  const wkg4m = climb4m ? (climb4m.watts / kg).toFixed(2) : '--';
  const topKpi = document.getElementById('prog4mWkg');
  if (topKpi) topKpi.textContent = `${wkg4m} W/kg`;

  const rowsEl = document.getElementById('progWkgRows');
  if (rowsEl) {
    rowsEl.innerHTML = profile.anchors
      .map(
        (a) =>
          `<div class="wkg-row"><span>${a.label}</span><strong>${(a.watts / kg).toFixed(2)} W/kg</strong></div>`
      )
      .join('');
  }

  const anchorsEl = document.getElementById('progAnchorsGrid');
  if (anchorsEl) {
    anchorsEl.innerHTML = profile.anchors
      .map(
        (a) =>
          `<article class="card compact"><strong>${a.label}</strong><div class="muted">${a.watts} W · ${(a.watts / kg).toFixed(2)} W/kg</div></article>`
      )
      .join('');
  }
}

function drawProgressionCanvas(data) {
  const canvas = document.getElementById('progLoadCanvas');
  if (!canvas || !data.length) return;
  const ctx = canvas.getContext('2d');
  const dpr = window.devicePixelRatio || 1;
  const width = canvas.clientWidth || 640;
  const height = 240;
  canvas.width = width * dpr;
  canvas.height = height * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, height);

  const pad = { top: 16, right: 16, bottom: 26, left: 38 };
  const plotW = width - pad.left - pad.right;
  const plotH = height - pad.top - pad.bottom;

  const activeKeys = ['ctl', 'atl', 'tsb'].filter((k) => PROG_STATE.series[k]);
  const vals = data.flatMap((d) => activeKeys.map((k) => d[k]));
  const minV = Math.min(-30, ...(vals.length ? vals : [0]));
  const maxV = Math.max(95, ...(vals.length ? vals : [95]));

  const xAt = (i) => pad.left + (i / Math.max(1, data.length - 1)) * plotW;
  const yAt = (v) => pad.top + (1 - (v - minV) / (maxV - minV || 1)) * plotH;

  // Gridlines
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
  ctx.lineWidth = 1;
  ctx.fillStyle = '#94a3b8';
  ctx.font = '11px system-ui, sans-serif';
  const steps = 4;
  for (let s = 0; s <= steps; s++) {
    const val = minV + ((maxV - minV) * s) / steps;
    const y = yAt(val);
    ctx.beginPath();
    ctx.moveTo(pad.left, y);
    ctx.lineTo(width - pad.right, y);
    ctx.stroke();
    ctx.fillText(Math.round(val).toString(), 6, y + 4);
  }

  // Zero line for TSB reference
  if (minV < 0 && maxV > 0) {
    const y0 = yAt(0);
    ctx.save();
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = 'rgba(52, 211, 153, 0.35)';
    ctx.beginPath();
    ctx.moveTo(pad.left, y0);
    ctx.lineTo(width - pad.right, y0);
    ctx.stroke();
    ctx.restore();
  }

  const colors = { ctl: '#38bdf8', atl: '#f59e0b', tsb: '#34d399' };
  activeKeys.forEach((key) => {
    ctx.beginPath();
    ctx.strokeStyle = colors[key];
    ctx.lineWidth = 2.2;
    data.forEach((pt, i) => {
      const x = xAt(i);
      const y = yAt(pt[key]);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();
  });
}

window.addEventListener('resize', () => {
  const active = document.getElementById('pageProgression');
  if (active && active.classList.contains('active')) {
    const data = PROG_STATE.cache[PROG_STATE.activeAthlete];
    if (data) drawProgressionCanvas(data);
  }
});

document.addEventListener('DOMContentLoaded', () => {
  renderOverview();
  render7DayCalendar();
  renderProgressionView();

  const swStatus = document.getElementById('swStatus');
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker
      .register('./sw.js?v=466')
      .then(() => {
        if (swStatus) swStatus.textContent = `SW: ${APP_VERSION} active`;
      })
      .catch(() => {
        if (swStatus) swStatus.textContent = 'SW: offline mode';
      });
  } else if (swStatus) {
    swStatus.textContent = 'SW: unsupported';
  }
});
