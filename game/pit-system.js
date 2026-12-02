"use strict";
/**
 * pit-system.js - Sistema de Boxes (Nivel 1: carril transitable, Nivel 2: limitador de velocidad, Nivel 3: parada en boxes).
 */
(() => {
  const PIT_CFG =
    (typeof window !== "undefined" && /** @type {any} */ (window).__CFG_GAME_PIT_SYSTEM) ||
    (typeof require === "function"
      ? (() => {
          try {
            return require("../config/game/pit-system.json");
          } catch {
            return {};
          }
        })()
      : {});
  const _pC = (PIT_CFG && PIT_CFG.pitSystem) || {};
  const _pv = (k, def) => (_pC[k] && _pC[k].value !== undefined ? _pC[k].value : def);

  function normS(s, L) {
    if (!L || L <= 0) return 0;
    const r = s % L;
    return r < 0 ? r + L : r;
  }

  function circSpan(s0, s1, L) {
    let d = normS(s1, L) - normS(s0, L);
    if (d < 0) d += L;
    return d;
  }

  function circProgress(s, s0, s1, L) {
    const span = circSpan(s0, s1, L);
    if (span <= 1e-3) return -1;
    let off = normS(s, L) - normS(s0, L);
    if (off < 0) off += L;
    return off <= span ? off / span : -1;
  }

  function circSignedDist(fromS, toS, L) {
    let d = normS(toS, L) - normS(fromS, L);
    if (d > L * 0.5) d -= L;
    if (d < -L * 0.5) d += L;
    return d;
  }

  const _EMPTY = {
    active: false,
    inCorridor: false,
    inWallZone: false,
    inPitLane: false,
    inPitZone: false,
    inPitBox: false,
    outerLimit: 0,
    wallD: 0,
    side: 1,
    boxDist: 0,
    speedLimitKmh: 80,
  };

  function getPitSpec(trk) {
    const t = trk || (typeof TRK !== "undefined" ? TRK : null);
    if (!t || !t.pit || typeof t.pit.entryS !== "number") return null;
    return { trk: t, pit: t.pit, L: t.L || (t.N && t.ds ? t.N * t.ds : 0) };
  }

  function query(s, d, trk) {
    const info = getPitSpec(trk);
    if (!info || info.L <= 0) return _EMPTY;
    const { pit, L } = info;
    const side = pit.side < 0 ? -1 : 1;
    const wallD = pit.wallD || 8.0;
    const outerD = pit.outerD || wallD + 12.0;
    const exitOuterD = pit.exitOuterD || outerD;
    const wallEndS =
      typeof pit.wallEndS === "number" ? pit.wallEndS : pit.laneS1;

    const pCorr = circProgress(s, pit.entryS, pit.exitS, L);
    if (pCorr < 0) return _EMPTY;

    const pEntry = circProgress(s, pit.entryS, pit.laneS0, L);
    const pLane = circProgress(s, pit.laneS0, pit.laneS1, L);
    const pWall = circProgress(s, pit.laneS0, wallEndS, L);
    const pExit = circProgress(s, pit.laneS1, pit.exitS, L);

    // Rampa suave en boca de entrada/salida para transición sin escalones
    let outerLimit = pExit >= 0 ? exitOuterD : outerD;
    if (
      pExit >= 0 &&
      Array.isArray(pit.exitOuterProfile) &&
      pit.exitOuterProfile.length >= 2
    ) {
      const prof = pit.exitOuterProfile;
      const offS = circSpan(pit.laneS1, s, L);
      let prevS = circSpan(pit.laneS1, prof[0][0], L);
      let prevD = prof[0][1];
      outerLimit = prevD;
      for (let i = 1; i < prof.length; i++) {
        const curS = circSpan(pit.laneS1, prof[i][0], L);
        const curD = prof[i][1];
        if (offS <= curS) {
          const span = Math.max(1e-3, curS - prevS);
          const t = Math.max(0, Math.min(1, (offS - prevS) / span));
          outerLimit = prevD + (curD - prevD) * t;
          break;
        }
        prevS = curS;
        prevD = curD;
        outerLimit = curD;
      }
    }
    if (pEntry >= 0 && pEntry < 0.35) {
      const t = pEntry / 0.35;
      outerLimit = wallD + (outerD - wallD) * t;
    } else if (pExit >= 0) {
      const exitSpan = Math.max(1.0, circSpan(pit.laneS1, pit.exitS, L));
      const remM = (1 - pExit) * exitSpan;
      const taperM = Math.min(35.0, exitSpan * 0.35);
      if (remM < taperM) {
        const t = remM / Math.max(1.0, taperM);
        outerLimit = wallD + (outerLimit - wallD) * t;
      }
    }

    const sd = d * side;
    const inWallZone = pWall >= 0;
    const inPitLane = sd >= wallD - 0.5 && sd <= outerLimit + 1.0;
    const inPitZone = pLane >= 0 && sd >= wallD;
    const boxDist = circSignedDist(s, pit.boxS, L);
    const boxD = pit.boxD || ((pit.laneInnerD || wallD) + outerD) * 0.5;
    const inPitBox =
      inPitZone && Math.abs(boxDist) <= 5.0 && Math.abs(sd - boxD) <= 3.2;

    return {
      active: true,
      inCorridor: true,
      inWallZone,
      inPitLane,
      inPitZone,
      inPitBox,
      outerLimit,
      wallD,
      side,
      boxDist,
      speedLimitKmh: pit.speedLimitKmh || 80,
    };
  }

  function isPitAsphalt(s, d, trk) {
    const q = query(s, d, trk);
    if (!q.inCorridor) return false;
    const sd = d * q.side;
    return sd > 0 && sd <= q.outerLimit + 0.5;
  }

  function step(veh, dt) {
    if (!veh || typeof TRK === "undefined" || !TRK) return;
    const pq = query(veh.s, veh.d, TRK);
    veh.pitLimiter = false;
    veh.pitBoxDist = pq.active ? pq.boxDist : 0;
    veh.pitSpeedLimit = pq.speedLimitKmh;
    if (veh.pitDoneFlash > 0)
      veh.pitDoneFlash = Math.max(0, veh.pitDoneFlash - dt);

    if (!pq.inCorridor) {
      if (veh.pitState && veh.pitState !== "OUT") {
        veh.pitState = "OUT";
        veh.pitTimer = 0;
      }
      return;
    }

    // Nivel 2: Limitador automático de velocidad dentro del carril de boxes
    if (pq.inPitZone) {
      veh.pitLimiter = true;
      const limitMs = (pq.speedLimitKmh || 80) / 3.6;
      if (veh.vx > limitMs) {
        const excess = veh.vx - limitMs;
        // Frenado motor suave y progresivo hasta clavar el límite
        veh.vx -= Math.min(excess, Math.max(4.5, excess * 3.8) * dt);
      }
      if (!veh.pitState || veh.pitState === "OUT") {
        veh.pitState = "LANE";
        if (typeof Patterns !== "undefined" && Patterns.EventBusSingleton) {
          Patterns.EventBusSingleton.emit("pit:enter", { veh, speedLimitKmh: pq.speedLimitKmh });
        }
      }
    }

    // Nivel 3: Parada en boxes funcional (solo jugador)
    if (typeof VEH !== "undefined" && veh !== VEH) return;
    const spd = Math.hypot(veh.vx, veh.vy);

    if (veh.pitState === "SERVICING") {
      const damp = Math.exp(-14 * dt);
      veh.vx *= damp;
      veh.vy *= damp;
      veh.r *= damp;
      if (Math.abs(veh.vx) < 0.02) veh.vx = 0;
      if (Math.abs(veh.vy) < 0.02) veh.vy = 0;
      if (typeof veh.fuel === "number" && veh.pitTargetFuel > veh.fuel) {
        const rate = veh.pitRefuelRate || 18.0;
        veh.fuel = Math.min(veh.pitTargetFuel, veh.fuel + rate * dt);
      }
      veh.pitTimer = Math.max(0, (veh.pitTimer || 0) - dt);
      if (veh.pitTimer <= 0) {
        veh.pitState = "DONE";
        veh.pitStops = (veh.pitStops || 0) + 1;
        veh.hits = 0;
        veh.beached = false;
        veh.gravelTime = 0;
        veh.pitDoneFlash = 3.2;
        if (typeof veh.pitTargetFuel === "number" && typeof veh.fuel === "number") {
          veh.fuel = Math.max(veh.fuel, veh.pitTargetFuel);
        }
        if (veh.tyreWear) {
          for (let i = 0; i < veh.tyreWear.length; i++) veh.tyreWear[i] = 0;
        }
        if (veh.damage) {
          veh.damage.front = 0;
          veh.damage.rear = 0;
          veh.damage.suspL = 0;
          veh.damage.suspR = 0;
          veh.damage.engine = 0;
        }
        if (veh.tireTemp) {
          for (let i = 0; i < veh.tireTemp.length; i++) veh.tireTemp[i] = 85;
        }
        if (typeof Patterns !== "undefined" && Patterns.EventBusSingleton) {
          Patterns.EventBusSingleton.emit("pit:service_done", {
            veh,
            pitStops: veh.pitStops,
            fuel: veh.fuel,
          });
        }
      }
      return;
    }

    if (pq.inPitBox && veh.pitState !== "DONE") {
      veh.pitState = "BOX";
      if (spd < 3.8) {
        veh.pitState = "SERVICING";
        const fuelMax = veh.fuelMax || 100;
        const desiredFuel =
          veh.setup && typeof veh.setup.fuelL === "number"
            ? Math.max(veh.setup.fuelL, Math.min(fuelMax, (veh.fuel || 0) + 25))
            : fuelMax;
        const targetFuel = Math.min(fuelMax, Math.max(veh.fuel || 0, desiredFuel));
        const litersToAdd = Math.max(0, targetFuel - (veh.fuel || 0));
        const dur = Math.min(7.5, Math.max(3.0, 2.8 + litersToAdd * 0.045));
        veh.pitTargetFuel = targetFuel;
        veh.pitRefuelRate = litersToAdd / Math.max(0.5, dur);
        veh.pitTimer = dur;
        veh.pitDuration = dur;
      }
    } else if (pq.inPitZone && veh.pitState !== "DONE") {
      veh.pitState = "LANE";
    }
  }

  let _hudEl = null;
  let _hudBar = null;
  let _hudTitle = null;
  let _hudSub = null;
  let _lastKey = "";

  function updateHud(visible) {
    if (
      typeof document === "undefined" ||
      !document.body ||
      typeof VEH === "undefined"
    )
      return;
    const v = VEH;
    const active = !!(
      visible &&
      (v.pitLimiter ||
        v.pitState === "SERVICING" ||
        v.pitState === "BOX" ||
        (v.pitDoneFlash || 0) > 0)
    );
    if (!active) {
      if (_hudEl && _lastKey !== "OFF") {
        _hudEl.style.display = "none";
        _lastKey = "OFF";
      }
      return;
    }
    if (!_hudEl) {
      const el = document.createElement("div");
      el.id = "hpit";
      el.style.cssText =
        "position:fixed;top:22%;left:50%;transform:translateX(-50%);z-index:46;" +
        "min-width:290px;padding:10px 20px;border-radius:8px;background:rgba(14,16,22,0.92);" +
        "border:1.5px solid rgba(255,190,40,0.9);color:#fff;font-family:'Helvetica Neue',Arial,sans-serif;" +
        "box-shadow:0 8px 28px rgba(0,0,0,0.6);pointer-events:none;text-align:center;";
      const t = document.createElement("div");
      t.style.cssText =
        "font:800 15px/1.25 'Helvetica Neue',Arial,sans-serif;letter-spacing:0.08em;text-transform:uppercase;";
      const s = document.createElement("div");
      s.style.cssText =
        "font:600 12px/1.3 'Helvetica Neue',Arial,sans-serif;color:#d6dce6;margin-top:3px;";
      const track = document.createElement("div");
      track.style.cssText =
        "height:6px;margin-top:8px;border-radius:4px;background:rgba(255,255,255,0.16);overflow:hidden;display:none;";
      const bar = document.createElement("div");
      bar.style.cssText =
        "height:100%;width:0%;background:linear-gradient(90deg,#f59e0b,#22c55e);transition:width 0.08s linear;";
      track.appendChild(bar);
      el.appendChild(t);
      el.appendChild(s);
      el.appendChild(track);
      document.body.appendChild(el);
      _hudEl = el;
      _hudTitle = t;
      _hudSub = s;
      _hudBar = bar;
      _hudEl._track = track;
    }

    let title = "";
    let sub = "";
    let border = "rgba(255,190,40,0.9)";
    let pct = -1;
    if (v.pitState === "SERVICING") {
      const dur = v.pitDuration || 3.5;
      const rem = Math.max(0, v.pitTimer || 0);
      pct = Math.min(100, Math.max(0, ((dur - rem) / dur) * 100));
      title = "PARADA EN BOXES";
      const fTxt = typeof v.fuel === "number" ? ` · ⛽ ${v.fuel.toFixed(0)} L` : "";
      sub = `Repostando, neumáticos y reparando… ${rem.toFixed(1)} s${fTxt}`;
      border = "rgba(56,189,248,0.95)";
    } else if ((v.pitDoneFlash || 0) > 0) {
      title = "¡BOX COMPLETADO — SAL A PISTA!";
      sub = `Parada #${v.pitStops || 1} · Repostado y neumáticos frescos · Límite ${v.pitSpeedLimit || 80} km/h`;
      border = "rgba(34,197,94,0.95)";
    } else if (v.pitState === "BOX") {
      title = "EN TU CAJÓN DE BOX";
      sub = "Frena para iniciar la parada en boxes";
      border = "rgba(34,197,94,0.95)";
    } else {
      const lim = v.pitSpeedLimit || 80;
      const dist = Math.round(v.pitBoxDist || 0);
      title = `PIT LIMITER — ${lim} KM/H`;
      sub =
        v.pitState === "DONE"
          ? "Sal por la línea verde de salida de boxes"
          : dist > 4
            ? `Tu box a ${dist} m (señal verde a la derecha)`
            : dist < -4
              ? `Has pasado tu box (${Math.abs(dist)} m atrás)`
              : "Frena dentro del cajón amarillo";
    }

    const key = `${title}|${sub}|${Math.round(pct)}`;
    if (key !== _lastKey) {
      _lastKey = key;
      _hudEl.style.display = "block";
      _hudEl.style.borderColor = border;
      _hudTitle.textContent = title;
      _hudSub.textContent = sub;
      if (pct >= 0) {
        _hudEl._track.style.display = "block";
        _hudBar.style.width = `${pct.toFixed(1)}%`;
      } else {
        _hudEl._track.style.display = "none";
      }
    }
  }

  function getRivalStall(slotIdx, trk) {
    const info = getPitSpec(trk);
    if (!info || info.L <= 0) return null;
    const { pit, L } = info;
    const side = pit.side < 0 ? -1 : 1;
    const wallD = pit.wallD || 8.0;
    const outerD = pit.outerD || wallD + 12.0;
    const span = Math.max(24, circSpan(pit.laneS0, pit.laneS1, L) - 24);
    const step = Math.max(9.0, Math.min(16.0, span / 12));
    const idx = Math.max(0, slotIdx | 0);
    // Distribuir cajones a lo largo del pitlane evitando el cajón del jugador
    let off = 14 + ((idx * step) % span);
    let sStall = normS(pit.laneS0 + off, L);
    if (Math.abs(circSignedDist(sStall, pit.boxS, L)) < 8.5) {
      sStall = normS(pit.laneS0 + ((off + 10.5) % span), L);
    }
    const innerD = pit.laneInnerD || wallD;
    const dStall = side * Math.max(innerD + 2.8, outerD - 3.0);
    return {
      s: sStall,
      d: dStall,
      side,
      laneD: side * ((innerD + outerD) * 0.5),
    };
  }

  if (typeof globalThis !== "undefined") {
    globalThis.PitSystem = {
      query,
      isPitAsphalt,
      getRivalStall,
      step,
      updateHud,
      normS,
      circProgress,
      circSignedDist,
    };
  }
})();
