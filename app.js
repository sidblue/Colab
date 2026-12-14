/**
 * app.js — Coach Ana PWA Logic
 * Includes:
 *  1. Automatic daily reset of 1–10 Readiness Feel & Rest Day Override at local midnight / tab focus
 *  2. Full Rest Day (0m · 0 TSS) alignment between Coach Ana and 7-Day Plan
 *  3. Unified "Remove" button on any workout card (both Open Slot and On Calendar)
 */

const READINESS_STORAGE_KEY = 'coach_ana_readiness_daily_v2';
const PLAN_STORAGE_KEY = 'coach_ana_seven_day_plan_v2';

const READINESS_LABELS = {
  1: 'Exhausted / unwell',
  2: 'Very depleted',
  3: 'Heavy legs / low',
  4: 'Tired / flat',
  5: 'Below average',
  6: 'Steady / functional',
  7: 'Good / ready',
  8: 'Strong / fresh',
  9: 'Very sharp',
  10: 'Peak / primed',
};

function getLocalDateKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatShortDate(date) {
  return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

function formatDayHeading(date, todayKey) {
  const key = getLocalDateKey(date);
  const short = formatShortDate(date);
  if (key === todayKey) return `Today ${short}`;
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  if (key === getLocalDateKey(tomorrow)) return `Tomorrow ${short}`;
  const weekday = date.toLocaleDateString('en-GB', { weekday: 'short' });
  return `${weekday} ${short}`;
}

/**
 * Loads today's readiness state. Automatically clears score & restOverride
 * whenever the local calendar date changes so yesterday's score never persists.
 */
function loadDailyReadiness() {
  const todayKey = getLocalDateKey();
  try {
    const raw = localStorage.getItem(READINESS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed.dateKey === todayKey) {
        return {
          dateKey: todayKey,
          score: typeof parsed.score === 'number' ? parsed.score : null,
          restOverride: Boolean(parsed.restOverride),
          yesterdayScore: parsed.yesterdayScore ?? null,
        };
      }
      const rolled = {
        dateKey: todayKey,
        score: null,
        restOverride: false,
        yesterdayScore: typeof parsed.score === 'number' ? parsed.score : parsed.yesterdayScore ?? null,
      };
      localStorage.setItem(READINESS_STORAGE_KEY, JSON.stringify(rolled));
      return rolled;
    }
  } catch (_) {}

  const fresh = {
    dateKey: todayKey,
    score: null,
    restOverride: false,
    yesterdayScore: null,
  };
  localStorage.setItem(READINESS_STORAGE_KEY, JSON.stringify(fresh));
  return fresh;
}

function saveDailyReadiness(patch) {
  const current = loadDailyReadiness();
  const next = {
    ...current,
    ...patch,
    dateKey: getLocalDateKey(),
  };
  localStorage.setItem(READINESS_STORAGE_KEY, JSON.stringify(next));
  return next;
}

/**
 * Default 7-day rolling schedule anchored to today's local date.
 */
function buildDefaultWeekDays() {
  const now = new Date();
  const todayKey = getLocalDateKey(now);

  const templates = [
    {
      offset: 0,
      weekBadge: 'WK 0/12',
      baseWorkout: {
        title: 'Easy Recovery Spin',
        durationMinutes: 35,
        tss: 20,
        status: 'Open Slot',
        description: 'Optional light Zone 1 spin if legs feel good.',
      },
    },
    {
      offset: 1,
      weekBadge: 'INTERVALS.ICU · WORKOUT',
      baseWorkout: {
        title: 'Base Aerobic Cadence Spin',
        durationMinutes: 60,
        tss: 38,
        status: 'On Calendar',
        description: 'Warmup: 10m @ 55% (154W) · Main Set: 45m steady endurance @ 95–100 rpm.',
      },
    },
    {
      offset: 2,
      weekBadge: 'INTERVALS.ICU · WORKOUT',
      baseWorkout: {
        title: 'Sweet Spot 3x10m Progression',
        durationMinutes: 69,
        tss: 68,
        status: 'On Calendar',
        description: 'Warmup: 10m 154W, 5m 210W, 3m 140W · Main Set: 3x10m @ 88–94% FTP.',
      },
    },
    {
      offset: 3,
      weekBadge: 'INTERVALS.ICU · WORKOUT',
      baseWorkout: {
        title: 'Endurance Zone 2 Ride',
        durationMinutes: 75,
        tss: 52,
        status: 'On Calendar',
        description: 'Steady aerobic base building with low cardiac drift.',
      },
    },
    {
      offset: 4,
      weekBadge: 'WK 1/12 · REST',
      baseWorkout: null,
    },
    {
      offset: 5,
      weekBadge: 'INTERVALS.ICU · WORKOUT',
      baseWorkout: {
        title: '4-Min Climbing Power Repeats',
        durationMinutes: 90,
        tss: 88,
        status: 'On Calendar',
        description: 'Mallorca climb prep: 4x4m @ 108–112% FTP on 7% gradient.',
      },
    },
    {
      offset: 6,
      weekBadge: 'INTERVALS.ICU · WORKOUT',
      baseWorkout: {
        title: 'Long Aerobic Endurance Ride',
        durationMinutes: 160,
        tss: 119,
        status: 'On Calendar',
        description: 'Sustained Zone 2 climbing durability.',
      },
    },
  ];

  return templates.map((tpl) => {
    const d = new Date(now);
    d.setDate(now.getDate() + tpl.offset);
    return {
      dateKey: getLocalDateKey(d),
      dayLabel: formatDayHeading(d, todayKey),
      weekBadge: tpl.weekBadge,
      manuallyRemoved: false,
      workout: tpl.baseWorkout ? { ...tpl.baseWorkout } : null,
    };
  });
}

