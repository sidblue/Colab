const APP_VERSION = "v461";
const STORAGE_KEY = "coach_ana_settings";

// Preserve silent TV layout support ONLY if loaded via ?tv=1 on Shield TV
const urlParams = new URLSearchParams(window.location.search);
if (urlParams.get("tv") === "1") {
  document.body.classList.add("tv-mode");
}

const defaultSettings = {
  onboardingComplete: false,
  athleteId: "",
  intervalsApiKey: "",
  geminiApiKey: "",
  ftpOverride: "",
  targetWeight: 78.0,
  goal4mWkg: 5.0,
  voice: "Leda",
  largeText: false
};

function loadSettings() {
  try {
    return { ...defaultSettings, ...JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}") };
  } catch {
    return { ...defaultSettings };
  }
}

function saveSettings(settings) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
}

function applySettings(settings) {
  document.body.classList.toggle("large-text", Boolean(settings.largeText));
  const toggle = document.getElementById("largeTextToggle");
  toggle.classList.toggle("on", Boolean(settings.largeText));
  toggle.textContent = settings.largeText ? "On" : "Off";
  toggle.setAttribute("aria-pressed", String(Boolean(settings.largeText)));

  // Settings modal inputs
  document.getElementById("athleteIdInput").value = settings.athleteId || "";
  document.getElementById("intervalsKeyInput").value = settings.intervalsApiKey || "";
  document.getElementById("geminiKeyInput").value = settings.geminiApiKey || "";
  document.getElementById("ftpInput").value = settings.ftpOverride;
  document.getElementById("targetWtInput").value = settings.targetWeight;
  document.getElementById("goalWkgInput").value = settings.goal4mWkg;
  document.getElementById("voiceSelect").value = settings.voice;

  // Setup modal inputs
  document.getElementById("setupAthleteId").value = settings.athleteId || "";
  document.getElementById("setupIntervalsKey").value = settings.intervalsApiKey || "";
  document.getElementById("setupGeminiKey").value = settings.geminiApiKey || "";
  document.getElementById("setupFtp").value = settings.ftpOverride;
  document.getElementById("setupTargetWt").value = settings.targetWeight;
  document.getElementById("setupGoalWkg").value = settings.goal4mWkg;

  document.getElementById("displayFtp").textContent = settings.ftpOverride ? `${settings.ftpOverride}W` : "255W";
  document.getElementById("displayWtGoal").textContent = `-8.5 kg → ${settings.targetWeight} kg`;
}

function bindSecretToggle(buttonId, inputId) {
  const btn = document.getElementById(buttonId);
  const input = document.getElementById(inputId);
  btn.addEventListener("click", () => {
    const isHidden = input.type === "password";
    input.type = isHidden ? "text" : "password";
    btn.textContent = isHidden ? "Hide" : "Show";
  });
}

function updateSyncTime() {
  const now = new Date();
  const hh = String(now.getHours()).padStart(2, "0");
  const mm = String(now.getMinutes()).padStart(2, "0");
  document.getElementById("syncStatus").textContent = `Synced ${hh}:${mm}`;
}

const setupModal = document.getElementById("setupModal");
const openSetup = () => setupModal.classList.add("open");
const closeSetup = () => setupModal.classList.remove("open");

const settingsModal = document.getElementById("settingsModal");
const openSettings = () => settingsModal.classList.add("open");
const closeSettings = () => settingsModal.classList.remove("open");

document.getElementById("openSettingsBtn").addEventListener("click", openSettings);
document.getElementById("closeSettingsBtn").addEventListener("click", closeSettings);
document.getElementById("closeSettingsTop").addEventListener("click", closeSettings);
settingsModal.addEventListener("click", (e) => {
  if (e.target === settingsModal) closeSettings();
});

const helpModal = document.getElementById("helpModal");
const openHelp = () => helpModal.classList.add("open");
const closeHelp = () => helpModal.classList.remove("open");

