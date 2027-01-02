/* Colab / Coach Ana — v490-leaflet
 * Interactive Leaflet ride debrief maps, pop-out modal,
 * stream bridge (window.__syncDebriefLeafletFromStreams),
 * and zoom-aware effort pin clustering.
 */

(function () {
  "use strict";

  const STATE = {
    inlineMap: null,
    modalMap: null,
    inlineRouteLayer: null,
    modalRouteLayer: null,
    inlinePinLayer: null,
    modalPinLayer: null,
    lastStreams: null,
    lastEffortPins: [],
    routeCoords: [],
  };

  // Sample Port d'Alcúdia / Coll de Femenia preview coords for empty state
  const MALLORCA_DEFAULT_CENTER = [39.842, 3.123];

  function initServiceWorker() {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker
        .register("./sw.js")
        .then((reg) => {
          console.log("[v490-leaflet] SW registered:", reg.scope);
        })
        .catch((err) => {
          console.warn("[v490-leaflet] SW registration failed:", err);
        });
    }
  }

  function createTileLayer() {
    return L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution: "&copy; OpenStreetMap contributors",
    });
  }

  function initInlineMap() {
    const el = document.getElementById("debrief-leaflet-map");
    if (!el || typeof L === "undefined") return;

    STATE.inlineMap = L.map(el, { zoomControl: true }).setView(MALLORCA_DEFAULT_CENTER, 12);
    createTileLayer().addTo(STATE.inlineMap);

    STATE.inlineRouteLayer = L.layerGroup().addTo(STATE.inlineMap);
    STATE.inlinePinLayer = L.layerGroup().addTo(STATE.inlineMap);

    STATE.inlineMap.on("zoomend", () => {
      renderClusteredPins(STATE.inlineMap, STATE.inlinePinLayer, STATE.lastEffortPins);
    });
  }

  function initModalMap() {
    const el = document.getElementById("debrief-leaflet-modal-map");
    if (!el || typeof L === "undefined") return;

    if (!STATE.modalMap) {
      STATE.modalMap = L.map(el, { zoomControl: true }).setView(MALLORCA_DEFAULT_CENTER, 12);
      createTileLayer().addTo(STATE.modalMap);

      STATE.modalRouteLayer = L.layerGroup().addTo(STATE.modalMap);
      STATE.modalPinLayer = L.layerGroup().addTo(STATE.modalMap);

      STATE.modalMap.on("zoomend", () => {
        renderClusteredPins(STATE.modalMap, STATE.modalPinLayer, STATE.lastEffortPins);
      });
    }

    setTimeout(() => {
      STATE.modalMap.invalidateSize();
      drawRouteOnMap(STATE.modalMap, STATE.modalRouteLayer, STATE.routeCoords);
      renderClusteredPins(STATE.modalMap, STATE.modalPinLayer, STATE.lastEffortPins);
    }, 120);
  }

  function drawRouteOnMap(map, layerGroup, coords) {
    if (!map || !layerGroup) return;
    layerGroup.clearLayers();
    if (!coords || coords.length === 0) return;

    const polyline = L.polyline(coords, {
      color: "#38bdf8",
      weight: 4,
      opacity: 0.9,
    }).addTo(layerGroup);

    // Start / Finish markers
    L.circleMarker(coords[0], {
      radius: 6,
      color: "#0b0f17",
      fillColor: "#22c55e",
      fillOpacity: 1,
      weight: 2,
    })
      .bindPopup("<strong>Start</strong>")
      .addTo(layerGroup);

    L.circleMarker(coords[coords.length - 1], {
      radius: 6,
      color: "#0b0f17",
      fillColor: "#ef4444",
      fillOpacity: 1,
      weight: 2,
    })
      .bindPopup("<strong>Finish</strong>")
      .addTo(layerGroup);

    map.fitBounds(polyline.getBounds(), { padding: [28, 28] });
  }

  // Zoom-aware grid clustering for effort pins
  function renderClusteredPins(map, layerGroup, pins) {
    if (!map || !layerGroup) return;
    layerGroup.clearLayers();
    if (!pins || pins.length === 0) {
      updateClusterStatus(0, 0);
      return;
    }

    const zoom = map.getZoom();
    // Cluster radius in pixels scales tighter as user zooms in
    const cellSizePx = zoom >= 15 ? 24 : zoom >= 13 ? 42 : 68;
    const buckets = new Map();

    pins.forEach((pin) => {
      const pt = map.latLngToContainerPoint([pin.lat, pin.lng]);
      const key = `${Math.floor(pt.x / cellSizePx)}:${Math.floor(pt.y / cellSizePx)}`;
      if (!buckets.has(key)) buckets.set(key, []);
      buckets.get(key).push(pin);
    });

    buckets.forEach((group) => {
      if (group.length === 1) {
        const p = group[0];
        const icon = L.divIcon({
          className: "",
          html: `<div class="effort-pin-badge">${p.label || `${p.watts || ""}W`}</div>`,
          iconSize: [null, null],
        });
        L.marker([p.lat, p.lng], { icon })
          .bindPopup(
            `<strong>${p.title || "Peak Effort"}</strong><br/>` +
              (p.watts ? `Power: ${p.watts} W<br/>` : "") +
              (p.duration ? `Duration: ${p.duration}` : "")
          )
          .addTo(layerGroup);
      } else {
        const avgLat = group.reduce((s, p) => s + p.lat, 0) / group.length;
        const avgLng = group.reduce((s, p) => s + p.lng, 0) / group.length;
        const icon = L.divIcon({
          className: "",
          html: `<div class="effort-pin-cluster">${group.length}</div>`,
          iconSize: [30, 30],
        });
        L.marker([avgLat, avgLng], { icon })
          .bindPopup(`<strong>${group.length} efforts</strong> — zoom in to inspect individually.`)
          .addTo(layerGroup);
      }
    });

    updateClusterStatus(pins.length, buckets.size);
  }

  function updateClusterStatus(totalPins, clusterCount) {
    const el = document.getElementById("cluster-status");
    if (!el) return;
    el.textContent =
      totalPins === 0
        ? "Pins: Ready (zoom-aware clustering active)"
        : `Pins: ${totalPins} effort(s) across ${clusterCount} marker(s)`;
  }

  function updateStreamStatus(msg) {
    const el = document.getElementById("stream-status");
    if (el) el.textContent = msg;
  }

  /**
   * Public bridge invoked by Intervals.icu / stream loader to populate Leaflet map
   * @param {Object} streams - { latlng: [[lat, lng], ...], watts: [number, ...], time: [number, ...] }
   * @param {Object} [options] - { title?: string, pins?: Array<{lat, lng, watts, duration, title, label}> }
   */
  window.__syncDebriefLeafletFromStreams = function (streams, options = {}) {
    STATE.lastStreams = streams;
    const rawLatLng = (streams && (streams.latlng || streams.latlngs)) || [];
    const coords = rawLatLng.filter(
      (pt) => Array.isArray(pt) && pt.length >= 2 && Number.isFinite(pt[0]) && Number.isFinite(pt[1])
    );

    STATE.routeCoords = coords;

    // Derive effort pins if not explicitly provided
    let pins = Array.isArray(options.pins) ? options.pins : [];
    if (pins.length === 0 && streams && Array.isArray(streams.watts) && coords.length === streams.watts.length) {
      let maxW = 0;
      let maxIdx = -1;
      for (let i = 0; i < streams.watts.length; i++) {
        if (streams.watts[i] > maxW) {
          maxW = streams.watts[i];
          maxIdx = i;
        }
      }
      if (maxIdx >= 0 && maxW > 0) {
        pins.push({
          lat: coords[maxIdx][0],
          lng: coords[maxIdx][1],
          watts: Math.round(maxW),
          title: "Peak Power",
          label: `${Math.round(maxW)}W`,
        });
      }
    }

    STATE.lastEffortPins = pins;

    if (options.title) {
      const titleEl = document.getElementById("debrief-route-title");
      if (titleEl) titleEl.textContent = options.title;
    }

    drawRouteOnMap(STATE.inlineMap, STATE.inlineRouteLayer, coords);
    renderClusteredPins(STATE.inlineMap, STATE.inlinePinLayer, pins);

    if (STATE.modalMap) {
      drawRouteOnMap(STATE.modalMap, STATE.modalRouteLayer, coords);
      renderClusteredPins(STATE.modalMap, STATE.modalPinLayer, pins);
    }

    updateStreamStatus(
      coords.length > 0
        ? `Synced ${coords.length} GPS points`
        : "Stream synced (no GPS coordinates present)"
    );
  };

  function bindModalEvents() {
    const modal = document.getElementById("leaflet-popout-modal");
    const openBtn = document.getElementById("btn-mallorca-popout");
    const closeBtn = document.getElementById("btn-close-modal");
    const backdrop = document.getElementById("modal-backdrop");

    if (!modal || !openBtn) return;

    const open = () => {
      modal.classList.remove("hidden");
      initModalMap();
    };

    const close = () => {
      modal.classList.add("hidden");
    };

    openBtn.addEventListener("click", open);
    if (closeBtn) closeBtn.addEventListener("click", close);
    if (backdrop) backdrop.addEventListener("click", close);
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && !modal.classList.contains("hidden")) close();
    });
  }

  document.addEventListener("DOMContentLoaded", () => {
    initServiceWorker();
    initInlineMap();
    bindModalEvents();
  });
})();
