"use strict";
// Generación procedural de terreno natural y props de circuito desde especificación
const TrackPropsBuilder = {
  buildVegasUrbanProps(ctx) {
    if (
      typeof PropFactory !== "undefined" &&
      typeof PropFactory.createVegasUrbanProps === "function"
    ) {
      return PropFactory.createVegasUrbanProps(
        ctx,
        (ctx && ctx.TRK && ctx.TRK.spec && ctx.TRK.spec.props) || {},
      );
    }
    if (typeof buildVegasUrbanProps === "function") {
      return buildVegasUrbanProps(ctx);
    }
    if (
      typeof window !== "undefined" &&
      typeof window.buildVegasUrbanProps === "function"
    ) {
      return window.buildVegasUrbanProps(ctx);
    }
    if (
      typeof globalThis !== "undefined" &&
      typeof globalThis.buildVegasUrbanProps === "function"
    ) {
      return globalThis.buildVegasUrbanProps(ctx);
    }
    globalThis.Logger?.warn(
      "[TrackFactory] buildVegasUrbanProps no disponible en el contexto actual",
    );
    return null;
  },

  /**
   * Validación formal de una especificación de circuito.
   */
  createNaturalH(terrainSpec) {
    if (!terrainSpec || typeof terrainSpec !== "object") {
      return function naturalH() {
        return 0.0;
      };
    }

    if (terrainSpec.type === "ardennes" || terrainSpec.type === "waves") {
      const w1 = terrainSpec.wave1 || {
        freqX: 0.002,
        ampX: 25,
        freqZ: 0.002,
        ampZ: 30,
      };
      const w2 = terrainSpec.wave2 || { freqX: 0.008, freqZ: 0.006, amp: 6 };
      return function naturalH(x, z) {
        const a =
          Math.sin(x * w1.freqX) * w1.ampX + Math.cos(z * w1.freqZ) * w1.ampZ;
        const b = Math.sin(x * w2.freqX + z * w2.freqZ) * w2.amp;
        return a + b;
      };
    }

    if (terrainSpec.type === "eifel") {
      const castle = terrainSpec.castle || {
        x: 1050,
        z: -2150,
        radius: 1600,
        height: 115,
      };
      const flatBox = terrainSpec.flatBox || [-190, 270, -85, 95];
      const cp = terrainSpec.controlPoints || [];
      return function naturalH(x, z) {
        const distCastle = Math.hypot(x - castle.x, z - castle.z);
        const cVal =
          Math.max(0, 1.0 - distCastle / castle.radius) * castle.height;

        if (
          x >= flatBox[0] &&
          x <= flatBox[1] &&
          z >= flatBox[2] &&
          z <= flatBox[3]
        ) {
          return 0.0;
        }

        let num = 0,
          den = 0;
        for (let i = 0; i < cp.length; i++) {
          const p = cp[i],
            dx = x - p[0],
            dz = z - p[1];
          const w = 1.0 / (dx * dx + dz * dz + 1600.0);
          num += p[2] * w;
          den += w;
        }
        let finalY = den > 0 ? num / den : 0;

        const dMetaX = Math.max(0, Math.max(flatBox[0] - x, x - flatBox[1]));
        const dMetaZ = Math.max(0, Math.max(flatBox[2] - z, z - flatBox[3]));
        const dMeta = Math.hypot(dMetaX, dMetaZ);
        if (dMeta < 60.0) {
          const t = dMeta / 60.0;
          finalY *= t * t;
        }

        const micro =
          Math.sin(x * 0.005 + 1.1) * 2.2 + Math.cos(z * 0.004 - 0.7) * 1.8;
        const microWeight = dMeta < 40 ? 0 : Math.min(1, (dMeta - 40) / 40);

        return finalY + cVal + micro * microWeight;
      };
    }

    return function naturalH() {
      return 0.0;
    };
  },

  /**
   * Construye escenografía a partir de la especificación declarativa JSON de props.
   */
  buildPropsFromSpec(ctx, propsSpec) {
    if (!ctx || !propsSpec) return;

    if (propsSpec.type === "vegas" || propsSpec.perimeterJerseyWall) {
      if (
        typeof PropFactory !== "undefined" &&
        typeof PropFactory.createVegasUrbanProps === "function"
      ) {
        PropFactory.createVegasUrbanProps(ctx, propsSpec);
      } else if (typeof buildVegasUrbanProps === "function") {
        buildVegasUrbanProps(ctx);
      } else if (
        typeof TrackFactory !== "undefined" &&
        typeof TrackFactory.buildVegasUrbanProps === "function"
      ) {
        TrackFactory.buildVegasUrbanProps(ctx);
      }
      return;
    }

    if (typeof PropFactory === "undefined") return;

    if (Array.isArray(propsSpec.grandstands)) {
      for (const gs of propsSpec.grandstands) {
        if (gs.type === "mercedes_arena") {
          PropFactory.createMercedesArenaGrandstand(ctx, gs);
        } else {
          PropFactory.createGrandstand(ctx, gs);
        }
      }
    }

    if (propsSpec.pitBuilding) {
      PropFactory.createPitBuilding(ctx, propsSpec.pitBuilding);
    }

    if (propsSpec.castle) {
      PropFactory.createMedievalCastle(ctx, propsSpec.castle);
    }

    if (Array.isArray(propsSpec.sausageKerbs)) {
      PropFactory.createSausageKerbs(ctx, { kerbs: propsSpec.sausageKerbs });
    }

    if (
      Array.isArray(propsSpec.paddockTrucks) &&
      ctx.mb &&
      typeof ctx.P === "function"
    ) {
      const padI0 = ctx.mb.ni;
      for (const trk of propsSpec.paddockTrucks) {
        const p = ctx.P(trk.s, trk.d);
        let tx = p[3],
          tz = p[4];
        if (trk.yaw) {
          const c = Math.cos(trk.yaw),
            sn = Math.sin(trk.yaw);
          const a = tx * c - tz * sn,
            b = tx * sn + tz * c;
          tx = a;
          tz = b;
        }
        if (typeof m4basis === "function" && typeof m4 === "function") {
          const m = m4basis(
            m4(),
            tx,
            0,
            tz,
            0,
            1,
            0,
            -tz,
            0,
            tx,
            p[0],
            p[1],
            p[2],
          );
          ctx.mb.push(m);
          PropFactory.createPaddockTruck({ mb: ctx.mb }, { color: trk.color });
          ctx.mb.pop();
        }
      }
      if (ctx.S1) ctx.S1.add(ctx.mb, padI0, 7, 1400);
    }

    if (Array.isArray(propsSpec.brakeDistanceSigns)) {
      PropFactory.createBrakeDistanceSigns(ctx, {
        zones: propsSpec.brakeDistanceSigns,
      });
    }

    if (Array.isArray(propsSpec.armcoGuardrails)) {
      PropFactory.createArmcoGuardrail(ctx, {
        zones: propsSpec.armcoGuardrails,
      });
    }
  },

  /**
   * Crea e hidrata un objeto de circuito a partir de una especificación JSON.
   */
};
if (typeof TrackFactory !== "undefined") Object.assign(TrackFactory, TrackPropsBuilder);
