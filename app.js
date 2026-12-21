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

const STORAGE_KEY = 'coach_ana_state_v2';

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return structuredClone(DEFAULT_STATE);
    return { ...structuredClone(DEFAULT_STATE), ...JSON.parse(raw) };
  } catch {
    return structuredClone(DEFAULT_STATE);
  }
}

function saveState(state) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {}
}

let state = loadState();

function computeZones(ftp) {
  const z1Max = Math.round(ftp * 0.55); // ~154/155
  const z2Max = Math.round(ftp * 0.75); // 210
  const z3Max = Math.round(ftp * 0.90); // 252
  const z4Max = Math.round(ftp * 1.05); // 294
  const z5Max = Math.round(ftp * 1.20); // 336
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
  document.documentElement.style.setProperty('--font-scale', state.fontScale);
  const wPkg = (state.ftp / state.weightKg).toFixed(2);
  const kgToGo = Math.max(0, state.weightKg - state.targetWeightKg).toFixed(1);
  const w4mNow = Math.round(state.mallorcaWkg * state.weightKg);
  const w4mTarget = Math.round(state.mallorcaWkg * state.targetWeightKg);
  const vo2Low = Math.round(state.ftp * 1.12);
  const vo2High = Math.round(state.ftp * 1.20);
  const proteinFloor = Math.round(state.targetWeightKg * 2.0);
  const tsbSign = state.tsb >= 0 ? `+${state.tsb}` : `${state.tsb}`;

  document.getElementById('synced-label').textContent = `Synced ${state.syncedAt}`;
  document.getElementById('verdict-text').textContent =
    state.tsb >= 5 ? `Fresh (${tsbSign}) · Green to train` :
    state.tsb >= -15 ? `Productive (${tsbSign}) · Watch fatigue` :
    `Fatigued (${tsbSign}) · Prioritise recovery`;

  // 2x2 Readiness & Power
  document.getElementById('tsb-val').textContent = tsbSign;
  document.getElementById('load-sub').textContent = `CTL ${state.ctl} · ATL ${state.atl}`;
  document.getElementById('ftp-val').textContent = `${state.ftp}W`;
  document.getElementById('ftp-sub').textContent = `${wPkg} W/kg · ${state.ftpSource}`;
  document.getElementById('weight-val').textContent = `${state.weightKg.toFixed(1)}`;
  document.getElementById('weight-sub').textContent = `${kgToGo} kg to ${state.targetWeightKg.toFixed(1)} kg`;
  document.getElementById('sleep-val').textContent = state.sleep;
  document.getElementById('hrv-val').textContent = `${state.hrv}`;
  document.getElementById('peak-meta').textContent =
    `FTP source: ${state.ftpSource} · 4m Peak: ${state.fourMinPeak ? state.fourMinPeak + ' W' : '--'}`;

  // Latest Ride
  document.getElementById('ride-date').textContent = state.latestRide.date;
  document.getElementById('ride-title').textContent = state.latestRide.title;
  document.getElementById('ride-meta').textContent = state.latestRide.meta;

  // Weather
  document.getElementById('weather-now').textContent = state.weatherNow;
  const grid = document.getElementById('weather-grid');
  grid.classList.toggle('hidden', !state.weatherExpanded);
  grid.innerHTML = state.weatherDays.map(d => `
    <div class="weather-day ${d.clean ? 'is-clean' : ''}">
      <div class="wd-date">${d.day} ${d.clean ? '· BEST' : ''}</div>
      <div class="wd-temp">${d.temp}</div>
      <div class="wd-rain">${d.rain}</div>
    </div>
  `).join('');

  // Mallorca
  document.getElementById('mallorca-goal').textContent = `${state.mallorcaWkg.toFixed(1)} W/kg 4-Min Goal`;
  document.getElementById('m-now').textContent = `${w4mNow} W`;
  document.getElementById('m-now-lbl').textContent = `4m @ ${state.weightKg.toFixed(1)}kg`;
  document.getElementById('m-target').textContent = `${w4mTarget} W`;
  document.getElementById('m-target-lbl').textContent = `4m @ ${state.targetWeightKg.toFixed(1)}kg`;
  document.getElementById('m-vo2').textContent = `${vo2Low}–${vo2High} W`;

  // Power Zones
  document.getElementById('zones-ftp-lbl').textContent = `POWER ZONES · FTP ${state.ftp} W`;
  const ranges = computeZones(state.ftp);
  const zonesEl = document.getElementById('zones-list');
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

  // Fueling guardrails
  document.getElementById('cut-to-go').textContent = `${kgToGo} kg to go`;
  document.getElementById('protein-val').textContent = `${proteinFloor} g/day`;
  document.getElementById('protein-sub').textContent = `1.8–2.0 g/kg at ${state.targetWeightKg.toFixed(0)} kg`;

  // Tabs
  document.querySelectorAll('.tab').forEach(btn => {
    btn.classList.toggle('is-active', btn.dataset.tab === state.activeTab);
  });
  document.getElementById('overview-view').classList.toggle('hidden', state.activeTab !== 'Overview');
  const stub = document.getElementById('secondary-view');
  stub.classList.toggle('hidden', state.activeTab === 'Overview');
  if (state.activeTab !== 'Overview') {
    document.getElementById('secondary-title').textContent = state.activeTab;
    document.getElementById('secondary-body').textContent =
      `Placeholder view for ${state.activeTab}. Overview telemetry, FTP (${state.ftp}W), and Z1–Z6 zones stay synced.`;
  }
}

