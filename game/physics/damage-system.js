"use strict";
/**
 * game/physics/damage-system.js
 * Modelo progresivo de daños mecánicos por subsistema, pinchazos, bandera Meatball y fiabilidad sin impacto.
 *
 * Responsabilidad Única (SRP):
 * - Separar impactos entre chapa (bodywork), aero (front/rear), radiadores (cooling), suspensión (suspL/suspR),
 *   frenos (brakes), motor (engine), caja (gearbox) y pinchazos/reventones por rueda (puncture[4]).
 * - Gestionar desgaste por abuso, averías espontáneas, bandera negra con círculo naranja (Meatball, 3 vueltas)
 *   y reparaciones selectivas en boxes ("ALL" / "MECH" / "NONE") en modo zero-allocation.
 */

const DamageSystem = (() => {
  const _aeroOut = { dragMult: 1, downforceMult: 1 };
  const _alerts = [];
  const _WHEEL_NAMES = ["FL", "FR", "RL", "RR"];

  /**
   * Inicializa o asegura todos los campos del objeto de daños de un vehículo.
   * @param {object|null} dmg - Objeto V.damage.
   * @returns {object} Objeto de daños normalizado.
   */
  function ensureDamage(dmg) {
    const d = dmg || {};
    const numKeys = ["bodywork", "front", "rear", "cooling", "suspL", "suspR", "engine", "brakes", "gearbox", "stress", "runTime", "meatballLaps", "headlightL", "headlightR", "windshield", "lastEventSeq"];
    for (let i = 0; i < numKeys.length; i++) if (d[numKeys[i]] === undefined) d[numKeys[i]] = 0;
    if (d.nextCheckS === undefined) d.nextCheckS = 110;
    if (d.meatball === undefined) d.meatball = false;
    if (d.lastEvent === undefined) d.lastEvent = "";
    if (!Array.isArray(d.puncture) || d.puncture.length !== 4) d.puncture = [0, 0, 0, 0];
    if (!Array.isArray(d.zones) || d.zones.length !== 6) d.zones = [0, 0, 0, 0, 0, 0];
    return d;
  }

  function _emitEvent(dmg, code) {
    dmg.lastEvent = code;
    dmg.lastEventSeq = ((dmg.lastEventSeq || 0) + 1) & 0x7fffffff;
  }

  /** @param {object|null} dmg @returns {number} Índice de la primera rueda pinchada o -1. */
  function getPuncturedWheel(dmg) {
    if (!dmg || !Array.isArray(dmg.puncture)) return -1;
    for (let i = 0; i < 4; i++) if (dmg.puncture[i] > 0) return i;
    return -1;
  }

  /** @param {object|null} dmg @returns {boolean} True si el daño obliga a mostrar bandera Meatball. */
  function needsMeatball(dmg) {
    if (!dmg) return false;
    return (
      (dmg.cooling || 0) >= 0.42 ||
      (dmg.engine || 0) >= 0.45 ||
      Math.max(dmg.suspL || 0, dmg.suspR || 0) >= 0.48 ||
      getPuncturedWheel(dmg) >= 0
    );
  }

  function _checkMeatball(dmg, isBot) {
    if (isBot || dmg.meatball) return;
    if (needsMeatball(dmg)) {
      dmg.meatball = true;
      dmg.meatballLaps = 3;
      _emitEvent(dmg, "MEATBALL");
    }
  }

  /**
   * Provoca un pinchazo lento (1) o reventón (2) en la rueda indicada.
   * @param {object} dmg - Objeto V.damage.
   * @param {number} wheelIdx - Rueda (0:FL, 1:FR, 2:RL, 3:RR).
   * @param {number} level - 1 = pinchazo lento, 2 = reventón.
   * @param {boolean} [isBot=false] - True si es rival IA.
   * @returns {void}
   */
  function triggerPuncture(dmg, wheelIdx, level, isBot) {
    const d = ensureDamage(dmg);
    const wi = wheelIdx & 3;
    if (d.puncture[wi] >= level) return;
    d.puncture[wi] = level;
    if (!isBot) {
      _emitEvent(d, (level >= 2 ? "BLOWOUT_" : "PUNCTURE_") + _WHEEL_NAMES[wi]);
      if (!d.meatball) {
        d.meatball = true;
        d.meatballLaps = 3;
      }
    }
  }

  /**
   * Aplica daño progresivo realista según velocidad de impacto y esquina (0:FL, 1:FR, 2:RL, 3:RR).
   * @param {object} V - Estado del vehículo.
   * @param {number} impactSpeed - Velocidad normal del impacto en m/s.
   * @param {number} cornerIdx - Esquina impactada (0:FL, 1:FR, 2:RL, 3:RR).
   * @param {boolean} [isBot=false] - True si es rival IA.
   * @returns {void}
   */
  function applyImpact(V, impactSpeed, cornerIdx, isBot) {
    if (!V || !V.damage) return;
    const dmg = ensureDamage(V.damage);
    if (!(impactSpeed > 5.5)) return;

    const botScale = isBot ? 0.65 : 1.0;
    const sev = Math.min(0.45, (impactSpeed - 5.5) / 36.0) * botScale;
    const isFront = cornerIdx < 2;
    const isLeft = cornerIdx === 0 || cornerIdx === 2;

    dmg.bodywork = Math.min(1, dmg.bodywork + sev * 0.95);
    let eventCode = "BODYWORK";

    if (impactSpeed > 8.0) {
      const aeroSev = Math.min(0.40, (impactSpeed - 8.0) / 34.0) * botScale;
      if (isFront) dmg.front = Math.min(1, dmg.front + aeroSev * 0.90);
      else dmg.rear = Math.min(1, dmg.rear + aeroSev * 0.85);
      if (aeroSev > 0.10) eventCode = "AERO";
    }
    if ((isFront && impactSpeed > 9.5) || (!isFront && impactSpeed > 15.0)) {
      const radSev = Math.min(0.45, (impactSpeed - (isFront ? 9.5 : 15.0)) / 26.0) * botScale;
      dmg.cooling = Math.min(1, dmg.cooling + radSev * (isFront ? 0.85 : 0.35));
      if (dmg.cooling > 0.16) eventCode = "RADIATOR";
    }
    if (impactSpeed > 13.0) {
      const suspSev = Math.min(0.42, (impactSpeed - 13.0) / 28.0) * botScale;
      if (isLeft) dmg.suspL = Math.min(1, dmg.suspL + suspSev * 0.85);
      else dmg.suspR = Math.min(1, dmg.suspR + suspSev * 0.85);
      if (suspSev > 0.10) eventCode = "SUSP";
    }
    if (impactSpeed > 12.5) {
      dmg.brakes = Math.min(1, dmg.brakes + Math.min(0.32, (impactSpeed - 12.5) / 34.0) * botScale * 0.45);
    }
    if (isFront && impactSpeed > 17.5) {
      dmg.engine = Math.min(1, dmg.engine + Math.min(0.38, (impactSpeed - 17.5) / 28.0) * botScale * 0.55);
      if (dmg.engine > 0.18) eventCode = "ENGINE";
    } else if (!isFront && impactSpeed > 16.5) {
      dmg.gearbox = Math.min(1, dmg.gearbox + Math.min(0.36, (impactSpeed - 16.5) / 28.0) * botScale * 0.55);
      if (dmg.gearbox > 0.18) eventCode = "GEARBOX";
    }
    // Golpe fuerte en rueda (> 16 m/s) puede causar pinchazo lento
    if (!isBot && impactSpeed > 16.0 && Math.random() < 0.32) {
      triggerPuncture(dmg, cornerIdx & 3, 1, false);
    }
    // Rotura de faros delanteros (> 11.5 m/s) y grietas en parabrisas (> 15.5 m/s) + escombros en pista
    if (isFront && impactSpeed > 11.5) {
      if (isLeft) dmg.headlightL = 1;
      else dmg.headlightR = 1;
      if (impactSpeed > 15.5) dmg.windshield = Math.min(1, (dmg.windshield || 0) + sev * 1.15);
    }
    if (typeof DebrisSystem !== "undefined" && impactSpeed > 11.0) {
      DebrisSystem.spawnFromImpact(V, impactSpeed, cornerIdx);
    }

    const zCorner = cornerIdx === 0 ? 0 : cornerIdx === 1 ? 1 : cornerIdx === 2 ? 4 : 5;
    const zSide = isLeft ? 2 : 3;
    dmg.zones[zCorner] = Math.min(1, dmg.zones[zCorner] + sev * 1.10);
    dmg.zones[zSide] = Math.min(1, dmg.zones[zSide] + sev * 0.40);

    if (!isBot) {
      if (!dmg.meatball && needsMeatball(dmg)) _checkMeatball(dmg, false);
      else _emitEvent(dmg, eventCode);
    }
    const avgZone = (dmg.zones[0] + dmg.zones[1] + dmg.zones[2] + dmg.zones[3] + dmg.zones[4] + dmg.zones[5]) / 6;
    if (dmg.engine >= 0.92 || avgZone >= 0.85) V.retired = true;
  }

  /**
   * Simula desgaste por abuso, pinchazos por piano/vida 0% y averías espontáneas (zero-allocation).
   * @param {object} V - Estado del vehículo.
   * @param {object} P - Parámetros físicos del coche.
   * @param {number} dt - Paso de tiempo en segundos.
   * @param {number} speed - Velocidad actual en m/s.
   * @param {number} throttle - Acelerador [0..1].
   * @param {number} brake - Freno [0..1].
   * @param {boolean} isPlayer - True si es el jugador.
   * @returns {void}
   */
  function stepReliability(V, P, dt, speed, throttle, brake, isPlayer) {
    if (!isPlayer || !V || !V.damage || V.retired || speed < 5.0) return;
    const dmg = ensureDamage(V.damage);
    dmg.runTime += dt;

    const maxRpm = P.maxRpm || 8500;
    const revLim = P.revLimitRpm || maxRpm * 0.95;
    const rpm = V.rpm || 0;
    if (rpm > revLim * 0.985 && throttle > 0.7) dmg.stress += dt * 0.018;
    if (rpm > maxRpm * 0.992) {
      dmg.engine = Math.min(1, dmg.engine + dt * 0.008);
      dmg.gearbox = Math.min(1, dmg.gearbox + dt * 0.012);
    }
    if (V.brakeTemp && brake > 0.4) {
      const maxBT = Math.max(V.brakeTemp[0], V.brakeTemp[1], V.brakeTemp[2], V.brakeTemp[3]);
      if (maxBT > 780) {
        dmg.brakes = Math.min(1, dmg.brakes + ((maxBT - 780) / 220) * 0.008 * dt);
        dmg.stress += dt * 0.015;
      }
    }
    if ((V.waterTemp || 80) > 116 || (V.oilTemp || 85) > 128) {
      const overH = Math.max(0, ((V.waterTemp || 80) - 116) / 22, ((V.oilTemp || 85) - 128) / 22);
      dmg.engine = Math.min(1, dmg.engine + overH * 0.011 * dt);
      dmg.stress += overH * 0.025 * dt;
    }

    // Pinchazos: goma agotada al 0% -> reventón; sausage kerb violento -> pinchazo lento; desinflado progresivo
    for (let i = 0; i < 4; i++) {
      if (V.tyreWear && V.tyreWear[i] >= 0.995 && dmg.puncture[i] < 2) {
        triggerPuncture(dmg, i, 2, false);
      }
      if (dmg.puncture[i] === 1 && V.tyrePressure) {
        V.tyrePressure[i] = Math.max(0.35, V.tyrePressure[i] - 0.055 * dt);
        if (V.tyrePressure[i] <= 0.65) triggerPuncture(dmg, i, 2, false);
      } else if (dmg.puncture[i] === 2 && V.tyrePressure) {
        V.tyrePressure[i] = Math.min(V.tyrePressure[i], 0.35);
      }
    }
    if ((V.kerbJolt || 0) > 0.28 && speed > 28 && Math.random() < dt * 0.40) {
      const kSide = (V.d || 0) < 0 ? 0 : 1;
      triggerPuncture(dmg, kSide, 1, false);
    }

    // Avería mecánica espontánea periódica (sin golpe, tras > 110 s)
    if (dmg.runTime >= dmg.nextCheckS) {
      dmg.nextCheckS = dmg.runTime + 75 + Math.random() * 55;
      const failChance = Math.min(0.42, 0.07 + dmg.stress * 0.14);
      if (Math.random() < failChance) {
        const roll = Math.random();
        if (roll < 0.34 && dmg.cooling < 0.45) {
          dmg.cooling = Math.min(1, dmg.cooling + 0.28 + Math.random() * 0.14);
          _emitEvent(dmg, "FAIL_RADIATOR");
        } else if (roll < 0.62 && dmg.gearbox < 0.45) {
          dmg.gearbox = Math.min(1, dmg.gearbox + 0.24 + Math.random() * 0.14);
          _emitEvent(dmg, "FAIL_GEARBOX");
        } else if (roll < 0.84 && dmg.brakes < 0.45) {
          dmg.brakes = Math.min(1, dmg.brakes + 0.22 + Math.random() * 0.12);
          _emitEvent(dmg, "FAIL_BRAKES");
        } else if (dmg.engine < 0.45) {
          dmg.engine = Math.min(1, dmg.engine + 0.18 + Math.random() * 0.10);
          _emitEvent(dmg, "FAIL_ENGINE");
        }
        dmg.stress *= 0.35;
      }
    }
    _checkMeatball(dmg, false);
  }

  /**
   * Actualiza la cuenta atrás de la bandera Meatball al cruzar meta sin reparar.
   * @param {object} V - Estado del vehículo del jugador.
   * @returns {void}
   */
  function onLapCross(V) {
    if (!V || !V.damage || !V.damage.meatball || V.retired) return;
    V.damage.meatballLaps = Math.max(0, (V.damage.meatballLaps | 0) - 1);
    const isPractice = typeof GAME !== "undefined" && GAME.sessionMode === "practice";
    if (V.damage.meatballLaps <= 0 && !isPractice) {
      V.retired = true;
      V.dsqReason = "DESCALIFICADO (BANDERA MEATBALL IGNORADA)";
      _emitEvent(V.damage, "MEATBALL_DSQ");
    } else {
      _emitEvent(V.damage, "MEATBALL_REMIND");
    }
  }

  /** @param {object|null} dmg @returns {{ dragMult: number, downforceMult: number }} */
  function getAeroPenalties(dmg) {
    if (!dmg) {
      _aeroOut.dragMult = 1;
      _aeroOut.downforceMult = 1;
      return _aeroOut;
    }
    const body = Math.max(0, Math.min(1, dmg.bodywork || 0));
    const front = Math.max(0, Math.min(1, dmg.front || 0));
    const rear = Math.max(0, Math.min(1, dmg.rear || 0));
    let pDrag = 0;
    if (Array.isArray(dmg.puncture)) {
      for (let i = 0; i < 4; i++) pDrag += dmg.puncture[i] === 2 ? 0.38 : dmg.puncture[i] === 1 ? 0.10 : 0;
    }
    _aeroOut.dragMult = 1 + body * 0.16 + (front + rear) * 0.11 + pDrag;
    _aeroOut.downforceMult = Math.max(0.58, 1 - front * 0.22 - rear * 0.20);
    return _aeroOut;
  }

  /** @param {object|null} dmg @param {number} i @returns {number} Multiplicador de agarre de la rueda `i`. */
  function getWheelGripMult(dmg, i) {
    if (!dmg || !Array.isArray(dmg.puncture)) return 1.0;
    const p = dmg.puncture[i] || 0;
    return p >= 2 ? 0.42 : p === 1 ? 0.74 : 1.0;
  }

  /** @param {object|null} dmg @returns {number} Sesgo de dirección en radianes. */
  function getSteeringBias(dmg) {
    if (!dmg) return 0;
    let bias = 0;
    const diff = (dmg.suspR || 0) - (dmg.suspL || 0);
    if (Math.abs(diff) > 0.16) {
      const eff = Math.min(1, (Math.abs(diff) - 0.16) / 0.84);
      bias += Math.sign(diff) * Math.pow(eff, 1.35) * 0.055;
    }
    if (Array.isArray(dmg.puncture)) {
      const pL = dmg.puncture[0] === 2 ? 0.042 : dmg.puncture[0] === 1 ? 0.018 : 0;
      const pR = dmg.puncture[1] === 2 ? 0.042 : dmg.puncture[1] === 1 ? 0.018 : 0;
      bias += pR - pL;
    }
    return Math.max(-0.085, Math.min(0.085, bias));
  }

  /** @param {object|null} dmg @returns {number} Pérdida de refrigeración [0..0.82]. */
  function getCoolingLoss(dmg) {
    if (!dmg) return 0;
    return Math.min(0.82, (dmg.cooling || 0) * 0.82 + (dmg.front || 0) * 0.18);
  }

  /** @param {object|null} dmg @returns {number} Eficiencia residual de frenada [0.58..1.0]. */
  function getBrakeEfficiency(dmg) {
    if (!dmg || !(dmg.brakes > 0)) return 1.0;
    return Math.max(0.58, 1.0 - Math.min(1, dmg.brakes) * 0.42);
  }

  /** @param {object|null} dmg @param {number} [waterTemp] @param {number} [oilTemp] @returns {number} */
  function getEnginePowerMult(dmg, waterTemp, oilTemp) {
    let mult = 1.0;
    if (dmg && dmg.engine > 0) mult -= Math.min(1, dmg.engine) * 0.42;
    if (dmg && dmg.gearbox > 0.15) mult -= Math.min(0.14, (dmg.gearbox - 0.15) * 0.16);
    if (Number.isFinite(waterTemp) && waterTemp > 112) mult -= Math.min(0.22, ((waterTemp - 112) / 24) * 0.22);
    if (Number.isFinite(oilTemp) && oilTemp > 124) mult -= Math.min(0.18, ((oilTemp - 124) / 24) * 0.18);
    return Math.max(0.48, mult);
  }

  /**
   * Devuelve el modo de reparación configurado en el MFD del vehículo ("ALL", "MECH", "NONE").
   * @param {object|null} veh - Vehículo.
   * @returns {"ALL"|"MECH"|"NONE"} Modo de reparación en boxes.
   */
  function getRepairMode(veh) {
    if (!veh) return "ALL";
    if (veh.pitRepairMode === "FAST" && (veh.fastRepairsLeft || 0) > 0) return "FAST";
    if (veh.pitRepairMode === "ALL" || veh.pitRepairMode === "MECH" || veh.pitRepairMode === "NONE") {
      return veh.pitRepairMode;
    }
    return veh.pitRepairDamage === false ? "NONE" : "ALL";
  }

  /**
   * Calcula los segundos adicionales para reparar según el modo seleccionado ("ALL", "MECH", "FAST", "NONE").
   * @param {object|null} dmg - Objeto V.damage.
   * @param {string} [mode="ALL"] - Modo de reparación.
   * @returns {number} Tiempo extra de parada en segundos.
   */
  function computeRepairSeconds(dmg, mode = "ALL") {
    if (!dmg || mode === "NONE" || mode === "FAST") return 0;
    const mech =
      (dmg.cooling || 0) * 7.0 +
      ((dmg.suspL || 0) + (dmg.suspR || 0)) * 7.5 +
      (dmg.engine || 0) * 9.5 +
      (dmg.gearbox || 0) * 8.0 +
      (dmg.brakes || 0) * 4.5;
    const body =
      mode === "ALL" ? (dmg.bodywork || 0) * 3.0 + (dmg.front || 0) * 5.5 + (dmg.rear || 0) * 4.8 : 0;
    const raw = mech + body;
    return raw < 0.25 ? 0 : Math.min(28.0, Math.round(raw * 10) / 10);
  }

  /**
   * Aplica la reparación en boxes según `pitRepairMode` ("ALL" / "MECH" / "FAST" / "NONE").
   * Si `optFrac < 1`, aplica reparación parcial de chapa/aero (salida anticipada de boxes).
   * @param {object} veh - Vehículo al finalizar la parada.
   * @param {number} [optFrac=1.0] - Fracción [0..1] de reparación opcional completada.
   * @returns {void}
   */
  function applyPitRepair(veh, optFrac = 1.0) {
    if (!veh || !veh.damage) return;
    const dmg = ensureDamage(veh.damage);
    const mode = getRepairMode(veh);
    const f = Math.max(0, Math.min(1, Number.isFinite(optFrac) ? optFrac : 1.0));
    dmg.puncture[0] = dmg.puncture[1] = dmg.puncture[2] = dmg.puncture[3] = 0;
    if (mode === "FAST" && (veh.fastRepairsLeft || 0) > 0) {
      veh.fastRepairsLeft--;
      veh.pitRepairMode = "ALL";
      clearDamage(dmg);
      veh.waterTemp = Math.min(veh.waterTemp || 84, 84);
      veh.oilTemp = Math.min(veh.oilTemp || 88, 88);
    } else if (mode === "ALL" && f >= 0.99) {
      clearDamage(dmg);
      veh.waterTemp = Math.min(veh.waterTemp || 84, 84);
      veh.oilTemp = Math.min(veh.oilTemp || 88, 88);
    } else if (mode === "MECH" || (mode === "ALL" && f < 0.99)) {
      dmg.cooling = 0;
      dmg.suspL = 0;
      dmg.suspR = 0;
      dmg.engine = 0;
      dmg.brakes = 0;
      dmg.gearbox = 0;
      dmg.stress = 0;
      dmg.meatball = false;
      dmg.meatballLaps = 0;
      dmg.headlightL = 0;
      dmg.headlightR = 0;
      dmg.windshield = 0;
      dmg.lastEvent = "";
      if (mode === "ALL" && f > 0) {
        const rem = 1 - f;
        dmg.bodywork *= rem;
        dmg.front *= rem;
        dmg.rear *= rem;
        for (let z = 0; z < 6; z++) dmg.zones[z] *= rem;
      }
      veh.waterTemp = Math.min(veh.waterTemp || 84, 84);
      veh.oilTemp = Math.min(veh.oilTemp || 88, 88);
    } else if (!needsMeatball(dmg)) {
      dmg.meatball = false;
      dmg.meatballLaps = 0;
    }
  }

  /**
   * Calcula vibración física ligada a la frecuencia exacta de giro de cada rueda (`veh.spin[i]`).
   * @param {object|null} veh - Vehículo.
   * @returns {number} Amplitud instantánea de vibración [-1..1] para cámara y FFB.
   */
  function getWheelVibration(veh) {
    if (!veh || !veh.damage || !veh.spin) return 0;
    const dmg = veh.damage;
    let vib = 0;
    const punc = Array.isArray(dmg.puncture) ? dmg.puncture : null;
    const flat = veh.flatspot || null;
    const sL = dmg.suspL || 0;
    const sR = dmg.suspR || 0;
    for (let i = 0; i < 4; i++) {
      const pAmp = punc ? (punc[i] >= 2 ? 0.55 : punc[i] === 1 ? 0.22 : 0) : 0;
      const fAmp = flat ? (flat[i] || 0) * 0.24 : 0;
      const sAmp = (i === 0 || i === 2 ? sL : sR) > 0.22 ? ((i === 0 || i === 2 ? sL : sR) - 0.22) * 0.28 : 0;
      const tot = pAmp + fAmp + sAmp;
      if (tot > 0.005) vib += Math.sin(veh.spin[i] || 0) * tot;
    }
    return Math.max(-1, Math.min(1, vib));
  }

  /**
   * Reinicia todos los subsistemas de daño de un vehículo.
   * @param {object|null} dmg - Objeto V.damage a limpiar.
   * @returns {void}
   */
  function clearDamage(dmg) {
    if (!dmg) return;
    dmg.bodywork = dmg.front = dmg.rear = dmg.cooling = dmg.suspL = dmg.suspR = 0;
    dmg.engine = dmg.brakes = dmg.gearbox = dmg.stress = dmg.meatballLaps = 0;
    dmg.headlightL = dmg.headlightR = dmg.windshield = 0;
    dmg.meatball = false;
    dmg.lastEvent = "";
    if (Array.isArray(dmg.puncture)) dmg.puncture.fill(0); else dmg.puncture = [0, 0, 0, 0];
    if (Array.isArray(dmg.zones)) dmg.zones.fill(0); else dmg.zones = [0, 0, 0, 0, 0, 0];
  }

  /** @param {object|null} dmg @returns {Array<string>} Códigos cortos para el Bosch DDU 3D. */
  function getDduAlerts(dmg) {
    _alerts.length = 0;
    if (!dmg) return _alerts;
    if (getPuncturedWheel(dmg) >= 0) _alerts.push("PUNC");
    if (dmg.meatball) _alerts.push("BOX");
    if ((dmg.cooling || 0) > 0.14) _alerts.push("RAD");
    if ((dmg.engine || 0) > 0.12) _alerts.push("ENG");
    if ((dmg.suspL || 0) > 0.16 || (dmg.suspR || 0) > 0.16) _alerts.push("SUSP");
    if ((dmg.gearbox || 0) > 0.14) _alerts.push("GBX");
    if ((dmg.brakes || 0) > 0.14) _alerts.push("BRK");
    if ((dmg.front || 0) > 0.14 || (dmg.rear || 0) > 0.14) _alerts.push("AERO");
    if (_alerts.length === 0 && (dmg.bodywork || 0) > 0.12) _alerts.push("BODY");
    return _alerts;
  }

  return {
    ensureDamage,
    triggerPuncture,
    getPuncturedWheel,
    needsMeatball,
    applyImpact,
    stepReliability,
    onLapCross,
    getAeroPenalties,
    getWheelGripMult,
    getSteeringBias,
    getCoolingLoss,
    getBrakeEfficiency,
    getEnginePowerMult,
    getRepairMode,
    computeRepairSeconds,
    applyPitRepair,
    getWheelVibration,
    clearDamage,
    getDduAlerts,
  };
})();

if (typeof globalThis !== "undefined") globalThis.DamageSystem = DamageSystem;
if (typeof module !== "undefined" && module.exports) module.exports = DamageSystem;
