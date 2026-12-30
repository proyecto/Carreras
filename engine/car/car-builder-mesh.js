"use strict";
// Builder GPU estándar de mallas GLB/procedurales y carga de atlas de vehículo
async function buildStandardCar(ctx) {
  let {
    CAR, target, id, name, shaderSrc, glbParts, glbUrl, atlasB64, textureUrl, onCustomBuild,
    bodyV, bodyC, bodyM, bodyI, glassV, glassC, glassI, wheelV, wheelC, wheelM, wheelI, steerV, steerC, steerM, steerI,
  } = ctx;
      if ((!bodyV || !bodyI) && (glbParts || glbUrl)) {
        try {
          const glbData =
            glbParts && glbParts.length > 1
              ? await CarFactory.loadGLBParts(glbParts)
              : await CarFactory.loadGLB(glbUrl || glbParts[0]);
          if (glbData) {
            bodyV = glbData.bodyV;
            bodyC = glbData.bodyC || null;
            bodyM = glbData.bodyM || null;
            bodyI = glbData.bodyI;
            glassV = glbData.glassV;
            glassC = glbData.glassC || null;
            glassI = glbData.glassI;
            wheelV = glbData.wheelV;
            wheelC = glbData.wheelC || null;
            wheelM = glbData.wheelM || null;
            wheelI = glbData.wheelI;
            steerV = glbData.steerV || null;
            steerC = glbData.steerC || null;
            steerM = glbData.steerM || null;
            steerI = glbData.steerI || null;
          }
        } catch (err) {
          globalThis.Logger?.warn(
            `[CarFactory] Advertencia al cargar GLB (${glbUrl || glbParts}):`,
            err,
          );
        }
      }

      const famName = `car_${id.replace(/[^a-zA-Z0-9_]/g, "_")}`;
      const actualShader =
        typeof WGSL !== "undefined" && shaderSrc && WGSL[shaderSrc]
          ? shaderSrc
          : "mat_car_default";
      const fam = (CAR.fam = mkFamily(famName, {
        src: actualShader,
        cull: "none",
      }));
      CAR.slotBody = objSlot();
      for (let i = 0; i < 4; i++) CAR.slotWheel[i] = objSlot();

      const set = (CAR.set = new MeshSet(fam));
      const glass = (CAR.glass = new GlassSet());

      const estBodyV =
        bodyV && bodyV.length
          ? Math.max(4096, Math.ceil(bodyV.length / 9))
          : 1 << 14;
      const estGlassV =
        glassV && glassV.length
          ? Math.max(1024, Math.ceil(glassV.length / 9))
          : 1 << 11;
      const estWheelV =
        wheelV && wheelV.length
          ? Math.max(2048, Math.ceil(wheelV.length / 9))
          : 1 << 13;
      const mb = new MeshBuilder(estBodyV);
      const gl = new MeshBuilder(estGlassV);
      const w = new MeshBuilder(estWheelV);

      // Subida de carrocería principal
      if (bodyV && bodyI) {
        const bV =
          typeof bodyV === "string" ? CarFactory.b64ToF32(bodyV) : bodyV;
        const bI =
          typeof bodyI === "string" ? CarFactory.b64ToU32(bodyI) : bodyI;
        const nbV = bV.length / 9;
        const hasBC = bodyC && bodyC.length >= nbV * 4;
        const hasBM = bodyM && bodyM.length >= nbV * 3;
        for (let i = 0; i < nbV; i++) {
          const i9 = i * 9;
          if (hasBM) {
            const i3 = i * 3;
            mb.mat(bV[i9 + 8], bodyM[i3], bodyM[i3 + 1], bodyM[i3 + 2]);
          } else {
            mb.mat(bV[i9 + 8]);
          }
          if (hasBC) {
            const i4 = i * 4;
            mb.color(bodyC[i4], bodyC[i4 + 1], bodyC[i4 + 2], bodyC[i4 + 3]);
          }
          mb.v(
            bV[i9],
            bV[i9 + 1],
            bV[i9 + 2],
            bV[i9 + 3],
            bV[i9 + 4],
            bV[i9 + 5],
            bV[i9 + 6],
            bV[i9 + 7],
          );
        }
        for (let i = 0; i < bI.length; i += 3)
          mb.tri(bI[i], bI[i + 1], bI[i + 2]);
      }

      // Subida de cristales (transparencias)
      if (glassV && glassI) {
        const gV =
          typeof glassV === "string" ? CarFactory.b64ToF32(glassV) : glassV;
        const gI =
          typeof glassI === "string" ? CarFactory.b64ToU32(glassI) : glassI;
        const ngV = gV.length / 9;
        const hasGC = glassC && glassC.length >= ngV * 4;
        for (let i = 0; i < ngV; i++) {
          const mat = gV[i * 9 + 8];
          gl.mat(mat === 18 ? 1 : 0); // 1 = lente de faro, 0 = cristal estándar
          if (hasGC) {
            const i4 = i * 4;
            gl.color(
              glassC[i4],
              glassC[i4 + 1],
              glassC[i4 + 2],
              glassC[i4 + 3],
            );
          }
          gl.v(
            gV[i * 9],
            gV[i * 9 + 1],
            gV[i * 9 + 2],
            gV[i * 9 + 3],
            gV[i * 9 + 4],
            gV[i * 9 + 5],
            gV[i * 9 + 6],
            gV[i * 9 + 7],
          );
        }
        for (let i = 0; i < gI.length; i += 3)
          gl.tri(gI[i], gI[i + 1], gI[i + 2]);
      }

      // Sombra de contacto bajo el coche (id = 2 en shaders/glass.js, 0 draw calls extra)
      {
        const b = gl.nv;
        gl.mat(2);
        gl.color(1, 1, 1, 1);
        gl.v(-2.42, 0.032, -1.24, 0, 1, 0, -1, -1);
        gl.v(2.52, 0.032, -1.24, 0, 1, 0, 1, -1);
        gl.v(2.52, 0.032, 1.24, 0, 1, 0, 1, 1);
        gl.v(-2.42, 0.032, 1.24, 0, 1, 0, -1, 1);
        gl.tri(b, b + 1, b + 2);
        gl.tri(b, b + 2, b + 3);
      }

      // Subida de rueda estándar (separando neumático, llanta [matId=2] y freno [matId=0/1])
      const wRim = new MeshBuilder(Math.max(512, Math.ceil(estWheelV * 0.4)));
      const wBrake = new MeshBuilder(Math.max(256, Math.ceil(estWheelV * 0.2)));
      if (wheelV && wheelI) {
        const wV =
          typeof wheelV === "string" ? CarFactory.b64ToF32(wheelV) : wheelV;
        const wI =
          typeof wheelI === "string" ? CarFactory.b64ToU32(wheelI) : wheelI;
        const nwV = wV.length / 9;
        const hasWC = wheelC && wheelC.length >= nwV * 4;
        const hasWM = wheelM && wheelM.length >= nwV * 3;
        const emitTri = (dst, i0, i1, i2) => {
          const base = dst.nv;
          const idxs = [i0, i1, i2];
          for (let k = 0; k < 3; k++) {
            const vi = idxs[k], i9 = vi * 9;
            if (hasWM) {
              const i3 = vi * 3;
              dst.mat(wV[i9 + 8], wheelM[i3], wheelM[i3 + 1], wheelM[i3 + 2]);
            } else {
              dst.mat(wV[i9 + 8]);
            }
            if (hasWC) {
              const i4 = vi * 4;
              dst.color(wheelC[i4], wheelC[i4 + 1], wheelC[i4 + 2], wheelC[i4 + 3]);
            }
            dst.v(wV[i9], wV[i9 + 1], wV[i9 + 2], wV[i9 + 3], wV[i9 + 4], wV[i9 + 5], wV[i9 + 6], wV[i9 + 7]);
          }
          dst.tri(base, base + 1, base + 2);
        };
        for (let i = 0; i + 2 < wI.length; i += 3) {
          const a = wI[i], b = wI[i + 1], c = wI[i + 2];
          const mid = Math.round(wV[a * 9 + 8]);
          if (mid === 2) emitTri(wRim, a, b, c);
          else if (mid === 0 || mid === 1) emitTri(wBrake, a, b, c);
          else emitTri(w, a, b, c);
        }
      }

      // Hook para personalizaciones adicionales del modelo
      if (typeof onCustomBuild === "function") {
        onCustomBuild({ CAR, fam, set, glass, mb, gl, w });
      }

      CAR.tris = mb.ni / 3 + gl.ni / 3;
      if (mb.ni > 0) {
        set.add(mb.upload(), CAR.slotBody, 3);
      }

      if (gl.ni > 0) {
        glass.add_(gl.upload(), CAR.slotBody);
        R.transparents.push(glass);
      }

      if (steerV && steerI) {
        const sV = typeof steerV === "string" ? CarFactory.b64ToF32(steerV) : steerV;
        const sC = steerC;
        const sM = steerM;
        const sI = typeof steerI === "string" ? CarFactory.b64ToU32(steerI) : steerI;
        const nsV = (sV.length / 9) | 0;
        const hasSC = sC && sC.length >= nsV * 4;
        const hasSM = sM && sM.length >= nsV * 3;
        CAR.slotSteer = objSlot();
        const MAX_BATCH_V = 60000;
        let sm = new MeshBuilder(Math.min(MAX_BATCH_V + 16, Math.max(256, nsV)));
        let remap = new Int32Array(nsV).fill(-1);
        const flushSteer = () => {
          if (sm.ni > 0) {
            CAR.tris += sm.ni / 3;
            const it = set.add(sm.upload(), CAR.slotSteer, 3);
            if (it) it.isSteeringWheel = true;
          }
          sm = new MeshBuilder(Math.min(MAX_BATCH_V + 16, Math.max(256, nsV)));
          remap.fill(-1);
        };
        const emitVert = (vi) => {
          let ni = remap[vi];
          if (ni >= 0) return ni;
          const i9 = vi * 9;
          if (hasSM) {
            const i3 = vi * 3;
            sm.mat(sV[i9 + 8], sM[i3], sM[i3 + 1], sM[i3 + 2]);
          } else {
            sm.mat(sV[i9 + 8]);
          }
          if (hasSC) {
            const i4 = vi * 4;
            sm.color(sC[i4], sC[i4 + 1], sC[i4 + 2], sC[i4 + 3]);
          }
          ni = sm.v(sV[i9], sV[i9 + 1], sV[i9 + 2], sV[i9 + 3], sV[i9 + 4], sV[i9 + 5], sV[i9 + 6], sV[i9 + 7]);
          remap[vi] = ni;
          return ni;
        };
        for (let i = 0; i + 2 < sI.length; i += 3) {
          if (sm.nv + 3 >= MAX_BATCH_V) flushSteer();
          sm.tri(emitVert(sI[i]), emitVert(sI[i + 1]), emitVert(sI[i + 2]));
        }
        flushSteer();
      }

      if (w.ni > 0) {
        const wm = w.upload();
        CAR.tris += 4 * (w.ni / 3);
        for (let i = 0; i < 4; i++) set.add(wm, CAR.slotWheel[i], 3);
      }
      if (wRim.ni > 0) {
        const rm = wRim.upload();
        CAR.tris += 4 * (wRim.ni / 3);
        for (let i = 0; i < 4; i++) {
          const it = set.add(rm, CAR.slotWheel[i], 3);
          if (it) it.isRim = true;
        }
      }
      if (wBrake.ni > 0) {
        const bm = wBrake.upload();
        CAR.tris += 4 * (wBrake.ni / 3);
        for (let i = 0; i < 4; i++) {
          const it = set.add(bm, CAR.slotWheel[i], 3);
          if (it) it.isBrake = true;
        }
      }

      const hasExtAtlas = !!(atlasB64 || textureUrl);
      const tex = hasExtAtlas
        ? CarFactory.createAtlasTexture(atlasB64 || textureUrl)
        : CarFactory.createAtlasTexture(null, 4, 4, 40);
      R.drawables.push({
        draw(pass, ctx) {
          if (ctx.kind === KIND.SHADOW && ctx.cascade === 3) return;
          if (!CAR.atlasBG) {
            if (!fam.bgl3) return;
            CAR.atlasBG = G.dev.createBindGroup({
              layout: fam.bgl3,
              entries: [{ binding: 0, resource: tex.createView() }],
            });
          }
          pass.setBindGroup(3, CAR.atlasBG);
          set.draw(pass, ctx);
        },
      });

      if (typeof buildCarCockpitScreens3D === "function") {
        buildCarCockpitScreens3D(CAR);
      }

      m4ident(CAR._t);
      CAR.place(CAR._t, CAR._z4, CAR._z4);
      CAR.place(CAR._t, CAR._z4, CAR._z4);
      if (target && target !== CAR) {
        target.fam = CAR.fam;
        target.slotBody = CAR.slotBody;
        target.slotWheel = CAR.slotWheel;
        target.slotSteer = CAR.slotSteer;
        target.set = CAR.set;
        target.glass = CAR.glass;
        target.atlasBG = CAR.atlasBG;
        target.tris = CAR.tris;
        target._screens3D = CAR._screens3D || null;
        target._makeScreenTex = CAR._makeScreenTex || null;
      }
      globalThis.Logger?.log(
        `[${name}] Modelo inicializado con éxito. Triángulos: ${CAR.tris}`,
      );
}