function loadWeekDays() {
  const todayKey = getLocalDateKey();
  try {
    const raw = localStorage.getItem(PLAN_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed.anchorDateKey === todayKey && Array.isArray(parsed.days)) {
        return parsed.days;
      }
    }
  } catch (_) {}

  const freshDays = buildDefaultWeekDays();
  localStorage.setItem(
    PLAN_STORAGE_KEY,
    JSON.stringify({ anchorDateKey: todayKey, days: freshDays })
  );
  return freshDays;
}

function saveWeekDays(days) {
  localStorage.setItem(
    PLAN_STORAGE_KEY,
    JSON.stringify({ anchorDateKey: getLocalDateKey(), days })
  );
}

/**
 * Resolves each day's effective card:
 * - Never triggers a low-readiness guard when today's readiness is unlogged (null).
 * - When today's readiness <= 4 OR Rest day override is checked OR workout was removed,
 *   renders a true Full Rest Day (0m · 0 TSS) so Coach and 7-Day Plan match 100%.
 */
function resolvePlanDays(days, readiness, telemetry = { tsb: -4, yesterdayLoad: 213 }) {
  const todayKey = getLocalDateKey();

  return days.map((day) => {
    if (day.manuallyRemoved || !day.workout) {
      return {
        ...day,
        effectiveCard: {
          isRest: true,
          badge: `${day.weekBadge} · FULL REST DAY`,
          title: 'Full Rest Day',
          description: day.manuallyRemoved
            ? 'Workout removed — full off-the-bike recovery.'
            : 'Scheduled full rest day off the bike.',
          durationMinutes: 0,
          tss: 0,
          status: 'Rest Day',
          canRemove: false,
        },
      };
    }

    if (day.dateKey === todayKey) {
      const loggedLow = readiness.score !== null && readiness.score <= 4;
      const forceRest = Boolean(readiness.restOverride) || loggedLow || telemetry.yesterdayLoad >= 200;

      if (forceRest) {
        let reason = 'Full rest day prescribed to absorb yesterday’s load before Week 1 starts tomorrow.';
        if (readiness.restOverride) {
          reason = 'Rest day override active — full off-the-bike recovery (no ride scheduled).';
        } else if (loggedLow) {
          reason = `Today’s readiness logged at ${readiness.score}/10 — full rest day prescribed.`;
        }

        return {
          ...day,
          effectiveCard: {
            isRest: true,
            badge: 'WK 0/12 · FULL REST DAY',
            title: 'Full Rest Day',
            description: reason,
            durationMinutes: 0,
            tss: 0,
            status: 'Rest Day',
            canRemove: false,
          },
        };
      }
    }

    return {
      ...day,
      effectiveCard: {
        isRest: false,
        badge: day.weekBadge,
        title: day.workout.title,
        description: day.workout.description,
        durationMinutes: day.workout.durationMinutes,
        tss: day.workout.tss,
        status: day.workout.status,
        canRemove: true,
      },
    };
  });
}

