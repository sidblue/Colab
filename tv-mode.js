(function () {
  function applyTvMode(on) {
    document.body.classList.toggle("tv-mode", !!on);
    var btn = document.getElementById("tvModeToggleBtn");
    if (btn) btn.classList.toggle("active", !!on);
    try { localStorage.setItem("coach_ana_tv_mode", on ? "1" : "0"); } catch (_) {}
  }

  window.toggleTvMode = function (force) {
    var next = typeof force === "boolean" ? force : !document.body.classList.contains("tv-mode");
    applyTvMode(next);
  };

  function ensureFocusable() {
    var rows = document.querySelectorAll(".ride-row");
    for (var i = 0; i < rows.length; i++) {
      if (!rows[i].hasAttribute("tabindex")) rows[i].setAttribute("tabindex", "0");
    }
  }

  document.addEventListener("DOMContentLoaded", function () {
    var saved = null;
    try { saved = localStorage.getItem("coach_ana_tv_mode"); } catch (_) {}
    var isTv = saved === "1" || (saved === null && /TV|Shield|AndroidTV|BRAVIA|AFT/i.test(navigator.userAgent || ""));
    applyTvMode(isTv);
    ensureFocusable();

    var list = document.getElementById("ridesList");
    if (list && window.MutationObserver) {
      new MutationObserver(ensureFocusable).observe(list, { childList: true, subtree: true });
    }
  });

  document.addEventListener("keydown", function (e) {
    var tag = (e.target && e.target.tagName || "").toLowerCase();
    var inInput = tag === "input" || tag === "textarea" || tag === "select";

    if (e.key === "Enter" && e.target && e.target.classList && e.target.classList.contains("ride-row")) {
      e.target.click();
      return;
    }

    if ((e.key === "ArrowUp" || e.key === "ArrowDown" || e.key === "ArrowLeft" || e.key === "ArrowRight") && !inInput) {
      setTimeout(function () {
        var el = document.activeElement;
        if (el && el !== document.body && el.scrollIntoView) {
          el.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "nearest" });
        }
      }, 30);
    }

    if (e.key === "Escape" || e.key === "Back") {
      var helpModal = document.getElementById("metricsHelpModal");
      var detailModal = document.getElementById("workoutDetailModal");
      var settingsPanel = document.getElementById("settingsPanel");
      if (detailModal && detailModal.style.display !== "none" && typeof window.closeWorkoutDetail === "function") {
        window.closeWorkoutDetail();
      } else if (helpModal && helpModal.style.display !== "none" && typeof window.toggleMetricsHelp === "function") {
        window.toggleMetricsHelp(false);
      } else if (settingsPanel && settingsPanel.classList.contains("open") && typeof window.toggleSettings === "function") {
        window.toggleSettings(false);
      }
    }
  });
})();
