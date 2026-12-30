const CACHE_VERSION = "coach-ana-v466";

const state = {
  activePage: "page0",
  activeAthlete: "rider",
  athletes: {
    rider: {
      weightKg: 83.0,
      targetWeightKg: 78.0,
      peaks: { p5s: 1067, p4m: 365, p20m: 305 },
      wellnessHistory: [
        { label: "W-8", ctl: 58, atl: 61, tsb: -3 },
        { label: "W-6", ctl: 64, atl: 70, tsb: -6 },
        { label: "W-4", ctl: 71, atl: 78, tsb: -7 },
        { label: "W-2", ctl: 76, atl: 73, tsb: 3 },
        { label: "Now", ctl: 80, atl: 85, tsb: -5 }
      ]
    },
    nikki: {
      weightKg: 64.0,
      targetWeightKg: 62.0,
      peaks: { p5s: 740, p4m: 265, p20m: 225 },
      wellnessHistory: [
        { label: "W-8", ctl: 48, atl: 50, tsb: -2 },
        { label: "W-6", ctl: 52, atl: 56, tsb: -4 },
        { label: "W-4", ctl: 57, atl: 61, tsb: -4 },
        { label: "W-2", ctl: 60, atl: 57, tsb: 3 },
        { label: "Now", ctl: 63, atl: 65, tsb: -2 }
      ]
    }
  }
};

const progressionCache = new Map();

function setActivePage(pageId) {
  state.activePage = pageId;
  document.querySelectorAll(".page").forEach((el) => {
    el.classList.toggle("active", el.id === pageId);
  });
  document.querySelectorAll(".nav-tab[data-page]").forEach((btn) => {
    btn.classList.toggle("is-active", btn.dataset.page === pageId);
  });
  if (pageId === "pageProgression") {
    renderProgressionView(state.activeAthlete);
  }
}

function setActiveAthlete(athleteKey) {
  if (!state.athletes[athleteKey]) return;
  state.activeAthlete = athleteKey;
  document.querySelectorAll(".athlete-toggle .chip").forEach((btn) => {
    btn.classList.toggle("is-active", btn.dataset.athlete === athleteKey);
  });
  if (state.activePage === "pageProgression") {
    renderProgressionView(athleteKey);
  }
}

async function loadProgressionSeries(athleteKey) {
  if (progressionCache.has(athleteKey)) return progressionCache.get(athleteKey);
  const athlete = state.athletes[athleteKey] || state.athletes.rider;
  const payload = {
    weightKg: athlete.weightKg,
    targetWeightKg: athlete.targetWeightKg,
    peaks: athlete.peaks,
    series: athlete.wellnessHistory
  };
  progressionCache.set(athleteKey, payload);
  return payload;
}

function drawProgressionSvg(series) {
  const svg = document.getElementById("progressionChart");
  if (!svg || !Array.isArray(series) || !series.length) return;

  const active = new Set(
    [...document.querySelectorAll("#pageProgression [data-series]:checked")].map((el) => el.dataset.series)
  );

  const w = 640;
  const h = 240;
  const padX = 36;
  const padY = 24;
  const vals = series.flatMap((d) => [d.ctl, d.atl, d.tsb]);
  const minV = Math.min(...vals, -20);
  const maxV = Math.max(...vals, 90);

  const xAt = (i) => padX + (i * (w - padX * 2)) / Math.max(series.length - 1, 1);
  const yAt = (v) => h - padY - ((v - minV) / (maxV - minV || 1)) * (h - padY * 2);

  const pathFor = (key) =>
    series.map((d, i) => `${i === 0 ? "M" : "L"}${xAt(i).toFixed(1)},${yAt(d[key]).toFixed(1)}`).join(" ");

  const zeroY = yAt(0).toFixed(1);
  const labels = series
    .map((d, i) => `<text x="${xAt(i).toFixed(1)}" y="${h - 6}" text-anchor="middle" fill="#9aa7c7" font-size="11">${d.label}</text>`)
    .join("");

  svg.innerHTML = [
    `<line x1="${padX}" y1="${zeroY}" x2="${w - padX}" y2="${zeroY}" stroke="rgba(255,255,255,0.18)" stroke-dasharray="3 3" />`,
    active.has("ctl") ? `<path d="${pathFor("ctl")}" fill="none" stroke="#3b82f6" stroke-width="3" />` : "",
    active.has("atl") ? `<path d="${pathFor("atl")}" fill="none" stroke="#f97316" stroke-width="2.2" />` : "",
    active.has("tsb") ? `<path d="${pathFor("tsb")}" fill="none" stroke="#10b981" stroke-width="2.2" stroke-dasharray="5 3" />` : "",
    labels
  ].join("");

  const legend = document.getElementById("progressionLegend");
  if (legend) {
    legend.innerHTML = [
      `<span>CTL (Fitness)</span>`,
      `<span>ATL (Fatigue)</span>`,
      `<span>TSB (Form)</span>`
    ].join(" · ");
  }
}

async function renderProgressionView(athleteKey = state.activeAthlete) {
  const page = document.getElementById("pageProgression");
  if (!page) return;

  const data = await loadProgressionSeries(athleteKey);
  const slider = document.getElementById("weightSlider");
  const readout = document.getElementById("weightReadout");

  const updateWkg = (kg) => {
    const weight = Number(kg) || data.weightKg;
    if (readout) readout.textContent = `${weight.toFixed(1)} kg`;
    const setMetric = (key, watts) => {
      const el = page.querySelector(`[data-metric="${key}"]`);
      if (el && watts) el.textContent = `${(watts / weight).toFixed(2)} W/kg`;
    };
    setMetric("w5s", data.peaks.p5s);
    setMetric("w4m", data.peaks.p4m);
    setMetric("w20m", data.peaks.p20m);
  };

  if (slider) {
    slider.value = String(data.weightKg);
    slider.oninput = (e) => updateWkg(e.target.value);
  }
  updateWkg(data.weightKg);

  drawProgressionSvg(data.series);

  const first = data.series[0];
  const last = data.series[data.series.length - 1];
  const delta = (last.ctl - first.ctl).toFixed(1);
  const badge = document.getElementById("progressionDeltaBadge");
  if (badge) badge.textContent = `CTL ${delta >= 0 ? "+" : ""}${delta}`;

  const summary = document.getElementById("progressionSummary");
  if (summary) {
    const targetWkg = (data.peaks.p20m / data.targetWeightKg).toFixed(2);
    summary.textContent = `CTL ${first.ctl} → ${last.ctl} (${delta >= 0 ? "+" : ""}${delta}) · TSB ${last.tsb} · Projected 20m at ${data.targetWeightKg.toFixed(1)} kg: ${targetWkg} W/kg.`;
  }
}

function registerServiceWorker() {
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("./sw.js?v=466").catch(() => {});
  }
}

document.addEventListener("click", (e) => {
  const navBtn = e.target.closest(".nav-tab[data-page]");
  if (navBtn) {
    setActivePage(navBtn.dataset.page);
    return;
  }
  const athleteBtn = e.target.closest(".athlete-toggle .chip[data-athlete]");
  if (athleteBtn) {
    setActiveAthlete(athleteBtn.dataset.athlete);
  }
});

document.addEventListener("change", (e) => {
  if (e.target.closest("#pageProgression [data-series]")) {
    renderProgressionView(state.activeAthlete);
  }
});

document.addEventListener("DOMContentLoaded", () => {
  setActivePage(state.activePage);
  registerServiceWorker();
});