function buildCoachBriefingHtml(readiness, todayResolvedDay, telemetry = { tsb: -4, yesterdayLoad: 213, yesterdayDuration: '2h 52m' }) {
  const isFullRest = todayResolvedDay?.effectiveCard?.isRest;
  const hasLoggedToday = readiness.score !== null;

  let openingLine = '';
  if (!hasLoggedToday) {
    openingLine = `Good morning! Yesterday's ${telemetry.yesterdayDuration} ride packed a hefty ${telemetry.yesterdayLoad} load (TSB ${telemetry.tsb}). You haven't logged today's readiness feel yet—tap <strong>1–10</strong> below once you check in with your legs.`;
  } else if (readiness.restOverride) {
    openingLine = `Good morning! With <strong>Rest day override</strong> active (readiness ${readiness.score}/10), today is locked in as a full off-the-bike recovery day.`;
  } else if (readiness.score <= 4) {
    openingLine = `Good morning! With today's readiness logged at <strong>${readiness.score}/10</strong> alongside a ${telemetry.tsb} TSB and yesterday's ${telemetry.yesterdayLoad} load, your body needs full absorption before our 12-week Mallorca block kicks off tomorrow.`;
  } else {
    openingLine = `Good morning! Readiness is logged at <strong>${readiness.score}/10</strong> (TSB ${telemetry.tsb}).`;
  }

  const prescriptionLine = isFullRest
    ? `Today's call matches your 7-Day Plan: <strong>Full Rest Day (0m · 0 TSS)</strong>. Keep the powder dry completely—stay off the bike and save your legs for tomorrow's Base Aerobic Cadence Spin.`
    : `Today's scheduled session on your 7-Day Plan is <strong>${todayResolvedDay.effectiveCard.title} (${todayResolvedDay.effectiveCard.durationMinutes}m · ${todayResolvedDay.effectiveCard.tss} TSS)</strong>.`;

  return `
    <p style="margin-top:0;">${openingLine} ${prescriptionLine}</p>
    <p style="margin-bottom:0;">
      <strong>Mallorca 78 kg Climbing Cue:</strong><br/>
      Unlocking your 5.0 W/kg goal (390W 4-min target at 78 kg) is won through smart off-the-bike habits. On low-expenditure rest days like today, keep your plate protein-forward and rich in micronutrients to support cellular repair without deep caloric surpluses.
    </p>
  `;
}

// App State
let state = {
  readiness: loadDailyReadiness(),
  days: loadWeekDays(),
  telemetry: { tsb: -4, yesterdayLoad: 213, yesterdayDuration: '2h 52m' },
};

