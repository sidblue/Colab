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
    `https://intervals.icu/api/v1/athlete/${athleteId}/power-curves.json?curves=r.42d,r.all&type=Ride`,
    `https://intervals.icu/api/v1/athlete/${athleteId}/power-curves.json?curves=42d,0&type=Ride`,
    `https://intervals.icu/api/v1/athlete/${athleteId}/power-curves?curves=42d,all&type=Ride`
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

function drawPdcChart() {
  const canvas = document.getElementById("pdcCanvas"), pillsEl = document.getElementById("pdcPills");
  if (!canvas || !pillsEl) return;
  const dpr = window.devicePixelRatio || 1, rect = canvas.getBoundingClientRect();
  if (!rect.width || !rect.height) return;
  canvas.width = rect.width * dpr; canvas.height = rect.height * dpr;
  const ctx = canvas.getContext("2d"); ctx.scale(dpr, dpr);
  const W = rect.width, H = rect.height; ctx.clearRect(0, 0, W, H);

  if (!cachedPdc || !cachedPdc.some(d => d.w42 || d.wAll)) {
    ctx.fillStyle = "#94a3b8"; ctx.font = "12px -apple-system,sans-serif"; ctx.textAlign = "center";
    ctx.fillText(pdcStatusMsg || "Tap Sync to load power duration curve...", W / 2, H / 2);
    pillsEl.innerHTML = ""; return;
  }

  const wObj = latestMetric(cachedWellness, "weight");
  const kg = wObj ? Number(wObj.val) : 86.0;
  const isWkg = pdcUnit === "wkg";
  const fmt = w => w == null ? "--" : (isWkg ? (w / kg).toFixed(2) : Math.round(w) + "W");
  const valOf = w => w == null ? 0 : (isWkg ? w / kg : w);

  const vals = [];
  cachedPdc.forEach(d => { if (d.w42) vals.push(valOf(d.w42)); if (d.wAll) vals.push(valOf(d.wAll)); });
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
    if (d.wAll) {
      const yA = yFor(valOf(d.wAll));
      ctx.fillStyle = "#475569";
      ctx.fillRect(cx + 2, yA, barW, pad.top + plotH - yA);
    }
    if (d.w42) {
      const y4 = yFor(valOf(d.w42));
      ctx.fillStyle = "#38bdf8";
      ctx.fillRect(cx - barW - 2, y4, barW, pad.top + plotH - y4);
      ctx.fillStyle = "#f8fafc"; ctx.textAlign = "center"; ctx.font = "bold 10px -apple-system,sans-serif";
      ctx.fillText(isWkg ? (d.w42 / kg).toFixed(1) : d.w42, cx - barW / 2 - 2, Math.max(10, y4 - 3));
    }
    ctx.fillStyle = "#94a3b8"; ctx.font = "11px -apple-system,sans-serif"; ctx.textAlign = "center";
    ctx.fillText(d.label, cx, H - 4);
  });

  pillsEl.innerHTML = cachedPdc.map(d => {
    const pct = (d.w42 && d.wAll) ? Math.round((d.w42 / d.wAll) * 100) : null;
    return `<div style="background:#0f172a; border:1px solid var(--border); border-radius:8px; padding:7px 6px; text-align:center;">
      <div class="kpi-label">${d.label} &bull; ${d.tag}</div>
      <div style="font-size:15px; font-weight:800; color:var(--accent); margin:2px 0;">${fmt(d.w42)}</div>
      <div style="font-size:10px; color:var(--muted);">Best ${fmt(d.wAll)}${pct ? ` (${pct}%)` : ""}</div>
    </div>`;
  }).join("");
}
