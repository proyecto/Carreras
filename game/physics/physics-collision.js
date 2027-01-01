"use strict";
// Colisiones con barreras, edificios y vehículos en pista
const _COL_CFG =
  typeof ConfigLoader !== "undefined"
    ? ConfigLoader.get(
        "__CFG_GAME_PHYSICS_COLLISION",
        "../config/game/physics-collision.json",
      )
    : (typeof window !== "undefined" &&
        /** @type {any} */ (window).__CFG_GAME_PHYSICS_COLLISION) ||
      (typeof require === "function"
        ? (() => {
            try {
              return require("../../config/game/physics-collision.json");
            } catch {
              return {};
            }
          })()
        : {});
function _colV(path, fb) {
  return typeof ConfigLoader !== "undefined"
    ? ConfigLoader.val(_COL_CFG, path, fb)
    : fb;
}

// Daños mecánicos/aerodinámicos por impactos fuertes (aplicados por igual a jugador y bots)
function _applyImpactDamage(V, impactSpeed, cornerIdx) {
  if (!V || !V.damage) return;
  const minSpd = _colV("collision.damage.minImpactSpeedMs", 6.5);
  if (!(impactSpeed > minSpd)) return;
  const sevDiv = _colV("collision.damage.severityDivisorMs", 36.0);
  const maxHit = _colV("collision.damage.maxSingleHit", 0.45);
  const engMin = _colV("collision.damage.engineImpactMinMs", 15.0);
  const isBot = typeof VEH !== "undefined" && V !== VEH;
  const sev = Math.min(maxHit, (impactSpeed - minSpd) / Math.max(1, sevDiv)) * (isBot ? 0.65 : 1.0);
  if (cornerIdx < 2) {
    V.damage.front = Math.min(1, (V.damage.front || 0) + sev * _colV("collision.damage.frontMult", 1.15));
    if (impactSpeed > engMin) {
      V.damage.engine = Math.min(1, (V.damage.engine || 0) + sev * _colV("collision.damage.engineMult", 0.45));
    }
  } else {
    V.damage.rear = Math.min(1, (V.damage.rear || 0) + sev * _colV("collision.damage.rearMult", 1.0));
  }
  const suspMult = _colV("collision.damage.suspMult", 0.85);
  if (cornerIdx === 0 || cornerIdx === 2) {
    V.damage.suspL = Math.min(1, (V.damage.suspL || 0) + sev * suspMult);
  } else {
    V.damage.suspR = Math.min(1, (V.damage.suspR || 0) + sev * suspMult);
  }
  V.damage.brakes = Math.min(1, (V.damage.brakes || 0) + sev * 0.35);
  // Daño localizado por zona [0:FL, 1:FR, 2:L, 3:R, 4:RL, 5:RR]
  if (!V.damage.zones || V.damage.zones.length !== 6) V.damage.zones = [0, 0, 0, 0, 0, 0];
  const zMap = [0, 1, 4, 5];
  const zCorner = zMap[cornerIdx & 3];
  const zSide = cornerIdx === 0 || cornerIdx === 2 ? 2 : 3;
  V.damage.zones[zCorner] = Math.min(1, V.damage.zones[zCorner] + sev * 1.15);
  V.damage.zones[zSide] = Math.min(1, V.damage.zones[zSide] + sev * 0.45);

  // Punto de no retorno (siniestro total / DNF): motor destruido o daño estructural extremo
  const avgZone =
    (V.damage.zones[0] + V.damage.zones[1] + V.damage.zones[2] + V.damage.zones[3] + V.damage.zones[4] + V.damage.zones[5]) / 6;
  if ((V.damage.engine || 0) >= 0.92 || avgZone >= 0.82) {
    V.retired = true;
  }
}

