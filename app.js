/* 7-Day Meal & Fueling Plan */
const MEAL_STORAGE_KEY = "icu_meal_plan_v1";
const DAY_ORDER = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

const DEFAULT_GROCERY_ITEMS = [
  "Porridge oats, overnight oats & granola",
  "Eggs & extra egg whites",
  "Greek yogurt, skyr & cottage cheese",
  "Chicken breast, turkey mince/meatballs & lean pork/steak",
  "Salmon fillets & white fish (cod/haddock)",
  "Tuna, chickpeas, lentils & black beans",
  "Tofu (optional plant protein swap)",
  "Brown rice, quinoa, new/sweet potatoes, wraps & seeded/sourdough toast",
  "Bananas, berries, apples & pears",
  "Broccoli, spinach, peppers, courgettes, tomatoes, mushrooms & salad greens",
  "Hummus, olive oil & light dressings",
  "Friday night: 2 beers + takeaway of choice"
];

const DEFAULT_MEAL_PLAN = {
  Mon: {
    label: "Training / Load Day",
    offPlan: false,
    options: [
      {
        breakfast: "60–70 g porridge oats + 200 ml semi-skimmed milk + 100 g Greek yogurt (or 25 g whey) + 80 g berries",
        lunch: "130–150 g cooked chicken/turkey breast + 150–180 g cooked rice/quinoa (or 1 large wrap) + 150 g+ roasted veg + 1 tsp oil/dressing",
        dinner: "150–170 g salmon fillet (or 150 g lean steak/chicken) + 200 g new potatoes + 150 g+ steamed greens",
        snack: "1 medium banana + 150 g skyr or cottage cheese",
        note: "Steady carbs to support training load without over-eating."
      },
      {
        breakfast: "60 g overnight oats + 1 grated apple + cinnamon + 150 g high-protein yogurt",
        lunch: "1 tin tuna (110–120 g drained) + 80 g mixed beans + 130 g cooked grains + cucumber & lemon-herb dressing",
        dinner: "150 g lean turkey meatballs in tomato-herb sauce + 150 g cooked pasta + large side salad",
        snack: "1 medium apple + 15 g (small handful) almonds",
        note: "Keep sauces light and prioritize lean protein."
      }
    ]
  },
  Tue: {
    label: "Interval / Punch Day",
    offPlan: false,
    options: [
      {
        breakfast: "2–3 scrambled/poached eggs + 2 slices seeded/sourdough toast (~70–80 g) + 100 g spinach/tomatoes",
        lunch: "140 g grilled chicken + 150 g cooked quinoa + 150 g roasted peppers/courgettes + 1 tsp olive oil",
        dinner: "150 g lean beef or turkey mince chilli + 150 g cooked brown rice + 150 g steamed greens",
        snack: "150 g Greek yogurt + 1 tsp (7 g) honey",
        note: "Fuel quality efforts cleanly and hit protein targets."
      },
      {
        breakfast: "180 g Greek yogurt + 35 g measured granola + 1 kiwi + 10 g chia seeds",
        lunch: "150 g prawns or chicken breast + 150 g cooked noodles/rice + 150 g crunchy stir-fry veg",
        dinner: "170 g baked cod or haddock + 180 g baby potatoes + 150 g tenderstem broccoli",
        snack: "3 oatcakes + 30 g hummus + carrot sticks",
        note: "Good recovery protein after higher-intensity work."
      }
    ]
  },
  Wed: {
    label: "Aerobic / Endurance Day",
    offPlan: false,
    options: [
      {
        breakfast: "50–60 g Bircher muesli/oats + 150 g skyr/low-fat Greek yogurt + 100 g berries/grated apple",
        lunch: "130–150 g grilled chicken or 1 tin tuna (115 g) + 1 wholemeal pitta/wrap + salad & 1 tbsp light mayo/hummus",
        dinner: "180–200 g firm tofu or 140 g chicken + 130–150 g cooked jasmine/brown rice + 150–200 g mixed veg",
        snack: "1 medium pear + 150 g cottage cheese",
        note: "Consistent daily deficit (~0.38 kg/wk pace toward 78.0 kg)."
      }
    ]
  },
  Thu: {
    label: "Pre-Friday / Moderate Day",
    offPlan: false,
    options: [
      {
        breakfast: "2 poached eggs + 1–2 slices toast (~40–75 g) + 100 g tomatoes & mushrooms",
        lunch: "300–400 g lentil/veg soup (or 130 g chicken salad) + 1 slice crusty bread (~40 g)",
        dinner: "150 g lean pork tenderloin or chicken + 120–150 g cooked rice (or 1–2 small wraps) + peppers, onions & salad",
        snack: "100 g berries + 150 g skyr",
        note: "Keep evening calories tidy ahead of Friday's planned off-plan night."
      }
    ]
  },
  Fri: {
    label: "Off-Plan Night (2 Beers + Takeaway)",
    offPlan: true,
    options: [
      {
        breakfast: "2 whole eggs + 2–3 egg whites (or 200 g skyr + 100 g berries) + mushrooms/tomatoes",
        lunch: "150 g grilled chicken/turkey or tuna + large bowl of salad/veg with light dressing",
        dinner: "2 beers (2 × 330–500 ml) + takeaway of choice (grilled/tandoori main + salad, or standard portion without extra sides)",
        snack: "1 piece fruit or herbal tea if hungry earlier",
        note: "Planned off-plan evening: enjoy the 2 beers and takeaway, then resume Saturday without guilt."
      }
    ]
  },
  Sat: {
    label: "Long Ride / Weekend Effort",
    offPlan: false,
    options: [
      {
        breakfast: "70–80 g oats + 1 banana + 150 g yogurt/2 eggs (plus 30–60 g/hr carbs on bike if riding >75–90 min)",
        lunch: "1 medium jacket potato (~220 g) or 180 g cooked rice/pasta + 150 g chicken/tuna/beans + salad",
        dinner: "150–170 g chicken, salmon, or lean steak + 180–200 g potatoes/pasta + 150 g+ veg",
        snack: "1 piece fruit + 150 g yogurt (or 2 rice cakes + 12 g nut butter)",
        note: "Replenish glycogen after longer weekend riding while keeping snacks measured."
      }
    ]
  },
  Sun: {
    label: "Recovery / Reset Day",
    offPlan: false,
    options: [
      {
        breakfast: "3-egg veggie omelette with spinach & peppers + 1 slice toast (~35–40 g)",
        lunch: "150 g lean protein (or 1 tin tuna/beans) + large mixed salad or 300 g broth-based veg soup",
        dinner: "140–160 g lean roast or white fish + 100–120 g cooked carbs + 200 g+ non-starchy veg",
        snack: "150 g skyr or cottage cheese + 80 g berries",
        note: "Clean reset after Friday/Saturday so Monday starts light and fresh."
      }
    ]
  }
};