function renderAll() {
  const todayKey = getLocalDateKey();
  document.getElementById('plan-updated-label').textContent = `12-week plan updated (${todayKey})`;

  // 1. Readiness UI
  const statusEl = document.getElementById('readiness-status-label');
  if (state.readiness.score === null) {
    statusEl.textContent = state.readiness.yesterdayScore
      ? `Not set today (yesterday: ${state.readiness.yesterdayScore}/10)`
      : 'Not set today';
  } else {
    statusEl.textContent = `${state.readiness.score} – ${READINESS_LABELS[state.readiness.score] || ''}`;
  }

  const gridEl = document.getElementById('readiness-buttons');
  gridEl.innerHTML = '';
  for (let i = 1; i <= 10; i++) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = String(i);
    if (state.readiness.score === i) btn.classList.add('selected');
    btn.addEventListener('click', () => {
      state.readiness = saveDailyReadiness({ score: i });
      renderAll();
    });
    gridEl.appendChild(btn);
  }

  const overrideCheckbox = document.getElementById('rest-override-checkbox');
  overrideCheckbox.checked = Boolean(state.readiness.restOverride);

  // 2. Resolve 7-Day Plan
  const resolvedDays = resolvePlanDays(state.days, state.readiness, state.telemetry);
  const todayResolved = resolvedDays.find((d) => d.dateKey === todayKey) || resolvedDays[0];

  // 3. Coach Briefing
  document.getElementById('coach-briefing-text').innerHTML = buildCoachBriefingHtml(
    state.readiness,
    todayResolved,
    state.telemetry
  );

  // 4. 7-Day Plan Header & Summary
  const firstLabel = formatShortDate(new Date());
  const lastDate = new Date();
  lastDate.setDate(lastDate.getDate() + 6);
  document.getElementById('week-range-title').textContent = `${firstLabel} – ${formatShortDate(lastDate)} · 12-Week Plan`;

  let scheduledEvents = 0;
  let totalMinutes = 0;
  let totalTss = 0;

  resolvedDays.forEach((d) => {
    const c = d.effectiveCard;
    if (!c.isRest) {
      if (c.status === 'On Calendar') scheduledEvents += 1;
      totalMinutes += c.durationMinutes;
      totalTss += c.tss;
    }
  });

  document.getElementById('stat-events').textContent = `${scheduledEvents} events`;
  document.getElementById('stat-hours').textContent = `${(totalMinutes / 60).toFixed(1)} hrs`;
  document.getElementById('stat-tss').textContent = `${totalTss} TSS`;

  // 5. Render 7-Day Plan Cards
  const cardsContainer = document.getElementById('seven-day-cards');
  cardsContainer.innerHTML = '';

  resolvedDays.forEach((day, idx) => {
    const card = day.effectiveCard;
    const wrapper = document.createElement('div');
    wrapper.className = 'card';

    wrapper.innerHTML = `
      <div class="day-header">
        <span class="date-title">${day.dayLabel}</span>
        <span class="slot-status ${card.isRest ? 'muted' : ''}">${card.status}</span>
      </div>
      <div class="workout-inner ${card.isRest ? 'rest-day' : ''}">
        <div class="workout-meta">
          <span class="badge ${card.isRest ? 'rest' : 'icu'}">${card.badge}</span>
          <div style="display:flex; align-items:center; gap:8px;">
            <span>${card.durationMinutes}m · ${card.tss} TSS</span>
            ${
              card.canRemove
                ? `<button type="button" class="danger" data-remove-idx="${idx}">Remove</button>`
                : ''
            }
          </div>
        </div>
        <div class="workout-title">${card.title}</div>
        <p class="workout-desc">${card.description}</p>
        ${
          !card.isRest && card.status === 'Open Slot'
            ? `<div class="workout-actions">
                 <button type="button" class="primary" data-push-idx="${idx}">Push to Intervals.icu</button>
               </div>`
            : ''
        }
      </div>
    `;

    cardsContainer.appendChild(wrapper);
  });

  // Bind Remove buttons (works on both Open Slot & On Calendar workouts)
  cardsContainer.querySelectorAll('[data-remove-idx]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      const idx = Number(e.currentTarget.getAttribute('data-remove-idx'));
      state.days[idx].manuallyRemoved = true;
      state.days[idx].workout = null;
      saveWeekDays(state.days);
      renderAll();
    });
  });

  // Bind Push to Intervals.icu buttons
  cardsContainer.querySelectorAll('[data-push-idx]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      const idx = Number(e.currentTarget.getAttribute('data-push-idx'));
      if (state.days[idx].workout) {
        state.days[idx].workout.status = 'On Calendar';
        saveWeekDays(state.days);
        renderAll();
      }
    });
  });
}

// Event Listeners & Midnight Rollover Watcher
document.addEventListener('DOMContentLoaded', () => {
  document.querySelectorAll('.nav-tabs button').forEach((tabBtn) => {
    tabBtn.addEventListener('click', () => {
      const target = tabBtn.getAttribute('data-tab');
      document.querySelectorAll('.nav-tabs button').forEach((b) => b.classList.remove('active'));
      tabBtn.classList.add('active');
      ['overview', 'trends', 'coach', 'debrief', 'plan'].forEach((id) => {
        const el = document.getElementById(`tab-${id}`);
        if (el) el.classList.toggle('hidden', id !== target);
      });
    });
  });

  document.getElementById('rest-override-checkbox').addEventListener('change', (e) => {
    state.readiness = saveDailyReadiness({ restOverride: e.target.checked });
    renderAll();
  });

  const handleRolloverAndRefresh = () => {
    state.readiness = loadDailyReadiness();
    state.days = loadWeekDays();
    renderAll();
  };

  document.getElementById('btn-sync').addEventListener('click', handleRolloverAndRefresh);
  document.getElementById('btn-refresh-coach').addEventListener('click', handleRolloverAndRefresh);
  document.getElementById('btn-refresh-plan').addEventListener('click', handleRolloverAndRefresh);

  document.getElementById('btn-push-week').addEventListener('click', () => {
    state.days = state.days.map((d) => {
      if (d.workout && d.workout.status === 'Open Slot') {
        d.workout.status = 'On Calendar';
      }
      return d;
    });
    saveWeekDays(state.days);
    renderAll();
  });

  document.getElementById('btn-ask-ana').addEventListener('click', () => {
    const input = document.getElementById('ask-ana-input');
    const q = input.value.trim().toLowerCase();
    if (!q) return;
    if (q.includes('rest')) {
      state.readiness = saveDailyReadiness({ restOverride: true });
      renderAll();
    }
    input.value = '';
  });

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      handleRolloverAndRefresh();
    }
  });

  setInterval(() => {
    if (state.readiness.dateKey !== getLocalDateKey()) {
      handleRolloverAndRefresh();
    }
  }, 60_000);

  renderAll();
});