function vehicleCollide(veh = VEH) {
  const V = veh,
    P = V.vp || VP,
    c = Math.cos(V.yaw),
    s = Math.sin(V.yaw);
  const barFbM = _colV("collision.barrier.fallbackMarginM", 1.25);
  const barCornerInset = _colV("collision.barrier.cornerInsetM", 0.25);
  const barBounce = _colV("collision.barrier.bounceFactor", 1.35);
  const barFric = _colV("collision.barrier.tangentFriction", 0.15);
  const barYawImp = _colV("collision.barrier.yawImpactFactor", 0.08);
  const barYawDamp = _colV("collision.barrier.yawDamping", 0.65);
  const pitHalfT = _colV("collision.pitWall.halfThicknessM", 0.35);
  const pitBounce = _colV("collision.pitWall.bounceFactor", 1.25);
  const pitYawDamp = _colV("collision.pitWall.yawDamping", 0.7);
  const hasPit =
    typeof PitSystem !== "undefined" &&
    TRK &&
    TRK.pit &&
    typeof TRK.pit.entryS === "number";
  // Determinar de qué lado del pitwall está el centro del coche antes de evaluar las 4 esquinas
  let centerPitSide = 0; // -1 = lado pista, +1 = lado boxes
  if (hasPit) {
    _gq[0] = V.x;
    _gq[1] = V.z;
    trackLocateQ(V.hint, _gq);
    const cpq = PitSystem.query(_gq[2], _gq[3], TRK);
    if (cpq.inWallZone) {
      centerPitSide = _gq[3] * cpq.side >= cpq.wallD ? 1 : -1;
    }
  }

  for (let k = 0; k < 4; k++) {
    const lx = k < 2 ? P.front : -P.rear,
      lz = k & 1 ? P.halfW : -P.halfW;
    const cx = V.x + c * lx - s * lz,
      cz = V.z + s * lx + c * lz;
    _gq[0] = cx;
    _gq[1] = cz;
    trackLocateQ(V.hint, _gq);
    const cs = _gq[2],
      d = _gq[3],
      i0 = _gq[4] | 0,
      f = _gq[5],
      i1 = (i0 + 1) % TRK.N;
    const bar = d < 0 ? TRK.barL : TRK.barR;
    const bStyle = d < 0 ? TRK.barrierStyleL : TRK.barrierStyleR;
    let b0 = bar ? bar[i0] : TRK.hw + barFbM,
      b1 = bar ? bar[i1] : TRK.hw + barFbM;
    if (isNaN(b0) || b0 < 1.0) b0 = TRK.hw + barFbM;
    if (isNaN(b1) || b1 < 1.0) b1 = TRK.hw + barFbM;
    let lim = b0 + (b1 - b0) * f - barCornerInset;
    if (bStyle && (bStyle[i0] === "none" || bStyle[i1] === "none")) {
      lim = Math.max(lim, 85.0);
    }
    const pq = hasPit ? PitSystem.query(cs, d, TRK) : null;
    if (pq && pq.inCorridor && d * pq.side > 0) {
      lim = Math.max(lim, pq.outerLimit - barCornerInset);
    }
    if (typeof isInsidePitCorridor === "function" && isInsidePitCorridor(cx, cz)) lim = Math.max(lim, 85.0);
    const pen = (d < 0 ? -d : d) - lim;
    if (pen > 0) {
      // normal de la barrera (apunta hacia la pista) = -signo(d) * normal lateral de la pista
      const tx = TRK.tx[i0] + (TRK.tx[i1] - TRK.tx[i0]) * f,
        tz = TRK.tz[i0] + (TRK.tz[i1] - TRK.tz[i0]) * f,
        sg = d < 0 ? 1 : -1,
        nx = -tz * sg,
        nz = tx * sg;
      V.x += nx * pen;
      V.z += nz * pen;
      // velocidad en coordenadas del mundo
      let wvx = V.vx * c - V.vy * s,
        wvz = V.vx * s + V.vy * c;
      const vn = wvx * nx + wvz * nz;
      if (vn < 0) {
        wvx -= nx * vn * barBounce;
        wvz -= nz * vn * barBounce;
        const tgx = -nz,
          tgz = nx,
          vt = wvx * tgx + wvz * tgz;
        wvx -= tgx * vt * barFric;
        wvz -= tgz * vt * barFric;
        V.vx = wvx * c + wvz * s;
        V.vy = -wvx * s + wvz * c;
        // par de guiñada por impacto en la esquina
        const rx = c * lx - s * lz,
          rz = s * lx + c * lz;
        V.r += (rx * nz - rz * nx) * -vn * barYawImp;
        V.r *= barYawDamp;
        V.hits++;
        _applyImpactDamage(V, -vn, k);
        if (typeof Patterns !== "undefined" && Patterns.EventBusSingleton) {
          Patterns.EventBusSingleton.emit("collision:wall", {
            vn: -vn,
            surface: "barrier",
            involvesPlayer: V === VEH,
            x: V.x,
            z: V.z,
          });
        }
      }
    }

    // Muro divisor sólido entre pista y carril de boxes (abierto en bocas de entrada y salida)
    if (pq && pq.inWallZone && centerPitSide !== 0) {
      const sd = d * pq.side;
      let wPen = 0,
        wSg = 0;
      if (centerPitSide < 0 && sd > pq.wallD - pitHalfT) {
        wPen = sd - (pq.wallD - pitHalfT);
        wSg = -pq.side;
      } else if (centerPitSide > 0 && sd < pq.wallD + pitHalfT) {
        wPen = pq.wallD + pitHalfT - sd;
        wSg = pq.side;
      }
      if (wPen > 0) {
        const tx = TRK.tx[i0] + (TRK.tx[i1] - TRK.tx[i0]) * f,
          tz = TRK.tz[i0] + (TRK.tz[i1] - TRK.tz[i0]) * f,
          nx = -tz * wSg,
          nz = tx * wSg;
        V.x += nx * wPen;
        V.z += nz * wPen;
        let wvx = V.vx * c - V.vy * s,
          wvz = V.vx * s + V.vy * c;
        const vn = wvx * nx + wvz * nz;
        if (vn < 0) {
          wvx -= nx * vn * pitBounce;
          wvz -= nz * vn * pitBounce;
          V.vx = wvx * c + wvz * s;
          V.vy = -wvx * s + wvz * c;
          V.r *= pitYawDamp;
          V.hits++;
          if (typeof Patterns !== "undefined" && Patterns.EventBusSingleton) {
            Patterns.EventBusSingleton.emit("collision:wall", {
              vn: -vn,
              surface: "pitwall",
              involvesPlayer: V === VEH,
              x: V.x,
              z: V.z,
            });
          }
        }
      }
    }
  }

  // Garantía de solidez infranqueable: verificación del centro de masa contra el vallado perimetral
  _gq[0] = V.x;
  _gq[1] = V.z;
  trackLocateQ(V.hint, _gq);
  const ccs = _gq[2],
    cd = _gq[3],
    ci0 = _gq[4] | 0,
    cf = _gq[5],
    ci1 = (ci0 + 1) % TRK.N;
  const cbar = cd < 0 ? TRK.barL : TRK.barR;
  const cbStyle = cd < 0 ? TRK.barrierStyleL : TRK.barrierStyleR;
  let cb0 = cbar ? cbar[ci0] : TRK.hw + 1.25,
    cb1 = cbar ? cbar[ci1] : TRK.hw + 1.25;
  if (isNaN(cb0) || cb0 < 1.0) cb0 = TRK.hw + 1.25;
  if (isNaN(cb1) || cb1 < 1.0) cb1 = TRK.hw + 1.25;
  let cLim = cb0 + (cb1 - cb0) * cf;
  if (cbStyle && (cbStyle[ci0] === "none" || cbStyle[ci1] === "none")) {
    cLim = Math.max(cLim, 85.0);
  }
  if (hasPit) {
    const cpq2 = PitSystem.query(ccs, cd, TRK);
    if (cpq2.inCorridor && cd * cpq2.side > 0) {
      cLim = Math.max(cLim, cpq2.outerLimit);
    }
  }
  if (typeof isInsidePitCorridor === "function" && isInsidePitCorridor(V.x, V.z)) cLim = Math.max(cLim, 85.0);
  const maxCenterD = Math.max(1.0, cLim - P.halfW - 0.05);
  const cpen = (cd < 0 ? -cd : cd) - maxCenterD;
  if (cpen > 0) {
    const ctx = TRK.tx[ci0] + (TRK.tx[ci1] - TRK.tx[ci0]) * cf,
      ctz = TRK.tz[ci0] + (TRK.tz[ci1] - TRK.tz[ci0]) * cf;
    const csg = cd < 0 ? 1 : -1,
      cnx = -ctz * csg,
      cnz = ctx * csg;
    V.x += cnx * cpen;
    V.z += cnz * cpen;
    let wvx = V.vx * c - V.vy * s,
      wvz = V.vx * s + V.vy * c;
    const cvn = wvx * cnx + wvz * cnz;
    if (cvn < 0) {
      wvx -= cnx * cvn * 1.35;
      wvz -= cnz * cvn * 1.35;
      const ctgx = -cnz,
        ctgz = cnx,
        cvt = wvx * ctgx + wvz * ctgz;
      wvx -= ctgx * cvt * 0.2;
      wvz -= ctgz * cvt * 0.2;
      V.vx = wvx * c + wvz * s;
      V.vy = -wvx * s + wvz * c;
    }
    V.hits++;
  }

  // Colisión sólida contra guardarraíles de escapatorias (escapeWallSegs) y muros de boxes (pitWallSegs)
  const radW = P.halfW + 0.3;
  for (let pass = 0; pass < 2; pass++) {
    const wSegs = pass === 0 ? (cbStyle && (cbStyle[ci0] === "none" || cbStyle[ci1] === "none") ? TRK.escapeWallSegs : null) : TRK.pitWallSegs;
    if (!wSegs) continue;
    const stride = pass === 0 ? 6 : 7;
    for (let j = 0; j < wSegs.length; j += stride) {
      const ax = wSegs[j], az = wSegs[j + 1], bx = wSegs[j + 2], bz = wSegs[j + 3];
      if ((Math.abs(V.x - ax) > 16 && Math.abs(V.x - bx) > 16) || (Math.abs(V.z - az) > 16 && Math.abs(V.z - bz) > 16)) continue;
      const sdx = bx - ax, sdz = bz - az, t = ((V.x - ax) * sdx + (V.z - az) * sdz) / (sdx * sdx + sdz * sdz || 1e-6);
      if (t < -0.15 || t > 1.15) continue;
      const tc = t < 0 ? 0 : t > 1 ? 1 : t, dx = V.x - (ax + sdx * tc), dz = V.z - (az + sdz * tc);
      if (dx * dx + dz * dz >= 16.0) continue;
      let inNx = wSegs[j + 4], inNz = wSegs[j + 5], signed = dx * inNx + dz * inNz;
      if (stride === 7 && wSegs[j + 6] === 2) {
        if (signed < 0) { inNx = -inNx; inNz = -inNz; signed = -signed; }
        if (signed >= radW) continue;
      } else if (signed >= radW || signed <= -4.5) continue;
      const penE = radW - signed;
      V.x += inNx * penE; V.z += inNz * penE;
      let wvx = V.vx * c - V.vy * s, wvz = V.vx * s + V.vy * c;
      const vn = wvx * inNx + wvz * inNz;
      if (vn < 0) { wvx -= inNx * vn * 1.25; wvz -= inNz * vn * 1.25; V.vx = wvx * c + wvz * s; V.vy = -wvx * s + wvz * c; V.hits++; }
    }
  }

  // Colisión física sólida contra edificios y rascacielos (TRK.buildingColliders):
  if (TRK.buildingColliders && TRK.buildingColliders.length > 0) {
    const blds = TRK.buildingColliders;
    const vx0 = V.x - 3.2,
      vx1 = V.x + 3.2,
      vz0 = V.z - 3.2,
      vz1 = V.z + 3.2;
    for (let b = 0; b < blds.length; b++) {
      const bc = blds[b];
      if (vx1 < bc.minX || vx0 > bc.maxX || vz1 < bc.minZ || vz0 > bc.maxZ)
        continue;
      for (let k = 0; k < 4; k++) {
        const lx = k < 2 ? P.front : -P.rear,
          lz = k & 1 ? P.halfW : -P.halfW;
        const cx = V.x + c * lx - s * lz,
          cz = V.z + s * lx + c * lz;
        if (cx < bc.minX || cx > bc.maxX || cz < bc.minZ || cz > bc.maxZ)
          continue;
        const dx = cx - bc.cx,
          dz = cz - bc.cz;
        const localU = dx * bc.tx + dz * bc.tz;
        const localV = dx * bc.nx + dz * bc.nz;
        const penU = bc.hw - Math.abs(localU);
        const penV = bc.hd - Math.abs(localV);
        if (penU > 0 && penV > 0) {
          const pushU = penU < penV;
          const pen = pushU ? penU : penV;
          const sgn = pushU ? Math.sign(localU || 1) : Math.sign(localV || 1);
          const nxHit = pushU ? bc.tx * sgn : bc.nx * sgn;
          const nzHit = pushU ? bc.tz * sgn : bc.nz * sgn;
          V.x += nxHit * (pen + 0.02);
          V.z += nzHit * (pen + 0.02);
          let wvx = V.vx * c - V.vy * s,
            wvz = V.vx * s + V.vy * c;
          const vn = wvx * nxHit + wvz * nzHit;
          if (vn < 0) {
            wvx -= nxHit * vn * 1.35;
            wvz -= nzHit * vn * 1.35;
            const tgx = -nzHit,
              tgz = nxHit,
              vt = wvx * tgx + wvz * tgz;
            wvx -= tgx * vt * 0.2;
            wvz -= tgz * vt * 0.2;
            V.vx = wvx * c + wvz * s;
            V.vy = -wvx * s + wvz * c;
            V.r *= 0.5;
            V.hits++;
            if (typeof Patterns !== "undefined" && Patterns.EventBusSingleton) {
              Patterns.EventBusSingleton.emit("collision:wall", {
                vn: -vn,
                surface: "building",
                involvesPlayer: V === VEH,
                x: V.x,
                z: V.z,
              });
            }
          }
          break;
        }
      }
    }
  }
}

