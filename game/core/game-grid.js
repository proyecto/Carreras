"use strict";
// Clonado de modelos y pose de rivales en parrilla
const GAME_GRID_CFG =
  (typeof window !== "undefined" && window.__CFG_GAME_CORE_GAME_GRID) ||
  (typeof require === "function"
    ? (() => {
        try {
          return require("../../config/game/core/game-grid.json");
        } catch {
          return {};
        }
      })()
    : {});
const _ggC = GAME_GRID_CFG.poseRival || {};
function _setCarModelOwnVisible(model, vis) {
  if (!model) return;
  const slots = [];
  if (model.slotBody > 0) slots.push(model.slotBody);
  if (Array.isArray(model.slotWheel)) {
    for (let i = 0; i < 4; i++) {
      if (model.slotWheel[i] > 0) slots.push(model.slotWheel[i]);
    }
  }
  const hasSlot = (sl) => slots.length === 0 || slots.indexOf(sl) !== -1;
  if (model.set && Array.isArray(model.set.items)) {
    for (const it of model.set.items) {
      if (hasSlot(it.slot)) it.on = !!vis;
    }
  }
  if (model.glass && Array.isArray(model.glass.items)) {
    for (const it of model.glass.items) {
      if (hasSlot(it.slot)) it.on = !!vis;
    }
  }
  if (!vis && typeof objModel === "function") {
    for (let i = 0; i < slots.length; i++) {
      const sl = slots[i];
      objModel(sl)[13] = -5000;
      if (typeof objPrev === "function") objPrev(sl)[13] = -5000;
    }
  }
}

function resetAllGridClones() {
  const playerCar =
    (typeof CARS !== "undefined" && CARS.active) ||
    (typeof CAR !== "undefined" ? CAR : null);
  if (typeof CARS !== "undefined" && Array.isArray(CARS.list)) {
    for (const m of CARS.list) {
      if (!m) continue;
      if (m._gridClones) {
        for (const k of Object.keys(m._gridClones)) {
          const cl = m._gridClones[k];
          if (cl && Array.isArray(cl._clonedItems)) {
            for (const it of cl._clonedItems) it.on = false;
          }
          if (cl && typeof objModel === "function") {
            if (cl.slotBody > 0) {
              objModel(cl.slotBody)[13] = -5000;
              if (typeof objPrev === "function") objPrev(cl.slotBody)[13] = -5000;
            }
            if (Array.isArray(cl.slotWheel)) {
              for (let w = 0; w < 4; w++) {
                const sl = cl.slotWheel[w];
                if (sl > 0) {
                  objModel(sl)[13] = -5000;
                  if (typeof objPrev === "function") objPrev(sl)[13] = -5000;
                }
              }
            }
          }
        }
      }
      // Ocultar también el modelo base de cualquier coche que no sea el del jugador
      // para evitar coches "fantasma" estáticos si ese modelo no se asigna en esta parrilla.
      if (m !== playerCar) {
        _setCarModelOwnVisible(m, false);
      } else {
        _setCarModelOwnVisible(m, true);
      }
    }
  }
  // Ocultar cualquier vista previa que haya quedado en caché del concesionario 3D
  if (typeof showroomHideAllCars === "function") {
    showroomHideAllCars(playerCar);
  }
}

