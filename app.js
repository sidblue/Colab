const APP_VERSION = "v458";
const STORAGE_KEY = "coach_ana_settings";

// Preserve silent TV layout support ONLY if loaded via ?tv=1 on Shield TV
const urlParams = new URLSearchParams(window.location.search);
if (urlParams.get("tv") === "1") {
  document.body.classList.add("tv-mode");
}

const defaultSettings = {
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

  document.getElementById("ftpInput").value = settings.ftpOverride;
  document.getElementById("targetWtInput").value = settings.targetWeight;
  document.getElementById("goalWkgInput").value = settings.goal4mWkg;
  document.getElementById("voiceSelect").value = settings.voice;

  document.getElementById("displayFtp").textContent = settings.ftpOverride ? `${settings.ftpOverride}W` : "255W";
  document.getElementById("displayWtGoal").textContent = `-8.5 kg → ${settings.targetWeight} kg`;
}

function updateSyncTime() {
  const now = new Date();
  const hh = String(now.getHours()).padStart(2, "0");
  const mm = String(now.getMinutes()).padStart(2, "0");
  document.getElementById("syncStatus").textContent = `Synced ${hh}:${mm}`;
}

const settingsModal = document.getElementById("settingsModal");
const openModal = () => settingsModal.classList.add("open");
const closeModal = () => settingsModal.classList.remove("open");

document.getElementById("openSettingsBtn").addEventListener("click", openModal);
document.getElementById("closeSettingsBtn").addEventListener("click", closeModal);
document.getElementById("closeSettingsTop").addEventListener("click", closeModal);
settingsModal.addEventListener("click", (e) => {
  if (e.target === settingsModal) closeModal();
});

let currentSettings = loadSettings();
applySettings(currentSettings);
updateSyncTime();

document.getElementById("largeTextToggle").addEventListener("click", () => {
  currentSettings.largeText = !currentSettings.largeText;
  applySettings(currentSettings);
});

document.getElementById("saveSyncBtn").addEventListener("click", () => {
  currentSettings.ftpOverride = document.getElementById("ftpInput").value.trim();
  currentSettings.targetWeight = parseFloat(document.getElementById("targetWtInput").value) || 78.0;
  currentSettings.goal4mWkg = parseFloat(document.getElementById("goalWkgInput").value) || 5.0;
  currentSettings.voice = document.getElementById("voiceSelect").value;
  saveSettings(currentSettings);
  applySettings(currentSettings);
  updateSyncTime();
  closeModal();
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