// Colisión física precisa entre dos vehículos en pista (modelo elasto-plástico de doble círculo axial)
function vehicleCarCollide(v1, v2) {
  if (!v1 || !v2) return;
  const dx = v2.x - v1.x,
    dz = v2.z - v1.z;
  const distSq = dx * dx + dz * dz;
  if (distSq > _colV("collision.carToCar.broadphaseDistSq", 32.0)) return;

  const c1 = Math.cos(v1.yaw),
    s1 = Math.sin(v1.yaw);
  const c2 = Math.cos(v2.yaw),
    s2 = Math.sin(v2.yaw);
  const P1 = v1.vp || VP,
    P2 = v2.vp || VP;
  const invM1 = 1 / Math.max(1, P1.m || VP.m),
    invM2 = 1 / Math.max(1, P2.m || VP.m),
    invMSum = invM1 + invM2;
  const rCol = _colV("collision.carToCar.circleRadiusM", 0.96);
  const dCol = rCol * 2;
  const axOff = _colV("collision.carToCar.axleOffsetM", 1.05);
  const rest = _colV("collision.carToCar.restitution", 0.22);
  const yawTF = _colV("collision.carToCar.yawTorqueFactor", 0.001);

  for (let i = 0; i < 2; i++) {
    const o1 = i === 0 ? axOff : -axOff;
    const x1 = v1.x + c1 * o1,
      z1 = v1.z + s1 * o1;
    for (let j = 0; j < 2; j++) {
      const o2 = j === 0 ? axOff : -axOff;
      const x2 = v2.x + c2 * o2,
        z2 = v2.z + s2 * o2;
      const cx = x2 - x1,
        cz = z2 - z1;
      const cDistSq = cx * cx + cz * cz;
      if (cDistSq < dCol * dCol) {
        const dist = Math.sqrt(cDistSq);
        const nx = cDistSq > 1e-4 ? cx / dist : c1,
          nz = cDistSq > 1e-4 ? cz / dist : s1;
        const pen = dCol - dist;

        v1.x -= nx * pen * (invM1 / invMSum);
        v1.z -= nz * pen * (invM1 / invMSum);
        v2.x += nx * pen * (invM2 / invMSum);
        v2.z += nz * pen * (invM2 / invMSum);

        // Velocidades del centro de masa y del punto de impacto excéntrico
        const cmVx1 = v1.vx * c1 - v1.vy * s1;
        const cmVz1 = v1.vx * s1 + v1.vy * c1;
        const cmVx2 = v2.vx * c2 - v2.vy * s2;
        const cmVz2 = v2.vx * s2 + v2.vy * c2;
        const wvx1 = cmVx1 - v1.r * (s1 * o1);
        const wvz1 = cmVz1 + v1.r * (c1 * o1);
        const wvx2 = cmVx2 - v2.r * (s2 * o2);
        const wvz2 = cmVz2 + v2.r * (c2 * o2);

        // Velocidad relativa normal
        const relVn = (wvx2 - wvx1) * nx + (wvz2 - wvz1) * nz;
        if (relVn < 0) {
          // Denominador con inercia rotacional (r x n)^2 / Izz
          const rn1 = c1 * o1 * nz - s1 * o1 * nx;
          const rn2 = c2 * o2 * nz - s2 * o2 * nx;
          const invI1 = 1 / ((v1.vp && v1.vp.Izz) || 1900);
          const invI2 = 1 / ((v2.vp && v2.vp.Izz) || 1900);
          const denom = invMSum + rn1 * rn1 * invI1 + rn2 * rn2 * invI2;
          const impulse = (-(1 + rest) * relVn) / Math.max(1e-6, denom);
          const deltaV1 = impulse * invM1,
            deltaV2 = impulse * invM2;

          const impX1 = nx * deltaV1,
            impZ1 = nz * deltaV1,
            impX2 = nx * deltaV2,
            impZ2 = nz * deltaV2;
          // Impulso lineal aplicado exclusivamente al centro de masa (sin convertir giro en traslación fantasma)
          const v1x = cmVx1 - impX1,
            v1z = cmVz1 - impZ1;
          const v2x = cmVx2 + impX2,
            v2z = cmVz2 + impZ2;

          v1.vx = v1x * c1 + v1z * s1;
          v1.vy = -v1x * s1 + v1z * c1;
          v2.vx = v2x * c2 + v2z * s2;
          v2.vy = -v2x * s2 + v2z * c2;

          // Par de guiñada acotado por el punto excéntrico de colisión
          const torq1 = rn1 * deltaV1;
          const torq2 = rn2 * deltaV2;
          v1.r = Math.max(-6, Math.min(6, v1.r - torq1 * yawTF));
          v2.r = Math.max(-6, Math.min(6, v2.r + torq2 * yawTF));

          v1.hits++;
          v2.hits++;
          const hitSpeed = -relVn;
          _applyImpactDamage(v1, hitSpeed, i === 0 ? 0 : 2);
          _applyImpactDamage(v2, hitSpeed, j === 0 ? 0 : 2);
          // Regla FIA: Colisión por alcance (golpear por detrás a otro coche)
          if (hitSpeed > 5.0 && typeof TRK !== "undefined" && TRK && TRK.L > 0) {
            const L = TRK.L;
            let ds12 = (v2.s || 0) - (v1.s || 0);
            if (ds12 > L * 0.5) ds12 -= L;
            if (ds12 < -L * 0.5) ds12 += L;
            const culprit = ds12 > 1.8 && i === 0 && j === 1 ? v1 : ds12 < -1.8 && j === 0 && i === 1 ? v2 : null;
            if (culprit && (culprit.time || 0) - (culprit._lastRearHitT || -99) > 4.0) {
              culprit._lastRearHitT = culprit.time || 0;
              culprit.collisionWarnings = (culprit.collisionWarnings || 0) + 1;
              if (culprit.collisionWarnings >= 2 || hitSpeed > 12.0) {
                if (typeof PitSystem !== "undefined" && typeof PitSystem.issuePassThrough === "function") {
                  PitSystem.issuePassThrough(culprit, "Colisión por alcance (golpear por detrás)");
                }
                culprit.collisionWarnings = 0;
              } else if (typeof VEH !== "undefined" && culprit === VEH) {
                culprit.trackLimitToast = "AVISO FIA: COLISIÓN POR ALCANCE (1/2)";
                culprit.trackLimitToastTimer = 3.8;
              }
            }
          }
          if (typeof Patterns !== "undefined" && Patterns.EventBusSingleton) {
            Patterns.EventBusSingleton.emit("collision:vehicle", {
              impulse: (deltaV1 + deltaV2) * 0.5,
              relVn: -relVn,
              involvesPlayer: v1 === VEH || v2 === VEH,
              x: (v1.x + v2.x) * 0.5,
              z: (v1.z + v2.z) * 0.5,
            });
          }
        }
      }
    }
  }
}

if (typeof window !== "undefined") {
  window.VEH = VEH;
  window.VEH_RIVAL = VEH_RIVAL;
  window.VEH_RIVAL2 = VEH_RIVAL2;
  window.VEH_RIVAL3 = VEH_RIVAL3;
  window.VIN = VIN;
  window.VIN_RIVAL = VIN_RIVAL;
  window.VIN_RIVAL2 = VIN_RIVAL2;
  window.VIN_RIVAL3 = VIN_RIVAL3;
  window.createVehicleState = createVehicleState;
  window.vehicleCarCollide = vehicleCarCollide;
}