document.getElementById("openHelpBtn").addEventListener("click", openHelp);
document.getElementById("closeHelpBtn").addEventListener("click", closeHelp);
document.getElementById("closeHelpTop").addEventListener("click", closeHelp);
helpModal.addEventListener("click", (e) => {
  if (e.target === helpModal) closeHelp();
});

bindSecretToggle("toggleIntervalsKeyBtn", "intervalsKeyInput");
bindSecretToggle("toggleGeminiKeyBtn", "geminiKeyInput");
bindSecretToggle("setupToggleIntervalsBtn", "setupIntervalsKey");
bindSecretToggle("setupToggleGeminiBtn", "setupGeminiKey");

let currentSettings = loadSettings();
applySettings(currentSettings);
updateSyncTime();

// Auto-open optional first-time setup if onboarding not yet completed
if (!currentSettings.onboardingComplete) {
  openSetup();
}

document.getElementById("setupSaveBtn").addEventListener("click", () => {
  currentSettings.athleteId = document.getElementById("setupAthleteId").value.trim();
  currentSettings.intervalsApiKey = document.getElementById("setupIntervalsKey").value.trim();
  currentSettings.geminiApiKey = document.getElementById("setupGeminiKey").value.trim();
  currentSettings.ftpOverride = document.getElementById("setupFtp").value.trim();
  currentSettings.targetWeight = parseFloat(document.getElementById("setupTargetWt").value) || 78.0;
  currentSettings.goal4mWkg = parseFloat(document.getElementById("setupGoalWkg").value) || 5.0;
  currentSettings.onboardingComplete = true;
  saveSettings(currentSettings);
  applySettings(currentSettings);
  updateSyncTime();
  closeSetup();
});

document.getElementById("setupSkipBtn").addEventListener("click", () => {
  currentSettings.onboardingComplete = true;
  saveSettings(currentSettings);
  closeSetup();
});

document.getElementById("largeTextToggle").addEventListener("click", () => {
  currentSettings.largeText = !currentSettings.largeText;
  applySettings(currentSettings);
});

document.getElementById("saveSyncBtn").addEventListener("click", () => {
  currentSettings.athleteId = document.getElementById("athleteIdInput").value.trim();
  currentSettings.intervalsApiKey = document.getElementById("intervalsKeyInput").value.trim();
  currentSettings.geminiApiKey = document.getElementById("geminiKeyInput").value.trim();
  currentSettings.ftpOverride = document.getElementById("ftpInput").value.trim();
  currentSettings.targetWeight = parseFloat(document.getElementById("targetWtInput").value) || 78.0;
  currentSettings.goal4mWkg = parseFloat(document.getElementById("goalWkgInput").value) || 5.0;
  currentSettings.voice = document.getElementById("voiceSelect").value;
  currentSettings.onboardingComplete = true;
  saveSettings(currentSettings);
  applySettings(currentSettings);
  updateSyncTime();
  closeSettings();
});

document.getElementById("syncBtn").addEventListener("click", updateSyncTime);

document.getElementById("testVoiceBtn").addEventListener("click", () => {
  if ("speechSynthesis" in window) {
    const utter = new SpeechSynthesisUtterance(`Coach Ana ready using ${document.getElementById("voiceSelect").value} voice.`);
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(utter);
  }
});

document.getElementById("resetCacheBtn").addEventListener("click", async () => {
  if ("caches" in window) {
    const keys = await caches.keys();
    await Promise.all(keys.map((k) => caches.delete(k)));
  }
  window.location.reload();
});

document.getElementById("clearDataBtn").addEventListener("click", async () => {
  if (confirm("Reset all Coach Ana settings and clear cached data?")) {
    localStorage.removeItem(STORAGE_KEY);
    if ("caches" in window) {
      const keys = await caches.keys();
      await Promise.all(keys.map((k) => caches.delete(k)));
    }
    window.location.reload();
  }
});

// Tab switching
document.querySelectorAll(".tab-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".tab-btn").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
  });
});

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("./sw.js").catch(() => {});
}