function cloneCarModelForGrid(baseModel, instanceIndex) {
  if (!baseModel) return null;
  const isPlayerCar =
    (typeof CAR !== "undefined" && baseModel === CAR) ||
    (typeof CARS !== "undefined" &&
      (baseModel === CARS.active ||
        (CARS.active && baseModel.id === CARS.active.id)));
  if (!isPlayerCar && (!instanceIndex || instanceIndex === 0)) {
    _setCarModelOwnVisible(baseModel, true);
    return baseModel;
  }

  const cacheKey = String(instanceIndex || 0);
  if (!baseModel._gridClones) baseModel._gridClones = {};
  if (baseModel._gridClones[cacheKey]) {
    const cached = baseModel._gridClones[cacheKey];
    if (Array.isArray(cached._clonedItems)) {
      for (const it of cached._clonedItems) it.on = true;
    }
    return cached;
  }

  const inst = Object.create(baseModel);
  inst.id = `${baseModel.id}_inst${instanceIndex}`;
  inst._clonedItems = [];
  if (typeof objSlot === "function") {
    inst.slotBody = objSlot();
    inst.slotWheel = [objSlot(), objSlot(), objSlot(), objSlot()];
  }
  inst.inp = new Float64Array(2);
  inst._t2 = m4();
  inst.built = true;

  if (baseModel.set && baseModel.set.items) {
    const items = baseModel.set.items;
    const len = items.length;
    for (let i = 0; i < len; i++) {
      const it = items[i];
      if (it.slot === baseModel.slotBody) {
        const cIt = {
          vb: it.vb,
          ib: it.ib,
          count: it.count,
          slot: inst.slotBody,
          flags: it.flags,
          cx: it.cx,
          cy: it.cy,
          cz: it.cz,
          r: it.r,
          maxDist: it.maxDist,
          texBG: it.texBG || null,
          texKey: it.texKey || "",
          wc: new Float32Array(3),
          on: true,
        };
        items.push(cIt);
        inst._clonedItems.push(cIt);
      } else if (baseModel.slotWheel) {
        for (let w = 0; w < 4; w++) {
          if (it.slot === baseModel.slotWheel[w]) {
            const cIt = {
              vb: it.vb,
              ib: it.ib,
              count: it.count,
              slot: inst.slotWheel[w],
              flags: it.flags,
              cx: it.cx,
              cy: it.cy,
              cz: it.cz,
              r: it.r,
              maxDist: it.maxDist,
              wc: new Float32Array(3),
              on: true,
            };
            items.push(cIt);
            inst._clonedItems.push(cIt);
            break;
          }
        }
      }
    }
  }

  if (baseModel.glass && baseModel.glass.items) {
    const items = baseModel.glass.items;
    const len = items.length;
    for (let i = 0; i < len; i++) {
      const it = items[i];
      if (it.slot === baseModel.slotBody) {
        const cIt = {
          vb: it.vb,
          ib: it.ib,
          count: it.count,
          slot: inst.slotBody,
          flags: it.flags,
          cx: it.cx,
          cy: it.cy,
          cz: it.cz,
          r: it.r,
          maxDist: it.maxDist,
          texBG: it.texBG || null,
          texKey: it.texKey || "",
          wc: new Float32Array(3),
          on: true,
        };
        items.push(cIt);
        inst._clonedItems.push(cIt);
      }
    }
  }

  baseModel._gridClones[cacheKey] = inst;

  inst.place = function (body, spin, susp) {
    const steer = inst.inp[0];
    const t = inst._t2;
    if (typeof objPrev === "function" && typeof objModel === "function") {
      objPrev(inst.slotBody).set(objModel(inst.slotBody));
      objModel(inst.slotBody).set(body);
      for (let i = 0; i < 4; i++) {
        const sl = inst.slotWheel[i],
          h = inst.hubs[i],
          left = (i & 1) === 0;
        objPrev(sl).set(objModel(sl));
        const a = -(i < 2 ? steer : 0) + (left ? Math.PI : 0),
          c = Math.cos(a),
          sn = Math.sin(a);
        const g = left ? spin[i] : -spin[i],
          cg = Math.cos(g),
          sg = Math.sin(g);
        t[0] = c * cg;
        t[1] = sg;
        t[2] = -sn * cg;
        t[3] = 0;
        t[4] = -c * sg;
        t[5] = cg;
        t[6] = sn * sg;
        t[7] = 0;
        t[8] = sn;
        t[9] = 0;
        t[10] = c;
        t[11] = 0;
        t[12] = h[0];
        t[13] = h[1] + susp[i];
        t[14] = h[2];
        t[15] = 1;
        m4mul(objModel(sl), body, t);
      }
    }
  };

  return inst;
}