let mealState = {
  day: DAY_ORDER[(new Date().getDay() + 6) % 7] || "Mon",
  view: "meals",
  variantIdx: { Mon: 0, Tue: 0, Wed: 0, Thu: 0, Fri: 0, Sat: 0, Sun: 0 },
  checkedItems: {},
  aiNotes: {}
};

function loadMealState() {
  try {
    const raw = localStorage.getItem(MEAL_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      mealState = {
        ...mealState,
        ...parsed,
        view: parsed.view === "grocery" ? "grocery" : "meals",
        variantIdx: { ...mealState.variantIdx, ...(parsed.variantIdx || {}) },
        checkedItems: { ...(parsed.checkedItems || {}) },
        aiNotes: { ...(parsed.aiNotes || {}) }
      };
    }
  } catch (_) {}
}

function saveMealState() {
  try {
    localStorage.setItem(MEAL_STORAGE_KEY, JSON.stringify(mealState));
  } catch (_) {}
}

function selectMealDay(day) {
  if (!DEFAULT_MEAL_PLAN[day]) return;
  mealState.day = day;
  mealState.view = "meals";
  saveMealState();
  renderMealPlan();
}

function toggleGroceryView() {
  mealState.view = mealState.view === "grocery" ? "meals" : "grocery";
  saveMealState();
  renderMealPlan();
}

function toggleGroceryItem(idx) {
  mealState.checkedItems[idx] = !mealState.checkedItems[idx];
  saveMealState();
  renderMealPlan();
}

function resetGroceryChecks() {
  mealState.checkedItems = {};
  saveMealState();
  renderMealPlan();
}

function cycleDayMeal() {
  const day = mealState.day;
  const dayCfg = DEFAULT_MEAL_PLAN[day];
  if (!dayCfg || !dayCfg.options.length) return;
  mealState.view = "meals";
  mealState.variantIdx[day] = ((mealState.variantIdx[day] || 0) + 1) % dayCfg.options.length;
  delete mealState.aiNotes[day];
  saveMealState();
  renderMealPlan();
}

