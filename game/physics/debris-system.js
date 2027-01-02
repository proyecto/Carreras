"use strict";
/**
 * game/physics/debris-system.js
 * Sistema de escombros físicos en pista (piezas desprendidas) y emisores VFX de daños diferenciados.
 *
 * Responsabilidad Única (SRP):
 * - Simular un pool zero-allocation de piezas desprendidas (splitter, alerón, espejos, chapa) que rebotan
 *   y quedan en el asfalto, causando riesgo de pinchazo/daño si un coche los pisa antes de su limpieza.
 * - Emitir efectos visuales diferenciados en FX: vapor blanco de radiador, humo azulado de aceite/motor
 *   y chispas de llanta pinchada o suspensión hundida.
 */

const DebrisSystem = (() => {
  const MAX_DEBRIS = 24;
  // [x, y, z, vx, vy, vz, rot, ttl, kind, active] por escombro
  const _pool = new Float32Array(MAX_DEBRIS * 10);
  let _cursor = 0;
  let _seed = 424242;

  function _rnd() {
    _seed = (_seed * 1664525 + 1013904223) | 0;
    return ((_seed >>> 0) & 0xffffff) / 0x1000000;
  }

  /**
   * Reinicia todos los escombros de pista (al reiniciar sesión o cambiar circuito).
   * @returns {void}
   */
  function reset() {
    _pool.fill(0);
    _cursor = 0;
  }

  /**
   * Desprende fragmentos de carrocería/carbono tras un impacto medio o fuerte.
   * @param {object} V - Vehículo que sufre el impacto.
   * @param {number} impactSpeed - Velocidad normal del impacto en m/s.
   * @param {number} cornerIdx - Esquina impactada (0:FL, 1:FR, 2:RL, 3:RR).
   * @returns {number} Número de escombros generados.
   */
  function spawnFromImpact(V, impactSpeed, cornerIdx) {
    if (!V || !(impactSpeed > 11.0)) return 0;
    const count = impactSpeed > 22 ? 5 : impactSpeed > 15 ? 3 : 2;
    const c = Math.cos(V.yaw || 0);
    const s = Math.sin(V.yaw || 0);
    const isFront = cornerIdx < 2;
    const isLeft = cornerIdx === 0 || cornerIdx === 2;
    const lx = isFront ? 1.85 : -1.85;
    const lz = isLeft ? -0.85 : 0.85;
    const bx = (V.x || 0) + c * lx - s * lz;
    const by = (V.y || 0) + 0.45;
    const bz = (V.z || 0) + s * lx + c * lz;
    const wvx = (V.vx || 0) * c - (V.vy || 0) * s;
    const wvz = (V.vx || 0) * s + (V.vy || 0) * c;

    for (let k = 0; k < count; k++) {
      const o = _cursor * 10;
      _cursor = (_cursor + 1) % MAX_DEBRIS;
      _pool[o] = bx + (_rnd() - 0.5) * 0.45;
      _pool[o + 1] = by + _rnd() * 0.28;
      _pool[o + 2] = bz + (_rnd() - 0.5) * 0.45;
      _pool[o + 3] = wvx * 0.45 + (_rnd() - 0.5) * 9.0;
      _pool[o + 4] = 2.2 + _rnd() * 4.5;
      _pool[o + 5] = wvz * 0.45 + (_rnd() - 0.5) * 9.0;
      _pool[o + 6] = _rnd() * 6.283;
      _pool[o + 7] = 75.0 + _rnd() * 35.0; // Limpieza automática tras ~1-2 vueltas
      _pool[o + 8] = isFront ? 0 : 1; // 0 = carbono/splitter, 1 = alerón/chapa
      _pool[o + 9] = 1.0;
    }
    return count;
  }

  /**
   * Avanza la física balística de escombros, comprueba pisadas peligrosas y emite su visual en FX.
   * @param {number} dt - Paso de tiempo en segundos.
   * @param {object|null} playerVeh - Vehículo del jugador.
   * @param {Array<object>|null} [rivals] - Rivales IA opcionales.
   * @returns {number} Número de escombros activos en pista.
   */
  function step(dt, playerVeh, rivals) {
    if (!(dt > 0)) return 0;
    const gY = playerVeh && Number.isFinite(playerVeh.y) ? playerVeh.y : 0;
    let alive = 0;
    const hasFx = typeof FX !== "undefined" && FX && FX.p && typeof PT_N !== "undefined";

    for (let i = 0; i < MAX_DEBRIS; i++) {
      const o = i * 10;
      if (_pool[o + 9] < 0.5) continue;
      _pool[o + 7] -= dt;
      if (_pool[o + 7] <= 0) {
        _pool[o + 9] = 0;
        continue;
      }
      alive++;

      // Integración balística con rebote sobre el suelo
      _pool[o + 4] -= 9.81 * dt;
      _pool[o] += _pool[o + 3] * dt;
      _pool[o + 1] += _pool[o + 4] * dt;
      _pool[o + 2] += _pool[o + 5] * dt;
      _pool[o + 6] += (Math.abs(_pool[o + 3]) + Math.abs(_pool[o + 5])) * 0.6 * dt;

      let floorY = gY;
      if (typeof _gq !== "undefined" && typeof hfAtQ === "function") {
        _gq[0] = _pool[o];
        _gq[1] = _pool[o + 2];
        hfAtQ(_gq);
        if (Number.isFinite(_gq[6])) floorY = _gq[6];
      }
      if (_pool[o + 1] <= floorY + 0.04) {
        _pool[o + 1] = floorY + 0.04;
        if (_pool[o + 4] < -0.8) _pool[o + 4] = -_pool[o + 4] * 0.36;
        else _pool[o + 4] = 0;
        const damp = Math.max(0, 1 - dt * 4.5);
        _pool[o + 3] *= damp;
        _pool[o + 5] *= damp;
      }

      // Riesgo al pisar un escombro asentado en pista a > 18 m/s
      if (playerVeh && !playerVeh.retired && _pool[o + 7] < 72.0) {
        const dx = _pool[o] - playerVeh.x;
        const dz = _pool[o + 2] - playerVeh.z;
        if (dx * dx + dz * dz < 1.15 * 1.15) {
          const spd = Math.hypot(playerVeh.vx || 0, playerVeh.vy || 0);
          if (spd > 18.0) {
            // Proyecta el escombro lejos tras pisarlo
            _pool[o + 3] = (_rnd() - 0.5) * 14;
            _pool[o + 4] = 3.2;
            _pool[o + 5] = (_rnd() - 0.5) * 14;
            _pool[o + 7] = Math.min(_pool[o + 7], 1.5);
            if (typeof DamageSystem !== "undefined" && playerVeh.damage) {
              if (_rnd() < 0.38) {
                DamageSystem.triggerPuncture(playerVeh.damage, Math.floor(_rnd() * 4), 1, false);
              } else {
                playerVeh.damage.bodywork = Math.min(1, (playerVeh.damage.bodywork || 0) + 0.06);
              }
            }
          }
        }
      }

      // Render ligero del escombro usando el pool de partículas FX (cero draw calls extra)
      if (hasFx && _rnd() < 0.35) {
        const q = FX.pNext * 12;
        FX.pNext = (FX.pNext + 1) % PT_N;
        const p = FX.p;
        p[q] = _pool[o];
        p[q + 1] = _pool[o + 1];
        p[q + 2] = _pool[o + 2];
        p[q + 3] = _pool[o + 3] * 0.1;
        p[q + 4] = _pool[o + 4] * 0.1;
        p[q + 5] = _pool[o + 5] * 0.1;
        p[q + 6] = 0;
        p[q + 7] = 0.09;
        p[q + 8] = 0.16;
        p[q + 9] = _pool[o + 6];
        p[q + 10] = 6; // Fragmento oscuro de carbono/chapa
        p[q + 11] = _pool[o + 8];
      }
    }
    return alive;
  }

  /**
   * Emite vapor blanco de radiador, humo azulado de motor/aceite y chispas de llanta pinchada/suspensión.
   * @param {object} V - Vehículo del jugador.
   * @returns {void}
   */
  function emitDamageVfx(V) {
    if (!V || !V.damage || typeof FX === "undefined" || !FX || !FX.p || typeof PT_N === "undefined") return;
    const dmg = V.damage;
    const p = FX.p;
    const c = Math.cos(V.yaw || 0);
    const s = Math.sin(V.yaw || 0);
    const wvx = (V.vx || 0) * c - (V.vy || 0) * s;
    const wvz = (V.vx || 0) * s + (V.vy || 0) * c;
    const spd = Math.hypot(V.vx || 0, V.vy || 0);

    // 1. Vapor blanco denso de radiador perforado/caliente
    if ((dmg.cooling || 0) > 0.22 && (V.waterTemp || 80) > 98 && _rnd() < Math.min(0.85, dmg.cooling * 1.1)) {
      const q = FX.pNext * 12;
      FX.pNext = (FX.pNext + 1) % PT_N;
      p[q] = V.x + c * 1.45 + (_rnd() - 0.5) * 0.45;
      p[q + 1] = V.y + 0.68;
      p[q + 2] = V.z + s * 1.45 + (_rnd() - 0.5) * 0.45;
      p[q + 3] = wvx * 0.28 + (_rnd() - 0.5) * 1.1;
      p[q + 4] = 1.6 + _rnd() * 1.4;
      p[q + 5] = wvz * 0.28 + (_rnd() - 0.5) * 1.1;
      p[q + 6] = 0;
      p[q + 7] = 0.65 + _rnd() * 0.45;
      p[q + 8] = 0.28 + dmg.cooling * 0.35;
      p[q + 9] = _rnd() * 6.283;
      p[q + 10] = 7; // Vapor blanco radiador
      p[q + 11] = _rnd();
    }

    // 2. Humo azulado-gris de motor/aceite dañado
    if ((dmg.engine || 0) > 0.35 && _rnd() < Math.min(0.8, (dmg.engine - 0.25) * 1.1)) {
      const q = FX.pNext * 12;
      FX.pNext = (FX.pNext + 1) % PT_N;
      p[q] = V.x - c * 1.65 + (_rnd() - 0.5) * 0.35;
      p[q + 1] = V.y + 0.42;
      p[q + 2] = V.z - s * 1.65 + (_rnd() - 0.5) * 0.35;
      p[q + 3] = wvx * 0.25 - c * 2.5 + (_rnd() - 0.5) * 1.0;
      p[q + 4] = 0.9 + _rnd() * 1.1;
      p[q + 5] = wvz * 0.25 - s * 2.5 + (_rnd() - 0.5) * 1.0;
      p[q + 6] = 0;
      p[q + 7] = 0.85 + _rnd() * 0.55;
      p[q + 8] = 0.30 + dmg.engine * 0.38;
      p[q + 9] = _rnd() * 6.283;
      p[q + 10] = 8; // Humo azulado de aceite/motor
      p[q + 11] = _rnd();
    }

    // 3. Chispas de llanta rozando asfalto (reventón) o suspensión muy hundida
    const hasBlowout = Array.isArray(dmg.puncture);
    for (let wi = 0; wi < 4; wi++) {
      const isBlow = hasBlowout && dmg.puncture[wi] >= 2 && spd > 9.0;
      const isBent = ((wi === 0 || wi === 2 ? dmg.suspL : dmg.suspR) || 0) > 0.52 && spd > 24.0;
      if ((isBlow || isBent) && _rnd() < (isBlow ? 0.65 : 0.35)) {
        const q = FX.pNext * 12;
        FX.pNext = (FX.pNext + 1) % PT_N;
        const wx = V.wx ? V.wx[wi] : V.x;
        const wy = V.wy ? V.wy[wi] + 0.05 : V.y + 0.06;
        const wz = V.wz ? V.wz[wi] : V.z;
        p[q] = wx;
        p[q + 1] = wy;
        p[q + 2] = wz;
        p[q + 3] = wvx * 0.35 - c * (4.0 + _rnd() * 4.5) + (_rnd() - 0.5) * 2.0;
        p[q + 4] = 0.7 + _rnd() * 1.8;
        p[q + 5] = wvz * 0.35 - s * (4.0 + _rnd() * 4.5) + (_rnd() - 0.5) * 2.0;
        p[q + 6] = 0;
        p[q + 7] = 0.16 + _rnd() * 0.18;
        p[q + 8] = 0.045 + _rnd() * 0.035;
        p[q + 9] = _rnd() * 6.283;
        p[q + 10] = 3; // Chispa incandescente
        p[q + 11] = _rnd();
      }
    }
  }

  /** @returns {number} Número de escombros actualmente activos en pista. */
  function getActiveCount() {
    let n = 0;
    for (let i = 0; i < MAX_DEBRIS; i++) if (_pool[i * 10 + 9] > 0.5) n++;
    return n;
  }

  return { reset, spawnFromImpact, step, emitDamageVfx, getActiveCount };
})();

if (typeof globalThis !== "undefined") globalThis.DebrisSystem = DebrisSystem;
if (typeof module !== "undefined" && module.exports) module.exports = DebrisSystem;