document.addEventListener('DOMContentLoaded', () => {
  render();

  document.querySelectorAll('.tab').forEach(btn => {
    btn.addEventListener('click', () => {
      state.activeTab = btn.dataset.tab;
      saveState(state);
      render();
    });
  });

  document.getElementById('back-overview').addEventListener('click', () => {
    state.activeTab = 'Overview';
    saveState(state);
    render();
  });

  document.getElementById('weather-toggle').addEventListener('click', () => {
    state.weatherExpanded = !state.weatherExpanded;
    saveState(state);
    render();
  });

  document.getElementById('aa-btn').addEventListener('click', () => {
    state.fontScale = state.fontScale >= 1.18 ? 1 : +(state.fontScale + 0.06).toFixed(2);
    saveState(state);
    render();
  });

  document.getElementById('sync-btn').addEventListener('click', () => {
    const now = new Date();
    state.syncedAt = now.toTimeString().slice(0, 5);
    saveState(state);
    render();
  });

  const ftpModal = document.getElementById('ftp-modal');
  const ftpInput = document.getElementById('ftp-input');
  const weightInput = document.getElementById('weight-input');
  const apiKeyInput = document.getElementById('api-key-input');

  const openModal = () => {
    ftpInput.value = state.ftp;
    weightInput.value = state.weightKg;
    apiKeyInput.value = state.intervalsApiKey || '';
    ftpModal.classList.remove('hidden');
  };

  document.getElementById('settings-btn').addEventListener('click', openModal);
  document.getElementById('ftp-edit-trigger').addEventListener('click', openModal);
  document.getElementById('close-modal').addEventListener('click', () => ftpModal.classList.add('hidden'));

  document.getElementById('save-settings').addEventListener('click', () => {
    const nextFtp = parseInt(ftpInput.value, 10);
    const nextWeight = parseFloat(weightInput.value);
    if (nextFtp >= 100 && nextFtp <= 500) state.ftp = nextFtp;
    if (nextWeight >= 40 && nextWeight <= 160) state.weightKg = nextWeight;
    state.intervalsApiKey = apiKeyInput.value.trim();
    saveState(state);
    ftpModal.classList.add('hidden');
    render();
  });

  document.getElementById('help-btn').addEventListener('click', () => {
    alert('Coach Ana Overview: merged readiness/FTP grid, Latest Ride with Z1–Z6 power zones, collapsible Bristol weather, Mallorca climbing targets, and fueling guardrails.');
  });

  document.getElementById('go-coach').addEventListener('click', () => {
    state.activeTab = 'Coach';
    saveState(state);
    render();
  });

  document.getElementById('go-debrief').addEventListener('click', () => {
    state.activeTab = 'Debrief';
    saveState(state);
    render();
  });

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
});