function poseRival(CR, VR, gsR, kr, al) {
  if (!CR || !VR || !gsR) return;
  if (!CR.built && typeof CR.build === "function") {
    CR.build();
    CR.built = true;
  }
  if (!CR.slotBody && CR.slotBody !== 0) return;
  const PR = (CR.physics && CR.physics.VP) || VP;
  const xr = VR.px + (VR.x - VR.px) * al,
    zr = VR.pz + (VR.z - VR.pz) * al,
    yr = VR.py + (VR.y - VR.py) * al;
  let dyr = VR.yaw - VR.pyaw;
  if (dyr > PI) dyr -= TAU;
  else if (dyr < -PI) dyr += TAU;
  const yawr = VR.pyaw + dyr * al;
  const gpr = VR.pgPitch + (VR.gPitch - VR.pgPitch) * al,
    grr = VR.pgRoll + (VR.gRoll - VR.pgRoll) * al,
    rollr = VR.proll + (VR.roll - VR.proll) * al,
    pitchr = VR.ppitch + (VR.pitch - VR.ppitch) * al,
    heaver = VR.pheave + (VR.heave - VR.pheave) * al;
  const cr = Math.cos(yawr),
    sr = Math.sin(yawr),
    oxr = -(PR.L / 2 - PR.a);
  gsR.cx = xr + cr * oxr;
  gsR.cz = zr + sr * oxr;
  gsR.cy = yr;
  gsR.yaw = yawr;
  gsR.steer = VR.psteer + (VR.steer - VR.psteer) * al;
  gsR.speed = Math.sqrt(VR.vx * VR.vx + VR.vy * VR.vy);
  const BR = gsR.body,
    TR = gsR.tmp,
    GR0 = gsR.ground;
  GR0[0] = cr;
  GR0[1] = 0;
  GR0[2] = sr;
  GR0[3] = 0;
  GR0[4] = 0;
  GR0[5] = 1;
  GR0[6] = 0;
  GR0[7] = 0;
  GR0[8] = -sr;
  GR0[9] = 0;
  GR0[10] = cr;
  GR0[11] = 0;
  GR0[12] = gsR.cx;
  GR0[13] = gsR.cy;
  GR0[14] = gsR.cz;
  GR0[15] = 1;
  ROTQ[0] = gpr;
  rotZQ(TR);
  m4mul(GR0, GR0, TR);
  ROTQ[0] = -grr;
  rotXQ(TR);
  m4mul(GR0, GR0, TR);
  BR[0] = GR0[0];
  BR[1] = GR0[1];
  BR[2] = GR0[2];
  BR[3] = 0;
  BR[4] = GR0[4];
  BR[5] = GR0[5];
  BR[6] = GR0[6];
  BR[7] = 0;
  BR[8] = GR0[8];
  BR[9] = GR0[9];
  BR[10] = GR0[10];
  BR[11] = 0;
  BR[12] = GR0[12];
  BR[13] = GR0[13];
  BR[14] = GR0[14];
  BR[15] = 1;
  const pivH = _ggC.pivotHeight ? _ggC.pivotHeight.value : 0.18;
  m4ident(TR);
  TR[13] = pivH + heaver;
  m4mul(BR, GR0, TR);
  ROTQ[0] = -pitchr;
  rotZQ(TR);
  m4mul(BR, BR, TR);
  ROTQ[0] = -rollr;
  rotXQ(TR);
  m4mul(BR, BR, TR);
  m4ident(TR);
  TR[13] = -pivH;
  m4mul(BR, BR, TR);
  if (CR.hubs) {
    const wheelR = CR.wheelR || PR.R;
    const suspCl = _ggC.suspClamp ? _ggC.suspClamp.value : 0.09;
    for (let i = 0; i < 4; i++) {
      const h = CR.hubs[i],
        hy = BR[1] * h[0] + BR[5] * h[1] + BR[9] * h[2] + BR[13];
      let su = VR.wy[i] + wheelR - hy;
      su = su < -suspCl ? -suspCl : su > suspCl ? suspCl : su;
      gsR.susp[i] = su;
      gsR.spin[i] = VR.pspin[i] + (VR.spin[i] - VR.pspin[i]) * al;
    }
  }
  if (!CR.inp) CR.inp = new Float64Array(2);
  CR.inp[0] = gsR.steer;
  CR.inp[1] =
    gsR.steer *
    (_ggC.steeringWheelMultiplier ? _ggC.steeringWheelMultiplier.value : 14);
  if (typeof CR.place === "function") {
    CR.place(BR, gsR.spin, gsR.susp);
  }
  if (CR.slotBody !== undefined && typeof objParams === "function") {
    const bpR = objParams(CR.slotBody);
    if (bpR) {
      bpR[0] =
        (kr & K_S && VR.gear !== 0) || (kr & K_W && VR.gear === 0) ? 1 : 0;
      bpR[1] = VR.gear === 0 ? 1 : 0;
      bpR[2] = 1;
      if (typeof getRivalLiveryTint === "function") {
        const rLiv = getRivalLiveryTint(CR._rivalIdx ?? CR.slotBody ?? 0);
        bpR[4] = rLiv.rgb[0];
        bpR[5] = rLiv.rgb[1];
        bpR[6] = rLiv.rgb[2];
        bpR[7] = rLiv.strength;
      }
    }
  }
  if (CR.slotWheel && typeof objParams === "function") {
    for (let i = 0; i < 4; i++) {
      const w = VR.omega[i];
      const wp = objParams(CR.slotWheel[i]);
      if (wp) wp[0] = w < 0 ? -w : w;
    }
  }
}
