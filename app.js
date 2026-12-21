const DEFAULT_STATE = {
  syncedAt: '17:11',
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
  weatherNow: 'Now 9°C · Wind 18 km/h',
  weatherDays: [
    { day: '12-21', temp: '10°C', rain: 'Rain 100% · 21 km/h', clean: false },
    { day: '12-22', temp: '8°C', rain: 'Rain 4% · 16 km/h', clean: true },
    { day: '12-23', temp: '13°C', rain: 'Rain 14% · 25 km/h', clean: false }
  ],
  latestRide: {
    title: 'Extensive Z2 Aerobic Long Ride',
    date: '2026-12-20',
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
  fontScale: 1,
  activeTab: 'Overview',
  weatherExpanded: false,
  intervalsApiKey: '',
  intervalsAthleteId: '0'
};

const STORAGE_KEY = 'coach_ana_state_v3';

function cloneDefault() {
  return JSON.parse(JSON.stringify(DEFAULT_STATE));
}

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return cloneDefault();
    const parsed = JSON.parse(raw);
    const base = cloneDefault();
    return {
      ...base,
      ...parsed,
      latestRide: {
        ...base.latestRide,
        ...(parsed && parsed.latestRide ? parsed.latestRide : {}),
        zones: Array.isArray(parsed && parsed.latestRide && parsed.latestRide.zones) && parsed.latestRide.zones.length === 6
          ? parsed.latestRide.zones
          : base.latestRide.zones
      }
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

  setText('weather-now', state.weatherNow);
  const grid = $('weather-grid');
  if (grid) {
    grid.classList.toggle('hidden', !state.weatherExpanded);
    grid.innerHTML = state.weatherDays.map(d => `
      <div class="weather-day ${d.clean ? 'is-clean' : ''}">
        <div class="wd-date">${d.day} ${d.clean ? '· BEST' : ''}</div>
        <div class="wd-temp">${d.temp}</div>
        <div class="wd-rain">${d.rain}</div>
      </div>
    `).join('');
  }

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
  const ov = $('overview-view');
  const sec = $('secondary-view');
  if (ov) ov.classList.toggle('hidden', state.activeTab !== 'Overview');
  if (sec) {
    sec.classList.toggle('hidden', state.activeTab === 'Overview');
    if (state.activeTab !== 'Overview') {
      setText('secondary-title', state.activeTab);
      setText('secondary-body', `Placeholder view for ${state.activeTab}. Overview telemetry, FTP (${ftp}W), and Z1–Z6 zones stay synced.`);
    }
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

  $('weather-toggle')?.addEventListener('click', () => {
    state.weatherExpanded = !state.weatherExpanded;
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
    ftpModal.classList.remove('hidden');
  };

  $('settings-btn')?.addEventListener('click', openModal);
  $('ftp-edit-trigger')?.addEventListener('click', openModal);
  $('close-modal')?.addEventListener('click', () => ftpModal?.classList.add('hidden'));

  $('save-settings')?.addEventListener('click', () => {
    const nextFtp = parseInt(ftpInput.value, 10);
    const nextWeight = parseFloat(weightInput.value);
    if (nextFtp >= 100 && nextFtp <= 500) state.ftp = nextFtp;
    if (nextWeight >= 40 && nextWeight <= 160) state.weightKg = nextWeight;
    state.intervalsApiKey = apiKeyInput.value.trim();
    saveState(state);
    ftpModal?.classList.add('hidden');
    render();
  });

  $('help-btn')?.addEventListener('click', () => {
    alert('Coach Ana Overview: merged readiness/FTP grid, Latest Ride with Z1–Z6 power zones, collapsible Bristol weather, Mallorca climbing targets, and fueling guardrails.');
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