function renderMealPlan() {
  const bar = document.getElementById("mealDayBar");
  const box = document.getElementById("mealPlanContent");
  const sub = document.getElementById("mealPlanSubtitle");
  const gBtn = document.getElementById("groceryMealBtn");
  if (!box) return;

  const isGrocery = mealState.view === "grocery";
  if (gBtn) {
    gBtn.classList.toggle("grocery-active", isGrocery);
    gBtn.textContent = isGrocery ? "Meals" : "Grocery";
  }

  if (bar) {
    bar.querySelectorAll(".meal-day-btn").forEach(btn => {
      btn.classList.toggle("active", !isGrocery && btn.dataset.day === mealState.day);
    });
  }

  const wLatest = typeof latestMetric === "function" ? latestMetric(cachedWellness, "weight") : null;
  const curWeight = wLatest ? Number(wLatest.val).toFixed(1) : "85.5";
  const toGoal = (Number(curWeight) - 78.0).toFixed(1);
  if (sub) {
    sub.textContent = `Current ${curWeight} kg (${toGoal > 0 ? "-" + toGoal : toGoal} kg to 78.0 kg) • Fridays: 2 beers + takeaway`;
  }

  if (isGrocery) {
    const checkedCount = DEFAULT_GROCERY_ITEMS.filter((_, idx) => !!mealState.checkedItems[idx]).length;
    box.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
        <strong style="font-size:14px;">Weekly Grocery List (${checkedCount}/${DEFAULT_GROCERY_ITEMS.length})</strong>
        <button class="secondary" style="padding:3px 8px; font-size:11px;" onclick="resetGroceryChecks()">Clear Checks</button>
      </div>
      ${DEFAULT_GROCERY_ITEMS.map((item, idx) => {
        const checked = !!mealState.checkedItems[idx];
        return `<label class="grocery-item ${checked ? "checked" : ""}">
          <input type="checkbox" ${checked ? "checked" : ""} onchange="toggleGroceryItem(${idx})" />
          <span>${item}</span>
        </label>`;
      }).join("")}
    `;
    return;
  }

  const dayCfg = DEFAULT_MEAL_PLAN[mealState.day];
  const idx = (mealState.variantIdx[mealState.day] || 0) % dayCfg.options.length;
  const meal = dayCfg.options[idx];
  const badge = dayCfg.offPlan
    ? `<span class="meal-badge-off">Friday Off-Plan: 2 Beers + Takeaway Included</span>`
    : `<span class="sub" style="display:block; margin-top:2px;">${dayCfg.label}</span>`;

  const aiSection = mealState.aiNotes[mealState.day]
    ? `<div class="meal-row"><strong style="color:var(--accent, #38bdf8);">AI Coach Swap:</strong><div style="white-space:pre-line; margin-top:3px;">${mealState.aiNotes[mealState.day]}</div></div>`
    : "";

  box.innerHTML = `
    <div style="margin-bottom:8px;">
      <strong style="font-size:14px;">${mealState.day}</strong>
      ${badge}
    </div>
    <div class="meal-row"><strong>Breakfast:</strong> ${meal.breakfast}</div>
    <div class="meal-row"><strong>Lunch:</strong> ${meal.lunch}</div>
    <div class="meal-row"><strong>Dinner:</strong> ${meal.dinner}</div>
    <div class="meal-row"><strong>Snack:</strong> ${meal.snack}</div>
    <div class="meal-row"><span class="sub">${meal.note}</span></div>
    ${aiSection}
  `;
}

async function generateAiMealIdea() {
  const btn = document.getElementById("aiMealBtn");
  const day = mealState.day;
  const dayCfg = DEFAULT_MEAL_PLAN[day];
  const meal = dayCfg.options[(mealState.variantIdx[day] || 0) % dayCfg.options.length];
  if (btn) { btn.disabled = true; btn.textContent = "..."; }
  try {
    mealState.view = "meals";
    const wLatest = typeof latestMetric === "function" ? latestMetric(cachedWellness, "weight") : null;
    const recentLoad = cachedWellness.slice(-3).map(d => ({ date: d.date, ctl: d.ctl, atl: d.atl, tsb: d.tsb }));
    const prompt = `You are a cycling nutritionist helping an endurance cyclist reach 78.0 kg by 2027-04-26 (currently ${wLatest ? wLatest.val : 85.5} kg).
Day selected: ${day} (${dayCfg.label}).
Rule: Fridays are an off-plan night with 2 beers and a takeaway—do not scold or restrict Friday, just keep the rest of the week balanced around it.
Current meals with gram portions for ${day}: Breakfast: ${meal.breakfast} | Lunch: ${meal.lunch} | Dinner: ${meal.dinner} | Snack: ${meal.snack}.
Recent load: ${JSON.stringify(recentLoad)}.
Give 2 quick, practical meal swap or gram-portion adjustments for ${day} in plain text (no markdown asterisks, max 60 words).`;
    const reply = await callGemini(prompt);
    mealState.aiNotes[day] = reply.trim();
    saveMealState();
    renderMealPlan();
  } catch (err) {
    showError("Meal AI tip failed: " + err.message);
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = "AI Tune"; }
  }
}

function initMealPlan() {
  loadMealState();
  renderMealPlan();
}

let hasBooted = false;
function bootDashboard() {
  if (hasBooted) return;
  hasBooted = true;
  initApp();
  initMealPlan();
  generatePostRideDebrief(false);
}

if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", bootDashboard);
} else {
  bootDashboard();
}
