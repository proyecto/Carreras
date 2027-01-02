"use strict";
/**
 * game/physics/damage-system.js
 * Modelo progresivo de daños mecánicos por subsistema y fiabilidad mecánica sin impacto.
 *
 * Responsabilidad Única (SRP):
 * - Separar impactos por severidad entre chapa cosmética (bodywork), aero (front/rear),
 *   radiadores (cooling), suspensión/dirección (suspL/suspR), frenos (brakes), motor (engine) y caja (gearbox).
 * - Simular averías mecánicas espontáneas y desgaste por abuso térmico/mecánico sin colisión (zero-allocation).
 * - Calcular penalizaciones físicas, tiempo realista de reparación en boxes y alertas para DDU/HUD/Radio.
 */

const DamageSystem = (() => {
  const _aeroOut = { dragMult: 1, downforceMult: 1 };
  const _alerts = [];

  /**
   * Inicializa o asegura todos los campos del objeto de daños de un vehículo.
   * @param {object|null} dmg - Objeto V.damage.
   * @returns {object} Objeto de daños normalizado.
   */
  function ensureDamage(dmg) {
    const d = dmg || {};
    if (d.bodywork === undefined) d.bodywork = 0;
    if (d.front === undefined) d.front = 0;
    if (d.rear === undefined) d.rear = 0;
    if (d.cooling === undefined) d.cooling = 0;
    if (d.suspL === undefined) d.suspL = 0;
    if (d.suspR === undefined) d.suspR = 0;
    if (d.engine === undefined) d.engine = 0;
    if (d.brakes === undefined) d.brakes = 0;
    if (d.gearbox === undefined) d.gearbox = 0;
    if (d.stress === undefined) d.stress = 0;
    if (d.runTime === undefined) d.runTime = 0;
    if (d.nextCheckS === undefined) d.nextCheckS = 110;
    if (d.lastEvent === undefined) d.lastEvent = "";
    if (d.lastEventSeq === undefined) d.lastEventSeq = 0;
    if (!Array.isArray(d.zones) || d.zones.length !== 6) d.zones = [0, 0, 0, 0, 0, 0];
    return d;
  }

  /**
   * Registra un evento de daño o avería para notificar a HUD y Radio del Ingeniero sin asignar memoria.
   * @param {object} dmg - Objeto V.damage.
   * @param {string} code - Código del evento ("BODYWORK", "RADIATOR", "SUSP", "AERO", "BRAKES", "GEARBOX", "ENGINE", "FAIL_*").
   * @returns {void}
   */
  function _emitEvent(dmg, code) {
    dmg.lastEvent = code;
    dmg.lastEventSeq = ((dmg.lastEventSeq || 0) + 1) & 0x7fffffff;
  }

  /**
   * Aplica daño progresivo realista según velocidad de impacto y esquina (0:FL, 1:FR, 2:RL, 3:RR).
   * - Golpes leves (5.5..11.5 m/s): principalmente chapa (drag) y aero leve; NO tuercen la dirección.
   * - Golpes medios (11.5..18.5 m/s): pueden perforar radiadores, dañar aero/frenos y tocar levemente suspensión.
   * - Golpes fuertes (>18.5 m/s): daño estructural en suspensión, motor, caja y radiadores.
   * @param {object} V - Estado del vehículo.
   * @param {number} impactSpeed - Velocidad normal del impacto en m/s.
   * @param {number} cornerIdx - Esquina impactada (0:FL, 1:FR, 2:RL, 3:RR).
   * @param {boolean} [isBot=false] - True si es un rival IA.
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

    // 1. Chapa / carrocería: siempre absorbe el primer toque (solo reduce velocidad punta)
    dmg.bodywork = Math.min(1, dmg.bodywork + sev * 0.95);
    let eventCode = "BODYWORK";

    // 2. Aerodinámica (splitter delantero / difusor-alerón trasero) desde impactos > 8.0 m/s
    if (impactSpeed > 8.0) {
      const aeroSev = Math.min(0.40, (impactSpeed - 8.0) / 34.0) * botScale;
      if (isFront) dmg.front = Math.min(1, dmg.front + aeroSev * 0.90);
      else dmg.rear = Math.min(1, dmg.rear + aeroSev * 0.85);
      if (aeroSev > 0.10) eventCode = "AERO";
    }

    // 3. Radiadores / refrigeración: impactos frontales > 9.5 m/s o laterales fuertes > 13.5 m/s
    if ((isFront && impactSpeed > 9.5) || (!isFront && impactSpeed > 15.0)) {
      const radSev = Math.min(0.45, (impactSpeed - (isFront ? 9.5 : 15.0)) / 26.0) * botScale;
      dmg.cooling = Math.min(1, dmg.cooling + radSev * (isFront ? 0.85 : 0.35));
      if (dmg.cooling > 0.16) eventCode = "RADIATOR";
    }

    // 4. Suspensión / dirección: SOLO en impactos reales sobre rueda (> 13.0 m/s)
    if (impactSpeed > 13.0) {
      const suspSev = Math.min(0.42, (impactSpeed - 13.0) / 28.0) * botScale;
      if (isLeft) dmg.suspL = Math.min(1, dmg.suspL + suspSev * 0.85);
      else dmg.suspR = Math.min(1, dmg.suspR + suspSev * 0.85);
      if (suspSev > 0.10) eventCode = "SUSP";
    }

    // 5. Frenos: solo impactos medios/fuertes en esquina (> 12.5 m/s)
    if (impactSpeed > 12.5) {
      const brkSev = Math.min(0.32, (impactSpeed - 12.5) / 34.0) * botScale;
      dmg.brakes = Math.min(1, dmg.brakes + brkSev * 0.45);
    }

    // 6. Motor (frontal muy fuerte > 17.5 m/s) y Caja de cambios (trasero fuerte > 16.5 m/s)
    if (isFront && impactSpeed > 17.5) {
      const engSev = Math.min(0.38, (impactSpeed - 17.5) / 28.0) * botScale;
      dmg.engine = Math.min(1, dmg.engine + engSev * 0.55);
      if (dmg.engine > 0.18) eventCode = "ENGINE";
    } else if (!isFront && impactSpeed > 16.5) {
      const gbxSev = Math.min(0.36, (impactSpeed - 16.5) / 28.0) * botScale;
      dmg.gearbox = Math.min(1, dmg.gearbox + gbxSev * 0.55);
      if (dmg.gearbox > 0.18) eventCode = "GEARBOX";
    }

    // 7. Zonas visuales cenitales [0:FL, 1:FR, 2:L, 3:R, 4:RL, 5:RR]
    const zCorner = cornerIdx === 0 ? 0 : cornerIdx === 1 ? 1 : cornerIdx === 2 ? 4 : 5;
    const zSide = isLeft ? 2 : 3;
    dmg.zones[zCorner] = Math.min(1, dmg.zones[zCorner] + sev * 1.10);
    dmg.zones[zSide] = Math.min(1, dmg.zones[zSide] + sev * 0.40);

    if (!isBot) _emitEvent(dmg, eventCode);

    // 8. Siniestro total (DNF): motor destruido o daño estructural extremo
    const avgZone = (dmg.zones[0] + dmg.zones[1] + dmg.zones[2] + dmg.zones[3] + dmg.zones[4] + dmg.zones[5]) / 6;
    if (dmg.engine >= 0.92 || avgZone >= 0.85) {
      V.retired = true;
    }
  }

  /**
   * Simula desgaste por abuso mecánico y averías mecánicas espontáneas SIN impacto (zero-allocation).
   * @param {object} V - Estado del vehículo.
   * @param {object} P - Parámetros físicos del coche.
   * @param {number} dt - Paso de tiempo en segundos.
   * @param {number} speed - Velocidad actual en m/s.
   * @param {number} throttle - Acelerador [0..1].
   * @param {number} brake - Freno [0..1].
   * @param {boolean} isPlayer - True si es el vehículo del jugador.
   * @returns {void}
   */
  function stepReliability(V, P, dt, speed, throttle, brake, isPlayer) {
    if (!isPlayer || !V || !V.damage || V.retired || speed < 5.0) return;
    const dmg = ensureDamage(V.damage);
    dmg.runTime += dt;

    const maxRpm = P.maxRpm || 8500;
    const revLim = P.revLimitRpm || maxRpm * 0.95;
    const rpm = V.rpm || 0;

    // 1. Abuso de revoluciones (ir pegado al corte o reducción pasada de vueltas)
    if (rpm > revLim * 0.985 && throttle > 0.7) {
      dmg.stress += dt * 0.018;
    }
    if (rpm > maxRpm * 0.992) {
      dmg.engine = Math.min(1, dmg.engine + dt * 0.008);
      dmg.gearbox = Math.min(1, dmg.gearbox + dt * 0.012);
    }

    // 2. Abuso térmico de frenos (freír discos > 780 °C provoca degradación permanente)
    if (V.brakeTemp && brake > 0.4) {
      const maxBT = Math.max(V.brakeTemp[0], V.brakeTemp[1], V.brakeTemp[2], V.brakeTemp[3]);
      if (maxBT > 780) {
        dmg.brakes = Math.min(1, dmg.brakes + ((maxBT - 780) / 220) * 0.008 * dt);
        dmg.stress += dt * 0.015;
      }
    }

    // 3. Abuso térmico de refrigeración (agua > 116 °C o aceite > 128 °C degrada motor)
    if ((V.waterTemp || 80) > 116 || (V.oilTemp || 85) > 128) {
      const overH = Math.max(0, ((V.waterTemp || 80) - 116) / 22, ((V.oilTemp || 85) - 128) / 22);
      dmg.engine = Math.min(1, dmg.engine + overH * 0.011 * dt);
      dmg.stress += overH * 0.025 * dt;
    }

    // 4. Comprobación periódica de avería mecánica espontánea (sin golpe, tras rodar > 110 s)
    if (dmg.runTime >= dmg.nextCheckS) {
      dmg.nextCheckS = dmg.runTime + 75 + Math.random() * 55;
      // Probabilidad base baja (~7%) que sube si el piloto ha maltratado el coche (stress)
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
  }

  /**
   * Calcula penalizaciones aerodinámicas: chapa solo suma drag; aero (front/rear) resta downforce y suma drag.
   * @param {object|null} dmg - Objeto V.damage del vehículo.
   * @returns {{ dragMult: number, downforceMult: number }} Multiplicadores zero-allocation.
   */
  function getAeroPenalties(dmg) {
    if (!dmg) {
      _aeroOut.dragMult = 1;
      _aeroOut.downforceMult = 1;
      return _aeroOut;
    }
    const body = Math.max(0, Math.min(1, dmg.bodywork || 0));
    const front = Math.max(0, Math.min(1, dmg.front || 0));
    const rear = Math.max(0, Math.min(1, dmg.rear || 0));
    const aeroAvg = (front + rear) * 0.5;
    _aeroOut.dragMult = 1 + body * 0.16 + aeroAvg * 0.22;
    _aeroOut.downforceMult = Math.max(0.58, 1 - front * 0.22 - rear * 0.20);
    return _aeroOut;
  }

  /**
   * Devuelve la desviación de dirección en radianes con zona muerta para rozaduras leves.
   * @param {object|null} dmg - Objeto V.damage.
   * @returns {number} Sesgo de dirección en radianes.
   */
  function getSteeringBias(dmg) {
    if (!dmg) return 0;
    const diff = (dmg.suspR || 0) - (dmg.suspL || 0);
    const absDiff = Math.abs(diff);
    if (absDiff <= 0.16) return 0;
    const eff = Math.min(1, (absDiff - 0.16) / 0.84);
    return Math.sign(diff) * Math.pow(eff, 1.35) * 0.055;
  }

  /**
   * Devuelve la reducción de eficiencia de refrigeración [0..0.82] por daño de radiadores.
   * @param {object|null} dmg - Objeto V.damage.
   * @returns {number} Factor de pérdida de refrigeración.
   */
  function getCoolingLoss(dmg) {
    if (!dmg) return 0;
    return Math.min(0.82, (dmg.cooling || 0) * 0.82 + (dmg.front || 0) * 0.18);
  }

  /**
   * Devuelve la eficiencia residual de frenado [0.58..1.0] por daño en frenos.
   * @param {object|null} dmg - Objeto V.damage.
   * @returns {number} Multiplicador de potencia de frenada.
   */
  function getBrakeEfficiency(dmg) {
    if (!dmg || !(dmg.brakes > 0)) return 1.0;
    return Math.max(0.58, 1.0 - Math.min(1, dmg.brakes) * 0.42);
  }

  /**
   * Devuelve el multiplicador de potencia [0.50..1.0] combinando daño de motor, caja y recorte térmico.
   * @param {object|null} dmg - Objeto V.damage.
   * @param {number} [waterTemp=85] - Temperatura actual del agua (°C).
   * @param {number} [oilTemp=90] - Temperatura actual del aceite (°C).
   * @returns {number} Multiplicador de par/potencia.
   */
  function getEnginePowerMult(dmg, waterTemp, oilTemp) {
    let mult = 1.0;
    if (dmg && dmg.engine > 0) mult -= Math.min(1, dmg.engine) * 0.42;
    if (dmg && dmg.gearbox > 0.15) mult -= Math.min(0.14, (dmg.gearbox - 0.15) * 0.16);
    // Protección térmica (limp mode recuperable si el piloto enfría el motor con lift & coast)
    if (Number.isFinite(waterTemp) && waterTemp > 112) {
      mult -= Math.min(0.22, ((waterTemp - 112) / 24) * 0.22);
    }
    if (Number.isFinite(oilTemp) && oilTemp > 124) {
      mult -= Math.min(0.18, ((oilTemp - 124) / 24) * 0.18);
    }
    return Math.max(0.48, mult);
  }

  /**
   * Calcula los segundos realistas adicionales para reparar todos los subsistemas en boxes.
   * @param {object|null} dmg - Objeto V.damage.
   * @returns {number} Tiempo extra de parada en segundos (0..28 s).
   */
  function computeRepairSeconds(dmg) {
    if (!dmg) return 0;
    const raw =
      (dmg.bodywork || 0) * 3.0 +
      (dmg.front || 0) * 5.5 +
      (dmg.rear || 0) * 4.8 +
      (dmg.cooling || 0) * 7.0 +
      ((dmg.suspL || 0) + (dmg.suspR || 0)) * 7.5 +
      (dmg.engine || 0) * 9.5 +
      (dmg.gearbox || 0) * 8.0 +
      (dmg.brakes || 0) * 4.5;
    if (raw < 0.25) return 0;
    return Math.min(28.0, Math.round(raw * 10) / 10);
  }

  /**
   * Reinicia todos los subsistemas de daño tras una reparación completa en boxes.
   * @param {object|null} dmg - Objeto V.damage a limpiar.
   * @returns {void}
   */
  function clearDamage(dmg) {
    if (!dmg) return;
    dmg.bodywork = 0;
    dmg.front = 0;
    dmg.rear = 0;
    dmg.cooling = 0;
    dmg.suspL = 0;
    dmg.suspR = 0;
    dmg.engine = 0;
    dmg.brakes = 0;
    dmg.gearbox = 0;
    dmg.stress = 0;
    dmg.lastEvent = "";
    if (Array.isArray(dmg.zones)) dmg.zones.fill(0);
    else dmg.zones = [0, 0, 0, 0, 0, 0];
  }

  /**
   * Devuelve códigos de alerta cortos para el Bosch DDU 3D ("RAD", "BODY", "AERO", "SUSP", "ENG", "BRK", "GBX").
   * @param {object|null} dmg - Objeto V.damage.
   * @returns {Array<string>} Array reutilizable de códigos activos.
   */
  function getDduAlerts(dmg) {
    _alerts.length = 0;
    if (!dmg) return _alerts;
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
    applyImpact,
    stepReliability,
    getAeroPenalties,
    getSteeringBias,
    getCoolingLoss,
    getBrakeEfficiency,
    getEnginePowerMult,
    computeRepairSeconds,
    clearDamage,
    getDduAlerts,
  };
})();

if (typeof globalThis !== "undefined") globalThis.DamageSystem = DamageSystem;
if (typeof module !== "undefined" && module.exports) module.exports = DamageSystem;
