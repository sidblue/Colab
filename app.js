(() => {
  const STORAGE_KEY = 'coach_ana_settings_v1';

  const TILE_PROVIDERS = {
    osm: {
      label: 'OpenStreetMap (Dark)',
      url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
      darkFilter: true,
      options: { maxZoom: 19, attribution: '&copy; OpenStreetMap contributors' }
    },
    osm_light: {
      label: 'OpenStreetMap',
      url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
      darkFilter: false,
      options: { maxZoom: 19, attribution: '&copy; OpenStreetMap contributors' }
    },
    topo: {
      label: 'Topo (OpenTopoMap)',
      url: 'https://tile.opentopomap.org/{z}/{x}/{y}.png',
      darkFilter: false,
      options: { maxZoom: 17, attribution: '&copy; OpenStreetMap, SRTM | &copy; OpenTopoMap' }
    }
  };

  const EFFORT_META = [
    { key: '5s', label: '5s Sprint', short: '5s', color: '#ec4899', sec: 5 },
    { key: '1m', label: '1m Power', short: '1m', color: '#f97316', sec: 60 },
    { key: '5m', label: '5m Peak', short: '5m', color: '#eab308', sec: 300 },
    { key: '20m', label: '20m Power', short: '20m', color: '#38bdf8', sec: 1200 }
  ];

  const DEMO_RIDE = {
    name: 'Aerobic Primer & Cadence Spin',
    distanceKm: 11.7,
    points: 1967,
    weightKg: 86.5,
    effectiveness: {
      grade: 'A+',
      score: 92,
      tag: 'Nailed It',
      title: 'vs. Aerobic Primer & Cadence Spin (+0% load)',
      note: 'Right on prescription — great training stimulus.',
      loadPct: 100,
      loadSub: '20 / 20 TSS',
      intPct: 87,
      intSub: 'IF 0.61 vs 0.55',
      execPct: 88,
      execSub: 'EF 1.50'
    },
    coords: [
      [51.452, -2.605],
      [51.4532, -2.6015],
      [51.4545, -2.5975],
      [51.4558, -2.5935],
      [51.4574, -2.5892],
      [51.4592, -2.5835]
    ],
    wattsSeries: Array.from({ length: 120 }, (_, i) => {
      const base = 165 + Math.sin(i * 0.14) * 32 + Math.cos(i * 0.37) * 18;
      if (i > 68 && i < 98) return Math.round(base + 55 + Math.sin((i - 68) * 0.2) * 25);
      if (i === 104) return 465;
      if (i === 103) return 384;
      return Math.max(85, Math.round(base));
    }),
    efforts: [
      { key: '5s', watts: 465, idx: 104 },
      { key: '1m', watts: 384, idx: 96 },
      { key: '5m', watts: 257, idx: 78 },
      { key: '20m', watts: 215, idx: 56 }
    ]
  };

  let map = null;
  let routeLayer = null;
  let calloutsLayer = null;
  let tileController = null;
  let currentRide = DEMO_RIDE;
  let activeEffortKey = '20m';

  function setMapStatus(msg = '') {
    const el = document.getElementById('map-status');
    if (!el) return;
    el.textContent = msg;
    el.hidden = !msg;
  }

  function loadSettings() {
    try {
      return JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
    } catch (_) {
      return {};
    }
  }

  function saveSettings(patch) {
    const next = { ...loadSettings(), ...patch };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  }

  function attachTileLayer(targetMap, providerKey = 'osm') {
    const containerEl = document.getElementById('debrief-map');
    const order = [providerKey, 'osm', 'topo'].filter((v, i, a) => TILE_PROVIDERS[v] && a.indexOf(v) === i);
    let idx = 0;
    let activeLayer = null;
    let tileErrors = 0;

    const mount = (key) => {
      if (activeLayer) targetMap.removeLayer(activeLayer);
      const cfg = TILE_PROVIDERS[key] || TILE_PROVIDERS.osm;
      tileErrors = 0;
      if (containerEl) {
        containerEl.classList.toggle('debrief-map--dark-tiles', Boolean(cfg.darkFilter));
      }
      activeLayer = L.tileLayer(cfg.url, cfg.options);
      activeLayer.on('tileerror', () => {
        tileErrors += 1;
        if (tileErrors >= 4 && idx + 1 < order.length) {
          idx += 1;
          const nextKey = order[idx];
          setMapStatus(`Switching to ${TILE_PROVIDERS[nextKey].label}...`);
          mount(nextKey);
        }
      });
      activeLayer.on('load', () => setMapStatus(''));
      activeLayer.addTo(targetMap);
    };

    mount(order[idx]);
    return {
      setProvider(key) {
        if (!TILE_PROVIDERS[key]) return;
        idx = Math.max(0, order.indexOf(key));
        mount(key);
      }
    };
  }

  function computeCalloutOffsets(targetMap, efforts) {
    const placed = [];
    const rectsOverlap = (a, b, pad = 7) =>
      !(
        a.x + a.w + pad < b.x ||
        b.x + b.w + pad < a.x ||
        a.y + a.h + pad < b.y ||
        b.y + b.h + pad < a.y
      );

    return efforts.map((e, i) => {
      const pt = targetMap.latLngToLayerPoint(e.latlng);
      const text = `${e.short}: ${Math.round(e.watts)}W`;
      const w = Math.max(66, text.length * 7.2 + 16);
      const h = 24;
      const candidates = [
        { dx: 14, dy: -12 },
        { dx: 14, dy: 16 },
        { dx: -(w + 14), dy: -12 },
        { dx: -(w + 14), dy: 16 },
        { dx: 14, dy: -42 - i * 6 },
        { dx: -(w + 14), dy: -42 - i * 6 },
        { dx: 14, dy: 46 + i * 6 }
      ];
      let chosen = candidates[0];
      let box = { x: pt.x + chosen.dx, y: pt.y + chosen.dy, w, h };
      for (const c of candidates) {
        const candidateBox = { x: pt.x + c.dx, y: pt.y + c.dy, w, h };
        if (!placed.some((p) => rectsOverlap(candidateBox, p))) {
          chosen = c;
          box = candidateBox;
          break;
        }
      }
      placed.push(box);
      return { ...e, text, chosen, box };
    });
  }

  function renderCallouts(targetMap, efforts) {
    if (calloutsLayer) targetMap.removeLayer(calloutsLayer);
    calloutsLayer = L.layerGroup().addTo(targetMap);
    const items = computeCalloutOffsets(targetMap, efforts);

    items.forEach((item) => {
      const isSelected = item.key === activeEffortKey;
      L.circleMarker(item.latlng, {
        radius: isSelected ? 6 : 4.5,
        color: item.color,
        fillColor: item.color,
        fillOpacity: 0.95,
        weight: 2
      }).addTo(calloutsLayer);

      L.polyline(
        [item.latlng, targetMap.layerPointToLatLng([item.box.x + item.box.w / 2, item.box.y + item.box.h / 2])],
        { color: item.color, weight: 1.3, opacity: 0.8, dashArray: '2,3' }
      ).addTo(calloutsLayer);

      const icon = L.divIcon({
        className: 'power-callout-wrap',
        html: `<div style="
          transform: translate(${item.chosen.dx}px, ${item.chosen.dy}px);
          background: rgba(9, 13, 22, 0.94);
          border: 1.5px solid ${item.color};
          color: #f8fafc;
          font: 700 11px/1.2 system-ui, sans-serif;
          padding: 3px 7px;
          border-radius: 6px;
          white-space: nowrap;
          box-shadow: 0 3px 10px rgba(0,0,0,0.5);
          ${isSelected ? 'outline: 2px solid rgba(255,255,255,0.35);' : ''}
        ">${item.text}</div>`,
        iconSize: [0, 0]
      });
      L.marker(item.latlng, { icon, interactive: false }).addTo(calloutsLayer);
    });
  }

  function renderProfileCanvas(ride) {
    const canvas = document.getElementById('power-profile-canvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    const series = ride.wattsSeries || [];
    if (!series.length) return;
    const maxW = Math.max(300, ...series) * 1.1;

    ctx.beginPath();
    series.forEach((val, idx) => {
      const x = (idx / Math.max(1, series.length - 1)) * w;
      const y = h - (val / maxW) * (h - 14) - 6;
      if (idx === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2;
    ctx.stroke();

    ride.efforts.forEach((e) => {
      const meta = EFFORT_META.find((m) => m.key === e.key);
      if (!meta) return;
      const x = ((e.idx || 0) / Math.max(1, series.length - 1)) * w;
      ctx.fillStyle = meta.color;
      ctx.globalAlpha = e.key === activeEffortKey ? 0.25 : 0.1;
      ctx.fillRect(Math.max(0, x - 14), 0, 28, h);
      ctx.globalAlpha = 1;
      ctx.fillRect(x - 1, 0, 2, h);
    });
  }

  function renderEffortCards(ride) {
    const grid = document.getElementById('efforts-grid');
    const weight = Math.max(40, Number(document.getElementById('weight-input').value) || ride.weightKg || 86.5);
    if (!grid) return;

    grid.innerHTML = EFFORT_META.map((meta) => {
      const effort = ride.efforts.find((e) => e.key === meta.key) || { watts: 0 };
      const wkg = (effort.watts / weight).toFixed(2);
      return `
        <div class="effort-card" style="border-top-color:${meta.color};${meta.key === activeEffortKey ? 'box-shadow:0 0 0 1px ' + meta.color : ''}">
          <div style="color:${meta.color};font-size:0.8rem;font-weight:700;">${meta.label}</div>
          <strong>${Math.round(effort.watts)} W</strong>
          <span>${wkg} W/kg</span>
        </div>
      `;
    }).join('');
  }

  function renderEffectiveness(ride) {
    const eff = ride.effectiveness;
    if (!eff) return;
    document.getElementById('eff-grade').innerHTML = `${eff.grade}<br /><small>${eff.score}/100</small>`;
    document.getElementById('eff-tag').textContent = eff.tag;
    document.getElementById('eff-title').textContent = eff.title;
    document.getElementById('eff-note').textContent = eff.note;
    document.getElementById('eff-load-pct').textContent = `${eff.loadPct}%`;
    document.getElementById('eff-load-bar').style.width = `${Math.min(100, eff.loadPct)}%`;
    document.getElementById('eff-load-sub').textContent = eff.loadSub;
    document.getElementById('eff-int-pct').textContent = `${eff.intPct}%`;
    document.getElementById('eff-int-bar').style.width = `${Math.min(100, eff.intPct)}%`;
    document.getElementById('eff-int-sub').textContent = eff.intSub;
    document.getElementById('eff-exec-pct').textContent = `${eff.execPct}%`;
    document.getElementById('eff-exec-bar').style.width = `${Math.min(100, eff.execPct)}%`;
    document.getElementById('eff-exec-sub').textContent = eff.execSub;
  }

  function mappedEfforts(ride) {
    const coords = ride.coords || [];
    return ride.efforts.map((e) => {
      const meta = EFFORT_META.find((m) => m.key === e.key) || { short: e.key, color: '#38bdf8' };
      const cIdx = Math.min(
        Math.max(0, coords.length - 1),
        Math.round(((e.idx || 0) / Math.max(1, (ride.wattsSeries || []).length - 1)) * Math.max(0, coords.length - 1))
      );
      return {
        ...e,
        short: meta.short,
        color: meta.color,
        latlng: coords[cIdx] || [51.4545, -2.5879]
      };
    });
  }

  function renderRide(ride, fit = true) {
    currentRide = ride;
    document.getElementById('debrief-stats').textContent =
      `${ride.distanceKm.toFixed(1)} km · ${ride.points.toLocaleString()} pts · GPS Map`;
    renderEffectiveness(ride);
    renderProfileCanvas(ride);
    renderEffortCards(ride);

    if (!map || typeof L === 'undefined') return;
    if (routeLayer) map.removeLayer(routeLayer);
    routeLayer = L.polyline(ride.coords, { color: '#38bdf8', weight: 3.5 }).addTo(map);
    if (fit && ride.coords.length > 1) {
      map.fitBounds(routeLayer.getBounds(), { padding: [26, 26] });
    }
    renderCallouts(map, mappedEfforts(ride));
  }

  async function syncIntervalsRide() {
    const athleteId = document.getElementById('athlete-id-input').value.trim();
    const apiKey = document.getElementById('api-key-input').value.trim();
    const weightKg = Number(document.getElementById('weight-input').value) || 86.5;
    saveSettings({ athleteId, apiKey, weightKg });

    if (!athleteId || !apiKey) {
      setMapStatus('Enter Athlete ID and API Key to sync Intervals.icu (showing demo ride).');
      renderRide({ ...DEMO_RIDE, weightKg }, false);
      return;
    }

    setMapStatus('Syncing latest ride from Intervals.icu...');
    const auth = 'Basic ' + btoa(`API_KEY:${apiKey}`);
    const oldest = new Date(Date.now() - 14 * 86400000).toISOString().slice(0, 10);
    const newest = new Date().toISOString().slice(0, 10);

    try {
      const res = await fetch(
        `https://intervals.icu/api/v1/athlete/${encodeURIComponent(athleteId)}/activities?oldest=${oldest}&newest=${newest}`,
        { headers: { Authorization: auth } }
      );
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const acts = await res.json();
      const rideAct = (acts || []).find((a) => Array.isArray(a.latlngs) && a.latlngs.length > 1) || (acts || [])[0];
      if (!rideAct) throw new Error('No recent activity with GPS found');

      const streamsRes = await fetch(
        `https://intervals.icu/api/v1/activity/${encodeURIComponent(rideAct.id)}/streams?types=watts,latlng`,
        { headers: { Authorization: auth } }
      );
      const streams = streamsRes.ok ? await streamsRes.json() : [];
      const wattsStream = (streams.find((s) => s.type === 'watts') || {}).data || DEMO_RIDE.wattsSeries;
      const latlngStream = (streams.find((s) => s.type === 'latlng') || {}).data || rideAct.latlngs || DEMO_RIDE.coords;

      const best = (sec) => {
        if (!wattsStream.length) return 0;
        const win = Math.max(1, Math.min(wattsStream.length, sec));
        let sum = 0;
        let maxAvg = 0;
        let maxIdx = 0;
        for (let i = 0; i < wattsStream.length; i++) {
          sum += wattsStream[i] || 0;
          if (i >= win) sum -= wattsStream[i - win] || 0;
          if (i >= win - 1) {
            const avg = sum / win;
            if (avg > maxAvg) {
              maxAvg = avg;
              maxIdx = i;
            }
          }
        }
        return { watts: Math.round(maxAvg || Math.max(...wattsStream)), idx: maxIdx };
      };

      const e5 = best(5);
      const e60 = best(60);
      const e300 = best(300);
      const e1200 = best(1200);

      const syncedRide = {
        ...DEMO_RIDE,
        name: rideAct.name || 'Intervals.icu Ride',
        distanceKm: ((rideAct.distance || 0) / 1000) || DEMO_RIDE.distanceKm,
        points: latlngStream.length || DEMO_RIDE.points,
        weightKg: rideAct.icu_weight || weightKg,
        coords: latlngStream,
        wattsSeries: wattsStream,
        efforts: [
          { key: '5s', ...e5 },
          { key: '1m', ...e60 },
          { key: '5m', ...e300 },
          { key: '20m', ...e1200 }
        ],
        effectiveness: {
          ...DEMO_RIDE.effectiveness,
          title: `vs. ${rideAct.name || 'Intervals.icu Ride'}`,
          loadSub: `${Math.round(rideAct.icu_training_load || 20)} TSS`,
          intSub: `IF ${(rideAct.icu_intensity || 0.61).toFixed(2)}`,
          execSub: `EF ${(rideAct.icu_efficiency_factor || 1.5).toFixed(2)}`
        }
      };

      setMapStatus('');
      renderRide(syncedRide, true);
    } catch (err) {
      setMapStatus(`Intervals sync fallback (${err.message}). Showing demo ride.`);
      renderRide({ ...DEMO_RIDE, weightKg }, false);
    }
  }

  function initMap() {
    if (typeof L === 'undefined') {
      setMapStatus('Map library unavailable');
      return;
    }
    setMapStatus('');
    const selectEl = document.getElementById('map-provider-select');
    const initialProvider = selectEl && TILE_PROVIDERS[selectEl.value] ? selectEl.value : 'osm';

    map = L.map('debrief-map', { zoomControl: true });
    tileController = attachTileLayer(map, initialProvider);

    selectEl.addEventListener('change', () => tileController.setProvider(selectEl.value));
    map.on('zoomend moveend', () => renderCallouts(map, mappedEfforts(currentRide)));
  }

  function wireUi() {
    const saved = loadSettings();
    if (saved.athleteId) document.getElementById('athlete-id-input').value = saved.athleteId;
    if (saved.apiKey) document.getElementById('api-key-input').value = saved.apiKey;
    if (saved.weightKg) document.getElementById('weight-input').value = saved.weightKg;

    document.querySelectorAll('.effort-pill').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeEffortKey = btn.dataset.effort;
        document.querySelectorAll('.effort-pill').forEach((b) => b.classList.toggle('active', b === btn));
        renderProfileCanvas(currentRide);
        renderEffortCards(currentRide);
        if (map) renderCallouts(map, mappedEfforts(currentRide));
      });
    });

    document.getElementById('fit-btn').addEventListener('click', () => {
      if (map && routeLayer) map.fitBounds(routeLayer.getBounds(), { padding: [26, 26] });
    });

    document.getElementById('details-btn').addEventListener('click', () => {
      document.getElementById('efforts-grid').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    });

    document.getElementById('popout-btn').addEventListener('click', () => {
      window.open(window.location.href, '_blank', 'noopener,noreferrer');
    });

    document.getElementById('weight-input').addEventListener('change', () => {
      const w = Number(document.getElementById('weight-input').value) || 86.5;
      saveSettings({ weightKg: w });
      renderEffortCards(currentRide);
    });

    document.getElementById('sync-btn').addEventListener('click', syncIntervalsRide);
    document.getElementById('demo-btn').addEventListener('click', () => {
      setMapStatus('');
      renderRide(DEMO_RIDE, true);
    });
  }

  window.addEventListener('DOMContentLoaded', () => {
    wireUi();
    initMap();
    renderRide(DEMO_RIDE, true);
    if ('serviceWorker' in navigator && window.location.protocol !== 'file:') {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    }
  });
})();
