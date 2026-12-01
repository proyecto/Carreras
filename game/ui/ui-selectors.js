"use strict";
// Selectores de coche y circuito en el menú
function uiGetCarBrand(c) {
  if (!c) return "GT";
  if (c.brand) return c.brand;
  const sub = (c.subtitle || "").split("·")[0].trim();
  if (sub && sub.length <= 20) return sub;
  return (c.name || "GT").split(" ")[0];
}

function uiGroupCarsByBrand() {
  const map = new Map();
  for (const c of CARS.list || []) {
    const b = uiGetCarBrand(c);
    if (!map.has(b)) map.set(b, []);
    map.get(b).push(c);
  }
  return Array.from(map.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([brand, cars]) => ({ brand, cars }));
}

function uiBuildSelectors() {
  const carBox = $("pick-cars"),
    trkBox = $("pick-tracks");
  if (!carBox || !trkBox) return;
  if (!UI.selCar) UI.selCar = CARS.active ? CARS.active.id : "";
  if (!UI.selTrack) UI.selTrack = TRACKS.active ? TRACKS.active.id : "";
  carBox.innerHTML = "";

  const selEntry =
    CARS.list.find((c) => c.id === UI.selCar) || CARS.active || CARS.list[0];
  const selBrand = selEntry ? uiGetCarBrand(selEntry) : "";

  // 1. Resumen del coche seleccionado + acceso directo al Concesionario 3D
  if (selEntry) {
    const h1 = $("ui-title");
    if (h1 && (!CARS.active || UI.selCar === selEntry.id)) {
      h1.textContent =
        typeof I18N !== "undefined" ? I18N.carName(selEntry) : selEntry.name;
    }
    const curCard = document.createElement("div");
    curCard.className = "showroom-selected-banner";
    const row = document.createElement("div");
    row.className = "showroom-selected-row";
    const sw = document.createElement("span");
    sw.className = "pick-swatch";
    sw.setAttribute("aria-hidden", "true");
    if (selEntry.accent) sw.style.setProperty("--accent", selEntry.accent);
    const info = document.createElement("div");
    info.className = "pick-info";
    const lbl = document.createElement("span");
    lbl.className = "showroom-selected-kicker";
    lbl.textContent = "Coche seleccionado · " + selBrand;
    const nm = document.createElement("span");
    nm.className = "pick-name";
    nm.textContent =
      typeof I18N !== "undefined" ? I18N.carName(selEntry) : selEntry.name;
    const sb = document.createElement("span");
    sb.className = "pick-sub";
    sb.textContent =
      typeof I18N !== "undefined"
        ? I18N.carSpecs(selEntry)
        : selEntry.specs || selEntry.subtitle || "";
    info.appendChild(lbl);
    info.appendChild(nm);
    info.appendChild(sb);
    row.appendChild(sw);
    row.appendChild(info);
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "btn-open-showroom";
    btn.textContent = "Abrir Concesionario 3D →";
    btn.onclick = () => {
      if (typeof uiOpenShowroom === "function")
        uiOpenShowroom(selBrand, selEntry.id);
    };
    curCard.appendChild(row);
    curCard.appendChild(btn);
    carBox.appendChild(curCard);
  }

  // 2. Rejilla de marcas (salón) — al pulsar una marca se abre su concesionario 3D rotatorio
  const brandGrid = document.createElement("div");
  brandGrid.className = "brand-grid";
  const brands = uiGroupCarsByBrand();
  for (const grp of brands) {
    const isSelBrand = grp.brand === selBrand;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "brand-card" + (isSelBrand ? " is-selected" : "");
    const accentCar = grp.cars.find((c) => c.id === UI.selCar) || grp.cars[0];
    if (accentCar && accentCar.accent) {
      btn.style.setProperty("--accent", accentCar.accent);
    }
    const top = document.createElement("span");
    top.className = "brand-card-name";
    top.textContent = grp.brand;
    const cnt = document.createElement("span");
    cnt.className = "brand-card-count";
    cnt.textContent =
      grp.cars.length === 1 ? "1 modelo" : `${grp.cars.length} modelos`;
    btn.appendChild(top);
    btn.appendChild(cnt);
    btn.onclick = () => {
      if (typeof uiOpenShowroom === "function") {
        const startId = isSelBrand && selEntry ? selEntry.id : grp.cars[0].id;
        uiOpenShowroom(grp.brand, startId);
      }
    };
    brandGrid.appendChild(btn);
  }
  carBox.appendChild(brandGrid);
  trkBox.innerHTML = "";
  for (const t of TRACKS.list) {
    const id = "trk-" + t.id,
      active = TRACKS.active && t.id === TRACKS.active.id;
    let bestStr = null;
    try {
      bestStr = uiFmtLap(+localStorage.getItem(uiStorageKey(t)));
    } catch (e) {}
    const card = document.createElement("div");
    card.className = "pick-card";
    const inp = document.createElement("input");
    inp.type = "radio";
    inp.name = "track-choice";
    inp.id = id;
    inp.value = t.id;
    inp.className = "visually-hidden";
    inp.checked = !!active;
    const lbl = document.createElement("label");
    lbl.htmlFor = id;
    lbl.className = "pick-label";
    const info = document.createElement("span");
    info.className = "pick-info";
    const nm = document.createElement("span");
    nm.className = "pick-name";
    nm.textContent = typeof I18N !== "undefined" ? I18N.trackName(t) : t.name;
    if (active) {
      const bg = document.createElement("span");
      bg.className = "pick-badge active";
      bg.textContent =
        typeof I18N !== "undefined" ? I18N.t("badge_current") : "Current";
      nm.appendChild(bg);
    }
    if (bestStr) {
      const bb = document.createElement("span");
      bb.className = "pick-badge";
      bb.textContent =
        (typeof I18N !== "undefined" ? I18N.t("badge_best") : "Best ") +
        bestStr;
      nm.appendChild(bb);
    }
    const sb = document.createElement("span");
    sb.className = "pick-sub";
    sb.textContent =
      typeof I18N !== "undefined"
        ? I18N.trackSpecs(t)
        : t.specs || t.subtitle || "";
    info.appendChild(nm);
    info.appendChild(sb);
    lbl.appendChild(info);
    card.appendChild(inp);
    card.appendChild(lbl);
    inp.addEventListener("change", () => {
      if (!inp.checked) return;
      UI.selTrack = t.id;
      uiSyncFallbackClass(trkBox);
      uiUpdatePrimaryBtn();
    });
    trkBox.appendChild(card);
  }
  uiSyncFallbackClass(carBox);
  uiSyncFallbackClass(trkBox);
  const activeCar = carBox.querySelector("input:checked");
  if (activeCar && activeCar.closest(".pick-card")) {
    setTimeout(
      () =>
        activeCar.closest(".pick-card").scrollIntoView({ block: "nearest" }),
      0,
    );
  }
  const activeTrk = trkBox.querySelector("input:checked");
  if (activeTrk && activeTrk.closest(".pick-card")) {
    setTimeout(
      () =>
        activeTrk.closest(".pick-card").scrollIntoView({ block: "nearest" }),
      0,
    );
  }
}
function uiChangePreferredCam(val) {
  const camIdx = Math.max(0, Math.min(3, parseInt(val, 10) || 0));
  if (typeof saveSelection === "function") {
    const cur = typeof loadSelection === "function" ? loadSelection() : {};
    saveSelection(cur.car, cur.track, Object.assign({}, cur, { cam: camIdx }));
  }
  if (typeof GS !== "undefined") {
    GS.cam = camIdx;
    GS.cut = true;
    GS.chaseInit = false;
    GS.tvCur = -1;
  }
}

function uiChangeGearbox(val) {
  const isManual = val === "manual";
  if (typeof saveSelection === "function") {
    const cur = typeof loadSelection === "function" ? loadSelection() : {};
    saveSelection(
      cur.car,
      cur.track,
      Object.assign({}, cur, { gearbox: isManual ? "manual" : "auto" }),
    );
  }
  if (typeof GAME !== "undefined") {
    GAME.manualGearbox = isManual;
  }
}
